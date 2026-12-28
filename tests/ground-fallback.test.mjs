import assert from 'node:assert/strict';
import { distance, groundGame } from './ground-game.mjs';

for (const id of ['LTFJ','SBGR']) {
  const g=groundGame(id,{assist:true});
  const {ops,f,press,permit,until,lever,gate}=g;
  assert.equal(g.request(),true);
  assert.equal(ops.active.stop.ref,id==='LTFJ'?'14':'01');
  assert.equal(ops.active.phase,'parked');
  press('next');until('connect');
  press('skip');permit('push','next');
  until('start');press('next');until('route');
  assert.ok(!ops.active.driver && !ops.active.atc && !g.button('autoTaxi'));
  assert.ok(f.parkingBrake && distance(f.position,gate)>45);
  press('next');
  assert.ok(!ops.active && !g.state.owner && !f.assist.on,'free taxi must not command takeoff power');
  lever.throttle=.3;
  for(let i=0;i<60;i++)g.step(.1);
  assert.ok(f.groundSpeed>.1 && f.groundSpeed<6 && !f.parkingBrake);
  g.dispose();
  console.log('PASS',id,'push and manual release with no surveyed route');
}

// A visible assigned stand and its local apron can outlive the nav data.
{
  const g=groundGame('LTFJ',{configure(state){state.world.runways=null;delete state.navMap;}});
  assert.ok(g.request());
  g.press('next');g.until('connect');g.press('skip');
  g.permit('push','next');
  g.until('start');g.press('next');g.until('route');
  assert.ok(!g.ops.active.departure && !g.button('route'));
  g.press('next');
  assert.ok(!g.ops.active && !g.state.owner && g.f.parkingBrake);
  g.dispose();
  console.log('PASS no runway catalogue or nav UI, keep parking and manual taxi');
}
