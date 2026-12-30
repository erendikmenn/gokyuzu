import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { nearFleet } from '../src/ground/ramp-fleet.js';
import { serviceRoads, towVehicle, rad } from '../src/ground/ramp-traffic.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { airframe } from './ground-airframe.mjs';

const tractor=[2.9,.55,.45,[2,-2]];
const v=new T.Vector3(), c=new T.Color(), ray=new T.Raycaster();
function driver(body,ear,skin){
  const {position,color}=body.geometry.attributes;
  function region(accept){
    const bounds=new T.Box3();
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i);
      if(accept(c.fromBufferAttribute(color,i).getHex(),v))bounds.expandByPoint(v);
    }
    assert.ok(!bounds.isEmpty());
    return bounds;
  }
  const head=region(n=>n===ear).getCenter(new T.Vector3());
  const crown=region((n,p)=>n===0x1b1e24&&p.distanceTo(head)<.176).max.y;
  body.material.side=T.DoubleSide;
  ray.set(v.set(head.x,crown+.001,head.z),new T.Vector3(0,1,0));
  const ceiling=ray.intersectObject(body,false)[0];
  assert.ok(ceiling.distance>.08 && ceiling.distance<.16,'headset clears the ceiling');
  const hands=[-1,1].map(s=>{
    const grip=region((n,p)=>n===skin&&p.z<head.z-.2&&(p.x-head.x)*s>0).getCenter(new T.Vector3());
    assert.ok(grip.distanceTo(head)>.36 && grip.distanceTo(head)<.52);
    region((n,p)=>n===0x1b1e24&&p.distanceTo(grip)<.034);
    return grip;
  });
  assert.ok(Math.abs(hands[1].x-hands[0].x-.284)<.025,'hands on the rim');
  return [head,hands[0]];
}
for(const [name,axles,ear,skin] of [
  ['fuel_truck',[2.5,.52,.4,[3.45,-2.6,-3.8]],0xf2ad15,0x975b39],
  ['baggage_tractor',[1.4,.32,.25,[1,-.9]],0xff9a21,0xc58962],
  ['stairs_truck',[2.2,.42,.32,[2.2,-2.2]],0xd74924,0xe0ac84],
]){
  const vehicle=nearFleet(name,axles);
  driver(vehicle.group.children[0],ear,skin);
  vehicle.dispose();
}

// Conservative bounds for the counterweight, cab, beacon, clevis and bumper.
// Include every triangle in its entirety, even at the boundary of two parts.
function clearance(geometry){
  const parts=Array.from({length:5},()=>new T.Box3()),box=new T.Box3();
  const {index,attributes:{position}}=geometry;
  for(let i=0;i<index.count;i+=3){
    box.makeEmpty();
    for(let j=0;j<3;j++)box.expandByPoint(v.fromBufferAttribute(position,index.getX(i+j)));
    const {min,max}=box;
    const part=min.z< -3.1 && max.y<.8 ? 3 : max.z< -2.69 ? 4 : max.y>2.32 ? 2 : max.y>1.4 ? 1 : 0;
    parts[part].union(box);
  }
  return parts.map(b=>b.expandByScalar(.11));
}

const nose={x:0,z:0,h:0}, guide={p:nose};
for(const id of ['a350','a320neo','b737']){
  const file=new URL('../assets/aircraft/'+id+'/'+id+'.glb',import.meta.url);
  const model=existsSync(file)?airframe(file):null, nearby=[];
  if(!model)console.log('SKIP external nose clearance',id);
  const tris=model?.tris??[];
  const extent=new T.Box3(new T.Vector3(-10,.2,-10),new T.Vector3(10,2.9,3));
  const tri=new T.Triangle(),box=new T.Box3();
  for(const mesh of tris){
    const {index,attributes:{position}}=mesh.geometry;
    for(let i=0;i<index.count;){
      for(const p of [tri.a,tri.b,tri.c])p.fromBufferAttribute(position,index.getX(i++)).applyMatrix4(mesh.matrixWorld);
      if(box.setFromPoints([tri.a,tri.b,tri.c]).intersectsBox(extent))nearby.push(tri.clone());
    }
  }
  if(model)assert.ok(nearby.length>1000);
  const tug=nearFleet('tug',tractor,0,id), body=tug.group.children[0];
  const targets=driver(body,0xe15e16,0xbd805b);
  const parts=clearance(body.geometry),inverse=new T.Matrix4();
  const tow=towVehicle(serviceRoads(nose,id).bays.tug);
  for(const towAngle of [-1.1,-.97,-.83,-.53,-.45,-.24,-.115,0,.115,.24,.45,.53,.83,.97,1.1]){
    const t={phase:'towing',guide,tug:1,towAngle};
    const {pose}=tow(t,.016);
    tug.group.position.set(pose.x,.05,pose.z);
    tug.group.rotation.y=-pose.h*rad;
    tug.group.updateMatrixWorld();
    inverse.copy(body.matrixWorld).invert();
    for(const face of nearby){
      tri.a.copy(face.a).applyMatrix4(inverse);
      tri.b.copy(face.b).applyMatrix4(inverse);
      tri.c.copy(face.c).applyMatrix4(inverse);
      for(const part of parts)assert.ok(!part.intersectsTriangle(tri),id+' nose clearance at '+towAngle);
    }
    for(const phase of ['push','towing']){
      const {eye}=serviceShot({...t,phase},id,{tug:pose});
      const origin=new T.Vector3().copy(eye);
      for(const point of targets){
        const target=point.clone().applyMatrix4(body.matrixWorld);
        ray.set(origin,v.subVectors(target,origin).normalize());
        const hit=ray.intersectObjects([body,...tris],false)[0];
        assert.ok(hit.object===body && target.distanceTo(hit.point)<.155,id+' visible face and near hand');
      }
    }
  }
  tug.dispose();model?.dispose();
}
console.log('PASS four seated drivers, rim contact and 45 tow poses');
