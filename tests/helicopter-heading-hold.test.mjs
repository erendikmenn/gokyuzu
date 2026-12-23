// UH-60 by hand in forward flight: with the wings level and no key pressed it keeps its heading (src/flight/helicopter-afcs.js). The heading
// hold corrects with up to 6° of bank; over 5° that bank was taken for one the pilot had set and kept: the helicopter went on turning, about
// 1° a second, until the next key.
//   node tests/helicopter-heading-hold.test.mjs            (also the WASM model when it is built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmHelicopter } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import spec from '../src/aircraft/uh60/spec.js';

const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const MODELS = { JS: () => createHelicopterModel(spec, {}), ...(fdm && { WASM: () => createWasmHelicopter(fdm, spec, {}) }) };
const off = (a, b) => ((a - b + 540) % 360) - 180;

/** Keys as [control, value, seconds] with a second between them; then 20 s to settle and 10 s to watch: how fast the nose still moves (°/s). */
function flight(make, speed, keys) {
  const m = make(), pilot = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  m.reset({ x: 0, z: 0, heading: 0, altitude: 500, speed }, world); pilot.throttle = m.throttle;
  const run = (s) => { for (let k = Math.round(s * 60); k > 0; k--) { m.step(1 / 60, pilot, world); assert.ok(!m.crashed); } };
  run(1);
  for (const [axis, v, s] of keys) { pilot[axis] = v; run(s); pilot[axis] = 0; run(1); }
  run(20); const h = m.heading; run(10);
  return { rate: off(m.heading, h) / 10, roll: m.roll };
}
let n = 0;
for (const [name, make] of Object.entries(MODELS)) for (const speed of [42, 50, 60]) {
  for (const tap of [0.1, -0.1]) for (const pedal of [1, -1]) for (const s of [0.4, 0.8, 1.5]) {
    const r = flight(make, speed, [['roll', Math.sign(tap), Math.abs(tap)], ['yaw', pedal, s]]); n++;
    assert.ok(Math.abs(r.rate) < 0.2, `${name}, ${speed} m/s, a ${tap} s roll, then the pedal ${pedal} for ${s} s: still turning ${r.rate.toFixed(2)}°/s with ${r.roll.toFixed(1)}° of bank`);
  }
  // a bank the pilot sets is still kept
  const r = flight(make, speed, [['roll', 1, 0.8]]); n++;
  assert.ok(r.roll > 10 && r.rate > 1, `${name}, ${speed} m/s: the pilot's bank is kept (${r.roll.toFixed(1)}°, ${r.rate.toFixed(2)}°/s)`);
}
console.log(`PASS the helicopter keeps its heading once it is level, and the pilot's bank when there is one (${n} flights, ${Object.keys(MODELS).join(' and ')})`);
