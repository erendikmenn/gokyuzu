import assert from 'node:assert/strict';
import * as T from 'three';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { gameCity } from '../src/maps/world/game-city.js';

// The city works a millisecond or two per frame. On a busy computer that is over before this one tile has met its new ground.
Object.defineProperty(performance,'now',{value:()=>0});

const square=(u,v,w)=>[{x:u,y:v},{x:u+w,y:v},{x:u+w,y:v+w},{x:u,y:v+w},{x:u,y:v}];
const rect=square(490,490,44);
const block={rings:[rect],corners:4,cx:0,cz:0,area:1936,height:55,base:0,key:11,tags:{},zone:'commercial'};
const fixture=(profile='high',source=block)=>makeCityMesh([source],{road:()=>0},
  {lat:0,x:8192,size:768,cityProfile:profile},1024,1024);
const p=fixture();
assert.ok(p.roofs.length>=8);
assert.deepEqual(p.roofs,fixture().roofs);
assert.equal(fixture('low').roofs,undefined);
assert.equal(fixture('software').roofs,undefined);
assert.equal(fixture('high',{...block,base:32}).roofs,undefined);
assert.equal(fixture('high',{...block,rings:[rect,square(509,509,6).reverse()],corners:8}).roofs,undefined);
assert.equal(fixture('high',{...block,tags:{'roof:shape':'dome'}}).roofs,undefined);
for(let i=0;i<p.roofs.length;i+=8) {
  const [,x,z,y,,w,d,h]=p.roofs.subarray(i,i+8);
  assert.equal(y,55);
  assert.ok(Math.max(Math.abs(x),Math.abs(z))+Math.hypot(w,d)/2<21);
  assert.ok(w>0&&d>0&&h>0);
}
const tile={x:8192,y:8192,key:'8192-8192',slot:0};
const group=new T.Group(),stats={};
let ground=24,excluded=false;
const city=gameCity(group,{fwd:()=>[0,0]},()=>ground,()=>excluded,false,stats);
city.install(tile,p);
const run=(x=0)=>city.update({x,z:0,altitudeM:180},.6);
run();
const roof=group.getObjectByName('world-rooftop-equipment');
assert.equal(roof.count,p.roofs.length/8);
assert.equal(roof.count,stats.roofUnits);
assert.ok(roof.geometry.getAttribute('aLayer'));
assert.ok(roof.geometry.getAttribute('aFacade'));
const m=new T.Matrix4();
roof.getMatrixAt(0,m);
assert.ok(Math.abs(m.elements[13]-(24+55+p.roofs[7]/2-.04))<.001);
ground=48;run();roof.getMatrixAt(0,m);
assert.ok(Math.abs(m.elements[13]-(48+55+p.roofs[7]/2-.04))<.001);
excluded=true;run();assert.equal(stats.roofUnits,0);
excluded=false;run();assert.ok(stats.roofUnits>0);
run(3500);assert.equal(stats.roofUnits,0);
run();assert.ok(stats.roofUnits>0);
let disposed=0;
roof.addEventListener('dispose',()=>disposed++);
roof.geometry.addEventListener('dispose',()=>disposed++);
city.install(tile,null);
assert.equal(disposed,1);
city.dispose();
assert.equal(disposed,2);
console.log('PASS roof plan constraints, SF atlas, active quality, elevation, visibility, exclusions and shared equipment disposal');
