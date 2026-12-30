// The page, its runway array and even individual ends survive a grid change.
// Keep the same JS and WASM models too. Run with the host-math build.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sample } from './world-airfield-fixtures.mjs';
import { Canvas, seen } from './strict-canvas.mjs';
import { worldAnchor, airportRecord } from '../src/maps/world/game-map.js';
import { freeDeparture, moveGuidance } from '../src/maps/world/free-airfield.js';
import { fieldWindow } from '../src/maps/world/vicinity.js';
import { approachGeometry, nearbyRunways, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createRoute } from '../src/nav/route.js';
import { createFixedWingModel, FixedWingModel } from '../src/flight/fixedwing.js';
import { loadWasmFactories } from '../src/flight/wasm-load.js';
import { apModeName, createWasmFixedWing } from '../src/flight/wasm-model.js';
import { createSimWorker, routeData } from '../src/sim/worker-core.js';
import { loadFdmWasm, offWorldId, OFF_WORLD, FW_STATE, NAV_SLOT } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { A350 } from '../src/avionics/a350.js';
import wide from '../src/aircraft/a350/spec.js';

const binary = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url);
if (!existsSync(binary) && !process.env.GK_FDM_WASM && process.env.GK_FDM !== 'wasm') {
  console.log('wasm-runway-refresh skipped (build gokyuzu-wasm with host-math)');
  process.exit(0);
}
const fdm = await loadFdmWasm(readFileSync(binary));

// Rename exports in memory, keeping an otherwise valid, instantiable core.
const required = ['gk_fw_set_world_ends', 'gk_fw_route_search'];
function masked(names) {
  const bytes = readFileSync(binary);
  for (const name of names) {
    const at = bytes.indexOf(name);
    assert.ok(at > 0, name);
    bytes[at] = 0x78;   // gk_ → xk_
  }
  return bytes;
}

for (const name of required) test(`the loader rejects a core missing only ${name}`, async t => {
  const bytes = masked([name]), module = await WebAssembly.compile(bytes);
  const instantiate = t.mock.method(WebAssembly, 'instantiate');
  await assert.rejects(loadFdmWasm(bytes), new RegExp(name));
  await assert.rejects(loadWasmFactories(module), new RegExp(name));
  assert.equal(instantiate.mock.callCount(), 0);
});

function final(rw, distance = 6800) {
  const x = rw.x - distance * rw.dx, z = rw.z - distance * rw.dz;
  return { x, z, heading: rw.course, altitude: approachGeometry(rw, x, z).gsAlt };
}

function airfields() {
  const map = { ...worldAnchor({ ...sample('LFPG'), elevationM: 119 }), projectField: airportRecord };
  const { runways, utm } = map, ends = runwayEnds(runways);
  const world = { runways, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true };
  const london = sample('EGLL');
  // Add a parallel strip. Losing one two-ended neighbour puts 27L in 27R's old slot.
  const strip = london.runways[0];
  london.runways.push({ ...strip, aIdent: '09R', bIdent: '27L', widthM: 45, lengthM: 3658,
    a: { ...strip.a, lat: strip.a.lat - .013 }, b: { lon: strip.b.lon - .0035, lat: strip.b.lat - .013 } });
  const heathrow = airportRecord(london, utm).airport;
  const city = airportRecord({ id: 'EGLC', lon: .05, lat: 51.505, runways: [{ ...strip,
    aIdent: '09', bIdent: '27', a: { lon: .04, lat: 51.505 }, b: { lon: .06, lat: 51.505 }, lengthM: 1400 }] }, utm).airport;
  const target = runwayEnds({ airports: [heathrow] }).find(e => e.ident === '27R');
  return { map, world, runways, ends, london, heathrow, city, target };
}

