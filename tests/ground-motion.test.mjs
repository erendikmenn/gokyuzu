// A host publishes after physics. A wheel audit must see that tick, even
// when control() changes the ground phase at the end of a taxi leg.
import assert from 'node:assert/strict';
import {groundGame,models} from './ground-game.mjs';
import spec from '../src/aircraft/a350/spec.js';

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
