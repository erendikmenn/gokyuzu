// The real airliner and landing HUD, including the two events of a single ditching.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { setupPage, Ev } from './small-dom.mjs';
import { createFixedWingModel } from './fdm.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import { createLegMetrics } from '../src/core/leg-metrics.js';
import spec from '../src/aircraft/a320neo/spec.js';
import { clamp, KT, FT, DEG } from '../src/missions/util.js';

setupPage({ search: '?telemetry=0' });
const { createLandingCard } = await import('../src/ui/landing.js');
const { createInput } = await import('../src/flight/input.js');
const runways = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url)));
const world = { runways, getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const host = createInThreadHost({ world });
const f = host.attach(createFixedWingModel(spec));
const messages = [];
let routes = 0, covered = false;
const landing = createLandingCard({ getWorld: () => world, hud: { showMessage: (t) => messages.push(t) }, openRoute: () => routes++, canAct: () => !covered,
  onArrival: choice => metrics.arrival(choice) });
landing.attach(f, { id: 'a320neo', spec });
const legs = [];
const metrics = createLegMetrics({ state: { view: f, world, landing, simHost: host, navRoute: {}, def: { id: spec.id } },
  map: { id: 'sf' }, send: (_, data) => legs.push(data) });
landing.onResult(metrics.landing);
const input = createInput();
let resets = 0, scores = 0, menus = 0;
function reset() {
  metrics.restart();
  f.reset({ x: 3000, z: -4000, heading: 100 * DEG, altitude: 2500 * FT, speed: 210 * KT }, world, { gearDown: false, flapIndex: 0 });
  landing.reset();
  metrics.start();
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
    metrics.frame(dt, dt, false);
  }
  assert.ok(f.ditched && !f.crashed && f.failures.active.has('engineAll'), f.crashReason);
  for (let i = 0; i < 900; i++) { host.step(dt, stick); host.frame(); landing.update(dt, f); metrics.frame(dt, dt, false); }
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
assert.deepEqual(legs.filter(e => e.st === 'end').map(e => [e.leg, e.outcome]), [[1, 'ditched'], [2, 'ditched']]);
assert.ok(!legs.some(e => e.st === 'arrival'));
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

// A real autoland: the first touchdown scores once. Even after that card fades, wait for taxi speed.
const end = runwayEnds(world.runways).find((r) => r.name === 'KSFO 28R');
world.getGroundHeight = () => end.elevation;
world.isWater = () => false;
world.isOnRunway = () => true;
const dist = 6000;
f.reset({ x: end.x - end.dx * dist, z: end.z - end.dz * dist, heading: end.course, altitude: end.elevation + (dist + 300) * Math.tan(3 * DEG) }, world);
landing.reset();
metrics.restart();
metrics.start();
const stick = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 };
let fastRoll = 0;
for (let i = 0; i < 240 * 60 && !f.crashed && !landing.ending; i++) {
  if (i === 60) f.command('autopilot');
  if (f.onGround) { stick.throttle = 0; stick.brake = 0.65; }
  host.step(1 / 60, stick); host.frame();
  landing.update(1 / 60, f);
  metrics.frame(1 / 60, 1 / 60, false);
  if (landing.rolling) assert.notEqual(legs.at(-1).st, 'end');
  if (f.onGround && f.groundSpeed > 10 * KT && scores) { fastRoll++; assert.ok(!landing.ending); }
}
assert.ok(!f.crashed && fastRoll > 60 && landing.ending, JSON.stringify([f.crashReason, fastRoll, f.groundSpeed, landing.debug()]));
assert.equal(scores, 1);
assert.equal(landing.last.runway, end.name);
const result = document.querySelector('.gkls-card.end');
assert.match(result.textContent, /İniş tamamlandı/);
assert.doesNotMatch(result.textContent, /Uçuş tamamlandı/);
assert.match(result.textContent, /Merkez çizgisi/);
assert.match(result.textContent, /SFO 28R/);
assert.ok(result.textContent.includes(`${landing.last.points}/100`));
button('Devam et').click();
assert.deepEqual(legs.filter(e => e.leg === 4 && ['arrival', 'end'].includes(e.st)).map(e => [e.st, e.outcome, e.dst]),
  [['arrival', undefined, 'KSFO'], ['end', 'landed', 'KSFO'], ['arrival', 'continue', 'KSFO']]);
