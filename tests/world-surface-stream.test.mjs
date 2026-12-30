import assert from 'node:assert/strict';
import { planTiles, planDistant, streamTiles } from '../src/maps/world/surface-stream.js';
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
// Switching daytime and night content must invalidate even the same tile
// keys, dispose queued images, and reject late images from a cancelled read.
const reads=[],ids=[],releases=[];
const switching=streamTiles((tile,signal)=>new Promise(resolve=>{
  const id=reads.length;
  reads.push({signal,finish:()=>resolve({id,close(){releases.push(id);}})});
}),(_,image)=>ids.push(image.id),()=>{});
const local=start.slice(0,3);
switching.plan(local);
reads[0].finish(); reads[1].finish();
await step();
switching.tick(.03);
assert.deepEqual(ids,[0]);
switching.reset();
assert.equal(reads[2].signal.aborted,true);
assert.equal(switching.stats.resident,0);
switching.plan(local);
assert.equal(reads.length,6);
for(const r of reads.slice(2))r.finish();
await step();
for(let i=0;i<3;i++)switching.tick(.03);
assert.deepEqual(ids,[0,3,4,5]);
assert.deepEqual(releases.sort(),[0,1,2,3,4,5]);
assert.equal(switching.stats.crossings,0);
switching.dispose();
console.log('PASS global cells, poles, wrap, request cap, cancellation, one upload/frame, disposal');

for(const lon of [-180,-179.2,-177.5,-.01,1,2.55,179.8,180])for(const lat of [90,76.34,0,-45.5,-90]){
  const pages=planDistant({lon,lat});
  assert.ok(pages.length<=4);
  assert.equal(new Set(pages.map(t=>t.slot)).size,pages.length);
  assert.ok(pages.every(t=>t.slot>=27 && t.slot<31 && t.x>=0 && t.x<72 && t.y>=0 && t.y<36));
  for(const t of planTiles({lon,lat},18000))
    assert.ok(pages.some(p=>p.x===Math.floor(t.x/5)&&p.y===Math.floor(t.y/5)));
}
console.log('PASS bounded horizon atlas across poles, page edges and date line');
