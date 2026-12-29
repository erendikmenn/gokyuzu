// node tests/long-haul-nav.test.mjs (also GK_FDM=wasm)
// Fly the dispatched A350 through a real leg change on both sides of an overnight NAV save.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupPage } from './small-dom.mjs';
import { gameDirectory } from './world-game-directory.mjs';

const { store } = setupPage({ search: '?map=world&from=LTFM&to=KSFO&telemetry=0' });
document.baseURI = location.href;
globalThis.irtifaStageGame = true;
const directory = gameDirectory();
globalThis.fetch = (url, options) => directory.respond(new URL(url).pathname, options?.headers?.Range);
const { loadMap, useMap } = await import('../src/maps/index.js');
const { map } = await loadMap('world', { loadJSON: async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url))) });
useMap('world');
const { createFixedWingModel, FDM } = await import('./fdm.mjs');
const { default: spec } = await import('../src/aircraft/a350/spec.js');
const { createRoute } = await import('../src/nav/route.js');
const { createInThreadHost } = await import('../src/sim/host.js');
const { createCruise } = await import('../src/flight/long-haul.js');
const { checkpoint, restoreCruise, validCheckpoint } = await import('../src/flight/long-haul-save.js');
const { openCruiseStore, SAVE_KEY } = await import('../src/flight/long-haul-store.js');
const { clearPlaces } = await import('../src/world-sf/cloud-field.js');

const { runways } = map, spawn = map.spawns.find(s => s.id === map.defaultSpawns.a350);
const world = { region: map.region, runways, playable: true, terrain: { levelAt: () => 2 }, getGroundHeight: () => 0,
  getObstacleHeight: () => -Infinity, isWater: () => false, hitTest: () => null };
function flight() {
  const simHost = createInThreadHost({ world }), navRoute = createRoute();
  const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  view.setRoute(navRoute);
  const input = { state: { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 0 }, setThrottle(t) { this.state.throttle = t; } };
  const state = { world, simHost, view, navRoute, input, readyAt: 1, def: { id: spec.id, spec },
    choice: { map: 'world', aircraftId: spec.id, spawnId: spawn.id } };
  const cruise = createCruise(state, () => {});
  function fly(ticks, pitch = 0) {
    input.state.pitch = pitch;
    for (let i = 0; i < ticks; i++) simHost.step(1 / 60, input.state);
    input.state.pitch = 0;
    simHost.frame();
  }
  return { state, view, route: navRoute, input, cruise, fly };
}

async function resume(note = 'saved') {
  const next = flight(), slots = openCruiseStore();
  next.state.paused = true;
  next.view.reset(spawn, world);
  assert.equal(await restoreCruise(next.state, slots, slots.latest, () => next.view.reset(spawn, world)), note);
  assert.ok(next.state.paused && !next.state.cruise);
  assert.equal(next.state.simHost.tick, 0);
  assert.equal(next.cruise.clock.rate, 1);
  next.state.paused = false;
  return next;
}

function flyFast(f, frames) {
  assert.ok(f.cruise.select(16), f.cruise.limit());
  assert.equal(f.cruise.clock.rate, 16);
  f.cruise.elapsed = 1 / 30;
  for (let i = 0; i < frames && f.state.cruise; i++) {
    f.cruise.advance(f.cruise.elapsed, f.input.state);
    f.state.simHost.frame();
  }
}

const first = flight(), { route, view, input, cruise } = first;
world.departureRunway = map.module.plannedDeparture(runways.airports[0], spec.id);
map.module.startRoute(route, runways, spawn, map.arrival.id, spec.category, world, spec.id);
const { fuel, mass } = map.module.routeLoad(spec, runways, spawn);
const legs = route.waypoints, length = i => Math.hypot(legs[i].x - legs[i - 1].x, legs[i].z - legs[i - 1].z);
const leg = legs.findIndex((w, i) => i && length(i) > 1e7);
assert.ok(leg > 0 && leg + 1 < route.user.length);
const a = legs[leg - 1], b = legs[leg], dx = b.x - a.x, dz = b.z - a.z, back = 110000 / length(leg);
view.reset({ x: b.x - dx * back, z: b.z - dz * back, altitude: b.alt, heading: Math.atan2(dx, -dz), speed: 245 },
  world, { fuel: fuel - 32000, mass: mass - 32000 });
