import assert from 'node:assert/strict';
import {paintedClearance} from './ground-painted-holds.mjs';
import spec from '../src/aircraft/a350/spec.js';

// At z=0 the two .30 m solid lines point to a northbound taxi crossing.
// The opposite pair on the adjacent strip faces the viewer from behind.
const pos=[],ix=[],rgb=[];
for(const z of [0,-.6,5,5.6]) {
  const n=pos.length/3;
  for(const [x,d] of [[-15,0],[15,0],[15,-.3],[-15,-.3]]) {
    pos.push(x,0,z+d);rgb.push(.92,.55,.035);
  }
  ix.push(n,n+1,n+2,n,n+2,n+3);
}
const geometry={attributes:{position:{array:pos},color:{array:rgb}},index:{array:ix}};
const signs=[{s:'mand',t:'19R-1L',x:18,z:5.8,h:0},{s:'mand',t:'1L-19R',x:-18,z:-1.1,h:180}];
const origin=[28756.25,-126700.33];
const measure=(d,ident='01L',field={})=>paintedClearance(
  {geometry,origin,signs,...field},ident,
  {x:origin[0],z:origin[1]+d},{x:origin[0],z:origin[1]+d-1},spec);
assert.ok(Math.abs(measure(7).distance-7)<.001);
assert.ok(Math.abs(measure(-.08).distance+.08)<.001,'a radome beyond the line must fail');
assert.equal(measure(7,'01R'),undefined);
assert.equal(measure(7,'01L',{geometry:null}),undefined);
assert.equal(measure(7,'01L',{signs:signs.slice(0,1)}),undefined);
assert.equal(measure(7,'01L',{signs:[{...signs[1],s:'loc'}]}),undefined);
assert.equal(measure(7,'01L',{signs:[{...signs[1],z:-4.5}]}),undefined);
console.log('PASS real bar, reversed sign, displaced sign, missing paint, signed nose distance');
