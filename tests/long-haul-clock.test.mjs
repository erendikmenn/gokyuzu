// node tests/long-haul-clock.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createCruiseClock, CRUISE_RATES, TICK, MAX_TICKS } from '../src/flight/long-haul-clock.js';

const clear = () => '';
const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => null };
function fly(rate, fps) {
  const host = createInThreadHost({ world });
  const f = host.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  f.reset({ x: 0, z: 0, heading: 0, altitude: 6000, speed: 200 }, world);
  f.command('autopilot');
  const input = { throttle: f.throttle, pitch: 0, roll: 0, yaw: 0 };
  const c = createCruiseClock();
  assert.ok(c.select(rate));
  const step = (h) => { assert.equal(h, TICK); host.step(h, input); };
  for (let i = 0; i < 16 * fps / rate; i++) {
    c.advance(1 / fps, step, clear);
    host.frame();
  }
  assert.equal(host.tick, 16 * 60);
  assert.ok(f.autopilot.on && f.position.z < -2500 && f.fuel < spec.mass.fuelTypical);
  return [f.position.toArray(), f.velocity.toArray(), f.quaternion.toArray(), f.fuel];
}
const normal = fly(1, 60);
for (const rate of CRUISE_RATES) assert.deepEqual(fly(rate, 37), normal);

const c = createCruiseClock();
assert.equal(c.select(32), false);
assert.equal(c.rate, 1);
c.select(16);
let n = 0;
const count = () => n++;
const t = c.advance(0.1, count, clear);
assert.equal(n, MAX_TICKS);
assert.ok(Math.abs(t + c.pending - 1.6) < 1e-9);
c.advance(0, count, clear);
assert.equal(n, 96);
assert.equal(c.pending, 0);
c.advance(0.1, count, clear);
assert.equal(c.advance(0.1, count, clear), 0);
assert.equal(c.rate, 1);
assert.equal(c.reason, 'overload');
assert.ok(Math.abs(c.cancelled - 2.2) < 1e-9);
assert.equal(c.pending, 0);

n = 0;
c.select(16);
assert.equal(c.advance(1 / 30, count, () => n === 3 ? 'failure' : ''), 3 * TICK);
assert.equal(n, 3);
assert.equal(c.rate, 1);
assert.equal(c.reason, 'failure');
assert.equal(c.cancelled, 29 * TICK);
c.select(4);
c.advance(TICK / 8, count, clear);
c.stop();
c.select(2);
assert.equal(c.advance(TICK / 4, count, clear), 0);
assert.equal(c.advance(NaN, count, clear), 0);
assert.equal(c.rate, 1);
console.log('PASS long-haul clock, fixed-step flight parity, overload and safety stops', FDM);
