// Every runway end of the Türkiye map: a landing by the autopilot from beyond the approach fix, and a take-off from the
// start point; from every field also a helicopter lifting off. Real flight models, 60 steps a second, on the shipped
// ground with the airports' and the city's obstacles. A long run (221 ends): the work is shared out over processes.
//   node tests/tr-fields.mjs [--jobs 6] [LTAI LTBS …]      needs the İstanbul and Türkiye asset packs; ALL=1 lists every flight
// Aircraft: the A320 from 2300 m of runway, the F-16 from 1800 m, the UH-60 below.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createFixedWingModel, createHelicopterModel } from './fdm.mjs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { buildApproach, createRoute, NM } from '../src/nav/route.js';
import { MAP } from '../src/maps/tr.js';
import { closeEnds } from '../src/maps/tr-fields.js';
import { createObstacleRaster } from '../src/world-sf/obstacle-raster.js';
import { Colliders } from '../src/world-sf/colliders.js';
import { composeQueries } from '../src/sim/world-query.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const bytes = path => readFileSync(new URL('../' + path, import.meta.url)), data = path => JSON.parse(bytes(path));
const has = path => existsSync(new URL('../' + path, import.meta.url));
if (!has('assets/tr/terrain/index.json')) { console.log('SKIP tr-fields: no terrain'); process.exit(0); }
const args = process.argv.slice(2), option = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args.splice(i, 2)[1]; };
const jobs = +option('--jobs', 1), [part, parts] = option('--part', '0/1').split('/').map(Number);
const only = new Set(args.map(a => a.toUpperCase()));
const runways = data('data/tr/runways.json'), fields = runways.airports.filter(a => !only.size || only.has(a.icao));
assert.ok(fields.length, 'no such field');

const kind = length => length >= 2300 ? 'a320neo' : length >= 1800 ? 'f16' : 'uh60';
closeEnds(runways);                                                 // as the game does: no landing over a hill (tr-starts.js)
/** Every flight of a run: [aircraft, what, field, runway end]. */
const all = runwayEnds(runways), work = [];
for (const a of fields) {
  const ends = a.runways.flatMap(r => r.ends.map(p => [all.find(e => e.airport === a.icao && e.ident === p.ident), r]));
  work.push(['uh60', 'lift', a.icao, ends[0][0]]);
  for (const [e, r] of ends) {
    assert.ok(e, a.icao + ' has every end');
    const id = kind(r.length);
    if (e.landing !== false) work.push([id, 'land', a.icao, e]);
    if (id !== 'uh60') work.push([id, 'leave', a.icao, e]);
  }
}

