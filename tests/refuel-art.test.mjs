import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Mesh, MeshBasicMaterial, BoxGeometry, Vector3 } from 'three';
import { createServiceLine } from '../src/refuel/service-line.js';
import { createTankerArt } from '../src/refuel/tanker.js';

function fixture() {
  const plane=new Group(), rig=new Group();
  plane.position.set(331400,2180,101400);
  plane.rotation.set(0,.65,.06,'YXZ');
  rig.position.set(0,-16,62).applyQuaternion(plane.quaternion).add(plane.position);
  rig.rotation.set(-.21,.65,-.3,'YXZ');
  const s={tank:plane.position, zone:rig.position, elapsed:10, distance:0,
    heading:-.65, departure:0, link:1, captured:true, status:'flying', progress:.2};
  return {plane,rig,s};
}

test('a single moving line stays attached near large world coordinates and releases cleanly', () => {
  for (const night of [false,true]) {
    const {plane,rig,s}=fixture();
    const {line,update}=createServiceLine(night);
    const geometry=line.geometry;
    const pos=geometry.getAttribute('position');
    assert.ok(geometry.index.count/3<=1300);
    const tip=()=>{
      const midpoint=new Vector3(), p=new Vector3();
      for (let j=pos.count-10;j<pos.count;j++) midpoint.add(p.fromBufferAttribute(pos,j));
      return midpoint.multiplyScalar(.1).add(line.position);
    };
    for (let i=0;i<40;i++) {
      rig.position.x+=.08;
      rig.rotation.z+=.01;
      update(s,plane,65,rig,rig.position);
      assert.equal(line.geometry,geometry);
      assert.equal(geometry.getAttribute('position'),pos);
      assert.ok(line.visible && pos.array.every(Number.isFinite));
      const target=new Vector3(0,.6,.9).applyQuaternion(rig.quaternion).add(rig.position);
      assert.ok(tip().distanceTo(target)<.001,'visual latch matches the rendered avatar');
    }
    s.link=0; s.departure=2;
    update(s,plane,120,rig,rig.position);
    assert.ok(tip().distanceTo(rig.position)>12);
    s.departure=4;
    update(s,plane,150,rig,rig.position);
    assert.ok(!line.visible);
    s.departure=0;
    update(s,plane,6000,rig,rig.position);
    assert.ok(!line.visible);
  }
});

test('the local onward model shares its assets, coexists with another request and leaves no objects on reset', async () => {
  const calls=[], scene=new Scene();
  const loader={ async loadGLTF(path) {
    calls.push(path);
    const root=new Group();
    root.add(new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial()));
    return {scene:root};
  }};
  const {s,rig}=fixture(), camera={position:rig.position.clone()};
  const art=createTankerArt(scene,loader);
  await art.load();
  assert.equal(calls.length,1);
  art.update(s,.1,camera,true,rig,rig.position);
  await Promise.resolve();
  art.update(s,.1,camera,true,rig,rig.position);
  assert.equal(calls.length,2);
  const items = art.group.getObjectByName('gok01').children;
  assert.equal(items.filter(m=>m.visible).length,1);
  assert.ok(art.group.getObjectByName('gok01-service-line').visible);
  s.status='transit'; s.link=0; s.departure=7;
  art.continueOnward();
  art.hide();
  const old=scene.getObjectByName('gok01-onward');
  assert.equal(old.children[1].children[0].geometry,items[1].children[0].geometry);
  s.tank.x+=100;
  art.updateOnward(s,.1,camera);
  assert.ok(old.position.distanceTo(s.tank)<.01);
  await art.load();
  const next=fixture();
  art.update(next.s,.1,camera,true,next.rig,next.rig.position);
  assert.equal(scene.children.length,2);
  next.s.elapsed=.02;
  next.s.tank.z-=6900;
  art.update(next.s,.1,camera,true,next.rig,next.rig.position);
  const oldFade=old.children[0].children[0].material;
  let disposed=0;
  oldFade.addEventListener('dispose',()=>disposed++);
  assert.equal(items[0].children[0].material.opacity,0);
  assert.equal(oldFade.opacity,1,'independent opacity on the previous transit');
  assert.equal(calls.length,2);
  art.hide();
  art.clearOnward();
  assert.equal(scene.children.length,0);
  assert.equal(disposed,1);
});
