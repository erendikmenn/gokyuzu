import assert from 'node:assert/strict';
import * as T from 'three';
import { baggageOperator } from '../src/ground/baggage-operator.js';
import { baggageRun } from '../src/ground/baggage-transfer.js';
import { nearFleet } from '../src/ground/ramp-fleet.js';

const cart=nearFleet('baggage_cart',[1.6,.22,.16,[1.1,-1.1]]);
const [body]=cart.group.children,material=body.material,first=body.geometry.attributes.position.count;
const pose=baggageOperator(body);
const {index,attributes:{position,normal,color}}=body.geometry;
assert.equal(body.material,material);
assert.ok(material.vertexColors && body.castShadow && body.receiveShadow);
assert.equal(body.geometry.groups.length,0);
assert.ok(index.array instanceof Uint16Array);
assert.equal(new Set(index.array).size,position.count,'all combined vertices referenced');
const start=position.updateRanges[0].start/3;
const base=new T.Vector3(-1.445,.36,1.38);
const v=new T.Vector3(),tint=new T.Color(),at=i=>v.fromBufferAttribute(position,i).sub(base);
const hex=i=>tint.fromBufferAttribute(color,i).getHex();
const select=(a,b,fn)=>Array.from({length:b-a},(_,i)=>a+i).filter(i=>fn(hex(i),at(i)));
const moving=(fn)=>select(start,position.count,fn);
const soles=select(first,start,n=>n===0x121923);
const helmet=moving(n=>n===0xffb51c), glasses=moving(n=>n===0x1c303d);
const face=moving(n=>n===0xb57551 || n===0x733f34);
const collar=moving((n,p)=>n===0x20344d && Math.abs(p.z)<.135 && p.y>1.46);
const rim=new T.Plane();
const shaft=moving((n,p)=>n===0xb8c6c9 && p.z>.15);
const gloves=[-1,1].map(s=>moving((n,p)=>n===0xc7d8d3 && p.z*s>0));
for(const ids of [soles,helmet,glasses,face,collar,shaft,...gloves])assert.ok(ids.length>8);
const box=ids=>{
  const b=new T.Box3();
  for(const i of ids)b.expandByPoint(at(i));
  return b;
};
const fixed=position.array.slice(0,start*3),shoe=box(soles);
assert.ok(Math.abs(shoe.min.y)<1e-6 && shoe.max.y<.05);
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,.006);
for(const i of soles)if(at(i).y<.001){
  ray.ray.origin.copy(v).add(base);
  ray.ray.origin.y+=.005;
  const floor=ray.intersectObject(body,false)[0];
  assert.ok(floor && Math.abs(floor.distance-.005)<.00001 && floor.face.normal.y>.999);
}

