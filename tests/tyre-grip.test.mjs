// A tyre holds 0.7 g sideways, and holds it from the first touch: the A320 and the 737 went onto an engine and the F-16, the F-22 and the KAAN onto a wing tip in a side wind, whatever the
// pedal did. Theirs let go earlier (gear.sideGripMax, src/flight/fixedwing.js _ground): the aircraft slides a little instead. Under about 0.4 g the flight assist loses the runway in the
// strongest gusts, so the limit stands after the rain's: a wet runway holds as it always did until that is less. The F-35, the F-4 and the NF-5 never went over and roll as before.
// JS and, when it is built, the WASM core.   node tests/tyre-grip.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const KT = 0.514444, DT = 1 / 60, DEG = Math.PI / 180, G0 = 9.80665;
const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
const core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
const MODELS = [['js', (spec) => createFixedWingModel(spec)], ...(core ? [['wasm', (spec) => createWasmFixedWing(core, spec)]] : [])];
// one runway straight north, 3 km, 60 m wide, as the assist knows it
const RW = { airports: [{ icao: 'TEST', name: 'Test', x: 0, z: -1500, elevation: 0, runways: [{ name: '36/18', width: 60, length: 3000, elevation: 0, ends: [
  { ident: '36', x: 0, z: 0, elevation: 0, headingTrue: 0, displaced: 0 }, { ident: '18', x: 0, z: -3000, elevation: 0, headingTrue: 180, displaced: 0 }] }] }] };
const world = (paved = true, runways = { airports: [] }) => ({ runways, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => paved, getObstacleHeight: () => -Infinity, hitTest: () => null });
const SPEC = {}; for (const id of ['a320neo', 'b737', 'f16', 'f22', 'kaan', 'f35', 'f4', 'nf5']) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const LIMIT = { a320neo: 0.55, b737: 0.55, f16: 0.42, f22: 0.45, kaan: 0.42 }, nose = (f) => ((f.heading + 540) % 360) - 180, hands = () => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 });
const key = (v, to) => { const d = (to ? 3 : 7) * DT, e = to - v; return Math.abs(e) <= d ? to : v + Math.sign(e) * d; };
const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
for (const [id, spec] of Object.entries(SPEC)) assert.equal(spec.gear.sideGripMax, LIMIT[id], id);

// ---- the grip itself: rolling at 100 kt with the nose 6° across its way, on the runway, on the grass beside it, in standing water (the model's own numbers, so JS alone; tests/sim-parity holds the core to them)
const soak = (f, wet) => { const F = f._wx.air.field, at = F.airAt.bind(F); F.wetAt = () => wet; F.airAt = (...a) => { const q = at(...a); for (const k of Object.keys(q)) if (typeof q[k] === 'number' && !/wet/.test(k)) q[k] = 0; return q; }; };   // (the ground that wet, the air of the clouds calm)
const RAIN = { clouds: { kind: 'yagmur', seed: 1 } };
const across = (id, { paved = true, wet = 0 } = {}) => {
  const w = world(paved), f = createFixedWingModel(SPEC[id]), inp = hands(), h = 6 * DEG, V = 100 * KT;
  if (wet) { f.setWeather({ windFromDeg: 0, windKt: 0, gustKt: 0, turbulence: 'none', seed: 1, ...RAIN }); soak(f, wet); }
  f.reset({ x: 0, z: 0, heading: 0 }, w); f.setAssist(false); for (let i = 0; i < 40; i++) f.step(DT, { ...inp, brake: 1 }, w);
  f.sys.parkingBrake = false; f._quat.set(0, -Math.sin(h / 2), 0, Math.cos(h / 2)); f.velocity.set(0, 0, -V); f._omega.set(0, 0, 0);
  const load = f._wheels.reduce((a, q) => a + q.load, 0) / (f.mass * G0), v0 = f.velocity.x; f.step(1 / 240, inp, w); return Math.abs(f.velocity.x - v0) * 240 / G0 / load;
};
const near = (a, b) => Math.abs(a - b) < 0.06, grip = [];
for (const id of Object.keys(SPEC)) { const max = LIMIT[id] ?? Infinity, dry = across(id), grass = across(id, { paved: false }), rain = across(id, { wet: 1 }), flood = across(id, { wet: 2 }), say = `${id}: dry ${dry.toFixed(2)}, grass ${grass.toFixed(2)}, wet ${rain.toFixed(2)}, standing water ${flood.toFixed(2)} g`; grip.push(say);
  assert.ok(near(dry, Math.min(0.7, max)) && near(grass, Math.min(0.5, max)) && near(rain, Math.min(0.7 / 1.32, max)) && near(flood, Math.min(0.7 / 1.74, max)), say); }

