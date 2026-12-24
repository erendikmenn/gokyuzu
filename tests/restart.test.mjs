// "Yeniden başla" is a new flight: after a wild one (random hands, failures, relit engines, wind) the aircraft put back at a start flies the next
// minute bit for bit as one that was just built: nothing of the last flight is left in it.
//   node tests/restart.test.mjs [ids]   (GK_FDM=wasm: over the Rust core)
import assert from 'node:assert/strict';
import { createFixedWingModel, createHelicopterModel } from './fdm.mjs';
import { rng } from '../src/missions/util.js';

const WORLD = { runways: { airports: [] }, getGroundHeight: (x) => 8 * Math.max(0, Math.sin(x / 900)), isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const WING = ['gear', 'flapsUp', 'flapsDown', 'speedbrake', 'speedbrakeOn', 'speedbrakeOff', 'reverser', 'autopilot', 'lights', 'canopy', 'emergency', 'parkingBrake'], ROTOR = ['autopilot', 'lights', 'emergency', 'parkingBrake'];
const FAILURES = [['engine', { index: 0 }], ['engine', { index: 1 }], ['fire', { index: 0, delay: 1 }], ['hydraulic', {}], ['gear', { which: 'nose' }], ['birdStrike', {}], ['tailRotor', {}], ['engineAll', {}]];
const SEEDS = [1, 2, 3, 6, 8, 11];
/** What the flight is: its place and motion, what its parts do. (The engines' dials run on from where they stood: a filter.) */
const read = (f) => [f.position.x, f.position.y, f.position.z, f.velocity.x, f.velocity.y, f.velocity.z, f.heading, f.pitch, f.roll, f.ias, f.throttle, f.gear, f.flaps, f.speedbrake, f.reverser, f.fuel, f.gForce, f.onGround, f.crashed, f.autopilot.on, f.flapsLabel];
/** Random hands on the controls. */
const hands = (f, i, r, k, acts, p) => { const t = k / 60; i.pitch = Math.sin(t * 1.3 + p) * 0.5; i.roll = Math.sin(t * 0.7 + 2 * p) * 0.6; i.yaw = Math.sin(t * 0.4 + p) * 0.4; i.brake = r() < 0.02 ? 1 : 0; if (r() < 0.01) i.throttle = r(); if (r() < 0.015) f.command(acts[Math.floor(r() * acts.length)]); };
let count = 0, catching = 0;
for (const id of (process.argv[2] || 'a320neo,b737,f16,f4,f22,f35,kaan,nf5,uh60').split(',')) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', acts = heli ? ROTOR : WING, make = () => (heli ? createHelicopterModel : createFixedWingModel)(spec, { failureSeed: 7 });
  for (const seed of SEEDS) for (const start of [{ x: 0, z: 0, heading: 1, altitude: 900, speed: heli ? 35 : spec.spawnSpeed }, { x: 0, z: 0, heading: 1 }]) {
    const used = make(), assisted = seed % 2 === 0, windy = seed % 3 === 0;
    { // the last flight
      const r = rng(seed * 97), i = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
      if (windy) used.setWeather({ windFromDeg: 120, windKt: 20, turbulence: 'moderate', seed: 3 });
      used.reset(seed % 2 ? { x: 50, z: 80, heading: 2, altitude: 600, speed: heli ? 20 : spec.spawnSpeed * 0.8 } : { x: 50, z: 80, heading: 2 }, WORLD); used.setAssist(!assisted); used.pendingThrottle = null;
      for (let k = 0; k < 60 * (20 + seed * 3); k++) { hands(used, i, r, k, acts, seed); if (k % 600 === 300) { const [kind, o] = FAILURES[Math.floor(r() * FAILURES.length)]; used.failures.inject(kind, o); } used.step(1 / 60, i, WORLD); }
      if (used.pp?.engines.some((e) => e.xs >= 0)) catching++;
      if (windy) used.setWeather(null);
    }
    const next = (f) => {
      f.reset(start, WORLD); f.setAssist(assisted); const r = rng(seed), i = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? f.throttle ?? 0, brake: 0 }, out = []; f.pendingThrottle = null;
      for (let k = 0; k < 60 * 25; k++) { hands(f, i, r, k, acts, seed); f.step(1 / 60, i, WORLD); if (k === 0 || k % 60 === 59) out.push(read(f)); }
      return out;
    };
    const fresh = next(make()), again = next(used); count++;
    for (const [s, a] of fresh.entries()) assert.deepEqual(again[s], a, `${id}, seed ${seed}, ${start.altitude ? 'in the air' : 'on the ground'}: after ${s} s the restarted aircraft is not where a new one is`);
  }
}
// two states of the ground roll that random hands do not end in: the lever latched at idle after the reversers are stowed with power on, and the brakes armed
// for a rejected take-off. Neither is the next flight's.
if (!process.argv[2]) for (const [what, before, after] of [
  ['the lever latched at idle by the reversers', (f, i, run) => { i.throttle = 0; run(1); f.command('reverser'); run(2); i.throttle = 0.6; run(1); f.command('reverser'); run(0.5); }, (f, i, run) => { i.throttle = 0.6; run(20); }],
  ['the brakes armed for a rejected take-off', (f, i, run) => { i.throttle = 0.9; run(3); }, (f, i, run) => { i.throttle = 0.65; run(45); i.throttle = 0; run(6); }]]) {
  const spec = (await import('../src/aircraft/a320neo/spec.js')).default, fly = (f, start, hands) => { f.reset(start, WORLD); f.setAssist(false); const i = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }; f.pendingThrottle = null; hands(f, i, (s) => { for (let k = 0; k < s * 60; k++) f.step(1 / 60, i, WORLD); }); };
  const flat = { x: 0, z: 0, heading: 1 }, used = createFixedWingModel(spec, { failureSeed: 7 }), fresh = createFixedWingModel(spec, { failureSeed: 7 });
  fly(used, flat, before); if (process.env.GK_FDM !== 'wasm') assert.ok(used._leverLatched || used.sys.rtoArmed, `${what}: the last flight did not end so`);
  fly(used, flat, after); fly(fresh, flat, after); assert.deepEqual(read(used), read(fresh), `${what} came along into the next flight`); assert.ok(fresh.groundSpeed > 10, `${what}: the flight after stood still`); count++;
}
// (the case that was wrong: an engine that had been relit seconds before was still catching up in the next flight)
assert.ok(catching > 0 || process.env.GK_FDM === 'wasm' || process.argv[2], 'no flight ended with a relit engine: the test lost its case');
console.log(`PASS a restarted aircraft flies as a new one: ${count} flights${catching ? `, ${catching} after a relit engine` : ''}`);
