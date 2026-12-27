// node tools/geo/world/verify-network.mjs [--all]
// Offline WORLD A350 audit. --all also flies each eligible field once in each
// role, not every pairing. No browser, telemetry, source CSVs or network needed.
import assert from 'node:assert/strict';
import { constants, readFileSync, writeFileSync } from 'node:fs';
import spec from '../../../src/aircraft/a350/spec.js';
import { createWorldAirports, distanceM, runwaySuitability } from '../../../src/maps/world-airports/index.js';
import { validPoint } from '../../../src/maps/world-airports/geo.js';
import { configureWidths, precise, searchAirports } from '../../../src/maps/world/catalog.js';
import { createContinuous } from '../../../src/maps/world/continuous.js';
import { greatCircle } from '../../../src/maps/world/geo.js';
import { chooseStrip } from '../../../src/maps/world/runway.js';
import { regionalWidths } from '../../../src/maps/world/widths.js';

const root = new URL('../../../.cache/world-airports/', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const db = createWorldAirports({ baseURL: root, loadJSON: read });
const index = await db.manifest();
const adjust = regionalWidths(read('../../data/tr/airfields.json').airfields);
configureWidths(adjust);

const ids = new Set(), eligible = new Map(), origins = [];
const geometry = { precise: 0, estimated: 0, unknown: 0 };
const widths = { matched: 0, changed: 0, gained: [], lost: [] };
const byCountry = {}, byType = {}, rejected = {};
const rawCountries = new Set();
let shortestM = Infinity, narrowestM = Infinity, highestM = -Infinity;
const count = (obj, key) => { obj[key] = (obj[key] ?? 0) + 1; };
let located = 0, validated = 0, validatedFields = 0, suitableRunways = 0, rawEligible = 0;
for (const [key, size] of Object.entries(index.tiles)) {
  assert.match(key, /^\d+$/);
  const tile = read(index.revision + '/tiles/' + key + '.json');
  assert.equal(tile.length, size, key);
  for (const raw of tile) {
    assert.ok(validPoint(raw) && raw.id && !ids.has(raw.id), raw.id);
    ids.add(raw.id);
    const field = adjust(raw);
    if (field.runways.length) located++;
    geometry.unknown += field.unlocated?.length ?? 0;
    const before = validated;
    for (const [i, r] of field.runways.entries()) {
      count(geometry, r.geometry);
      if (r.widthSource) widths.matched++;
      if (r.widthM !== raw.runways[i].widthM) widths.changed++;
      if (precise(field, r)) validated++;
      if (chooseStrip({ ...field, runways: [r] }, spec).strip) suitableRunways++;
    }
    if (validated > before) validatedFields++;
    // The same whole-field selection is used for both ends of a full flight.
    // Keep the projection recheck, ranking and all metadata gates in chooseStrip.
    const { strip, reason } = chooseStrip(field, spec);
    const original = field === raw ? strip : chooseStrip(raw, spec).strip;
    if (original) {
      rawEligible++;
      rawCountries.add(field.country);
    }
    if (strip && !original) widths.gained.push(field.id);
    if (!strip && original) widths.lost.push(field.id);
    if (!strip) {
      count(rejected, reason);
      continue;
    }
    const r = field.runways.find(r => r.a === strip.origin);
    assert.ok(precise(field, r) && r.lengthSource === 'reported', field.id);
    assert.ok(strip.width >= 45 && strip.length >= 2300, field.id);
    assert.equal(runwaySuitability({ elevationM: strip.elevation, runways: [r] }, spec, 45).status, 'ok', field.id);
    shortestM = Math.min(shortestM, strip.length);
    narrowestM = Math.min(narrowestM, strip.width);
    highestM = Math.max(highestM, strip.elevation);
    assert.match(field.country, /^[A-Z]{2}$/);
    count(byCountry, field.country);
    count(byType, field.type);
    // Resolve the actual UI record too. A code collision, catalog filter or
    // missing width correction must not silently inflate reachable coverage.
    const result = (await searchAirports(field.id, db)).find(f => f.id === field.id);
    const picked = chooseStrip(result, spec).strip;
    assert.deepEqual(picked?.origin, strip.origin, field.id);
    assert.equal(picked.width, strip.width, field.id);
    assert.equal(picked.length, strip.length, field.id);
    eligible.set(field.id, result);
    origins.push(strip.origin);
  }
}
assert.equal(ids.size, index.stats.airports.kept);
assert.equal(located, index.stats.runways.airportsWithGeometry);
for (const [kind, total] of Object.entries(geometry)) assert.equal(total, index.stats.runways[kind] ?? 0, kind);

// The 12 km guard uses chosen runway origins. At 0.11 degrees of latitude
// alone the separation already exceeds 12 km, including at the date line.
let tooClosePairs = 0;
for (const [i, a] of origins.entries()) {
  for (let j = 0; j < i; j++) {
    const b = origins[j];
    if (Math.abs(a.lat - b.lat) < .11 && greatCircle(a, b).distanceM < 12000) tooClosePairs++;
  }
}

// Regression checks with real records. Check both signs of the same meridian,
// including fields across the seam, and reject a close pair and bad strips.
const nearFiji = lon => db.nearby({ lat: -16.7, lon, radiusKm: 120, limit: 100 });
const wrapped = await nearFiji(180), opposite = await nearFiji(-180);
assert.deepEqual(opposite.map(f => f.id), wrapped.map(f => f.id));
for (const [i, f] of wrapped.entries()) assert.ok(Math.abs(f.distanceM - opposite[i].distanceM) < 1e-6);
assert.ok(wrapped.some(f => f.lon < 0) && wrapped.some(f => f.lon > 0));
const ist = eligible.get('LTFM');
assert.ok(createContinuous([ist, ist]).error);
const close = ['WSSS', 'WSAP'].map(id => eligible.get(id));
assert.ok(close.every(Boolean) && createContinuous(close).error);
const selected = chooseStrip(ist, spec).strip;
const sample = ist.runways.find(r => r.a === selected.origin);
for (const edit of [{ widthM: 44.99 }, { widthM: null }, { geometry: 'estimated' }, { estimatedEnd: 'b' },
  { surface: 'GRASS' }, { lengthSource: 'endpoints' }, { aIdent: null }]) {
  const invalid = { ...ist, runways: [{ ...sample, ...edit }] };
  assert.ok(chooseStrip(invalid, spec).reason, JSON.stringify(edit));
  assert.ok(createContinuous([invalid, close[0]]).error);
  assert.ok(createContinuous([close[0], invalid]).error);
}

function checkLanding(f, to) {
  assert.equal(f.phase, 'complete', to.id + ' ' + f.result);
  assert.ok(f.arrived && f.remainingM === 0 && f.strip.field === to);
  const td = f.touchdown;
  assert.ok(td?.onRunway && td.offsetM < f.strip.width / 2 && td.stationM > 0 && td.stationM < f.strip.length);
  assert.ok(td.verticalSpeed < 0 && td.verticalSpeed > -spec.gear.maxSink);
  assert.ok(f.physical.onGround && !f.physical.crashed && f.point.speedMps < .25);
}

// Inspect the actual trajectory, including longitude discontinuities in both
// directions. The FDM integrates at 60 Hz even when sampling once per second.
function fly(from, to, expected = {}) {
  const pair = [eligible.get(from), eligible.get(to)];
  const f = createContinuous(pair);
  assert.ok(!f.error, f.error);
  assert.ok(f.physical.onGround && f.strip.field === pair[0]);
  const phases = new Set();
  let maxLat = -90, minLat = 90, east = 0, west = 0;
  while (!f.arrived && f.seconds < 86400) {
    const { phase, point, remainingM } = f;
    phases.add(phase);
    const moved = f.step(1), next = f.point;
    assert.ok(validPoint(next) && Number.isFinite(next.altitudeM + next.headingDeg));
    assert.ok(moved >= 0 && moved <= 241 && f.remainingM <= remainingM);
    assert.ok(Math.abs(distanceM(point, next) - moved) < 2, from + '–' + to + ' ' + phase);
    if (next.lon - point.lon < -180) east++;
    if (next.lon - point.lon > 180) west++;
    maxLat = Math.max(maxLat, next.lat);
    minLat = Math.min(minLat, next.lat);
  }
  checkLanding(f, pair[1]);
  const cruise = expected.short ? [] : ['cruise'];
  assert.deepEqual([...phases], ['takeoff', 'climb', ...cruise, 'descent', 'final']);
  if (expected.east) assert.deepEqual([east, west], [1, 0]);
  if (expected.west) assert.deepEqual([east, west], [0, 1]);
  if (expected.equator) assert.ok(minLat < 0 && maxLat > 0);
  if (expected.polar) assert.ok(maxLat > 85);
  return { from, to, phases: [...phases, f.phase], metres: f.metres, seconds: f.seconds,
    minLat, maxLat, eastwardWraps: east, westwardWraps: west, touchdown: f.touchdown };
}

const routes = [];
for (const args of [
  ['LTAC', 'LTBJ'], ['LTFM', 'LTBA', { short: true }], ['LTFM', 'KJFK'], ['LTFM', 'RJTT'],
  ['LTFM', 'FACT', { equator: true }], ['EGLL', 'SBGR', { equator: true }],
  ['RJTT', 'KLAX', { east: true }], ['KLAX', 'RJTT', { west: true }],
  ['YSSY', 'SCEL', { east: true }], ['OMDB', 'KSFO', { polar: true }],
  ['LTBJ', 'SLLP', { equator: true }], ['SLLP', 'LTAC', { equator: true }],
]) routes.push(fly(...args));

// Rotate the latitude-ordered list halfway around. Each field is used once
// at each end, so an isolated high or short strip cannot hide behind a hub.
function sweep() {
  const fields = [...eligible.values()].sort((a, b) => a.lat - b.lat);
  const failures = [], departures = new Set(), arrivals = new Set();
  for (const [i, from] of fields.entries()) {
    const to = fields[(i + Math.floor(fields.length / 2)) % fields.length];
    try {
      const f = createContinuous([from, to]);
      assert.ok(!f.error, f.error);
      assert.ok(f.phase === 'takeoff' && f.physical.onGround && f.strip.field === from);
      f.step(86400);
      checkLanding(f, to);
      departures.add(from.id);
      arrivals.add(to.id);
    } catch (error) {
      failures.push({ from: from.id, to: to.id, reason: error.message });
    }
  }
  return { flights: fields.length, completed: fields.length - failures.length,
    successfulDepartureAirports: departures.size, successfulArrivalAirports: arrivals.size,
    successfulBoth: fields.filter(f => departures.has(f.id) && arrivals.has(f.id)).length, failures };
}
const report = {
  revision: index.revision, source: index.provenance.source, aircraft: spec.name,
  catalog: { tiles: Object.keys(index.tiles).length, airports: ids.size, countries: Object.keys(index.countries).length,
    airportsWithGeometry: located, geometry, validatedPreciseRunways: validated, airportsWithValidatedRunways: validatedFields },
  rawEligible: { airports: rawEligible, countries: rawCountries.size }, widths,
  eligible: { airports: eligible.size, countries: Object.keys(byCountry).length, runways: suitableRunways,
    selected: { shortestM, narrowestM, highestM }, byType, byCountry, tooClosePairs },
  rejected, wrappedNearbyMatches: wrapped.length, routes,
  sweep: process.argv.includes('--all') ? sweep() : null,
};
writeFileSync(new URL('../airports-probe.json', root), JSON.stringify(report, null, 2) + '\n',
  { flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW });
console.log(spec.name, eligible.size, 'airports in', report.eligible.countries, 'country codes,',
  routes.length, 'routes, sweep:', report.sweep?.completed ?? 'skipped');
assert.deepEqual(report.sweep?.failures ?? [], []);
if (report.sweep) assert.equal(report.sweep.successfulBoth, eligible.size);