// Check triangle interiors as well as vertices. A sleeve can catch a
// corner of the console while all of its vertices are outside the panel.
const fixtures=[
  [.315,.94,-.327,.544,1.082,.327], // console
  [.372,1.081,.151,.47,1.128,.235], // recessed lever socket
  [.368,1.081,-.066,.471,1.164,.038], // emergency stop
  [.392,1.08,-.312,.424,1.24,-.278], [.392,1.08,-.121,.424,1.24,-.087],
].map(p=>new T.Box3(new T.Vector3(...p),new T.Vector3(...p.slice(3))));
const tri=new T.Triangle(),faces=[];
for(let i=0;i<index.count;i+=3){
  const j=index.getX(i);
  if(j>=first){
    tri.a.copy(at(j));tri.b.copy(at(index.getX(i+1)));tri.c.copy(at(index.getX(i+2)));
    assert.ok(tri.getArea()>1e-10,'empty operator triangle');
    const n=tri.getNormal(new T.Vector3());
    for(let k=i;k<i+3;k++)assert.ok(n.dot(v.fromBufferAttribute(normal,index.getX(k)))>0);
  }
  if(j>=start && !shaft.includes(j))faces.push(i);
}
const pivot=new T.Vector3(.421,1.123,.193),handrail=new T.Vector3(.408,1.239,-.199);
const lower=new T.Vector3(),upper=new T.Vector3(),line=new T.Vector3(),point=new T.Vector3();
const across=new T.Vector3(0,0,1);
function checkGrip(ids,origin,axis,radius){
  let contact=0;
  for(const i of ids){
    const gap=point.copy(at(i)).sub(origin).projectOnPlane(axis).length()-radius;
    assert.ok(gap>-.00001,'glove inside grip');
    if(gap<.00001)contact++;
  }
  assert.ok(contact>=16,'both rims of glove wrap the handle');
}
function checkPose(){
  const bounds=box(helmet);
  assert.ok(bounds.max.y>1.76 && bounds.max.y<1.85);
  // The collar follows the torso while the jaw turns with the headset.
  rim.setFromCoplanarPoints(tri.a.copy(at(collar[0])),tri.b.copy(at(collar[2])),tri.c.copy(at(collar[4])));
  if(rim.normal.y<0)rim.negate();
  for(const i of face)assert.ok(rim.distanceToPoint(at(i))>.006,'chin inside collar');
  for(const i of faces){
    tri.a.copy(at(index.getX(i)));
    tri.b.copy(at(index.getX(i+1)));
    tri.c.copy(at(index.getX(i+2)));
    for(const p of [tri.a,tri.b,tri.c])assert.ok(Math.abs(p.z)<.38 && p.x<.61,'inside guard, behind lane');
    if(Math.max(tri.a.x,tri.b.x,tri.c.x)>.31)
      for(const b of fixtures)assert.ok(!b.intersectsTriangle(tri),'operator inside control panel');
  }
  // The rings of the shaft are indexed with a repeated seam vertex.
  upper.setScalar(0);lower.setScalar(0);
  const ring=shaft.length/2;
  for(let j=0;j<ring-1;j++){
    upper.add(at(shaft[j]));
    lower.add(at(shaft[j+ring]));
  }
  upper.divideScalar(ring-1);lower.divideScalar(ring-1);
  assert.ok(lower.distanceTo(pivot)<.00001 && Math.abs(upper.distanceTo(pivot)-.214)<.00001);
  checkGrip(gloves[0],handrail,across,.024);
  checkGrip(gloves[1],upper,line.subVectors(upper,pivot).normalize(),.029);
}

pose(null,false,1);
const neutral=position.array.slice(start*3),idle=position.version;
for(let n=0;n<90;n++)pose(null,false,1);
assert.equal(position.version,idle);
let checks=0,peak=0;
for(const id of ['a350','a320neo','b737'])for(const loading of [false,true]){
  const run=baggageRun(id,60),steps=run.duration*60;
  const tracked=[...glasses,...gloves[1]],last=tracked.map(i=>at(i).clone());
  let travel=0,min=1,max=-1;
  for(let n=0;n<=steps;n++){
    run.seek(loading,n/steps);
    pose(run,loading,1);
    for(const [j,i] of tracked.entries()){
      peak=Math.max(peak,last[j].distanceTo(at(i)));
      last[j].copy(v);
    }
    if(n%5)continue;
    checkPose();
    const dx=(upper.x-pivot.x)*(loading?1:-1);
    assert.ok(dx>-.00001);
    travel=Math.max(travel,dx);
    const z=box(glasses).getCenter(point).z;
    min=Math.min(min,z);max=Math.max(max,z);
    const paused=position.version;
    pose(run,loading,1);
    assert.equal(position.version,paused);
    checks++;
  }
  assert.ok(travel>.11 && max-min>.17,'handle thrown and head tracking both sides');
  assert.deepEqual(position.array.subarray(start*3),neutral);
  // Cancel on either side of the sill, also on a partially unloaded visit.
  for(const count of [1,18,60])for(const u of [.01,.22,.57,.94,.999]){
    const run=baggageRun(id,count,loading?0:count-1);
    const aboard=run.seek(loading,u),duration=run.clear(aboard);
    pose(run,loading,1);
    const before=position.array.slice(start*3);
    run.rewind=duration;
    pose(run,loading,1);
    assert.deepEqual(position.array.subarray(start*3),neutral);
    run.rewind=0;
    pose(run,loading,1);
    assert.deepEqual(position.array.subarray(start*3),before);
  }
  pose(null,false,1);
}
assert.ok(peak<.014,'moving glove or glasses jumped '+peak+' m in one frame');
assert.deepEqual(position.array.subarray(0,start*3),fixed);
assert.equal(color.version,0);
for(const attr of [position,normal]){
  assert.deepEqual(attr.updateRanges,[{start:3*start,count:3*(position.count-start)}]);
  assert.ok(attr.array.every(Number.isFinite));
}
assert.ok((position.count-start)*24<40000);
cart.dispose();
console.log('PASS',checks,'panel and grip poses, fixed soles, peak 60 Hz movement',peak.toFixed(5),'m');
