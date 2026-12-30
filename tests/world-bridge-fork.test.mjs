import assert from 'node:assert/strict';
import { bridgePaths } from '../src/maps/world/bridge-paths.js';
import { vectors,road,tile } from './world-bridge-fixtures.mjs';
const trunk={...road,class:'motorway',layer:2};
const slip={...trunk,ramp:1};
const origin=[1770,2050],axis=[2200,2050];
const join=(rise,{level=2,move=0,reverse=false}={})=>{
  const lane=[[origin[0]+move,origin[1]],[origin[0]+15,origin[1]+rise]];
  const pair=[[trunk,[origin,axis]],[{...slip,layer:level},reverse?lane.reverse():lane]];
  return bridgePaths(vectors(reverse?pair.reverse():pair),tile);
};
for(const reverse of [false,true]) {
  const inside=join(4,{reverse});
  assert.equal(inside.length,1,'no parapet between lanes within the same deck width');
  assert.equal(inside[0].width,14);
  assert.equal(join(8,{reverse}).length,2,'the actual curb projects beyond the main structure');
  assert.equal(join(4,{reverse,level:1}).length,2,'different bridge layers');
  assert.equal(join(4,{reverse,move:1}).length,2,'no common end');
}
console.log('PASS short fork inside a shared motorway slab, departure beyond its kerb, separate layers and endpoints');
