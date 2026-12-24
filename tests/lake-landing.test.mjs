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
// ---- the flight assist asks the same, and 16 m early: on the dry strip "İnişe geç" lands (it hung there, "water" in 15 of 60), over the open lake it does not go down, and on the first metres
// of the drawn water nobody falls in: it drifts a little on the way down, and what was ground when it began would be water when it touches. A shore that wanders, a mask of 64 m
const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const by = (make, from, to, s, lever) => {
  const r = rng(s * 9176), u = (a, b) => a + (b - a) * r(), A = u(0, 25), l = u(300, 900), p = u(0, 6), ox = u(0, 64), oz = u(0, 64), shore = (z) => A * Math.sin(2 * Math.PI * z / l + p), cell = (v, o) => Math.round((v - o) / 64) * 64 + o;
  const w = { runways: null, getGroundHeight: () => 170, isWater: (x, z) => cell(x, ox) > shore(cell(z, oz)), isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null }, z = u(-2000, 2000);
  const f = make(), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 }, step = (n) => { for (let k = 0; k < n && !f.crashed && !f.onGround; k++) { if (f.pendingThrottle != null) { inp.throttle = f.pendingThrottle; f.pendingThrottle = null; } f.step(1 / 60, inp, w); } };
  f.reset({ x: shore(z) + u(from, to), z, heading: u(-3, 3), altitude: 170 + u(12, 30), speed: 0 }, w, {}); f.setAssist(true); if (!f.autopilot.on) f.command('autopilot'); step(120);
  if (lever) { f.command('autopilot'); for (let k = 0; k < 1500 && !f.crashed && !f.onGround; k++) { inp.throttle = Math.max(0.25, inp.throttle - 0.35 / 60); step(1); } } else { f.assist.requestApproach(w); step(45 * 60); }
  return f.crashed ? 'crashed' : f.onGround ? 'down' : 'up';
};
const count = (what, make, from, to, lever, n) => { const o = Array.from({ length: n }, (_, s) => by(make, from, to, s + 1, lever)); return { crashed: o.filter((x) => x === 'crashed').length, down: o.filter((x) => x === 'down').length }; };
for (const [name, make] of Object.entries(MODELS)) {
  const strip = count('strip', make, -30, -8, false, 30), open = count('open', make, 80, 300, false, 10), edge = count('edge', make, 5, 30, false, 40), lever = count('edge, lever', make, 5, 30, true, 40), say = JSON.stringify({ strip, open, edge, lever });
  if (process.env.SAY) { console.log(name, say); continue; }
  assert.ok(strip.down >= 27 && !strip.crashed, `${name}: "İnişe geç" on the dry strip: ${say}`); assert.ok(!open.down && !open.crashed, `${name}: over the open lake: ${say}`); assert.ok(!edge.crashed && !lever.crashed, `${name}: the first metres of the drawn water: ${say}`);
}
console.log(`PASS a lake at 0, 1.5, 170 and 1649 m is water to the UH-60, its shore and the bank its coarse mask calls wet are ground, a deck over it carries (${Object.keys(MODELS).join(' and ')})`);
process.exit(0);