input.setThrottle(view.throttle);
// Place the aircraft on the long leg. sequence() alone is not a chart edit to the WASM route mirror.
while (route.active < leg) route.sequence();
view.setRoute(route);
view.setWeather({ windFromDeg: 280, windKt: 40, clouds: { kind: 'parcali', seed: 5, keepClear: clearPlaces(runways.airports.slice(0, 1)) } });
assert.ok(view.engageNav());
first.fly(20 * 60);
first.fly(60, -1);   // 10 m below the plan, inside the existing cruise guard
input.setThrottle(input.state.throttle - .15);
first.fly(300 * 60);
const tick = first.state.simHost.tick;
flyFast(first, 90);
assert.equal(cruise.clock.rate, 16);
assert.equal(first.state.simHost.tick - tick, 48 * 60);
const saved = checkpoint(first.state);
assert.deepEqual(saved.worldFields, ['LTFM', 'KSFO']);
assert.ok(saved.weather.windKt === 40 && saved.weather.clouds.kind === 'parcali');
assert.equal(saved.v, 1);
assert.ok(saved.ap.lnav && saved.ap.altitude < b.alt - 9 && saved.ap.speed < view.nav.speed - 8);
assert.equal(saved.route.active, leg);
saved.t -= 86400000;
assert.ok(openCruiseStore().write(saved, true));
cruise.stop();
const next = await resume();
assert.deepEqual(next.state.simHost.model.weatherConfig, saved.weather);
assert.notEqual(next.route.activeWaypoint.id, route.activeWaypoint.id);
const targets = f => [f.view.autopilot.altitude, f.view.autopilot.speed];
assert.deepEqual(targets(next), targets(first));
for (const ticks of [1, 3599]) {
  next.fly(ticks);
  first.fly(ticks);
  assert.deepEqual(targets(next), [saved.ap.altitude, saved.ap.speed]);
  assert.deepEqual(targets(next), targets(first));
}
assert.ok(next.view.position.distanceTo(view.position) < 25);
assert.ok(Math.abs(next.view.altitude - view.altitude) < 5);
assert.ok(Math.abs(next.view.fuel - view.fuel) < 5);
for (const f of [first, next]) {
  // Both consecutive points have the same plan. Only sequencing should release the pilot's selections.
  flyFast(f, 360);
  assert.equal(f.route.active, leg + 1);
  assert.ok(f.view.autopilot.lnav && f.view.nav.spdAuto);
  assert.deepEqual(targets(f), [b.alt, f.view.nav.speed]);
  assert.equal(checkpoint(f.state).ap.selected, false);
  assert.equal(f.cruise.clock.rate, 1);
  assert.equal(f.cruise.clock.reason, 'capture');
}
console.log('PASS', FDM, 'LTFM–KSFO 16× NAV selections, first tick, 60 seconds and next leg');

// At FL350 a lever request can exceed the current Mach limit. Descending on the same
// Mach leg releases the limit and recovers the original IAS, even after a second save.
function atAltitude(speed, distance = 240000) {
  const f = flight();
  f.view.reset({ x: 0, z: 0, altitude: 10668, heading: 0, speed: 240 }, world, { fuel: 45000, mass: 220000 });
  f.input.setThrottle(.5);
  f.route.setDefaultAlt(10668);
  f.route.setDefaultSpeed(speed);
  f.route.add(0, -distance);
  f.route.add(0, -480000, { alt: 9000 });
  f.view.setRoute(f.route);
  assert.ok(f.view.engageNav());
  f.fly(600);
  return f;
}
const limited = atAltitude({ mach: .78 });
const requested = limited.view.autopilot.speed + (.92 - .5) * 60;
limited.input.setThrottle(.92);
limited.fly(60);
const capped = checkpoint(limited.state);
assert.ok(capped.ap.speed < requested - 5);
assert.equal(capped.ap.selected, true);
assert.equal(capped.ap.speedRequest, requested);
assert.ok(openCruiseStore().write(capped));
const reopened = await resume();
assert.equal(reopened.view.autopilot.speed, capped.ap.speed);
const resaved = checkpoint(reopened.state);
assert.equal(resaved.ap.speedRequest, requested);
assert.ok(openCruiseStore().write(resaved));
const again = await resume();
again.fly(1);
assert.ok(again.view.autopilot.speed < requested - 5);
again.route.setAlt(again.route.user[1].id, 8500);
again.fly(100 * 60, -1);
assert.equal(again.view.nav.spdMach, .78);
assert.ok(again.view.nav.speed > limited.view.nav.speed + 5);
assert.equal(again.view.autopilot.speed, requested);
const chosen = again.view.autopilot.altitude;
again.route.setDefaultSpeed({ ias: 140 });
again.fly(1);
assert.deepEqual(targets(again), [chosen, 140]);
again.route.setDefaultAlt(9500);
again.fly(1);
assert.deepEqual(targets(again), [9500, 140]);
console.log('PASS', FDM, 'temporary Mach limit, raw IAS recovery and independent edits of the active plan');

const automatic = atAltitude();
automatic.fly(28 * 60, -1);
const managed = checkpoint(automatic.state);
assert.equal(managed.ap.selected, false);
assert.ok(managed.ap.altitude < 10668 - 279);
const legacy = structuredClone(saved);
delete legacy.ap.selected;
delete legacy.ap.speedRequest;
for (const record of [managed, legacy]) {
  assert.ok(openCruiseStore().write(record));
  const f = await resume();
  f.fly(1);
  assert.equal(f.view.autopilot.altitude, record.ap.altitude);
  assert.equal(f.view.autopilot.speed, f.view.nav.speed);
  const initial = f.view.nav.speed;
  f.fly(30 * 60, -1);
  assert.ok(f.view.nav.spdAuto && f.view.nav.speed > initial + 1);
  assert.equal(f.view.autopilot.speed, f.view.nav.speed);
}
console.log('PASS', FDM, 'selected altitude with automatic Mach conversion, including pre-selection v1 saves');

