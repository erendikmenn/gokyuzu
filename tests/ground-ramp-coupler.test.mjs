import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { createRamp } from '../src/ground/ramp.js';
import { serviceLayout, serviceRoads, station } from '../src/ground/ramp-traffic.js';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceShot } from '../src/ground/ramp-view.js';
import { airframe } from './ground-airframe.mjs';

const nose={x:0,z:0,h:0},guide={p:nose},m=new T.Matrix4(),c=new T.Color();
const v=new T.Vector3(),ray=new T.Raycaster(),up=new T.Vector3(0,1,0);
const source=new T.Group();
source.name='fuel_truck';
const loader={loadGLTF:async()=>({scene:source})};
for(const id of ['a350','a320neo','b737']){
  const scene=new T.Scene(),spec={id}, world={getGroundHeight:()=>0};
  const ramp=createRamp({scene,spec,world,loader},nose);
  await ramp.ready;
  const mesh=name=>scene.getObjectByName(name);
  const shell=mesh('fuel_truck-close').children[0],colors=shell.geometry.attributes.color;
  const hose=mesh('refuelling-hose').geometry.attributes.position;
  const tubes=mesh('hoses-and-hitches'),boxes=mesh('service-equipment'),shade=mesh('apron-contact');
  const [d,x,height]=serviceLayout(id).fuel, port=new T.Vector3(x,height+(id==='a350'?0:.18),-d);
  const t={phase:'refuel',guide,tanker:.7,fuelTarget:30000};
  const tick=(k,fuel=22500)=>{t.tanker=k;ramp.update(t,{fuel});scene.updateMatrixWorld(true);};
  const ring=i=>{
    const p=new T.Vector3();
    for(let j=0;j<12;j++)p.add(v.fromBufferAttribute(hose,i*12+j));
    return p.divideScalar(12);
  };
  // Keep the socket hollow throughout payout and reverse travel. Even
  // circumscribed boxes around the two handles must clear every segment.
  const rim=[],fittings=[];
  const extents=new T.Vector3(.5,.5,.5);
  let raised,locked;
  for(let step=1;step<=96;step++){
    tick(.76+.24*step/96);
    rim.length=fittings.length=0;
    const arms=[];
    for(const batch of [boxes,tubes])for(let i=0;i<batch.count;i++){
      batch.getMatrixAt(i,m);
      if(v.setFromMatrixPosition(m).distanceTo(port)>.8)continue;
      batch.getColorAt(i,c);
      const part=new OBB(new T.Vector3(),extents.clone()).applyMatrix4(m);
      if([0x8f9eaa,0x33404a,0xffbd32,0x24313c].includes(c.getHex()))rim.push(part);
      else fittings.push(part);
      if(batch===boxes && c.getHex()===0xee3822)arms.push(part.center);
    }
    assert.equal(rim.length,20);
    for(const a of rim)for(const b of fittings)assert.ok(!a.intersectsOBB(b),id+' handle struck flange '+step);
    if(step===91 || step===96){
      assert.ok(ring(48).addScaledVector(up,.42).distanceTo(port)<.0001,'seated before locking');
      assert.equal(arms.length,1);
      if(step===91)raised=arms[0];else locked=arms[0];
    }
  }
  assert.ok(locked.y-raised.y>.08,'latch stroke while seated');
  const segments=rim.filter(o=>o.halfSize.y>.04);
  assert.equal(segments.length,12);
  for(const lod of id==='a350'?['']:['','.phone']){
    const url=new URL('../assets/aircraft/'+id+'/'+id+lod+'.glb',import.meta.url);
    if(!existsSync(url)){console.log('SKIP wing',id+lod);continue;}
    const model=airframe(url);
    for(const s of segments){
      const top=v.set(0,s.halfSize.y,0).applyMatrix3(s.rotation).add(s.center);
      ray.set(top.clone().addScaledVector(up,-.25),up);
      const [hit]=ray.intersectObjects(model.tris,false);
      assert.ok(hit && Math.abs(hit.point.y-top.y)<.007,id+lod+' adapter fit');
    }
    model.dispose();
  }

  // Measure centres, orientation and coverage of the apron projections,
  // including the short A320 hose that remains suspended above the slab.
  let samples=0, low=Infinity, high=-Infinity, lower, upper;
  for(let i=6;i<=42;i+=2){
    const q=ring(i);
    if(q.y>.83)continue;
    const tangent=ring(i+1).sub(ring(i-1)).setY(0).normalize();
    const floor=q.y;
    q.y=.026;
    let found=false;
    for(let j=0;j<shade.count;j++){
      shade.getMatrixAt(j,m);
      if(v.setFromMatrixPosition(m).distanceTo(q)>.001)continue;
      assert.ok(Math.abs(v.setFromMatrixColumn(m,2).normalize().dot(tangent))>.9999);
      const pad={width:v.setFromMatrixColumn(m,0).length(),alpha:shade.geometry.attributes.color.getW(j)};
      if(floor<low){low=floor;lower=pad;}
      if(floor>high){high=floor;upper=pad;}
      found=true;
    }
    assert.ok(found,'missing projected hose segment');
    samples++;
  }
  assert.ok(samples>=8 && upper.width>lower.width*1.4 && upper.alpha<lower.alpha*.6);
  let pads=0;
  for(let i=0;i<tubes.count;i++){
    tubes.getMatrixAt(i,m);
    if(Math.abs(v.setFromMatrixColumn(m,0).length()-.193)<.0001){
      assert.ok(Math.abs(v.set(0,0,-.5).applyMatrix4(m).y)<.0001);
      pads++;
    }
  }
  assert.equal(pads,2);

  // The actual mass change drives the register. No equipment rebuild,
  // lamp additions or matrix uploads when only the reading changes.
  const {eye,focus}=serviceShot(t,id,ramp.actors);
  const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
  camera.position.copy(eye);camera.lookAt(focus.x,focus.y,focus.z);camera.updateMatrixWorld();
  const versions=()=>[boxes,tubes,shade].map(o=>o.instanceMatrix.version).concat(hose.version);
  const before=versions(),base=colors.version;
  for(const n of [0,3,6,6,12]){
    tick(1,22500+625*n);
    assert.deepEqual(versions(),before);
    let lit=0;
    for(let j=0;j<colors.count;j++){
      if(c.fromBufferAttribute(colors,j).getHex()!==0x4eeaa4)continue;
      const cell=v.fromBufferAttribute(shell.geometry.attributes.position,j).applyMatrix4(shell.matrixWorld);
      const p=cell.clone().project(camera);
      assert.ok(p.x>-.52 && p.x<.822 && Math.abs(p.y)<.75,'meter in service view');
      ray.set(camera.position,cell.clone().sub(camera.position).normalize());
      ray.far=cell.distanceTo(camera.position)-.002;
      assert.equal(ray.intersectObjects([shell,boxes,tubes,mesh('apron-work-lights')],false).length,0,'meter visible');
      lit++;
    }
    assert.equal(lit,4*n);
  }
  assert.equal(colors.version,base+3);
  assert.equal(colors.updateRanges[0].count,144);
  tick(.76+.24*91/96,30000);
  assert.ok(ring(48).addScaledVector(up,.42).distanceTo(port)<.0001,'unlock before lowering');
  tick(.76,30000);
  assert.ok(!mesh('refuelling-hose').visible);
  ramp.dispose();
  assert.equal(scene.children.length,0);
  console.log('PASS',id,'wing adapter, lock, feet, hose footprint and metered delivery');
}

