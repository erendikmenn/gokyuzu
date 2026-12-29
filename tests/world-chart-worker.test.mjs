import assert from 'node:assert/strict';
import { setImmediate as yieldTurn } from 'node:timers/promises';

// Drive the coastline worker round trip, cancellation, reuse and failure
// with a controlled reply order. No network, real timers or browser files.
const workers=[], timers=new Map(), listeners=new Map(), crops=[];
let nextTimer=0;
globalThis.setTimeout=(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id;};
globalThis.clearTimeout=id=>timers.delete(id);
const fire=ms=>{
  const e=[...timers].find(([,v])=>v.ms===ms);
  assert.ok(e,'no active timer for '+ms);
  timers.delete(e[0]);e[1].fn();
};
globalThis.addEventListener=(name,fn)=>listeners.set(name,fn);
globalThis.removeEventListener=(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);};
globalThis.OffscreenCanvas=class {};
const rgba=()=>({width:1,height:1,data:Uint8ClampedArray.of(8,16,32,255)});
globalThis.document={createElement(){return {
  getContext(){return {drawImage(){},getImageData:rgba,putImageData(img){assert.equal(img.width,1);}};}
};}};
globalThis.Worker=class {
  constructor(){this.sent=[];workers.push(this);}
  postMessage({bitmap,mask},transfer){
    assert.deepEqual(transfer,[mask]);
    assert.equal(mask.width,1);
    assert.equal(bitmap.width,1);
    mask.width=0;
    this.sent.push(bitmap);
  }
  reply(){this.onmessage({data:rgba()});}
  terminate(){assert.ok(!this.closed);this.closed=true;}
};
globalThis.irtifaAtlas={async waterMask(){
  const crop={width:1,closed:0,close(){this.closed++;}};
  crops.push(crop);
  return crop;
}};
const {chartWater}=await import('../src/ui/chart-water.js');
const a={width:1,height:1},b={width:1,height:1};
const tile='s2/4/220/200.webp';
const first=new AbortController(),second=new AbortController();
const active=chartWater(a,tile,first.signal),queued=chartWater(b,tile,second.signal),last=chartWater(b,tile);
await yieldTurn();
assert.equal(workers.length,1);
assert.equal(workers[0].sent.length,1);
second.abort();
first.abort();
assert.equal(await queued,b);
assert.equal(await active,a);
workers[0].reply();
assert.equal(workers[0].sent.length,2,'cancelled queued crop never dispatched');
workers[0].reply();
assert.notEqual(await last,b);
assert.equal(crops[1].closed,1);
assert.equal(timers.size,1);
fire(6000);
assert.ok(workers[0].closed);
assert.equal(listeners.size,0);

const fresh=chartWater(a,tile);
await yieldTurn();
assert.equal(workers.length,2);
workers[0].reply();
assert.equal(workers[1].sent.length,1,'old reply cannot complete a later request');
workers[1].reply();
assert.notEqual(await fresh,a);
listeners.get('pagehide')();
assert.ok(workers[1].closed);
assert.equal(timers.size,0);

const blocked=chartWater(a,tile),waiting=chartWater(b,tile);
await yieldTurn();
assert.equal(workers.length,3);
fire(2000);
assert.notEqual(await blocked,a,'reacquire the transferred crop on worker failure');
assert.notEqual(await waiting,b,'pending crop still works without a worker');
assert.ok(workers[2].closed);
assert.notEqual(await chartWater(a,tile),a);
assert.equal(workers.length,3,'avoid a failure loop');
assert.equal(timers.size,0);
assert.equal(listeners.size,0);
assert.equal(crops.length,8,'one retry only, for the transferred crop');
assert.ok(crops.every(c=>c.width===0||c.closed===1));
console.log('PASS shared coastline worker, abort, old replies, idle release, page exit and CPU fallback');
