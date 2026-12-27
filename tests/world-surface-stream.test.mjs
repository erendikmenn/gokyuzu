import assert from 'node:assert/strict';
import { planTiles, streamTiles } from '../src/maps/world/surface-stream.js';
const step = () => new Promise(r => setImmediate(r));
for (const [lat,lon] of [[0,0],[36.56,29.123],[90,180],[-90,-180],[41.12,-73.23],[-33.94,151.17]]) {
  for (const h of [100,10000,18000]) {
    const l = planTiles({lat,lon},h);
    assert.equal(new Set(l.map(t=>t.slot)).size,l.length);
    assert.ok(l.every(t=>t.x >= 0 && t.x < t.n*360 && t.y >= 0 && t.y < t.n*180 && t.slot < 27));
  }
}
const start=planTiles({lat:36.55,lon:29.11},1100);
const next=planTiles({lat:36.6,lon:29.11},1100);
const other=planTiles({lat:41.1,lon:-73.94},1100);
let closed=0;
const requests=[], uploaded=[];
const loader=streamTiles((tile,signal)=>new Promise(resolve=>requests.push({tile,signal,
  finish:()=>resolve({close(){closed++;}})})), t=>uploaded.push(t.key),()=>{});
loader.plan(start);
assert.equal(requests.length,3);
loader.plan(other);
assert.equal(requests.length,6);
assert.ok(requests.slice(0,3).every(r=>r.signal.aborted));
for(const r of requests)r.finish();
await step();
assert.equal(closed,3);
loader.tick(.016);
assert.deepEqual(uploaded,[other[0].key]);
assert.equal(closed,4);
loader.plan(next);
assert.equal(closed,6);
loader.dispose();
for(const r of requests)r.finish();
await step();
assert.ok(requests.every(r=>r.signal.aborted||other.some(t=>t.key===r.tile.key)));
assert.equal(closed,requests.length);
console.log('PASS global cells, poles, wrap, request cap, cancellation, one upload/frame, disposal');
