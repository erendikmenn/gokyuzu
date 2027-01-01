// The first flight's cards (src/ui/tutorial.js, tutorial-steps.js) with the assist on, on a stand-in page: a hop during the take-off, a landing
// given up, the assist switched off, the lessons switched off.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
const { createOnboarding } = await import('../src/ui/tutorial.js');
const { shared } = await import('../src/ui/shared.js');
const { patchSettings } = await import('../src/core/settings.js');
const spec = (await import('../src/aircraft/a320neo/spec.js')).default;

function flight(spawn, over = {}, hud = null) {
  page.store.delete('gokyuzu.tutorial');
  const on = {}, input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, on() {}, touchMode: false };
  const f = { spec, onGround: true, agl: 0, altitude: 0, ias: 0, heading: 0, pitch: 0, roll: 0, groundSpeed: 0, verticalSpeed: 0, velocity: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 }, warnings: {}, engines: [{}], vSpeeds: {},
    fuel: 15000, gearHandleDown: true, flapsIndex: 1, assist: { on: true, app: null, cue: '', requestApproach() {} }, setAssist() {}, on(e, cb) { (on[e] ??= []).push(cb); }, ...over };
  const o = createOnboarding(page.document.body, { input, hud });
  o.begin({ flight: f, def: { id: 'a320neo', spec }, spawn });
  const seen = [];
  return { f, o, input, seen, emit: (e, i) => (on[e] || []).forEach((cb) => cb(i)), speed(v) { f.ias = f.groundSpeed = v; f.velocity.z = -v; },
    go(s) { for (let i = 0; i < s * 60; i++) { o.update(1 / 60, f, { view: 'exterior', paused: false }); const k = o.debug().tutorial?.step; if (k && k !== seen.at(-1)) seen.push(k); } },
    title: () => [...page.document.body.querySelectorAll('.gkt-title')].at(-1).textContent, meter: () => [...page.document.body.querySelectorAll('.gkt-meter')].at(-1).classList.contains('on') };
}

// A gate departure has route guidance even when the first-flight lesson is over.
{
  const route = { hasActive: true, approach: { name: 'LTFJ 06' }, activeWaypoint: { departure: 'TIRMAN' } };
  const g = flight({ id: 'LTFM' }, { nav: { route }, fuel: 15000, failures: { active: new Map() } });
  const { f, o } = g;
  const game = globalThis.__game = {};
  const read = () => { o.assist.update(.1, f); return o.assist.debug(); };
  f.assist.cue = 'thr';
  assert.equal(read().cue, 'thr');
  for (const state of [{ landing: { awaitingResult: true } }, { landing: { ending: true } },
    { groundOps: { active: { phase: 'taxi' } } }, { groundOps: { active: { phase: 'ready' } } }]) {
    Object.assign(game, state);
    assert.equal(read().cue, '');
    assert.equal(read().chip, null);
    delete game.landing; delete game.groundOps;
  }
  assert.equal(read().cue, 'thr', 'handover restores the throttle prompt');
  Object.assign(f, { onGround: false, agl: 16, verticalSpeed: 6 });
  Object.assign(f.assist, { cue: 'gearUp', climbout: true });
  assert.equal(read().cue, 'gearUp');
  assert.equal(read().button, false, 'no landing invitation at 50 ft');
  f.assist.cue = ''; f.agl = 60;
  assert.equal(read().cue, 'route');
  assert.equal(read().button, false);
  f.failures.active.set('engine', {});
  assert.equal(read().button, true, 'keep emergency landing available');
  f.failures.active.clear(); f.fuel = 1;
  assert.equal(read().button, true);
  f.fuel = 15000; f.agl = 600; f.assist.climbout = false;
  assert.equal(read().button, false, 'still climbing along the departure');
  route.activeWaypoint = {}; f.verticalSpeed = 0;
  assert.equal(read().button, true);
  f.assist.app = { stage: 'final', name: 'LTFJ 06', dist: 2000, vert: 0 };
  assert.equal(read().button, false);
  assert.match(page.document.body.querySelector('.gka-t1').textContent, /^DESTEKLİ İNİŞ · .*06$/);
  f.assist.app = null;
  // Manual flight has a separate idle timer. It must not recommend power
  // with the parking brake set during service, even after a long wait.
  [...page.document.body.querySelectorAll('.gkt-skip')].at(-1).click();
  Object.assign(f, { onGround: true, agl: 0, verticalSpeed: 0 });
  f.assist.on = false;
  game.groundOps = { active: { phase: 'connect' } };
  g.go(21);
  assert.equal(o.debug().hint, null);
  game.groundOps.active = null;
  game.groundOps.manualTaxi = true;
  g.go(21);
  assert.equal(o.debug().hint, null, 'waiting in manual taxi is not a takeoff clearance');
  game.groundOps.manualTaxi = false;
  g.go(21);
  assert.equal(o.debug().hint?.id, 'idle');
  game.landing = { awaitingResult: true };
  g.go(.1);
  assert.equal(o.debug().hint, null, 'remove even an already-visible throttle prompt');
  g.speed(90); g.input.state.throttle = .9; g.go(7);
  assert.equal(o.debug().hint, null, 'do not rotate on rollout');
  delete globalThis.__game;
}