if (jobs > 1) {
  const self = fileURLToPath(import.meta.url), rows = [];
  const codes = await Promise.all(Array.from({ length: jobs }, (_, k) => new Promise(done => {
    const child = spawn(process.execPath, [self, '--part', k + '/' + jobs, ...only], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.on('close', code => { rows.push(...text.split('\n').filter(l => /^(PASS|FAIL) \{/.test(l))); done(code); });
  })));
  const failed = rows.filter(l => l.startsWith('FAIL'));
  for (const l of process.env.ALL ? rows : failed) console.log(l);
  assert.equal(rows.length, work.length, 'a flight has not reported');
  assert.ok(!failed.length && codes.every(c => c === 0), `${failed.length} of ${rows.length} flights failed`);
  const closed = all.filter(e => fields.some(a => a.icao === e.airport) && e.landing === false).map(e => e.name);
  console.log(`PASS tr-fields: ${rows.length} landings, take-offs and helicopter starts on ${fields.length} fields; for take-off only: ${closed.join(', ') || 'none'}`);
  process.exit(0);
}

const { mirror, fly, tree } = loadRegionalTerrain();
const terrain = { tree, getHeight: fly, isWater(x, z) { fly(x, z); return mirror.isWater(x, z); } };
const airports = new Colliders();
for (const a of fields) {
  const file = (MAP.airportBases[a.icao.toLowerCase()] || 'assets/tr/airports/') + a.icao.toLowerCase() + '.json';
  if (has(file)) airports.addAirport(data(file), { terrain });
}
const city = data('assets/tr/city/index.json').obstacles, known = new Set(city.tiles), active = new Map();
const urban = createObstacleRaster(active, { size: city.size, cell: city.cell, getH: fly, miss(i, j, key) {
  if (!known.has(key)) return;
  const root = MAP.assetsAt(i * city.size, j * city.size) || 'assets/tr/';
  const raw = Uint8Array.from(gunzipSync(bytes(root + 'city/' + city.dir + '/' + key + '.bin.gz'))).buffer;
  const dv = new DataView(raw), n = dv.getUint32(12, true), w = dv.getUint16(20, true);
  active.set(key, { solids: new Float32Array(raw, 24, n * 3), raster: new Uint16Array(raw, 24 + 12 * n), n, w, x0: i * city.size, z0: j * city.size, ground: new Float32Array(n).fill(NaN) });
} });
const world = { region: data('data/tr/region.json'), runways, terrain, ...composeQueries(terrain, [airports, urban], runways) };
const env = { groundAt: (x, z) => world.getGroundHeight(x, z), obstacleAt: (x, z) => world.getObstacleHeight(x, z), bounds: world.region.local };
const specs = {};
for (const id of ['a320neo', 'f16', 'uh60']) specs[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const DT = 1 / 60, top = (x, z) => Math.max(fly(x, z), world.getObstacleHeight(x, z));

/** Along and beside the runway from the threshold of `e` (m). */
const along = (e, p) => (p.x - e.x) * e.dx + (p.z - e.z) * e.dz, beside = (e, p) => Math.abs((p.x - e.x) * e.dz - (p.z - e.z) * e.dx);

function land(id, e) {
  const spec = specs[id], heli = spec.category === 'helicopter', route = createRoute();
  const flight = heli ? createHelicopterModel(spec) : createFixedWingModel(spec);
  // straight in, up to 3 NM (helicopter: 1 km) behind the first fix, where the ground lies below its height
  const far = { x: e.x - 60 * NM * e.dx, z: e.z - 60 * NM * e.dz, track: e.course };
  const first = buildApproach(e, spec.category, far, env)[0];
  let back = heli ? 1000 : 3 * NM;
  for (let d = 0; d <= back; d += 200) if (top(first.x - d * e.dx, first.z - d * e.dz) > first.alt - 120) back = Math.max(0, d - 600);
  const start = { x: first.x - back * e.dx, z: first.z - back * e.dz, heading: e.course, speed: heli ? 40 : id === 'f16' ? 150 : 128 };
  start.altitude = first.alt;
  flight.reset(start, world);
  flight.setRoute(route);
  route.setPosition(start.x, start.z, start.heading);
  route.setApproach(e, spec.category, env);
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
  let touch, t = 0, hover = 0, lever = 0;
  flight.on('touchdown', v => { touch ||= { sink: +v.verticalSpeed.toFixed(2), at: Math.round(along(e, flight.position)) }; });
  flight.step(0, input, world);
  flight.command(heli ? 'nav' : 'autopilot');
  for (; t < 900 && !flight.crashed; t += DT) {
    const pace = Math.hypot(flight.velocity.x, flight.velocity.z);
    if (heli && !hover && flight.agl < 12 && pace < 1) { hover = t; flight.command('autopilot'); lever = flight.collective; }
    if (hover) {                                                  // from the hover: down at 0.8 m/s, on the ground the lever goes down
      const slow = -.8 - flight.verticalSpeed;
      lever = Math.max(0, Math.min(1, lever + (touch ? -.3 : .03 * slow) * DT));
      input.throttle = touch ? lever : Math.max(0, Math.min(1, lever + .03 * slow));
    }
    flight.step(DT, input, world);
    if (touch && flight.onGround && pace < (heli ? .5 : 1)) break;
  }
  const stop = [Math.round(along(e, flight.position)), +beside(e, flight.position).toFixed(1)];
  const ok = !flight.crashed && !!touch && t < 900 && stop[0] > -60 && stop[0] <= e.length - (e.displaced || 0) && stop[1] < e.width / 2 - 4 && Math.abs(touch.sink) < 4;
  flight.dispose?.();
  return { ok, touch, stop, crash: flight.crashReason || undefined, time: Math.round(t), from: +((along(e, start)) / -1000).toFixed(1) };
}

function leave(id, e) {
  const spec = specs[id], flight = createFixedWingModel(spec), h = e.course;
  const s = e.start || e;                                           // the pavement's end, not a displaced threshold
  flight.reset({ x: s.x + Math.sin(h) * 55, z: s.z - Math.cos(h) * 55, heading: h }, world);
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 1, throttle: 0 };
  let t = 0, rotated = false, off, low = Infinity, before = flight.pitch;
  for (; t < 150 && !flight.crashed; t += DT) {
    input.throttle = 1; input.brake = t < 4 ? 1 : 0;
    if (flight.ias >= flight.vSpeeds.vr) rotated = true;
    if (rotated) {
      const pitch = flight.onGround ? Math.min(12, flight.tailStrikeDeg - 2.5) : id === 'f16' ? 15 : 13;
      const stick = .12 * (pitch - flight.pitch) - .12 * (flight.pitch - before) / DT;      // (the rate from what both engines show)
      input.pitch = flight.onGround && flight.pitch < pitch - 1 ? Math.min(1, input.pitch + 1.8 * DT) : Math.max(-1, Math.min(1, stick));
      input.roll = flight.onGround ? 0 : Math.max(-.4, Math.min(.4, -.03 * flight.roll));
    }
    before = flight.pitch;
    flight.step(DT, input, world);
    if (!flight.onGround && off === undefined && flight.agl > 1) { off = Math.round(along(e, flight.position)); flight.command('gear'); }
    if (off !== undefined && along(e, flight.position) > e.length + 300) low = Math.min(low, flight.position.y - top(flight.position.x, flight.position.z));
    if (off !== undefined && flight.agl > 450) break;
  }
  const ok = !flight.crashed && off !== undefined && off < e.length + 60 && flight.agl > 450;
  flight.dispose?.();
  return { ok, off, clear: Number.isFinite(low) ? Math.round(low) : undefined, crash: flight.crashReason || undefined, time: Math.round(t) };
}

function lift(e) {
  const flight = createHelicopterModel(specs.uh60), h = e.course, input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 0 };
  flight.reset({ x: e.x + Math.sin(h) * 55, z: e.z - Math.cos(h) * 55, heading: h }, world);
  const tilt = Math.max(Math.abs(flight.pitch), Math.abs(flight.roll));
  let t = 0;
  for (; t < 40 && !flight.crashed && flight.agl < 15; t += DT) { input.throttle = Math.min(1, t * .12); flight.step(DT, input, world); }
  const ok = !flight.crashed && flight.agl >= 15 && tilt < 8;
  flight.dispose?.();
  return { ok, time: Math.round(t), tilt: +tilt.toFixed(1), crash: flight.crashReason || undefined };
}

let failures = 0, n = 0;
const report = (ok, row) => { console.log(ok ? 'PASS' : 'FAIL', JSON.stringify(row)); if (!ok) failures++; };
for (const [id, what, icao, e] of work) {
  if (n++ % parts !== part) continue;
  const { ok, ...rest } = what === 'land' ? land(id, e) : what === 'leave' ? leave(id, e) : lift(e);
  report(ok, { field: icao, end: e.ident, what, id, ...rest });
}
assert.equal(failures, 0, 'fields that cannot be used');
