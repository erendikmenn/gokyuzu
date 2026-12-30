// node tests/world-cells.test.mjs
import assert from 'node:assert/strict';
import { cellAt, cellPoint, createCellStream, neighborhood } from '../src/maps/world/cells.js';

for (const lat of [-90, 90]) assert.equal(cellAt({ lat, lon: -120 }), cellAt({ lat, lon: 60 }));
assert.equal(cellAt({ lat: 42, lon: 180 }), cellAt({ lat: 42, lon: -180 }));
assert.ok(neighborhood(cellAt({ lat: 42, lon: 179.999 })).has(cellAt({ lat: 42, lon: -179.999 })));
const sides = [[.5, -.001], [.5, 1.001], [-.001, .5], [1.001, .5]];
for (let id = 0; id < 6 * 128 * 128; id++) {
  assert.equal(cellAt(cellPoint(id, .5, .5)), id);
  const n = neighborhood(id);
  assert.ok(n.size === 8 || n.size === 9);
  for (const [i, j] of sides) assert.ok(n.has(cellAt(cellPoint(id, i, j))));
}
console.log('PASS  all cell centres and side neighbours, including cube edges, dateline and poles');

const next = () => new Promise(resolve => setImmediate(resolve));
const ist = { lat: 41.28, lon: 28.72 }, sfo = { lat: 37.62, lon: -122.37 };
const start = cellAt(ist), east = cellPoint(start, 1.5, .5);
const alive = new Set();
let peak = 0, loads = 0, unavailable = false;
function make(id) {
  const data = { id };
  loads++;
  alive.add(data);
  peak = Math.max(peak, alive.size);
  return data;
}
const release = data => assert.ok(alive.delete(data), 'release exactly once');
const stream = createCellStream(async id => {
  if (unavailable && id === cellAt(sfo)) throw new Error('offline');
  if (unavailable && id === cellAt(sfo) + 1) return null;
  return make(id);
}, release);
stream.update(ist);
assert.equal(stream.current, undefined);
await next();
assert.equal(stream.current.id, start);
for (let i = 0; i < 100; i++) stream.update(ist);
assert.equal(loads, 9);
stream.update(east);
await next();
assert.equal(loads, 12);
assert.equal(alive.size, 9);
const previous = stream.visible;
unavailable = true;
stream.update(sfo);
await next();
assert.equal(stream.missing, 2);
assert.equal(stream.current, undefined);
assert.equal(stream.visible, previous);
unavailable = false;
stream.retry();
await next();
assert.equal(stream.current.id, cellAt(sfo));
assert.equal(loads, 21);
for (let lon = -180; lon < 180; lon += 3) {
  stream.update({ lat: 60, lon });
  await next();
  assert.equal(alive.size, stream.visible.size);
}
assert.ok(peak <= 18);
stream.dispose();
assert.equal(alive.size, 0);
console.log('PASS  reuse, failed and missing cells, truthful previous window, retry and bounded residency');

// A slow provider that ignores cancellation must not be able to flood the scheduler or replace newer data.
const late = [];
const rapid = createCellStream((id, signal) => new Promise(resolve => late.push({ id, signal, resolve })), release);
rapid.update(ist);
for (let lon = -180; lon < 180; lon++) rapid.update({ lat: -40, lon });
rapid.update(sfo);
assert.equal(late.length, 3);
assert.ok(late.every(job => job.signal.aborted));
while (late.length) {
  const batch = late.splice(0);
  assert.ok(batch.length <= 3);
  for (const job of batch.reverse()) job.resolve(make(job.id));
  await next();
}
assert.equal(rapid.current.id, cellAt(sfo));
assert.equal(alive.size, rapid.visible.size);
rapid.update(ist);
rapid.dispose();
for (const job of late) job.resolve(make(job.id));
await next();
assert.equal(rapid.pending, 0);
assert.equal(alive.size, 0);
console.log('PASS  request cap, cancellation, late responses and disposal during travel');
