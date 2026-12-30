// node tests/long-haul-nav.test.mjs (also GK_FDM=wasm)
// Fly through leg changes, HDG speed-limit releases and grid changes on both sides of a long-haul save.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupPage } from './small-dom.mjs';
import { gameDirectory } from './world-game-directory.mjs';
import { sample } from './world-airfield-fixtures.mjs';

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
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { freeGrid } = await import('../src/maps/world/free-grid.js');
const { carryApproach } = await import('../src/maps/world/approach-grid.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { createRoute } = await import('../src/nav/route.js');
const { createInThreadHost } = await import('../src/sim/host.js');
const { createCruise } = await import('../src/flight/long-haul.js');
const { checkpoint, restoreCruise, validCheckpoint } = await import('../src/flight/long-haul-save.js');
const { openCruiseStore, SAVE_KEY } = await import('../src/flight/long-haul-store.js');
const { clearPlaces } = await import('../src/world-sf/cloud-field.js');

const { runways } = map, spawn = map.spawns.find(s => s.id === map.defaultSpawns.a350);
const world = { region: map.region, runways, playable: true, terrain: { levelAt: () => 2 }, getGroundHeight: () => 0,
  getObstacleHeight: () => -Infinity, isWater: () => false, hitTest: () => null };
async function* specsFor(category) {
  for (const a of AIRCRAFT) {
    if (a.category === category) yield (await import(`../src/aircraft/${a.id}/spec.js`)).default;
  }
}

function flight(aircraft = spec) {
  const simHost = createInThreadHost({ world }), navRoute = createRoute();
  const view = simHost.attach(createFixedWingModel(aircraft, { failureSeed: 7 }));
  view.setRoute(navRoute);
  const input = { state: { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 0 }, setThrottle(t) { this.state.throttle = t; } };
  const state = { world, simHost, view, navRoute, input, readyAt: 1, def: { id: aircraft.id, spec: aircraft },
    choice: { map: 'world', aircraftId: aircraft.id, spawnId: map.defaultSpawns[aircraft.id] } };
  const cruise = createCruise(state, () => {});
  function fly(ticks, pitch = 0) {
    input.state.pitch = pitch;
    for (let i = 0; i < ticks; i++) simHost.step(1 / 60, input.state);
    input.state.pitch = 0;
    simHost.frame();
  }
  return { state, view, route: navRoute, input, cruise, fly };
}

async function resume(note = 'saved', aircraft = spec) {
  const next = flight(aircraft), slots = openCruiseStore();
  const start = map.spawns.find(s => s.id === next.state.choice.spawnId);
  next.state.paused = true;
  next.view.reset(start, world);
  assert.equal(await restoreCruise(next.state, slots, slots.latest, () => next.view.reset(start, world)), note);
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

// The first tick alone cannot distinguish a remembered request from the displayed,
// Mach-limited IAS. Fly through the release with and without a save, including
// another HDG save made immediately on reopening, before the first physics tick.
async function headingDescent(aircraft, mode, planIAS) {
  const f = flight(aircraft);
  f.view.reset({ x: 0, z: 0, altitude: 10668, heading: 0, speed: 230 }, world);
  f.input.setThrottle(.5);
  if (mode !== 'HDG') {
    f.route.setDefaultAlt(10668);
    f.route.setDefaultSpeed(planIAS === undefined ? { mach: .78 } : { ias: planIAS });
    f.route.add(0, -240000);
    f.view.setRoute(f.route);
  }
  f.view.command('autopilot');
  f.fly(600);
  const raw = planIAS ?? f.view.autopilot.speed + (.92 - .5) * 60;
  if (planIAS === undefined) f.input.setThrottle(.92);
  f.fly(60);
  if (mode === 'end') {
    // Place the fix halfway through the next step, clear of interpolation
    // between the last two physics substeps in the published position.
    const goal = f.view.position.z + f.view.velocity.z / 120;
    assert.ok(f.route.move(f.route.activeWaypoint.id, 0, goal));
    f.fly(1);
    assert.ok(f.view.position.z <= goal && f.route.hasActive && f.view.autopilot.lnav);
  } else if (mode === 'turn') {
    f.input.state.roll = .5;
    f.fly(1);
    f.input.state.roll = 0;
    assert.ok(f.route.hasActive && !f.view.autopilot.lnav);
  }
  const record = checkpoint(f.state);
  assert.equal(record.ap.lnav, mode === 'end');
  assert.ok(record.ap.speed < raw - 3);
  assert.ok(openCruiseStore().write(record));
  const once = await resume('saved', aircraft);
  assert.deepEqual(targets(once), targets(f));
  const held = checkpoint(once.state);
  assert.equal(held.ap.holdSpeed, raw);
  assert.ok(openCruiseStore().write(held));
  const twice = await resume('saved', aircraft);
  for (const run of [f, once, twice]) {
    run.fly(1);
    assert.ok(run.view.autopilot.on && !run.view.autopilot.lnav);
    assert.ok(run.view.autopilot.speed < raw - 3);
    run.view.setAutopilotTargets({ altitude: 8500 });
    run.fly(240 * 60);
    assert.ok(run.view.autopilot.on && run.view.altitude < 8600);
  }
  assert.equal(f.view.autopilot.speed, raw);
  assert.deepEqual([targets(once), targets(twice)], [targets(f), targets(f)], aircraft.id + ' ' + mode);
  return held;
}
for await (const aircraft of specsFor('airliner')) {
  await headingDescent(aircraft, 'end');
  await headingDescent(aircraft, 'HDG');
}
const held = await headingDescent(spec, 'turn');
await headingDescent(spec, 'end', 165);
await headingDescent(spec, 'turn', 165);
console.log('PASS', FDM, 'last-fix and HDG saves recover the uninterrupted IAS after descent');

// Old HDG saves know only the displayed speed. Never interpret malformed NAV
// fields as a heading hold, or replace a good backup with an impossible request.
const legacyHdg = structuredClone(held);
delete legacyHdg.ap.holdSpeed;
assert.ok(openCruiseStore().write(legacyHdg));
const oldHdg = await resume();
assert.deepEqual(targets(oldHdg), [held.ap.altitude, held.ap.speed]);
oldHdg.fly(1);
assert.ok(oldHdg.view.autopilot.on && !oldHdg.view.autopilot.lnav);
store.set(SAVE_KEY + '.previous', JSON.stringify(held));
for (const bad of [{ holdSpeed: null }, { holdSpeed: '160' }, { holdSpeed: NaN }, { holdSpeed: -1 }, { holdSpeed: 1200 },
  { selected: false }, { selected: true }, { speedRequest: 160 }, { lnav: true }]) {
  const corrupt = { ...held, ap: { ...held.ap, ...bad } };
  assert.equal(validCheckpoint(corrupt), false);
  store.set(SAVE_KEY, JSON.stringify(corrupt));
  assert.ok(openCruiseStore().recovered);
}
store.set(SAVE_KEY, JSON.stringify({ ...held, ap: { ...held.ap, holdSpeed: spec.limits.vmo } }));
const hdgFallback = await resume('rollback');
assert.equal(checkpoint(hdgFallback.state).ap.holdSpeed, held.ap.holdSpeed);
hdgFallback.input.setThrottle(held.lever - .25);
hdgFallback.fly(1);
assert.equal(hdgFallback.view.autopilot.speed, held.ap.speed - 15);
console.log('PASS', FDM, 'legacy HDG, malformed requests, backup recovery and first-tick lever input');

async function rejectExtraHold(record, aircraft) {
  assert.equal(record.ap.holdSpeed, undefined);
  store.set(SAVE_KEY + '.previous', JSON.stringify(record));
  store.set(SAVE_KEY, JSON.stringify({ ...record, ap: { ...record.ap, holdSpeed: 165 } }));
  const recovered = await resume('rollback', aircraft);
  assert.deepEqual(targets(recovered), [record.ap.altitude, record.ap.speed]);
}

// An unflown final leg can supply an IAS for a future HDG transition. It
// must still fly the plan when the saved position is short of that fix.
const planned = atAltitude({ ias: 165 });
await rejectExtraHold(checkpoint(planned.state), spec);
planned.route.remove(planned.route.user[1].id);
const finalLeg = checkpoint(planned.state);
assert.equal(finalLeg.ap.holdSpeed, 165);
assert.ok(openCruiseStore().write(finalLeg));
const stillNav = await resume();
stillNav.fly(1);
assert.equal(checkpoint(stillNav.state).ap.selected, false);
stillNav.route.setDefaultSpeed({ ias: 135 });
stillNav.fly(1);
assert.equal(stillNav.view.autopilot.speed, 135);
console.log('PASS', FDM, 'a pending HDG speed cannot override NAV or enter a non-final leg');

// The diversion moves to a new grid while the fighter is still flying a user leg.
// Save between the reproject notification and the tick that consumes it.
for await (const fighter of specsFor('fighter')) {
  const f = flight(fighter), r = f.route;
  const grid = freeGrid(sample('EGLL')), before = grid.basis;
  const { airport } = map.projectField(sample('LFPG'), grid);
  const end = runwayEnds({ airports: [airport] }).find(e => e.landing);
  f.view.reset({ x: 0, z: -270000, altitude: 3000, heading: 0, speed: 220 }, world);
  f.input.setThrottle(.5);
  const active = r.add(0, -380000, { alt: 3000 });
  r.add(0, -450000, { alt: 4200 });
  assert.ok(r.setApproach(end, fighter.category));
  f.view.setRoute(r);
  assert.ok(f.view.engageNav());
  f.fly(60);
  f.fly(75 * 60, 1);
  const selected = f.view.autopilot.altitude, { version, editVersion, seq } = r;
  assert.ok(Math.abs(selected - 6000) < 1e-6);
  assert.ok(grid.follow(f.view.position));
  carryApproach(r, before, grid.basis);
  assert.equal(r.version, version + 1);
  assert.equal(r.editVersion, editVersion);
  assert.equal(r.seq, seq);
  assert.equal(r.activeWaypoint, active);
  const paused = checkpoint(f.state);
  f.fly(1);
  assert.deepEqual([paused.ap.altitude, f.view.autopilot.altitude], [selected, selected], fighter.id);
  r.setSpeed(active.id, { ias: 180 });
  f.fly(1);
  assert.deepEqual(targets(f), [selected, 180]);
  r.setAlt(active.id, 4200);
  assert.equal(checkpoint(f.state).ap.altitude, 4200);
  f.fly(1);
  assert.equal(f.view.autopilot.altitude, 4200);
  f.fly(60, 1);
  assert.ok(f.view.autopilot.altitude > 4239);
  r.remove(active.id);
  f.fly(1);
  assert.equal(f.view.autopilot.altitude, 4200);
  r.clear();
  f.fly(1);
  assert.ok(f.view.autopilot.on && !f.view.autopilot.lnav);
  await rejectExtraHold(checkpoint(f.state), fighter);
}
console.log('PASS', FDM, 'fighter altitude survives a grid change, active altitude and leg replacements still win');

// Try the actual World's airport pair before spawning. A valid free-flight
// payload with an obsolete field id can still pass all schema checks.
{
  const { selectCruiseFields } = await import('../src/flight/long-haul-airports.js');
  const previous = SAVE_KEY + '.previous', good = JSON.stringify(saved);
  const broken = { ...saved, worldFields: ['LTFM', 'ZZ-404'] };
  assert.ok(validCheckpoint(broken));
  store.set(previous, good);
  for (const worldFields of [broken.worldFields, ['ZZ-404', 'KSFO'], ['KSFO']]) {
    const primary = JSON.stringify({ ...saved, worldFields });
    store.set(SAVE_KEY, primary);
    const slots = openCruiseStore();
    const recovered = await selectCruiseFields(map, slots);
    assert.equal(recovered, slots.backup);
    assert.deepEqual(map.fields.map(f => f.id), saved.worldFields);
    assert.equal(store.get(SAVE_KEY), primary);
    assert.equal(store.get(previous), good);
    const next = flight();
    next.state.paused = true;
    next.view.reset(spawn, world);
    const note = await restoreCruise(next.state, slots, recovered, () => assert.fail('unexpected reset'));
    assert.equal(note, 'rollback');
    assert.deepEqual(targets(next), [saved.ap.altitude, saved.ap.speed]);
    assert.ok(slots.write({ ...saved, t: saved.t + 1000 }));
    assert.equal(store.get(previous), good);
  }
  store.set(SAVE_KEY, JSON.stringify(broken));
  const slots = openCruiseStore(), current = store.get(SAVE_KEY);
  const unavailable = { async selectAirport() { throw new TypeError('offline'); } };
  assert.equal(await selectCruiseFields(unavailable, slots), null);
  assert.equal(store.get(SAVE_KEY), current);
  assert.equal(store.get(previous), good);
  const schedule = globalThis.setTimeout;
  let abandoned;
  try {
    globalThis.setTimeout = (f, ms) => schedule(f, ms > 2000 ? 2 : ms);
    const silent = { selectAirport(from, to, signal) {
      if (to === 'ZZ-404') { abandoned = signal; return new Promise(() => {}); }
      assert.ok(abandoned.aborted);
      return map.selectAirport(from, to, signal);
    } };
    assert.equal(await selectCruiseFields(silent, slots), slots.backup);
  } finally { globalThis.setTimeout = schedule; }
  const olderTab = { async selectAirport() {
    store.set(SAVE_KEY, good);
    return { spawns: map.spawns };
  } };
  assert.equal(await selectCruiseFields(olderTab, slots), null);
  assert.equal(store.get(SAVE_KEY), good);
  assert.equal(store.get(previous), good);
  console.log('PASS', FDM, 'saved World departure or arrival unavailable, backup, silence, offline and competing tab');
}
