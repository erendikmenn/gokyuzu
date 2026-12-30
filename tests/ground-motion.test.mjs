// A host publishes after physics. A wheel audit must see that tick, even
// when control() changes the ground phase at the end of a taxi leg.
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {groundGame,models,wheelContact} from './ground-game.mjs';
import spec from '../src/aircraft/a350/spec.js';

{
  const p=spec.contacts.find(c=>c.kind==='nose').position;
  const position=new Vector3(21,44,-29),quaternion=new Quaternion(),view={spec,position,quaternion};
  const angle=Math.PI/180, extended=p.y-spec.gear.staticCompression;
  for(const sign of [1,-1]){
    const sin=Math.sin(angle*sign),cos=Math.cos(angle);
    quaternion.setFromAxisAngle(new Vector3(0,0,1),sign*angle);
    const wheel=wheelContact(view,p);
    assert.ok(Math.abs(wheel.x-position.x-p.x*cos+extended*sin)<1e-10);
    assert.ok(sign*(wheel.x-position.x)>.10,'one degree of bank shifts the nose probe >10 cm');
    quaternion.setFromAxisAngle(new Vector3(1,0,0),sign*angle);
    assert.ok(Math.abs(wheelContact(view,p).z-position.z-p.z*cos-extended*sin)<1e-10);
  }
}

for(const [index,make] of models.entries()){
  let sample;
  const g=groundGame('KSFO',{spec,make,observeMotion(trip,view,phase){
    sample={phase,exit:trip.phase,t:view.simTime,x:view.position.x,z:view.position.z};
  }});
  try{
    assert.ok(g.request());
    g.press('next');g.until('connect');g.press('skip');g.permit('push','next');
    g.until('start');g.press('next');g.until('route');g.permit('route','autoTaxi');
    const start={...g.f.position};
    let count=0;
    while(g.ops.active?.phase==='taxiOut'){
      sample=null;
      g.step(.1);
      assert.ok(sample && sample.phase==='taxiOut');
      assert.equal(sample.t,g.f.simTime,'sample is from the previous simulation tick');
      assert.equal(sample.x,g.f.position.x);
      assert.equal(sample.z,g.f.position.z);
      assert.ok(++count<15000,'taxi stalled');
    }
    assert.ok(Math.hypot(sample.x-start.x,sample.z-start.z)>50);
    assert.equal(sample.exit,'holdShort');
    assert.ok(g.f.parkingBrake && g.f.groundSpeed<.3);
    console.log('PASS',index?'WASM':'JS',count,'fresh taxi samples including the stop');
  }finally{g.dispose();}
}
