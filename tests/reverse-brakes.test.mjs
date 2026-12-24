// Reverse thrust helps the automatic brakes, it does not switch them off: after a landing and after a rejected take-off the airliners stop with the
// levers in full reverse at least as short as with the brakes alone. (The brakes took the levers for a take-off: a rejected one at 117 kt needed 1.3 km
// instead of 0.5, a landing let the brakes go at 58 kt.) The take-off itself arms them as before. JS, and WASM when it is built.
//   node tests/reverse-brakes.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url)), core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
const RUNWAYS = { airports: [{ icao: 'TEST', elevation: 0, runways: [{ id: '18/36', width: 60, elevation: 0, ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };
const WORLD = { runways: RUNWAYS, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null }, KT = 0.514444;
/** Metres to a stop. `reverse`: null, or the speed (kt) at which the levers come back to idle. */
function stop(make, spec, how, reverse) {
  const f = make(spec), i = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, run = (s, till = () => false) => { for (let k = 0; k < s * 60 && !till(); k++) f.step(1 / 60, i, WORLD); };
  if (how === 'landing') { f.reset({ x: 0, z: 2700, heading: 0, altitude: 157 }, WORLD, {}); i.throttle = f.throttle; f.step(0, i, WORLD); f.command('autopilot'); run(120, () => f.onGround); assert.ok(f.onGround && !f.crashed); if (f.autopilot.on) f.command('autopilot'); i.throttle = 0; run(1); }
  else { f.reset({ x: 0, z: 0, heading: 0 }, WORLD); i.throttle = 1; run(100, () => f.groundSpeed > 60); i.throttle = 0; }
  f.setAssist(false); f.pendingThrottle = null; const z = f.position.z; run(1); if (reverse != null) f.command('reverser'); let t = 0;
  for (; t < 90 && f.groundSpeed > 1; t += 1 / 60) { i.throttle = reverse != null && f.groundSpeed > reverse * KT ? Math.min(1, t) : 0; f.step(1 / 60, i, WORLD); }
  assert.ok(!f.crashed && f.groundSpeed <= 1, `${spec.id ?? spec.name}, ${how}, reverse to ${reverse} kt: after 90 s it still rolls at ${(f.groundSpeed / KT).toFixed(0)} kt`);
  return z - f.position.z;
}
const told = [], js = {};
for (const [kind, make] of [['js', (s) => createFixedWingModel(s, {})], ...(core ? [['wasm', (s) => createWasmFixedWing(core, s, {})]] : [])]) for (const id of ['a320neo', 'b737']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default;
  for (const how of ['landing', 'rejected take-off']) {
    const brakes = stop(make, spec, how, null), ways = [60, 30, 2].map((kt) => stop(make, spec, how, kt)), key = `${id} ${how}`;
    for (const [k, m] of ways.entries()) assert.ok(m < brakes + 5, `${key} (${kind}): ${m.toFixed(0)} m with full reverse down to ${[60, 30, 2][k]} kt, ${brakes.toFixed(0)} m with the brakes alone`);
    if (kind === 'js') { js[key] = [brakes, ...ways]; told.push(`${key} ${brakes.toFixed(0)} / ${ways[2].toFixed(0)} m`); } else assert.deepEqual([brakes, ...ways], js[key], `${key}: the WASM core stops somewhere else`);
  }
}
console.log(`PASS brakes alone / with full reverse: ${told.join(', ')}${core ? '; the WASM core the same' : ''}`);
