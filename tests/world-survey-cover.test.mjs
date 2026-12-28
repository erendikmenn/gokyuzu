import assert from 'node:assert/strict';
import * as T from 'three';
import { vectors } from './world-bridge-fixtures.mjs';
import { streetField, streetWidth } from '../src/maps/world/street-field.js';
import { surveyCover } from '../src/maps/world/survey-cover.js';
import { flightMaterial } from '../src/maps/world/survey-material.js';
import { streetSurface } from '../src/world-sf/street-surface.js';
import { createTerrainShared } from '../src/world-sf/terrain-material.js';

// Device rect is exactly 64 by 64 metres. Project the reference street
// onto pixel centres; distances in the shader are bilinear in linear RGB.
const size=64,ppm=1,extent=2*size;
const street=(p,...rings)=>[{extent,properties:p,loadGeometry(){return rings.map(line=>line.map(([x,y])=>({x,y})));}},streetWidth(p)];
const pixel=(pixels,x,y)=>pixels.subarray(4*(y*size+x),4*(y*size+x)+4);
const distance=v=>{
  const x=v[0]/255;
  return 6-14*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
};
const image=()=>new Uint8ClampedArray(size*size*4);
const primary=street({class:'primary'},[[-9,61],[137,61]]);
const minor=street({class:'minor'},[[65,-3],[65,151]]);
const first=image(),second=image();
streetField(first,size,ppm,[primary,minor]);
streetField(second,size,ppm,[minor,primary]);
for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
  const d=Math.min(Math.abs(y-30)-5,Math.abs(x-32)-2.8,6);
  assert.ok(Math.abs(distance(pixel(first,x,y))-d)<.07,'signed metres at the at-grade crossing');
  assert.equal(pixel(first,x,y)[0],pixel(second,x,y)[0],'the junction is independent of drawing order');
}
assert.equal(pixel(first,20,30)[3],64);
assert.equal(pixel(first,32,8)[3],96);
const paint=[...Array(size).keys()].filter(x=>pixel(first,x,30)[1]);
assert.ok(paint.length>=14&&paint.length<30,'dashes leave regular gaps');
// Opposite gutter texels coincide at a tile boundary. Include an oblique
// road because an axis-aligned crossing alone can hide a half-texel shift.
const east=image(),west=image();
const side=offset=>street({class:'minor'},[[61-offset,13],[195-offset,91]]);
streetField(west,size,ppm,[side(0)],1);
streetField(east,size,ppm,[side(extent)],1);
for(let y=0;y<size;y++)for(let x=0;x<2;x++)
  assert.deepEqual(pixel(west,x+size-2,y),pixel(east,x,y));
const elevated=image();
for(let i=2;i<elevated.length;i+=4)elevated[i]=255;
streetField(elevated,size,ppm,[street({class:'secondary',brunnel:'bridge'},[[-3,-3],[147,147]])]);
for(let i=0;i<size;i++) {
  const p=pixel(elevated,i,i);
  assert.equal(p[2],255,'raised deck keeps the water mask beneath it');
  assert.equal(p[3],192,'raised deck uses the concrete class');
  assert.ok(Math.abs(distance(p)+4.25)<.07);
}
for(const props of [{class:'path',subclass:'footway'},{class:'transit',subclass:'subway'},{class:'rail'}]) {
  const path=image();
  streetField(path,size,ppm,[street({...props,brunnel:'bridge'},[[-3,-3],[147,147]])]);
  assert.equal(pixel(path,32,32)[3],192,'the crossing owns this path above the water');
}
const loops=image();
streetField(loops,size,ppm,[street({class:'tertiary'},[[1,41],[17,41],[17,41]],[[95,41],[127,41]])]);
assert.equal(distance(pixel(loops,30,20)),6,'disjoint ways, including zero-length segments, stay disjoint');

const line=[[0,0],[4096,4096]];
const src=vectors([
  [{class:'motorway',ramp:1},line],
  [{class:'rail'},line],
  [{class:'service',indoor:'yes'},line],
  [{class:'minor',layer:-1},line],
  [{class:'trunk',brunnel:'tunnel'},line],
  [{class:'tertiary',brunnel:'bridge'},line],
  [{class:'service',indoor:1},line],
  [{class:'minor',subclass:'platform'},line],
  [{class:'primary',subclass:'corridor'},line],
]);
const ctx=new Proxy({getImageData:()=>({data:image()})},{get:(o,k)=>o[k]??(()=>{})});
const {counts,rgba}=surveyCover(ctx,src,{lat:47,z:14,size});
assert.equal(rgba.byteLength,size*size*4);
assert.deepEqual([counts.roads,counts.rail,counts.bridges],[2,1,1]);
assert.equal(streetWidth({class:'motorway',ramp:1}),5);
assert.equal(streetWidth({class:'primary',brunnel:'tunnel'}),0);
assert.equal(streetWidth({class:'misc'}),0);

const area=[[300,300],[3800,300],[3800,3300],[300,3300]];
const fills=[];
ctx.fill=()=>fills.push(ctx.fillStyle);
surveyCover(ctx,vectors([[{class:'bridge',brunnel:'bridge'},area,3]],{water:[[{class:'river'},area,3]]}),
  {lat:42,z:14,size});
assert.deepEqual(fills,['#0000ff'],'the 3D platform must not fill the river with another road');
const material=flightMaterial({daylight:true,quality:{deviceClass:'desktop'}},
  createTerrainShared({rootMinX:0,rootMinZ:0}));
const shader={...T.ShaderLib.standard,uniforms:{}};
material.onBeforeCompile(shader);
const frag=shader.fragmentShader;
assert.ok(frag.includes(streetSurface),'the same local asphalt and kerb material');
assert.ok(frag.includes('float rd=6.-14.*features.r;'));
assert.ok(frag.indexOf('uniform sampler2D uDetailTex;')<frag.indexOf('vec4 worldPhoto()'));
assert.ok(frag.includes('streetLights=features.rgb*features.a*coverage;'));
assert.ok(!frag.includes('uniform sampler2D uImg;'));
material.dispose();
console.log('PASS signed street distances, intersections, class coverage, bridges, native street surface and night controls');