function flights(t) {
  const fields = airfields(), { world } = fields;
  const opts = { contacts: wide.contacts, failureSeed: 7 };
  const js = createFixedWingModel(wide, opts), wasm = createWasmFixedWing(fdm, wide, opts);
  t.after(() => wasm.dispose());
  const models = [js, wasm];
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 0 };
  function start(rw) {
    for (const m of models) {
      m.reset(final(rw), world, { approach: true });
      m.command('autopilot');
      assert.equal(m.autopilot.lnav, false);
    }
    input.throttle = js.throttle;
  }
  function run(frames = 1, bound = world) {
    for (let i = 0; i < frames; i++) {
      for (const m of models) m.step(1 / 60, input, bound);
    }
    assert.equal(js.crashed || wasm.crashed, false);
  }
  function select(rw, nav = true) {
    for (const m of models) {
      const route = createRoute();
      route.setPosition(m.position.x, m.position.z, m.heading * Math.PI / 180);
      route.setApproach(rw, 'airliner');
      m.setRoute(route);
      if (nav) assert.ok(m.engageNav());
    }
  }
  function compare() {
    for (const k of ['mode', 'approachRunway', 'lnav', 'heading', 'altitude', 'speed'])
      assert.equal(wasm.autopilot[k], js.autopilot[k], k);
    assert.deepEqual(wasm.position.toArray(), js.position.toArray());
    assert.deepEqual(wasm.velocity.toArray(), js.velocity.toArray());
  }
  return { ...fields, js, wasm, start, select, run, compare };
}

for (const old of [true, false]) test(`aircraft change with a selected approach on ${old ? 'JS fallback' : 'current WASM'}`, async t => {
  const { world, runways, ends, heathrow, target } = airfields();
  const module = await WebAssembly.compile(masked(old ? required : []));
  const loadSpec = async id => (await import(`../src/aircraft/${id}/spec.js`)).default;
  let ready, id = 0;
  const worker = createSimWorker(msg => {
    if (msg.t === 'ready') ready = msg;
    if (msg.t === 'error') assert.fail(msg.message);
  }, { loadFdm: loadWasmFactories, loadSpec, loadWorld: () => world });
  const send = msg => worker.onMessage({ id: ++id, ...msg });
  const cmd = (name, ...args) => send({ t: 'cmd', name, args });
  t.after(() => worker.model?.dispose?.());
  await send({ t: 'init', fdm: module, world: {} });
  assert.equal(ready.fdm, old ? 'js' : 'wasm');
  if (old) assert.match(ready.fdmError, /gk_fw_(set_world_ends|route_search)/);

  const route = createRoute(), start = final(target);
  await send({ t: 'create', aircraft: 'a320neo', failureSeed: 7 });
  await cmd('reset', start);
  nearbyRunways(runways, [heathrow]);
  const rw = ends.find(e => e.name === target.name);
  route.setPosition(start.x, start.z, start.heading);
  route.setApproach(rw, 'airliner');
  await send({ t: 'route', data: routeData(route) });
  await cmd('setRoute', true);
  // main.js gives the replacement aircraft the same route before reset binds its world.
  await send({ t: 'create', aircraft: 'b737', failureSeed: 7 });
  await cmd('setRoute', true);
  await cmd('reset', start, { approach: true, gearDown: false, flapIndex: 0 });
  const m = worker.model;
  assert.equal(m instanceof FixedWingModel, old);
  const throttle = m.throttle, step = (roll = 0) => send({ t: 'step', dt: 1 / 60, input: { roll, throttle } });
  await step();
  if (!old) assert.equal(m._w.state[FW_STATE.AP_APPROACH_RUNWAY], ends.indexOf(rw));
  await cmd('engageNav');
  assert.ok(m.autopilot.lnav);
  await step(.5);
  assert.match(m.autopilot.mode, /^HDG /);
  await cmd('command', 'gear');
  for (let i = 0; i < 35; i++) await step();
  assert.equal(m.autopilot.approachRunway, 'EGLL 27R');
  assert.equal(m.autopilot.mode, 'LOC G/S');
});

