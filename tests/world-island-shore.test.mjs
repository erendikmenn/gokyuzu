import assert from 'node:assert/strict';
import {vectors,tile} from './world-bridge-fixtures.mjs';
import {surveyCover} from '../src/maps/world/survey-cover.js';
import {paintLamps} from '../src/maps/world/night-paint.js';
import {coverShader} from '../src/maps/world/cover.js';

const outer=[[0,0],[4096,0],[4096,4096],[0,4096]];
const island=[[1430,1024],[1430,2038],[2370,2038],[2370,1024]];
const ctx=new Proxy({
  getImageData(){return {data:new Uint8ClampedArray(64*64*4)};},
}, {get:(target,name)=>target[name]??(()=>{})});
const job={...tile,size:64};
for (const [kind,type,expected] of [
  ['ocean',3,1],['ocean',2,0],['lake',3,0],['river',3,0],['canal',2,0],
]) {
  const bytes=vectors([],{water:[[{class:kind},[outer,island],type]]});
  assert.equal(surveyCover(ctx,bytes,job).counts.shore??0,expected,kind+' by day');
  assert.equal(paintLamps(ctx,bytes,job).shore??0,expected,kind+' by night');
}
assert.equal(surveyCover(ctx,vectors([]),job).counts.shore,undefined);
assert.match(coverShader,/uniform vec4 uCoverSlots\[25\]/);
console.log('PASS Only actual ocean polygons restore islands on day and night surveys');
