// node tools/geo/world/verify-aip.mjs [directory-containing-map.json-and-map/]
// Read-only audit. The optional stage runs the real range/gzip reader against local bytes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createWorldAirports, distanceM, runwayStart } from '../../../src/maps/world-airports/index.js';
import { RAD } from '../../../src/maps/world-airports/geo.js';
import { precise } from '../../../src/maps/world/catalog.js';
import { localFrame } from '../../../src/maps/world/geo.js';
import { regionCatalog } from '../../../src/maps/world/region-grid.js';
import { stageReader } from '../../../src/maps/world/stage-reader.js';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const baseURL = '/.cache/world-airports/';
function localStage(folder) {
  const base = pathToFileURL(resolve(folder, 'map.json'));
  const index = read(base), parts = new Map();
  const reader = stageReader(index, base, async (url, { headers }) => {
    const [low, high] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range).slice(1).map(Number);
    if (!parts.has(url.href)) {
      const bytes = readFileSync(url);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
      assert.ok(url.pathname.endsWith('/' + hash + '.bin'));
      parts.set(url.href, bytes);
    }
    const bytes = parts.get(url.href);
    return new Response(bytes.subarray(low, high + 1), { status: 206,
      headers: { 'Content-Range': 'bytes ' + low + '-' + high + '/' + bytes.length } });
  });
  return { ...reader, count: Object.keys(index).filter(key => key.startsWith(baseURL)).length };
}

const stage = process.argv[2] && localStage(process.argv[2]);
const files = new Map();
async function loadJSON(path) {
  if (!files.has(path)) {
    const raw = read('.' + path);
    const payload = stage ? await stage.catalog(path) : raw;
    assert.deepEqual(payload, raw, path);
    files.set(path, payload);
  }
  return files.get(path);
}
const db = createWorldAirports({ baseURL, loadJSON });
const index = await db.manifest(), regions = regionCatalog({ loadJSON: read });
const tr = read('data/tr/airfields.json').airfields.filter(f => f.icao.startsWith('LT'));
assert.equal(tr.length, 79);
const original = new Set(['LTFM', 'LTFJ', 'LTBA', 'LTBK', 'LTBX']);
const expected = new Map(tr.filter(f => !original.has(f.icao)).map(f => [f.icao === 'LTFL' ? 'TR-0028' : f.icao, f]));
const owners = new Map(), ids = new Set(), strips = new Set(), omitted = [];
// All Turkish closed rows in the pinned runways.csv. Check both the
// original id and the pair in case a local source gave it a new id.
const closed = new Map([
  ['239246', 'LTAB 09/27'], ['239290', 'LTAJ 10R/28L'], ['239262', 'LTBA 17L/35R'],
  ['239261', 'LTBA 17R/35L'], ['346394', 'LTCA 13/31'], ['239244', 'LTCD 13/31'],
  ['239298', 'LTCE 05/23'], ['239284', 'LTFK 02/20'], ['598714', 'TR-0304 04/32'],
]);
const closedPairs = new Set(closed.values());
const turkishOwners = new Set();
const stats = { airports: 0, tr: 0, merged: 0, pairs: 0, starts: 0, located: 0, precise: 0, estimated: 0, unknown: 0 };
const surface = { composite: 'PEM', asphalt: 'ASP', concrete: 'CON' };

async function verifyLocal(f, source) {
  const id = f.id;
  assert.equal(f.icao, source.icao, id);
  assert.equal(f.country, 'TR', id);
  assert.equal(f.provenance.source, source.source, id);
  assert.equal(f.provenance.catalog, index.provenance, id);
  assert.deepEqual(f.provenance.aipOwner, { id, icao: source.icao, sourceId: f.sourceId });
  assert.equal(f.elevationM, id === 'LTAL' ? 1074.12 : source.elevation, id);
  assert.ok(f.runways.length && !f.unlocated?.length, id);
  const aligned = await regions.align(f);
  assert.equal(aligned.regional, 'tr', id);
  assert.equal(aligned.elevationM, f.elevationM, id);
  assert.deepEqual(aligned.runways.map(r => r.id), f.runways.map(r => r.id), id);
  const remaining = new Set(source.runways);
  for (const [i, r] of f.runways.entries()) {
    const label = id + ' ' + r.aIdent;
    const published = source.runways.find(p => p.ends.some(e => e.ident === r.aIdent));
    assert.ok(remaining.delete(published), label);
    assert.ok(precise(f, r) && r.lengthSource === 'reported' && r.source === source.source, label);
    const dimensions = s => [s.lengthM, s.widthM, s.surface];
    assert.deepEqual(dimensions(r), [published.length, published.width, surface[published.surface]], label);
    assert.deepEqual(dimensions(aligned.runways[i]), dimensions(r), label);
    for (const key of ['a', 'b']) {
      const p = r[key], q = r[key === 'a' ? 'b' : 'a'];
      const e = published.ends.find(v => v.ident === r[key + 'Ident']);
      assert.deepEqual([p.lat, p.lon, p.headingDeg, p.elevationM, p.displacedM],
        [e.lat, e.lon, e.bearing, e.elevation, e.displaced], label);
      const frame = localFrame(p), { x, z } = frame.toLocal(q);
      assert.ok(Math.abs(Math.hypot(x, z) - published.length) < 15, label);
      assert.ok(Math.abs((Math.atan2(x, -z) / RAD + 360) % 360 - e.bearing) < .01, label);
      const limit = id === 'LTAC' || id === 'LTBJ' ? 15 : .01;
      assert.ok(distanceM(p, aligned.runways[i][key]) < limit, label);
      const start = runwayStart({ ...f, runways: [r] }, 'fighter', key);
      if (start) {
        const v = frame.toLocal(start);
        assert.ok(Math.abs(Math.hypot(v.x, v.z) - 55) < .001, label);
        assert.equal(start.headingDeg, e.bearing, label);
        assert.equal(start.elevationM, f.elevationM, label);
        stats.starts++;
      }
    }
    stats.pairs++;
  }
  for (const r of remaining) omitted.push(id + ' ' + r.id);
  stats.merged++;
}

