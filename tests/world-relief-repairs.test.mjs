import assert from 'node:assert/strict';
import { DataUtils } from 'three';
import { repairRelief, repairs } from '../src/maps/world/relief-repairs.js';

const page=metres=>new Uint16Array(1200*1200).fill(DataUtils.toHalfFloat(metres));
for(const [lat,lon,flat,slope,level] of repairs) {
  const x=Math.floor(lon+180),y=Math.floor(90-lat),data=repairRelief(page(level+40),x,y);
  const at=(east,south)=>{
    const i=Math.round((lon+180-x)*1200-.5+east/(92.66*Math.cos(lat*Math.PI/180))),j=Math.round((90-lat-y)*1200-.5+south/92.66);
    return DataUtils.fromHalfFloat(data[j*1200+i]);
  };
  assert.ok(Math.abs(at(0,0)-level)<.1,'level in the middle');
  for(const [e,s] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    assert.ok(Math.abs(at(e*(flat-70),s*(flat-70))-level)<.1,'level under the building');
    assert.ok(Math.abs(at(e*(flat+slope+70),s*(flat+slope+70))-level-40)<.1,'own height beyond the slope');
  }
  assert.ok(flat<400&&slope>=92&&slope<400,'one place, no step between two samples');
}
// Every other page stays as it is.
const far=page(12);
assert.deepEqual(repairRelief(far.slice(),180,38),far);
console.log('PASS repaired survey heights: level ground, slope, other pages');
