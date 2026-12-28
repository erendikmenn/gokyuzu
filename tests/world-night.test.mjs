// Drive the source cover worker on a local vector tile. Only the message
// channel, canvas rasterization and texture upload are simulated.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createTerrainShared } from '../src/world-sf/terrain-material.js';
import { coverLayer, coverPlan } from '../src/maps/world/cover.js';
import { vectors } from './world-bridge-fixtures.mjs';

const city = { lat:41.016,lon:28.972,altitudeM:1400 };
const elsewhere = { lat:36.5,lon:29,altitudeM:1200 };
const tile = coverPlan(city,3)[0];
const bytes = gzipSync(vectors([[{class:'primary'},[[40,130],[2000,1000],[3900,3600]]]]));
const reads = [], jobs = [], writes = [], strokes = [];
let worker, terminated = false, released = false;
globalThis.irtifaStage = {};
globalThis.irtifaHasAsset = key=>key==='osm/'+tile.key;
globalThis.irtifaVector = key=>{
  if (key !== tile.key) return null;
  reads.push(key);
  return new Uint8Array(bytes).buffer;
};
globalThis.fetch = ()=>assert.fail('unexpected remote request');
globalThis.OffscreenCanvas = class {
  constructor(width,height) { this.width=width; this.height=height; }
  getContext(type,options) {
    assert.equal(type,'2d');
    assert.equal(options.willReadFrequently,true);
    return {
      reset() {}, fillRect() {}, translate() {}, save() {}, restore() {}, beginPath() {}, moveTo() {},
      lineTo() {}, closePath() {}, rect() {}, setLineDash() {}, fill() {},
      stroke() { strokes.push(this.strokeStyle); },
      getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    };
  }
};
globalThis.self = { postMessage:data=>worker.onmessage({data}) };
await import('../src/maps/world/cover-worker.js');
globalThis.Worker = class {
  constructor() { assert.equal(worker,undefined); worker=this; }
  postMessage(data) {
    if (!data.cancel) jobs.push(data);
    self.onmessage({data});
  }
  terminate() { terminated=true; }
};
const renderer = {
  capabilities:{maxTextureSize:1024},
  initTexture(map) { map.addEventListener('dispose',()=>{released=true;}); },
  copyTextureToTexture(src,dst,region,offset) {
    assert.equal(src.image.data.byteLength,512*512*4);
    assert.equal(dst,shared.uCoverMap.value);
    writes.push(offset.z);
  },
};
const shared = createTerrainShared({rootMinX:0,rootMinZ:0});
shared.uLandscape = {value:1};
const lamps = coverLayer(renderer,shared);
const stats = {};
const tick = p=>lamps.update(p,.1,p,stats);
tick(elsewhere);
assert.ok(!shared.uNight?.value && !stats.cover);
assert.equal(shared.uCoverMap.value.image.depth,9);
shared.uNight={value:1};
tick(elsewhere);
tick({...city,altitudeM:10668});
assert.equal(reads.length,0);
assert.equal(worker,undefined);
tick(city);
tick(city);
for (let i=0; i<200 && !stats.cover; i++) {
  await new Promise(resolve=>setTimeout(resolve,5));
  tick(city);
}
assert.deepEqual(reads,[tile.key]);
assert.equal(jobs.length,1);
assert.equal(jobs[0].night,true);
assert.deepEqual(writes,[tile.slot]);
assert.equal(stats.features?.roads,1);
assert.ok(strokes.length>0);
assert.equal(shared.uCoverAnchor.value.x,tile.x);
assert.equal(shared.uCoverAnchor.value.y,tile.y);
tick(elsewhere);
assert.ok(!stats.cover && !stats.features);
shared.uNight.value=0;
tick(elsewhere);
assert.ok(shared.uCoverSlots.value.every(c=>c.z===0 && c.x===-1));
assert.equal(writes.length,1);
lamps.dispose();
assert.ok(terminated && released);
console.log('PASS  SF night defaults, lazy worker decode, bounded upload, altitude, region, day reset and disposal');
