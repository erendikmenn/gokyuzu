// "Yanıp sönme efektlerini azalt" (settings: reduced flashing): with it on, no cockpit display of any aircraft blinks, whatever it warns of.
// Every display is drawn ten times a second for ten seconds over a flight that stands still, with every warning on at once and one by one; a
// picture that comes back after another one was shown is a blink. (Without the setting some do: else this would look at nothing.)
//   node tests/steady-displays.test.mjs
import assert from 'node:assert/strict';
import { Canvas, Ctx } from './strict-canvas.mjs';

globalThis.OffscreenCanvas = Canvas;
let clock = 1e6, calm = false; performance.now = () => clock; Date.now = () => 1.8e12;   // (the clocks on the displays stand)
globalThis.document = { createElement: () => new Canvas(), documentElement: { classList: { contains: (c) => c === 'gk-calm' && calm } } };
let strokes = [];
for (const k of ['fillRect', 'strokeRect', 'fillText', 'strokeText', 'fill', 'stroke', 'moveTo', 'lineTo', 'arc', 'rect']) {
  const was = Ctx.prototype[k];
  Ctx.prototype[k] = function (...a) { strokes.push(k, ...a.map((x) => (typeof x === 'number' ? Math.round(x) : String(x))), k === 'stroke' ? this.strokeStyle : k.startsWith('fill') ? this.fillStyle : ''); return was.apply(this, a); };
}
const { DISPLAY_TYPES, createDisplay } = await import('../src/avionics/index.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const OWNER = { a320: 'a320neo', b737: 'b737', f16: 'f16', f22: 'f22', f35: 'f35', uh60: 'uh60', nf5: 'nf5', f4: 'f4' };
const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const flights = {};
async function flight(id) {
  if (flights[id]) return flights[id];
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = (spec.category === 'helicopter' ? createHelicopterModel : createFixedWingModel)(spec, {});
  m.reset({ x: 0, z: 0, heading: 0.3, altitude: 300, speed: spec.spawnSpeed || 60 }, world);
  for (let k = 0; k < 120; k++) m.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, world);
  return (flights[id] = m);
}
/** How often a picture came back in ten seconds. */
function blinks(type, m) {
  const d = createDisplay(type, { shared: false }), shown = new Set(); let last = null, n = 0;
  for (let k = 0; k < 300; k++) {
    clock += 100; strokes = []; const before = d.draws; d.update(0.1, m, world, true);
    if (k < 200 || d.draws === before) continue;   // (needles and pages come to rest first)
    const now = strokes.join(); if (last !== null && now !== last && shown.has(now)) n++;
    shown.add(now); last = now;
  }
  return n;
}
const steady = [], lively = [], sweeps = [];
for (const type of DISPLAY_TYPES) {
  const m = await flight(OWNER[type.split('.')[0]] ?? 'kaan'), was = { ...m.warnings }, kinds = Object.keys(was);
  for (const k of kinds) m.warnings[k] = false;
  calm = true; if (blinks(type, m) > 1) { sweeps.push(type); continue; }   // (a radar's sweep goes on without any warning)
  for (const on of [kinds, ...kinds.map((k) => [k])]) {
    for (const k of kinds) m.warnings[k] = on.includes(k);
    calm = true; const n = blinks(type, m); if (n > 1) steady.push(`${type} with ${on.length > 1 ? 'all of them' : on[0]}: ${n} times`);
    calm = false; if (on === kinds && blinks(type, m) > 1) lively.push(type);
  }
  Object.assign(m.warnings, was);
}
assert.deepEqual(steady, [], 'these blink with the setting on');
assert.deepEqual(sweeps, ['f16.mfd.left'], 'the only one that moves by itself is the radar');
assert.ok(lively.length > 5, `only ${lively.length} displays blink without it`);
console.log(`PASS ${DISPLAY_TYPES.length} displays stand still with reduced flashing on (${lively.length} of them blink without)`);
