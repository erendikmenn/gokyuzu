import assert from 'node:assert/strict';
import {routeProjection} from '../src/maps/world/game-route.js';
import {airborneShots,tagPair} from '../tools/qa/pair-track.mjs';

// Rendered coordinates are east / south. Exercise the date line and a
// high-latitude crossing, including a still spanning two geodetic longitudes.
for (const [start,end,first,last] of [
  [[4.76389,52.308601],[2.55,49.01],[3.818,50.911],[3.817,50.909]],
  [[-122.375,37.619],[139.78,35.55],[-179.9992,46.5],[179.9992,46.5]],
  [[-74,40.6],[104.15,30.58],[12.55,88.91],[12.56,88.91]],
]) {
  const anchors=[start,end].map(([lon,lat])=>({lon,lat}));
  const projection=routeProjection(...anchors);
  const xy=p=>{
    const [x,north]=projection.fwd(...p);
    return {x,z:-north};
  };
  const samples=[xy(start),xy(end)], menu={label:'menu'};
  const frame={label:'air001',before:xy(first),after:xy(last)};
  tagPair({anchors,metrics:{samples},screenshots:[menu,frame]});
  assert.deepEqual(samples.map(p=>[p.lon,p.lat]),[start,end]);
  assert.deepEqual([frame.before,frame.after].map(p=>[p.lon,p.lat]),[first,last]);
  assert.deepEqual(menu,{label:'menu'});
}
assert.throws(()=>tagPair({anchors:[]}),/anchors/);
for (const n of [-1,1.5,201,NaN]) assert.throws(()=>airborneShots(n));
const shot=airborneShots(4);
assert.deepEqual([NaN,100,88,80,80,99,75,35,34,12,1,0].map(shot),[
  undefined,undefined,undefined,'air001',undefined,undefined,undefined,'air003',undefined,'air004',undefined,undefined,
]);
assert.equal(airborneShots(0)(100),undefined);
console.log('PASS distance-based stills and georeferenced flight QA across the date line and high latitudes');
