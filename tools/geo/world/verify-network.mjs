// node tools/geo/world/verify-network.mjs [--catalog-only | --all]
// Offline WORLD A350 audit. --all also flies each eligible field in each role,
// all 12–48 km pairs and the most distant pair. No browser or network needed.
import assert from 'node:assert/strict';
import { constants, readFileSync, writeFileSync } from 'node:fs';
import spec from '../../../src/aircraft/a350/spec.js';
import { createWorldAirports, distanceM, runwaySuitability } from '../../../src/maps/world-airports/index.js';
import { validPoint } from '../../../src/maps/world-airports/geo.js';
import { configureWidths, precise, searchAirports } from '../../../src/maps/world/catalog.js';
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
const rawGeometry = { ...geometry };
const widths = { matched: 0, changed: 0, gained: [], lost: [] };
const aip = { fields: 0, gained: [], lost: [] };
const byCountry = {}, byType = {}, rejected = {};
const rawCountries = new Set();
let shortestM = Infinity, narrowestM = Infinity, highestM = -Infinity;
const count = (obj, key) => { obj[key] = (obj[key] ?? 0) + 1; };
let rawLocated = 0, located = 0, validated = 0, validatedFields = 0, suitableRunways = 0, rawEligible = 0;
for (const [key, size] of Object.entries(index.tiles)) {
  assert.match(key, /^\d+$/);
  const tile = read(index.revision + '/tiles/' + key + '.json');
  assert.equal(tile.length, size, key);
  for (const raw of tile) {
    assert.ok(validPoint(raw) && raw.id && !ids.has(raw.id), raw.id);
    ids.add(raw.id);
    // The manifest accounts for the raw CSVs. Compare width-only and
    // reviewed AD 2 coverage separately, with the actual indexed owner.
    if (raw.runways.length) rawLocated++;
    rawGeometry.unknown += raw.unlocated?.length ?? 0;
    for (const r of raw.runways) count(rawGeometry, r.geometry);
    const baseline = adjust(raw);
    const field = raw.country === 'TR' ? adjust(await db.get(raw.id)) : baseline;
    if (field.provenance?.catalog) aip.fields++;
    for (const [i, r] of baseline.runways.entries()) {
      if (r.widthSource) widths.matched++;
      if (r.widthM !== raw.runways[i].widthM) widths.changed++;
    }
    if (field.runways.length) located++;
    geometry.unknown += field.unlocated?.length ?? 0;
    const before = validated;
    for (const r of field.runways) {
      count(geometry, r.geometry);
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
    const widthOnly = baseline === raw ? original : chooseStrip(baseline, spec).strip;
    if (widthOnly && !original) widths.gained.push(field.id);
    if (!widthOnly && original) widths.lost.push(field.id);
    if (strip && !widthOnly) aip.gained.push(field.id);
    if (!strip && widthOnly) aip.lost.push(field.id);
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
    assert.deepEqual(picked?.origin, { lat: strip.origin.lat, lon: strip.origin.lon }, field.id);
    assert.deepEqual(picked.ends, strip.ends, field.id);
    assert.equal(picked.elevation, strip.elevation, field.id);
    assert.equal(picked.width, strip.width, field.id);
    assert.equal(picked.length, strip.length, field.id);
    eligible.set(field.id, result);
    origins.push(strip.origin);
  }
}
assert.equal(ids.size, index.stats.airports.kept);
assert.equal(rawLocated, index.stats.runways.airportsWithGeometry);
for (const [kind, total] of Object.entries(rawGeometry)) assert.equal(total, index.stats.runways[kind] ?? 0, kind);

// Pure catalogue audit. No simulation, route sweep or report file.
if (process.argv.includes('--catalog-only')) {
  console.log('PASS', ids.size, 'fields,', eligible.size, 'A350 selections');
  console.log({ located, geometry, validated, validatedFields, suitableRunways, rawEligible, widths, aip });
  process.exit(0);
}

const { createContinuous } = await import('../../../src/maps/world/continuous.js');
// Use the selected thresholds, as in createContinuous. The later short-sector
// decision uses the liftoff position, so these are distance bins only.
const fields = [...eligible.values()], shortPairs = [];
let tooClosePairs = 0;
let longest = { metres: 0 };
for (const [i, a] of origins.entries()) {
  for (let j = 0; j < i; j++) {
    const b = origins[j];
    const metres = distanceM(a, b);
    if (metres > longest.metres) longest = { from: fields[i].id, to: fields[j].id, metres };
    if (metres >= 48000) continue;
    const pair = [fields[i], fields[j]];
    if (greatCircle(a, b).distanceM < 12000) {
      assert.ok(createContinuous(pair).error && createContinuous([pair[1], pair[0]]).error);
      tooClosePairs++;
    } else shortPairs.push(pair);
  }
}

// Regression checks with real records. Check both signs of the same meridian,
// including fields across the seam, and reject duplicate IDs and bad strips.
const nearFiji = lon => db.nearby({ lat: -16.7, lon, radiusKm: 120, limit: 100 });
const wrapped = await nearFiji(180), opposite = await nearFiji(-180);
assert.deepEqual(opposite.map(f => f.id), wrapped.map(f => f.id));
for (const [i, f] of wrapped.entries()) assert.ok(Math.abs(f.distanceM - opposite[i].distanceM) < 1e-6);
assert.ok(wrapped.some(f => f.lon < 0) && wrapped.some(f => f.lon > 0));
const ist = eligible.get('LTFM');
assert.ok(createContinuous([ist, ist]).error);
const other = eligible.get('KJFK');
const selected = chooseStrip(ist, spec).strip;
const sample = ist.runways.find(r => r.a === selected.origin);
for (const edit of [{ widthM: 44.99 }, { widthM: null }, { geometry: 'estimated' }, { estimatedEnd: 'b' },
  { surface: 'GRASS' }, { lengthSource: 'endpoints' }, { aIdent: null }]) {
  const invalid = { ...ist, runways: [{ ...sample, ...edit }] };
  assert.ok(chooseStrip(invalid, spec).reason, JSON.stringify(edit));
  assert.ok(createContinuous([invalid, other]).error);
  assert.ok(createContinuous([other, invalid]).error);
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
  const sorted = [...fields].sort((a, b) => a.lat - b.lat);
  const failures = [], departures = new Set(), arrivals = new Set();
  function run(from, to) {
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
  for (const [i, from] of sorted.entries()) run(from, sorted[(i + Math.floor(sorted.length / 2)) % sorted.length]);
  for (const [a, b] of shortPairs) {
    run(a, b);
    run(b, a);
  }
  run(eligible.get(longest.from), eligible.get(longest.to));
  run(eligible.get(longest.to), eligible.get(longest.from));
  const flights = fields.length + 2 * shortPairs.length + 2;
  return { flights, completed: flights - failures.length, coverageFlights: fields.length,
    shortFlights: shortPairs.length * 2, longestFlights: 2,
    successfulDepartureAirports: departures.size, successfulArrivalAirports: arrivals.size,
    successfulBoth: fields.filter(f => departures.has(f.id) && arrivals.has(f.id)).length, failures };
}
const report = {
  revision: index.revision, source: index.provenance.source, aircraft: spec.name,
  catalog: { tiles: Object.keys(index.tiles).length, airports: ids.size, countries: Object.keys(index.countries).length,
    airportsWithGeometry: located, geometry, validatedPreciseRunways: validated, airportsWithValidatedRunways: validatedFields },
  rawEligible: { airports: rawEligible, countries: rawCountries.size }, widths, aip,
  eligible: { airports: eligible.size, countries: Object.keys(byCountry).length, runways: suitableRunways,
    selected: { shortestM, narrowestM, highestM }, byType, byCountry, tooClosePairs,
    pairs12To48Km: shortPairs.length, longestPair: longest },
  rejected, wrappedNearbyMatches: wrapped.length, routes,
  sweep: process.argv.includes('--all') ? sweep() : null,
};
writeFileSync(new URL('../airports-probe.json', root), JSON.stringify(report, null, 2) + '\n',
  { flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW });
console.log(spec.name, eligible.size, 'airports in', report.eligible.countries, 'country codes,',
  routes.length, 'routes, sweep:', report.sweep?.completed ?? 'skipped');
assert.deepEqual(report.sweep?.failures ?? [], []);
if (report.sweep) assert.equal(report.sweep.successfulBoth, eligible.size);
