// node tools/geo/world/verify.mjs [directory-containing-the-two-source-CSVs]
// Full local conversion check. Read all files once and compare the lazy reader with a linear scan.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createWorldAirports, distanceM } from '../../../src/maps/world-airports/index.js';
import { validPoint } from '../../../src/maps/world-airports/geo.js';

const root = new URL('../../../.cache/world-airports/', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const hash = bytes => createHash('sha256').update(bytes).digest();
const db = createWorldAirports({ baseURL: root, loadJSON: path => JSON.parse(read(path)) });
const index = await db.manifest(), { airports, runways } = index.stats;
for (const name of ['airports.csv', 'runways.csv']) {
  const bytes = process.argv[2] ? readFileSync(resolve(process.argv[2], name)) : read('../world-input/' + name);
  assert.deepEqual(index.provenance.inputs[name], { bytes: bytes.length, sha256: hash(bytes).toString('hex') });
}
const files = new Map();
function load(path) {
  const bytes = read(index.revision + '/' + path);
  files.set(path, hash(bytes));
  return JSON.parse(bytes);
}

const fields = new Map(), refs = new Set(), strips = new Set(), codes = new Set(), names = new Set();
const totals = { precise: 0, estimated: 0, unknown: 0 };
let located = 0;
for (const [key, count] of Object.entries(index.tiles)) {
  const tile = load('tiles/' + key + '.json');
  assert.equal(tile.length, count);
  for (const f of tile) {
    assert.ok(validPoint(f) && f.type !== 'closed' && f.id && !fields.has(f.id) && !refs.has(f.sourceId));
    const step = index.tileDegrees;
    const row = Math.min(180 / step - 1, Math.floor((f.lat + 90) / step));
    assert.equal(row * 360 / step + Math.floor((f.lon + 180) / step), +key);
    if (f.country) assert.ok(index.countries[f.country].includes(+key));
    fields.set(f.id, f);
    refs.add(f.sourceId);
    if (f.name) names.add(JSON.stringify([f.name, f.id, f.country, +key]));
    for (const code of [f.id, f.icao, f.iata]) if (code) {
      codes.add(JSON.stringify([code, f.id, f.country, +key, +(f.icao !== code && f.iata !== code)]));
    }
    if (f.runways.length) located++;
    for (const r of [...f.runways, ...(f.unlocated || [])]) {
      assert.ok(r.id && !strips.has(r.id));
      strips.add(r.id);
      totals[r.geometry]++;
      if (r.geometry === 'unknown') {
        assert.ok(f.unlocated.includes(r) && r.reason && !r.a && !r.b);
      } else {
        assert.ok(f.runways.includes(r) && validPoint(r.a) && validPoint(r.b));
        assert.ok(r.lengthM > 0 && (r.widthM === null || r.widthM > 0));
        assert.ok(Math.abs(distanceM(r.a, r.b) - r.lengthM) <= Math.max(75, 0.2 * r.lengthM));
        assert.equal(!!r.estimatedEnd, r.geometry === 'estimated');
      }
    }
  }
}
for (const row of load('names.json')) assert.ok(names.delete(JSON.stringify(row)));
for (const letter of index.codes) for (const row of load('codes/' + letter + '.json')) {
  assert.equal(row[0][0], letter);
  assert.ok(codes.delete(JSON.stringify(row)));
}
assert.equal(names.size + codes.size, 0);
const digest = createHash('sha256');
for (const path of [...files.keys()].sort()) digest.update(path).update(files.get(path));
assert.equal(digest.digest('hex'), index.revision);
assert.equal(fields.size, airports.kept);
assert.equal(located, runways.airportsWithGeometry);
for (const [key, count] of Object.entries(totals)) assert.equal(count, runways[key] || 0);
const sum = (stats, keys) => keys.split(' ').reduce((n, k) => n + (stats[k] || 0), 0);
assert.equal(airports.rows, fields.size + sum(airports,
  'closed malformed invalidIdentity invalidPosition markedClosed markedDuplicate markedInvalid underConstruction duplicate'));
assert.equal(runways.rows, strips.size + sum(runways,
  'closed malformed unknownStatus excludedAirport invalidIdentity padOrBalloon water duplicate'));
console.log('PASS  source hashes, payload revision, complete row accounting and every code/name reference');
console.log({ fields: fields.size, countries: Object.keys(index.countries).length, tiles: Object.keys(index.tiles).length, located, ...totals });

for (const [lat, lon, radiusKm, country] of [[41.27, 28.75, 70, 'TR'], [37.62, -122.38, 35],
  [-16.7, 180, 120], [-16.7, -180, 120], [89, 60, 200], [-90, 0, 25], [0, 0, 300]]) {
  const point = { lat, lon, radiusKm, country, limit: 100 };
  const all = [...fields.values()].filter(f => (!country || f.country === country) && distanceM(point, f) <= radiusKm * 1000);
  all.sort((a, b) => distanceM(point, a) - distanceM(point, b) || a.id.localeCompare(b.id, 'en'));
  assert.deepEqual((await db.nearby(point)).map(f => f.id), all.slice(0, point.limit).map(f => f.id));
}
console.log('PASS  nearby matches full scans at seven locations including both sides of 180° and the poles');
