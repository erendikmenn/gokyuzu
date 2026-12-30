import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { station } from '../src/ground/ramp-traffic.js';
import { airframe } from './ground-airframe.mjs';

const p={x:0,z:0,h:0}, world={getGroundHeight:()=>0};
const library=new T.Group();
for(const name of ['tug','stairs_truck','fuel_truck','baggage_cart','baggage_tractor']){
  const group=new T.Group();group.name=name;library.add(group);
}
const loader={loadGLTF:async()=>({scene:library})};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
const c=new T.Color(),v=new T.Vector3(),m=new T.Matrix4(),ray=new T.Raycaster();
for(const id of ['a350','a320neo','b737']){
  const scene=new T.Scene(),ramp=createRamp({scene,world,loader,spec:{id}},p);
  await ramp.ready;
  const body=scene.getObjectByName('ramp-marshal'),tug=scene.getObjectByName('tug-close');
  const {position,color}=body.geometry.attributes;
  const soles=[],wands=[];
  for(let i=0;i<position.count;i++){
    const n=c.fromBufferAttribute(color,i).getHex();
    if(n===0x161b22)soles.push(i);
    if(n===0xff5518)wands.push(i);
  }
  assert.ok(soles.length && wands.length);
  const draw=(phase,tug=0,guide={p})=>{
    const t={phase,tug,guide};
    ramp.update(t);
    scene.updateMatrixWorld(true);
    return t;
  };
  draw('taxi',0,{p,left:3});
  const span=()=>new T.Box3().setFromPoints(wands.filter(i=>position.getY(i)>2.06)
    .map(i=>new T.Vector3().fromBufferAttribute(position,i))).getSize(v).x;
  assert.ok(span()>1.2,'forward wands apart');
  draw('taxi',0,{p,ready:true});
  assert.ok(span()>.1 && span()<.47,'stop wands crossed above the helmet');
  let previous,last,high=0;
  for(let frame=0;frame<=1020;frame++){
    const outgoing=frame<=480, k=outgoing?frame/480:(1020-frame)/540;
    draw(outgoing?'hook':'unhook',k);
    const centre=body.getWorldPosition(new T.Vector3());
    v.copy(centre).applyMatrix4(m.copy(tug.matrixWorld).invert());
    assert.ok(Math.hypot(Math.max(0,Math.abs(v.x)-1.55),Math.max(0,Math.abs(v.z)-3.36))>3);
    if(previous)assert.ok(previous.distanceTo(centre)*60<1.55,'walking speed');
    previous=centre;
    const boots=[new T.Box3(),new T.Box3()];
    for(const i of soles){
      v.fromBufferAttribute(position,i);
      boots[+(v.x>0)].expandByPoint(v.applyMatrix4(body.matrixWorld));
    }
    const [a,b]=boots.map(b=>b.min.y);
    assert.ok(Math.abs(Math.min(a,b))<1e-5,'one sole planted, neither below ground');
    high=Math.max(high,a,b);
    if(k>.09 && k<.75)for(const [i,foot] of boots.entries()){
      if(last[i].min.y<.00001 && foot.min.y<.00001)
        assert.ok(last[i].min.distanceTo(foot.min)<.0001,'no sliding during a step');
    }
    last=boots;
  }
  assert.ok(high>.1 && high<.12);
  const file=new URL('../assets/aircraft/'+id+'/'+id+'.glb',import.meta.url);
  const model=existsSync(file)?airframe(file):null;
  if(!model)console.log('SKIP external nose occlusion',id);
  for(const phase of ['push','towing']){
    const t=draw(phase,1),version=position.version;
    const {eye,focus}=serviceShot(t,id,ramp.actors,camera.aspect);
    camera.position.copy(eye);camera.lookAt(focus.x,focus.y,focus.z);camera.updateMatrixWorld();
    scene.traverse(o=>{if(o.isLOD)o.update(camera);});
    const opaque=model?[...model.tris]:[];
    scene.traverseVisible(o=>{if(o.isMesh && !o.material.transparent)opaque.push(o);});
    const bounds=new T.Box3().setFromObject(body,true);
    assert.ok(bounds.max.y>1.8 && bounds.max.y<1.86);
    const point=y=>body.localToWorld(new T.Vector3(0,y,0));
    const px=(point(bounds.max.y).project(camera).y-point(0).project(camera).y)*384;
    assert.ok(px>84 && px<102);
    for(const height of [.97,1.21,1.61,1.73]){
      const target=point(height);
      assert.ok(Math.abs(v.copy(target).project(camera).x)<.835);
      ray.set(camera.position,v.subVectors(target,camera.position).normalize());
      assert.ok(ray.intersectObjects(opaque,false)[0]?.object===body,'visible torso and head');
    }
    for(let i=0;i<30;i++)draw(phase,1);
    assert.equal(position.version,version,'no walking upload while watching the tug');
  }
  camera.position.set(0,0,170);camera.updateMatrixWorld();body.parent.update(camera);
  assert.equal(body.visible,false);
  ramp.dispose();model?.dispose();
}
console.log('PASS signal poses, 3063 walking frames, grounded boots, tug separation and crew sightlines');