// The trolley rolls beyond the truck's terrain sample. Exercise the two
// apron datums on longitudinal and transverse slopes throughout payout.
for(const id of ['a350','a320neo','b737'])for(const h of [0,90,147,286])for(const floor of [-.065,.05]){
  const root=new T.Group(),terrain=p=>2+.02*p.x-.013*p.z;
  let samples=0;
  const ground=(p,y)=>{samples++;return new T.Vector3(p.x,terrain(p)+y,p.z);};
  const gear=equipment(root,ground,id,floor);
  const origin={x:0,z:0,h,y:2},roads=serviceRoads(origin,id),truck=roads.approach(origin).tanker(1);
  const [along,right,level]=roads.layout.fuel,q=station(origin,along,right);
  const port=new T.Vector3(q.x,origin.y+level+(id==='a350'?0:.18),q.z);
  truck.y=terrain(truck)+floor;
  const cart=root.getObjectByName('coupler-lift'),shade=root.getObjectByName('apron-contact');
  const jacket=root.getObjectByName('refuelling-hose').geometry.attributes.position;
  for(let j=1;j<=96;j++){
    gear.begin();gear.tanker(truck,origin,roads.layout.fuel,.76+.24*j/96);gear.finish();
    root.updateMatrixWorld();
    let low=Infinity;
    for(let i=0;i<jacket.count;i++){
      v.fromBufferAttribute(jacket,i);
      low=Math.min(low,v.y-terrain(v)-floor);
    }
    assert.ok(low>.003,'no rubber through sloped pavement');
    for(const d of [-.303,.303])for(const r of [-.301,.301]){
      v.set(r,0,d).applyMatrix4(cart.matrixWorld);
      assert.ok(Math.abs(v.y-terrain(v)-floor)<.0001,'castor on local plane');
    }
    for(let i=0;i<shade.count;i++){
      shade.getMatrixAt(i,m);v.setFromMatrixPosition(m);
      assert.ok(Math.abs(v.y-terrain(v)-floor-.026)<.0001,'shadow follows grade');
    }
    if(j===96){
      const top=new T.Vector3();
      for(let i=jacket.count-12;i<jacket.count;i++)top.add(v.fromBufferAttribute(jacket,i));
      top.multiplyScalar(1/12).addScaledVector(up,.42);
      assert.ok(top.distanceTo(port)<.0001,'upright mast on tilted trolley');
      assert.ok(id==='a320neo'?low>.18:low<.005,'slack on the long runs');
    }
  }
  assert.equal(samples,3,'three fixed samples across the entire lift');
  gear.dispose();
}
console.log('PASS hose, castors, shadow and wing datum in 2304 sloping poses');
