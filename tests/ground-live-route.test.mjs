import assert from 'node:assert/strict';
import { distance, groundGame, models } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';

function atExit(make) {
  const g=groundGame('LTFM',{make,assist:true,spawn({ends}){
    const r=ends.find(r=>r.ident==='36');
    return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};
  }});
  assert.ok(g.request());
  g.press('planIn');g.until('vacate');
  return g;
}

for(const make of models)for(const resume of [false,true]){
  const g=atExit(make);
  const {ops,world,permit,press,until,f,step,button}=g;
  const t=ops.active;
  if(resume){
    permit('vacate','autoIn');
    until('taxiIn',()=>t.driver.travelled>30);
    press('stop');until('taxiStop');
    assert.ok(button('resume'));
  }
  const before={...f.position},p=sampleLane(t.lane.points,t.driver.travelled+8);
  world.isWater=(x,z)=>distance({x,z},p)<2;
  // An approval is not a guarantee that the lane remained clear while
  // the pilot was reading back the clearance or waiting to resume.
  if(resume)press('resume');else permit('vacate','autoIn');
  assert.equal(t.phase,'taxiStop');
  assert.ok(f.parkingBrake && t.driver.blocked && !button('resume') && !t.atc);
  for(let i=0;i<20;i++){
    step();
    assert.ok(f.parkingBrake && distance(f.position,before)<.05);
  }
  press('manual');
  assert.ok(ops.active===t && t.phase==='taxi' && !f.assist.on);
  g.dispose();
}
console.log('PASS recheck before first brake release and on resume,',models.length,'models');

for(const rolling of [false,true]){
  const g=atExit(models[0]);
  const {ops,f,world,press,button,until}=g,t=ops.active;
  if(rolling){
    g.permit('vacate','autoIn');
    until('taxiIn',()=>t.driver.travelled>40);
  } else {
    press('atc');until('vacate',()=>button('atc-readback'));
  }
  const runways=world.runways,before={...f.position};
  world.runways=null;
  until('taxiStop');
  assert.equal(ops.active,t);
  assert.ok(f.parkingBrake && !t.atc && !button('resume') && distance(before,f.position)<22);
  press('manual');
  assert.ok(!button('planIn') && ops.active===t && t.phase==='taxi');
  world.runways=structuredClone(runways);
  until('taxi',()=>button('planIn'));
  press('planIn');until('vacate');
  assert.ok(t.atc.stage==='idle' && !button('autoIn'),'fresh request after reacquiring the runway');
  g.dispose();
}
console.log('PASS nav loss during readback and taxi, same gate after reacquisition');

// A runway may arrive without an identifier or direction. Its absence
// must not be interpreted as a clearance, including the other direction.
for(const key of ['ident','headingTrue']){
  const g=groundGame('LTFM',{spawn({ends}){
    const r=ends.find(r=>r.ident==='36');
    return {x:r.px+r.dx*1200,z:r.pz+r.dz*1200,heading:r.course};
  },configure(state,{airport}){
    delete airport.runways.flatMap(r=>r.ends).find(e=>e.ident==='36')[key];
  }});
  assert.ok(g.request() && !g.button('planIn') && !g.button('atc'));
  g.press('cancel');
  assert.ok(!g.ops.active && !g.state.owner);
  g.dispose();
}
console.log('PASS incomplete runway leaves manual steering available');
