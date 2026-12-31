// A tile of the ground survey reaches the GPU in strips during flight. The
// slot is hidden until all of its rows belong to the new tile.
import assert from 'node:assert/strict';
import { createTerrainShared } from '../src/world-sf/terrain-material.js';
import {streamTiles} from '../src/maps/world/surface-stream.js';
import {coverLayer,coverPlan} from '../src/maps/world/cover.js';

const cell=360/16384,tileAt=t=>(t.x*31+t.y*17)%251+1;
globalThis.matchMedia=()=>({matches:false});
globalThis.irtifaStage={};
globalThis.irtifaHasAsset=()=>true;
globalThis.irtifaVector=async()=>new ArrayBuffer(8);
globalThis.OffscreenCanvas=class{};
let held=null;
globalThis.Worker=class {
  postMessage(job) {
    if(job.cancel)return;
    const send=()=>this.onmessage({data:{id:job.id,counts:{},rgba:new Uint8Array(job.size**2*4).fill(tileAt(job)).buffer}});
    if(held)held.push(send);else queueMicrotask(send);
  }
  terminate() {}
};
async function flight(ctx,compact=false) {
  const size=compact?512:768,side=compact?3:5,gpu=new Uint8Array(side*side*size);
  let bytes=0,uploads=0;
  const renderer={capabilities:{maxTextureSize:compact?4096:16384},initTexture() {},
    copyTextureToTexture(src,dst,region,at) {
      const {data,width,height}=src.image;
      assert.equal(data.length,width*height*4);assert.equal(width,size);assert.ok(at.y+height<=size);
      for(let row=0;row<height;row++)gpu[at.z*size+at.y+row]=data[row*width*4];
      bytes+=data.length;uploads++;
    }};
  const shared=createTerrainShared({rootMinX:0,rootMinZ:0});
  shared.uLandscape={value:1};
  const layer=coverLayer(renderer,shared,null,ctx),stats={},p={lat:0.01,lon:10+cell/2,altitudeM:600};
  const frame=async(dt=1/60)=>{
    bytes=uploads=0;
    layer.update(p,dt,p,stats);
    for(const [slot,c] of shared.uCoverSlots.value.slice(0,side*side).entries())if(c.x>=0)
      for(let row=0;row<size;row++)if(gpu[slot*size+row]!==tileAt(c))assert.fail('mixed rows in a visible slot');
    for(let i=0;i<8;i++)await new Promise(setImmediate);
    return bytes;
  };
  const settle=async()=>{let max=0,min=Infinity,n=0;do{const b=await frame();max=Math.max(max,b);if(b)min=Math.min(min,b);}while(++n<200&&(stats.coverRequests||stats.coverTiles<side*side));assert.ok(n<200,'all tiles arrive');
    assert.ok(shared.uCoverSlots.value.slice(0,side*side).every(c=>c.x>=0),'and all are visible');return {max,min};};
  return {p,ctx,stats,shared,layer,frame,settle,gpu,whole:size*size*4,uploads:()=>uploads};
}

