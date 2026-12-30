// node tests/long-haul-clock.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createCruiseClock, CRUISE_RATES, TICK, MAX_TICKS } from '../src/flight/long-haul-clock.js';

const clear = () => '';
const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => null };
function fly(rate, fps, seconds = 16, intervals = null) {
  const host = createInThreadHost({ world });
  const f = host.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  f.reset({ x: 0, z: 0, heading: 0, altitude: 6000, speed: 200 }, world);
  f.command('autopilot');
  const input = { throttle: f.throttle, pitch: 0, roll: 0, yaw: 0 };
  const c = createCruiseClock();
  assert.ok(c.select(rate));
  const step = (h) => { assert.equal(h, TICK); host.step(h, input); };
  for (const dt of intervals || Array(seconds * fps / rate).fill(1 / fps)) {
    const before = host.tick;
    c.advance(dt, step, clear);
    assert.ok(host.tick - before <= MAX_TICKS);
    assert.ok(host.tick - before <= Math.ceil(dt * rate / TICK * 1.5));
    assert.equal(c.rate, rate);
    host.frame();
  }
  assert.equal(host.tick, seconds * 60);
  assert.ok(f.autopilot.on && f.position.z < -2500 && f.fuel < spec.mass.fuelTypical);
  return [f.position.toArray(), f.velocity.toArray(), f.quaternion.toArray(), f.fuel];
}
const normal = fly(1, 60);
for (const rate of CRUISE_RATES) assert.deepEqual(fly(rate, 37), normal);

// Windows KSFO High, c405499b, HDG northbound at 16×. The 283 ms frame
// previously forced 1× before the regional scene could take ownership.
// Pad to two foreground seconds, then compare all 1,920 physics ticks.
const burst = [116.66, 33.34, 283.32, 33.33, 99.99].map(ms => ms / 1000);
const remainder = 2 - burst.reduce((n, dt) => n + dt, 0);
assert.deepEqual(fly(16, 60, 32, [...burst, ...Array(86).fill(remainder / 86)]), fly(1, 60, 32));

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
// A sustained 10 fps at 16× cannot be serviced. Only completed work counts.
const start = n;
let frames = 0;
while (frames < 30 && c.rate === 16) { frames++; c.advance(0.1, count, clear); }
assert.equal(c.rate, 1);
assert.equal(c.reason, 'overload');
assert.ok(Math.abs(c.cancelled + (n - start) * TICK - frames * 1.6) < 1e-9);
assert.equal(c.pending, 0);

c.select(16);
assert.equal(c.advance(.6, count, clear), 0);
assert.equal(c.reason, 'overload');
c.select(16);
c.advance(.28, count, clear);
assert.ok(c.pending > 3);
let checks = 0;
assert.equal(c.advance(TICK, count, () => ++checks === 2 ? 'terrain' : ''), 2 * TICK);
assert.equal(c.reason, 'terrain');
assert.equal(c.pending, 0);
assert.equal(c.rate, 1);
c.select(16);
c.advance(.28, count, clear);
c.select(2);
assert.equal(c.advance(TICK, count, clear), 2 * TICK);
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
