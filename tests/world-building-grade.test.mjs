import assert from 'node:assert/strict';
import { fitToGrade } from '../src/maps/world/building-grade.js';

const entry={axes:[1,0,0,1],mesh:{position:{x:220,z:-110}},source:{
  pos:new Float32Array([-8,4,-2, 8,4,-2, 8,4,2, -8,4,2, -8,-3,-2, 8,-3,-2, 8,4,-2, -8,4,-2]),
  normal:new Int8Array([0,127,0,0,127,0,0,127,0,0,127,0,0,0,-127,0,0,-127,0,0,-127,0,0,-127]),
}};
const grade={};
fitToGrade(grade,entry,0,8,0,19,()=>19);
assert.deepEqual(grade,{height:19,extend:0});
const slope=x=>19+.75*(x-220);
fitToGrade(grade,entry,0,8,0,19,slope);
assert.ok(Math.abs(grade.height+4-slope(228)-1.65)<1e-6);
assert.ok(Math.abs(grade.height-3-grade.extend-slope(212)+.25)<1e-6);
const previous=grade.height;
for(let i=1;i<24;i+=3)entry.source.pos[i]+=previous-(entry.source.pos[i]<0?grade.extend:0);
fitToGrade(grade,entry,0,8,previous,19,slope);
assert.ok(Math.abs(grade.height-previous)<1e-5);
assert.ok(grade.extend<1e-5);
entry.axes=[0,1,-1,0];
fitToGrade(grade,entry,0,8,previous,19,(_x,z)=>19+.75*(z+110));
assert.ok(Math.abs(grade.height-previous)<1e-5);
entry.source.pos[13]=previous+2;
fitToGrade(grade,entry,0,8,previous,19,()=>50);
assert.deepEqual(grade,{height:19,extend:0},'authored elevated structure');
console.log('PASS flat and sloped pads, roof headroom, retaining skirt, re-sampling and rotated projection');