for(const compact of [false,true]) {
  const f=await flight({playable:true},compact),limit=256*4*Math.sqrt(f.whole/4);
  assert.equal((await f.settle()).min,f.whole,'the first view arrives as fast as it can');
  // Straight flight over many cells, and an oblique one.
  for(const [dx,dy] of [[1,0],[.7,.7]]) {
    let max=0,least=99;
    for(let i=0;i<600;i++) {
      f.p.lon+=dx*cell/120;f.p.lat+=dy*cell/120;
      max=Math.max(max,await f.frame());assert.ok(f.uploads()<=1);
      assert.ok(f.stats.cover,'the cell under the aircraft is never missing');
    }
    assert.ok(max>0&&max<=limit,'one strip per frame, got '+max);
    await f.settle();
  }
  // Turn back when a tile is halfway.
  let found=false;
  for(let i=0;i<400&&!found;i++) {
    f.p.lon+=cell/120;found=await f.frame()>0;
  }
  assert.ok(found);
  for(let i=0;i<3;i++){f.p.lon-=cell*.2;await f.frame();}
  await f.settle();
  // A cut to a camera one cell away, or another quality, fills the view.
  f.p.lon+=cell*1.1;
  assert.equal((await f.settle()).min,f.whole,'short jump');
  f.ctx.quality={id:'low'};
  assert.equal((await f.settle()).min,f.whole,'quality');
  // Night replaces all pixels without a jump: still in strips.
  f.shared.uNight={value:1};
  assert.ok((await f.settle()).max<=limit);
  // Down through the height limit is no jump, across the globe is one.
  f.p.altitudeM=6000;await f.frame();f.p.lon+=cell*9;
  for(let i=0;i<9;i++)await f.frame();
  f.p.altitudeM=600;f.p.lon+=cell*40;
  assert.equal((await f.settle()).min,f.whole);
  f.p.altitudeM=6000;
  for(let i=0;i<300;i++){f.p.lon+=cell/20;await f.frame();}
  f.p.altitudeM=600;
  assert.ok((await f.settle()).max<=limit);
  f.p.lat=20;
  assert.equal((await f.settle()).min,f.whole,'north is a jump too');
  // At 20 frames per second a tile still takes one frame. One long frame
  // alone changes nothing.
  for(let i=0;i<200;i++)await f.frame(.05);
  let slow=0;
  for(let i=0;i<120;i++){f.p.lon+=cell/20;slow=Math.max(slow,await f.frame(.05));}
  assert.equal(slow,f.whole);
  for(let i=0;i<300;i++)await f.frame();
  slow=0;
  for(let i=0;i<900;i++){f.p.lon+=cell/20;slow=Math.max(slow,await f.frame(i%37===36?.3:1/60));}
  assert.ok(slow<=limit,'hitch');
  f.p.lon=179.999;await f.settle();
  f.p.lon=-179.999;
  assert.ok((await f.settle()).max<=limit,'the date line is no jump');
  f.layer.dispose();
}
for(const fps of [20,25,30,40,60]) {
  // Accelerated flight, 4 km/s at an angle: at any supported frame rate the
  // cell under the aircraft and its neighbours are there.
  const f=await flight({playable:true}),step=4000/fps/40075017*360*.707;
  await f.settle();
  for(let i=0;i<4*fps;i++)await f.frame(1/fps);
  let whole=0;const count=8*fps;
  for(let i=0;i<count;i++) {
    f.p.lon+=step;f.p.lat+=step;await f.frame(1/fps);
    const x=Math.floor((f.p.lon+180)/cell),y=Math.floor((1-Math.asinh(Math.tan(f.p.lat*Math.PI/180))/Math.PI)*8192);
    const near=f.shared.uCoverSlots.value.slice(0,25).filter(c=>c.x>=0&&Math.abs(c.x-x)<2&&Math.abs(c.y-y)<2);
    if(near.length===9)whole++;
    assert.ok(f.stats.cover);
  }
  assert.ok(whole>count*.98,`${fps} fps: ${whole} of ${count}`);
  f.layer.dispose();
}
{
  // Behind the loading screen nothing is split.
  const f=await flight({playable:false});
  f.p.lon+=cell;await f.settle();f.p.lon+=cell;
  assert.equal((await f.settle()).min,f.whole);
  f.layer.dispose();
}
{
  // A tile that a corridor puts back is not kept half sent.
  let closed=0;
  const parts=streamTiles(async()=>({close(){closed++;}}),(t,image)=>{image.sent=1;return false;},()=>{},()=>false);
  const t={slot:0,n:14,key:'a',score:0};
  parts.plan([t]);await new Promise(setImmediate);parts.tick(.016);
  parts.plan([{slot:1,n:14,key:'b',score:0}],[t]);
  assert.equal(closed,1);
  parts.dispose();
}
{
  // The new plan is back at the old tile when half of it is overwritten.
  let left=0;
  const log=[],image=()=>({close(){}});
  const q=streamTiles(async t=>image(t),t=>{log.push(t.key);return left-->0?false:undefined;},()=>{});
  const old=[{slot:0,n:14,key:'old',score:0}],next=[{slot:0,n:14,key:'new',score:0}];
  const run=async n=>{while(n--){await new Promise(setImmediate);q.tick(.016);}};
  q.plan(old);await run(3);
  assert.equal(q.stats.loaded,14);
  q.plan(next);left=2;await new Promise(setImmediate);q.tick(.016);
  assert.equal(q.stats.loaded,0);
  left=0;q.plan(old);await run(3);
  assert.deepEqual(log,['old','new','old']);
  assert.equal(q.stats.loaded,14);
  q.dispose();
}
console.log('PASS ground survey strips: hidden until complete, dropped plans, night, jumps, date line');