test('HDG searches the streamed fields, including arrival, eviction and return without a new model', async t => {
  const { map, runways, ends, london, heathrow, target, js, start, run, compare } = flights(t);
  const window = fieldWindow({
    anchors: runways.airports, stats: {},
    find: p => [{ ...london, distanceM: Math.hypot(p.x - heathrow.center.x, p.z - heathrow.center.z) }],
    project: f => airportRecord(f, map.utm), mount: record => record, remove() {},
    changed: items => nearbyRunways(runways, items.map(i => i.airport)),
  });
  t.after(() => window.dispose());
  start(target);
  run(2);
  assert.match(js.autopilot.mode, /^HDG /);
  compare();
  window.update(js.position);
  await Promise.resolve();     // directory result queued, mount on the next update
  window.update(js.position);
  assert.equal(runwayEnds(runways), ends);
  assert.equal(runways.nearby.length, 1);
  assert.equal(Object.keys(runways).includes('nearby'), false);
  run(36);
  assert.equal(js.autopilot.mode, 'LOC G/S');
  compare();

  window.update({ x: 0, z: 0 });   // far outside the 39 km window
  await Promise.resolve();
  assert.equal(runways.nearby.length, 0);
  // A captured approach keeps its end in JS. Re-arm for a fresh search at the old coordinates.
  start(target);
  run(36);
  assert.match(js.autopilot.mode, /^HDG /);
  compare();
  nearbyRunways(runways, [heathrow]);
  run(36);
  assert.equal(js.autopilot.mode, 'LOC G/S');
  compare();
});

test('the standalone WASM host also follows the world bound before the first survey', t => {
  const { world, runways, ends, city, heathrow, target } = airfields();
  const m = fdm.createFixedWing(wide, { contacts: wide.contacts, seed: 7 });
  t.after(() => m.dispose());
  m.setWorld(world);
  m.reset(final(target), { approach: true });
  m.command('autopilot');
  nearbyRunways(runways, [city, heathrow]);
  const input = { throttle: m.state[FW_STATE.THROTTLE] };
  m.step(1 / 60, input);
  assert.equal(apModeName(m.state[FW_STATE.AP_MODE]), 'LOC G/S');
  const rw = ends.find(e => e.name === target.name);
  m.newRoute(1);
  m.routeCall('setPosition', m.state[FW_STATE.POS], m.state[FW_STATE.POS + 2], rw.course);
  assert.ok(m.routeCall('setApproach', ends.indexOf(rw), 'airliner'));
  m.setRoute(true);
  nearbyRunways(runways, [heathrow], rw);
  assert.equal(m.routeMirror().header[8], ends.indexOf(rw));
  m.step(1 / 60, input);
  assert.equal(m.state[FW_STATE.AP_APPROACH_RUNWAY], ends.indexOf(rw));
  function resurvey() {
    nearbyRunways(runways, []);
    m.step(1 / 60, input);
    const absent = m.state[FW_STATE.NAV + NAV_SLOT.RW];
    assert.ok(absent >= 0x80000000);
    // A planned trip may stream in a fresh field without reusing the selected object.
    nearbyRunways(runways, [heathrow]);
    m.step(1 / 60, input);
    const index = ends.findIndex(e => e.name === rw.name);
    assert.ok(index >= 0 && ends[index] !== rw);
    assert.equal(m.state[FW_STATE.AP_APPROACH_RUNWAY], index);
    assert.equal(m.state[FW_STATE.NAV + NAV_SLOT.RW], absent);
  }
  resurvey();
  // A page route may arrive between the next survey and the next physics tick.
  nearbyRunways(runways, []);
  nearbyRunways(runways, [city, heathrow], rw);
  const route = createRoute();
  route.setPosition(m.state[FW_STATE.POS], m.state[FW_STATE.POS + 2], rw.course);
  route.setApproach(rw, 'airliner');
  m.routeLoad(route, e => ends.indexOf(e));
  m.step(1 / 60, input);
  assert.equal(m.state[FW_STATE.AP_APPROACH_RUNWAY], ends.indexOf(rw));
  resurvey();
});

