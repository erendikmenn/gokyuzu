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
assert.equal(await retry({x:13000,z:-28000}).image(),null);
fail=false;
assert((await retry({x:22500,z:-28000}).image()).img);
retry.dispose();
assert(masked.every(c=>!c.width&&!c.height));
assert.equal(opened,closed);
console.log('PASS HUD overlap, exact redraw, bounded retention, cancellation and retry');
