// At each unapproved part of a real KSFO arrival, the pilot may take
// control without receiving a route, releasing the brake or losing A7.
import assert from 'node:assert/strict';
import {groundGame,land,models,distance} from './ground-game.mjs';

for(const make of models)for(const stage of ['vacate','cross','inbound']){
  const g=groundGame('KSFO',{make});
  const {f,ops,press,until,permit,step,button,lever}=g;
  await land(g,'28R');
  const resets=f.resets,t=ops.active;
  assert.equal(t.stop.ref,'A7');
  press('planIn');until('vacate');
  const legs=t.lane.legs;
  for(const leg of legs){
    until(leg.phase);
    if(leg.phase===stage)break;
    permit(leg.phase,'autoIn');
  }
  assert.equal(t.phase,stage);
  assert.ok(!t.atc.cleared && !button('autoIn') && f.parkingBrake);
  const before={...f.position};
  press('manual');
  assert.equal(t.phase,'taxi');
  assert.ok(!t.driver && !t.manualGuide && !t.lane);
  for(let n=0;n<10;n++)step();
  assert.ok(f.parkingBrake && distance(before,f.position)<.18 && !button('autoIn'));
  f.command('ground',{op:'brake',value:0});
  for(let n=0;n<90;n++){
    lever.throttle=.27;
    step(.05);
    if(f.groundSpeed>.75)break;
  }
  assert.ok(!f.parkingBrake && f.groundSpeed>.5 && f.resets===resets);
  assert.equal(t.phase,'taxi');
  assert.equal(ops.active,t);
  assert.equal(t.stop.ref,'A7');
  g.dispose();
}
console.log('PASS pilot takeover before runway, crossing and inbound clearances',models.length,'flight model(s)');
