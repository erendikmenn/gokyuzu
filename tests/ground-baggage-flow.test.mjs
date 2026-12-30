import assert from 'node:assert/strict';
import * as T from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { gateLoad, transferSeconds } from '../src/ground/gate-load.js';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads } from '../src/ground/ramp-traffic.js';
import { atStand } from '../src/ground/stands.js';
import { turnaround } from '../src/ground/turnaround.js';

// Measure the real instance matrices against the aircraft, independently
// of transfer progress. Include the case still visible inside the hold.
const world={getGroundHeight:()=>0,isOnRunway:()=>false,isWater:()=>false,hitTest:()=>null};
const dt=.025, m=new T.Matrix4(), other=new T.Matrix4(), color=new T.Color();
const p=new T.Vector3(), size=new T.Vector3(), rotation=new T.Quaternion();
const bounds=new T.Box3(), envelope=new T.Box3();
for(const id of ['a350','a320neo','b737']){
  const spec=(await import('../src/aircraft/'+id+'/spec.js')).default;
  const root=new T.Group(), gear=equipment(root,undefined,id);
  const stop={x:0,z:0,h:0,y:0,nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
  const roads=serviceRoads(stop,id), path=roads.approach(stop);
  const [d,x,y]=roads.layout.hold;
  const lip=new T.Vector3(x,y+.107,-d);
  const shells=['baggage-shell','baggage-fabric'].map(name=>root.getObjectByName(name));
  const trim=root.getObjectByName('baggage-fittings');
  envelope.makeEmpty();
  for(const mesh of [...shells,trim]){
    mesh.geometry.computeBoundingBox();
    envelope.union(mesh.geometry.boundingBox);
  }
  const f=createFixedWingModel(spec,{failureSeed:123});
  const load=gateLoad(spec,undefined,true),manifest={};
  f.reset({...atStand(stop,-stop.nose),heading:0},world,load.initial);
  f.command('unlimitedFuel');
  const signature=[],home=[],seat=[],seen=new Set();
  let t,previous=[],frames=0, peak=0;

  function draw(){
    const cars=path.train(t.carts).map(q=>({...q,y:0}));
    const local=cars.map(q=>new T.Matrix4().makeRotationY(-q.h*Math.PI/180).setPosition(q.x,q.y,q.z).invert());
    gear.begin();gear.train(cars,stop,roads.layout.hold,t.carts,t);gear.finish();
    const next=[],index=[0,0];
    let aboard=60-trim.count;
    const loading=t.phase==='loading';
    assert.equal(trim.count,shells[0].count+shells[1].count);
    for(let i=0;i<trim.count;i++){
      trim.getMatrixAt(i,m);
      m.decompose(p,rotation,size);
      const part=Number(i%3===1), mesh=shells[part];
      mesh.getMatrixAt(index[part],other);
      mesh.getColorAt(index[part]++,color);
      assert.ok(m.equals(other),'hardware switched shells');
      const key=[part,color.getHex(),...size.toArray().map(n=>n.toFixed(5))].join('/');
      assert.equal(key,signature[i]??=key,'identity or size changed at case '+i);
      if(!home[i]){
        home[i]=m.clone();
        const cart=cars.findIndex((q,n)=>n && Math.hypot(p.x-q.x,p.z-q.z)<1.5);
        seat[i]={cart,pose:m.clone().premultiply(local[cart])};
      }
      next.push(p.clone());
      if(previous[i]){
        const step=p.distanceTo(previous[i]);
        assert.ok(step<.083,[id,i,'jump',step,t.phase,t.progress].join(' '));
        peak=Math.max(peak,step);
      }
      if(t.transfer){
        // The photocell is 34 cm each side of the upper roller. Even
        // the far wheel or handle must have cleared the door plane.
        const inside=p.x<=x-.34+1e-6;
        const outside=p.x>x && p.distanceTo(lip)>=.34-1e-6;
        const onPlane=loading?inside:!outside;
        if(onPlane)aboard++;
        bounds.copy(envelope).applyMatrix4(m);
        if(loading && onPlane)assert.ok(bounds.max.x<x);
        if(!loading && !onPlane)assert.ok(bounds.min.x>x);
        if(Math.abs(p.x-x)<.05)seen.add(i);
        if(i<t.transfer.first)assert.ok(m.equals(home[i]),'parked case moved on reconnect');
      }else{
        const {cart,pose}=seat[i];
        other.multiplyMatrices(local[cart],m);
        assert.ok(other.elements.every((n,j)=>Math.abs(n-pose.elements[j])<.00001),'case slipped on a turning cart');
        if(t.carts===1)assert.ok(m.equals(home[i]),'wrong shelf on reconnect');
      }
    }
    assert.equal(t.bags,aboard,[id,t.phase,t.progress,'physical count'].join(' '));
    if(t.transfer){
      const initial=60-t.transfer.first;
      assert.equal(t.progress,(loading?aboard:initial-aboard)/initial);
    }
    assert.equal(f.mass-f.fuel,load.zfw-20*(60-aboard));
    assert.equal(manifest.offloaded,60-aboard);
    previous=next;
    frames++;
  }
  function until(phase){
    for(let n=0;t.phase!==phase && n<500;n++)f.step(.1,t.control({},.1),world);
    assert.equal(t.phase,phase,t.reason);
  }
  function dock(planned,phase){
    previous=[];
    if(planned)load.shutDownAtGate(f);
    t=turnaround(f,stop,{load:planned?load:undefined,manifest,unlimited:true});
    t.act('next');t.act('next');until('connect');
    t.act('next');
    if(home.length)for(let k=0;t.phase==='docking';k++){
      assert.ok(k<800);
      t.control({},dt);previous=[];draw();
    }
    until(phase);
    draw();
  }
  function advance(phase,done){
    t.act('next');assert.equal(t.phase,phase);draw();
    const stop=typeof done==='number';
    let steps=0, prior=t.bags;
    for(;t.phase===phase && !(stop && t.bags===done);steps++){
      assert.ok(steps<=transferSeconds(60)/dt+1);
      t.control({},dt);draw();
      assert.ok(t.bags===prior || t.bags===prior+(phase==='loading'?1:-1));
      prior=t.bags;
    }
    if(!stop){
      assert.equal(t.phase,done);
      if(done==='loaded')assert.equal(steps*dt,52.25);
    }
  }
  function cancel(){
    const mass=f.mass, count=t.bags, phase=t.phase;
    t.act('cancel');t.act('cancel');draw();
    assert.ok(t.aborting && t.phase===phase);
    for(let step=0;t.phase===phase;step++){
      assert.ok(step<500 && t.carts===1 && t.dock===1 && f.parkingBrake);
      t.control({},dt);draw();
      assert.equal(t.bags,count);
      assert.equal(f.mass,mass);
    }
    assert.equal(t.phase,'disconnect');
    assert.equal(trim.count,60-count);
    // The returning train keeps its load on both articulated trailers
    // right up to the point where it stops in the service bay.
    previous=[];
    for(let n=0;t.phase==='disconnect';n++){
      assert.ok(n<800);
      t.control({},dt);
      previous=[];
      draw();
    }
    assert.equal(t.phase,'start');
    assert.equal(t.carts,0);
    assert.equal(trim.count,60-count);
    t.act('next');until('done');
  }
  dock(true,'empty');
  assert.equal(new Set(signature).size,60,'sixty distinct signatures');
  t.act('next');advance('loading',31);cancel();
  dock(true,'unload');
  assert.equal(t.bags,31);
  advance('unloading',13);cancel();
  dock(false,'unload');
  assert.equal(t.bags,13);
  advance('unloading','empty');
  assert.equal(trim.count,60);
  t.act('next');advance('loading','loaded');
  assert.equal(trim.count,0);
  assert.equal(seen.size,60);
  assert.equal(f.mass,load.zfw+load.fuel);
  // Fast service at reconnect may be requested before either cart is
  // dispatched again. Do not leave copies of the loaded cases in the yard.
  t.act('cancel');until('start');t.act('next');until('done');
  dock(true,'unload');
  advance('unloading',47);cancel();
  load.shutDownAtGate(f);
  t=turnaround(f,stop,{load,manifest,unlimited:true});
  t.act('next');t.act('next');until('connect');
  draw();
  assert.equal(trim.count,13);
  t.act('skip');draw();
  assert.equal(t.phase,'disconnect');
  assert.equal(trim.count,0);
  assert.equal(f.mass,load.zfw+load.fuel);
  console.log('PASS',id,frames,'frames, 60 stable identities, three partial returns, fast reconnect, peak step',peak.toFixed(4),'m');
  gear.dispose();f.dispose?.();
}
