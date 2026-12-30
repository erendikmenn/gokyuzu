// node tests/long-haul.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createCruise, flightLimit, freeCruise } from '../src/flight/long-haul.js';
import { flightSnapshot } from '../src/core/gpu-resume.js';

const world = { playable: true, terrain: { levelAt: () => 5, stats: {} }, getGroundHeight: () => 0, isWater: () => false, hitTest: () => null };
const host = createInThreadHost({ world });
const f = host.attach(createFixedWingModel(spec, { failureSeed: 7 }));
const input = { pitch: 0, roll: 0, yaw: 0, brake: 0 };
const state = { readyAt: 1, simHost: host, world, view: f, input: { state: input }, def: { spec }, choice: { aircraftId: spec.id } };
const changes = [];
const c = createCruise(state, (rate, why) => changes.push([rate, why]));
const reset = () => {
  f.reset({ x: 0, z: 0, heading: 0, altitude: 6096, speed: 200 }, world);
  f.command('autopilot');
  input.throttle = f.throttle;
};
reset();
for (const other of [{ mission: {} }, { duel: {} }, { missionResumed: true }, { choice: { mission: {} } },
  { simHost: { kind: 'worker' } }, { def: { spec: { category: 'helicopter' } } }]) {
  assert.equal(freeCruise({ ...state, ...other }), false);
}
for (const [key, value] of [['ffc', { entries: [{ status: 'run' }] }], ['ffc', { tracked: 'timed' }],
  ['refuel', { active: true }], ['onboarding', { tutorialActive: true }], ['halted', true]]) {
  state[key] = value;
  assert.equal(c.select(2), false);
  delete state[key];
}
assert.equal(c.select(3), false);
assert.ok(!state.longHaulUsed);
assert.equal(c.limit(), '');
assert.ok(c.select(16));
c.elapsed = 1 / 30;
assert.equal(c.advance(1 / 30, input), 32 / 60);
host.frame();
assert.equal(host.tick, 32);
assert.ok(f.position.z < -90);
input.roll = 0.01;
assert.equal(c.advance(1 / 30, input), 1 / 30);
assert.equal(host.tick, 33);
assert.deepEqual(changes.at(-1), [1, 'manual']);
input.roll = 0;
assert.equal(flightSnapshot(state).longHaulUsed, 1);
for (const [cause, change] of [
  ['manual', () => { input.throttle += 0.01; }],
  ['pilot', () => f.command('autopilot')],
  ['terrain', () => { world.terrain.levelAt = (x, z) => z < -500 ? -1 : 4; }],
  ['terrain', () => { world.terrain.stats.pending = 25; }],
  ['terrain', () => { world.terrain.levelAt = () => 1; world.terrain.stats.inflight = 12; }],
  ['failure', () => f.failures.inject('engine', { index: 0 })],
]) {
  reset();
  world.terrain = { levelAt: () => 4, stats: {} };
  assert.ok(c.select(8));
  change();
  c.advance(1 / 30, input);
  assert.equal(state.cruise, null);
  assert.deepEqual(changes.at(-1), [1, cause]);
}
reset();
for (const v of [{ verticalSpeed: -2 }, { agl: 100 }, { roll: 22 }, { onGround: true }, { crashed: true },
  { gearHandleDown: true }, { ditched: true }, { warnings: { overspeed: true } },
  { autopilot: { ...f.autopilot, mode: 'LOC G/S' } },
  { autopilot: { ...f.autopilot, lnav: true }, nav: { valid: true, phase: 'approach' } },
  { autopilot: { ...f.autopilot, lnav: true }, nav: { valid: true, phase: 'enroute', alt: 3000 } }]) {
  assert.ok(flightLimit({ ...f, ...v }));
}
// A failure in the middle of a render interrupts the burst immediately, without polling the old view.
const step = host.step;
let n = 0;
host.step = (...args) => { step(...args); if (++n === 4) host.model.failures.inject('hydraulic'); };
assert.ok(c.select(16));
assert.equal(c.advance(1 / 30, input), 4 / 60);
assert.equal(n, 4);
assert.deepEqual(changes.at(-1), [1, 'failure']);
console.log('PASS long-haul cruise eligibility, 16×, manual and automatic cutoffs', FDM);
