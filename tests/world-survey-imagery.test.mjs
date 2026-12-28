import assert from 'node:assert/strict';
import * as T from 'three';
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
  getContext(){return {canvas:this,clearRect(){},drawImage(){},getImageData(){return {data:new Uint8Array(128*128*4)};}};}
};
const u={},copies=[];
const renderer={initTexture(){},copyTextureToTexture(t,d,_,off){copies.push(off.z);assert.ok(d.isDataArrayTexture);}};
const layer=createSurveyImagery(renderer,u,{id:'high'});
for(let i=0;i<36;i++){layer.update(p,.17);await new Promise(resolve=>setImmediate(resolve));}
assert.equal(layer.water(p),true);
assert.equal(layer.water({...p,lon:-152}),null,'no stale reuse when slot collides');
assert.equal(layer.stats.colourSource,'istanbul-s2-50');
assert.ok(issued<=18);
assert.equal(copies.length,18);
assert.equal(u.uWorldImages.value.colorSpace,T.SRGBColorSpace);
layer.dispose();
assert.equal(issued,closed);
console.log('PASS bounded 40-slot survey array, date line, height, mobile, water coverage and disposal');
