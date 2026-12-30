// CPU replay of main.js's gate, simulation, landing card and recorder calls.
// Use --snapshot for the installed offline directory and --return to continue after parking.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { Scene } from 'three';
import { sample } from './world-airfield-fixtures.mjs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { createInThreadHost } from '../src/sim/host.js';
import { composeQueries } from '../src/sim/world-query.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createCruise } from '../src/flight/long-haul.js';
import { createRoute } from '../src/nav/route.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { routeLoad, startWorldRoute } from '../src/maps/world/game-route.js';
import { followDeparture, plannedDeparture } from '../src/maps/world/plan-gate.js';
import { gateLoad } from '../src/ground/gate-load.js';
import spec from '../src/aircraft/a350/spec.js';

globalThis.irtifaStageGame = true;
const sent = [];
globalThis.fetch = async (url, options) => { sent.push({ url, options }); };
const { groundPage } = await import('./ground-game.mjs');
const { document, window, Ev } = groundPage();
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: '' }, configurable: true });
location.search = '?telemetry=1'; // explicitly enabled on the in-memory loopback page
const { trackEvent, trackFlight, setTelemetryMap, telemetryEnabled, startTelemetry } = await import('../src/core/telemetry.js?replay');
assert.ok(telemetryEnabled());
Object.assign(globalThis, { innerWidth: 1024, innerHeight: 768, devicePixelRatio: 1, setInterval: () => 1 });
const { worldAnchor } = await import('../src/maps/world/game-map.js');
const { createGroundOps } = await import('../src/ground/runtime.js');
const { createLandingCard } = await import('../src/ui/landing.js');
const { createLegMetrics } = await import('../src/core/leg-metrics.js');
const snapshot = process.argv.includes('--snapshot');
const db = snapshot && createWorldAirports({ baseURL: '.cache/world-airports',
  loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
const airport = id => db ? db.get(id) : { ...sample(id), icao: id, elevationM: 40 };
const from = 'LFPG', to = 'EGLL';
const map = { id: 'world', ...worldAnchor(await airport(from), await airport(to)) };
const { runways, utm, region } = map;
const object = new Scene();
const fields = map.fields.map((f, i) => gameAirfield(object, f, [runways.airports[i]], utm));
const terrain = { object, fields, isWater: () => false, levelAt: () => 2,
  getHeight: (x, z) => fields[Math.hypot(x, z) < Math.hypot(x - fields[1].x, z - fields[1].z) ? 0 : 1].elevation };
const world = { runways, terrain, region, playable: true, ...composeQueries(terrain, [], runways) };
const simHost = createInThreadHost({ world });
const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 123 }));
const navRoute = createRoute();
view.setRoute(navRoute);
const spawn = map.spawns.find(s => s.id === map.defaultSpawns[spec.id]);
assert.ok(spawn.gate);
const lever = { throttle: 0, pitch: 0, roll: 0, yaw: 0, brake: 0 };
const input = { state: lever, setThrottle: v => { lever.throttle = v; } };
const state = { navRoute, world, simHost, spawn, view, input, def: { id: spec.id, spec }, readyAt: 1,
  choice: { map: 'world', aircraftId: spec.id, spawnId: spawn.id, destination: to },
  settings: {}, audio: { muted: true } };
const assigned = world.departureRunway = plannedDeparture(runways.airports[0], spec.id);
const plan = () => startWorldRoute(navRoute, runways, spawn, to, spec.category, world, spec.id);
assert.equal(plan().id, to);
followDeparture(state, assigned, plan);
state.dispatch = routeLoad(spec, runways, spawn);
state.gateLoad = gateLoad(spec, state.dispatch, false);
view.reset(spawn, world, state.gateLoad.initial);
state.gateLoad.shutDownAtGate(view);
view.setAssist(true);
const resets = view.resets, events = [], phases = [], speeds = [];
const hud = { mountLayer: el => document.body.appendChild(el), showMessage() {} };
let metrics, controls;
const landing = state.landing = createLandingCard({ getWorld: () => world, hud,
  gateLabel: id => ops.label(id), onArrival: choice => metrics.arrival(choice) });
landing.attach(view, state.def);
landing.onResult(card => metrics.landing(card));
const ops = state.groundOps = createGroundOps({ state, scene: object, hud, input,
  loader: { loadGLTF: async () => ({ scene: new Scene() }) }, useControls: owner => { controls = owner; },
  onService: step => { phases.push(step); metrics?.service(step); } });
metrics = createLegMetrics({ state, map, send(type, row) {
  events.push({ type, ...row });
  trackEvent(type, row);
} });
const cruise = createCruise(state, (rate, reason) => { speeds.push([rate, reason]); metrics.rate(rate); });

