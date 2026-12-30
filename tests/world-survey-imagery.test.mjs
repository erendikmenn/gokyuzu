import assert from 'node:assert/strict';
import * as T from 'three';
import { createAtlas } from '../src/maps/world/world-atlas.js';
import { createSurveyImagery, photoPlan } from '../src/maps/world/survey-imagery.js';

const p={lon:179.99998,lat:5.88,altitudeM:1400};
const all=photoPlan(p,1200,1,0,()=>true);
assert.equal(all.length,40);
assert.equal(new Set(all.map(t=>t.slot)).size,40);
assert.ok(all.every(t=>t.slot<40 && t.slot>=0));
assert.ok(all.some(t=>t.n===50 && t.x===0));
assert.equal(photoPlan(p,1200,1,0,()=>true,false).length,31);
assert.equal(photoPlan(p,7800,1,0,()=>true).length,22);
assert.equal(photoPlan(p,1200,0,0,()=>false).length,27);
let issued=0,closed=0;
const has=id=>id.startsWith('s2/20/')||id.startsWith('s2/50/');
globalThis.irtifaHasAsset=has;
globalThis.irtifaSurface=async id=>{if(!has(id))return null;issued++;return new Uint8Array(7);};
globalThis.createImageBitmap=async()=>({width:512,height:512,close(){closed++;}});
globalThis.OffscreenCanvas=class {
  constructor(w,h){this.width=w;this.height=h;}
  getContext(){return {canvas:this,clearRect(){},drawImage(){},getImageData(){return {data:new Uint8Array(this.canvas.width*this.canvas.height*4)};}};}
};
const u={},copies=[];
const renderer={initTexture(){},copyTextureToTexture(t,d,_,off){copies.push(off.z);assert.ok(d.isDataArrayTexture);}};
const layer=createSurveyImagery(renderer,u,{id:'high'});
for(let i=0;i<36;i++){layer.update(p,.17);await new Promise(resolve=>setImmediate(resolve));}
assert.equal(layer.water(p),true);
assert.equal(layer.water({...p,lon:-152}),null,'no stale reuse when slot collides');
assert.equal(layer.stats.colourSource,'survey-50');
assert.equal(layer.stats.colourPage,'s2/50/17999/4206.webp');
assert.ok(issued<=18);
assert.equal(copies.length,18);
assert.equal(u.uWorldImages.value.colorSpace,T.SRGBColorSpace);
layer.dispose();
assert.equal(issued,closed);
console.log('PASS bounded 40-slot survey array, date line, height, mobile, water coverage and disposal');

// The active 50/° page contains a one-texel pier and isolated water
// texels. The 20/° parent is wet everywhere, including under the pier.
let reads=0,mode=1;
// Keep all eight neighbours installed so the protected bits exercise
// a fully visible fine page, independently of the edge fade fixtures.
const active=id=>id==='s2/50/'+(8997+mode*3)+'/4500.webp';
globalThis.irtifaHasAsset=id=>id.startsWith('s2/20/')||id.startsWith('s2/50/');
globalThis.irtifaSurface=async id=>globalThis.irtifaHasAsset(id)?new Uint8Array([active(id)?mode:0]):null;
globalThis.createImageBitmap=async blob=>({
  width:512,height:512,mode:new Uint8Array(await blob.arrayBuffer())[0],close(){}
});
const wet=new Set([0,1,4,5,6,7,8,10,11,14,16,511,512,513,1023,512*512-1]);
globalThis.OffscreenCanvas=class {
  constructor(w,h){assert.deepEqual([w,h],[512,512]);}
  getContext(){return {
    clearRect(){},drawImage(image){this.mode=image.mode;},
    getImageData(){
      reads++;
      const data=new Uint8Array(512*512*4);
      if(this.mode===0)return {data};
      data.fill(80);
      if(this.mode===1)for(const i of wet)data[i*4+3]=79;
      if(this.mode===2)data[2*4+3]=0;
      return {data};
    },
  };}
};
const center=i=>({lon:(3*(mode-1)+(i%512+.5)/512)/50,lat:-(Math.floor(i/512)+.5)/512/50,altitudeM:500});
const coverage=createSurveyImagery(renderer,{}, {id:'high'});
const settle=async()=>{
  for(let i=0;i<30;i++){coverage.update(center(0),.17);await new Promise(resolve=>setImmediate(resolve));}
};
await settle();
assert.equal(coverage.stats.waterMaskKiB,32);
const loaded=reads;
for(const i of [...Array(1030).keys(),512*512-1,512*512-2])assert.equal(coverage.water(center(i)),wet.has(i),'bit '+i);
assert.equal(reads,loaded,'sampling never reads or allocates another canvas image');
mode++;
await settle();
assert.equal(coverage.stats.waterMaskKiB,32);
assert.equal(coverage.water(center(0)),false,'evicted bit at slot start');
assert.equal(coverage.water(center(512*512-1)),false,'evicted bit at slot end');
assert.equal(coverage.water(center(2)),true,'new wet bit');
mode++;
await settle();
assert.equal(coverage.water(center(2)),false,'uniform dry source over wet parent');
assert.equal(coverage.stats.waterMaskKiB,0);
coverage.dispose();
assert.equal(coverage.water(center(0)),null);
delete globalThis.OffscreenCanvas;
const headless=createSurveyImagery(renderer,{}, {id:'high'});
for(let i=0;i<20;i++){headless.update(center(0),.17);await new Promise(resolve=>setImmediate(resolve));}
assert.equal(headless.water(center(2)),null);
headless.dispose();
console.log('PASS exact coast masks, 1 px islands, slot reuse, dry parent override and missing canvas');

