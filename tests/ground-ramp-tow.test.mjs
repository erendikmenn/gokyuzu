import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { serviceLayout, rad, station } from '../src/ground/ramp-traffic.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { towPin } from '../src/ground/ramp-fleet.js';
import { airframe } from './ground-airframe.mjs';

const stop={x:0,z:0,h:0};
const library=new T.Group(),tractor=new T.Group();
tractor.name='tug';library.add(tractor);
const loader={loadGLTF:async()=>({scene:library})};
const height=({x,z})=>.027*x-.019*z;
const world={getGroundHeight:(x,z)=>height({x,z})};
const up=new T.Vector3(0,1,0);
const slope=new T.Quaternion().setFromUnitVectors(up,new T.Vector3(-.027,1,.019).normalize());
// Independently rotate the clevis about the chassis datum. A vertical
// pin at the centre height misses the actual bore on inclines.
function pin(p,y,offset=0){
  return new T.Vector3(0,y,-towPin-offset).applyAxisAngle(up,-p.h*rad)
    .applyQuaternion(slope).add(new T.Vector3(p.x,height(p),p.z));
}
const ray=new T.Raycaster(),v=new T.Vector3(),m=new T.Matrix4(),color=new T.Color();
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
for(const id of ['a350','a320neo','b737']){
  const scene=new T.Scene(),ramp=createRamp({scene,loader,world,spec:{id}},stop);
  await ramp.ready;
  const tubes=scene.getObjectByName('hoses-and-hitches');
  const {axle,towOffset=0}=serviceLayout(id);
  const file=new URL('../assets/aircraft/'+id+'/'+id+'.glb',import.meta.url);
  const model=existsSync(file)?airframe(file):null;
  if(!model)console.log('SKIP external nose occlusion',id);
  const swivel=model?.root.getObjectByName(id==='a350'?'truck_nose':'gear_nose_piston');
  const rest=swivel?.quaternion.clone();
  for(let frame=0;frame<=240;frame++){
    const towAngle=(frame-120)*1.1/120;
    const p=station(stop,-frame*.24,Math.sin(frame*.037)*7,frame*.42);
    const t={phase:'towing',tug:1,guide:{p},towAngle};
    ramp.update(t);
    const eye=station({...p,h:p.h+towAngle/rad},towOffset);
    const target=new T.Vector3(eye.x,height(p)+axle,eye.z);
    const tug=ramp.actors.tug;
    let wheels=0,rod=0,firstGap;
    const bogie=new T.Vector3();
    for(let i=0;i<tubes.count;i++){
      tubes.getColorAt(i,color);
      tubes.getMatrixAt(i,m);
      if(color.getHex()===0xf6b430){
        assert.ok(v.set(0,0,.5).applyMatrix4(m).distanceTo(target)<.00005,'eye on the steered axle');
        rod++;
      }
      if(color.getHex()===0xc8d2d7 && Math.abs(v.setFromMatrixColumn(m,0).length()-.094)<.0001){
        assert.ok(v.setFromMatrixPosition(m).distanceTo(pin(tug,.638))<.00005);
        for(const s of [-1,1])
          assert.ok(v.set(0,0,s*.5).applyMatrix4(m).distanceTo(pin(tug,.638+s*.241))<.00005);
        rod++;
      }
      if(color.getHex()===0x202529 && v.setFromMatrixColumn(m,0).length()>.3){
        bogie.add(v.setFromMatrixPosition(m));wheels++;
        let gap=Infinity;
        const tyre=tubes.geometry.attributes.position;
        for(let j=0;j<tyre.count;j++){
          v.fromBufferAttribute(tyre,j).applyMatrix4(m);
          gap=Math.min(gap,v.y-height(v));
        }
        firstGap??=gap;
        assert.ok(gap>.13 && gap<.25,'both support tyres lifted clear of grade');
        assert.ok(Math.abs(firstGap-gap)<.00005,'cross axle follows camber');
      }
    }
    assert.equal(rod,2);assert.equal(wheels,2);
    bogie.multiplyScalar(.5);
    const carried=pin(tug,.6,.145).lerp(target,.351);
    const right=.027*Math.cos(eye.h*rad)-.019*Math.sin(eye.h*rad);
    carried.y=Math.max(carried.y-.24,height(carried)+.285*Math.hypot(1,right));
    assert.ok(bogie.distanceTo(carried)<.00005,'axle folds up to the ram with a minimum road clearance');
    if(frame%60)continue;
    // Check the visible shear joint and pin against the actual exterior.
    t.guide.p=stop;
    if(swivel){
      swivel.quaternion.copy(rest);swivel.rotateY(-towAngle);
      model.root.updateMatrixWorld();
    }
    for(const phase of ['push','towing']){
      t.phase=phase;ramp.update(t);scene.updateMatrixWorld();
      const {eye,focus}=serviceShot(t,id,ramp.actors,camera.aspect);
      camera.position.copy(eye);camera.lookAt(focus.x,focus.y,focus.z);camera.updateMatrixWorld();
      const end=station({...stop,h:towAngle/rad},towOffset);
      const a=pin(ramp.actors.tug,.83);
      const b=pin(ramp.actors.tug,.6,.145).lerp(new T.Vector3(end.x,axle,end.z),.729);
      assert.ok(Math.abs(a.clone().project(camera).x-b.clone().project(camera).x)*680>90);
      for(const point of [a,b]){
        ray.set(camera.position,v.subVectors(point,camera.position).normalize());
        const hit=ray.intersectObjects([tubes,scene.getObjectByName('tug-close'),...(model?.tris??[])],true)[0];
        assert.ok(hit.object===tubes && hit.point.distanceTo(point)<.17,'joint clear of tyre and bumper');
      }
    }
  }
  ramp.dispose();model?.dispose();
}
console.log('PASS 723 inclined tow poses and both visible joints in 30 service views');

