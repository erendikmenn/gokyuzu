// A flight begun again starts with nothing of the last one's failure. An engine that had been lit again ended its failure by itself, and what had been done
// meanwhile stayed: in the next flight the gear let down by hand was down and G did not bring it up, the APU ran, the A320's RAT hung out, the F-16's EPU fuel was used.
//   node tests/failure-restart.test.mjs      (JS, and the WASM core when it is built)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
const core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
const MODELS = [['js', (spec) => createFixedWingModel(spec)], ...(core ? [['wasm', (spec) => createWasmFixedWing(core, spec)]] : [])];
const WORLD = { runways: null, getGroundHeight: () => 4, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), KT = 0.514444;

for (const [id, kind, kt] of [['a320neo', 'engineAll', 275], ['b737', 'engineAll', 275], ['f16', 'engine', 280]]) for (const [name, make] of MODELS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = make(spec), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
  const fly = (s, held) => { for (let k = 0; k < s * 60 && !f.crashed; k++) {
    if (held) { const e = f.ias / KT - kt, q = (f.pitch - (fly.p ?? f.pitch)) * 60; fly.p = f.pitch; inp.pitch = clamp(0.12 * (clamp(e * 0.3, -12, 8) - f.pitch) - 0.12 * q, -1, 1); inp.roll = clamp(-0.05 * f.roll, -1, 1); }
    f.step(1 / 60, inp, WORLD); } };
  f.reset({ x: 0, z: 0, heading: 0, altitude: 5500 }, WORLD); fly.p = undefined; fly(3, true);
  f.failures.inject(kind, { restartable: true }); fly(8, true);
  f.command('gear'); fly(1, true); assert.ok(f.command('gearAlternate'), `${id} (${name}): the gear let down by hand`);
  f.command('apuStart'); fly(70, true); f.command('engineRestart'); fly(48, true);
  assert.equal(f.failures.active.size, 0, `${id} (${name}): not lit again`); assert.ok(!f.crashed && f.failInfo.gearAlt && f.gear > 0.98, `${id} (${name}): the gear is down by hand`);
  f.reset({ x: 0, z: 0, heading: 0, altitude: 3000 }, WORLD); inp.throttle = 0.6; inp.pitch = inp.roll = 0; fly(3);
  const say = `apu ${f.apu}, rat ${f.rat}, gear ${f.gear.toFixed(2)} by hand ${f.failInfo.gearAlt}`;
  assert.ok(!f.failInfo.gearAlt && f.gear < 0.02 && (f.apu || 'off') === 'off' && !f.rat, `${id} (${name}), the next flight: ${say}`);
}
console.log(`PASS nothing of a failure that ended by itself is left in the next flight${core ? ', JS and WASM' : ' (no WASM build here)'}`);
