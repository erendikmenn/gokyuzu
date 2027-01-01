// The moving chart of the cockpit is graded during the flight. Its pixels go
// to the worker: the page itself never waits for a canvas to be read back.
// The worker's own source runs here, on canvases that are plain arrays.
import assert from 'node:assert/strict';
import { chartDetails, movingChart } from '../src/maps/world/game-chart.js';
import { createAtlas } from '../src/maps/world/world-atlas.js';
import { chartInk as ink, gradeChartPixels } from '../src/ui/chart-water.js';

let inWorker=false, reads=0, sheets=0, masks=0, mixed=0;
function canvasOf(width=0,height=0) {
  const c={width,height,pixels:null};
  const own=()=>c.pixels ??= new Uint8ClampedArray(4*c.width*c.height);
  const ctx={canvas:c,
    // A tint that shows: once, not never and not twice.
    fillRect(){
      const p=own();
      if (ctx.globalCompositeOperation!=='multiply') return;
      if (!inWorker && !alone) assert.fail('the page tints nothing');
      for (let i=0;i<p.length;i++) if (i%4!==3) p[i]+=9;
    },
    // The photograph: land, sea and dark forest in turn. Anything else is a copy.
    drawImage(src){
      const p=own();
      if (ctx.globalCompositeOperation==='destination-in') return;
      if (src.gpu && c.gpu===false) mixed++;
      if (src.pixels) { if (src.pixels.length===p.length) p.set(src.pixels); }
      else for (let i=0;i<p.length;i+=4) p.set([[120,110,80,255],[20,50,90,255],[10,20,12,255]][i/4%3],i);
    },
    getImageData(x,y,w,h){
      if (!inWorker) reads++;
      return {width:w,height:h,data:own().slice(4*w*y,4*w*(y+h))};
    },
    putImageData({data},x,y){own().set(data,4*c.width*y);},
  };
  // The first context says where the pixels live.
  c.getContext=(_,o)=>{c.gpu ??= !o?.willReadFrequently;return ctx;};
  return c;
}
let alone=false, onCard=0, live=0;
// Snapshots count until they are closed or handed over.
const copy=c=>{live++;return {width:c.width,height:c.height,gpu:c.gpu,pixels:c.pixels.slice(),close(){if(this.pixels)live--;this.pixels=null;}};};
const move=c=>{if(!c?.pixels||!c.close)return c;const to={...c};c.pixels=null;return to;};
globalThis.document={createElement:()=>canvasOf()};
globalThis.createImageBitmap=async source=>source.pixels?(source.gpu && onCard++,copy(source)):source.type==='image/png'?{width:1202,height:1202,close(){}}:{width:512,height:512,close(){}};
globalThis.OffscreenCanvas=class {
  constructor(w,h){const c=canvasOf(w,h);c.transferToImageBitmap=()=>copy(c);return c;}
};
let code, busy;
URL.createObjectURL=blob=>{code=blob.text();return 'blob:chart';};
URL.revokeObjectURL=()=>{};
globalThis.addEventListener=globalThis.removeEventListener=()=>{};
globalThis.Worker=class {
  constructor(){
    const self={postMessage:data=>{const sent=move(data);queueMicrotask(()=>this.onmessage({data:sent}));}};
    this.ready=code.then(source=>{new Function('self','OffscreenCanvas',source)(self,OffscreenCanvas);return self;});
  }
  postMessage(data){
    data={...data,bitmap:move(data.bitmap),mask:move(data.mask)};
    if (data.mask) masks++; else sheets++;
    Promise.all([this.ready,busy]).then(([self])=>{inWorker=true;try { self.onmessage({data}); } finally { inWorker=false; }});
  }
  terminate(){}
};
const photo=(w,h)=>{const c=canvasOf(w,h);c.getContext().drawImage({});return c;};
const tint=c=>{const t=canvasOf(c.width,c.height);t.getContext().putImageData({data:c.pixels.map((v,i)=>i%4===3?v:v+9)},0,0);return t;};
const expected=(w,h,tinted=false,regional=false)=>{
  let c=photo(w,h);
  if (tinted) c=tint(c);
  gradeChartPixels(c.pixels,w,h,regional);
  return c.pixels;
};
// (deepEqual would print megabytes)
const same=(a,b)=>assert.equal(a.length===b.length ? a.findIndex((v,i)=>v!==b[i]) : 'size',-1,'first different byte');

