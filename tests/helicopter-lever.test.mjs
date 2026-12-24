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

// The collective at its limits (torque and rotor speed above, the bottom below) and the lever at its own ends: the key held there for half a
// second to five, then left alone. It is alive afterwards, the held height went where it sent it, and the helicopter comes to that height.
const at = (ground) => ({ ...world, getGroundHeight: () => ground });
function limits(make, hz, { ground = 0, height, speed = 0, mass, oat, fill = 0, stick = 0 }, secs) {
  const on = {}, input = createInput({ addEventListener: (n, f) => { on[n] = f; } }), m = make(), w = at(ground), code = secs > 0 ? 'KeyX' : 'KeyZ';
  const key = (type, c) => on[type]({ code: c, key: '', repeat: false, metaKey: false, altKey: false, ctrlKey: false, target: null, isTrusted: true, preventDefault() {} });
  globalThis.__game = { flight: m }; input.setAircraft(spec); if (oat) m.setWeather({ oatDevC: oat });
  m.reset({ x: 0, z: 0, heading: 0, altitude: ground + height, speed }, w); if (mass) m.setMass(mass);
  let low = 1, high = 0, still = 0, last = -1;
  const run = (s, { pull = 0, water = 0 } = {}) => { for (let k = 0, n = Math.round(s * hz); k < n; k++) {
    if (water && k % hz === 0) m.setMass(Math.min(9900, m.mass + water));
    input.update(1 / hz); if (pull) input.state.pitch = pull; m.step(1 / hz, input.state, w); assert.ok(!m.crashed, m.crashReason);
    const c = m.collective; low = Math.min(low, c); high = Math.max(high, c); if (c === last) still++; last = c;
  } };
  run(0.5); m.command('autopilot'); run(stick ? 1 : 4); assert.ok(m.autopilot.on); if (stick) run(1.5, { pull: stick });
  low = 1; high = 0; still = 0; last = -1; const from = m.autopilot.altitude;
  key('keydown', code); run(Math.abs(secs), { pull: stick, water: fill }); key('keyup', code); const moved = m.autopilot.altitude - from, seen = { low, high, still };
  run(60); const off = (m.autopilot.radar ? m.agl : m.position.y) - m.autopilot.altitude, writable = m._leverWritable, a = m.autopilot.altitude;
  key('keydown', 'KeyX'); run(1); key('keyup', 'KeyX');
  return { ...seen, moved, off, writable, on: m.autopilot.on, alive: m.autopilot.altitude - a };
}
const LIMITS = [   // what the collective does while the key is held: `top` = the lever runs into 1, `stays` = the collective stands still at its limit, `bottom` = at 0
  ['9 t at 3,000 m', { ground: 3000, height: 60, mass: 9000 }, 'top', [0.5, 1, 2, 5]], ['3,400 m, a mountain top', { ground: 3400, height: 60 }, 'top', [0.5, 1, 2, 5]],
  ['a hot day at 3,400 m, cruise', { ground: 3400, height: 300, speed: 41, oat: 25 }, 'stays', [0.5, 1, 2, 5]], ['fast at sea level', { height: 400, speed: 75 }, 'stays', [1, 2, 5]],
  ['taking on water, 500 kg a second', { ground: 1500, height: 30, mass: 6500, oat: 10, fill: 500 }, null, [0.5, 1, 2, 5]], ['taking on water at 3,000 m', { ground: 3000, height: 30, mass: 7500, fill: 300 }, 'top', [2, 5]],
  ['the nose pulled up at 75 m/s', { height: 900, speed: 75, stick: 0.6 }, 'bottom', [-0.5, -1, -2, -5, 0.5, 1, 2, 5]],
];
let held = 0; const reached = {};
for (const [name, make] of Object.entries(MODELS)) for (const [where, from, kind, times] of LIMITS) for (const secs of times) for (const hz of [60, 144]) {
  const r = limits(make, hz, from, secs), what = `${name}, ${where}, ${hz} Hz, ${secs > 0 ? 'up' : 'down'} for ${Math.abs(secs)} s`; held++;
  if (kind) reached[kind] = (reached[kind] || 0) + (kind === 'top' ? r.high > 0.99 : kind === 'bottom' ? r.low === 0 : r.still > 2);
  assert.ok(r.on && r.writable !== false && r.alive > 5 && r.alive < 11.4, `${what}: the key is dead afterwards, a second of it moves the held height by ${r.alive.toFixed(1)} m`);
  if (kind !== 'bottom') assert.ok(Math.abs(r.moved / secs - 10.6) < 1.4 || r.high > 0.99, `${what}: it moved the held height by ${r.moved.toFixed(1)} m`);
  assert.ok(Math.abs(r.off) < 1.5, `${what}: a minute later ${r.off.toFixed(1)} m from the held height`);
}
for (const k of ['top', 'stays', 'bottom']) assert.ok(reached[k] > 8, `the collective hardly comes to its limit: ${JSON.stringify(reached)}`);

