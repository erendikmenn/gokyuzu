import {regionalHeights} from '../src/maps/world/relief-pages.js';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
const life=new AbortController(), one=new AbortController(), calls=[];
const get=regionalHeights(async key=>{
  calls.push(key);
  const x=Number(key.split('/')[1].split('-')[0]);
  return gzipSync(Buffer.from(Uint8Array.from({length:451**2},(_,i)=>(i%451+450*x)%255)));
},life.signal);
const cell=async (x,y=10)=>new Uint16Array((await get({x,y},life.signal)).block);
const pending=get({x:0,y:10},one.signal);
one.abort();
const a=await cell(0),b=await cell(1);
assert.equal(await pending,null);
assert.equal(calls.length,1);
assert.equal(a.length,91*91);
for(let i=0;i<91;i++) assert.equal(a[91*i+90],b[91*i]);
assert.equal((await cell(4))[90],(await cell(5))[0]);
assert.equal(await get({x:0,y:3},life.signal),null);
assert.equal(await get({x:138,y:17},life.signal),null, 'Greenland ice surface');
assert.equal(await get({x:239,y:169},life.signal),null, 'Antarctic ice surface');
await cell(12);await cell(16);await cell(20);await cell(0);
assert.equal(calls.length,6);
life.abort();
assert.equal(await get({x:1,y:10},one.signal),null);
console.log('PASS regional shared edges, coalescing, abort, polar fallback and eviction');
// Hardware applies the half texel centre offset already. The ground query
// must interpolate the same node, including right on a cell boundary.
const {reliefSampler}=await import('../src/maps/world/game-terrain.js');
const T=await import('three');
const records=Array.from({length:9},()=>new T.Vector3(-1,-1,0)), grids=[];
for(let x=180;x<182;x++) {
  const slot=x%3;
  records[slot].set(x,90,1);
  grids[slot]=Uint16Array.from({length:91**2},(_,j)=>T.DataUtils.toHalfFloat((x-180)*90+j%91+Math.floor(j/91)*2));
}
const sample=reliefSampler({
  uRegional:{value:new Float32Array(9).fill(1)}, uRelief:{value:records},
  uGlobalFade:{value:0},uPeakArea:{value:new T.Vector4(0,0,0,0)},uHeadroom:{value:9000}
},{tiles:grids});
for(const lon of [.4, .999999,1,1.000001,1.4]) {
  assert.ok(Math.abs(sample({lon,lat:-.5})-(lon*90+90))<1e-6);
  assert.equal(sample({lon,lat:-.5},true),1);
}
console.log('PASS CPU ground and rendered shared-node grid agree across longitude boundary');