landing.update(40, f);
assert.ok(!landing.ending && !landing.debug().visible && scores === 1);
console.log('PASS  A320 autoland → uninterrupted rollout, final stats once, free continuation');

// Script the edges of the bounce window and the player actions on the published view.
function contact(vs = -1) {
  f.onGround = true; f.groundSpeed = 62;
  f._dispatch('touchdown', { verticalSpeed: vs, onRunway: true, pitch: 3, roll: 0 });
}
function stop() {
  f.groundSpeed = 1;
  landing.update(1.1, f);
}
function finish() {
  contact();
  landing.update(3, f);
  assert.ok(landing.rolling && !landing.ending);
  stop();
  assert.ok(landing.ending && !landing.rolling);
}
contact();
landing.update(1, f);
assert.ok(landing.awaitingResult && !landing.rolling);
f.onGround = false;
landing.update(0.5, f);
contact(-2);
landing.update(2.4, f);
assert.equal(scores, 1);
landing.update(0.2, f);
assert.equal(scores, 2);
assert.equal(landing.last.bounces, 1);
assert.equal(landing.last.fpm, 394);
landing.update(20, f);
assert.ok(!landing.debug().visible && landing.rolling && landing.awaitingResult);
f.onGround = false; landing.update(0.1, f); f.onGround = true;
assert.ok(landing.rolling && scores === 2, 'brief wheel unload during braking preserves the rated rollout');
f.groundSpeed = 2; landing.update(0.8, f);
f.groundSpeed = 20; landing.update(1, f);
f.groundSpeed = 2; landing.update(0.8, f);
assert.ok(!landing.ending);
stop();
assert.ok(landing.ending && !landing.awaitingResult);
covered = true;
document.activeElement.dispatchEvent(new Ev('keydown', { code: 'Tab' }));
assert.equal(document.activeElement, button('Devam et'));
button('Kapıya ilerle').click();
assert.ok(landing.ending && !messages.length, 'pause controls cover the result');
covered = false;
button('Kapıya ilerle').click();
assert.ok(!landing.ending && messages.length === 1 && /Taksi/.test(messages[0]));
assert.equal(landing.last.runway, end.name, 'manual taxi keeps the usual landing history');
finish();
let request;
window.addEventListener('irtifa:gate-request', (e) => { request = e; e.preventDefault(); }, { once: true });
button('Kapıya ilerle').click();
assert.deepEqual(request.detail, { icao: 'KSFO', aircraft: 'a320neo' });
assert.ok(request.defaultPrevented && !landing.ending && messages.length === 1);
assert.equal(landing.last, null, 'an accepted transfer consumes the landing result');
finish();
button('Yeni rota').click();
assert.ok(!landing.ending && routes === 1);
assert.equal(scores, 4);
console.log('PASS  Bounces, late slowdown, manual taxi, claimed gate handoff and route picker');

contact();
landing.update(0.6, f);
f.onGround = false; landing.update(4.1, f); f.onGround = true; stop();
assert.equal(scores, 5);
assert.ok(!landing.ending && !landing.rolling);
for (const event of ['takeoff', 'crash', 'reset']) {
  contact(); landing.update(3, f);
  if (event === 'reset') landing.reset(); else f._dispatch(event, {});
  stop();
  assert.ok(!landing.ending && !landing.rolling);
}
assert.equal(scores, 8);
landing.reset();
f.position.set(0, 0, 0);
f._dispatch('touchdown', { verticalSpeed: -1, onRunway: false });
landing.update(3, f); stop();
assert.ok(!landing.ending && !landing.rolling && !landing.last.onRunway);
console.log('PASS  No completion after touch-and-go, takeoff, crash, reset or off-runway landing');

