import assert from 'node:assert/strict';
import { Group, PerspectiveCamera } from 'three';
import { setImmediate as flush } from 'node:timers/promises';
import { shipTraffic } from '../src/world-sf/ship-traffic.js';
import { createShips } from '../src/world-sf/ships.js';

const camera = new PerspectiveCamera(), scene = new Group();
const base = { map:{id:'sf'}, daylight:true, quality:{water:'high'}, playable:true };
assert.equal(shipTraffic({...base,quality:{deviceClass:'phone'}},scene), null);
assert.equal(shipTraffic({...base,daylight:false},scene), null);
for (const [id,x,z] of [['sf',-1500,-14500],['tr',1300,1500]]) {
  const ctx={...base,map:{id},regionView:{},nightK:1,playable:false};
  const frame = new Group();
  frame.position.set(8350000,0,-5600000);
  frame.rotation.y = 2.1;
  scene.add(frame);
  const traffic=shipTraffic(ctx,frame);
  camera.position.set(x,300,z);
  traffic.update(5,camera); await flush();
  assert.equal(frame.children.length,0);
  ctx.playable=true;
  traffic.update(2,camera);
  for(let i=0;i<20&&!frame.children.length;i++)await flush();
  const ships=frame.getObjectByName('sf-ships');
  assert.ok(ships);
  const expected = createShips({...ctx,map:{id:id==='tr'?'ist':id}});
  const count=object=>object.children.filter(o=>o.isInstancedMesh&&o.visible).map(o=>[o.name,o.count]);
  for(const water of ['high','simple','medium']){
    const quality={water};
    traffic.setQuality(quality);expected.setQuality(quality);
    traffic.update(1,camera);expected.update(1,camera);
    assert.ok(count(ships).length>0);
    assert.deepEqual(count(ships),count(expected.object));
  }
  const wake=ships.getObjectByName('sf-wakes');
  let freed=0;
  for(const resource of [wake,wake.geometry,wake.material,wake.material.map])
    resource.addEventListener('dispose',()=>freed++);
  traffic.dispose();traffic.dispose();expected.dispose();
  assert.equal(freed,4);
  assert.equal(frame.children.length,0);
  frame.removeFromParent();
}
let resolve,freed=0;
const loading=new Promise(r=>{resolve=r;});
const late=shipTraffic({...base,precompile(object){
  object.getObjectByName('sf-wakes').material.map.addEventListener('dispose',()=>freed++);
  return loading;
}}, scene);
late.update(3,camera);await flush();
late.dispose();resolve();await flush();
assert.equal(scene.children.length,0);
assert.equal(freed,1);
console.log('PASS original harbour traffic in both regional frames, quality changes, departure during compilation');