test('HDG on return after a 300 km excursion uses the reprojected departure', t => {
  const { map, runways, ends, js, start, run, compare } = flights(t);
  const departure = freeDeparture({ map, runways, fields: [], mount: () => ({}), remove() {}, changed() {} });
  const rw = ends[0], before = { ...rw };
  start(rw);
  run();
  compare();
  for (const x of [0, -100000, -200000, -280000, -300000, -150000, -40000, 0]) {
    const p = { x, z: 0 };
    map.utm.follow(p, Math.abs(x) < 46000);
    departure.prepare(p);
  }
  assert.equal(map.utm.revision, 1);
  assert.equal(runwayEnds(runways), ends);
  assert.equal(ends[0], rw);
  assert.ok(Math.hypot(rw.x - before.x, rw.z - before.z) > 800);
  start(rw);
  run(12);
  assert.equal(js.autopilot.mode, 'LOC G/S');
  compare();
});

function chart(m, world) {
  seen.words.clear();
  const s = { x: m.position.x, z: m.position.z, hdg: m.heading, track: Math.round(m.heading),
    gs: m.groundSpeed, vx: m.velocity.x, vz: m.velocity.z, route: m.route };
  A350['a350.chart'].create()(new Canvas(1200, 750).getContext('2d'), s, { flight: m, world });
  return [...seen.words].find(w => w.startsWith('THR '));
}

test('NAV and the cockpit keep the selected parallel through neighbour removal and reordering', t => {
  const { world, runways, ends, city, heathrow, target, js, wasm, start, select, run, compare } = flights(t);
  start(target);
  nearbyRunways(runways, [city, heathrow]);
  const rw = ends.find(e => e.name === target.name), slot = ends.indexOf(rw);
  select(rw);
  run();
  assert.equal(js.nav.appArm, true);
  const { version, active, seq } = wasm.route;
  for (const list of [[heathrow], [city, heathrow], [heathrow, city], [city], [city, heathrow]]) {
    nearbyRunways(runways, list, rw);
    if (list.length === 1 && list[0] === heathrow) assert.equal(ends[slot].ident, '27L');
    run(3);
    assert.equal(js.autopilot.approachRunway, 'EGLL 27R');
    if (list.includes(heathrow)) {
      assert.equal(chart(js, world), 'THR 27R');
      assert.equal(chart(wasm, world), 'THR 27R');
    }
    compare();
    assert.equal(wasm.nav.rw, rw);
    assert.deepEqual([wasm.route.version, wasm.route.active, wasm.route.seq], [version, active, seq]);
    const id = wasm._w.state[FW_STATE.AP_APPROACH_RUNWAY];
    assert.equal(wasm._w.state[FW_STATE.NAV + NAV_SLOT.RW], id);
    if (list.includes(heathrow)) assert.equal(id, ends.indexOf(rw));
    else assert.ok(id >= 0x80000000);
  }
});

for (const restored of [false, true]) test(`HDG selects the ${restored ? 'restored' : 'resident'} parallel over the one straight ahead`, t => {
  const { runways, ends, city, heathrow, target, js, wasm, start, select, run, compare } = flights(t);
  nearbyRunways(runways, [city, heathrow]);
  const rw = ends.find(e => e.name === target.name), other = ends.find(e => e.ident === '27L');
  start(other);
  select(restored ? target : rw, false);
  nearbyRunways(runways, [heathrow]);
  run(8);
  assert.equal(js.autopilot.lnav, false);
  assert.equal(js.ap.st.app, rw);
  assert.match(js.autopilot.mode, /^HDG .* APP$/);
  assert.equal(wasm._w.state[FW_STATE.AP_APPROACH_RUNWAY], ends.indexOf(rw));
  compare();
});

