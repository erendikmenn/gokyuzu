// The layout (<icao>.json) and the arrays (<icao>.bin) of an airport come as two files. Just after a deploy a cache on the way can still
// hold one of the old pair: read together they are a RangeError or nonsense. src/world-sf/airport-pack.js matched() notices and asks again.
//   node --test tests/airport-releases.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isNetworkError } from '../src/core/assets.js';
import { arraysEnd, matched } from '../src/world-sf/airport-pack.js';

const layout = (n) => ({ icao: 'TEST', bin: 'test.bin', arrays: { 'surf.p': [0, n, 'f32'], 'surf.i': [4 * n, 6, 'u16'] } });
const bytes = (n) => new ArrayBuffer(4 * n + 12);

test('a pair that fits is read once, by the usual request', async () => {
  const asked = [];
  const f = await matched(async (init) => { asked.push(init); return { meta: layout(9), buf: bytes(9) }; });
  assert.equal(f.buf.byteLength, arraysEnd(f.meta)); assert.deepEqual(asked, [undefined]);
});

for (const [name, old, now] of [['longer', 9, 12], ['shorter', 12, 9]]) test(`a new layout with old arrays, now ${name}: both are asked for again past the browser's cache`, async () => {
  const asked = [];
  const f = await matched(async (init) => { asked.push(init); return { meta: layout(now), buf: bytes(init ? now : old) }; });
  assert.equal(f.buf.byteLength, arraysEnd(f.meta)); assert.deepEqual(asked, [undefined, { cache: 'reload' }]);
});

test('arrays that still do not fit are an error (no field), never drawn', async () => {
  let n = 0;
  await assert.rejects(matched(async () => { n++; return { meta: layout(12), buf: bytes(9) }; }), (e) => /two different releases/.test(e.message) && e.mixed === true && !isNetworkError(e));
  assert.equal(n, 2);
});

test('every published pair fits exactly', { skip: !fs.existsSync(new URL('../assets/sf/airports/ksfo.json', import.meta.url)) && 'assets not here' }, () => {
  let n = 0;
  for (const map of ['sf', 'ist', 'tr']) {
    const dir = new URL(`../assets/${map}/airports/`, import.meta.url);
    for (const file of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')) : []) {
      const meta = JSON.parse(fs.readFileSync(new URL(file, dir)));
      if (!meta.arrays) continue;
      assert.equal(fs.statSync(new URL(meta.bin, dir)).size, arraysEnd(meta), `${map}/${file}`); n++;
    }
  }
  assert.ok(n >= 6, `${n} fields`);
});
