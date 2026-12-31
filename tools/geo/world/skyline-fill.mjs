// Usage: node tools/geo/world/skyline-fill.mjs STAGE OUTPUT_DIR [--with SUPPLEMENT_DIR ...]
//        [--min-bytes 40000] [--blocks 100] [--tower 80]
// Add missing skyline cells to a staged archive. Unlike skyline-pack.mjs this
// also finds the building tiles inside "survey52" and "planet53", and keeps
// every published cell byte for byte. The stage is only read.
// Run it whenever tiles or planet leaves are added, and pass those with --with.
// Merge OUTPUT_DIR/pages.json into map.json. A direct row wins over survey52.
// Tiles from a supplement's pages.json are always packed. All others need
// --blocks silhouettes or a building of --tower metres.
import { writeFileSync,mkdirSync,readFileSync,readdirSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync,gzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { footprints } from '../../../src/maps/world/city-footprints.js';
import { cityZones } from '../../../src/maps/world/city-zones.js';
import { skylineBlocks,packPage,packCell } from './skyline-layout.mjs';
import { openArchive,archiveCells,pageCells,pageId } from './skyline-source.mjs';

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

export function fillSkyline(stage,output,{supplements=[],minBytes=40000,blocks:least=100,tower=80,log=()=>{}}={}) {
  if(resolve(output)===resolve(stage)||resolve(output).startsWith(resolve(stage)+'/'))throw Error('Choose an output folder outside the stage');
  mkdirSync(output,{recursive:true});
  if(readdirSync(output).length)throw Error('Output folder is not empty');
  const {index,own,read,close}=openArchive(stage,supplements);
  const {tiles,pages}=archiveCells(index,read,minBytes);
  const published=new Map(),present=new Set();
  for(const [id,row] of pages) {
    const cells=pageCells(gunzipSync(read(row),{maxOutputLength:1710000}));
    published.set(id,cells.map(c=>c[0]));
    for(const [slot] of cells)present.add(id*64+slot);
  }
  const fresh=new Map(),stats={tiles:0,added:0,kept:0,urban:0,blocks:0,pages:0,extended:0,archives:0,bytes:0,maxPage:0};
  let supplemented=false;
  const wanted=[...tiles].filter(([id,row])=>{
    const x=Math.floor(id/16384),y=id%16384;
    return (own.has(id)||row[2]>=minBytes)&&!present.has(pageId(x>>3,y>>3)*64+x%8+(y%8)*8);
  }).sort((a,b)=>a[1][0]<b[1][0]?-1:a[1][0]>b[1][0]?1:a[1][1]-b[1][1]);
  for(const [id,row] of wanted) {
    const x=Math.floor(id/16384),y=id%16384,{blocks,supplemented:extra}=tileBlocks(read(row),x,y);
    if(++stats.tiles%2000===0)log('z14 '+stats.tiles+' / '+wanted.length);
    if(!own.has(id)&&blocks.length<least&&!blocks.some(b=>b.height>=tower))continue;
    const cell=packCell(x,y,blocks);
    if(!cell)continue;
    supplemented||=extra;
    const page=pageId(x>>3,y>>3);
    if(!fresh.has(page))fresh.set(page,[]);
    fresh.get(page).push(cell);
    stats.added++;
  }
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
    const x=id%2048,y=id>>11;
    const old=pages.has(id)?pageCells(gunzipSync(read(pages.get(id)))):[];
    const cells=mergeCells(old,fresh.get(id));
    const raw=gzipSync(packPage(x,y,cells),{level:6});
    if(size+raw.length>8*1024**2)flush();
    parts.push({key:'skyline52/'+x+'-'+y,offset:size,raw});
    size+=raw.length;
    stats.pages++;stats.extended+=old.length?1:0;stats.kept+=old.length;stats.urban+=cells.length;
    for(const c of cells)stats.blocks+=c.readUInt16LE(1);
    stats.bytes+=raw.length;stats.maxPage=Math.max(stats.maxPage,raw.length);
  }
  flush();close();
  // Read the written pages back. Every published cell must be the same bytes.
  const check=openArchive(stage,supplements);
  for(const [key,[hash,start,length]] of Object.entries(refs)) {
    const id=pageId(...key.split('/')[1].split('-').map(Number));
    if(!pages.has(id))continue;
    const file=readFileSync(join(output,hash+'.bin')).subarray(start,start+length);
    const now=new Map(pageCells(gunzipSync(file)).map(c=>[c[0],c]));
    for(const c of pageCells(gunzipSync(check.read(pages.get(id)))))if(!now.get(c[0])?.equals(c))throw Error('Changed skyline cell in '+key);
  }
  check.close();
  writeFileSync(join(output,'pages.json'),JSON.stringify(refs));
  const metadata={format:'SKY1',zoom:11,source:'OpenFreeMap / OpenMapTiles, © OpenStreetMap contributors, ODbL 1.0',
    licence:'https://www.openstreetmap.org/copyright',sourceIndex:digest(readFileSync(join(stage,'map.json'))),
    limits:{minBytes,blocks:least,tower},stats};
  if(supplemented)metadata.additional=[{source:supplier,licence:'CDLA-Permissive-2.0'}];
  writeFileSync(join(output,'source.json'),JSON.stringify(metadata,null,2));
  return stats;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const {values,positionals}=parseArgs({allowPositionals:true,options:{with:{type:'string',multiple:true},
    'min-bytes':{type:'string',default:'40000'},blocks:{type:'string',default:'100'},tower:{type:'string',default:'80'}}});
  if(positionals.length!==2)throw Error('Expected STAGE OUTPUT_DIR [--with SUPPLEMENT_DIR ...]');
  const [minBytes,blocks,tower]=['min-bytes','blocks','tower'].map(k=>Number(values[k]));
  if(![minBytes,blocks,tower].every(n=>Number.isFinite(n)&&n>=0))throw Error('Limits must be numbers');
  console.log(fillSkyline(...positionals,{supplements:values.with??[],minBytes,blocks,tower,log:console.log}));
}
