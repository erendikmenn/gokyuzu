// A lake is water at whatever height it lies: the UH-60 let down on it falls into it as into the sea, and its rotor throws up spray, not dust. (Water used to
// count only up to half a metre above the sea: Crystal Springs, Büyükçekmece, Terkos and every lake of Türkiye were firm ground to it, not to the aeroplanes.)
// The shore beside it is ground, a deck over it carries. The mask of a lake is coarse (up to 64 m between two values): the dry bank it calls wet is ground too.
//   node tests/lake-landing.test.mjs            (also the WASM model when it is built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmHelicopter } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { groundKind } from '../src/aircraft/uh60/wash.js';
import spec from '../src/aircraft/uh60/spec.js';

const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const MODELS = { JS: () => createHelicopterModel(spec, {}), ...(fdm && { WASM: () => createWasmHelicopter(fdm, spec, {}) }) };
/** The lake lies east of x = 0 (its mask says so from -25 on), a deck 5 m over it from x = 400 on. */
const place = (h) => ({ runways: { airports: [] }, getGroundHeight: () => h, isWater: (x) => x > -25, isOnRunway: () => false, getObstacleHeight: (x) => (x > 400 ? h + 5 : -Infinity), hitTest: () => null });

for (const [name, make] of Object.entries(MODELS)) for (const h of [0, 1.5, 169.7, 1649]) {
  const w = place(h), down = (x) => {
    const f = make(), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }; f.reset({ x, z: 0, heading: 0, altitude: h + 14, speed: 0 }, w); f.command('autopilot');
    for (let i = 0; i < 120; i++) f.step(1 / 60, inp, w); assert.ok(!f.crashed && !f.onGround, `${name}, ${h} m: hovers over ${x}`);
    f.command('autopilot'); let hold = f.collective; for (let i = 0; i < 60 * 60 && !f.crashed && !f.onGround; i++) { hold += (-0.7 - f.verticalSpeed) * 0.0006; inp.throttle = hold; f.step(1 / 60, inp, w); }
    for (let i = 0; i < 60 && !f.crashed; i++) f.step(1 / 60, inp, w); return f;
  };
  const lake = down(200), shore = down(-200), bank = down(-10), deck = down(600);
  assert.ok(lake.crashed && /suya/.test(lake.crashReason), `${name}, a lake at ${h} m: ${lake.crashed ? lake.crashReason : lake.onGround ? 'stands on it' : `still at ${lake.agl.toFixed(1)} m`}`);
  assert.ok(!shore.crashed && shore.onGround, `${name}, its shore at ${h} m: ${shore.crashReason}`);
  if (h > 0.5) assert.ok(!bank.crashed && bank.onGround, `${name}, its bank at ${h} m, wet only in the coarse mask: ${bank.crashReason}`);
  assert.ok(!deck.crashed && deck.onGround, `${name}, a deck over it at ${h} m: ${deck.crashReason}`);
  assert.equal(groundKind(w, 200, 0, h), 'water'); assert.equal(groundKind(w, -200, 0, h), 'soil'); if (h > 0.5) assert.equal(groundKind(w, -10, 0, h), 'soil');
}
console.log(`PASS a lake at 0, 1.5, 170 and 1649 m is water to the UH-60, its shore and the bank its coarse mask calls wet are ground, a deck over it carries (${Object.keys(MODELS).join(' and ')})`);
process.exit(0);
