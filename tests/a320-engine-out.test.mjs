import assert from 'node:assert/strict';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { tasFromCas } from '../src/flight/fixedwing-atmosphere.js';
import spec from '../src/aircraft/a320neo/spec.js';

// The A320's thrust table holds the climb rating. With one engine out the other one may give its maximum continuous thrust, or the
// aircraft would hardly hold 20,000 ft at 65 t (one-engine ceiling there: about 25,000 ft, estimate).
const KT = 0.514444, FT = 0.3048, clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const world = { getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
function climb(feet, kt, fail) {
  const f = createFixedWingModel(spec), alt = feet * FT;
  f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: tasFromCas(kt * KT, alt) }, world, { throttle: 1 });
  if (fail) assert.ok(f.failures.inject('engine', { index: 0 }));
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0 };
  let I = 0, from = 0, n = 0, hold = f.pitch;
  for (let i = 0; i < 60 * 150; i++) {
    hold = clamp(hold + (f.ias - kt * KT) * 0.0012 + (f.ias - (climb.last ?? f.ias)) * 0.35, -4, 15); climb.last = f.ias;
    inp.pitch = clamp(0.12 * (hold - f.pitch) - 0.12 * f.ad.q * 57.3, -1, 1);
    inp.roll = clamp(-0.05 * f.roll - 0.02 * f.ad.p * 57.3, -1, 1);
    I = clamp(I + 0.03 * f.sideslip / 60, -1, 1); inp.yaw = fail ? clamp(I + 0.08 * f.sideslip, -1, 1) : 0;
    f.step(1 / 60, inp, world);
    if (i === 60 * 60) from = f.position.y;
    n = i;
  }
  climb.last = undefined;
  return { fpm: (f.position.y - from) / FT / ((n - 3600) / 3600), ias: f.ias / KT, most: f.pp.limits(6100, 0.45, 0.53).tmil, beta: f.sideslip, roll: f.roll };
}
const both = climb(20000, 205, false), one = climb(20000, 205, true), k = one.most / both.most;
assert.ok(both.fpm > 1000 && Math.abs(one.ias - 205) < 4 && Math.abs(one.roll) < 1 && Math.abs(one.beta) < 0.5, 'steady climbs at green dot');
assert.ok(k > 1.10 && k < 1.18, `the other engine at its continuous rating: x${k.toFixed(3)}`);
assert.ok(one.fpm > 120 && one.fpm < 500, `one engine, 65 t, 20,000 ft: ${one.fpm.toFixed(0)} ft/min`);
const high = climb(28000, 205, true);
assert.ok(high.fpm < 0, `no climb on one engine at 28,000 ft (${high.fpm.toFixed(0)} ft/min)`);
console.log(`PASS A320 with one engine out: ${one.fpm.toFixed(0)} ft/min at 20,000 ft, ${high.fpm.toFixed(0)} at 28,000 ft`);
