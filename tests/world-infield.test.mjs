import assert from 'node:assert/strict';
import { Group } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { createSurveyImagery } from '../src/maps/world/survey-imagery.js';
import { sample } from './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';

// Approximate the measured 20/degree page means. A coast has warm
// land to the east and transparent water to the west.
const land=[143,142,124,255], sand=[206,198,183,255], snow=[232,236,243,255];
const rgba=new Uint8Array(512*512*4);
let copies=0,reads=0;
globalThis.irtifaHasAsset=id=>id.startsWith('s2/20/');
globalThis.irtifaSurface=async id=>globalThis.irtifaHasAsset(id)?new Uint8Array(1):null;
globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
globalThis.OffscreenCanvas=class {
  getContext(){return {drawImage(){},clearRect(){},getImageData(){reads++;return {data:rgba};}};}
};
const renderer={initTexture(){},copyTextureToTexture(){copies++;}};
const layer=createSurveyImagery(renderer,{}, {id:'low'});
const point={lon:2.5591,lat:49.0017,altitudeM:400};
async function survey(pixel,cols=512) {
  rgba.fill(0);
  for(let y=0;y<512;y++)for(let x=512-cols;x<512;x++)rgba.set(pixel,4*(y*512+x));
  // Jump by a multiple of the page ring's period. Never use an evicted
  // tone just because the geographical tags select the same slot.
  const old={...point};
  point.lon+=.3;
  for(let i=0;i<42;i++){layer.update(point,.17);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(layer.infield(old),null);
  assert.equal(reads,copies,'no extra bitmap readback for the palette');
  return layer.infield(point);
}
const grass=await survey(land);
assert.deepEqual(grass,{dry:0,pale:0,snow:0,mix:1});
const pale=await survey(sand,128);
assert.equal(layer.water(point),true);
assert.equal(pale.pale,1);
assert.equal(pale.snow,0);
assert.equal(await survey(sand,8),null);
assert.equal(await survey(snow,0),null);
const white=await survey(snow);
assert.equal(white.snow,1);
layer.dispose();
assert.equal(layer.infield(point),null);

const record=sample('LFPG'),utm=freeGrid(record);
const {field,airport}=airportRecord(record,utm);
for(const stock of [false,true]) {
  const root=new Group();
  let tone=null;
  const site=gameAirfield(root,field,[airport],utm,0,{
    renderer:{isWebGPURenderer:stock,capabilities:{maxTextureSize:16384}},
    infield:()=>tone,
  });
  site.update(site.gate);
  const shoulder=root.getObjectByName('taxi-verge').material;
  const runway=root.getObjectByName('LFPG 08L/26R').children[0].material;
  const markings=root.getObjectByName('runway-markings').material;
  const paint=markings.color.clone();
  assert.equal(shoulder.color.getHex(),0x797c55);
  tone={...pale,mix:.5};
  site.update(site.gate);
  const first=shoulder.color.r;
  tone=pale;
  site.update(site.gate);
  assert.ok(shoulder.color.r>first && shoulder.color.r>shoulder.color.g);
  assert.ok(shoulder.opacity<.6);
  if(stock)assert.ok(runway.opacity<.08);
  else assert.ok(runway.color.equals(shoulder.color));
  const last=shoulder.color.clone();
  tone=null;
  site.update(site.gate);
  assert.ok(last.equals(shoulder.color),'a settled palette survives slot eviction');
  assert.ok(markings.color.equals(paint),'paint stays independent of the land');
  release(site,root);
}
console.log('PASS survey-aligned infields, coast, snow, recycled slots, stock and WebGL');