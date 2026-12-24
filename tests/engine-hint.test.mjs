// One engine out in an airliner: the hint (src/ui/hints.js) names a pedal only to who flies by hand, and the right one. With the autopilot or the
// assisted flight on, which hold the rudder themselves, it says to leave the pedals alone: held down they spoiled the landing. And a player who
// does what it says stays in the air, near the heading.   node tests/engine-hint.test.mjs
import assert from 'node:assert/strict';
import { RULES } from '../src/ui/hints.js';
import { keySet } from '../src/ui/tutorial-keys.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createInput } from '../src/flight/input.js';

const rule = RULES.find((r) => r.id === 'failEngine'), world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const wrap = (a) => ((a % 360) + 540) % 360 - 180; let count = 0;
for (const id of ['a320neo', 'b737']) for (const index of [0, 1]) for (const how of ['by hand', 'assisted', 'autopilot']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = createFixedWingModel(spec, {}), on = {}, input = createInput({ addEventListener: (n, h) => { on[n] = h; } });
  f.reset({ x: 0, z: 0, heading: 1, altitude: 600, speed: 90 }, world); f.setAssist(how === 'assisted'); input.setAircraft(spec); input.setThrottle(how === 'autopilot' ? f.pendingThrottle ?? 0.6 : 0.95); f.pendingThrottle = null;
  const key = (type, code) => on[type]({ code, key: '', repeat: false, target: null, preventDefault() {} });
  const step = () => { input.update(1 / 60); if (how !== 'autopilot') input.state.pitch = Math.max(-1, Math.min(1, (6 - f.pitch) * 0.05)); f.step(1 / 60, input.state, world); };
  for (let i = 0; i < 120; i++) step(); if (how === 'autopilot') f.command('autopilot'); for (let i = 0; i < 60; i++) step();
  assert.equal(f.autopilot.on, how === 'autopilot'); f.failures.inject('engine', { index }); for (let i = 0; i < 30; i++) step();
  const c = { cat: 'airliner', f, ap: f.autopilot.on, assistOn: how === 'assisted', spec }; assert.ok(rule.cond(c), `${id}: no hint`);
  const says = Object.fromEntries(['kb', 'pad', 'touch'].map((d) => [d, rule.text(keySet(d, 'airliner'), c)])), chip = (side) => keySet('kb', 'airliner').chip(side);
  const live = index === 0 ? 'yawRight' : 'yawLeft', dead = index === 0 ? 'yawLeft' : 'yawRight', what = `${id}, engine ${index + 1}, ${how}: "${says.kb}"`;
  assert.equal(says.kb.includes(chip(live)), how === 'by hand', what); assert.ok(!says.kb.includes(chip(dead)) && !/undefined|NaN/.test(Object.values(says).join()), what);
  assert.equal(/basma/.test(says.kb), how !== 'by hand', what); assert.ok(!/dümen/.test(says.touch), `touch: ${says.touch}`);
  const from = f.heading, code = live === 'yawRight' ? 'KeyE' : 'KeyQ', side = live === 'yawRight' ? -1 : 1; let down = false, off = 0;
  for (let i = 0; i < 60 * 60; i++) { if (says.kb.includes(chip(live)) && i % 12 === 0) { const want = side * wrap(f.heading - from) > 1; if (want !== down) { key(want ? 'keydown' : 'keyup', code); down = want; } } step(); off = Math.max(off, Math.abs(wrap(f.heading - from))); assert.ok(!f.crashed, `${what}: ${f.crashReason}`); }
  assert.ok(off < 15 && Math.abs(f.roll) < 15, `${what}: up to ${off.toFixed(0)}° off the heading, bank ${f.roll.toFixed(0)}°`); count++;
}
console.log(`PASS one engine out: the hint names the pedal of the live engine by hand, none with help; who does as it says stays within 15° (${count} flights)`);