test('the same slot in a replacement field cannot satisfy a missing chart selection', t => {
  const { runways, ends, heathrow, target, js, wasm, start, select, run, compare } = flights(t);
  nearbyRunways(runways, [heathrow]);
  const rw = ends.find(e => e.name === target.name), slot = ends.indexOf(rw);
  start(rw);
  select(rw, false);
  // Identical geometry and table length, but not the selected airport.
  nearbyRunways(runways, [{ ...heathrow, icao: 'OTHER' }], rw);
  assert.notEqual(ends[slot].name, rw.name);
  run(35);
  assert.match(js.autopilot.mode, /^HDG [A-Z]+$/);
  assert.ok(wasm._w.state[FW_STATE.AP_APPROACH_RUNWAY] >= 0x80000000);
  compare();
  nearbyRunways(runways, [heathrow], rw);
  assert.equal(ends[slot], rw);
  run(35);
  assert.equal(js.autopilot.mode, 'LOC G/S');
  compare();
});

test('NAV keeps the separately restored end when the live survey changes', t => {
  const { runways, ends, heathrow, target, js, wasm, start, select, run, compare } = flights(t);
  start(target);
  select(target);
  let loads = 0;
  const { routeLoad } = wasm._w;
  wasm._w.routeLoad = function (...args) { loads++; return routeLoad.apply(this, args); };
  nearbyRunways(runways, [heathrow]);  // planned trip, no freeDeparture to pass the active object
  const live = ends.find(e => e.name === target.name);
  assert.notEqual(live, target);
  run(4);
  assert.equal(js.ap.st.app, target);
  assert.equal(js.autopilot.mode, 'LOC G/S');
  assert.equal(wasm._w.state[FW_STATE.AP_APPROACH_RUNWAY], ends.indexOf(live));
  assert.ok(wasm._w.state[FW_STATE.NAV + NAV_SLOT.RW] >= 0x80000000);
  assert.equal(wasm.nav.rw, target);
  compare();
  const next = structuredClone(heathrow);
  for (const end of next.runways[0].ends) end.z += 120;
  moveGuidance(runways, next);
  run(4);
  assert.equal(js.ap.st.app, target);
  compare();
  assert.equal(loads, 0);
});

test('a between-step assist request uses the new slots and keeps the chosen end on eviction', t => {
  const { world, runways, ends, city, heathrow, target, js, wasm, start, run, compare } = flights(t);
  start(target);
  for (const m of [js, wasm]) {
    m.command('autopilot');
    m.setAssist(true);
  }
  run();
  nearbyRunways(runways, [city, heathrow]);
  const rw = ends.find(e => e.name === target.name);
  for (const m of [js, wasm]) {
    assert.ok(m.assist.requestApproach(world, [rw.name]));
    assert.equal(m.assist.app.rw, rw);
  }
  for (const list of [[heathrow], []]) {
    nearbyRunways(runways, list);
    run(2);
    assert.equal(js.assist.app.rw, rw);
    assert.equal(wasm.assist.app.rw, rw);
    compare();
  }
});

test('assist reports the selected runway through landing after it leaves the search list', t => {
  const { world, runways, heathrow, target, js, wasm, compare } = flights(t);
  const events = [js, wasm].map(m => {
    const log = [];
    m.on('assist', e => { if (e.type === 'approach' || e.type === 'landed') log.push(e); });
    nearbyRunways(runways, [heathrow]);
    m.reset(final(target), world, { approach: true });
    m.setAssist(true);
    assert.ok(m.assist.requestApproach(world, [target.name]));
    nearbyRunways(runways, []);
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: m.throttle };
    for (let i = 0; i < 60 * 150 && m.assist.app && !m.crashed; i++) {
      if (m.pendingThrottle != null) { input.throttle = m.pendingThrottle; m.pendingThrottle = null; }
      m.step(1 / 60, input, world);
    }
    assert.ok(!m.crashed && m.onGround && m.groundSpeed < 1 && !m.assist.app);
    return log;
  });
  assert.deepEqual(events[0], [{ type: 'approach', runway: 'EGLL 27R', via: 'button' }, { type: 'landed', runway: 'EGLL 27R' }]);
  assert.deepEqual(events[1], events[0]);
  compare();
});

