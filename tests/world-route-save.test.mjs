// node tests/world-route-save.test.mjs
import assert from 'node:assert/strict';
import { createJourney } from '../src/maps/world/journey.js';
import { openRouteSave, ROUTE_KEY } from '../src/maps/world/route-save.js';

const pair = [{ id: 'X-01', lat: 2, lon: 3, name: 'Sample', runways: [{}] },
  { id: 'X-02', lat: 6, lon: 7, name: 'Test', runways: [] }];
const presets = new Map([['test', pair]]);
const flight = createJourney(...pair);
let raw = null, full = false;
const storage = {
  getItem(key) { assert.equal(key, ROUTE_KEY); return raw; },
  setItem(key, value) { assert.equal(key, ROUTE_KEY); if (full) throw Error(); raw = value; },
  removeItem(key) { assert.equal(key, ROUTE_KEY); raw = null; },
};
const open = () => openRouteSave(presets, () => storage);
const first = open();
flight.step(45);
assert.ok(first.save('test', flight));
const old = raw, next = open();
assert.equal(next.pending.id, 'test');
assert.ok(next.protected);
assert.equal(next.save('catalog', flight, pair), false);
assert.equal(next.finish(), false);
assert.equal(raw, old);
assert.deepEqual(next.resume().flight.point, flight.point);
assert.equal(next.resume(), null);
flight.step(10, -45, 3);
assert.ok(next.save('test', flight));
assert.equal(first.finish(), false);
assert.equal(first.save('test', flight), false);
assert.equal(first.problem, 'changed');
next.leave();
assert.equal(next.pending.id, 'test');
assert.ok(next.save('catalog', flight, pair, true));
assert.ok(raw.length < 512);
assert.doesNotMatch(raw, /name|Sample|runways|timestamp|rate|session/);
const catalog = open();
assert.deepEqual(catalog.pending.fields.map(f => f.id), ['X-01', 'X-02']);
assert.deepEqual(catalog.resume().flight.point, flight.point);
assert.ok(catalog.finish());
assert.equal(raw, null);
console.log('PASS  protected initial load, owner-only completion, stale tab, compact custom fields and explicit replacement');

const record = JSON.parse(old);
for (const bad of ['{', 'null', 'x'.repeat(1025), ...[
  { ...record, v: 2 }, { ...record, state: {} }, { ...record, id: 'constructor' },
  ...[[], pair.slice(1), [pair[0], pair[0]], [{ ...pair[0], id: 'bad text' }, pair[1]],
    [{ ...pair[0], lat: null }, pair[1]]].map(fields => ({ ...record, id: 'catalog', fields })),
].map(s => JSON.stringify(s))]) {
  raw = bad;
  const store = open();
  assert.equal(store.problem, 'invalid');
  assert.equal(store.resume(), null);
  assert.equal(store.save('test', flight), false);
  assert.equal(raw, bad);
}
raw = old;
full = true;
const quota = open();
assert.equal(quota.save('catalog', flight, pair, true), false);
assert.equal(quota.problem, 'storage');
assert.equal(raw, old);
assert.ok(quota.resume());
const blocked = openRouteSave(presets, () => { throw Error(); });
assert.equal(blocked.problem, 'storage');
assert.equal(blocked.save('test', flight, null, true), false);
assert.equal(blocked.resume(), null);
console.log('PASS  corrupt and future saves, bad catalogue pairs, blocked storage and failed replacement');
