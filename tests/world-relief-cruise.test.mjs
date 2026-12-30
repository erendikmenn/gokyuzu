import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import * as T from 'three';
import {regionalBase,regionalHeights} from '../src/maps/world/relief-pages.js';
import {reliefSampler} from '../src/maps/world/game-terrain.js';
import {terrainBehind} from '../src/flight/long-haul.js';

// Heathrow inbound 080°. The 8 s lookahead reaches -1° while both
// the global relief and the detailed eastern tile are delayed.
const life=new AbortController();
let requests=0,uploads=0,released=0;
const raw=Uint8Array.from({length:451**2},(_,i)=>16+(i%451)%7+Math.floor(i/451)%5);
const pages=regionalHeights(async key=>{
  requests++;
  assert.equal(key,'relief42/35-7');
  return gzipSync(raw);
},life.signal);
const cold=Array.from({length:9},()=>new T.Vector3(-1,-1,0));
const u={uGlobalHeight:{value:{image:{data:new Uint8Array([19]),width:1,height:1}}},
  uGlobalFade:{value:0},uRegional:{value:new Float32Array(9)},uRelief:{value:cold},
  uHeadroom:{value:8500},uPeakArea:{value:new T.Vector4(0,0,0,0)}};
const base=regionalBase(u,pages,{initTexture(tex){
  assert.equal(tex.image.data.byteLength,451*451*2);
  tex.addEventListener('dispose',()=>released++);
  uploads++;
}});
const tiles=[],read=reliefSampler(u,{tiles});
const flight={lon:-1.0272,lat:51.40682,altitudeM:6096};
const point=(x=0,z=0)=>({lon:flight.lon+x/69450,lat:flight.lat-z/111195});
const world={playable:true,terrain:{stats:{},levelAt:(x,z)=>read(point(x,z),true)},
  region:{id:'world'},getGroundHeight:(x,z)=>read(point(x,z))};
const f={position:{x:0,y:6096,z:0},velocity:{x:207,z:-36.5}};
base.update(flight,1);
assert.equal(requests,0);
assert.equal(uploads,0);
const area=await pages({x:178,y:38},life.signal);
const west=178%3+3*(38%3),east=179%3+3*(38%3);
tiles[west]=new Uint16Array(area.block);
cold[west].set(178,38,1);u.uRegional.value[west]=1;
assert.equal(terrainBehind(world,f),true);
for(const p of [{...flight,altitudeM:80},{...flight,lon:12},{...flight,lat:78}]){
  base.update(p,2);
  assert.equal(requests,1);
  assert.equal(uploads,0);
}
base.update(flight,.5);
assert.equal(uploads,1);
assert.equal(terrainBehind(world,f),true,'an unfinished blend is not coverage');
for(let i=0;i<60;i++)base.update(flight,1/60);
assert.equal(terrainBehind(world,f),false);
assert.equal(read({lon:-1,lat:51.4},true),0,'temporary overview cannot certify a final');
for(const x of [-1.001,-1,-.999]){
  const pos={lon:x,lat:51.4};
  assert.ok(read(pos)>15,'no descent to an invented zero');
}
const boundary=()=>read({lon:-1,lat:51.4});
assert.ok(Math.abs(boundary()-read({lon:-1.0000001,lat:51.4}))<.001);
assert.ok(Math.abs(boundary()-read({lon:-.9999999,lat:51.4}))<.001);
assert.equal(read({lon:1,lat:51.4},true),-1);
assert.equal(read({lon:-1,lat:40},true),-1);
assert.equal(read({lon:-.001,lat:51.4},true),-1,'do not trust an outer edge');
assert.equal(terrainBehind(world,{...f,position:{...f.position,y:1210}}),true);
world.terrain.stats.inflight=12;
assert.equal(terrainBehind(world,f),true);
world.terrain.stats.inflight=0;
tiles[east]=new Uint16Array(1200**2).fill(T.DataUtils.toHalfFloat(188));
const measured=boundary();
for(let i=0;i<=60;i++){
  cold[east].set(179,38,i/60);
  assert.ok(Math.abs(boundary()-measured)<.001);
  assert.equal(terrainBehind(world,f),false);
}
assert.equal(read({lon:-.95,lat:51.4}),188);
u.uGlobalFade.value=1;
for(let i=0;i<84;i++)base.update(flight,1/60);
assert.equal(u.uRegionalBase.value.z,0);
assert.equal(u.uRegionalGrid.value,null);
assert.equal(uploads,1);
assert.equal(released,1);
assert.equal(requests,1);
base.dispose();
assert.equal(released,1);
life.abort();
console.log('PASS delayed global DEM, regional lookahead, fine arrival, clearance checks and zero extra reads');
