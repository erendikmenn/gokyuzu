import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { airframe } from './ground-airframe.mjs';
import { bindDoors } from '../src/aircraft/a350/doors.js';
import { rampDoors } from '../src/ground/ramp-doors.js';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceLayout } from '../src/ground/ramp-traffic.js';
import { serviceShot } from '../src/ground/ramp-view.js';

const nose={x:0,y:0,z:0,h:0},gate25={x:-11.3776,z:-.1422,floor:4.9};
const ray=new T.Ray(),v=new T.Vector3(),hit=new T.Vector3(),tint=new T.Color();
function cuts(t,other){
  for(const [a,b] of [[t.a,t.b],[t.b,t.c],[t.c,t.a]]){
    ray.set(a,v.subVectors(b,a));
    if(ray.intersectTriangle(other.a,other.b,other.c,false,hit) &&
       hit.distanceToSquared(a)<=ray.direction.lengthSq())return true;
  }
  return false;
}
function clear(a,b){
  for(const face of a)for(const other of b)if(face.box.intersectsBox(other.box)){
    assert.ok(!cuts(face.t,other.t)&&!cuts(other.t,face.t),'bridge fabric intersects the airframe or plug');
  }
}
function faces(mesh,clip){
  const list=[],tri=new T.Triangle(),box=new T.Box3();
  const {index,attributes:{position}}=mesh.geometry;
  for(let i=0;i<(index?.count??position.count);){
    for(const p of [tri.a,tri.b,tri.c]){
      p.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);
      i++;
    }
    box.setFromPoints([tri.a,tri.b,tri.c]);
    if(!clip||box.intersectsBox(clip))list.push({box:box.clone(),t:tri.clone()});
  }
  return list;
}

for(const id of ['a350','a320neo','b737'])for(const suffix of id==='a350'?['']:['','.phone']){
  const file=new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb',import.meta.url);
  if(!existsSync(file)){console.log('SKIP exterior',id+suffix);continue;}
  const model=airframe(file),door=serviceLayout(id).door,[d,x,y]=door;
  const root=new T.Group(),gear=equipment(root,(p,h)=>new T.Vector3(p.x,h,p.z),id,.05);
  const clip=new T.Box3(new T.Vector3(x-.38,y-.41,-d-2.4),new T.Vector3(x+1.41,y+2.68,-d+1.46));
  const skin=model.tris.flatMap(o=>faces(o,clip));
  let shell;
  for(const cab of [{x:-19,z:-11,floor:3.8},{x:-12,z:8,floor:4.5},gate25]){
    for(const k of [.78,.9,.96,.99,.998,1]){
      gear.begin();gear.bridge(cab,nose,door,k);gear.finish();root.updateMatrixWorld();
      shell=root.getObjectByName('bridge-canopy');
      assert.ok(shell.geometry.index.count/3<1450);
      clear(faces(shell,clip),skin);
    }
  }
  // Sample between stations too. Cockpit glazing is proud of the adjacent
  // fuselage and can intersect the middle of a long segment.
  const rim=[],{position,color}=shell.geometry.attributes;
  for(let i=1;i<position.count;i+=2)if(tint.fromBufferAttribute(color,i).getHex()===0x111823)
    rim.push(new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(shell.matrixWorld));
  assert.ok(rim.length>=30 && rim.at(-1).distanceTo(rim[0])>2.6);
  ray.direction.set(1,0,0);
  let max=0;
  for(let i=1;i<rim.length;i++)for(let j=0;j<=32;j++){
    v.lerpVectors(rim[i-1],rim[i],j/32);
    ray.origin.set(x-3,v.y,v.z);
    let gap=Infinity;
    for(const {t,box:{min,max}} of skin)if(min.y<=v.y && max.y>=v.y && min.z<=v.z && max.z>=v.z &&
        ray.intersectTriangle(t.a,t.b,t.c,false,hit))gap=Math.min(gap,hit.x-v.x);
    assert.ok(gap>=0 && gap<.016,id+' pressure pad clearance '+gap);
    max=Math.max(max,gap);
  }
  const camera=new T.PerspectiveCamera(57,1360/768,.5,6000),cast=new T.Raycaster();
  const shot=serviceShot({phase:'docking',guide:{p:nose},dock:1},id,null,camera.aspect);
  camera.position.copy(shot.eye);camera.lookAt(shot.focus.x,shot.focus.y,shot.focus.z);camera.updateMatrixWorld();
  const opaque=model.tris.slice(),span=new T.Box3();
  root.traverseVisible(o=>{if(o.isMesh&&!o.material.transparent)opaque.push(o);});
  for(const p of rim){
    cast.set(camera.position,v.subVectors(p,camera.position).normalize());
    const first=cast.intersectObjects(opaque,false)[0];
    if(first?.object===shell)span.expandByPoint(first.point.project(camera));
  }
  assert.ok(span.getSize(v).y*384>105 && v.x*680>25,'visible seal in the service shot');

  const service=rampDoors(id),request={'1L':1,AFT:1};
  service.update(model.root,request,0);
  const panel=model.root.getObjectByName(id==='a350'?'door_1L':'service-door-1L');
  const turn=id==='a350'?bindDoors(model.root,[panel,model.root.getObjectByName('door_AFT')]):null;
  const cloth=faces(shell);
  for(let i=0;i<=120;i++){
    if(i && turn)turn(.05,{doors:i<=60?1:0},true);
    if(i && !turn)service.update(model.root,i<=60?request:0,.05);
    model.root.updateMatrixWorld();
    const bounds=new T.Box3().setFromObject(panel,true);
    const possible=cloth.filter(f=>bounds.intersectsBox(f.box));
    if(possible.length)clear(possible,panel.children.filter(o=>o.geometry).flatMap(o=>faces(o)));
  }
  gear.begin();gear.finish();
  assert.equal(shell.parent.visible,false);
  service.reset();gear.dispose();model.dispose();
  console.log('PASS',id+suffix,'1L sweep, three approaches, largest pad gap',(1000*max).toFixed(1),'mm');
}
