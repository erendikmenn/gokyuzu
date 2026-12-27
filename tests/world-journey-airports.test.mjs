// node tests/world-journey-airports.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAirportSource } from '../src/maps/world/airports.js';
import { cellAt } from '../src/maps/world/cells.js';
import { greatCircle } from '../src/maps/world/geo.js';

const reads = [];
async function read(path) {
  reads.push(path);
  return JSON.parse(await readFile(new URL('../data/' + path, import.meta.url)));
}
const airports = await createAirportSource(read);
const fields = id => airports.inCell(cellAt(airports.get(id)));
for (const id of ['KLAX', 'LGAV', 'KJFK']) {
  const a = (await fields(id)).find(f => f.id === id);
  assert.ok(a && !a.runways.length);
}
assert.deepEqual(reads, []);
for (const [id, count] of [['KSFO', 4], ['LTFM', 5]]) {
  const [list] = await Promise.all([fields(id), fields(id)]);
  const a = list.find(f => f.id === id);
  assert.equal(list.filter(f => f.id === id).length, 1);
  assert.equal(a.runways.length, count);
  assert.ok(Number.isFinite(a.elevationM));
  assert.ok(greatCircle(a, airports.get(id)).distanceM < .01);
  for (const r of a.runways) {
    assert.ok(Math.abs(greatCircle(r.a, r.b).distanceM - r.lengthM) < 40);
    assert.ok(r.widthM > 0 && greatCircle(r.a, a).distanceM < 5000);
  }
}
assert.deepEqual(reads.sort(), ['sf/region.json', 'sf/runways.json', 'tr/airfields.json']);
console.log('PASS  existing SF thresholds and TR fields as geodetic runways, no invented destination runways');

const example = { ...airports.get('KSFO'), elevationM: 5, runways: [{ a: { lat: 37.61, lon: -122.37 },
  b: { lat: 37.62, lon: -122.37 }, lengthM: 1110, widthM: 35 }] };
const supplied = await createAirportSource(read, async id => {
  if (id === 'KSFO') return example;
  if (id === 'LTFM') return { ...example, id, runways: [{}] };
  throw new Error('missing');
});
assert.equal(supplied.get('KSFO'), example);
assert.equal((await supplied.inCell(cellAt(example))).find(a => a.id === 'KSFO'), example);
for (const id of ['LTFM', 'KJFK']) assert.deepEqual(supplied.get(id), airports.get(id));
console.log('PASS  supplied airport contract wins per ID, malformed or unavailable entries fall back');

let down = true;
const offline = await createAirportSource(path => down ? Promise.reject(new Error('offline')) : read(path));
const key = cellAt(offline.get('LTFM'));
await assert.rejects(offline.inCell(key), /offline/);
down = false;
assert.ok((await offline.inCell(key)).some(a => a.id === 'LTFM' && a.runways.length));
console.log('PASS  local cell data retries after a failed read');
