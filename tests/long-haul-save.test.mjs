// node tests/long-haul-save.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createRoute, findRunwayEnd } from '../src/nav/route.js';
import { checkpoint, restoreRoute, validCheckpoint, restoreCheckpoint, onMap } from '../src/flight/long-haul-save.js';
import { MAPS } from '../src/maps/index.js';

const runways = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url)));
const world = { runways, getGroundHeight: () => 4, isWater: () => false, hitTest: () => null, getObstacleHeight: () => -Infinity };
function flight() {
  const simHost = createInThreadHost({ world }), navRoute = createRoute();
  const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  view.setRoute(navRoute);
  const input = { state: { throttle: 0.32 }, setThrottle(t) { this.state.throttle = t; } };
  const state = { simHost, world, input, navRoute, view, def: { spec, id: spec.id }, readyAt: 1, paused: true,
    choice: { map: 'sf', aircraftId: spec.id, spawnId: 'AIR-CITY' }, night: true };
  const reset = () => view.reset({ x: -1500, z: -14500, heading: 0, altitude: 600, speed: 150 }, world);
  reset();
  return { state, view, simHost, navRoute, input, reset };
}

function saved(nav) {
  const { state, view, navRoute: r, simHost, input } = flight();
  view.setWeather({ windFromDeg: 280, windKt: 12, oatDevC: 4, seed: 42, clouds: { kind: 'parcali', seed: 52 } });
  view.reset({ x: -2000, z: -3000, altitude: 6096, speed: 205, heading: 0 }, world, { fuel: 6420, mass: 62420 });
  if (!nav) view.command('autopilot');
  r.add(-2000, -1000);
  r.sequence();
  const w = r.add(-2000, -26000, { alt: 6096 });
  r.setSpeed(w.id, { ias: 146 });
  r.setDefaultSpeed({ mach: 0.62 });
  r.setApproach(findRunwayEnd(runways, 'KSFO 28R'), 'airliner', { groundAt: world.getGroundHeight });
  if (nav) assert.ok(view.engageNav());
  else view.setAutopilotTargets({ heading: 358, speed: 149, altitude: 6100 });
  for (let i = 0; i < 20; i++) simHost.step(1 / 60, input.state);
  simHost.frame();
  view.failures.inject('gear', { which: 'nose', alternate: false });
  const s = checkpoint(state);
  assert.ok(s);
  return JSON.parse(JSON.stringify(s));
}

for (const nav of [true, false]) {
  const s = saved(nav), { state, view, simHost, navRoute: r, input, reset } = flight();
  assert.ok(onMap(s, MAPS.sf));
  assert.ok(!onMap({ ...s, lat: 42 }, MAPS.sf));
  s.t -= 86400000;   // yesterday: no extrapolation
  assert.equal(restoreCheckpoint(state, s, reset), true);
  assert.ok(state.paused && state.longHaulUsed);
  assert.equal(simHost.tick, 0);
  assert.deepEqual(view.position.toArray(), [s.x, s.y, s.z]);
  assert.deepEqual([...view.quaternion.toArray(), ...view.velocity.toArray(), ...view.angularVelocity.toArray()], s.motion);
  assert.equal(view.fuel, s.fuel);
  assert.equal(view.mass, s.mass);
  assert.equal(input.state.throttle, s.lever);
  assert.equal(view.pendingThrottle, null);
  assert.deepEqual(simHost.model.weatherConfig, s.weather);
  assert.deepEqual([...view.failures.active], s.failures);
  assert.equal(r.active, s.route.active);
  if (s.route.origin) assert.deepEqual(r.origin, s.route.origin);
  assert.equal(r.activeWaypoint.spd, 146);
  assert.equal(r.defaultMach, 0.62);
  assert.equal(r.approach.name, 'KSFO 28R');
  assert.ok(view.autopilot.on);
  assert.equal(view.autopilot.lnav, nav);
  if (!nav) assert.equal(view.autopilot.heading, s.ap.heading);
  assert.equal(view.autopilot.altitude, s.ap.altitude);
  assert.equal(view.autopilot.speed, s.ap.speed);
  simHost.step(1 / 60, input.state); simHost.frame();
  assert.ok(!view.crashed && view.fuel < s.fuel && view.autopilot.on);
}

const s = saved(true);
assert.ok(validCheckpoint(s));
// Only an airliner's autopilot flies the speed of a saved vector: a fighter's steps down come back without one.
for (const category of ['airliner', 'fighter']) {
  const route = createRoute();
  restoreRoute(route, { alt: 3000, spd: null, mach: null, approach: null, active: 0, finished: false, origin: null,
    user: [{ x: 0, z: -9000, alt: 1500, spd: null, mach: null, via: 'ALÇAL' }, { x: 0, z: -20000, alt: 900, spd: null, mach: null }] }, world, category);
  assert.ok(route.user[0].fixedAlt && !route.user[1].fixedAlt);
  assert.equal(route.user[0].fixedSpd, category === 'airliner');
}
for (const via of ['BEKLE', 'ALÇAL', 'DÖNÜŞ', 'ARA BACAK']) assert.ok(validCheckpoint({ ...s, route: { ...s.route, user: s.route.user.map((p) => ({ ...p, via })) } }), via);
const weather = { ...s.weather, clouds: { ...s.weather.clouds, keepClear: [{ x: 3000001, z: 0, y: 0, r: 14000 }] } };
assert.equal(validCheckpoint({ ...s, weather }), false, 'the regional cloud keep-out still uses the local bounds');
for (const bad of [{ v: 4 }, { mi: 1 }, { duel: true }, { map: '__proto__' }, { aircraft: 'uh60' }, { spawn: 'x/y' }, { fuel: -1 },
  { x: Infinity }, { y: null }, { status: 'landed' }, { ended: true }, { crashed: true }, { ditched: true },
  { motion: Array(10).fill(2) }, { weather: { windKt: -1 } }, { failures: [['tailRotor', {}]] },
  { ap: { ...s.ap, heading: NaN } }, { route: { ...s.route, active: -1 } }, { route: { ...s.route, user: Array(300).fill({}) } }]) {
  assert.ok(!validCheckpoint({ ...s, ...bad }), JSON.stringify(bad));
}
for (const bad of [{ route: { ...s.route, approach: 'XXXX 01' } }, { failures: [['hydraulic', { systems: 'A' }]] },
  { fuel: spec.mass.fuelCapacity + 1 }, { speed: 550 }, { spawn: 'NO-SUCH-START' }]) {
  const { state, view, reset, navRoute } = flight();
  assert.equal(restoreCheckpoint(state, { ...s, ...bad }, reset), false);
  assert.equal(view.altitude, 600);
  assert.ok(!view.autopilot.on && !view.failures.active.size && !navRoute.length && state.paused);
  assert.ok(!state.simHost.model.weatherConfig);
}
const g = flight();
g.state.paused = false;
assert.equal(restoreCheckpoint(g.state, s, g.reset), false);
for (const prop of ['crashed', 'ditched', 'onGround']) {
  g.view[prop] = true;
  assert.equal(checkpoint(g.state), null);
  g.view[prop] = false;
}
console.log('PASS long-haul checkpoint, NAV / HDG, failures, weather, rejection and rollback', FDM);
