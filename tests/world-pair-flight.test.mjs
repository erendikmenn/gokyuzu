// Runway-to-runway autopilot regression in the real JS or WASM flight model.
// node tests/world-pair-flight.test.mjs [--snapshot]
// --snapshot adds intercontinental routes and requires .cache/world-airports.
// Airport endpoints and gate dispatch are real. This isolates guidance on a
// smooth height profile. Use tools/qa/world-pair.mjs for the live terrain and UI.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a350/spec.js';
import { createRoute } from '../src/nav/route.js';
import { flightLimit } from '../src/flight/long-haul.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { primaryRegion, regionCatalog } from '../src/maps/world/region-grid.js';
import { plannedDeparture } from '../src/maps/world/plan-gate.js';
import { routeLoad, startWorldRoute } from '../src/maps/world/game-route.js';

globalThis.window = globalThis;
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null }, configurable: true });
const { worldAnchor } = await import('../src/maps/world/game-map.js');
const loadJSON = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const packs = regionCatalog({ loadJSON });
const snapshot = process.argv.includes('--snapshot');
const db = snapshot && createWorldAirports({ baseURL: '.cache/world-airports', loadJSON });

async function field(id) {
  if (db) return packs.align(await db.get(id));
  // Checked-in regional data keeps the default CI run offline.
  const { runways, grid } = await packs.read(primaryRegion(id));
  const airport = runways.airports.find(a => a.icao === id);
  const { x, z } = airport.center;
  return packs.align({ id, icao: id, ...grid.point(x, z), runways: [] });
}