let real = 0, sim = 0, way = 0, takeoffs = 0, contact;
view.on('takeoff', () => { takeoffs++; trackEvent('takeoff', { ac: spec.id }); });
view.on('touchdown', info => { contact = info; trackEvent('land', { ac: spec.id, rw: +info.onRunway }); });
function step(dt = .1) {
  const { x, z } = view.position;
  const cmd = controls?.control(lever, dt) || lever;
  cruise.elapsed = dt;
  let flown = dt;
  if (state.cruise) flown = cruise.advance(dt, cmd);
  else simHost.step(dt, cmd);
  lever.throttle = cmd.throttle;
  ops.frame(simHost.frame(), dt);
  landing.update(dt, view);
  metrics.frame(dt, flown, false);
  real += dt;
  sim += flown;
  way += Math.hypot(view.position.x - x, view.position.z - z);
  assert.ok(!view.crashed && !view.ditched, view.crashReason);
}
const button = key => [...document.querySelectorAll('button')].find(b =>
  b.dataset.op === key && !b.hidden && !b.disabled && !b.parentNode.hidden);
function press(key) {
  const b = button(key);
  assert.ok(b, key + ' at ' + ops.active?.phase);
  b.click();
}
function until(phase, key) {
  for (let i = 0; i < 16000 && ops.active; i++) {
    if (ops.active.phase === phase && (!key || button(key))) return;
    if (ops.active.driver?.blocked) break;
    step();
  }
  assert.fail([ops.active?.phase, ops.active?.driver?.reason, phase, key].join(' '));
}
function permit(phase, action) {
  until(phase, 'atc');
  press('atc');
  until(phase, 'atc-readback');
  press('atc-readback');
  until(phase, action);
  assert.ok(ops.active.atc.cleared);
  press(action);
}

ops.beginGate();
setTelemetryMap(map.id);
startTelemetry({ build: { version: 'test' }, renderer: null, state: () => null, quality: 'low' });
trackFlight(spec.id, spawn.id, 1, 'low');
metrics.start();
until('connect');
assert.deepEqual(events.slice(1).map(e => e.step), ['rundown', 'connect']);
press('next'); until('empty');

function prepare(leg) {
  press(leg === 1 ? 'next' : 'noFuel'); until('load');
  press('next'); until('loaded');
  assert.equal(ops.active.bags, state.gateLoad.count);
  assert.ok(ops.active.bags > 0);
  press('next'); permit('push', 'next');
  until('start'); press('next'); until('route');
  assert.ok(ops.active.lane);
  if (leg === 2) {
    // Same chart action as ui/map.js, once the airport assigns a departure.
    const departure = world.departureRunway;
    assert.equal(departure.airport, to);
    const rw = runwayEnds(runways).find(r => r.airport === from && r.ident === '08L');
    navRoute.setPosition(departure.x, departure.z, departure.heading);
    navRoute.setApproach(rw, spec.category, { flight: view, groundAt: world.getGroundHeight, obstacleAt: world.getObstacleHeight });
    step();
    assert.deepEqual(events.at(-1), { type: 'leg', lv: 1, st: 'start', leg: 2, mp: 'world',
      ac: spec.id, rate: 1, real: 0, sim: 0, km: 0, src: to, dst: from });
    real = sim = way = 0;
  }
  for (const { phase } of ops.active.lane.legs || [{ phase: 'route' }])
    permit(phase, phase === 'cross' ? 'autoIn' : 'autoTaxi');
  permit('holdShort', 'lineUp');
  permit('ready', 'depart');
  assert.ok(!ops.active && view.parkingBrake && navRoute.hasActive);
}

