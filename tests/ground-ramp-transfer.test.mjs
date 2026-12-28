import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { bindDoors } from '../src/aircraft/a350/doors.js';
import { rampDoors } from '../src/ground/ramp-doors.js';
import { createRamp } from '../src/ground/ramp.js';
import { serviceLayout } from '../src/ground/ramp-traffic.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { airframe } from './ground-airframe.mjs';

const library=new T.Group();
for(const name of ['baggage_tractor','baggage_cart','fuel_truck','tug','stairs_truck']){
  const obj=new T.Group();obj.name=name;library.add(obj);
}
const loader={loadGLTF:async()=>({scene:library})};
const nose={x:0,z:0,h:0},guide={p:nose};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
const m=new T.Matrix4(),v=new T.Vector3(),ray=new T.Raycaster();
const point=(x,z)=>new T.Vector3(x,.316,z).applyMatrix4(m);
const visible=(p,meshes)=>{
  ray.set(camera.position,v.subVectors(p,camera.position).normalize());
  ray.far=p.distanceTo(camera.position)-.002;
  return !ray.intersectObjects(meshes,false).length;
};

for(const id of ['a350','a320neo','b737']){
  const url=new URL('../assets/aircraft/'+id+'/'+id+'.glb',import.meta.url);
  const model=existsSync(url)?airframe(url):null;
  const service=rampDoors(id);
  if(!model)console.log('SKIP aircraft occlusion',id);
  else{
    if(id==='a350')bindDoors(model.root,[model.root.getObjectByName('door_AFT')])(3,{doors:1},true);
    else service.update(model.root,{AFT:1},3);
    model.root.updateMatrixWorld(true);
  }
  const scene=new T.Scene(),gate={...nose,id:'25',stop:nose};
  const world={terrain:{fields:[{gate,regional:'tr'}]},getGroundHeight:()=>0};
  const ramp=createRamp({scene,loader,world,spec:{id}},{...nose,ref:gate.id});
  await ramp.ready;
  const dock={guide,dock:1,carts:1,count:60};
  const [d,x]=serviceLayout(id).hold;
  const trim=scene.getObjectByName('baggage-fittings');
  const carts=scene.getObjectsByProperty('name','baggage_cart-close').map(o=>o.children[0]);
  const shot=serviceShot({...dock,phase:'loading'},id,ramp.actors,camera.aspect);
  camera.position.copy(shot.eye);camera.lookAt(shot.focus.x,shot.focus.y,shot.focus.z);
  camera.updateMatrixWorld();
  const frame=(phase,progress,bags)=>{
    ramp.update({...dock,phase,progress,bags});
    scene.updateMatrixWorld(true);
  };
  ramp.update({guide,phase:'connect',count:60,bags:0});
  assert.equal(trim.count,0,'no cases until dispatched');
  frame('empty',0,0);
  const foot=scene.getObjectByName('baggage_cart').position.x-1.42;
  assert.equal(trim.count,16);
  const lod=trim.parent.parent;
  assert.ok(lod.isLOD);
  for(const [metres,detail] of [[4,true],[108,false],[99,false],[84,true]]){
    const eye=camera.position.clone();
    camera.position.copy(lod.position);camera.position.y+=metres;
    camera.updateMatrixWorld();lod.update(camera);
    const shown=[];
    scene.traverseVisible(o=>{if(o.name.startsWith('baggage-'))shown.push(o.name);});
    assert.equal(shown.includes('baggage-fittings'),detail);
    assert.ok(shown.includes('baggage-shell') && shown.includes('baggage-fabric'));
    assert.ok(trim.matrixWorld.equals(scene.getObjectByName('baggage-fabric').matrixWorld));
    camera.position.copy(eye);camera.updateMatrixWorld();
  }
  let clear=0;
  for(let i=0;i<trim.count;i++){
    trim.getMatrixAt(i,m);
    if(m.elements[13]<1)continue;
    for(let u=-2;u<=2;u++)for(let w=-2;w<=2;w++)
      if(visible(point(u*.085,w*.1),carts))clear++;
  }
  assert.equal(clear,200,'top tier labels clear both cart rails');
  const geometry=[];
  model?.root.traverseVisible(o=>{if(o.isMesh)geometry.push(o);});
  scene.traverse(o=>{if(o.isLOD)o.update(camera);});
  scene.traverseVisible(o=>{if(o.isMesh && !o.material.transparent)geometry.push(o);});

  // Sample the real five-second transfer at 20 Hz. Test a point above
  // the lid of each moving case against the open GLB, rails, trailer,
  // other bags and lamp posts. A completed flight must show an empty belt.
  for(const phase of ['loading','unloading']){
    let occupied=0,four=0;
    const crossed=new Set();
    if(phase==='unloading')frame('unload',0,60);
    for(let k=0;k<=100;k++){
      frame(phase,k/100,phase==='loading'?Math.floor(k*.6):60-Math.floor(k*.6));
      let count=0;
      for(let j=0;j<trim.count;j++){
        trim.getMatrixAt(j,m);
        if(m.elements[12]<x+.13 || m.elements[12]>foot)continue;
        assert.ok(Math.abs(m.elements[14]+d)<.001,'centred on incline');
        const lid=point(0,0), ndc=lid.clone().project(camera);
        assert.ok(ndc.x>-.52 && ndc.x<.822 && ndc.y<.756 && ndc.y>-.90);
        const delta=point(-.21,0).project(camera).sub(point(.21,0).project(camera));
        const width=Math.hypot(delta.x*680,delta.y*384);
        assert.ok(width>15,'case narrower than 15 pixels');
        assert.ok(visible(lid,geometry),[id,phase,k,j,'lid blocked'].join(' '));
        count++;
        crossed.add(j);
      }
      if(count)occupied++;
      if(count>=4)four++;
    }
    assert.equal(crossed.size,16);
    assert.ok(occupied>=83 && four>=52,'sustained stream on the visible incline');
    assert.equal(trim.count,phase==='loading'?0:16);
    console.log('PASS',id,phase,occupied,'frames with cases,',four,'with at least four');
  }
  ramp.dispose();
  service.reset();
  model?.dispose();
}
