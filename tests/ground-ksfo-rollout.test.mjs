// A single measured taxiway segment crosses both 01 centre lines.
// Keep the real parked fleet and native pavement under the aircraft.
import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import {groundGame, land, models, wheelSurface} from './ground-game.mjs';
import {parkedColliders} from './ground-parked.mjs';
import {atStand} from '../src/ground/stands.js';
import {along} from '../src/ground/taxi-graph.js';
import jet from '../src/aircraft/a350/spec.js';

import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

if (!hasAirportMesh('KSFO')) process.exit(0);
for (const make of models) for (const spec of [jet,narrow,boeing]) {
  const g=groundGame('KSFO',{make,spec});
  const {world,f,gate,ops}=g;
  try {
    const extra=await parkedColliders(g), hit=world.hitTest;
    world.hitTest=(...a)=>extra.hitTest(...a) || hit(...a);
    const solid=wheelSurface(g);
    const wheels=f.spec.contacts.filter(c=>c.kind==='main' || c.kind==='nose');
    await land(g,'01L');
    const t=ops.active,resets=f.resets;
    g.press('planIn');
    g.until('vacate');
    const {lane,driver}=t;
    assert.equal(lane.end.ident,'01L');
    assert.ok(Math.abs(along(lane.end,lane.points[1])-1777)<1);
    // Different rollout distances. The A320 and 737 stop with a part of
    // the fuselage over 28L and 28R respectively, beyond the centreline.
    assert.deepEqual(lane.legs[0].via.map(s=>s.ident),spec===boeing ? ['28R'] : ['28L','28R']);
    assert.deepEqual(lane.legs.filter(l=>l.phase==='cross').map(l=>l.strip.ident),['28R','28L']);
    let samples=0;
    for(const leg of lane.legs) {
      g.until(leg.phase);
      assert.ok(f.parkingBrake && !g.button('autoIn'));
      for(const r of leg.via || (leg.strip ? [leg.strip] : [])) {
        assert.equal(t.atc.role,'Tower');
        assert.match(t.atc.instruction,new RegExp('runway '+r.ident,'i'));
        assert.match(t.atc.readback,new RegExp('runway '+r.ident,'i'));
      }
      g.permit(leg.phase,'autoIn');
      for(let i=0;i<16000 && t.phase==='taxiIn';i++) {
        g.step();
        const pose={...f.position,h:f.heading};
        for(const {name,position:p} of wheels) {
          assert.ok(solid(atStand(pose,-p.z,p.x)),name+' off the pavement at '+driver.travelled);
          samples++;
        }
      }
      assert.ok(f.parkingBrake && !driver.blocked,driver.reason);
    }
    assert.ok(t.phase==='parked' && t.guide.ready && f.resets===resets);
    assert.equal(gate.id,'A7');
    assert.ok(samples>0 && t.guide.distance<1.2);
    console.log('PASS',f.spec.id,'KSFO 01L → A7',t.guide.distance.toFixed(2),'m',samples,'wheel samples');
  } finally {
    g.dispose();
  }
}
