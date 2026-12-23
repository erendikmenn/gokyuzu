// UH-60 in a held hover or cruise: the throttle key moves the height that is held, at the same rate on every display (src/flight/helicopter.js
// _handleLever). The model runs at 120 Hz: on a faster display some frames have no step, and what the key did in them was lost (240 Hz: half);
// and a lever written twice with the same value (such a frame, or the collective at its limit while climbing) was taken for an input that
// keeps nothing written: from then on the key was dead for the flight.
//   node tests/helicopter-lever.test.mjs            (also the WASM model when it is built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmHelicopter } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { createInput } from '../src/flight/input.js';
import spec from '../src/aircraft/uh60/spec.js';

const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const MODELS = { JS: () => createHelicopterModel(spec, {}), ...(fdm && { WASM: () => createWasmHelicopter(fdm, spec, {}) }) };

/** The held height after each press: `+3` = X for 3 s, `-3` = Z; each followed by 3 s without a key. */
function flight(make, hz, from, presses) {
  const on = {}, input = createInput({ addEventListener: (n, f) => { on[n] = f; } }), m = make();
  const key = (type, code) => on[type]({ code, key: '', repeat: false, metaKey: false, altKey: false, ctrlKey: false, target: null, isTrusted: true, preventDefault() {} });
  globalThis.__game = { flight: m };   // (as on the page: the input looks for it)
  input.setAircraft(spec); m.reset({ x: 0, z: 0, heading: 0, ...from }, world);
  const run = (s) => { for (let k = Math.round(s * hz); k > 0; k--) { input.update(1 / hz); m.step(1 / hz, input.state, world); assert.ok(!m.crashed); } };
  run(0.5); m.command('autopilot'); run(3); assert.ok(m.autopilot.on);
  return presses.map((p) => { const a = m.autopilot.altitude; key('keydown', p > 0 ? 'KeyX' : 'KeyZ'); run(Math.abs(p)); key('keyup', p > 0 ? 'KeyX' : 'KeyZ'); run(3); return m.autopilot.altitude - a; });
}
let n = 0;
for (const [name, make] of Object.entries(MODELS)) for (const [where, from] of [['hover', { altitude: 60, speed: 0 }], ['cruise', { altitude: 300, speed: 41 }]]) {
  const presses = [3, -3, 3, 3, 3, -3, 3, 1, -1, 1], still = flight(make, 60, from, presses);
  for (const [k, p] of presses.entries()) assert.ok(Math.abs(still[k] / p - 10.6) < 0.6, `${name}, ${where}: ${p} s of the key moved the height by ${still[k].toFixed(1)} m`);
  for (const hz of [24, 30, 75, 120, 144, 165, 240]) {
    const r = flight(make, hz, from, presses); n += r.length;
    for (const [k, p] of presses.entries()) assert.ok(Math.abs(r[k] - still[k]) < 1.2, `${name}, ${where}, ${hz} Hz, press ${k + 1} (${p} s): ${r[k].toFixed(1)} m, at 60 Hz ${still[k].toFixed(1)} m`);
  }
}
console.log(`PASS the throttle key moves the held height alike at 24 to 240 Hz (${n} presses, ${Object.keys(MODELS).join(' and ')})`);