// A real stand is the first choice, not an obligation. Ending here must
// follow the normal menu exit without reserving it or restarting the jet.
{
  const plane = { ...f, position: { x: end.x, y: end.elevation, z: end.z },
    onGround: true, groundSpeed: 0, heading: end.course / DEG, on(type, cb) { this[type] = cb; } };
  const card = createLandingCard({ getWorld: () => world, gateLabel: () => 'Kapı B7 · 1400 m' });
  card.attach(plane, { id: spec.id, spec });
  plane.touchdown({ onRunway: true, verticalSpeed: -1, pitch: 2, roll: 0 });
  card.update(3, plane);
  card.update(1.1, plane);
  assert.equal(document.activeElement, button('Kapıya ilerle · Kapı B7 · 1400 m'));
  document.activeElement.dispatchEvent(new Ev('keydown', { code: 'Tab', shiftKey: true }));
  assert.equal(document.activeElement, button('Uçuşu bitir'));
  let gates = 0;
  window.addEventListener('irtifa:gate-request', () => gates++);
  document.activeElement.click();
  assert.equal(menus, 2);
  assert.equal(gates, 0);
  assert.equal(resets, 1);
  card.reset();
  console.log('PASS  End at the runway or continue to the focused stand');
}

// A live result used to freeze 635 m at low speed and show 636 m in
// the taxi panel one second later. Keep one allocation and keyboard focus.
{
  const plane = { ...f, position: { x: end.x, y: end.elevation, z: end.z },
    onGround: true, groundSpeed: 1, heading: end.course / DEG, on(type, cb) { this[type] = cb; } };
  let find = 0, reads = 0;
  const card = createLandingCard({ getWorld: () => world, gateLabel: () => {
    find++;
    return () => {
      reads++;
      return 'Kapı 156 · '+Math.round(635.49 + plane.position.x - end.x)+' m';
    };
  } });
  card.attach(plane, { id: spec.id, spec });
  plane.touchdown({ onRunway: true, verticalSpeed: -1, pitch: 2, roll: 0 });
  card.update(3, plane); card.update(1.1, plane);
  const action = button('Kapıya ilerle · Kapı 156 · 635 m');
  assert.ok(action && document.activeElement === action);
  plane.position.x += .168; plane.groundSpeed = 0;
  card.update(1/60, plane);
  assert.equal(action.textContent,'Kapıya ilerle · Kapı 156 · 636 m');
  assert.equal(document.activeElement,action);
  for(let i=0;i<180;i++)card.update(1/60,plane);
  assert.equal(find,1); assert.equal(reads,2);
  card.reset();
  plane.position.x++; card.update(1/60,plane);
  assert.equal(reads,2);
  console.log('PASS rolling stand distance keeps focus without allocating on each frame');
}

// The other twin, gliding with assistance far from land, then a gear-down water impact on the next attempt.
{
  const { default: boeing } = await import('../src/aircraft/b737/spec.js');
  const sea = { ...world, getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false };
  const sim = createInThreadHost({ world: sea }), view = sim.attach(createFixedWingModel(boeing));
  const outcomes = [];
  const flight = createLegMetrics({ state: { view, world: sea, simHost: sim, navRoute: {}, def: { id: boeing.id } },
    map: { id: 'sf' }, send: (_, data) => { if (data.st === 'end') outcomes.push(data.outcome); } });
  const start = (gearDown) => {
    flight.restart();
    view.reset({ x: 60000, z: 3000, heading: 0.4, altitude: gearDown ? 30 : 1500, speed: 250 * KT }, sea, { approach: false, gearDown, flapIndex: 0 });
    view.setAssist(!gearDown);
    card.reset();
    flight.start();
  };
  const card = createLandingCard({ getWorld: () => sea, resetFlight: () => start(true) });
  card.attach(view, { id: 'b737', spec: boeing });
  const fly = () => {
    const stick = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: view.throttle };
    for (let i = 0; i < 24000 && !view.crashed && !view.ditched; i++) {
      if (i === 240) assert.ok(view.failures.inject('engineAll', { restartable: false }));
      if (view.gearHandleDown) stick.pitch = -1;
      sim.step(1 / 60, stick);
      sim.frame(); card.update(1 / 60, view);
      flight.frame(1 / 60, 1 / 60, false);
    }
  };
  start(false); fly();
  assert.ok(view.ditched && !view.crashed && view.failures.active.has('engineAll') && card.ending, view.crashReason);
  button('Yeniden başla').click();
  assert.ok(!view.ditched && !view.crashed && !view.failures.active.size && !card.ending);
  fly();
  assert.ok(view.crashed && !view.ditched && !card.ending && !card.debug().visible);
  flight.pagehide(false);
  assert.deepEqual(outcomes, ['ditched', 'crash']);
  console.log('PASS  B737 assisted engineAll ditch, restart, water crash without a landing award');
}