// Advertised local survey unavailable. A successful atlas crop must
// behave like its real neighbours even while the native key is known.
globalThis.irtifaHasAsset=id=>id.startsWith('s2/1/');
globalThis.irtifaSurface=async id=>id==='s2/1/184/39.webp'?new Uint8Array([1]):null;
globalThis.createImageBitmap=async bytes=>{
  const size=bytes.size===2?1202:512;
  return {width:size,height:size,close(){}};
};
globalThis.OffscreenCanvas=class {
  getContext(){return {canvas:this,drawImage(){},clearRect(){},getImageData(){return {data:new Uint8Array(512*512*4).fill(255)};}};}
  transferToImageBitmap(){return {width:512,height:512,close(){}};}
};
globalThis.irtifaAtlas=createAtlas('https://local.invalid/',async()=>new Uint8Array([2,3]));
const view={}, border=createSurveyImagery(renderer,view,{id:'high'});
const belgium={lon:3.79,lat:50.9,altitudeM:8488};
for(let i=0;i<48;i++){border.update(belgium,.17);await new Promise(resolve=>setImmediate(resolve));}
assert.equal(border.stats.colourSource,'bmng');
assert.equal(border.stats.colourPage,'atlas40/36-7');
assert.equal(border.water(belgium),null,'the fallback atlas has no survey alpha');
border.update({...belgium,lon:4.1},.01);
assert.equal(border.stats.colourSource,'survey-1');
assert.equal(border.stats.colourPage,'s2/1/184/39.webp');
assert.equal(border.water({...belgium,lon:4.25}),false,'a visible 1/degree survey can confirm dry land');
border.update({...belgium,lon:7.1},.01);
assert.equal(border.stats.colourSource,'overview');
assert.equal(border.stats.colourPage,null,'no stale survey page after crossing the slot boundary');
const adjacent=view.uPhotoPage.value;
assert.equal(adjacent[183%3+3*(39%3)].w,1);
assert.equal(adjacent[184%3+3*(39%3)].w,2);
border.dispose();
// A missing survey and an unavailable packed atlas may still yield an
// older 15-degree sheet. Do not label that sheet as a Sentinel page.
globalThis.fetch=async()=>new Response(new Uint8Array([4,5,6]));
globalThis.createImageBitmap=async()=>({width:902,height:902,close(){}});
globalThis.irtifaAtlas=createAtlas('https://local.invalid/');
const legacy=createSurveyImagery(renderer,{}, {id:'low'});
for(let i=0;i<24;i++){legacy.update(belgium,.17);await new Promise(resolve=>setImmediate(resolve));}
assert.equal(legacy.stats.colourSource,'legacy-atlas');
assert.equal(legacy.stats.colourPage,'atlas/12-2.webp');
legacy.dispose();
globalThis.irtifaHasAsset=id=>id.startsWith('v1/4/');
globalThis.irtifaSurface=async id=>id.startsWith('v1/4/')?new Uint8Array([2]):null;
globalThis.createImageBitmap=async bytes=>({width:512,height:512,close(){}});
const live=createSurveyImagery(renderer,{}, {id:'low'});
for(let i=0;i<24;i++){live.update(belgium,.17);await new Promise(resolve=>setImmediate(resolve));}
assert.equal(live.stats.colourSource,'s2-4');
assert.equal(live.stats.colourPage,'v1/4/735/156.webp');
live.dispose();
delete globalThis.irtifaAtlas;
delete globalThis.OffscreenCanvas;
console.log('PASS actual atlas fallback and neighbouring survey remain distinguishable');