// An input that keeps nothing written puts its own lever back every frame. That is told in three frames, and the held height stays from then on.
// With the collective standing at its limit it looks like a held key: a lever further off than a key moves it in a frame is told in half a
// second, a nearer one is not and does what a held key does (the height it asks for runs away, the collective is at its limit anyway).
function stubborn(make, own, { ground = 0, oat }) {
  const m = make(), w = at(ground), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, step = () => m.step(1 / 60, inp, w); if (oat) m.setWeather({ oatDevC: oat });
  m.reset({ x: 0, z: 0, heading: 0, altitude: ground + 80, speed: 0 }, w); for (let i = 0; i < 30; i++) step(); m.command('autopilot'); for (let i = 0; i < 240; i++) step();
  const lever = own(m.collective), from = m.autopilot.altitude; let frames = 0, last = from, lo = Infinity, hi = -Infinity;
  for (let i = 1; i <= 3600; i++) { inp.throttle = lever; step(); if (m.autopilot.altitude !== last) { frames = i; last = m.autopilot.altitude; } if (i > 2400) { lo = Math.min(lo, m.agl); hi = Math.max(hi, m.agl); } }
  assert.ok(!m.crashed && m.autopilot.on); return { frames, moved: last - from, off: m.agl - last, swing: hi - lo };
}
for (const [name, make] of Object.entries(MODELS)) {
  for (const d of [0.08, 0.02, -0.02, -0.08]) { const r = stubborn(make, (c) => c + d, {}); assert.ok(r.frames <= 4 && Math.abs(r.moved) < 7 && Math.abs(r.off) < 0.5 && r.swing < 0.1, `${name}, its own lever ${d} off: ${JSON.stringify(r)}`); }
  const limit = { ground: 3400, oat: 15 };
  for (const d of [-0.03, 0.068, 0.108]) { const r = stubborn(make, (c) => Math.min(1, c + d), limit); assert.ok(r.frames <= 32, `${name}, at the limit, its own lever ${d} off: ${JSON.stringify(r)}`); }
  assert.equal(stubborn(make, (c) => c + 0.03, limit).frames, 3600, `${name}: at the limit a lever as near as a key's is taken for one`);
}
// The lever of the frame before now and then, with the hand on it in between (a key let go while the collective runs as fast as the key moves it):
// that is no input that keeps nothing written, however often it comes. The key still moves the held height afterwards.
for (const [name, make] of Object.entries(MODELS)) {
  const m = make(), w = at(0), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, step = () => m.step(1 / 60, inp, w); let own = 0, same = 0;
  m.reset({ x: 0, z: 0, heading: 0, altitude: 80, speed: 0 }, w); for (let i = 0; i < 30; i++) step(); m.command('autopilot'); for (let i = 0; i < 240; i++) step();
  for (let i = 0; i < 600; i++) { const wrote = inp.throttle; if (i % 20 === 19) { inp.throttle = own; same++; } else inp.throttle = wrote + (i % 40 < 20 ? 0.004 : -0.004); own = inp.throttle; step(); }
  const from = m.autopilot.altitude; for (let i = 0; i < 60; i++) { inp.throttle += 0.35 / 60; step(); }
  assert.ok(m.autopilot.on && m._leverWritable !== false && Math.abs(m.autopilot.altitude - from - 10.6) < 1, `${name}: after ${same} such frames a second of the key moves the held height by ${(m.autopilot.altitude - from).toFixed(1)} m`);
}
console.log(`PASS the key is alive after the collective's limits and the lever's ends (${held} presses; ${JSON.stringify(reached)}), an input that keeps nothing written is told in three frames, at a limit in half a second`);
