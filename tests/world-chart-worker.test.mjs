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
    const copy=mask||bitmap;
    assert.deepEqual(transfer,[copy]);
    assert.equal(copy.width,1);
    assert.equal(bitmap.width,1);
    copy.width=0;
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
const {chartWater,regionalInk}=await import('../src/ui/chart-water.js');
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
// The larger panning snapshot can share this worker. An obsolete
// regional reply must not paint over the next request or transfer
// the original chart canvas out of the UI thread.
const snapshots=[];
globalThis.createImageBitmap=async source=>{
  const copy={width:source.width,height:source.height,closed:0,close(){this.closed++;}};
  snapshots.push(copy);
  return copy;
};
const source=document.createElement('canvas');
source.width=source.height=1;
const panA=new AbortController(),panB=new AbortController();
const running=regionalInk(source,[],panA.signal),pending=regionalInk(source,[],panB.signal);
await yieldTurn();
assert.equal(workers.length,2);
assert.equal(workers[1].sent.length,2);
panB.abort();panA.abort();
assert.equal(await pending,null);
assert.equal(await running,null);
assert.equal(snapshots[0].width,0);
assert.equal(snapshots[1].width,1);
const replacement=regionalInk(source,[]);
await yieldTurn();
let closed=0;
const replyImage=()=>workers[1].onmessage({data:{width:1,height:1,close(){closed++;}}});
replyImage();
assert.equal(closed,1,'discard cancelled worker images');
assert.equal(workers[1].sent.length,3);
replyImage();
assert.equal(await replacement,source);
assert.equal(closed,2,'dispose the snapshot after painting');
assert.equal(source.width,1);
assert.ok(snapshots.every(s=>s.closed===1));
listeners.get('pagehide')();
assert.ok(workers[1].closed);
replyImage();
assert.equal(closed,3,'late reply after page exit');
assert.equal(timers.size,0);

const blocked=chartWater(a,tile),waiting=chartWater(b,tile);
await yieldTurn();
assert.equal(workers.length,3);
fire(2000);
assert.notEqual(await blocked,a,'reacquire the transferred crop on worker failure');
assert.notEqual(await waiting,b,'pending crop still works without a worker');
assert.ok(workers[2].closed);
assert.notEqual(await chartWater(a,tile),a);
assert.equal(await regionalInk(source,[]),source,'direct fallback after timeout');
assert.equal(workers.length,3,'avoid a failure loop');
assert.equal(timers.size,0);
assert.equal(listeners.size,0);
assert.equal(crops.length,8,'one retry only, for the transferred crop');
assert.ok(crops.every(c=>c.width===0||c.closed===1));
console.log('PASS shared coastline worker, abort, old replies, idle release, page exit and CPU fallback');