// F8 can take over a first flight, including its takeoff lesson.
{
  const g = flight({ id: 'KSFO-28R' });
  g.go(.2);
  const root = [...page.document.body.querySelectorAll('.gkt')].at(-1);
  const keys = shared.tutorialChips;
  assert.ok(keys);
  globalThis.__game = { groundOps: { active: { phase: 'taxiOut' } } };
  g.input.state.throttle = .95;
  g.go(3);
  assert.equal(shared.tutorialChips, '', 'no pulsing throttle key during taxi');
  assert.ok(root.classList.contains('gkt-hide'));
  assert.equal(g.seen.at(-1), 'thr', 'automatic thrust does not advance the lesson');
  g.input.state.throttle = 0;
  globalThis.__game.groundOps.active = null;
  g.go(.2);
  assert.equal(shared.tutorialChips, keys);
  assert.ok(!root.classList.contains('gkt-hide'));
  Object.assign(g.f, { onGround: false, agl: 16, verticalSpeed: 6 });
  g.f.assist.climbout = true;
  g.go(.1);
  assert.equal(g.o.debug().assist.button, false, 'even the first lesson waits to offer landing');
  delete globalThis.__game;
}

// The first card promises the take-off power, which the assist gives on a runway only: it stays away on a taxiway and while still turning in.
{
  const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
  const runways = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/sf/runways.json', import.meta.url)));
  const r = runwayEnds(runways).find((e) => e.name === 'KSFO 28L');
  const g = flight({ id: 'KSFO-28L' }), card = [...page.document.body.querySelectorAll('.gkt-card')].at(-1);
  const place = (side, turn) => { Object.assign(g.f.position, { x: r.px + r.dx * 1000 - r.dz * side, z: r.pz + r.dz * 1000 + r.dx * side }); g.f.heading = r.course * 180 / Math.PI + turn; };
  const shown = () => { g.go(.1); assert.equal(card.classList.contains('on'), !!shared.tutorialChips); return card.classList.contains('on'); };
  globalThis.__game = { world: { runways } };
  place(-150, 0); assert.ok(!shown(), 'taxiway');
  g.input.touchMode = true; g.go(1);
  assert.ok(!shown() && !shared.tutorialChips, 'a card redrawn for touch lights no button while it is away');
  g.input.touchMode = false; g.go(15);
  place(0, 90); assert.ok(!shown(), 'across the runway');
  place(0, 5); assert.ok(shown(), 'lined up');
  assert.ok(!card.classList.contains('nudge'), 'the wait did not count');
  assert.equal(g.seen.join(' '), 'thr');
  place(-150, 0); assert.ok(!shown(), 'off again');
  g.input.state.throttle = .9; g.speed(40); g.go(2);
  assert.equal(g.seen.at(-1), 'rotate'); assert.ok(shown(), 'the later cards are for everywhere');
  // given up while the card is away: it does not come back, off the runway or on it
  const h = flight({ id: 'KSFO-28L' }), last = [...page.document.body.querySelectorAll('.gkt-card')].at(-1);
  const on = () => { h.go(.2); return last.classList.contains('on') || !!shared.tutorialChips; };
  Object.assign(h.f, { position: { x: r.px + r.dx * 1000 + r.dz * 150, y: 0, z: r.pz + r.dz * 1000 - r.dx * 150 }, heading: r.course * 180 / Math.PI });
  assert.ok(!on());
  [...page.document.body.querySelectorAll('.gkt-skip')].at(-1).click();
  assert.ok(!on(), 'the lesson is over');
  Object.assign(h.f.position, { x: r.px + r.dx * 1000, z: r.pz + r.dz * 1000 });
  assert.ok(!on(), 'over on the runway too');
  delete globalThis.__game;
}

// A saved runway-side view may include altitude and gear-down without
// being an airborne approach. No services have been called yet.
{
  const messages = [], hud = { groundGuidance: true, showMessage: text => messages.push(text) };
  const spawn = { id: 'LTFJ', altitude: 95, final: true };
  const g = flight(spawn, { parkingBrake: true }, hud);
  g.f.assist.cue = 'thr';
  g.go(1);
  assert.equal(g.o.debug().assist.cue, '');
  assert.equal(shared.tutorialChips, '');
  hud.groundGuidance = false;
  g.go(.2);
  assert.equal(g.seen.at(-1), 'thr', 'the runway lesson resumes instead of a landing lesson');
  patchSettings({ tutorial: false });
  flight(spawn, { parkingBrake: true }, hud);
  assert.doesNotMatch(messages.join(' '), /ILS|otomatik iniş/i);
  flight(spawn, { onGround: false, agl: 900 }, hud);
  assert.match(messages.join(' '), /otomatik ILS inişi/);
  patchSettings({ tutorial: true });
}

// take-off, with and without a wheel that touches once more: the same steps
for (const hop of [false, true]) {
  const g = flight({ id: 'KSFO-28R' });
  g.go(1); g.input.state.throttle = 0.9; g.speed(40); g.go(3); g.speed(75); g.go(1);
  g.f.onGround = false; g.f.agl = 6; g.emit('takeoff', {}); g.go(1.6);
  if (hop) { g.f.onGround = true; g.f.agl = 0; g.emit('touchdown', { verticalSpeed: -1, onRunway: true }); g.f.onGround = false; g.go(0.5); }
  for (let i = 0; i < 12; i++) { g.f.agl = 10 + i * 30; g.speed(85); if (i === 3) g.f.gearHandleDown = false; g.go(1); }
  assert.equal(g.seen.at(-1), 'app', `hop ${hop}: ${g.seen}`); assert.ok(g.seen.includes('gear'));
  g.f.assist.climbout = true; g.go(.1);
  assert.equal(g.o.debug().assist.button, true, 'the landing lesson can still ask for an approach');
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