async function fly(from, to, ident) {
  const { runways, spawns } = worldAnchor(await field(from), await field(to));
  const [origin, target] = runways.airports;
  const departure = ident ? origin.runways.flatMap(r => r.ends).find(e => e.ident === ident) : plannedDeparture(origin, spec.id);
  assert.ok(departure, from + ' departure');
  const start = spawns.find(s => s.id === 'WORLD-' + from + '-' + departure.ident);
  const gate = spawns.find(s => s.gate);
  assert.ok(start && gate, from + ' starts');
  const route = createRoute();
  const world = { runways, departureRunway: { ...departure, heading: start.heading },
    isWater: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
  startWorldRoute(route, runways, gate, to, spec.category, world, spec.id);
  const end = route.approach?.rw;
  assert.equal(end?.airport, to, from + ' arrival');
  const first = route.waypoints[0];
  const turn = Math.atan2(first.x - departure.x, departure.z - first.z) - start.heading;
  assert.ok(Math.cos(turn) > .99999, 'climb on runway heading');
  const name = from + ' ' + departure.ident + ' → ' + end.name;

  const span = Math.hypot(origin.center.x - target.center.x, origin.center.z - target.center.z);
  assert.ok(span > 14000);
  world.getGroundHeight = (x, z) => {
    const distance = airport => Math.max(0, Math.hypot(x - airport.center.x, z - airport.center.z) - 7000);
    const d = distance(origin), t = d / (d + distance(target));
    return (1 - t) * departure.elevation + t * end.elevation;
  };
  const along = (x, z) => (x - end.x) * end.dx + (z - end.z) * end.dz;
  const across = (x, z) => Math.abs((x - end.x) * end.dz - (z - end.z) * end.dx);
  const strip = origin.runways.find(r => r.ends.some(e => e.ident === departure.ident));
  world.isOnRunway = (x, z) => {
    const dx = x - departure.x, dz = z - departure.z;
    const a = dx * Math.sin(start.heading) - dz * Math.cos(start.heading);
    const b = Math.abs(dx * Math.cos(start.heading) + dz * Math.sin(start.heading));
    return (a >= 0 && a <= strip.length && b <= strip.width / 2) ||
      (along(x, z) >= 0 && along(x, z) <= end.length && across(x, z) <= end.width / 2);
  };
  const f = createFixedWingModel(spec, { failureSeed: 123 });
  const dt = 1 / 30, input = { pitch: 0, roll: 0, yaw: 0, brake: 1, throttle: 0 };
  let engaged = false, touchdown, maxBank = 0, maxError = 0, cruise = 0;
  try {
    f.setRoute(route);
    f.reset(start, world, routeLoad(spec, runways, start));
    f.setAssist(true);
    f.on('touchdown', () => {
      if (!engaged || touchdown) return;
      const { x, z } = f.position;
      touchdown = { along: along(x, z), lateral: across(x, z), sink: -f.verticalSpeed };
    });
    for (let t = 0; t < 1800 + span / 140; t += dt) {
      if (t >= 2) { input.brake = 0; input.throttle = 1; }
      if (!engaged) {
        if (!f.onGround && f.agl > 12) input.pitch = 0;
        else if (f.ias >= f.vSpeeds.vr) input.pitch = Math.min(1, input.pitch + 1.8 * dt);
        if (!f.onGround && f.agl > 16 && f.gearHandleDown) f.command('gear');
        if (!f.onGround && f.agl > 120) { f.command('autopilot'); engaged = true; }
      }
      f.step(dt, input, world);
      if (f.crashed || (engaged && !f.autopilot.on)) break;
      maxBank = Math.max(maxBank, Math.abs(f.roll));
      maxError = Math.max(maxError, Math.abs(f.nav?.xtk ?? 0));
      if (!flightLimit(f)) cruise += dt;
    }
    assert.ok(!f.crashed && !f.ditched, name + ' ' + f.crashReason);
    assert.ok(touchdown && f.onGround && f.groundSpeed <= 10.1, name + ' touchdown and rollout');
    assert.ok(touchdown.along > 0 && touchdown.along < end.length / 2, name + ' threshold');
    assert.ok(touchdown.lateral < 6 && touchdown.sink < 4, name + ' stabilized touchdown');
    assert.ok(maxBank < 30 && maxError < 1000, name + ' route tracking');
    if (span > 200000) assert.ok(cruise > 15, name + ' speed-up eligibility');
    console.log('PASS', FDM, name, 'touchdown m', Math.round(touchdown.along), 'bank °', maxBank.toFixed(1),
      'peak XTK m', Math.round(maxError), 'eligible s', Math.floor(cruise));
  } finally { f.dispose?.(); }
}

const regional = 'LTFM/LTFJ/36 LTFM/LTFJ/17L KSFO/KOAK/01R KOAK/KSFO';
const worldwide = [
  'EGLL/LFPG LFPG/EGLL EGLL/LFPG/27R EGLL/LFPG/27L LFPG/LFPO LFPO/LFPG',
  'LTFM/LTAC/36 LTAC/LTFM LTFM/LTBA/36 LTFM/LTBS/36 LTBS/LTFM LTFM/LTAI/36 LTAI/LTFM',
  'KSFO/KLAX/01R KLAX/KSFO KOAK/KSFO/12 KJFK/KBOS KBOS/KJFK KJFK/KEWR KEWR/KJFK',
  'RJTT/RJAA RJAA/RJTT YSSY/YMML YMML/YSSY SBGR/SBGL SBGL/SBGR OMDB/OTHH OTHH/OMDB',
  'VHHH/RCTP RCTP/VHHH KSEA/CYVR CYVR/KSEA LFPG/EHAM EHAM/LFPG LTFM/LFPG/36',
  'FAOR/FACT FACT/FAOR HECA/OMDB WMKK/WSSS LTFM/LTAN/36',
  'KJFK/KSFO KSFO/KJFK/01R RJTT/KSFO KSFO/RJTT/01R LTFM/KJFK/36 LTFM/KSFO/36',
].join(' ');
const pairs = snapshot ? regional + ' ' + worldwide : regional;
for (const pair of pairs.split(' ')) await fly(...pair.split('/'));
