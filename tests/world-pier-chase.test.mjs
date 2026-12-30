import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three';
import { setupPage } from './small-dom.mjs';
import { pierSix } from '../src/maps/world/gatwick-pier.js';

setupPage();
globalThis.fetch=async()=>new Response('',{status:404});
const { createCameraRig }=await import('../src/ui/camera.js');
const field={icao:'EGKK',x:238110,z:-150120,elevation:61.57};
const v=(x,z)=>new Vector2(x,z);
const hall=w=>[v(-w,-6),v(w,-6),v(w,6),v(-w,6)];
const fit=pierSix({taxiRefs:['L'],buildings:[[30,hall(130)],[19,hall(180)]]},
  {fwd:()=>[field.x,-field.z]},field,[[v(0,-90),v(0,90)]],p=>p,()=>true);
const bare={getGroundHeight:()=>field.elevation,runways:{airports:[]}};
const world={...bare,terrain:{fields:[{},fit]}};
function setup(w,f,mode) {
  const camera=new PerspectiveCamera(57,16/9,.5,2e5);
  const dom={clientWidth:1360,clientHeight:768,parentElement:document.createElement('div'),addEventListener(){}};
  const control=createCameraRig(camera,dom,w);
  control.setAircraft({object:f,bounds:{radius:44,length:67,span:65,height:17.3}},{id:'a350'});
  control.select(mode);
  return {camera,update:dt=>control.update(dt,f)};
}
for(const sign of [-1,1]){
  const f={position:new Vector3(),quaternion:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),sign<0 ? 0:Math.PI),
    velocity:new Vector3(0,0,sign*5.4),onGround:true};
  const point=(d,x=0)=>f.position.set(field.x+x,field.elevation+5.54,field.z+sign*d);
  for(const mode of ['chase','orbit','cockpit']){
    point(-120);
    const control=setup(bare,f,mode),projected=setup(world,f,mode);
    const a=control.camera,b=projected.camera;
    let changed=0,maxStep=0;
    for(let i=0;i<=3600;i++){
      const d=-120+i*.1;
      point(d);
      const prev=b.position.y;
      control.update(1/54);projected.update(1/54);
      assert.equal(a.fov,b.fov);
      if(mode!=='chase'){
        assert.deepEqual(b.position,a.position);
        assert.ok(b.quaternion.equals(a.quaternion));
        continue;
      }
      if(i>0)maxStep=Math.max(maxStep,Math.abs(b.position.y-prev));
      const origin=f.position;
      assert.ok(Math.abs(b.position.distanceTo(origin)-a.position.distanceTo(origin))<1e-8,'zoom is unchanged');
      if(d< -80 || d>200)assert.deepEqual(b.position,a.position);
      if(d>0 && sign*(b.position.z-field.z)<=0)assert.ok(b.position.y<field.elevation+20);
      changed+=b.position.y<a.position.y-.1;
    }
    if(mode==='chase'){
      assert.ok(changed>1000);
      assert.ok(maxStep<.04,'no frame step greater than 4 cm while crossing');
    }
  }
  point(0,300);
  const a=setup(bare,f,'chase'),b=setup(world,f,'chase');
  a.update(1/60);b.update(1/60);
  assert.deepEqual(a.camera.position,b.camera.position,'follow beside the span');
  point(25);f.onGround=false;
  a.update(1/60);b.update(1/60);
  assert.deepEqual(a.camera.position,b.camera.position,'airborne');
}
console.log('PASS smooth pier clearance both ways, unchanged follow zoom, cockpit, orbit, airborne and parallel lanes');
