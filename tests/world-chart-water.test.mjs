import assert from 'node:assert/strict';
import {chartWater,cleanMarineAlpha} from '../src/ui/chart-water.js';

const samples=[
  [21,33,48,255],  // dark marine return, even with high survey alpha
  [21,33,48,255],  // same roof inland
  [100,120,163,143],
  [21,101,136,252],
  [132,129,97,255], // small rocky island
  [141,143,145,255], // pier
  [51,74,37,255],   // wooded shore
  [12,14,12,255],   // terrain shadow
  [214,244,255,255], // snow
  [99,99,99,0],
  [21,33,48,255],   // mainland edge, antialiased mask
];
const rgba=new Uint8ClampedArray(samples.flat());
const coast=new Uint8ClampedArray([255,0,255,255,255,255,255,255,255,255,8].flatMap(a=>[16,76,101,a]));
cleanMarineAlpha(rgba,coast);
assert.deepEqual(Array.from(rgba.filter((_,i)=>i%4===3)),[0,255,0,0,255,255,255,255,255,0,255]);
for(let i=0;i<rgba.length;i++)if(i%4!==3)assert.equal(rgba[i],samples[i>>2][i%4]);

const src={width:512,height:512};
assert.equal(await chartWater(src,'s2/4/836/213.webp'),src);
let reads=0,closed=0;
const job=new AbortController();
globalThis.irtifaAtlas={waterMask:async(key,signal)=>{
  reads++;assert.deepEqual(key,{n:20,x:4182,y:1069});assert.equal(signal,job.signal);
  job.abort();
  return {close(){closed++;}};
}};
assert.equal(await chartWater(src,'v1/20/4182/1069.webp',job.signal),src);
assert.equal(await chartWater(src,'s2/20/4182/1069.webp',job.signal),src);
assert.equal(await chartWater(src,'bad/path'),src);
assert.equal(reads,1);assert.equal(closed,1);
console.log('PASS graded sea returns vs. islands, piers, snow, inland shadows and cancelled mask reads');
