import assert from 'node:assert/strict';
import { heightPackets, decodeTile, TILE_BYTES } from '../src/world-sf/terrain-heights.js';

function packet(n = 4) {
  const prefix = (4 + 2 * n + 3) & ~3;
  const ab = new ArrayBuffer(prefix + TILE_BYTES * n);
  const dv = new DataView(ab);
  dv.setUint16(0, n, true);
  for (let i = 0; i < n; i++) dv.setUint16(4 + i * 2, i, true);
  return ab;
}
const requests = [], waiting = [];
const groups = heightPackets(async path => {
  requests.push(path);
  if (path === 'slow') return new Promise(resolve => waiting.push(resolve));
  if (path === 'broken' && requests.filter(x => x === path).length === 1) return new ArrayBuffer(4);
  if (path === 'lost' && requests.filter(x => x === path).length === 1) throw new Error('502');
  return packet();
}, packet().byteLength * 2);
const a = groups.get('slow');
for (const p of ['a', 'b', 'a', 'c', 'a', 'b']) await groups.get(p);
assert.equal(a, groups.get('slow'));
assert.deepEqual(requests, ['slow', 'a', 'b', 'c', 'b']);
waiting.shift()(packet());
const first = await a;
assert.equal(await groups.get('slow'), first);
assert.equal(first.tiles.size, 4);
const x = decodeTile(first.bytes, first.tiles.get(2));
const y = decodeTile(first.bytes, first.tiles.get(2));
assert.notEqual(x, y);
assert.deepEqual(new Uint8Array(x), new Uint8Array(y));
for (const p of ['broken', 'lost']) {
  await assert.rejects(groups.get(p));
  assert.equal((await groups.get(p)).tiles.size, 4);
}
groups.clear();
const old = groups.get('slow');
groups.clear();
const current = groups.get('slow');
assert.notEqual(old, current);
waiting.shift()(packet(1));
assert.equal((await old).tiles.size, 1);
assert.equal(groups.get('slow'), current);
waiting.shift()(packet());
assert.equal((await current).tiles.size, 4);
assert.equal((await groups.get('slow')).tiles.size, 4);
console.log('PASS height packets share pending loads, respect byte budgets, recover after failure and isolate resets');
