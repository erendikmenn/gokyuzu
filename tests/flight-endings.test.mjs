// The real airliner and landing HUD, including the two events of a single ditching.
import assert from 'node:assert/strict';
import { setupPage, Ev } from './small-dom.mjs';
import { createFixedWingModel } from './fdm.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import spec from '../src/aircraft/a320neo/spec.js';
import { clamp, KT, FT, DEG } from '../src/missions/util.js';

setupPage({ search: '?telemetry=0' });
const { createLandingCard } = await import('../src/ui/landing.js');
const { createInput } = await import('../src/flight/input.js');
const world = { getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const host = createInThreadHost({ world });
const f = host.attach(createFixedWingModel(spec));
const landing = createLandingCard({ getWorld: () => world });
landing.attach(f, { id: 'a320neo', spec });
const input = createInput();
let resets = 0, scores = 0, menus = 0;
function reset() {
  f.reset({ x: 3000, z: -4000, heading: 100 * DEG, altitude: 2500 * FT, speed: 210 * KT }, world, { gearDown: false, flapIndex: 0 });
  landing.reset();
}
input.on('reset', () => { reset(); resets++; });
landing.onResult(() => scores++);
location.replace = (url) => { assert.equal(url, location.pathname); menus++; };
const button = (label) => document.querySelectorAll('button').find((b) => b.textContent === label);

// The glide and flare from tests/missions.test.mjs, flown here without a mission to own the outcome.
function ditch() {
  const dt = 1 / 60, stick = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 };
  for (let i = 0; i < 18000 && !f.ditched && !f.crashed; i++) {
    host.step(dt, stick); host.frame();
    if (i === 180) assert.ok(f.failures.inject('engineAll', { restartable: false }));
    const vs = -Math.max(1, f.agl * 0.05);
    const pitch = f.agl > 60 ? clamp(f.pitch + (f.ias / KT - 150) * 0.12, -6, 8) : clamp(f.pitch + (vs - f.verticalSpeed) * 0.6, 2, 11.5);
    stick.pitch = clamp((pitch - f.pitch) * 0.12 - f.angularVelocity.x * 0.8, -1, 1);
    stick.roll = clamp(-f.roll * 0.05, -1, 1);
    stick.throttle = 0;
    landing.update(dt, f);
  }
  assert.ok(f.ditched && !f.crashed && f.failures.active.has('engineAll'), f.crashReason);
  for (let i = 0; i < 900; i++) { host.step(dt, stick); host.frame(); landing.update(dt, f); }
  assert.ok(landing.debug().visible, 'still floating after 15 seconds: the result disappeared');
  assert.equal(document.querySelectorAll('.gkls-card.on').length, 1);
  assert.match(document.body.textContent, /Kontrollü suya iniş/);
  assert.equal(scores, 0, 'no runway award for water');
  assert.equal(document.activeElement, button('Yeniden başla'));
}

reset();
ditch();
document.activeElement.dispatchEvent(new Ev('keydown', { code: 'Tab' }));
assert.equal(document.activeElement, button('Ana menü'));
document.activeElement.dispatchEvent(new Ev('keydown', { code: 'Tab', shiftKey: true }));
assert.equal(document.activeElement, button('Yeniden başla'));
document.activeElement.click();
assert.equal(resets, 1);
assert.ok(!f.ditched && !f.crashed && !f.failures.active.size && !landing.debug().visible);
ditch();
button('Ana menü').click();
assert.equal(menus, 1);
reset();
landing.setMissionMode(true);
{
  // The mission owns its result, including when the model reports both events.
  f._dispatch('ditch', { verticalSpeed: -1, pitch: 9, roll: 0, ias: 65 });
  f._dispatch('touchdown', { water: true, ditched: true, verticalSpeed: -1, pitch: 9, roll: 0 });
  assert.ok(!landing.debug().visible);
}
landing.setMissionMode(false);
f._dispatch('crash', {});
assert.ok(!landing.debug().visible);
console.log('PASS  A320 engineAll → one lasting water result, reset, repeat, menu, mission and crash isolation');
