import assert from 'node:assert/strict';
import { vectors } from './world-bridge-fixtures.mjs';
import { surveyCover } from '../src/maps/world/survey-cover.js';
import { surveyStreets } from '../src/maps/world/surface-samples.js';

const area=[[0,0],[4096,0],[4096,4096],[0,4096]];
const masks=[];
const ctx=new Proxy({
  getImageData:()=>({data:new Uint8ClampedArray(64*64*4)}),
  fill(){masks.push(this.fillStyle);},
},{get:(o,k)=>o[k]??(()=>{})});
const landcover=['grass','rock','wood','sand'].map(kind=>[{class:kind},area,3]);
const water=[[{class:'lake'},area,3]];
const result=surveyCover(ctx,vectors([],{landcover,water}),{size:64,z:14,lat:45});
assert.equal(result.rgba.byteLength,64*64*4);
assert.deepEqual(masks,['#008000','#00ff00','#000000','#000000','#0000ff']);
assert.equal(result.counts.land,2);
assert.equal(result.counts.water,1);
// The second colour band shares the same sampler; integer phase counts
// must agree when either side of the flight grid changes its whole degree.
const repeats=[...surveyStreets.matchAll(/geo\*vec2\(([0-9.]+),([0-9.]+)\)/g)];
assert.ok(repeats.length>=2);
for(const match of repeats)for(const n of match.slice(1)){
  const frequency=Number(n);
  assert.ok(Number.isInteger(frequency));
  const phase=(x)=>x*frequency-Math.floor(x*frequency);
  assert.ok(Math.abs(phase(.017)-phase(1.017))<1e-9);
}
console.log('PASS grass, wood, rock, beach and water precedence in the existing atlas and stable phase');
