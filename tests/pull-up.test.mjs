// "PULL UP" stays on while the way leads into something, also when that is narrow. The aircraft asked its way ahead once a second (180 m apart in a
// fighter), the UH-60 at 2, 4, 6 and 9 s only: straight at a building or a ridge the warning went off and on, and at 500 kt some never warned.
//   node tests/pull-up.test.mjs            (also the WASM models when they are built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmFixedWing, createWasmHelicopter } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const IDS = ['a320neo', 'b737', 'f16', 'f22', 'f35', 'f4', 'kaan', 'nf5', 'uh60'];
/** 30 m deep across the way, `far` metres ahead, from `bottom` to `top`; as an obstacle or as ground. */
const thing = (far, bottom, top, ground) => {
  const there = (z) => z < -far && z > -far - 30, span = (x, z, o = {}) => { o.bottom = !ground && there(z) ? bottom : Infinity; o.top = !ground && there(z) ? top : -Infinity; return o; };
  return { runways: { airports: [] }, getGroundHeight: (x, z) => (ground && there(z) ? top : 0), isWater: () => false, isOnRunway: () => false, getObstacleHeight: (x, z) => span(x, z).top, getObstacleSpan: span, hitTest: () => null };
};
/** Level flight on the autopilot towards it: seconds before it at which the warning came, and how often it went off again until it is as close as the first question (1 s, the UH-60 2 s). */
function pass(make, near, speed, world, far, altitude) {
  const m = make(), input = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }; let first = null, off = 0, was = false;
  m.reset({ x: 0, z: 0, heading: 0, altitude, speed }, world); if (m.collective != null) input.throttle = m.collective; m.command('autopilot');
  for (let k = 0; k < 60 * 60; k++) {
    if (m.pendingThrottle != null) { input.throttle = m.pendingThrottle; m.pendingThrottle = null; }
    m.step(1 / 60, input, world); const left = (far + m.position.z) / -m.velocity.z, on = m.warnings.pullUp;
    if (left < near) break;
    if (on && first == null) first = left; if (was && !on) off++; was = on;
  }
  return { first, off };
}
let n = 0;
for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', ahead = heli ? 9 : spec.category === 'fighter' ? 8 : 14, near = heli ? 2.3 : 1.3;
  const MODELS = { JS: () => (heli ? createHelicopterModel : createFixedWingModel)(spec, {}), ...(fdm && { WASM: () => (heli ? createWasmHelicopter : createWasmFixedWing)(fdm, spec, {}) }) };
  for (const [name, make] of Object.entries(MODELS)) for (const speed of heli ? [40, 65] : [spec.spawnSpeed, spec.spawnSpeed * 1.3]) {
    const far = Math.round(speed * (ahead + 8) / 10) * 10 + 7;
    for (const [what, world] of [['a building', thing(far, -Infinity, 700, false)], ['a ridge', thing(far, 0, 700, true)]]) {
      n++; const r = pass(make, near, speed, world, far, 500), at = `${id} (${name}) at ${Math.round(speed)} m/s towards ${what}`;
      assert.ok(r.first > ahead - 1.2, `${at}: warned ${r.first?.toFixed(1)} s before it`);
      assert.equal(r.off, 0, `${at}: the warning went off ${r.off} times`);
    }
    n++; assert.equal(pass(make, near, speed, thing(far, 0, 470, true), far, 500).first, null, `${id} (${name}): 30 m over a ridge`);
  }
}
// flown into a wall: the step that stops the aircraft asks no place that is no number (0 / 0 metres ahead)
for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter'; let none = 0, hits = 0; const see = (x, z) => { if (!Number.isFinite(x + z)) none++; };
  const world = { runways: { airports: [] }, getGroundHeight: (x, z) => (see(x, z), z < -3000 ? 2000 : 0), isWater: () => false, isOnRunway: () => false, getObstacleHeight: (x, z) => (see(x, z), -Infinity), getObstacleSpan: (x, z, o = {}) => { see(x, z); o.bottom = Infinity; o.top = -Infinity; return o; }, hitTest: () => null };
  for (const make of [() => (heli ? createHelicopterModel : createFixedWingModel)(spec, {}), ...(fdm ? [() => (heli ? createWasmHelicopter : createWasmFixedWing)(fdm, spec, {})] : [])]) for (let k = 0; k < 30; k++) {
    const m = make(); m.reset({ x: 0, z: 0, heading: 0, altitude: 600 + k, speed: (spec.spawnSpeed || 60) + k * 0.37 }, world); const input = { pitch: 0, roll: 0, yaw: 0, throttle: m.collective ?? 0.6, brake: 0 }; m.command('autopilot');
    for (let i = 0; i < 60 * 80 && !m.crashed; i++) m.step(1 / 60, input, world); hits += m.crashed; for (let i = 0; i < 30; i++) m.step(1 / 60, input, world);
  }
  assert.ok(hits > 20, `${id}: ${hits} flew into it`); assert.equal(none, 0, `${id}: ${none} places that are no number`);
}
console.log(`PASS PULL UP comes in time and stays on towards something 30 m deep, silent 30 m over it (${n} flights, ${fdm ? 'JS and WASM' : 'JS'})`);
