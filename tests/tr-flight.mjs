// Any two fields by their ids in the menu: node tests/tr-flight.mjs LTCG-LCEN (Trabzon to Ercan). Without a pair: the six
// ways between İstanbul, Ankara and İzmir. GK_START=TR-AIR-SELIMIYE LTFL-LTCT begins at that start point (also in the air).
// Use GK_FINAL=LTBL-35 without a city pair to check one local landing. TR_RUNWAYS: another field table. GK_AC=b737: one aircraft.
// Full regional journeys, at 60 simulation steps/s, without waiting for wall time.
// Requires the İstanbul and Türkiye asset packs. Usage: node tests/tr-flight.mjs
// Repeat with the built Rust core: GK_FDM=wasm node tests/tr-flight.mjs
// Use the aircraft's exported wheel anchors: GK_CONTACTS=glb node tests/tr-flight.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createFixedWingModel } from './fdm.mjs';
import { Vector3 } from 'three';
import { parseSkeleton } from '../src/app/aircraft-lod.js';
import { createRoute, findRunwayEnd } from '../src/nav/route.js';
import { buildSpawns, cities, startRoute, MAP } from '../src/maps/tr.js';
import { createObstacleRaster } from '../src/world-sf/obstacle-raster.js';
import { Colliders } from '../src/world-sf/colliders.js';
import { composeQueries } from '../src/sim/world-query.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const bytes = path => readFileSync(new URL('../'+path, import.meta.url));
const data = path => JSON.parse(bytes(path));
const runways = JSON.parse(readFileSync(process.env.TR_RUNWAYS || new URL('../data/tr/runways.json', import.meta.url)));
const region = data('data/tr/region.json');
const spawns = buildSpawns(runways);
const { mirror, fly, tree } = loadRegionalTerrain();
const terrain = { tree, getHeight: fly, isWater(x, z) { fly(x, z); return mirror.isWater(x, z); } };
const airports = new Colliders();
for (const a of runways.airports) {
  const id = a.icao.toLowerCase();
  const dir = MAP.airportBases[id] || 'assets/tr/airports/';
  if (existsSync(new URL('../'+dir+id+'.json', import.meta.url))) airports.addAirport(data(dir + id + '.json'), { terrain });
}
const city = data('assets/tr/city/index.json').obstacles;
const known = new Set(city.tiles);
const active = new Map();
const urban = createObstacleRaster(active, { size: city.size, cell: city.cell, getH: fly, miss(i, j, key) {
  if (!known.has(key)) return;
  const root = MAP.assetsAt(i*city.size, j*city.size) || 'assets/tr/';
  const raw = Uint8Array.from(gunzipSync(bytes(root + 'city/' + city.dir + '/' + key + '.bin.gz'))).buffer;
  const dv = new DataView(raw), n = dv.getUint32(12, true), w = dv.getUint16(20, true);
  active.set(key, { solids: new Float32Array(raw, 24, n*3), raster: new Uint16Array(raw, 24+12*n),
    n, w, x0: i*city.size, z0: j*city.size, ground: new Float32Array(n).fill(NaN) });
} });
const world = { region, runways, terrain, ...composeQueries(terrain, [airports, urban], runways) };

// The spec contacts are for unbundled tests. The browser takes the
// positions from the exported skeleton (also on the first LOD frame).
const source = process.env.GK_CONTACTS || 'spec';
assert.ok(source === 'spec' || source === 'glb', 'GK_CONTACTS must be spec or glb');
const anchors = new Map();
async function contacts(id) {
  if (source === 'spec') return undefined;
  if (!anchors.has(id)) {
    const buf = bytes('assets/aircraft/'+id+'/'+id+'.glb');
    const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
    const root = await parseSkeleton(json, { preload() {} });
    const nodes = ['contact_nose', 'contact_main_L', 'contact_main_R'].map((name, i) => {
      const node = root.getObjectByName(name);
      assert.ok(node, id + ' missing ' + name);
      const position = root.worldToLocal(node.getWorldPosition(new Vector3()));
      assert.ok(position.toArray().every(Number.isFinite) && position.y < 0);
      return { name, kind: i ? 'main' : 'nose', position };
    });
    anchors.set(id, nodes);
  }
  return anchors.get(id);
}