async function fly(leg, origin, target) {
  contact = undefined;
  let engaged = false, selected = false;
  lever.throttle = 1;
  for (let i = 0; i < 120000 && !landing.ending; i++) {
    if (!engaged) {
      if (!view.onGround && view.agl > 12) lever.pitch = 0;
      else if (view.ias >= view.vSpeeds.vr) lever.pitch = Math.min(1, lever.pitch + .06);
      if (!view.onGround && view.agl > 80) {
        if (view.gearHandleDown) view.command('gear');
        view.command('autopilot');
        engaged = true;
      }
    } else if (leg === 1 && !selected && view.nav.remaining < 260000 && !cruise.limit()) {
      // Let the jet finish the departure turn before accelerating on the straight.
      assert.ok(cruise.select(16));
      selected = true;
    }
    if (contact) { lever.throttle = 0; lever.brake = .65; }
    step(state.cruise || !engaged || view.agl < 600 ? 1 / 30 : .08);
  }
  assert.equal(takeoffs, leg);
  assert.ok(contact?.onRunway && landing.ending && view.onGround);
  assert.deepEqual(speeds, [[16, ''], [1, 'descent']]);
  const end = events.at(-1);
  assert.deepEqual([end.leg, end.st, end.outcome, end.src, end.dst, end.depRwy, end.arrRwy],
    [leg, 'end', 'landed', origin, target, world.departureRunway.ident, landing.last.runway.split(' ')[1]]);
  assert.deepEqual([end.real, end.sim, end.km], [Math.floor(real + 1e-8), Math.floor(sim + 1e-8), Math.round(way / 100) / 10]);
  if (leg === 1) assert.ok(end.sim > end.real);
  else assert.equal(end.sim, end.real);
  assert.ok(end.km > 340 && Number.isFinite(end.sinkCms));
  await Promise.resolve();
  const gate = [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Kapıya ilerle'));
  assert.ok(gate);
  gate.click();
  lever.brake = 0;
  press('planIn'); until('vacate');
  for (const { phase } of ops.active.lane.legs) permit(phase, 'autoIn');
  until('parked');
  assert.ok(ops.active.guide.ready && view.parkingBrake);
  assert.equal(view.resets, resets);
  assert.equal(events.filter(e => e.st === 'end').length, leg);
  assert.equal(events.filter(e => e.step === 'choice' && e.outcome === 'gate').length, leg);
  assert.deepEqual([events.at(-1).real, events.at(-1).sim, events.at(-1).km], [end.real, end.sim, end.km]);
  return end;
}

prepare(1);
const end = await fly(1, from, to);
assert.ok(events.every(e => e.type === 'leg' && e.leg === 1 && e.mp === 'world' && e.ac === spec.id));
const service = events.filter(e => e.st === 'service').map(e => e.step);
assert.deepEqual(service.filter(s => !s.startsWith('cleared_')), phases);
for (const s of ['loading', 'cleared_push', 'towing', 'taxiOut', 'cleared_lineup', 'cleared_takeoff', 'vacate', 'taxiIn', 'parked'])
  assert.ok(service.includes(s), s);
const outbound = events.length;
const roundtrip = process.argv.includes('--return');
if (roundtrip) {
  press('next'); until('connect');
  press('next'); until('unload');
  assert.ok(ops.active.bags > 0);
  press('next'); until('empty');
  assert.equal(ops.active.bags, 0);
  prepare(2);
  const back = await fly(2, to, from);
  const all = events.filter(e => e.st === 'service').map(e => e.step);
  assert.deepEqual(all.filter(s => !s.startsWith('cleared_')), phases);
  assert.equal(all.filter(s => s === 'parked').length, 2);
  assert.ok(all.includes('unloading'));
  console.log('PASS World A350 return at 1× without reset', back.real, back.sim, back.km);
}
metrics.pagehide(false);
window.dispatchEvent(new Ev('pagehide'));
const signals = sent.map(({ url, options }, i) => {
  assert.ok(url.startsWith('/_e?') && options.keepalive && options.credentials === 'omit');
  const q = Object.fromEntries(new URLSearchParams(url.split('?')[1]));
  assert.equal(+q.n, i);
  return q;
});
assert.equal(new Set(signals.map(q => q.s)).size, 1);
assert.match(signals[0].s, /^[a-z0-9]{12}$/);
const old = ['open', 'fly', 'takeoff', 'land'];
if (roundtrip) old.push('takeoff', 'land');
assert.deepEqual(signals.filter(q => q.t !== 'leg').map(q => q.t), [...old, 'end']);
const recorded = signals.filter(q => q.t === 'leg');
assert.deepEqual(recorded.slice(0, outbound).map(q => q.st), events.slice(0, outbound).map(e => e.st), 'no clipped phases on the first trip');
if (roundtrip) {
  assert.equal(recorded.filter(q => q.st === 'service').length, 40);
  assert.deepEqual(recorded.filter(q => q.st !== 'service').map(q => [q.st, +q.leg]),
    events.filter(e => e.st !== 'service').map(e => [e.st, e.leg]));
} else assert.equal(recorded.length, events.length, 'no clipped phases on this route');
if (process.argv.includes('--report')) {
  // Send only gameplay fields through an anonymous pipe. Python creates its
  // own artificial receipt order, duplicate deliveries and synthetic page.
  const result = spawnSync('python3', ['-B', '-c',
    'import json, sys, test_report_legs as t; t.check_replay(json.load(sys.stdin), int(sys.argv[1]))',
    roundtrip ? '2' : '1'], {
    cwd: new URL('../tools/analytics/', import.meta.url), encoding: 'utf8',
    input: JSON.stringify(signals.map(({ s, m, v, ...q }) => q)),
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
}
ops.reset();
for (const field of fields) field.dispose();
console.log('PASS World A350 gate to stand, real readbacks, 16×, automatic descent and landing', end.real, end.sim, end.km);
