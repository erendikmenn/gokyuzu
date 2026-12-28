import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { tankerTrim } from '../src/ground/ramp-fleet.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { station, serviceLayout } from '../src/ground/ramp-traffic.js';
import { loadProps } from './ground-vehicles.mjs';

async function exercise(source, id) {
  const scene = new THREE.Scene(), spec = { id }, stop = {x:20,z:-15,h:322};
  const options = { scene, spec, world:{getGroundHeight:()=>2}, loader:{async loadGLTF(){return {scene:source};}} };
  const ramp = createRamp(options,stop,null);
  await ramp.ready;
  const jacket=scene.getObjectByName('refuelling-hose');
  const hoses = scene.getObjectByName('hoses-and-hitches');
  const parked=hoses.count;
  assert.ok(!jacket.visible);
  const pose = station(stop, .4, .05, -2);
  const t = {phase:'docking',guide:{p:pose},dock:.43,carts:.43,tanker:.43,tug:.43};
  ramp.update(t);
  // Both LODs must keep the same wheelbase after steering and rolling.
  // Check the real low-poly rims against the detailed wheel instances.
  const axle=new THREE.Matrix4(), tanker=scene.getObjectByName('fuel_truck-close');
  const far=scene.getObjectByName('fuel_truck_body').geometry.attributes.position;
  const original=source.getObjectByName('fuel_truck_body').geometry.attributes.position;
  for(const [i,d] of [3.45,-2.6,-3.8].entries()){
    tanker.children[1].getMatrixAt(i*2,axle);
    const z=-d-(i?tankerTrim(id):0);
    assert.ok(Math.abs(axle.elements[14]-z)<.001,'detailed axle station');
    let rim=0;
    for(let j=0;j<original.count;j++){
      if(Math.abs(Math.hypot(original.getY(j)-.52,original.getZ(j)+d)-.52)>.008)continue;
      // The front axle is steered, so opposite rim faces move in z.
      if(i)assert.ok(Math.abs(Math.hypot(far.getY(j)-.52,far.getZ(j)-z)-.52)<.008,'distant tyre radius');
      rim++;
    }
    assert.ok(rim>=32,'source axle remains unchanged');
  }
  let disposed=0;
  assert.equal(source.children.length,5);
  for (const original of source.children) {
    const bodies = scene.getObjectsByProperty('name',original.name+'_body');
    assert.equal(bodies.length,original.name==='baggage_cart'?2:1);
    for (const body of bodies) {
      const base = original.children[0].geometry;
      assert.notEqual(body.geometry,base);
      assert.equal(body.material,original.children[0].material);
      const a=base.attributes.position,b=body.geometry.attributes.position;
      let rotated=0;
      for (let i=0;i<a.count;i++) {
        if (a.getY(i)>.3) continue;
        if (Math.abs(a.getZ(i)-b.getZ(i))>.001) rotated++;
      }
      assert.ok(rotated>=8,'tyres rolling on '+original.name+' '+rotated);
      body.geometry.addEventListener('dispose',()=>disposed++);
    }
  }
  const stairs = scene.getObjectByName('stairs_truck_body').geometry.attributes.position;
  t.phase='loading';t.progress=.65;t.dock=t.carts=t.tanker=1;t.tug=0;
  ramp.update(t);
  const upper = Array.from({length:stairs.count},(_,i)=>i).filter(i=>stairs.getZ(i)>4.24);
  assert.ok(upper.length);
  const sill = Math.max(...upper.map(i=>stairs.getY(i)));
  assert.ok(Math.abs(sill-serviceLayout(id).door[2])<.005,'actual deck meets 1L');
  const positions=scene.getObjectsByProperty('name','baggage_cart_body').map(o=>o.geometry.attributes.position);
  assert.notEqual(positions[0],positions[1]);
  const boxes = scene.getObjectByName('service-equipment');
  const validate=()=>{
    for (const batch of [boxes,hoses]) {
      assert.ok(batch.count<=batch.instanceMatrix.count, 'instance capacity');
      assert.ok(batch.instanceMatrix.array.every(Number.isFinite));
    }
  };
  validate();
  assert.ok(jacket.visible && hoses.count>=parked+17,'fuel line deployed');
  for (let i=0;i<125;i++) ramp.update(null,null,.1);
  assert.ok(!jacket.visible,'fuel line withdrawn');
  assert.equal(hoses.count,parked,'only the parked hardware remains');
  let active=true;
  ramp.setCab({...station(stop,7,-17),floor:3.8,active:()=>active});
  ramp.update(null,null,.1);
  assert.equal(disposed,1);
  assert.ok(!scene.getObjectByName('stairs_truck'));
  ramp.update(t);
  // Count actual bridge sleeves. The replacement stairs now have more
  // individual treads and balusters than the bridge has windows.
  const sleeves=()=>{
    const color=new THREE.Color();
    let total=0;
    for(let i=0;i<boxes.count;i++){
      boxes.getColorAt(i,color);
      if(color.getHex()===0x38516b)total++;
    }
    return total;
  };
  assert.equal(sleeves(),3);
  const near=scene.getObjectByName('tug-close');
  assert.ok(near && near.parent.isLOD && near.children[1].isInstancedMesh);
  assert.equal(near.children[1].count,4);
  assert.ok(near.children[0].geometry.attributes.position.array.every(Number.isFinite));
  validate();
  // The approach ends at a fixed pose. Updating it from the live nose can
  // introduce sub-millimetre changes as the brakes settle on a slope.
  const tyres=near.children[1], wheel=new THREE.Matrix4();
  function steering(phase,k,d,yaw){
    ramp.update({phase,guide:{p:station(stop,d,0,yaw)},tug:k,towAngle:0});
    tyres.getMatrixAt(0,wheel);
    return Math.atan2(-wheel.elements[2],wheel.elements[0]);
  }
  steering('hook',.77,0,0);
  steering('hook',.97,0,0);
  steering('hook',.99,0,0);
  assert.ok(Math.abs(steering('push',1,.00001,.0001))<.001,'pin seats with wheels straight');
  const version=hoses.instanceMatrix.version;
  assert.ok(Math.abs(steering('push',1,.00002,.0002))<.001);
  assert.equal(hoses.instanceMatrix.version,version,'no matrix upload for contact noise');
  assert.ok(Math.abs(steering('towing',1,-.03,.08))>.05,'front wheels follow a real turn');
  active=false;
  ramp.update(t,null,.1);
  assert.ok(scene.getObjectByName('stairs_truck'));
  assert.equal(sleeves(),0, 'suspended bridge removed on terminal unload');
  ramp.dispose();
  assert.equal(disposed,6);
  assert.ok(!scene.children.length);
}

const file = new URL('../'+airportFiles.props,import.meta.url);
if (existsSync(file)) {
  const source = await loadProps(file);
  for (const id of ['a350','a320neo','b737']) await exercise(source,id);
  console.log('PASS real apron GLB: wheels, stairs, hose, bridge fallback, private disposal');
} else console.log('SKIP ground ramp GLB: external airport props unavailable');
