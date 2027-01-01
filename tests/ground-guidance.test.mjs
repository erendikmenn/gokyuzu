import assert from 'node:assert/strict';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { guidance, clearStrip, stopAssist, PUSH, taxiKey } from '../src/ground/guidance.js';
import { atStand, createStandAllocator } from '../src/ground/stands.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import { loadField } from './ground-field.mjs';

const heavy = { spec: { id: 'a350' }, mass: 283000, groundSpeed: 0 };
assert.equal(taxiKey(heavy), 3);
assert.equal(taxiKey({ ...heavy, groundSpeed: 1.59 }), 2);
for (const spec of [airbus, boeing]) assert.equal(taxiKey({ spec, groundSpeed: 0 }), 2);

const stop = { h: 359, x: 0, z: 0, nose: 11.4 };
const p = { x: 0, z: 11.4 };
const f = { position: p, heading: 1, groundSpeed: 0, throttle: 0, onGround: true };
assert.equal(guidance(f, stop).turn, -2);
assert.equal(guidance(f, stop).ready, true);
for (const change of [{ heading: 10 }, { groundSpeed: 1 }, { throttle: 0.15 }, { onGround: false }, { reverserCmd: true }]) {
  assert.equal(guidance({ ...f, ...change }, stop).ready, false);
}
const input = { yaw: 0.4, throttle: 0.9, brake: 0 };
assert.equal(stopAssist(f, guidance({ ...f, position: { x: -10, z: 15 } }, stop), input), input);
assert.equal(stopAssist(f, guidance(f, stop), input).yaw, input.yaw);

const sf = loadField('sf', 'KSFO');
if (sf) {
  const { apt, world } = sf;
  for (const spec of [airbus, boeing]) {
    for (const ref of ['A15', 'G6', 'remote']) {
      const stands = createStandAllocator(apt.meta);
      const s = stands.reserve(spec, { back: PUSH + 3, clear: (s) =>
        (ref === 'remote' ? s.cls === ref : s.ref === ref) && clearStrip(apt, world, spec, s, PUSH + 3) });
      assert.ok(s, ref);
      assert.ok(!clearStrip(apt, { ...world, isWater: () => true }, spec, s));
      assert.ok(!clearStrip(apt, { ...world, hitTest: () => 'kule' }, spec, s));
      assert.ok(!clearStrip(apt, { ...world, hitTest: (x, y) => y > 11 }, spec, s), 'overhead obstruction at fin height');
      const flight = createFixedWingModel(spec);
      flight.reset({ ...atStand(s, -s.nose - 32), heading: s.h * Math.PI / 180 }, world);
      let lever = 0.2, last;
      for (let i = 0; i < 300; i++) {
        const input = { pitch: 0, roll: 0, yaw: 0, throttle: lever, brake: 0 };
        const inp = stopAssist(flight, guidance(flight, s), input, 0.1, last);
        last = inp === input ? undefined : inp.throttle;
        assert.ok(inp.throttle <= lever && !inp.yaw);
        lever = inp.throttle;
        flight.step(0.1, inp, world);
      }
      const g = guidance(flight, s);
      assert.ok(g.ready, spec.id + ' ' + ref + ' ' + (flight.crashReason || g.left));
      assert.ok(stands.clearForTow(s, spec, g.p, PUSH), spec.id + ' ' + s.ref + ' ' + JSON.stringify(g));
      assert.ok(clearStrip(apt, world, spec, g.p));
    }
  }
}
console.log('PASS ground guidance: nose-wheel alignment, manual thrust and braking on the KSFO apron');
