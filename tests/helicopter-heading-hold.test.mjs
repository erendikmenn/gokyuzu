// UH-60 by hand in forward flight: with the wings level and no key pressed it keeps its heading (src/flight/helicopter-afcs.js). The heading
// hold corrects with up to 6° of bank; over 5° that bank was taken for one the pilot had set and kept: the helicopter went on turning, about
// 1° a second, until the next key. The pedals set the heading: at speed it stays where they left it (it swung back), and after a turn in the
// hover the helicopter flies off that way (it turned back to the heading of the take-off by itself, all of it), without swinging past it.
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
/** The pedal held for s seconds: the heading as it is let go, and 40 s later. */
function pedal(make, speed, v, s, keys = []) {
  const m = make(), pilot = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  m.reset({ x: 0, z: 0, heading: 0, altitude: speed ? 500 : 60, speed }, world); pilot.throttle = m.throttle;
  const run = (t) => { for (let k = Math.round(t * 60); k > 0; k--) { m.step(1 / 60, pilot, world); assert.ok(!m.crashed); } };
  run(3);
  for (const [axis, x, t] of keys) { pilot[axis] = x; run(t); pilot[axis] = 0; run(1); }
  pilot.yaw = v; run(s); pilot.yaw = 0; if (!speed) run(3);
  const left = m.heading;
  if (!speed) { pilot.pitch = -0.6; run(6); pilot.pitch = 0; }
  run(40); return { off: off(m.heading, left), kt: m.ias / 0.514444 };
}
for (const [name, make] of Object.entries(MODELS)) {
  for (const speed of [25, 30, 50, 70]) for (const v of [1, -1]) for (const s of [0.5, 1, 2, 4]) for (const keys of [[], [['roll', 1, 0.6], ['roll', -1, 0.55]]]) {
    const r = pedal(make, speed, v, s, keys); n++;
    assert.ok(Math.abs(r.off) < 5, `${name}, ${speed} m/s, the pedal ${v} for ${s} s${keys.length ? ' after a turn' : ''}: ${r.off.toFixed(0)}° from where it was left`);
  }
  for (const v of [1, -1]) for (const s of [1, 3]) {
    const r = pedal(make, 0, v, s); n++;
    assert.ok(r.kt > 60 && Math.abs(r.off) < 5, `${name}, a pedal turn in the hover (${v}, ${s} s), then ahead: ${r.off.toFixed(0)}° from that heading at ${r.kt.toFixed(0)} kt`);
  }
}
// the nose stops where the pedal leaves it: the bank gathered while it came back to that heading carried it 10-18° past, and then slowly back
for (const [name, make] of Object.entries(MODELS)) for (const speed of [24, 30, 50, 70]) for (const v of [1, -1]) for (const s of [1, 3, 6]) for (const hold of [false, true]) {
  const m = make(), pilot = { pitch: 0, roll: 0, yaw: 0, throttle: 0 }; m.reset({ x: 0, z: 0, heading: 0, altitude: 500, speed }, world); pilot.throttle = m.throttle;
  const run = (t, seen) => { for (let k = Math.round(t * 60); k > 0; k--) { m.step(1 / 60, pilot, world); seen?.(); } };
  run(3); if (hold) m.command('autopilot'); run(3); pilot.yaw = v; run(s); pilot.yaw = 0;
  const left = m.heading; let far = 0; run(40, () => { far = Math.max(far, v * off(m.heading, left)); }); const past = far - Math.max(0, v * off(m.heading, left)); n++;
  assert.ok(!m.crashed && past < 4, `${name}, ${speed} m/s, the pedal ${v} for ${s} s${hold ? ', the hold on' : ''}: ${past.toFixed(0)}° past the heading it comes back to`);
}
// with the flight assist, in any wind, a flight nobody touches goes straight, and so it does after a bank or a pedal turn: levelled towards 0° and not
// towards the bank that flies straight (about -3°), the helicopter could go on turning by 0.7° a second (src/flight/assist.js)
for (const [name, make] of Object.entries(MODELS)) for (const kt of [95, 105, 115, 125, 130, 135, 145]) for (const wind of [null, 0, 90, 180, 270]) for (const [axis, v, s] of [['yaw', 0, 0], ['roll', 1, 1], ['roll', -1, 1], ['roll', 1, 3], ['yaw', 1, 2], ['yaw', -1, 2]]) {
  const m = make(), pilot = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }; if (wind !== null) m.setWeather({ windFromDeg: wind, windKt: 20, gustKt: 0, turbulence: 0, seed: 3, oatDevC: 0 });
  m.reset({ x: 0, z: 0, heading: 1, altitude: 1000, speed: kt * 0.514444 }, world); m.setAssist(true); pilot.throttle = m.pendingThrottle ?? m.throttle;
  const run = (t) => { for (let k = Math.round(t * 60); k > 0; k--) m.step(1 / 60, pilot, world); };
  run(5); pilot[axis] = v; run(s); pilot[axis] = 0; run(40); const h = m.heading; run(10); n++;
  const rate = off(m.heading, h) / 10;
  assert.ok(!m.crashed && Math.abs(rate) < 0.3, `${name} with the assist, ${kt} kt, ${wind === null ? 'no wind' : `20 kt from ${wind}°`}, ${s ? `${axis} ${v} for ${s} s` : 'untouched'}: still turning ${rate.toFixed(2)}°/s with ${m.roll.toFixed(1)}° of bank`);
}
// … and in the hover level is the hover's own bank, whatever was learned at speed: with 6° of a cross wind left in it the helicopter slid off at 12 kt
for (const learned of [-6, -4, 4, 6]) {
  const m = createHelicopterModel(spec, {}), pilot = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }; m.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 0 }, world); m.setAssist(true); pilot.throttle = m.pendingThrottle ?? m.throttle;
  m.step(1 / 60, pilot, world); m.afcs.phTrimF = m.afcs.hoverTrim.phi + learned * Math.PI / 180; let fast = 0; n++;
  for (let k = 0; k < 60 * 60; k++) { m.step(1 / 60, pilot, world); fast = Math.max(fast, Math.hypot(m.velocity.x, m.velocity.z)); }
  assert.ok(!m.crashed && fast < 1, `in the hover, ${learned}° learned at speed: slides off at ${(fast / 0.514444).toFixed(1)} kt`);
}
console.log(`PASS the helicopter keeps its heading once it is level, and the pilot's bank when there is one (${n} flights, ${Object.keys(MODELS).join(' and ')})`);
