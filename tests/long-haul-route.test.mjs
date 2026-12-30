// A level eastbound leg on the Türkiye grid, a night away, then a waypoint commanding descent.
// node tests/long-haul-route.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createRoute } from '../src/nav/route.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createCruise } from '../src/flight/long-haul.js';
import { checkpoint, restoreCheckpoint } from '../src/flight/long-haul-save.js';
import { mapHooks, loadMap, useMap } from '../src/maps/index.js';

Object.assign(mapHooks, { AIRPORTS: {}, AIRPORT_ORDER: [], BRIDGES: [], TIPS: [], TOUCH_TIPS: [], TOWERS: {}, setNavData() {} });
const { runways, map } = await loadMap('tr', { loadJSON: async (path) => JSON.parse(readFileSync(new URL('../' + path, import.meta.url))) });
useMap('tr');
const world = { runways, region: map.region, playable: true, terrain: { levelAt: () => 5 }, getGroundHeight: () => 800, isWater: () => false, hitTest: () => null };
function flight() {
  const simHost = createInThreadHost({ world }), navRoute = createRoute();
  const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 21 }));
  view.setRoute(navRoute);
  const input = { state: { pitch: 0, yaw: 0, roll: 0, brake: 0 }, setThrottle(t) { this.state.throttle = t; } };
  const state = { simHost, view, navRoute, input, world, def: { id: spec.id, spec }, readyAt: 1,
    choice: { map: 'tr', spawnId: 'TR-AIR-ANK', aircraftId: spec.id } };
  const c = createCruise(state, () => {});
  c.elapsed = 1 / 30;
  return { state, view, navRoute, c, frame: () => { c.advance(1 / 30, input.state); simHost.frame(); } };
}

const a = flight(), x = 345000, z = 110000;
a.view.reset({ x, z, altitude: 6096, speed: 200, heading: Math.PI / 2 }, world);
a.state.input.setThrottle(a.view.throttle);
a.navRoute.setDefaultSpeed({ ias: a.view.ias });
a.navRoute.add(x + 14000, z, { alt: 6096 });
a.navRoute.add(x + 52000, z, { alt: 3000 });
a.view.setRoute(a.navRoute);
assert.ok(a.view.engageNav());
assert.ok(a.c.select(16), a.c.limit());
for (let i = 0; i < 60 && a.state.cruise; i++) a.frame();
assert.equal(a.c.clock.rate, 16, a.c.clock.reason);
const s = checkpoint(a.state);
assert.ok(s && s.ap.lnav && s.map === 'tr' && s.lat > 38 && s.lon > 32);
assert.ok(s.x > x + 6000);
const b = flight();
b.state.paused = true;
assert.ok(restoreCheckpoint(b.state, JSON.parse(JSON.stringify(s)), () => assert.fail('unexpected rollback')));
assert.equal(b.state.simHost.tick, 0);
assert.equal(b.view.fuel, a.view.fuel);
assert.equal(b.navRoute.activeWaypoint.alt, 6096);
assert.equal(b.navRoute.origin.x, a.navRoute.origin.x);
assert.equal(b.c.clock.rate, 1);
b.state.paused = false;
assert.ok(b.c.select(16), b.c.limit());
for (let i = 0; i < 100 && b.state.cruise; i++) b.frame();
assert.equal(b.c.clock.rate, 1);
assert.equal(b.c.clock.reason, 'descent');
assert.equal(b.navRoute.activeWaypoint.alt, 3000);
assert.ok(b.view.autopilot.on && b.view.autopilot.lnav && Math.abs(b.view.verticalSpeed) < 1.5);
console.log('PASS Türkiye 16× NAV, paused restore and cutoff at descent waypoint', FDM);
