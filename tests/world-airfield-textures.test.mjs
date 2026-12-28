// Exercise Three's real Source cache and disposal listeners in Node.
// No context, shaders, driver, pixels or audio devices are created.
import assert from 'node:assert/strict';
import { Group, RGBAFormat, UnsignedByteType } from 'three';
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js';
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { sample } from './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';

let uploads=0;
const info={memory:{textures:0}}, live=new Set();
const gl={
  RGBA:RGBAFormat, UNSIGNED_BYTE:UnsignedByteType, TEXTURE0:33984, TEXTURE_2D:3553,
  RGBA8:32856, SRGB8_ALPHA8:35907, texParameteri(){}, generateMipmap(){},
  createTexture() { const t={}; live.add(t); return t; },
  deleteTexture(t) { assert.ok(live.delete(t),'release each allocation once'); },
};
const state={
  bindTexture(type,t) { assert.ok(live.has(t),'no binding after deletion'); },
  activeTexture(){}, pixelStorei(){}, texStorage2D(){}, texSubImage2D(){uploads++;},
};
const cache=new WebGLTextures(gl,{has:()=>false},state,WebGLProperties(),
  {maxTextureSize:8192},{convert:k=>k},info);

function mount(record,streamed=false) {
  const group=new Group(), utm=freeGrid(record), {field,airport}=airportRecord(record,utm);
  const site=gameAirfield(group,{...field,streamed},[airport],utm,1);
  const texture=name=>group.getObjectByName(name)?.material.map;
  const {gate}=site;
  return {gate,dispose:()=>release(site,group),board:texture(gate.label),
    wall:texture('terminals'),pad:texture('gate-underlay'),ink:texture('gate-lead-in')};
}
function bind(row) {
  for (const map of [row.ink,row.pad,row.wall,row.board]) if (map) cache.setTexture2D(map,0);
}
// SBGR has a measured stand. Exercise generic apron sharing with two
// unassigned records, then ensure assigned stands keep their own paint.
const home=mount({...sample('SBGR'),id:'UNASSIGNED'});
bind(home);
assert.equal(uploads,4);
for (let i=0;i<4;i++) {
  const next=mount({...sample('EGLL'),id:'UNMAPPED'},true);
  assert.ok(home.gate.link && next.gate.link && home.gate.label===next.gate.label);
  bind(next);
  assert.equal(live.size,5,'just the different airport board requires a new upload');
  for (const key of ['ink','pad','wall']) {
    assert.notEqual(home[key],next[key],'independent '+key+' handle');
    assert.ok(home[key].source===next[key].source,'one source for '+key);
  }
  assert.notEqual(home.board.source,next.board.source,'retain both airport identifiers');
  next.dispose();
  assert.equal(live.size,4);
  bind(home);
}
assert.equal(uploads,8,'no re-upload on window changes');
const mapped=mount(sample('EGLL')),arrival=mount(sample('LFPG'));
bind(mapped);
bind(arrival);
assert.notEqual(mapped.ink.source,home.ink.source);
assert.notEqual(mapped.ink.source,arrival.ink.source,'preserve the selected gate number');
assert.equal(live.size,8);
home.dispose();
assert.equal(live.size,5);
bind(arrival);
mapped.dispose();
assert.equal(live.size,3);
arrival.dispose();
assert.equal(live.size,0);
assert.equal(info.memory.textures,0);
assert.equal(uploads,12);
console.log('PASS Three WebGL texture cache in Node, 12 uploads, 12 releases, distinct stand legends');
