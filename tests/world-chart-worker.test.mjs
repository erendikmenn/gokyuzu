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
const {chartWater,chartInk}=await import('../src/ui/chart-water.js');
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
assert.deepEqual([...timers.values()].map(t=>t.ms),[90000],'the idle worker stays for the next sheet');
assert.ok(!workers[0].closed);
fire(90000);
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
const running=chartInk(source,[],panA.signal),pending=chartInk(source,[],panB.signal);
await yieldTurn();
assert.equal(workers.length,2);
assert.equal(workers[1].sent.length,2);
panB.abort();panA.abort();
assert.equal(await pending,null);
assert.equal(await running,null);
assert.equal(snapshots[0].width,0);
assert.equal(snapshots[1].width,1);
const replacement=chartInk(source,[]);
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

// The page was blocked: its timer first, then the answer. The worker stays.
const late=chartWater(a,tile);
await yieldTurn();
assert.equal(workers.length,3);
fire(2000);
workers[2].reply();
assert.notEqual(await late,a);
assert.deepEqual([...timers.values()].map(t=>t.ms),[90000]);
assert.ok(!workers[2].closed);

// Leaving with a crop on its way takes the watchdog along: fired after the
// page is back, it would forbid the worker for good.
const left=chartWater(a,tile);
await yieldTurn();
listeners.get('pagehide')();
assert.ok(workers[2].closed);
assert.equal(timers.size,0);
assert.notEqual(await left,a);
const back=chartWater(a,tile);
await yieldTurn();
assert.equal(workers.length,4);
workers[3].reply();
assert.notEqual(await back,a);

const blocked=chartWater(a,tile),waiting=chartWater(b,tile);
await yieldTurn();
assert.equal(workers.length,4);
fire(2000);
assert.ok(!workers[3].closed,'an answer behind a blocked page still counts');
fire(200);
assert.notEqual(await blocked,a,'reacquire the transferred crop on worker failure');
assert.notEqual(await waiting,b,'pending crop still works without a worker');
assert.ok(workers[3].closed);
assert.notEqual(await chartWater(a,tile),a);
assert.equal(await chartInk(source,[]),source,'direct fallback after timeout');
assert.equal(workers.length,4,'avoid a failure loop');
assert.equal(timers.size,0);
assert.equal(listeners.size,0);
assert.equal(crops.length,12,'one retry only, for the transferred crop');
assert.ok(crops.every(c=>c.width===0||c.closed===1));
console.log('PASS shared coastline worker, abort, old replies, idle release, page exit and CPU fallback');

// The constructor may be blocked by policy even on an otherwise capable
// browser. A closed chart must relinquish the partial canvas and avoid a
// synchronous full-sheet read. Compare a gap straddling several bands.
{
  let attempts=0, now=0, turns=0, stop, reads=0, writes=0;
  globalThis.Worker=class { constructor(){attempts++;throw new Error('policy');} };
  Object.defineProperty(globalThis,'performance',{value:{now(){return now+=4;}}});
  globalThis.scheduler={async yield(){turns++;stop?.abort();}};
  const {chartInk: grade,gradeChartPixels: reference}=await import('../src/ui/chart-water.js?policy');
  const w=1024,h=1023,gaps=[[14,27,111,93],[104,976,1029,1040]];
  const source=new Uint8ClampedArray(4*w*h);
  for(let i=0;i<source.length;i+=4)source.set([26,55,89,(i>>5)&255],i);
  const expect=source.slice();
  reference(expect,w,h,true,gaps);
  const out=new Uint8ClampedArray(expect.length);
  const canvas={width:w,height:h,getContext(){return {
    putImageData(band,x,y){
      assert.equal(x,0);assert.equal(y,writes*32);writes++;
      out.set(band.data,y*w*4);
    }
  };}};
  const tint=(src,band,top)=>{
    assert.equal(src,canvas);
    assert.ok(band,'permission denial must be detected before a full-sheet tint');
    assert.equal(band.height,32);
    return {getContext(){return {
      getImageData(x,y,width,height){
        assert.equal(x,0);assert.equal(y,0);assert.equal(width,w);
        assert.ok(width*height<=32768);
        reads++;
        return {data:source.slice(4*w*top,4*w*(top+height))};
      }
    };}};
  };
  stop=new AbortController();
  assert.equal(await grade(canvas,gaps,stop.signal,tint),null);
  assert.equal(reads,1);
  assert.equal(writes,1);
  stop=null;reads=writes=turns=0;
  assert.equal(await grade(canvas,gaps,null,tint),canvas);
  assert.equal(attempts,1);
  assert.equal(turns,31);
  assert.equal(reads,32);
  assert.equal(writes,32);
  assert.deepEqual(out,expect);
  assert.equal(snapshots.length,3);
  assert.equal(timers.size,0);
  assert.equal(listeners.size,0);
}
console.log('PASS chart fallback respects frame yields, cancellation, row bounds and coastline gap coordinates');
