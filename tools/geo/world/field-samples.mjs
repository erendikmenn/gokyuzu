// Bake predicted field boundaries for the rural preview corridors. No game
// client contacts this archive. Requires the optional pmtiles v3 dev utility.
// npm install --prefix .cache/ftw --ignore-scripts pmtiles@3.2.1
// node tools/geo/world/field-samples.mjs [latitude,longitude ...]
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {coverPlan} from '../../../src/maps/world/cover.js';
const requireCache=createRequire(path.resolve('.cache/ftw/package.json'));
const {PMTiles}=requireCache('pmtiles');
const source='https://data.source.coop/ftw/global-field-boundaries/pmtiles/ftw-global-fields-2025.pmtiles';
const archive=new PMTiles(source);
const points=process.argv.length>2?process.argv.slice(2):['37.56,32.5','37.11,38.8','38.64,34.81','39.78,30.52','37.875,32.49','37.016,35.30'];
const ids=new Set(),out='.cache/vector/fields';
fs.mkdirSync(out,{recursive:true});
const header=await archive.getHeader();
if(header.tileType!==1||header.maxZoom<14)throw Error('Expected z14 MVT');
for(const pt of points){
 const [lat,lon]=pt.split(',').map(Number);
 if(!Number.isFinite(lat+lon)||Math.abs(lat)>84||Math.abs(lon)>180)throw Error('Expected latitude,longitude');
 for(const t of coverPlan({lat,lon},5))if(fs.existsSync('.cache/vector/samples/'+t.key+'.pbf'))ids.add(t.key);
}
let saved=0,bytes=0;
const queue=[...ids];
async function next(){
 while(queue.length){
  const id=queue.shift(),file=out+'/'+id+'.pbf';
  if(fs.existsSync(file))continue;
  const [x,y]=id.split('-').map(Number);
  const tile=await archive.getZxy(14,x,y);
  if(!tile?.data?.byteLength || tile.data.byteLength>1500000)continue;
  fs.writeFileSync(file,new Uint8Array(tile.data),{flag:'wx'});
  saved++;bytes+=tile.data.byteLength;
 }
}
await Promise.all([next(),next()]);
console.log({source,considered:ids.size,saved,bytes});
