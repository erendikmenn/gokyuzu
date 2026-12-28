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
