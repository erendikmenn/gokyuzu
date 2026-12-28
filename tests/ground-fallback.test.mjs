import assert from 'node:assert/strict';
import { distance, groundGame } from './ground-game.mjs';
import { atStand } from '../src/ground/stands.js';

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

// The visible lead-in at Park 14 ends on the apron. The next parallel
// taxiway is across a gap in the native ground mesh, not a straight exit.
for(const id of ['LTFJ','SBGR']){
  const g=groundGame(id,{assist:true,spawn({ends}){
    const r=ends.find(e=>e.ident===(id==='LTFJ'?'06R':'10L'));
    return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};
  }});
  if(id==='LTFJ'){
    const stop={...g.gate.stop,h:g.gate.headingDeg};
    const paved=d=>g.gate.paved(atStand(stop,-d));
    assert.ok(paved(105) && !paved(150) && paved(192));
  } else assert.equal(g.gate.mapped,false);
  assert.ok(g.request() && g.ops.active.phase==='taxi');
  assert.ok(!g.button('planIn') && !g.button('atc'));
  assert.match(g.document.body.textContent,/Otomatik taksi yolu yok/);
  g.lever.throttle=.3;
  for(let i=0;i<40;i++)g.step(.1);
  assert.ok(g.f.groundSpeed>.1 && !g.f.assist.on);
  g.press('cancel');
  assert.ok(!g.ops.active && !g.state.owner && !g.f.assist.on,'no takeoff assist while taxiing');
  g.step(.1);
  assert.ok(g.f.throttle<.4 && !g.f.parkingBrake);
  g.dispose();
  console.log('PASS',id,'no false clearance or takeoff thrust on manual release');
}

// Even the straight push must fit the mounted apron under all wheels.
{
  const g=groundGame('LTFJ');
  const paved=g.gate.paved;
  g.gate.paved=p=>paved(p) && distance(p,g.gate.stop)<49;
  assert.ok(!g.request() && !g.ops.active && !g.state.owner);
  g.dispose();
  console.log('PASS reject missing native pavement behind Park 14');
}
