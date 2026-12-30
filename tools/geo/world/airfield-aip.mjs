// node tools/geo/world/airfield-aip.mjs [--check]
// Compile the reviewed Türkiye rows, never the projected game coordinates.
// See README.md before changing either release or the operating restrictions.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { localFrame } from '../../../src/maps/world/geo.js';
import { RAD, distanceM, validPoint } from '../../../src/maps/world-airports/geo.js';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const json = path => JSON.parse(read(path));
const directory = '.cache/world-airports/';
const index = json(directory + 'manifest.json');
const local = read('data/tr/airfields.json');
assert.equal(index.revision, 'f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067');
assert.equal(createHash('sha256').update(local).digest('hex'),
  '14514787edf7f0cb1452705eaaef9dea00ee2b2f3020b61dfcfb4e99ed32c137');

// Native İstanbul has its own survey. LTBK has no published positions and
// LTBX uses OSM in place of the printed positions (tr/airfields_table.py).
const skip = new Set(['LTFM', 'LTBA', 'LTFJ', 'LTBK', 'LTBX']);
// DHMİ AD 2.12/13 remarks: normally taxi only, spare, or helicopter
// operations. LTFN AD 2.20 restricts 13/31 to exceptional landings.
const restricted = {
  LTAO: '04R/22L', LTAT: '03L/21R', LTBJ: '16R/34L', LTBR: '07R/25L',
  LTCA: '07L/25R', LTCC: '16R/34L', LTCF: '06L/24R', LTCK: '11R/29L',
  LTDB: '03L/21R', LTFE: '10R/28L', LTFN: '13/31',
};
// Physical ends in airfields.json already include the displaced pavement.
// Keep the actual AD 2.12 landing marks (lat, lon, MSL m) separately.
const thresholds = {
  'LTAJ-10': [36.9513028, 37.463475, 701.6],
  'LTBV-24': [37.1424833, 27.6758833, 61.57], // OSM way 500446012 confirms which end
  'LTCN-25': [37.5407583, 36.9627972, 521],
  'LTFD-23': [39.5587472, 27.021425, 14.3],
};
// AD 2.13 exceptions to full-length operation. LTBV publishes no
// declared distances, so do not infer one from its threshold offset.
const landing = { 'LTAJ-10': 2870, 'LTCN-25': 2000, 'LTFD-23': 2700 };
const surface = { asphalt: 'ASP', concrete: 'CON', composite: 'PEM' };
const land = new Set(['small_airport', 'medium_airport', 'large_airport']);
const airports = new Map();
for (const key of index.countries.TR) {
  for (const f of json(directory + index.revision + '/tiles/' + key + '.json')) {
    if (f.country !== 'TR') continue;
    assert.ok(!airports.has(f.id), f.id);
    airports.set(f.id, f);
  }
}

function end(field, e, other, length) {
  const label = field.id + '-' + e.ident;
  assert.ok(validPoint(e) && distanceM(field, e) < 4000 && Number.isFinite(e.elevation), label);
  const frame = localFrame(e);
  const { x, z } = frame.toLocal(other);
  assert.ok(Math.abs(Math.hypot(x, z) - length) < 15, label + ' length');
  const heading = (Math.atan2(x, -z) / RAD + 360) % 360;
  assert.ok(Math.abs(heading - e.bearing) < .01, label + ' heading');
  const point = { lat: e.lat, lon: e.lon, elevationM: e.elevation, headingDeg: e.bearing };
  if (e.displaced) {
    const [lat, lon, elevationM] = thresholds[label];
    const mark = frame.toLocal({ lat, lon });
    assert.ok(Math.abs(Math.hypot(mark.x, mark.z) - e.displaced) < .1, label);
    assert.ok(Math.abs(mark.x * z - mark.z * x) / length < .1, label);
    assert.ok(mark.x * x + mark.z * z > 0 && e.displaced < length, label);
    point.displacedM = e.displaced;
    point.threshold = { lat, lon, elevationM };
    if (landing[label]) {
      assert.equal(length - e.displaced, landing[label], label);
      point.ldaM = landing[label];
    }
  }
  return point;
}

