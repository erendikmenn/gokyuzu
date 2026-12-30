// UH-60 and a bridge (src/flight/helicopter.js _updateWarnings): the way under the deck is no threat. "PULL UP / Burnu kaldır!" told a pilot who
// passed 30 m below to climb into it; an aircraft has been left alone there since 3f45b3b6. Towards the deck, into it from below, and towards
// anything that stands on the ground it warns as before.
//   node tests/helicopter-bridge.test.mjs            (also the WASM model when it is built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmHelicopter } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import spec from '../src/aircraft/uh60/spec.js';

const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const MODELS = { JS: () => createHelicopterModel(spec, {}), ...(fdm && { WASM: () => createWasmHelicopter(fdm, spec, {}) }) }, KT = 0.514444;
/** Something across the way, 1,000 m ahead, 30 m deep: a deck from 64 to 72 m, or a building up to 72 m. */
const thing = (bottom) => {
  const there = (z) => z < -1000 && z > -1030, span = (x, z, o = {}) => { o.bottom = there(z) ? bottom : Infinity; o.top = there(z) ? 72 : -Infinity; return o; };
  return { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false, getObstacleHeight: (x, z) => (there(z) ? 72 : -Infinity), getObstacleSpan: span, hitTest: () => null };
};
/** Seconds of PULL UP on the way to 30 m behind it; `climb`: three seconds of the throttle key, 32 m up, on the way. */
function pass(make, world, altitude, kt, climb = false) {
  const m = make(), input = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; let warned = 0;
  m.reset({ x: 0, z: 0, heading: 0, altitude, speed: kt * KT }, world); input.throttle = m.collective ?? 0.5; m.command('autopilot');
  for (let k = 0; k < 60 * 90 && m.position.z > -1060; k++) { if (climb && k >= 60 && k < 240) input.throttle += 0.3 / 60; m.step(1 / 60, input, world); if (m.warnings.pullUp) warned += 1 / 60; }
  assert.ok(m.position.z <= -1060); return warned;
}
let n = 0;
for (const [name, make] of Object.entries(MODELS)) {
  for (const kt of [50, 80, 120]) for (const y of [20, 35, 45]) { n++; assert.equal(pass(make, thing(64), y, kt), 0, `${name}: under the deck at ${y} m and ${kt} kt`); }
  for (const kt of [50, 80, 120]) {
    n += 3;
    assert.ok(pass(make, thing(64), 66, kt) > 1, `${name}: into the deck at ${kt} kt`);
    assert.ok(pass(make, thing(64), 35, kt, true) > 0.5, `${name}: climbing into the deck at ${kt} kt`);
    assert.ok(pass(make, thing(0), 35, kt) > 1, `${name}: into a building at ${kt} kt`);
  }
}
console.log(`PASS no PULL UP on the way under a bridge, as before into one (${n} flights, ${Object.keys(MODELS).join(' and ')})`);