async function journey(id, from, to, final = null) {
  const spec = (await import('../src/aircraft/'+id+'/spec.js')).default;
  const flight = createFixedWingModel(spec, { contacts: await contacts(id) });
  const spawn = final ? {
    x: final.x - 42000*final.dx, z: final.z - 42000*final.dz,
    altitude: final.elevation + 1740, speed: 147, heading: final.course,
  } : spawns.find(s => s.id === (process.env.GK_START || 'TR-'+from.airport+'-'+from.runway));
  if (!final) assert.ok(spawn && spawn.city === from.id && !spawn.final, 'expected a departure in '+from.id);
  const cruising = final || spawn.airborne;
  const route = createRoute();
  flight.reset(spawn, world);
  flight.setRoute(route);
  if (final) {
    route.setPosition(spawn.x, spawn.z, spawn.heading);
    route.setApproach(final, spec.category, {
      groundAt: (x, z) => world.getGroundHeight(x, z),
      obstacleAt: (x, z) => world.getObstacleHeight(x, z),
      bounds: world.region.local,
    });
  } else startRoute(route, runways, spawn, to.id, spec.category, world);
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 1, throttle: .5 };
  let rotated = false, engaged = false, airborne = false, touchdown;
  const events = [];
  let previous = -1;
  flight.on('touchdown', e => {
    if (airborne && !touchdown) touchdown = { verticalSpeed: e.verticalSpeed,
      field: world.runwayAt(flight.position.x, flight.position.z)?.airport };
  });
  if (cruising) input.brake = 0;
  flight.step(0, input, world);
  if (cruising) {
    airborne = engaged = true;
    flight.command('autopilot');
  }
  const dt = 1/60;
  assert.ok(route.approach, `no way from ${from.id} to ${to.id}`);
  const a = [flight.position.x, flight.position.z], end = findRunwayEnd(runways, `${route.approach.rw.airport} ${route.approach.rw.ident}`) || route.approach.rw;
  let t = 0, steps = 0, clear = Infinity, low, top = 0, far = 0;
  for (; t < 9000; t += dt) {
    if (!cruising && t > 9) { input.brake = 0; input.throttle = 1; }
    if (!engaged) {
      if (flight.ias >= flight.vSpeeds.vr) rotated = true;
      if (rotated) {
        const pitch = flight.onGround ? Math.min(12, flight.tailStrikeDeg-2.5) : 13;
        const stick = .12*(pitch-flight.pitch) - .12*flight.ad.q*180/Math.PI;
        input.pitch = flight.onGround && flight.pitch < pitch-1
          ? Math.min(1, input.pitch+1.8*dt) : Math.max(-1, Math.min(1, stick));
      }
      if (!flight.onGround && flight.agl > 75) {
        airborne = true;
        input.pitch = 0;
        flight.command('gear');
        flight.command('autopilot');
        engaged = true;
      }
    }
    flight.step(dt, input, world);
    const { x, z } = flight.position;
    if (++steps % 30 === 0 && Math.hypot(x-a[0], z-a[1]) > 15000 && Math.hypot(x-end.x, z-end.z) > 15000) {
      const free = flight.altitude - fly(x, z);
      if (free < clear) { clear = free; low = [Math.round(x), Math.round(z), Math.round(free)]; }
      top = Math.max(top, flight.altitude); far = Math.max(far, Math.hypot(x-a[0], z-a[1]));
    }
    if (route.active !== previous || flight.crashed || (process.env.GK_TRACE && Math.round(t*60)%7200 === 0)) {
      previous = route.active;
      events.push([Math.round(t), route.active, flight.autopilot.mode, Math.round(flight.altitude),
        Math.round(flight.ias), Math.round(flight.position.x), Math.round(flight.position.z)]);
    }
    if (flight.crashed || (touchdown && flight.groundSpeed < 1)) break;
  }
  const result = { id, from: process.env.GK_START || from.id, to: to.id, time: Math.round(t), touchdown,
    crash: flight.crashReason || undefined, speed: +flight.groundSpeed.toFixed(2),
    km: Math.round(far/1000), top: Math.round(top), lowest: low };
  const success = !flight.crashed && touchdown?.field === to.airport && flight.groundSpeed < 1 && clear > 300;
  console.log(success ? 'PASS' : 'FAIL', JSON.stringify(result));
  if (!success || process.env.GK_TRACE) console.log(JSON.stringify(events));
  flight.dispose?.();
  return success;
}

let failures = 0, runs = 0;
if (process.env.GK_FINAL) {
  assert.ok(!process.env.GK_START && !process.argv[2]);
  const end = process.env.GK_FINAL;
  const runway = findRunwayEnd(runways, end.replace('-', ' '));
  assert.ok(runway?.landing, 'unknown arrival '+end);
  for (const id of ['a320neo', 'b737']) {
    runs++;
    if (!(await journey(id, { id: 'local' }, { id: end, airport: end.split('-')[0] }, runway))) failures++;
  }
} else for (const from of cities) {
  for (const to of cities) {
    if (from === to || (process.argv[2] ? process.argv[2] !== from.id+'-'+to.id : from.minor || to.minor)) continue;
    for (const id of process.env.GK_AC ? [process.env.GK_AC] : ['a320neo', 'b737']) {
      runs++;
      if (!(await journey(id, from, to))) failures++;
    }
  }
}
assert.equal(runs, (process.argv[2] || process.env.GK_FINAL ? 2 : 12) / (process.env.GK_AC ? 2 : 1), 'expected one city pair or all six, on both airliners');
assert.equal(failures, 0, 'regional route regression');