const utm={inv:(x,n)=>({lon:2.3+x/73000,lat:48.8+n/111132}),fwd:(lon,lat)=>[(lon-2.3)*73000,(lat-48.8)*111132]};
globalThis.irtifaHasAsset=()=>false;
globalThis.irtifaAtlas=async()=>({width:512,height:512,close(){}});
globalThis.irtifaSurface=async()=>null;
const sheet=await movingChart(utm)({x:0,z:0}).image();
assert.ok(sheet?.img);
assert.equal(sheet.img.width,768);
assert.equal(sheets,1);
assert.equal(reads,0,'the page reads no pixels');
assert.equal(onCard+mixed,0,'and hands none over from the graphics card');
same(sheet.img.pixels,expected(768,768,true));

// A detailed square that arrives in an open J chart goes the same way.
globalThis.irtifaWorldLive=true;
globalThis.irtifaSurface=async()=>[1];
const open={meta:{width:300,height:300},img:canvasOf(300,300)};
chartDetails(open,[{name:'x',l:0,t:0,r:300,b:300}],300);
await new Promise(done=>open.refine(-150,-150,150,150,done));
assert.equal(sheets,2);
assert.equal(reads,0);
assert.equal(onCard+mixed,0);
same(open.img.pixels,expected(300,300,true));

// Closed while the worker has it: the square is not drawn.
let free;
busy=new Promise(done=>{free=done;});
const closed={meta:{width:300,height:300},img:canvasOf(300,300)};
chartDetails(closed,[{name:'x',l:0,t:0,r:300,b:300}],300);
closed.refine(-150,-150,150,150,()=>assert.fail('unexpected write'));
for (let i=0;i<50 && sheets<3;i++) await new Promise(done=>setTimeout(done,1));
assert.equal(sheets,3);
closed.cancel();
free();
await new Promise(done=>setTimeout(done,20));
assert.ok(!closed.img.pixels);
assert.equal(live,0,'every snapshot is closed');

// Pages with a coast: their masks, the cleaned pages and the sheet with a hole
// in it stay in main memory too. The atlas is the game's own.
const atlas=createAtlas('https://example.test/',async()=>[1],async()=>[1]);
globalThis.irtifaAtlas=Object.assign(async()=>null,{waterMask:atlas.waterMask});
globalThis.irtifaHasAsset=name=>name.startsWith('s2/');
let first=true;
globalThis.irtifaSurface=async()=>{const hole=first;first=false;return hole?null:[1];};
const coast=await movingChart(utm)({x:300000,z:0}).image();
assert.ok(masks>1);
assert.equal(coast.meta.opaque,false,'one page is missing');
assert.equal(coast.img.gpu,false);
const inland=masks;
const shore={meta:{width:300,height:300},img:canvasOf(300,300)};
chartDetails(shore,[{name:'s2/20/3640/820.webp',l:0,t:0,r:300,b:300}],300);
await new Promise(done=>shore.refine(-150,-150,150,150,done));
assert.equal(masks,inland+1);
assert.equal(onCard+mixed,0,'nothing is fetched from the graphics card');
assert.equal(reads,0);
assert.equal(live,0);
sheets=3;

// Left while the worker was away: the page does not do the work either.
const gone=new AbortController(), late=photo(300,300), was=late.pixels.slice();
busy=new Promise(done=>{free=done;});
const left=ink(late,null,gone.signal,null,false);
await new Promise(done=>setTimeout(done,5));
gone.abort();
assert.equal(await left,null);
free();
await new Promise(done=>setTimeout(done,20));
same(late.pixels,was);
const early=new AbortController(), cut=ink(late,null,early.signal,null,false);
early.abort();
assert.equal(await cut,null);
assert.equal(reads,0);
assert.equal(live,0);
sheets=3;

// A wide sheet keeps its softer colours, a small one its own.
for (const regional of [true,false])
  same((await ink(photo(300,300),null,undefined,tint,regional)).pixels,expected(300,300,true,regional));
assert.equal(sheets,5);
assert.equal(reads,0);

// A worker that fails, then none at all: the page grades it, in the same colours.
alone=true;
globalThis.Worker=class { postMessage(){queueMicrotask(()=>this.onmessage({data:null}));} terminate(){} };
for (const policy of ['silent','blocked']) {
  const {chartInk}=await import('../src/ui/chart-water.js?'+policy);
  same((await chartInk(photo(300,300),null,undefined,tint,false)).pixels,expected(300,300,true));
  globalThis.Worker=class { constructor(){throw Error('policy');} };
}
assert.equal(reads,2);
console.log('PASS cockpit chart and its details are graded off the page, in the same colours');
process.exit(0);
