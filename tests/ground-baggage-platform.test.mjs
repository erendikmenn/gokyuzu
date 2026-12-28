import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { bindDoors } from '../src/aircraft/a350/doors.js';
import { baggageRun } from '../src/ground/baggage-transfer.js';
import { createRamp } from '../src/ground/ramp.js';
import { rampDoors } from '../src/ground/ramp-doors.js';
import { serviceLayout } from '../src/ground/ramp-traffic.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { airframe } from './ground-airframe.mjs';
import { loadProps } from './ground-vehicles.mjs';

const props=new URL('../'+airportFiles.props,import.meta.url);
const library=existsSync(props)?await loadProps(props):new T.Group();
if(!library.children.length){
  for(const name of ['baggage_tractor','baggage_cart']){
    const node=new T.Group();
    node.name=name;library.add(node);
  }
  console.log('SKIP external vehicle library, checking procedural near bodies');
}
const loader={loadGLTF:async()=>({scene:library})};
const stop={x:0,z:0,h:0},world={getGroundHeight:()=>0},guide={p:stop};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
const v=new T.Vector3(),m=new T.Matrix4(),inverse=new T.Matrix4(),tint=new T.Color();
const tri=new T.Triangle(),bounds=new T.Box3(),ray=new T.Raycaster();
// Include the whole riding cage, not only the operator's centre line.
const cage=new T.Box3(new T.Vector3(-1.82,.277,.94),new T.Vector3(-.799,2.21,1.82));
function clearance(mesh,pose){
  const g=mesh.geometry,{index,attributes:{position}}=g;
  if(!g.boundingBox)g.computeBoundingBox();
  if(!cage.intersectsBox(bounds.copy(g.boundingBox).applyMatrix4(pose)))return;
  for(let i=0;i<(index||position).count;){
    for(const p of [tri.a,tri.b,tri.c]){
      p.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(pose);
      i++;
    }
    assert.ok(!cage.intersectsTriangle(tri),'operator platform intersects '+(mesh.name||mesh.parent.name));
  }
}

for(const id of ['a350','a320neo','b737'])for(const suffix of id==='a350'?['']:['','.phone']){
  const file=new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb',import.meta.url);
  const model=existsSync(file)?airframe(file):null;
  const doors=rampDoors(id);
  if(!model)console.log('SKIP external airframe',id+suffix);
  else{
    if(id==='a350')bindDoors(model.root,[model.root.getObjectByName('door_AFT')])(3,{doors:1},true);
    else doors.update(model.root,{AFT:1},3);
    model.root.updateMatrixWorld(true);
  }
  const scene=new T.Scene(),ramp=createRamp({scene,loader,world,spec:{id}},stop);
  await ramp.ready;
  const [lead,rear]=scene.getObjectsByProperty('name','baggage_cart-close');
  const body=lead.children[0],{position,color}=body.geometry.attributes;
  const select=fn=>{
    const ids=[];
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i);
      if(v.x<-.84 && fn(tint.fromBufferAttribute(color,i).getHex(),v))ids.push(i);
    }
    assert.ok(ids.length>10);
    return ids;
  };
  const soles=select(c=>c===0x121923);
  const points=[select((c,p)=>c===0xffb51c && p.y>1.9),select(c=>c===0xd7f12f),
    select((c,p)=>c===0xc7d8d3 && p.z>1.38)];
  const shoe=soles.map(i=>new T.Vector3().fromBufferAttribute(position,i));
  const frame=t=>{
    ramp.update({guide,count:60,bags:0,carts:1,...t});
    scene.updateMatrixWorld(true);
    inverse.copy(body.matrixWorld).invert();
    for(const [i,j] of soles.entries()){
      v.fromBufferAttribute(position,j);
      assert.ok(lead.visible && v.equals(shoe[i]),'planted on the same trolley during travel');
    }
    for(const ids of points)for(const i of ids)assert.ok(cage.containsPoint(v.fromBufferAttribute(position,i)));
  };
  const d=serviceLayout(id).hold[0];
  const extent=new T.Box3(new T.Vector3(3,0,-d-2),new T.Vector3(28,2.5,-d+25));
  const air=[],exterior=[];
  model?.root.traverseVisible(o=>{
    if(!o.isMesh)return;
    exterior.push(o);
    if(bounds.setFromObject(o,true).intersectsBox(extent))air.push(o);
  });
  const train=['service-equipment','hoses-and-hitches','baggage-fittings'].map(n=>scene.getObjectByName(n));
  let checks=0;
  const clear=()=>{
    for(const mesh of air)clearance(mesh,m.multiplyMatrices(inverse,mesh.matrixWorld));
    clearance(rear.children[0],m.multiplyMatrices(inverse,rear.matrixWorld));
    for(const mesh of train)for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,m);
      clearance(mesh,m.premultiply(mesh.matrixWorld).premultiply(inverse));
    }
    checks++;
  };
  for(let i=0;i<=180;i++){
    frame({phase:'docking',carts:i/180});
    clear();
  }
  const run=baggageRun(id,60);
  let visible=0;
  for(const phase of ['unload','unloading','empty','load','loading','loaded']){
    const loading=phase==='loading',moving=loading||phase==='unloading';
    for(const t of moving?[.05,.235,.5,.78,.91]:[0]){
      const bags=moving?run.seek(loading,t):['unload','loaded'].includes(phase)?60:0;
      frame({phase,bags,transfer:moving?run:null});
      clear();
      for(const aspect of [4/3,1360/768,21/9]){
        const shot=serviceShot({phase,guide},id,ramp.actors,aspect);
        camera.aspect=aspect;camera.updateProjectionMatrix();
        camera.position.copy(shot.eye);
        camera.lookAt(shot.focus.x,shot.focus.y,shot.focus.z);
        camera.updateMatrixWorld(true);
        scene.traverse(o=>{if(o.isLOD)o.update(camera);});
        const opaque=[...exterior];
        scene.traverseVisible(o=>{if(o.isMesh && !o.material.transparent)opaque.push(o);});
        for(const [j,ids] of points.entries()){
          bounds.makeEmpty();
          for(const i of ids)bounds.expandByPoint(v.fromBufferAttribute(position,i));
          const target=bounds.getCenter(new T.Vector3()).applyMatrix4(body.matrixWorld);
          const ndc=v.copy(target).project(camera);
          assert.ok(Math.abs(ndc.x)<.5 && Math.abs(ndc.y)<.8 && Math.abs(ndc.z)<1);
          ray.set(camera.position,v.subVectors(target,camera.position).normalize());
          ray.far=target.distanceTo(camera.position)+.01;
          const hit=ray.intersectObjects(opaque,false)[0];
          assert.ok(hit?.object===body && hit.point.distanceTo(target)<[.17,.23,.092][j],
            [id+suffix,aspect,phase,t,'helmet / vest / control hand',j,'blocked'].join(' '));
          visible++;
        }
      }
    }
  }
  for(let i=0;i<=80;i++){
    frame({phase:'disconnect',progress:1.85*i/80/15.25,bags:60});
    clear();
  }
  for(let i=89;i>=0;i--){
    frame({phase:'disconnect',progress:1-12*i/90/15.25,carts:i/90,bags:60});
    clear();
  }
  let disposed=0;
  body.geometry.addEventListener('dispose',()=>disposed++);
  ramp.dispose();doors.reset();model?.dispose();
  assert.equal(disposed,1);
  assert.equal(scene.children.length,0);
  console.log('PASS',id+suffix,checks,'platform clearances and',visible,'crew sightlines');
}
