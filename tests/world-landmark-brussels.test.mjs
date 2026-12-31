import assert from 'node:assert/strict';
import { atoms } from '../src/maps/world/landmark-brussels.js';
import { checkLandmarks } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  atomium:[104,.1],'brussels-town-hall':[96,.2],cinquantenaire:[45,2],koekelberg:[92,.1],'justice-palace':[109,.1],
});

for(const detail of [false,true]) {
  // Three passages below the quadriga, open to the avenue.
  const arcade=measure('cinquantenaire',detail);
  for(const z of [-12.6,0,12.6])assert.equal(arcade.hit([100,6,z],[-1,0,0]),undefined,'passage '+z);
  assert.ok(arcade.hit([100,6,6.3],[-1,0,0])?.x>5,'pier');
  arcade.dispose();
}

// Nine spheres of 18 m, centres 47 m apart along the edges of a cube.
const balls=atoms();
assert.equal(balls.length,9);
close(Math.max(...balls.map(c=>c[1]))+9,102,.01,'Atomium');
let edges=0;
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)if(Math.abs(Math.hypot(...balls[i].map((v,k)=>v-balls[j][k]))-47)<.05)edges++;
assert.equal(edges,12);
for(let i=0;i<8;i++)close(Math.hypot(...balls[i].map((v,k)=>v-balls[8][k])),47*Math.sqrt(3)/2,.05,'middle sphere');
console.log('PASS Brussels: nine spheres, arcade and domes');
