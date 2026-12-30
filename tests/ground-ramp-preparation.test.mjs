import assert from 'node:assert/strict';
import * as T from 'three';
import {baggageRun} from '../src/ground/baggage-transfer.js';
import spec from '../src/aircraft/a350/spec.js';
import {createRamp} from '../src/ground/ramp.js';

const library=new T.Group(),stop={x:10,z:80,h:0},world={getGroundHeight:()=>4};
for(const name of ['tug','fuel_truck','baggage_tractor','baggage_cart','stairs_truck']){
  const model=new T.Group();
  model.name=name;
  library.add(model);
}
function start(paced=true){
  const scene=new T.Scene(),steps=[];
  const pause=paced?()=>new Promise(resolve=>steps.push(resolve)):null;
  let requests=0;
  const loader={async loadGLTF(url,options){
    assert.equal(++requests,1);
    assert.equal(options?.pause??null,pause);
    return {scene:library};
  }};
  const ramp=createRamp({scene,world,loader,spec,pause},stop,null);
  const step=async()=>{
    assert.equal(steps.length,1);
    steps.shift()();
    await Promise.resolve();
  };
  return {scene,ramp,step,steps};
}

// Before decode, then after each partly prepared vehicle, including the
// frame after cart two but before presentation. No rig at the map origin.
for(let cut=-1;cut<=5;cut++){
  const {scene,ramp,step,steps}=start();
  if(cut>=0)await Promise.resolve();
  for(let i=0;i<cut;i++)await step();
  const visible=[];
  scene.traverseVisible(obj=>visible.push(obj));
  assert.deepEqual(visible,[scene]);
  let releases=0;
  if(cut>0)scene.getObjectByName('tug-close').children[0].geometry
    .addEventListener('dispose',()=>releases++);
  ramp.dispose();
  ramp.dispose();
  if(cut>=0)await step();
  await ramp.ready;
  assert.equal(steps.length,0);
  assert.equal(scene.children.length,0);
  assert.equal(releases,cut>0?1:0);
}

const parked=start(false),arrival=start();
await parked.ramp.ready;
for(let i=0;i<6;i++)await arrival.step();
await arrival.ramp.ready;
assert.equal(arrival.scene.getObjectByName('ground-ops').visible,true);
for(const name of ['tug','fuel_truck','baggage_tractor','baggage_cart','stairs_truck']){
  const poses=({scene})=>scene.getObjectsByProperty('name',name)
    .map(m=>[m.position.toArray(),m.quaternion.toArray(),m.visible]);
  assert.equal(poses(arrival).length,name==='baggage_cart'?2:1);
  assert.deepEqual(poses(arrival),poses(parked));
}
parked.ramp.dispose();
arrival.ramp.dispose();

// Joining in the middle of a paused preparation publishes the current
// gate and service state once. A late bridge must suppress the stairs.
const {ramp,scene,step,steps}=start();
await Promise.resolve();
await step();
await step();
ramp.setCab({x:-11.4,z:80,floor:4});
const trip={phase:'taxi',guide:{p:stop},dock:0,carts:0,tanker:0,tug:0};
ramp.update(trip);
await step();
assert.equal(steps.length,0);
await ramp.ready;
assert.equal(scene.getObjectByName('stairs_truck'),undefined);
const equipment=scene.getObjectByName('service-equipment');
const train=scene.getObjectsByProperty('name','baggage_cart-close');
assert.ok(equipment);
assert.equal(train.length,2);
Object.assign(trip,{phase:'loading',carts:1,dock:1,count:60});
const transfer=baggageRun(spec.id,60);
for(let i=0;i<=60;i++)ramp.update({...trip,bags:transfer.seek(true,i/60),transfer});
ramp.update(null);
assert.deepEqual(scene.getObjectsByProperty('name','service-equipment'),[equipment]);
assert.deepEqual(scene.getObjectsByProperty('name','baggage_cart-close'),train);
assert.equal(scene.getObjectsByProperty('name','tug').length,1);
ramp.dispose();
assert.equal(scene.children.length,0);
console.log('PASS staggered fleet, abandonment, late bridge and unique baggage train');
