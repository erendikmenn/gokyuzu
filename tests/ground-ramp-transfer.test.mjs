import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { bindDoors } from '../src/aircraft/a350/doors.js';
import { rampDoors } from '../src/ground/ramp-doors.js';
import { baggageRun } from '../src/ground/baggage-transfer.js';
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
const point=(x,z)=>new T.Vector3(x,.218,z).applyMatrix4(m);
// Handles can face either way. Sample the same physical end from the
// outboard camera, including the spinner housings on reversed cases.
function outboard(x,y) {
  const toEye=camera.position.clone().sub(new T.Vector3().setFromMatrixPosition(m));
  const side=toEye.dot(new T.Vector3().setFromMatrixColumn(m,2))<0?-1:1;
  return new T.Vector3(x,y,side*.274).applyMatrix4(m);
}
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
  const frame=(phase,progress,bags,transfer)=>{
    ramp.update({...dock,phase,progress,bags,transfer});
    scene.updateMatrixWorld(true);
  };
  ramp.update({guide,phase:'connect',count:60,bags:0});
  assert.equal(trim.count,0,'no cases until dispatched');
  frame('empty',0,0);
  const foot=scene.getObjectByName('baggage_cart').position.x-1.42;
  assert.equal(trim.count,60);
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
    if(m.elements[13]<1.86)continue;
    for(let u=-2;u<=2;u++)for(let w=-2;w<=2;w++)
      if(visible(point(u*.085,w*.1),carts))clear++;
  }
  assert.equal(clear,300,'top tier labels clear both cart rails');
  const geometry=[];
  model?.root.traverseVisible(o=>{
    if(o.isMesh){o.geometry.computeBoundingBox();geometry.push(o);}
  });
  scene.traverse(o=>{if(o.isLOD)o.update(camera);});
  scene.traverseVisible(o=>{if(o.isMesh && !o.material.transparent)geometry.push(o);});

  // Look through the ladder frame from the unmodified service shot. A
  // populated instance buffer alone cannot prove that all 60 are readable.
  const hard=scene.getObjectByName('baggage-shell'), fabric=scene.getObjectByName('baggage-fabric');
  let least=25,hardIndex=0,fabricIndex=0;
  for(let i=0;i<60;i++){
    trim.getMatrixAt(i,m);
    const soft=i%3===1;
    const shell=soft?fabric:hard, index=soft?fabricIndex++:hardIndex++;
    let samples=0;
    for(let u=-2;u<=2;u++)for(let h=0;h<5;h++){
      const p=outboard(.075*u,.036+h*.034);
      const ndc=p.clone().project(camera);
      if(ndc.x<=-.52 || ndc.x>=.822 || ndc.y>=.756 || ndc.y<=-.90)continue;
      // Require a real first hit on this case. A wheel or grip attached to
      // the same shell is valid, but a neighbouring case or a gap is not.
      ray.set(camera.position,v.subVectors(p,camera.position).normalize());
      ray.far=camera.position.distanceTo(p)+.08;
      const hit=ray.intersectObjects(geometry,false)[0];
      if((hit?.object===trim && hit.instanceId===i) ||
         (hit?.object===shell && hit.instanceId===index))samples++;
    }
    least=Math.min(least,samples);
    assert.ok(samples>=10,[id,i,'only',samples,'outboard samples visible'].join(' '));
  }
  console.log('PASS',id,'60 individually visible cases, at least',least,'of 25 outboard samples');

  // Revisit the four counter readings in the LTAC captures. A case
  // behind the sill may still be rendered while the cross-bed turns it.
  // It must never inflate the apron count or its visibility score.
  const run=baggageRun(id,60), times=[];
  let tick=0;
  for(const target of [6,14,29,45]){
    while(tick<=5225 && run.seek(true,tick/5225)<target)tick++;
    const remaining=60-target;
    let leastSeen=remaining;
    for(const delay of [0,37,74]){
      const bags=run.seek(true,(tick+delay)/5225);
      assert.equal(bags,target);
      frame('loading',bags/60,bags,run);
      let seen=0,apron=0;
      for(let i=0;i<trim.count;i++){
        trim.getMatrixAt(i,m);
        if(m.elements[12]<=x-.34)continue;
        apron++;
        let samples=0;
        points:for(const u of [0,.139,-.139])for(const w of [0,.185,-.185]){
          for(const p of [point(u,w),outboard(u,.105+w*.35)]){
            const ndc=p.clone().project(camera);
            if(ndc.x>-.52 && ndc.x<.822 && ndc.y<.756 && ndc.y>-.90 && visible(p,geometry)
                && ++samples===2)break points;
          }
        }
        if(samples===2)seen++;
      }
      assert.equal(apron,remaining);
      // The laden racks can temporarily mask a case on the inner lane.
      assert.ok(seen>=remaining-2,[id,target,delay,seen,'readable cases'].join(' '));
      if(target===45)assert.equal(seen,15,'last quarter must not show two empty carts');
      leastSeen=Math.min(leastSeen,seen);
    }
    times.push(leastSeen+'/'+remaining);
  }
  console.log('PASS',id,'minimum readable/apron at 6, 14, 29 and 45 aboard',times.join(', '));

  // Sample the full transfer at each percentage point. Test a point above
  // the lid of each moving case against the open GLB, rails, trailer,
  // other bags and lamp posts. A completed flight must show an empty belt.
  for(const phase of ['loading','unloading']){
    let occupied=0,four=0;
    const crossed=new Set(), clock=baggageRun(id,60);
    let narrowest=Infinity;
    if(phase==='unloading')frame('unload',0,60);
    for(let k=0;k<=100;k++){
      const bags=clock.seek(phase==='loading',k/100);
      frame(phase,phase==='loading'?bags/60:1-bags/60,bags,clock);
      let count=0;
      for(let j=0;j<trim.count;j++){
        trim.getMatrixAt(j,m);
        if(m.elements[12]<x+.13 || m.elements[12]>foot)continue;
        assert.ok(Math.abs(m.elements[14]+d)<.001,'centred on incline');
        const lid=point(0,0), ndc=lid.clone().project(camera);
        assert.ok(ndc.x>-.52 && ndc.x<.822 && ndc.y<.756 && ndc.y>-.90);
        const delta=point(-.2,0).project(camera).sub(point(.2,0).project(camera));
        const width=Math.hypot(delta.x*680,delta.y*384);
        narrowest=Math.min(narrowest,width);
        assert.ok(width>15,'case narrower than 15 pixels');
        assert.ok(visible(lid,geometry),[id,phase,k,j,'lid blocked'].join(' '));
        count++;
        crossed.add(j);
      }
      if(count)occupied++;
      if(count>=4)four++;
    }
    assert.equal(crossed.size,60);
    assert.ok(occupied>=90 && four>=65,'sustained stream on the visible incline');
    assert.equal(trim.count,phase==='loading'?0:60);
    console.log('PASS',id,phase,occupied,'frames with cases,',four,'with at least four, min width',narrowest.toFixed(2),'px');
  }
  {
    // Follow the first incoming and last outgoing case on the cross-bed.
    // Test the complete bounding envelope, including the handle and wheels.
    const unit=new T.Box3(),bounds=new T.Box3(),part=new T.Box3(),other=new T.Matrix4();
    for(const name of ['baggage-shell','baggage-fabric','baggage-fittings']){
      const g=scene.getObjectByName(name).geometry;
      g.computeBoundingBox();unit.union(g.boundingBox);
    }
    const bed=scene.getObjectByName('service-equipment');
    bed.geometry.computeBoundingBox();
    for(const loading of [true,false]){
      frame(loading?'load':'unload',0,loading?0:60);
      let previous=1;
      const clock=baggageRun(id,60);
      for(let k=1;k<=125;k++){
        const u=k/125*clock.line.turn/(clock.duration*clock.rate);
        const progress=loading?1-u:u;
        const bags=clock.seek(loading,progress);
        frame(loading?'loading':'unloading',loading?bags/60:1-bags/60,bags,clock);
        assert.equal(trim.count,1);
        trim.getMatrixAt(0,m);
        const shift=m.elements[14]+d;
        assert.ok(shift>=-.00001 && shift<=previous+.00001);
        previous=shift;
        bounds.copy(unit).applyMatrix4(m);
        const liner=id==='a350'?x-.73:.16;
        assert.ok(bounds.max.x<x-.03 && bounds.min.x>liner,'inside the sill, outside the liner');
        let support=0;
        for(let i=0;i<bed.count;i++){
          bed.getMatrixAt(i,other);
          part.copy(bed.geometry.boundingBox).applyMatrix4(other);
          if(!part.expandByScalar(.00001).intersectsBox(bounds))continue;
          if(Math.abs(part.max.y-bounds.min.y)<.0001)support++;
          part.intersect(bounds).getSize(v);
          assert.ok(Math.min(v.x,v.y,v.z)<.0001,'cross-bed clearance');
        }
        assert.ok(support>=2,'case spanning rollers');
        if(k!==1)continue;
        assert.ok(shift>(id==='a350'?.89:id==='a320neo'?.64:.37));
        // A test of the eight corners alone misses slits at the jamb.
        // The case must leave the picture before its instance is retired.
        const size=bounds.getSize(new T.Vector3()),p=new T.Vector3();
        for(const aspect of [4/3,1360/768,21/9]){
          const {eye}=serviceShot({...dock,phase:'loading'},id,ramp.actors,aspect);
          camera.position.copy(eye);
          for(const h of [0,.5,1])for(let a=0;a<=20;a++)for(let b=0;b<=20;b++){
            p.set(a/20,h,b/20).multiply(size).add(bounds.min);
            assert.ok(!visible(p,[bed]),'case appeared in the open doorway');
          }
        }
      }
      assert.ok(previous<.01,'centreline reached');
    }
  }
  ramp.dispose();
  service.reset();
  model?.dispose();
}