const land = (make, id, s, [a, b], { assist = false, wet = 0, keys = !assist } = {}) => {
  const r = rng(s * 71 + 5), f = make(SPEC[id]), inp = hands(), side = r() < 0.5 ? 1 : -1, wind = a + r() * (b - a), V = (135 + r() * 15) * KT, crab = side * Math.asin(wind * KT / V) * (0.5 + 0.5 * r()), w = world(true, assist ? RW : undefined);
  f.setWeather({ windFromDeg: side > 0 ? 90 : 270, windKt: wind, gustKt: wind, turbulence: 'none', seed: 1, ...(wet ? RAIN : {}) }); if (wet) soak(f, wet);
  f.reset({ x: (r() - 0.5) * 10, z: -500, heading: crab, altitude: f.gearHeight + 1 + r() * 2, speed: V }, w, { approach: true, gearDown: true, verticalSpeed: -0.8 - r() * 1.5 }); f.setAssist(assist);
  let td = -1, was = nose(f), off = 0;
  for (let n = 0; n < 2400 && !f.crashed; n++) {
    if (td < 0 && f.onGround) td = n; const now = nose(f), e = -(0.15 * f.position.x + now + 0.4 * (now - was) * 60), roll = f.roll; was = now; if (td >= 0) off = Math.max(off, Math.abs(f.position.x));
    if (keys && td >= 0) inp.yaw = key(inp.yaw, Math.abs(e) < 1 ? 0 : Math.sign(e));   // (the nose with Q and E, the wing held down with A and D)
    if (!assist && td >= 0) inp.roll = key(inp.roll, Math.abs(roll) < 1 ? 0 : -Math.sign(roll));
    inp.brake = td >= 0 && n - td > 60 ? 0.6 : 0; f.step(DT, inp, w); if (td >= 0 && f.groundSpeed < 5) break;
  }
  return { over: f.crashed, off };
};
const show = [];
for (const [kind, make] of MODELS) for (const id of Object.keys(LIMIT)) {   // (an airliner's assisted roll-out swings wider, up to 130 m before and now: the assist's own)
  const by = Array.from({ length: 12 }, (_, k) => land(make, id, k + 1, id === 'f16' ? [8, 14] : [15, 25])), auto = Array.from({ length: 12 }, (_, k) => land(make, id, k + 1, [15, 25], { assist: true }));
  const over = by.filter((l) => l.over).length, lost = auto.filter((l) => l.over || (!id.match(/^[ab]/) && l.off > 45)).length, say = `${id} (${kind}): by hand ${over}/12 over, ${Math.max(...by.map((l) => l.off)).toFixed(0)} m; assist ${lost}/12, ${Math.max(...auto.map((l) => l.off)).toFixed(0)} m`; show.push(say);
  if (process.env.SAY) console.log(say); else assert.ok(over <= (id === 'f16' ? 1 : 0) && !lost, say);
}
if (process.env.SAY) console.log(grip.join('\n'));
// ---- a take-off begun 25° across the runway in a side wind, the assist on and no key: the slide comes at once, and at 0.45 g it still put the F-16 on a wing tip, 12 times of 12
for (const [kind, make] of MODELS) for (const id of ['f16', 'kaan']) {
  let over = 0; for (let s = 1; s <= 12; s++) {
    const r = rng(s * 97 + 3), f = make(SPEC[id]), inp = hands(), side = r() < 0.5 ? 1 : -1, wind = 10 + 5 * (s % 4), w = { ...world(true, RW), isOnRunway: (x) => Math.abs(x) < 22.5 };
    f.setWeather({ windFromDeg: side > 0 ? 90 : 270, windKt: wind * 0.95, gustKt: wind, turbulence: 'none', seed: s }); f.reset({ x: (r() - 0.5) * 4, z: -60, heading: -25 * side * DEG }, w); f.setAssist(true);
    for (let n = 0; n < 60 * 60 && !f.crashed && f.agl < 40; n++) { inp.throttle = n < 30 ? 0 : 1; if (n === 30) f.sys.parkingBrake = false; f.pendingThrottle = null; const kt = f.ias / KT; inp.pitch = kt > f.vSpeeds.vr / KT && f.pitch < 12 ? 0.5 : 0; f.step(DT, inp, w); }
    if (f.crashed) over++;
  }
  if (process.env.SAY) console.log(`${id} (${kind}), assisted take-off 25° across: ${over}/12 over`); else assert.ok(!over, `${id} (${kind}): ${over} of 12 assisted take-offs begun 25° across went over`);
}
// ---- standing water and 21 to 25 kt across, the assist on: with 0.12 of the pedal, and less of it once the player pressed the right key too, it lost the F-16, the F-22, the F-35 and the NF-5
// for good, up to 1.3 km from the runway. The more the nose stands off the runway the more pedal it gives (src/flight/assist.js _groundFrame; the core: assist-wet-side of the recordings)
for (const id of ['f16', 'f22', 'kaan', 'f35', 'nf5']) for (const keys of [false, true]) {
  const l = Array.from({ length: 20 }, (_, k) => land(MODELS[0][1], id, k + 1, [21, 25], { assist: true, wet: 2, keys })), far = Math.max(...l.map((q) => q.off)), say = `${id}, standing water, assist${keys ? ' and keys' : ''}: ${l.filter((q) => q.over).length} over, at most ${far.toFixed(0)} m`;
  if (process.env.SAY) console.log(say); else assert.ok(!l.some((q) => q.over) && far < (id === 'nf5' ? 260 : 45), say);
}
console.log(`PASS side grip that lets go before the aircraft goes over: ${show.slice(0, 5).join('; ')}${core ? '; the WASM core too' : ' (no WASM build here)'}`);
