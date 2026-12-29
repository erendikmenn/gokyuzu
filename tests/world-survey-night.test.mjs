import assert from 'node:assert/strict';
import * as T from 'three';
import { vectors,tile } from './world-bridge-fixtures.mjs';
import { lampClass,paintLamps,neighbourhoodPixels } from '../src/maps/world/night-paint.js';
import { flightMaterial } from '../src/maps/world/survey-material.js';
import { NIGHT_GROUND_FRAG } from '../src/world-sf/night_ground.js';
import { createTerrainShared } from '../src/world-sf/terrain-material.js';

const way=[[160,246],[2770,2620],[3800,3510]];
const bridge={class:'trunk',brunnel:'bridge',layer:1};
const river=[[100,100],[4000,100],[4000,4000],[100,4000]];
function paint(roads,other={}) {
  let moved=0;
  const stroke=[],fill=[];
  const ctx={drawImage(){},save(){},restore(){},beginPath(){},moveTo(){moved++;},lineTo(){},closePath(){},rect(){},setLineDash(){},
    fill(rule){fill.push([this.globalCompositeOperation,rule]);},
    stroke(){stroke.push([this.strokeStyle,this.globalCompositeOperation,this.lineWidth]);}};
  const counts=paintLamps(ctx,vectors(roads,other),{...tile,size:766});
  return {stroke,fill,counts,moved};
}
for(const props of [bridge,{class:'bridge'},{class:'secondary',brunnel:'bridge'}]) {
  assert.equal(lampClass(props),'deck');
  const result=paint([[props,way]]);
  assert.equal(result.counts.bridges,1);
  assert.equal(result.counts.roads,0);
  assert.equal(result.stroke.length,0,'the lit bridge deck owns the only lamps');
}
for(const props of [{class:'trunk',brunnel:'tunnel'},{class:'trunk',layer:-1},
  {class:'primary',covered:'yes'},{class:'motorway',indoor:1}])
  assert.equal(paint([[props,way]]).stroke.length,0);
const artery=paint([[{class:'motorway'},way],[bridge,way]],{water:[[{class:'river'},river,3]]});
assert.equal(artery.counts.roads,1);
assert.equal(artery.counts.bridges,1);
assert.ok(artery.stroke.length>0);
assert.ok(artery.stroke.every(([color,mode,width])=>mode==='lighten'&&color.startsWith('#00')&&width>0));
assert.deepEqual(artery.fill.at(-1),['destination-out','evenodd'],'water is masked after roads');
const prev=globalThis.OffscreenCanvas;
globalThis.OffscreenCanvas=class {
  getContext(){return {putImageData(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};}};}
};
try {
  const neighbourhood=paint([[{class:'minor'},way]],{building:[[{render_height:18},river,3]]});
  assert.equal(neighbourhood.counts.buildings,1);
  assert.equal(neighbourhood.counts.roads,1);
  assert.ok(neighbourhood.stroke.every(([color])=>color.slice(3,5)==='00'));
  assert.equal(paint([[{class:'minor'},way]]).counts.roads,0,'unpopulated minor road');
} finally {
  if(prev)globalThis.OffscreenCanvas=prev;
  else delete globalThis.OffscreenCanvas;
}
const field=new Uint16Array(64**2), pixels=new Uint8ClampedArray(66**2*4);
const rgb=(x,y)=>Array.from(pixels.slice((y*66+x)*4,(y*66+x)*4+3));
field[31*64+31]=1;
neighbourhoodPixels(field,pixels);
assert.ok(rgb(32,32)[2]>rgb(32,33)[2]&&rgb(32,33)[2]>rgb(33,33)[2]);
assert.deepEqual(rgb(30,32),[0,0,0],'no lamp where there is no block');
assert.deepEqual(rgb(32,31),rgb(31,32),'same radiance on both axes');
field.fill(4096);
neighbourhoodPixels(field,pixels);
assert.ok(rgb(32,32)[2]<=137&&rgb(32,32)[0]<96,'limit indirect light on dense city blocks');
assert.deepEqual(rgb(0,0),rgb(32,32),'gutter extends the neighbourhood');
field.fill(0);
neighbourhoodPixels(field,pixels);
assert.deepEqual(rgb(32,32),[0,0,0],'no spill from previous tile');
const mapped=paint([[{class:'minor'},way]],{landuse:[[{class:'residential'},river,3]]});
assert.equal(mapped.counts.roads,1,'mapped residential area even on a tile without building polygons');
assert.equal(mapped.fill.length,0,'a residential boundary alone must not illuminate empty ground');
for(const kind of ['commercial','industrial','retail']) {
  const site=paint([],{landuse:[[{class:kind},river,3]]});
  assert.deepEqual(site.fill,[['lighten','evenodd']],kind+' site lighting is independent of housing');
}
const srgb=parseInt(mapped.stroke[2][0].slice(1,3),16)/255;
assert.ok(((srgb+.055)/1.055)**2.4>.2,'the SF contrast curve preserves lit minor streets');
const shared=createTerrainShared({rootMinX:0,rootMinZ:0});
const m=flightMaterial({daylight:false,nightK:1,quality:{deviceClass:'desktop'}},shared);
const sh={...T.ShaderLib.standard,uniforms:{}};
m.onBeforeCompile(sh);
assert.ok(sh.fragmentShader.includes(NIGHT_GROUND_FRAG),'native reflected rays and emission response');
assert.equal(sh.fragmentShader.match(/vec2 sfNightLod\(/g)?.length,1);
assert.ok(sh.fragmentShader.includes('image.a*=1.-coverage*(1.-features.a);'));
assert.ok(!sh.fragmentShader.includes('totalEmissiveRadiance+=streetLights*1.10'));
m.dispose();
console.log('PASS native night photometry, water mask, arterial channels and exclusive deck lighting');
