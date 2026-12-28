// Offline audit. Decode the final directory and read the same compressed
// ranges as a flight. Sample the first and last address and both light
// and dense blocks of every leaf. The source directory is read-only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {VectorTile} from '@mapbox/vector-tile';
import {PbfReader} from 'pbf';
import {planetId, readPlanet} from '../../../src/maps/world/planet-index.js';
import {cityGeometry} from '../../../src/maps/world/city-geometry.js';
import {airportGeometry} from '../../../src/maps/world/airport-geometry.js';
import {vertexBudget} from '../../../src/maps/world/city-profile.js';

const [root,per='8',mode='sample']=process.argv.slice(2);
assert(root && +per>=3 && +per<=1000 && Number.isInteger(+per) && ['all','sample'].includes(mode),
  'node tools/geo/world/check-planet-packages.mjs FOLDER [samples_per_leaf] [sample|all]');
const seen=new Set(),blocks=new Map(),info={leaves:0,rows:0,cells:0,samples:0,addresses:0,
  bytes:0,blocks:0,roads:0,buildingCells:0,airportCells:0,structures:0,trees:0,water:0,peakResident:0};
function file(h) {
  assert.match(h,/^[a-f0-9]{24}$/);
  if(blocks.has(h))return blocks.get(h);
  const p=join(root,'map',h+'.bin');
  assert.ok(statSync(p).size<=6000000,h);
  const b=readFileSync(p);
  if(!seen.has(h)){
    assert.equal(createHash('sha256').update(b).digest('hex').slice(0,24),h);
    seen.add(h);info.bytes+=b.length;info.blocks++;
  }
  if(blocks.size>=3)blocks.delete(blocks.keys().next().value);
  blocks.set(h,b);
  return b;
}
async function range([h,off,n],signal) {
  signal?.throwIfAborted();
  const b=file(h);
  assert.ok(off>=0 && n>0 && off+n<=b.length);
  return b.buffer.slice(b.byteOffset+off,b.byteOffset+off+n);
}
// Traverse the Hilbert curve inversely. Also checks the forward path at
// coordinates not known to the synthetic tests.
function xy(code){
  let x=0,y=0;
  for(let scale=1;scale<16384;scale<<=1,code>>>=2){
    const east=(code>>1)&1,south=(east^code)&1;
    if(!south){
      if(east){ x=scale-1-x; y=scale-1-y; }
      [x,y]=[y,x];
    }
    x+=scale*east;y+=scale*south;
  }
  return [x,y];
}
const manifest=JSON.parse(readFileSync(join(root,'planet.json')));
const top=await range(manifest.planet53),planet=await readPlanet(top,range);
const header=gunzipSync(top,{maxOutputLength:8+8192*24});
info.leaves=planet.count;
let prior=0;
for(let i=0;i<planet.count;i++) {
  const p=8+24*i,h=header.subarray(p+12,p+24).toString('hex');
  const part=file(h);
  assert.equal(part.length,header.readUInt32LE(p+8));
  const leaf=gunzipSync(part,{maxOutputLength:412300});
  const rows=leaf.readUInt32LE(4),count=leaf.readUInt32LE(8),at=12+12*count;
  const hashes=Array.from({length:count},(_,k)=>leaf.subarray(12+k*12,24+k*12).toString('hex'));
  const lengths=hashes.map(h=>mode==='all'?file(h).length:statSync(join(root,'map',h+'.bin')).size);
  const field=(row,col)=>leaf.readUInt32LE(at+4*(row+col*rows));
  info.rows+=rows;
  const wanted=new Set();
  for(let k=0;k<+per-1;k++)wanted.add(Math.floor(k*(rows-1)/(+per-2)));
  let dense=0;
  for(let j=1;j<rows;j++)if(field(j,4)>field(dense,4))dense=j;
  wanted.add(dense);
  let end=0;
  for(let j=0;j<rows;j++) {
    const start=end+field(j,0),n=field(j,1),idx=field(j,2),off=field(j,3),size=field(j,4);
    end=start+n;
    assert.ok(start>=prior && end>start && end<=2**28 && off+size<=lengths[idx] && size>0,h);
    prior=end;info.addresses+=n;
    if(!wanted.has(j))continue;
    const code=j===rows-1?end-1:start;
    const [x,y]=xy(code),key='osm/'+x+'-'+y;
    assert.equal(planetId(key),code);
    assert.ok(planet.has(key),key);
    const bytes=Buffer.from(await planet.bytes(key));
    assert.ok(bytes.equals(file(hashes[idx]).subarray(off,off+size)),key);
    info.peakResident=Math.max(info.peakResident,planet.resident);
    assert.ok(planet.resident<=6);
    info.samples++;
    const unpacked=gunzipSync(bytes,{maxOutputLength:6000000});
    const {layers}=new VectorTile(new PbfReader(unpacked));
    if(layers.water)info.water++;
    if(layers.transportation)info.roads++;
    if(!layers.building && !layers.aeroway && !layers.landuse && !layers.landcover)continue;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
    const job={lat,x,y,size:768},city=cityGeometry(unpacked,job);
    const air=airportGeometry(unpacked,job);
    info.cells++;
    if(air?.length || air?.taxi?.length || layers.aeroway)info.airportCells++;
    if(city?.ends?.length){
      const n=city.pos.length/3;
      assert.ok(n<=vertexBudget(false) && city.anchors.at(-1)===n,key);
      assert.ok(city.ends.at(-1)===city.faces.length && city.faces.every(i=>i<n),key);
      assert.ok(city.pos.every(Number.isFinite)&&city.anchors.every(Number.isFinite),key);
      info.buildingCells++;info.structures+=city.ends.length;
    }
    if(city?.trees){
      const t=new DataView(city.trees.buffer,city.trees.byteOffset).getUint32(12,true);
      assert.equal(city.trees.byteLength,16+12*t,key);
      info.trees+=t;
    }
  }
  if((i+1)%250===0)console.log('checked',i+1,info.samples);
}
console.log(JSON.stringify(info));
