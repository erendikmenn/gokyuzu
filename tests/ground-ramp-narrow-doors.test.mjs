import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { rampDoors } from '../src/ground/ramp-doors.js';
import { serviceLayout } from '../src/ground/ramp-traffic.js';
import { airframe } from './ground-airframe.mjs';

for(const id of ['a320neo','b737'])for(const lod of ['','.phone']){
  const file=new URL('../assets/aircraft/'+id+'/'+id+lod+'.glb',import.meta.url);
  if(!existsSync(file)){console.log('SKIP',id+lod);continue;}
  const model=airframe(file), {root}=model;
  const mesh=root.getObjectByName('fuselage').children[0], source=mesh.geometry;
  const other=mesh.clone(), doors=rampDoors(id);
  const {door,hold}=serviceLayout(id);
  const eye=new T.Vector3(), ray=new T.Raycaster();
  function depth([d,x,h]){
    const side=Math.sign(x);
    eye.set(4*side,h+.61,-d);
    ray.set(eye,new T.Vector3(-side,0,0));
    const [hit]=ray.intersectObject(mesh,true);
    assert.ok(hit);
    return hit.point.x*side;
  }
  const closed=[depth(door),depth(hold)];
  const both={'1L':1,AFT:1};
  let disposed=0;
  doors.update(root,0,1);
  assert.equal(mesh.geometry,source);
  doors.update(root,both,0);
  root.updateMatrixWorld(true);
  assert.notEqual(mesh.geometry,source);
  assert.equal(other.geometry,source);
  for(const [i,p] of [door,hold].entries())
    assert.ok(Math.abs(depth(p)-closed[i])<.0001,'original skin at rest');
  const opening=root.getObjectByName('apron-doors');
  let meshes=0;
  opening.traverse(o=>{
    if(!o.isMesh)return;
    meshes++;
    if(o.material===mesh.material){
      assert.deepEqual(Object.keys(o.geometry.attributes),Object.keys(source.attributes));
      assert.ok(o.geometry.attributes.uv && o.geometry.attributes.normal);
      if(id==='a320neo')assert.ok(o.geometry.attributes.color);
    }
    for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
    o.geometry.addEventListener('dispose',()=>disposed++);
  });
  assert.equal(meshes,7);
  mesh.geometry.addEventListener('dispose',()=>disposed++);
  const glbSize=source.attributes.position.count;
  assert.ok(mesh.geometry.attributes.position.count<glbSize*1.2);
  for(let i=0;i<30;i++)doors.update(root,{AFT:1},.1);
  root.updateMatrixWorld(true);
  assert.ok(Math.abs(depth(door)-closed[0])<.0001);
  assert.ok(depth(hold)<.3,'clear line of sight into the hold');
  for(let i=0;i<30;i++)doors.update(root,both,.1);
  root.updateMatrixWorld(true);
  assert.ok(depth(door)<.3,'clear line of sight into the door');
  assert.ok(depth(hold)<.3);
  for(let i=0;i<31;i++)doors.update(root,0,.1);
  assert.equal(mesh.geometry,source);
  assert.equal(disposed,8);
  assert.equal(root.getObjectByName('apron-doors'),undefined);
  doors.update(root,both,1);
  doors.update(null,0,0);
  assert.equal(mesh.geometry,source);
  model.dispose();
  console.log('PASS',id+lod,'two moving skin panels, cargo before 1L, restoration and model swap');
}
