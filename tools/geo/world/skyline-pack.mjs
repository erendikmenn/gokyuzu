// Usage: node tools/geo/world/skyline-pack.mjs INDEX.json BLOCKS.json OUTPUT_DIR
// BLOCKS maps each 24-character input digest to the local archive file.
// Only already-indexed OpenMapTiles data is used. The flight never requests
// individual building meshes or needs to scan a worldwide file.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { footprints } from '../../../src/maps/world/city-footprints.js';
import { cityZones } from '../../../src/maps/world/city-zones.js';
import { skylineBlocks, packPage, packCell } from './skyline-layout.mjs';

const [map,files,output]=process.argv.slice(2);
if(!output)throw Error('Expected INDEX.json BLOCKS.json OUTPUT_DIR');
const index=JSON.parse(readFileSync(map)),paths=JSON.parse(readFileSync(files));
const sources=Map.groupBy(Object.entries(index).filter(([k])=>/^osm\/\d+-\d+$/.test(k)),([k,[hash]])=>hash);
const pages=new Map(),stats={sources:sources.size,tiles:0,urban:0,blocks:0,members:0,towers:0,pages:0,archives:0,bytes:0,maxPage:0};
const digest=b=>createHash('sha256').update(b).digest('hex').slice(0,24);
const started=Date.now();
mkdirSync(output,{recursive:true});
for(const [hash,entries] of sources) {
  const part=readFileSync(paths[hash]);
  if(digest(part)!==hash)throw Error('Bad source digest '+hash);
  for(const [key,[,start,length]] of entries) {
    const [x,y]=key.slice(4).split('-').map(Number);
    if(x>=16384||y>=16384||start<0||length<=0||start+length>part.length)throw Error('Bad z14 range '+key);
    const bytes=gunzipSync(part.subarray(start,start+length),{maxOutputLength:6000000});
    const layers=new VectorTile(new PbfReader(bytes)).layers;
    stats.tiles++;
    if(!layers.building)continue;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
    const lon=(x+.5)*360/16384-180,span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
    const plans=footprints(layers.building,span,x,y,cityZones(layers,span));
    const blocks=skylineBlocks(plans,layers.building.extent,span,lat,lon);
    const cell=packCell(x,y,blocks);
    if(!cell)continue;
    const id=(x>>3)+(y>>3)*2048;
    if(!pages.has(id))pages.set(id,[]);
    pages.get(id).push(cell);
    stats.urban++;stats.blocks+=blocks.length;
    for(const b of blocks) {stats.members+=b.members;if(b.height>=35)stats.towers++;}
  }
  if(process.stdout.isTTY||stats.tiles%500<entries.length)
    console.log('z14',stats.tiles,stats.blocks,'blocks',Math.round((Date.now()-started)/1000),'s');
}
const refs={};
let parts=[],size=0;
function flush() {
  if(!size)return;
  const data=Buffer.concat(parts.map(p=>p.raw)),hash=digest(data);
  writeFileSync(join(output,hash+'.bin'),data);
  for(const p of parts)refs[p.key]=[hash,p.offset,p.raw.length];
  stats.archives++;
  parts=[];size=0;
}
for(const id of [...pages.keys()].sort((a,b)=>a-b)) {
  const x=id%2048,y=id>>11;
  const raw=gzipSync(packPage(x,y,pages.get(id)),{level:6});
  const key='skyline52/'+x+'-'+y;
  if(size+raw.length>8*1024**2)flush();
  parts.push({key,offset:size,raw});
  size+=raw.length;
  stats.pages++;stats.bytes+=raw.length;stats.maxPage=Math.max(stats.maxPage,raw.length);
}
flush();
writeFileSync(join(output,'pages.json'),JSON.stringify(refs));
const metadata={format:'SKY1',zoom:11,source:'OpenFreeMap / OpenMapTiles, © OpenStreetMap contributors, ODbL 1.0',
  licence:'https://www.openstreetmap.org/copyright',sourceIndex:digest(readFileSync(map)),stats};
writeFileSync(join(output,'source.json'),JSON.stringify(metadata,null,2));
console.log(stats);
