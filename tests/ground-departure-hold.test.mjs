// The nominal hold can sit on the far side of a closer painted bar.
// Reject that candidate before dispatching the tug or the taxi driver.
import assert from 'node:assert/strict';
import {groundGame, models} from './ground-game.mjs';
import {across} from '../src/ground/taxi-graph.js';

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
