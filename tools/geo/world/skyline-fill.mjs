// Usage: node tools/geo/world/skyline-fill.mjs STAGE OUTPUT_DIR [--with SUPPLEMENT_DIR ...]
//        [--min-bytes 10000] [--blocks 100] [--tower 80] [--rebuild]
// Add missing skyline cells to a staged archive. Unlike skyline-pack.mjs this
// also finds the building tiles inside "survey52" and "planet53", and keeps
// every published cell byte for byte. The stage is only read. With --rebuild
// it packs the published cells again as well, from their current tiles.
// Run it whenever tiles or planet leaves are added, and pass those with --with.
// Merge OUTPUT_DIR/pages.json into map.json. A direct row wins over survey52.
// Tiles from a supplement's pages.json are always packed. All others need
// --blocks silhouettes or a silhouette of --tower metres.
import { writeFileSync,mkdirSync,readFileSync,readdirSync,realpathSync,existsSync } from 'node:fs';
import { join,resolve,sep,dirname,basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync,gzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { footprints } from '../../../src/maps/world/city-footprints.js';
import { cityZones } from '../../../src/maps/world/city-zones.js';
import { skylineBlocks,packPage,packCell } from './skyline-layout.mjs';
import { openArchive,archiveCells,pageCells,pageId,cellId } from './skyline-source.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex').slice(0,24);
const supplier='Microsoft Global ML Building Footprints';

export function tileBlocks(bytes,x,y) {
  const layers=new VectorTile(new PbfReader(gunzipSync(bytes,{maxOutputLength:6000000}))).layers;
  if(!layers.building)return {blocks:[],supplemented:false};
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
  const lon=(x+.5)*360/16384-180,span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
  const plans=footprints(layers.building,span,x,y,cityZones(layers,span),false);
  return {blocks:skylineBlocks(plans,layers.building.extent,span,lat,lon),
    supplemented:plans.some(p=>p.tags.source===supplier)};
}

/** Old cells first and untouched. A cell can be added, never replaced. */
export function mergeCells(published,added) {
  const cells=[...published,...added];
  if(new Set(cells.map(c=>c[0])).size!==cells.length)throw Error('Skyline cell already published');
  return cells;
}

const cellOf=(page,slot)=>[(page%2048)*8+slot%8,(page>>11)*8+(slot>>3)];
const real=path=>existsSync(path)?realpathSync.native(path):join(real(dirname(resolve(path))),basename(path));

