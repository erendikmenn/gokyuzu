import assert from 'node:assert/strict';
import * as T from 'three';
import { baggageRun } from '../src/ground/baggage-transfer.js';
import { equipment } from '../src/ground/ramp-equipment.js';
import { nearFleet } from '../src/ground/ramp-fleet.js';
import { serviceMounts, serviceRoads } from '../src/ground/ramp-traffic.js';
import a350 from '../src/aircraft/a350/spec.js';

// Use the emitted triangles, including the upper arcs of the chain rollers.
// Test in the local space of the moving case to distinguish a millimetre
// gap under a flat base from an overlap of world-aligned bounding boxes.
function faces(g) {
  const {index,attributes:{position}}=g, result=[];
  for(let i=0;i<index.count;){
    const tri=new T.Triangle();
    for(const p of [tri.a,tri.b,tri.c])p.fromBufferAttribute(position,index.getX(i++));
    result.push(tri);
  }
  return result;
}
const unit=(x,low,high,z)=>new T.Box3(new T.Vector3(-x,low,-z),new T.Vector3(x,high,z));
const sole=unit(.176,-.003,.0001,.25);
const shell=unit(.176,.0001,.19,.25);
const rim=unit(.2,.0231,.17,.273);
const wheels=unit(.163,.0281,.174,.295);
const fittings=unit(.216,.0511,.215,.317);
const full=unit(.216,-.003,.215,.317);
const pose=new T.Matrix4(), inv=new T.Matrix4(), relative=new T.Matrix4();
const tmp=new T.Box3(), bounds=new T.Box3(), hit=new T.Triangle();
const cart=nearFleet('baggage_cart',[1.6,.22,.16,[1.1,-1.1]]);
const rack=faces(cart.group.children[0].geometry);
const nose={x:0,y:0,z:0,h:0};
// The measured gate-116 attitude from ground-ramp-attitude, expressed
// below in the stand frame so the fork/roller broad phase stays axial.
const stop={x:-123.5746793865,z:1275.594921583,h:163.83574824,nose:25.91};
const flight={
  position:new T.Vector3(-130.7878,955.083484,1250.7092),
  quaternion:new T.Quaternion(.004198908375704,-.9896110203188033,.030083724009419,.1405253257664),
};
const levels=serviceRoads(stop,'a350').approach(stop).train(1)
  .map(q=>.05+.06*(q.z-stop.z)-.002*(q.x-stop.x));
for(const [id,grade,ltac] of [['a350',0],['a320neo',0],['b737',0],['a350',-.22],['a350',.22],
    ['a350',levels[2]-levels[1],true]]){
  const root=new T.Group(), gear=equipment(root,undefined,id);
  const roads=serviceRoads(nose,id),run=baggageRun(id,60);
  const train=roads.approach(nose).train(1).map((p,i)=>({...p,y:ltac?levels[i]:i===2?grade:0}));
  const {hold}=ltac?serviceMounts(roads.layout,a350.contacts.find(c=>c.kind==='nose').position,
    flight,stop,951.103):roads.layout;
  const cases=root.getObjectByName('baggage-fittings'), boxes=root.getObjectByName('service-equipment');
  const meshes=[boxes,root.getObjectByName('hoses-and-hitches')];
  const items=meshes.map(mesh=>{
    mesh.geometry.computeBoundingBox();
    const tris=faces(mesh.geometry);
    return Array.from({length:mesh.instanceMatrix.count},()=>({
      pose:new T.Matrix4(),bounds:new T.Box3(),tris,
    }));
  });
  const fixed=[];
  for(const q of train.slice(1))for(const face of rack){
    const t=face.clone();
    for(const p of [t.a,t.b,t.c])p.add(q);
    const b=new T.Box3().setFromPoints([t.a,t.b,t.c]);
    if(b.max.y>=q.y+.7)fixed.push({bounds:b,face:t});
  }
  // Index by the narrowest extent of a transfer fork.
  const bin=z=>Math.floor((z+d)*10),d=roads.layout.hold[0];
  const grid=new Map();
  for(const part of fixed)for(let j=bin(part.bounds.min.z);j<=bin(part.bounds.max.z);j++){
    if(!grid.has(j))grid.set(j,[]);
    grid.get(j).push(part);
  }
  function nearby(box,visit){
    for(let j=bin(box.min.z);j<=bin(box.max.z);j++){
      const bucket=grid.get(j);
      if(bucket)for(const part of bucket)
        if(box.intersectsBox(part.bounds))visit(part.face);
    }
  }
  const previous=Array.from({length:60},()=>new T.Matrix4());
  const tint=new T.Color();
  let checks=0,forks=0;
  const frames=10450; // one sample every 5 ms of simulation
  for(let n=0;n<=frames;n++){
    const progress=n/frames, bags=run.seek(false,progress);
    gear.begin();gear.train(train,nose,hold,1,{phase:'unloading',count:60,bags,progress,transfer:run});gear.finish();
    for(const [j,mesh] of meshes.entries())for(let i=0;i<mesh.count;i++){
      const item=items[j][i];
      mesh.getMatrixAt(i,item.pose);
      item.bounds.copy(mesh.geometry.boundingBox).applyMatrix4(item.pose);
      if(mesh!==boxes)continue;
      mesh.getColorAt(i,tint);
      if(![0x97a6b2,0xec9724,0x384859,0xffbf37].includes(tint.getHex()))continue;
      const box=tmp.copy(item.bounds).expandByScalar(-.00001);
      nearby(box,face=>assert.ok(!box.intersectsTriangle(face),id+' fork inside a roller or rack at '+n));
      forks++;
    }
    for(let i=0;i<cases.count;i++){
      cases.getMatrixAt(i,pose);
      if(previous[i].equals(pose))continue;
      previous[i].copy(pose);
      bounds.copy(full).applyMatrix4(pose);
      inv.copy(pose).invert();
      let supported=false;
      function test(face,transform,part){
        hit.copy(face);
        for(const v of [hit.a,hit.b,hit.c])v.applyMatrix4(transform);
        if(shell.intersectsTriangle(hit)||rim.intersectsTriangle(hit)||
            wheels.intersectsTriangle(hit)||fittings.intersectsTriangle(hit))
          assert.fail([id,grade,n,i,'inside',part,pose.elements.slice(12,15),JSON.stringify(hit)].join(' '));
        supported ||= sole.intersectsTriangle(hit);
      }
      nearby(bounds,face=>test(face,inv,'cart'));
      for(const [j,mesh] of meshes.entries())for(let k=0;k<mesh.count;k++){
        const item=items[j][k];
        if(!bounds.intersectsBox(item.bounds))continue;
        relative.multiplyMatrices(inv,item.pose);
        for(const face of item.tris)test(face,relative,mesh.name+k);
      }
      assert.ok(supported,[id,grade,n,i,'no support',pose.elements.slice(12,15)].join(' '));
      checks++;
    }
  }
  assert.ok(checks>77000 && forks>195000);
  console.log('PASS',id,grade,'m hitch rise,',checks,'case supports,',forks,'fork clearances');
  gear.dispose();
}
cart.dispose();