function strip(field, icao, r) {
  const [a, b] = r.ends;
  const label = icao + '-' + r.id;
  assert.equal(r.id, a.ident + '/' + b.ident);
  assert.match(a.ident, /^(0[1-9]|1[0-8])[LCR]?$/);
  const side = { L: 'R', R: 'L', C: 'C', '': '' }[a.ident.slice(2)];
  assert.equal(b.ident, (Number(a.ident.slice(0, 2)) + 18) + side, label);
  assert.ok(r.width > 0 && r.width <= 100 && r.length > r.width && surface[r.surface], label);
  // Reuse only an unambiguous matching OurAirports runway ID. In particular
  // the former LTAC 03R geometry now belongs to 03C, over 1.6 km away.
  const match = [...field.runways, ...(field.unlocated || [])].find(s =>
    s.aIdent === a.ident && s.bIdent === b.ident &&
    (!s.a || (distanceM(a, s.a) < 500 && distanceM(b, s.b) < 500)));
  const row = {
    id: match?.id ?? label, aIdent: a.ident, bIdent: b.ident,
    a: end(field, a, b, r.length), b: end(field, b, a, r.length),
    lengthM: r.length, widthM: r.width, surface: surface[r.surface],
    elevationM: Math.max(a.elevation, b.elevation),
  };
  if (label === 'LTAD-11R/29L') {
    // AD 2.12 leaves both surface cells blank. Require the independent
    // pavement record instead of relying on the regional asphalt default.
    assert.equal(match?.id, '239294');
    assert.ok(distanceM(a, match.a) < 1 && distanceM(b, match.b) < 1);
    assert.equal(match.surface, 'ASP');
    row.surface = match.surface;
    row.surfaceSource = index.provenance.source + ' runways.csv ' + match.id;
  }
  // Default to the full-length takeoff direction even for consumers
  // that retain only the pair and its geometry.
  if (icao === 'LTFG' || icao === 'LTAO') {
    const reverse = { ...row, a: row.b, b: row.a, aIdent: b.ident, bIdent: a.ident };
    if (icao === 'LTFG') { // AD 2.13. Only 26 has TORA, only 08 has LDA.
      assert.equal(r.id, '08/26');
      return { ...reverse, departureIdent: '26', arrivalIdent: '08' };
    }
    assert.equal(r.id, '04L/22R');
    assert.equal(r.length, 2318);
    reverse.b.toraM = 2014; // LTAO AD 2.13, RWY 04L
    return reverse;
  }
  return row;
}

const rows = new Map();
for (const f of JSON.parse(local).airfields) {
  const { icao, source, lat, lon, name, city } = f;
  if (!icao.startsWith('LT') || skip.has(icao)) continue;
  assert.ok(source.startsWith('AIP Türkiye AD 2 ' + icao + ', AIRAC AMDT '), icao);
  // Keşan: see tools/geo/tr/airfields_check.py. Keep its World ident.
  const id = icao === 'LTFL' ? 'TR-0028' : icao;
  const field = airports.get(id);
  assert.ok(field && land.has(field.type) && (!field.icao || field.icao === icao), icao);
  assert.ok(!rows.has(id) && distanceM(f, field) < 1000, icao);
  const runways = f.runways.filter(r => r.id !== restricted[icao]).map(r => strip(field, icao, r));
  assert.ok(runways.length && runways.length === f.runways.length - Number(icao in restricted), icao);
  assert.equal(new Set(runways.flatMap(r => [r.aIdent, r.bIdent])).size, runways.length * 2, icao);
  // Kastamonu AD 2.2 item 3 reads "3524 FT.". 115 FT is the geoid undulation.
  const elevationM = icao === 'LTAL' ? +(3524 * .3048).toFixed(2) : f.elevation;
  assert.ok(Number.isFinite(elevationM) && Math.abs(Math.max(...runways.map(r => r.elevationM)) - elevationM) < 25, icao);
  rows.set(id, { icao, sourceId: field.sourceId, lat, lon, name, city, elevationM, source, runways });
}
assert.equal(rows.size, 74);
const output = [
  '{',
  ' "generatedBy": "tools/geo/world/airfield-aip.mjs from data/tr/airfields.json",',
  ' "note": "DHMİ AIP Türkiye AD 2, WGS84 degrees, MSL and dimensions in metres. Game use only.",',
  ' "revision": ' + JSON.stringify(index.revision) + ',',
  ' "airfields": {',
  [...rows].map(([id, row]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(row)).join(',\n'),
  ' }', '}', '',
].join('\n');
const path = 'data/world/airfield-aip.json';
if (process.argv.includes('--check')) assert.ok(read(path) === output, 'Rebuild ' + path);
else writeFileSync(new URL(path, root), output);
console.log(rows.size, 'Türkiye fields,', [...rows.values()].flatMap(f => f.runways).length, 'published runway pairs');
