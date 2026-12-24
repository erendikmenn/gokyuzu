// The first flight's cards (src/ui/tutorial.js, tutorial-steps.js) with the assist on, on a stand-in page: a hop during the take-off, a landing
// given up, the assist switched off, the lessons switched off.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
const { createOnboarding } = await import('../src/ui/tutorial.js');
const { shared } = await import('../src/ui/shared.js');
const { patchSettings } = await import('../src/core/settings.js');
const spec = (await import('../src/aircraft/a320neo/spec.js')).default;

function flight(spawn, over = {}) {
  page.store.delete('gokyuzu.tutorial');
  const on = {}, input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, on() {}, touchMode: false };
  const f = { spec, onGround: true, agl: 0, altitude: 0, ias: 0, heading: 0, pitch: 0, roll: 0, groundSpeed: 0, verticalSpeed: 0, velocity: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 }, warnings: {}, engines: [{}], vSpeeds: {},
    gearHandleDown: true, flapsIndex: 1, assist: { on: true, app: null, cue: '', requestApproach() {} }, setAssist() {}, on(e, cb) { (on[e] ??= []).push(cb); }, ...over };
  const o = createOnboarding(page.document.body, { input });
  o.begin({ flight: f, def: { id: 'a320neo', spec }, spawn });
  const seen = [];
  return { f, o, input, seen, emit: (e, i) => (on[e] || []).forEach((cb) => cb(i)), speed(v) { f.ias = f.groundSpeed = v; f.velocity.z = -v; },
    go(s) { for (let i = 0; i < s * 60; i++) { o.update(1 / 60, f, { view: 'exterior', paused: false }); const k = o.debug().tutorial?.step; if (k && k !== seen.at(-1)) seen.push(k); } },
    title: () => [...page.document.body.querySelectorAll('.gkt-title')].at(-1).textContent, meter: () => [...page.document.body.querySelectorAll('.gkt-meter')].at(-1).classList.contains('on') };
}

// take-off, with and without a wheel that touches once more: the same steps
for (const hop of [false, true]) {
  const g = flight({ id: 'KSFO-28R' });
  g.go(1); g.input.state.throttle = 0.9; g.speed(40); g.go(3); g.speed(75); g.go(1);
  g.f.onGround = false; g.f.agl = 6; g.emit('takeoff', {}); g.go(1.6);
  if (hop) { g.f.onGround = true; g.f.agl = 0; g.emit('touchdown', { verticalSpeed: -1, onRunway: true }); g.f.onGround = false; g.go(0.5); }
  for (let i = 0; i < 12; i++) { g.f.agl = 10 + i * 30; g.speed(85); if (i === 3) g.f.gearHandleDown = false; g.go(1); }
  assert.equal(g.seen.at(-1), 'app', `hop ${hop}: ${g.seen}`); assert.ok(g.seen.includes('gear'));
  // the real landing: the assist's approach, the touchdown, the stop
  g.f.assist.app = { stage: 'in', dist: 9000, along: 8000, lateral: 0 }; g.go(3); assert.equal(g.seen.at(-1), 'land');
  g.f.agl = 0; g.f.onGround = true; g.emit('touchdown', { verticalSpeed: -1, onRunway: true }); g.go(3); assert.equal(g.seen.at(-1), 'stop', `hop ${hop}: ${g.seen}`);
}

// landed without ever asking for the landing: the app step ends, the land step after it as well
{ const g = flight({ id: 'AIR-SFO-FINAL', altitude: 900, final: true }, { onGround: false, agl: 900, altitude: 900 });
  g.speed(75); g.go(2); assert.equal(g.seen.at(-1), 'app');
  g.f.agl = 0; g.f.onGround = true; g.emit('touchdown', { verticalSpeed: -1, onRunway: true }); g.go(8); assert.ok(g.seen.includes('stop'), String(g.seen)); }

// on the way to the runway the player gives it up (✕), asks again, then switches the assist off
{ const g = flight({ id: 'AIR-SFO-FINAL', altitude: 900, final: true }, { onGround: false, agl: 900, altitude: 900 }), app = { stage: 'in', dist: 9000, along: 8000, lateral: 0 };
  g.speed(75); g.f.assist.app = app; g.go(4); assert.equal(g.title(), 'Destek seni piste götürüyor'); assert.ok(g.meter());
  g.f.assist.app = null; g.go(1); assert.equal(g.title(), 'İnişi bıraktın'); assert.ok(!g.meter());
  g.f.assist.app = app; g.go(1); assert.equal(g.title(), 'Destek seni piste götürüyor'); assert.ok(g.meter());
  app.stage = 'final'; g.go(1); assert.equal(g.title(), 'Piste yaklaşıyorsun');
  g.f.assist.on = false; g.f.assist.app = null; g.go(1); assert.equal(g.title(), 'Destekli uçuş kapalı'); assert.ok(!g.meter()); assert.equal(g.seen.at(-1), 'land'); }

// lessons switched off in the settings: the control they pointed at stops pulsing
{ const g = flight({ id: 'KSFO-28R' }); g.go(1); assert.ok(shared.tutorialChips);
  patchSettings({ tutorial: false }); g.go(1); assert.equal(shared.tutorialChips, ''); patchSettings({ tutorial: true }); }
console.log('PASS first flight: no step skipped by a hop, the landing card says who flies, nothing left pulsing');
process.exit(0);
