// Real moving-sheet projection, with tiny synthetic bitmap operations.
import assert from 'node:assert/strict';
import { movingChart } from '../src/maps/world/game-chart.js';

const scale=111320;
const grid={
  inv(x,y){return {lon:x/scale,lat:y/111132};},
  fwd(lon,lat){return [lon*scale,lat*111132];}
};
const masked=[],requests=new Map(),mix=[];
let delay,opened=0,closed=0,fail=false;
globalThis.irtifaHasAsset=name=>name.startsWith('s2/');
globalThis.irtifaSurface=async name=>{
  requests.set(name,1+(requests.get(name)||0));
  if(delay)await delay;
  return fail ? null : new Uint8Array(1);
};
globalThis.irtifaAtlas=async()=>null;
globalThis.irtifaAtlas.waterMask=async()=>({width:512,close(){}});
globalThis.createImageBitmap=async()=>{
  opened++;
  return {width:512,height:512,close(){closed++;}};
};
globalThis.document={createElement(){
  const canvas={width:0,height:0};
  const ctx={
    fillRect(){},drawImage(src,...args){
      if(canvas.width===768 && args.length===4) {
        assert(src.width===512&&src.height===512);
        mix.push(args);
      }
    },
    getImageData(){return {data:new Uint8ClampedArray([120,60,32,255])};},
    putImageData(){if(canvas.width===512)masked.push(canvas);}
  };
  canvas.getContext=()=>ctx;
  return canvas;
}};

const chart=movingChart(grid);
const first=await chart({x:32000,z:43000}).image();
const count=opened;
assert(first.img && count>5);
const old=mix.splice(0);
const second=await chart({x:41100,z:43000}).image();
assert(second.img!==first.img);
assert(mix.length>=old.length-3,'paint every overlapping page');
assert.notDeepEqual(old,mix,'offsets must follow the new chart centre');
assert(opened-count<count/2,'reuse decoded overlap instead of recropping every page');
for(let x=60000;x<470000;x+=11300) {
  await chart({x,z:43000}).image();
  assert(masked.filter(c=>c.width).length<=16);
  assert.equal(opened,closed);
}
assert(masked.some(c=>c.width===0));
chart.dispose();
assert(masked.every(c=>!c.width&&!c.height));
assert(first.img.width===768,'the published chart has independent storage');

// A cancelled region must never retain a late result. The next run is
// isolated, and a failed surface is retried on the next moving sheet.
let release;
delay=new Promise(resolve=>{release=resolve;});
const other=movingChart(grid);
const flight=other({x:10000,z:-28000}).image();
other.dispose();
release();
await flight;
assert(masked.every(c=>!c.width&&!c.height));
const retry=movingChart(grid);
fail=true;
const place={x:13000,z:-28000},hud=retry(place),initial=hud.image;
assert.equal(await initial(),null);
assert.equal(hud.image,initial,'a stationary HUD must not retry each frame');
fail=false;
const image=await retry(place).image();
assert.ok(image.img);
assert.notEqual(hud.image,initial,'publish J recovery to the HUD once');
assert.equal(await hud.image(),image);
assert((await retry({x:22500,z:-28000}).image()).img);
retry.dispose();
assert(masked.every(c=>!c.width&&!c.height));
assert.equal(opened,closed);
console.log('PASS HUD overlap, exact redraw, bounded retention, cancellation and retry');


// The first pan can arrive while the atlas is offline. Its failed job
// must not permanently poison a stationary chart or erase a later result.
let calls=0;
globalThis.irtifaAtlas.drawChartPage=async()=>{calls++;return !fail;};
const broad=movingChart(grid,430000),region=broad(place);
fail=true;
const blocked=region.image();
assert.equal(region.image(),blocked);
assert.equal(await blocked,null);
assert(calls>0);
assert.equal(region.cancel(),true,'reopen J after an empty chart');
fail=false;
const again=broad(place).image();
assert.notEqual(again,blocked);
assert.equal(region.image(),again);
assert.ok((await again).img);
assert.equal(region.cancel(),false,'keep a successful sheet');
assert.equal(region.image(),again);
const next=broad({x:120000,z:75000});
let resume;
const held=new Promise(r=>{resume=r;});
globalThis.irtifaAtlas.drawChartPage=()=>held;
const interrupted=next.image();
assert.equal(next.cancel(),true);
globalThis.irtifaAtlas.drawChartPage=async()=>true;
const fresh=next.image();
assert.ok((await fresh).img);
resume(false);
assert.equal(await interrupted,null);
assert.equal(next.image(),fresh);
broad.dispose();
console.log('PASS complete loss, same-coordinate recovery, warm reuse and stale cancellation');
