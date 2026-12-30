// node tests/world-journey-airports.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { precise, searchAirports } from '../src/maps/world/catalog.js';
import { greatCircle } from '../src/maps/world/geo.js';

const reads = [];
let offline = false;
const loader = {
  async loadJSON(path) {
    reads.push(path);
    if (offline) throw Error('offline');
    return JSON.parse(await readFile(new URL('../' + path, import.meta.url)));
  },
};
const regions = regionCatalog(loader);
const field = (id, lat, lon) => ({ id, lat, lon, runways: [] });
for (const f of [field('KLAX', 33.94, -118.41), field('LGAV', 37.94, 23.94), field('KJFK', 40.64, -73.78)]) {
  assert.equal(await regions.align(f), f);
  assert.deepEqual(f.runways, []);
}
assert.equal(await regions.align(null), null);
assert.deepEqual(reads, []);

for (const [id, region, count, lat, lon] of [
  ['KSFO', 'sf', 4, 37.618972, -122.374889],
  ['LTFM', 'ist', 6, 41.280044, 28.725083],
  ['LTAI', 'tr', 3, 36.899, 30.801],
]) {
  const source = field(id, lat, lon);
  const [a, b] = await Promise.all([regions.align(source), regions.align(source)]);
  assert.deepEqual(a, b);
  assert.equal(a.regional, region);
  assert.equal(a.id, id);
  assert.equal(a.runways.length, count);
  assert.equal(new Set(a.runways.map(r => r.aIdent)).size, count);
  assert.deepEqual(source.runways, []);
  assert.ok(Number.isFinite(a.elevationM));
  assert.ok(greatCircle(a, source).distanceM < .01);
  const pack = await regions.read(region);
  const strips = pack.runways.airports.find(f => f.icao === id).runways;
  for (const [i, r] of a.runways.entries()) {
    assert.ok(precise(a, r));
    assert.ok(Math.abs(greatCircle(r.a, r.b).distanceM - strips[i].length) < 40);
    assert.ok(r.widthM > 0 && greatCircle(r.a, a).distanceM < 5000);
  }
  // A supplied choice retains its order and orientation, with local thresholds.
  const { aIdent, bIdent } = a.runways.at(-1);
  const selected = await regions.align({ ...source, runways: [{ aIdent: bIdent, bIdent: aIdent }] });
  assert.equal(selected.runways[0].aIdent, bIdent);
  assert.deepEqual(selected.runways[0].a, a.runways.at(-1).b);
  const unrelated = field(id, 0, 0);
  assert.equal(await regions.align(unrelated), unrelated);
}
assert.deepEqual(reads, ['sf','ist','tr'].flatMap(id => ['region','runways'].map(k => 'data/'+id+'/'+k+'.json')));
console.log('PASS  SF, İstanbul and TR share reads, preserve choices and reject unrelated thresholds');

const jfk = field('KJFK', 40.6413, -73.7781);
const strip = { geometry: 'precise', aIdent: '01', bIdent: '19', a: jfk,
  b: { lat: 40.6513, lon: jfk.lon }, widthM: 35, lengthM: 1110 };
const [supplied] = await searchAirports(jfk.id, { search: async () => [
  { ...jfk, runways: [{}, strip, { ...strip, widthM: -1 }] }, { ...jfk, runways: null },
] });
assert.equal(supplied.runways.length, 1);
assert.equal(await regions.align(supplied), supplied);
assert.equal(supplied.runways[0].widthM, strip.widthM);
console.log('PASS  valid catalog geometry survives, missing or malformed runways are never invented');

offline = true;
const retry = regionCatalog(loader);
const ist = field('LTFM', 41.28, 28.725);
await assert.rejects(retry.align(ist), /offline/);
offline = false;
assert.equal((await retry.align(ist)).runways.length, 6);
console.log('PASS  local region data retries after a failed read');
