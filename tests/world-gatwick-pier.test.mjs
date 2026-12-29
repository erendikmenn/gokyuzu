import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, Scene, Vector2, Vector3 } from 'three';
import { apronSpill } from '../src/maps/world/world-airfield-lights.js';
import { apronLightAt } from '../src/world-sf/airfield-ramp.js';
import { pierSix, pierSixKey, pierSixMesh } from '../src/maps/world/gatwick-pier.js';
import { inside } from '../src/maps/world/world-airfield-clearance.js';

const p=(x,y)=>new Vector2(x,y);
const hall=(width,depth)=>[p(-width,-depth),p(width,-depth),p(width,depth),p(-width,depth)];
const field={icao:'EGKK',x:120,z:-45},utm={fwd:()=>[120,45]};
const ways=[[p(0,-90),p(0,84)]];
const plan={taxiRefs:['L'],buildings:[[20,hall(180,6)],[35,hall(115,7)]]};
const fit=(patch={},paths=ways,f=field,ok=()=>true)=>
  pierSix({...plan,...patch},utm,f,paths,x=>x,ok);
const span=fit();
assert.equal(span.sections.size,2);
for(const ends of span.sections.values()){
  assert.equal(ends.length,2);
  for (const [r] of ends) assert.ok(!inside(0,0,r));
}
assert.deepEqual(span.center.toArray(),[0,0]);
assert.equal(fit({},ways,{...field,icao:'EGLL'}),undefined);
assert.equal(fit({taxiRefs:['K']}),undefined);
assert.equal(fit({omitTaxi:[0]}),undefined);
assert.equal(fit({},[[p(7,-80),p(7,80)]]),undefined);
assert.equal(fit({},[[p(0,-8),p(0,50)]]),undefined);
assert.equal(fit({buildings:plan.buildings.slice(1)}),undefined);
assert.equal(fit({buildings:[[20,hall(180,16)],plan.buildings[1]]}),undefined);
assert.equal(fit({},ways,field,(_,i)=>i===0),undefined,'never open only one of two overlapping shells');

const grid={x:120,z:-45,a:1,b:0,k:0,d:1,key:(x,z)=>42+x+z};
function prism(h=27,w=98,s=7,u=0) {
  return {anchors:[u,0,4],pos:[-w,h,-s,w,35,-s,w,h,s,-w,35,s]};
}
assert.equal(pierSixKey(span,field,grid,prism()),42);
for(const other of [prism(0),prism(27,48),prism(27,98,17),prism(27,98,7,15),{}]){
  assert.equal(pierSixKey(span,field,grid,other),undefined);
}
for(const night of [0,1]){
  const mesh=pierSixMesh(span,night),g=mesh.geometry;
  assert.ok(g.index.count>0 && g.index.count<16000 && !mesh.material.map);
  const pos=g.attributes.position,colors=g.attributes.color;
  assert.equal(pos.count,colors.count);
  assert.ok([...g.index.array].every(n=>n<pos.count));
  let clearance=Infinity,top=0;
  for(let i=0;i<pos.count;i++){
    if(Math.abs(pos.getX(i))<40)clearance=Math.min(clearance,pos.getY(i));
    top=Math.max(top,pos.getY(i));
  }
  assert.equal(clearance,22);
  assert.ok(top>32 && top<34);
  assert.ok(g.attributes.normal.array.every(Number.isFinite));
  if(night)assert.ok(mesh.material.isMeshBasicMaterial,'glass remains lit');
  mesh.geometry.dispose();
  mesh.material.dispose();
}
// Light follows the actual span, even without a lamp-bearing apron on
// this page. Its geometry, the direction of travel and WebGPU stay intact.
const scene=new Scene(),surface=new Mesh(undefined,new MeshStandardMaterial());
scene.add(surface);
surface.position.set(150,85,-301);
surface.rotation.y=.72;
scene.updateMatrixWorld(true);
const sample=(x,z,y=4)=>apronLightAt(surface.localToWorld(new Vector3(x,y,z)),scene);
const webgl={...field,renderer:{isWebGLRenderer:true}};
const illuminate=(host,night,overhead)=>apronSpill(null,null,host,true,night,[surface],overhead);
const key=surface.material.customProgramCacheKey();
illuminate(webgl,0,span.spill);
illuminate({...field,renderer:{isWebGPURenderer:true}},1,span.spill);
illuminate(webgl,1,null);
assert.equal(surface.material.customProgramCacheKey(),key);
assert.equal(sample(0,0),0);
assert.equal(illuminate(webgl,1,span.spill),undefined,'no added overlay mesh');
assert.ok(sample(0,0)>.5 && sample(0,0)<1);
assert.ok(sample(36,0)>.5 && sample(-36,0)>.5);
assert.ok(sample(0,30)>0 && sample(0,30)<sample(0,0));
assert.equal(sample(0,75),0);
assert.equal(sample(0,0,31),0);
assert.equal(scene.children.length,1);
surface.geometry.dispose();
surface.material.dispose();
assert.equal(sample(0,0),0,'unloaded span cannot light a returning flight');
console.log('PASS Gatwick span requires two verified supports and taxiway L, 22 m clearance, city overlap and night geometry');
