import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { createLagoon, sites, siteAt } from '../src/world-sf/lagoon.js';

const [south, north] = sites;
const coast = { x: 23552, y: 500, z: 496640 }, city = { ...coast, z: 488448 };
const far = { ...coast, y: 8200 };
assert.equal(siteAt(coast), south);
assert.equal(siteAt(city), north);
assert.equal(siteAt({ ...coast, y: 6900 }), null);
assert.equal(siteAt({ ...coast, y: 6900 }, south), south);
assert.equal(siteAt({ ...coast, z: 492510 }, south), south);
assert.equal(siteAt(far, north), null);

const shared = {}, pool = createLagoon(shared), initial = shared.uLagoon.value;
const requests = [], closed = [];
const { fetch, createImageBitmap } = globalThis;
try {
  globalThis.fetch = (url, { signal }) => new Promise(resolve => {
    requests.push({ signal, url: url.pathname, finish: () => resolve({ ok: true, blob: () => url.pathname }) });
  });
  globalThis.createImageBitmap = async url => ({ width: 2048, height: 2048, close: () => closed.push(url) });
  pool.update(far, 1);
  assert.equal(requests.length, 0);
  pool.update(coast, 1);
  pool.update(city, 1);
  assert.ok(requests[0].signal.aborted);
  requests[1].finish();
  await tick();
  pool.update(city, .25);
  assert.equal(shared.uLagoonBlend.value, .5);
  const current = shared.uLagoon.value;
  requests[0].finish();
  await tick();
  assert.deepEqual(closed, [requests[0].url]);
  assert.equal(shared.uLagoon.value, current);
  assert.equal(shared.uLagoonOrigin.value.y, north.z);
  pool.update(city, .75);
  assert.equal(shared.uLagoonBlend.value, 1);
  assert.equal(requests.length, 2);
  let disposed = 0;
  current.addEventListener('dispose', () => ++disposed);
  pool.update(far, 1);
  assert.equal(shared.uLagoon.value, initial);
  assert.equal(disposed, 1);
  assert.equal(shared.uLagoonBlend.value, 0);
  assert.deepEqual(closed, requests.map(r => r.url));
  pool.dispose();
  pool.update(city, 1);
  assert.equal(requests.length, 2);
} finally {
  globalThis.fetch = fetch;
  if (createImageBitmap) globalThis.createImageBitmap = createImageBitmap;
  else delete globalThis.createImageBitmap;
}
console.log('PASS coastal texture hysteresis, stale response, transition, eviction and disposal');