for (const key of Object.keys(index.tiles)) {
  const path = baseURL + index.revision + '/tiles/' + key + '.json';
  // Read the independent original even if a decoder were to mutate its input.
  for (const raw of read('.' + path)) {
    const f = await db.get(raw.id);
    assert.equal(f?.id, raw.id);
    assert.ok(!ids.has(f.id), f.id);
    ids.add(f.id);
    stats.airports++;
    if (raw.country === 'TR') stats.tr++;
    const source = expected.get(raw.id);
    if (!source) {
      assert.deepEqual(f, { ...raw, provenance: index.provenance }, raw.id);
    } else {
      for (const k of ['id', 'sourceId', 'type', 'name', 'country', 'iata', 'lat', 'lon'])
        assert.equal(f[k], raw[k], raw.id + ' ' + k);
      if (raw.icao) assert.equal(f.icao, raw.icao, raw.id);
      await verifyLocal(f, source);
      assert.ok((await db.search(f.icao, { by: 'code' })).some(s => s.id === f.id));
      const near = await db.nearby({ lat: f.lat, lon: f.lon, radiusKm: 0, country: 'TR' });
      assert.deepEqual(near.find(s => s.id === f.id), { ...f, distanceM: 0 });
    }
    const owner = f.icao || f.id;
    if (f.country === 'TR') turkishOwners.add(owner);
    if (!owners.has(owner)) owners.set(owner, []);
    owners.get(owner).push(f.id);
    if (f.runways.length) stats.located++;
    for (const r of [...f.runways, ...(f.unlocated || [])]) {
      assert.ok(r.id && !strips.has(r.id), f.id + ' ' + r.id);
      assert.ok(!closed.has(r.id), r.id);
      if (f.country === 'TR') {
        const pair = [r.aIdent, r.bIdent].sort().join('/');
        assert.ok(!closedPairs.has(f.id + ' ' + pair), f.id + ' ' + pair);
      }
      strips.add(r.id);
      stats[r.geometry]++;
    }
  }
}
for (const f of tr) assert.deepEqual(owners.get(f.icao), [f.icao === 'LTFL' ? 'TR-0028' : f.icao], f.icao);
for (const code of turkishOwners) assert.equal(owners.get(code).length, 1, code);
assert.equal([...owners.values()].filter(rows => rows.length > 1).length, 46); // existing groups outside TR
for (const code of ['KSFO', 'KOAK']) assert.deepEqual(owners.get(code), [code]);
assert.equal(owners.has('KNGZ'), false);
assert.deepEqual(omitted.sort(), [
  'LTAO 04R/22L', 'LTAT 03L/21R', 'LTBJ 16R/34L', 'LTBR 07R/25L', 'LTCA 07L/25R',
  'LTCC 16R/34L', 'LTCF 06L/24R', 'LTCK 11R/29L', 'LTDB 03L/21R', 'LTFE 10R/28L', 'LTFN 13/31',
]);
assert.equal((await db.search('İzmir', { by: 'name' }))[0].id, 'LTBJ');
assert.equal(files.size, 2 + Object.keys(index.tiles).length + index.codes.length);
if (stage) assert.equal(files.size, stage.count);
assert.equal(stats.airports, index.stats.airports.kept);
assert.deepEqual([stats.airports, stats.tr, stats.merged, stats.pairs, stats.starts], [72670, 397, 74, 85, 151]);
assert.deepEqual([stats.located, stats.precise, stats.estimated, stats.unknown], [13335, 17000, 3, 18912]);
console.log('PASS', files.size, stage ? 'staged payloads' : 'directory files', 'and all stable airport owners', stats);
