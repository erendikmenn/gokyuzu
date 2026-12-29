// The nominal hold can sit on the far side of a closer painted bar.
// Reject that candidate before dispatching the tug or the taxi driver.
import assert from 'node:assert/strict';
import {groundGame, models} from './ground-game.mjs';
import {across} from '../src/ground/taxi-graph.js';

import {departureHold} from '../src/ground/hold-position.js';
import jet from '../src/aircraft/a350/spec.js';

// A short connection may be rolled into the crossing only if the tail
// is already clear at the *earliest* permitted stop. Never mutate another
// candidate's legs when the path search compares several intersections.
{
  const end={ident:'24R'},strip={ident:'24L'};
  const stop=100+jet.length/2+jet.contacts.find(c=>c.kind==='nose').position.z;
  const route=gap=>({end,hold:stop,legs:[
    {phase:'route',short:strip,goal:10},
    {phase:'cross',strip,goal:100-gap},
    {phase:'route',clearOf:strip,goal:stop},
  ]});
  const prepare=r=>departureHold(r,{meta:{}},jet);
  for(const gap of [-8,0,1.99])assert.equal(prepare(route(gap)),null);
  for(const gap of [2,17,19.99]){
    const r=route(gap),lane=prepare(r);
    assert.deepEqual(lane.legs.map(l=>l.phase),['route','cross']);
    assert.equal(lane.legs[1].goal,lane.hold);
    assert.equal(lane.legs[1].short,end);
    assert.equal(r.legs.length,3);
    assert.equal(r.legs[1].goal,100-gap);
  }
  assert.equal(prepare(route(20)).legs.length,3);
}

for(const [id,runways] of [['KSFO',['28R']],['LTFM',['34L','16R','35L','17R']]]) {
  for(const [i,ident] of runways.entries()) {
    const g=groundGame(id,{make:models[i%models.length]});
    const {f,world,ops,press,permit,until}=g;
    try {
      world.departureRunway={airport:id,ident};
      let assigned;
      g.state.onDepartureRunway=r=>{assigned=r;};
      assert.ok(g.request());
      const t=ops.active,resets=f.resets;
      press('next');until('connect');press('skip');
      permit('push','next');until('start');press('next');until('route');
      assert.ok(t.driver && t.atc,'a rejected hold must not leave the pilot without a route');
      const {departure:r,lane}=t;
      assert.equal(assigned.ident,r.ident);
      assert.equal(world.departureRunway.ident,r.ident);
      assert.ok(lane.hold>=5 && (!lane.legs || lane.hold-lane.legs.at(-2).goal>=20));
      if(lane.mark!=null)assert.ok(lane.hold+10<=lane.mark,'leave room at the painted hold');
      for(const l of lane.legs || [{phase:'route'}]) {
        until(l.phase);
        assert.ok(f.parkingBrake);
        permit(l.phase,l.phase==='cross'?'autoIn':'autoTaxi');
      }
      until('holdShort');
      assert.ok(f.parkingBrake && !world.isOnRunway(f.position.x,f.position.z));
      assert.match(t.atc.request,new RegExp('runway '+r.ident,'i'));
      permit('holdShort','lineUp');until('ready');
      assert.ok(f.parkingBrake && Math.abs(across(r,f.position))<2);
      assert.equal(f.resets,resets);
      assert.match(t.atc.instruction,new RegExp('runway '+r.ident,'i'));
      console.log('PASS',id,ident,'request, protected stop, line up',r.ident);
    } finally {
      g.dispose();
    }
  }
}
