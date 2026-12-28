import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { station, rad } from '../src/ground/ramp-traffic.js';
import { createRig } from '../src/aircraft/a350/model.js';
import spec from '../src/aircraft/a350/spec.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import { airframe } from './ground-airframe.mjs';

const file=new URL('../assets/aircraft/a350/a350.glb',import.meta.url);
const nose=spec.contacts.find(c=>c.kind==='nose').position;
const pos=new T.Vector3(),v=new T.Vector3(),m=new T.Matrix4(),c=new T.Color();
const up=new T.Vector3(0,1,0);
const library=new T.Group();
library.name='tug';
const loader={loadGLTF:async()=>({scene:library})};
const ltac={x:-123.5746793865,z:1275.594921583,h:163.83574824,ref:'116'};
const parked=new T.Quaternion(.004198908375704,-.9896110203188033,.030083724009419,.1405253257664);

async function exercise(model,stop){
  const scene=new T.Scene();
  // The exterior helper puts the origin at contact_nose. Restore the
  // GLB origin before using the same articulated rig as the player.
  model.root.position.setScalar(0);
  const rig=createRig(model.root);
  const marker=rig.service.tow;
  const projected=new T.Vector3(),across=new T.Vector3(),inverse=new T.Matrix4();
  const height=(x,z)=>951.103+.06*(z-stop.z)-.002*(x-stop.x);
  const world={getGroundHeight:height};
  const ramp=createRamp({scene,loader,world,spec},stop);
  await ramp.ready;
  const tubes=scene.getObjectByName('hoses-and-hitches');
  const parts=scene.getObjectByName('service-equipment');
  const shade=scene.getObjectByName('apron-contact');
  const decoy=new T.Group();
  decoy.add(marker.clone());
  decoy.position.set(stop.x+45,950,stop.z);
  scene.add(decoy,rig.object);
  let searches=0;
  const find=rig.object.getObjectByName.bind(rig.object);
  rig.object.getObjectByName=name=>{searches++;return find(name);};
  decoy.getObjectByName=()=>assert.fail('no traversal of a neighbouring aircraft');
  let max=0;
  for(let i=0;i<=120;i++){
    const steer=1.09*Math.sin(i*Math.PI/30);
    const p=station(stop,-.31*i,4*Math.sin(i*.024),.52*i);
    const q=rig.object.quaternion;
    if(!i)q.copy(parked);
    else q.setFromEuler(new T.Euler(.065*Math.cos(i*.067),-p.h*rad,.028*Math.sin(i*.084),'YXZ'));
    const centre=station(p,nose.z);
    const y=height(p.x,p.z)-v.copy(nose).applyQuaternion(q).y+.024;
    rig.object.position.set(centre.x,y,centre.z);
    const vis={gear:1,onGround:true,gearCompression:[.35+.17*Math.sin(i*.12),.35,.35,.35,.35]};
    // The host syncs the body before the ramp, but publishes this tick's
    // steering to the truck immediately afterwards.
    rig.update(1/60,{...vis,steer:-steer});
    ramp.update({phase:'towing',tug:1,towAngle:steer,guide:{p}});
    rig.update(1/60,{...vis,steer});
    scene.updateMatrixWorld(true);
    marker.getWorldPosition(pos);
    across.set(1,0,0).transformDirection(marker.matrixWorld);
    inverse.copy(marker.parent.matrixWorld).invert();
    const footprint=new T.Vector3();
    for(const j of [shade.count-3,shade.count-2]){
      shade.getMatrixAt(j,m);
      footprint.add(v.setFromMatrixPosition(m.premultiply(shade.matrixWorld)));
    }
    footprint.multiplyScalar(.5);
    marker.parent.getWorldPosition(v);
    assert.ok(Math.hypot(footprint.x-v.x,footprint.z-v.z)<.00005,'shadow under live axle');
    if(!i){
      const point=station(p,.4);
      assert.ok(pos.distanceTo(v.set(point.x,height(p.x,p.z)+.525,point.z))>.25,
        'the real LTAC pose separates the 3D pin from the map station');
    }
    let ends=0,bolts=0,bearings=0,arms=0;
    for(const mesh of [tubes,parts])for(let j=0;j<mesh.count;j++){
      mesh.getMatrixAt(j,m);
      m.premultiply(mesh.matrixWorld);
      mesh.getColorAt(j,c);
      if(mesh===tubes && c.getHex()===0xf6b430){
        const error=projected.set(0,0,.5).applyMatrix4(m).distanceTo(pos);
        max=Math.max(max,error);
        assert.ok(error<.00008,'ram misses animated service_tow by '+error+' m');
        ends++;
      }
      if(mesh===tubes && c.getHex()===0xc3cfd1){
        assert.ok(v.setFromMatrixPosition(m).distanceTo(pos)<.00008);
        assert.ok(Math.abs(v.setFromMatrixColumn(m,2).normalize().dot(across))>.999999);
        bolts++;
      }
      if(mesh===tubes && c.getHex()===0xe6471b && Math.abs(v.setFromMatrixColumn(m,0).length()-.137)<1e-5){
        const offset=v.setFromMatrixPosition(m).sub(pos);
        assert.ok(Math.abs(Math.abs(across.dot(offset))-.116)<.00008);
        assert.ok(offset.cross(across).length()<.00008,'both bosses coaxial with service_tow');
        bearings++;
      }
      if(mesh===parts && c.getHex()===0x79838a && Math.abs(v.setFromMatrixColumn(m,1).length()-.089)<1e-5){
        const offset=v.set(0,0,.5).applyMatrix4(m).sub(pos);
        assert.ok(Math.abs(Math.abs(offset.dot(across))-.116)<.008);
        assert.ok(offset.cross(across).length()<.008,'fork arm reaches bearing');
        arms++;
      }
      // Measure in the actual steered fork, not in aircraft heading.
      m.premultiply(inverse);
      const points=mesh.geometry.attributes.position;
      for(let k=0;k<points.count;k++){
        v.fromBufferAttribute(points,k).applyMatrix4(m);
        if(Math.hypot(v.y,v.z)<.54)assert.ok(Math.abs(v.x)<.177,'inside a nose tyre');
      }
    }
    assert.deepEqual([ends,bolts,bearings,arms],[1,1,2,2]);
  }
  assert.ok(searches<=2,'reuse the binding over the entire bend');
  scene.remove(rig.object);
  // A removed or unloaded model must not drag the bar back to its last pose.
  ramp.update({phase:'towing',tug:1,guide:{p:stop}});
  const fallback=station(stop,.4);
  let found=false;
  for(let j=0;j<tubes.count;j++){
    tubes.getColorAt(j,c);
    if(c.getHex()!==0xf6b430)continue;
    tubes.getMatrixAt(j,m);
    v.set(0,0,.5).applyMatrix4(m.premultiply(tubes.matrixWorld));
    assert.ok(v.distanceTo(pos.set(fallback.x,height(stop.x,stop.z)+.525,fallback.z))<.00008);
    found=true;
  }
  assert.ok(found);
  ramp.dispose();model.dispose();
  console.log('PASS 121 poses with animated A350 eye, maximum socket error (mm)',(max*1000).toFixed(3));
}