store.set(SAVE_KEY + '.previous', JSON.stringify(saved));
for (const bad of [{ selected: 1 }, { selected: false }, { selected: undefined }, { speedRequest: null },
  { speedRequest: undefined }, { speedRequest: '130' }, { speedRequest: -1 }, { speedRequest: 1200 }, { lnav: false }]) {
  const corrupt = { ...capped, ap: { ...capped.ap, ...bad } };
  assert.equal(validCheckpoint(corrupt), false);
  store.set(SAVE_KEY, JSON.stringify(corrupt));
  assert.ok(openCruiseStore().recovered);
}
const fallback = await resume('rollback');
fallback.fly(1);
assert.deepEqual(targets(fallback), [saved.ap.altitude, saved.ap.speed]);
// The aircraft's actual lever limit is available only when loading its spec.
const tooFast = { ...capped, ap: { ...capped.ap, speedRequest: spec.limits.vmo } };
store.set(SAVE_KEY, JSON.stringify(tooFast));
assert.equal(openCruiseStore().recovered, false);
const previous = await resume('rollback');
previous.input.setThrottle(saved.lever + .05);
previous.fly(1);
assert.equal(previous.view.autopilot.altitude, saved.ap.altitude);
assert.equal(previous.view.autopilot.speed, saved.ap.speed + 3);
console.log('PASS', FDM, 'malformed NAV selections fall back to the previous flight');

// The pilot can pause and save between a chart command and the first AP update that sees it.
for (const edit of ['engage', 'altitude', 'speed', 'future', 'future-zero', 'replace']) {
  // A v1 plan can contain Mach 0. LNAV reports IAS 0 there, while the speed limit still applies.
  const zero = edit === 'future-zero';
  const f = atAltitude(zero ? { mach: 0 } : { ias: 140 });
  f.input.setThrottle(zero ? .8 : .35);
  f.fly(60, -1);
  const [active, future] = f.route.user;
  if (edit === 'engage') assert.ok(f.view.engageNav());
  if (edit === 'altitude') f.route.setAlt(active.id, 9700);
  if (edit === 'speed') f.route.setSpeed(active.id, { ias: 135 });
  if (edit === 'future' || zero) f.route.setAlt(future.id, 8400);
  if (edit === 'replace') f.route.remove(active.id);
  assert.ok(openCruiseStore().write(checkpoint(f.state)));
  const resumed = await resume();
  f.fly(1);
  resumed.fly(1);
  assert.deepEqual(targets(resumed), targets(f), edit);
}
console.log('PASS', FDM, 'NAV re-engagement and chart edits saved before the next tick');

// LNAV samples before integration. The saved position can already be beyond the point it last sampled.
const crossing = atAltitude(undefined, 8000);
crossing.route.setSpeed(crossing.route.user[1].id, { ias: 140 });
crossing.input.setThrottle(.35);
crossing.fly(120, -1);
for (let i = 0; i < 2400 && crossing.view.position.z > -8000; i++) crossing.fly(1);
assert.ok(crossing.view.position.z <= -8000 && crossing.route.active === 0);
assert.ok(openCruiseStore().write(checkpoint(crossing.state)));
const across = await resume();
assert.equal(across.route.active, 1);
assert.ok(!across.route.fromOrigin, 'next leg cannot use the old origin');
across.fly(1);
assert.deepEqual(targets(across), [9000, 140]);
console.log('PASS', FDM, 'a fix crossed during the last integration releases both targets on restore');

// The last integration can also cross the final fix. The uninterrupted AP then
// holds the present heading. A save there must reopen without using an older slot.
for (const offset of [0, 1500, -1500]) {
  const end = atAltitude({ ias: 138 }, 8000);
  end.route.remove(end.route.user[1].id);
  if (offset) end.route.move(end.route.user[0].id, offset, -8000);
  end.input.setThrottle(.35);
  end.fly(120, -1);
  const passed = () => {
    const { x, z } = end.view.position, p = end.route.origin;
    return (x - offset) * (offset - p.x) + (z + 8000) * (-8000 - p.z) >= 0;
  };
  for (let i = 0; i < 2400 && !passed(); i++) end.fly(1);
  assert.ok(passed() && end.route.active === 0 && end.view.autopilot.lnav);
  const last = checkpoint(end.state);
  assert.ok(last && last.route.user.length === 1 && !last.route.finished);
  store.delete(SAVE_KEY + '.previous');
  store.delete(SAVE_KEY);
  assert.ok(openCruiseStore().write(last));
  end.fly(1);
  assert.ok(end.route.finished && end.view.autopilot.on && !end.view.autopilot.lnav);
  const after = await resume();
  assert.ok(after.route.finished && after.view.autopilot.on && !after.view.autopilot.lnav);
  after.fly(1);
  assert.ok(Math.abs(after.view.autopilot.heading - end.view.autopilot.heading) < 1e-6);
  assert.deepEqual(targets(after), targets(end));
  assert.ok(validCheckpoint(checkpoint(after.state)));
}
console.log('PASS', FDM, 'last-fix save resumes in heading hold without another save slot');
