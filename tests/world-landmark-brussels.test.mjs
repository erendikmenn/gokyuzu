import assert from 'node:assert/strict';
import { atoms } from '../src/maps/world/landmark-brussels.js';
import { checkLandmarks, checkQuadriga, checkRoofs, checkWalls } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  atomium:[104,.1],'brussels-town-hall':[96,.2],cinquantenaire:[45,2],koekelberg:[92,.1],'justice-palace':[105,.1],
});

checkRoofs('brussels-town-hall',[[-4.6,22,13.6],[20,0,27.1]]);
checkRoofs('cinquantenaire',[[0,10,34.2],[-90,88,15],[-62,-80,15]]);
checkRoofs('koekelberg',[[-8,0,86.4],[-30,0,38.2],[-60,0,37.4],[40,0,37.4]]);
checkRoofs('justice-palace',[[4.3,30,29.3],[55,6,30.6],[4.3,-47.6,32],[20,8,47.8]]);
checkRoofs('koekelberg',[[.4,0,74.7],[-9.6,11,73.7]]);
checkWalls('justice-palace',[[[120,8,0],[-1,0,0],'x',83],[[-120,8,0],[1,0,0],'x',-82.8],[[0,8,130],[0,0,-1],'z',91.5]]);
// Towards the city.
checkQuadriga('cinquantenaire',[-.5,37.4,0],[-1,0],1.4);

for(const detail of [false,true]) {
  // Three passages below the quadriga, open to the avenue.
  const arcade=measure('cinquantenaire',detail);
  for(const z of [-12.6,0,12.6])assert.equal(arcade.hit([100,6,z],[-1,0,0]),undefined,'passage '+z);
  assert.ok(arcade.hit([100,6,6.3],[-1,0,0])?.x>5,'pier');
  // The haunches beside the arches face the viewer on both fronts.
  for(const side of [1,-1])for(const z of [-16.6,-8.8,8.8,16.6]) {
    const p=[100*side,19.5,z],d=[-side,0,0];
    assert.ok(arcade.hit(p,d)&&arcade.face(p,d)<0,'haunch '+side+' '+z);
  }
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
// The spheres and the tubes along the edges are drawn where they belong.
for(const detail of [false,true]) {
  const m=measure('atomium',detail);
  for(const [x,y,z] of balls)close(m.hit([x,y+15,z],[0,-1,0])?.y??0,y+9,y>90?3:.6,'sphere at '+y);
  for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)if(Math.abs(Math.hypot(...balls[i].map((v,k)=>v-balls[j][k]))-47)<.05) {
    const p=balls[i].map((v,k)=>(v+balls[j][k])/2);
    close(m.hit([p[0],p[1]+6,p[2]],[0,-1,0])?.y??0,p[1],3.2,'tube '+i+'-'+j);
  }
  for(let i=0;i<8;i++) {
    const [a,b]=[balls[i],balls[8]],h=Math.hypot(a[0]-b[0],a[2]-b[2]),n=h>1?[(a[2]-b[2])/h,0,(b[0]-a[0])/h]:[1,0,0];
    const p=a.map((v,k)=>(v+b[k])/2),t=m.hit(p.map((v,k)=>v+5*n[k]),n.map(v=>-v));
    assert.ok(t&&Math.hypot(t.x-p[0],t.y-p[1],t.z-p[2])<1.8,'tube '+i+' to the middle');
  }
  m.dispose();
}
console.log('PASS Brussels: nine spheres, arcade and domes');