test('a captured NAV diversion follows its grid even while absent from the search list', t => {
  const { map, runways, ends, heathrow, target, js, wasm, start, select, run, compare } = flights(t);
  const departure = freeDeparture({ map, runways, fields: [], mount: () => ({}), remove() {}, changed() {} });
  nearbyRunways(runways, [heathrow]);
  const rw = ends.find(e => e.name === target.name);
  start(rw);
  select(rw);
  run(4);
  assert.equal(js.autopilot.mode, 'LOC G/S');
  compare();
  nearbyRunways(runways, [], rw);
  run();
  compare();
  const before = { ...rw }, p = { x: -280000, z: 0 };
  departure.track(js.route);
  assert.ok(map.utm.follow(p));
  departure.prepare(p);
  // The two routes share the JS end. Transport it just once, and move both sets of fixes.
  wasm.route.realignApproach(before);
  assert.ok(!ends.includes(rw) && Math.hypot(rw.x - before.x, rw.z - before.z) > 100);
  run(4);
  compare();
});

test('a new survey updates the already captured localizer in place', t => {
  const { runways, ends, js, start, run, compare } = flights(t);
  const rw = ends[0], next = structuredClone(runways.airports[0]);
  start(rw);
  run(12);
  compare();
  assert.equal(js.autopilot.mode, 'LOC G/S');
  const heading = js.autopilot.heading;
  for (const e of next.runways[0].ends) e.z += 120;
  moveGuidance(runways, next);
  assert.equal(ends[0], rw);
  run(4);
  assert.ok(Math.abs(js.autopilot.heading - heading) > 3);
  compare();
});

test('transfer only the measured ends on changes, without serialising scenery or reloading a steady route', t => {
  const { runways, ends, world, heathrow, wasm, start, select, run, compare } = flights(t);
  const next = structuredClone(runways.airports[0]);
  let binds = 0, loads = 0;
  const core = wasm._w, { setWorld, routeLoad } = core;
  core.setWorld = function (...args) { binds++; return setWorld.apply(this, args); };
  core.routeLoad = function (...args) { loads++; return routeLoad.apply(this, args); };
  runways.scenery = { back: runways, handle: 1n };
  heathrow.toJSON = () => { throw new Error('unrelated field metadata'); };
  start(ends[0]);
  select(ends[0]);
  run(240);
  compare();
  assert.deepEqual([binds, loads], [1, 1]);
  nearbyRunways(runways, [heathrow]);
  run();
  nearbyRunways(runways, [heathrow]);
  run(240);
  assert.deepEqual([binds, loads], [2, 1]);
  // Same array, objects, coordinates and ordering. Only the measured glide path changed.
  next.runways[0].ends[0].glideslope = 3.5;
  moveGuidance(runways, next);
  run(60);
  assert.equal(binds, 3);
  compare();
  world.runways = { airports: [heathrow] };
  run(2);
  assert.equal(binds, 4);
  run(2, { ...world });
  assert.deepEqual([binds, loads], [5, 1]);
  compare();
  // A missing coordinate is NaN in the numeric transfer. That is still the same survey next frame.
  next.runways[0].ends[0].x = undefined;
  world.runways = { airports: [{ ...next, icao: 'PART' }] };
  run(40);
  assert.equal(binds, 6);
});
test('an independent host cannot alias a surveyed runway with an absent approach id', t => {
  const { world, runways, city, target, ends } = airfields();
  const m = fdm.createFixedWing(wide, { contacts: wide.contacts, seed: 7 });
  t.after(() => m.dispose());
  m.setWorld(world);
  m.reset(final(target), { approach: true });
  const route = createRoute();
  route.setPosition(m.state[FW_STATE.POS], m.state[FW_STATE.POS + 2], target.course);
  route.setApproach(target, 'airliner');
  // A host using its own sequence might independently allocate the first
  // Paris key to an absent Heathrow runway. Both are legal u32 ids.
  const paris=offWorldId(ends[0]);
  m.routeLoad(route, () => paris);
  m.setRoute(true);
  nearbyRunways(runways, [city]);
  m.syncWorld();
  const selected=m.routeMirror().header[8];
  assert.ok(selected >= OFF_WORLD && selected < 0xffffffff);
  assert.notEqual(selected,paris);
  assert.equal(selected,offWorldId(target));
});