if(existsSync(file)){
  await exercise(airframe(file),ltac);
  await exercise(airframe(file),{...ltac,x:-9213567.52,z:6021314.85});
}else console.log('SKIP animated tow eye, external A350 unavailable');

for(const narrow of [airbus,boeing])for(const suffix of ['','.phone']){
  const id=narrow.id,url=new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb',import.meta.url);
  if(!existsSync(url)){console.log('SKIP missing exterior',id+suffix);continue;}
  const model=airframe(url),scene=new T.Scene(),body=model.root;
  const pivot=body.getObjectByName('gear_nose_piston'),rest=pivot.position.clone();
  const contact=narrow.contacts.find(c=>c.kind==='nose').position;
  const world={getGroundHeight:()=>0};
  const ramp=createRamp({scene,loader,world,spec:narrow},ltac);
  await ramp.ready;
  const tubes=scene.getObjectByName('hoses-and-hitches');
  scene.add(body);
  for(let i=-10;i<=10;i++){
    const p=station(ltac,-2*i,0,i*3),steer=i*.1;
    const centre=station(p,contact.z);
    body.quaternion.setFromEuler(new T.Euler(.055,-p.h*rad,-.017,'YXZ'));
    body.position.set(centre.x,-v.copy(contact).applyQuaternion(body.quaternion).y,centre.z);
    pivot.position.copy(rest).addScaledVector(up,.003*i);
    pivot.rotation.y=-steer;
    ramp.update({phase:'towing',tug:1,towAngle:steer,guide:{p}});
    scene.updateMatrixWorld(true);
    pivot.getWorldPosition(pos);
    let bolts=0;
    for(let j=0;j<tubes.count;j++){
      tubes.getColorAt(j,c);
      if(c.getHex()!==0xc3cfd1)continue;
      tubes.getMatrixAt(j,m);
      assert.ok(v.setFromMatrixPosition(m.premultiply(tubes.matrixWorld)).distanceTo(pos)<.00005);
      bolts++;
    }
    assert.equal(bolts,1);
  }
  ramp.dispose();model.dispose();
  console.log('PASS',id+suffix,'21 steered and compressed pivots');
}