export function fillSkyline(stage,output,{supplements=[],minBytes=10000,blocks:least=100,tower=80,rebuild=false,log=()=>{}}={}) {
  if((real(output)+sep).startsWith(real(stage)+sep))throw Error('Choose an output folder outside the stage');
  mkdirSync(output,{recursive:true});
  if(readdirSync(output).length)throw Error('Output folder is not empty');
  const {index,staged,own,read,close}=openArchive(stage,supplements);
  const open=(id,row)=>pageCells(gunzipSync(read(row),{maxOutputLength:1710000}),id);
  const slots=row=>row.join('/');

  // What the stage serves today. An earlier supplement may add cells to a
  // page, but it replaces the whole page: it must hold the published ones.
  const before=archiveCells(staged,read,Infinity).pages,pages=archiveCells(index,read,Infinity).pages;
  const present=new Map();
  for(const [id,row] of pages) {
    const cells=new Map(open(id,row).map(c=>[c[0],c])),old=before.get(id);
    if(old&&slots(old)!==slots(row)&&!rebuild)for(const c of open(id,old))
      if(!cells.get(c[0])?.equals(c))throw Error('A supplement loses or changes a published cell of skyline52/'+id%2048+'-'+(id>>11));
    if(old&&rebuild)for(const c of open(id,old))if(!cells.has(c[0]))cells.set(c[0],c);
    for(const slot of cells.keys())present.set(cellId(...cellOf(id,slot)),id*64+slot);
  }

  // Ranks refer to the building order of one exact tile. If a supplement
  // brings another tile, its published silhouette is stale.
  const {tiles}=archiveCells(index,read,minBytes,present);
  if(supplements.length&&!rebuild) {
    const old=archiveCells(staged,read,Infinity,present).tiles,stale=[];
    for(const id of present.keys()) {
      const a=old.get(id),b=tiles.get(id);
      if(a&&(!b||slots(a)!==slots(b)&&!read(a).equals(read(b))))stale.push(Math.floor(id/16384)+'-'+id%16384);
    }
    if(stale.length)throw Error(stale.length+' published cells have another tile now. Use --rebuild: '+stale.slice(0,6).join(', '));
  }

  if(rebuild) {
    const lost=[...present.keys()].filter(id=>!tiles.has(id));
    if(lost.length)throw Error(lost.length+' published cells have no tile: '+lost.slice(0,6).map(id=>Math.floor(id/16384)+'-'+id%16384).join(', '));
  }
  const fresh=new Map(),stats={tiles:0,added:0,rebuilt:0,kept:0,emptied:0,urban:0,blocks:0,pages:0,extended:0,archives:0,bytes:0,maxPage:0};
  let supplemented=false;
  const wanted=[...tiles].filter(([id,row])=>present.has(id)?rebuild:own.has(id)||row[2]>=minBytes)
    .sort((a,b)=>a[1][0]<b[1][0]?-1:a[1][0]>b[1][0]?1:a[1][1]-b[1][1]);
  for(const [id,row] of wanted) {
    const x=Math.floor(id/16384),y=id%16384,{blocks,supplemented:extra}=tileBlocks(read(row),x,y),again=present.has(id);
    if(++stats.tiles%2000===0)log('z14 '+stats.tiles+' / '+wanted.length);
    if(!again&&!own.has(id)&&blocks.length<least&&!blocks.some(b=>b.height>=tower))continue;
    const cell=packCell(x,y,blocks);
    if(!cell) {stats.emptied+=again;continue;}
    supplemented||=extra;
    const page=pageId(x>>3,y>>3);
    if(!fresh.has(page))fresh.set(page,[]);
    fresh.get(page).push(cell);
    stats[again?'rebuilt':'added']++;
  }
  // The game refuses an empty page. Its row has to leave map.json.
  const removed=rebuild?[...pages.keys()].filter(id=>!fresh.has(id)).map(id=>'skyline52/'+id%2048+'-'+(id>>11)):[];
  const refs={};
  let parts=[],size=0;
  function flush() {
    if(!size)return;
    const data=Buffer.concat(parts.map(p=>p.raw)),hash=digest(data);
    writeFileSync(join(output,hash+'.bin'),data);
    for(const p of parts)refs[p.key]=[hash,p.offset,p.raw.length];
    stats.archives++;parts=[];size=0;
  }
  for(const id of [...fresh.keys()].sort((a,b)=>a-b)) {
    const x=id%2048,y=id>>11,old=!rebuild&&pages.has(id)?open(id,pages.get(id)):[];
    // A rewritten page keeps the credits of the cells it already had.
    if(!supplemented)supplemented=old.some(([slot])=>{
      const row=tiles.get(cellId(...cellOf(id,slot)));
      return row&&gunzipSync(read(row),{maxOutputLength:6000000}).includes(supplier);
    });
    const cells=mergeCells(old,fresh.get(id)),raw=gzipSync(packPage(x,y,cells),{level:6});
    if(size+raw.length>8*1024**2)flush();
    parts.push({key:'skyline52/'+x+'-'+y,offset:size,raw});
    size+=raw.length;
    stats.pages++;stats.extended+=pages.has(id)?1:0;stats.kept+=old.length;stats.urban+=cells.length;
    for(const c of cells)stats.blocks+=c.readUInt16LE(1);
    stats.bytes+=raw.length;stats.maxPage=Math.max(stats.maxPage,raw.length);
  }
  flush();
  // Read the written pages back and compare them with the stage itself.
  if(!rebuild)for(const [key,[hash,start,length]] of Object.entries(refs)) {
    const id=pageId(...key.split('/')[1].split('-').map(Number));
    if(!before.has(id))continue;
    const file=readFileSync(join(output,hash+'.bin')).subarray(start,start+length);
    const now=new Map(pageCells(gunzipSync(file),id).map(c=>[c[0],c]));
    for(const c of open(id,before.get(id)))if(!now.get(c[0])?.equals(c))throw Error('Changed skyline cell in '+key);
  }
  close();
  writeFileSync(join(output,'pages.json'),JSON.stringify(refs));
  const metadata={format:'SKY1',zoom:11,source:'OpenFreeMap / OpenMapTiles, © OpenStreetMap contributors, ODbL 1.0',
    licence:'https://www.openstreetmap.org/copyright',sourceIndex:digest(readFileSync(join(stage,'map.json'))),
    supplements:supplements.map(dir=>Object.fromEntries(['pages.json','planet.json'].filter(f=>existsSync(join(dir,f)))
      .map(f=>[f,digest(readFileSync(join(dir,f)))]))),
    limits:{minBytes,blocks:least,tower},rebuild,removed,stats};
  if(supplemented)metadata.additional=[{source:supplier,licence:'CDLA-Permissive-2.0'}];
  writeFileSync(join(output,'source.json'),JSON.stringify(metadata,null,2));
  return stats;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href) {
  const {values,positionals}=parseArgs({allowPositionals:true,options:{with:{type:'string',multiple:true},rebuild:{type:'boolean'},
    'min-bytes':{type:'string',default:'10000'},blocks:{type:'string',default:'100'},tower:{type:'string',default:'80'}}});
  if(positionals.length!==2)throw Error('Expected STAGE OUTPUT_DIR [--with SUPPLEMENT_DIR ...]');
  const limits=['min-bytes','blocks','tower'].map(k=>values[k]);
  if(!limits.every(v=>/^\d+(\.\d+)?$/.test(v)))throw Error('Limits must be numbers');
  const [minBytes,blocks,tower]=limits.map(Number);
  console.log(fillSkyline(...positionals,{supplements:values.with??[],minBytes,blocks,tower,rebuild:!!values.rebuild,log:console.log}));
}
