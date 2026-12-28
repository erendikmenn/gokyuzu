import assert from 'node:assert/strict';
import { terrainPicture, surveyImages } from '../src/world-sf/terrain-images.js';

const tr = { L: 6, inset: { L: 0 } }, sf = { L: 0 }, street = { L: 6 };
let reads = 0;
const blob = async path => {
  reads++;
  if (reads === 1) throw new Error('502');
  return new Blob([path]);
};
await assert.rejects(terrainPicture(tr, 'ist', blob));
const region = terrainPicture(tr, 'ist', blob);
assert.equal(region, terrainPicture(tr, 'ist', blob));
assert.notEqual(region, terrainPicture(sf, 'ist', blob));
assert.equal(await (await terrainPicture(sf, 'sf', blob)).text(), 'sf');
assert.notEqual(terrainPicture(street, 'sf', blob), terrainPicture(street, 'sf', blob));
assert.equal(reads, 6);

let count = 0;
const source = async (url, { signal }) => {
  count++;
  if (count === 1) throw new Error('404');
  return { url, signal };
};
const old = new AbortController(), next = new AbortController();
const read = surveyImages(old.signal, source);
await assert.rejects(read('detail.png'));
const detail = read('detail.png');
assert.equal(detail, read('detail.png'));
assert.equal((await detail).signal, old.signal);
assert.equal((await read('waves.png')).url, 'assets/sf/terrain/waves.png');
old.abort();
await assert.rejects(read('detail.png'), { name:'AbortError' });
assert.equal((await surveyImages(next.signal, source)('detail.png')).signal, next.signal);
assert.equal(count, 4);
console.log('PASS only native overview and flight style sources are shared across looks and reset cleanly');