// Run the actual hook and release in reverse order on a cross slope.
// Measure rubber and soft shadows, not just the shared axle origin.
for(const h of [0,164,271]){
  const scene=new T.Scene(),nose={...stop,h};
  const ramp=createRamp({scene,loader,world,spec:{id:'a350'}},nose);
  await ramp.ready;
  const tubes=scene.getObjectByName('hoses-and-hitches'),shade=scene.getObjectByName('apron-contact');
  const pos=tubes.geometry.attributes.position;
  const path=[];
  for(let i=0;i<=80;i++){
    const frame=Math.min(i,80-i),tug=1-.043*(1-frame/40);
    ramp.update({phase:i<=40?'hook':'unhook',tug,guide:{p:nose}});
    let count=0;
    const feet=[];
    for(let j=0;j<tubes.count;j++){
      tubes.getMatrixAt(j,m);tubes.getColorAt(j,color);
      if(color.getHex()!==0x202529 || v.setFromMatrixColumn(m,0).length()<.3)continue;
      let gap=Infinity;
      for(let a=0;a<pos.count;a++){
        v.fromBufferAttribute(pos,a).applyMatrix4(m);
        gap=Math.min(gap,v.y-height(v));
      }
      assert.ok(gap>.0009,'tyre never pierces pavement');
      if(!frame)assert.ok(gap<.0011,'placed on pavement before load');
      if(frame===40)assert.ok(gap>.13,'stowed');
      const foot=new T.Vector3().setFromMatrixPosition(m);
      foot.y=height(foot)+.026;
      let alpha;
      for(let k=0;k<shade.count;k++){
        shade.getMatrixAt(k,m);
        if(v.setFromMatrixPosition(m).distanceTo(foot)>.00005)continue;
        alpha=shade.geometry.attributes.color.getW(k);
        for(const x of [-1,1])for(const z of [-1,1]){
          v.set(x,0,z).applyMatrix4(m);
          assert.ok(Math.abs(v.y-height(v)-.026)<.00005);
        }
      }
      assert.ok(alpha>0 && (frame || alpha>.8) && (frame!==40 || alpha<.2));
      if(i>0){
        const previous=path[i<=40?frame-1:frame+1][count];
        assert.ok(Math.abs(gap-previous)<.014,'continuous lift');
        assert.ok((i<=40?gap-previous:previous-gap)>-.00005,'no reversal');
      }
      if(i>40)assert.ok(Math.abs(gap-path[frame][count])<.00005,'reverse stroke');
      feet[count++]=gap;
    }
    assert.equal(count,2);
    path[frame]=feet;
  }
  ramp.dispose();
}
console.log('PASS 243 crossfall hook and release frames, paired support tyres and projected shadows');
