import assert from 'node:assert/strict';
import { chartFrame, routePoints } from '../src/ui/world-planner.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { distanceM, deltaLon } from '../src/maps/world-airports/geo.js';
import { inviteUrl } from '../src/online/where.js';

const origin = { lon: 28.75, lat: 41.28 };
for (const [w,h] of [[820,180],[1040,460],[360,540]]) {
  const frame = chartFrame(w,h,3,{lon:175,lat:36});
  const point = {lon:-179,lat:30};
  assert.ok(distanceM(frame.point(...frame.project(point)), point)<.01);
}
const path = routePoints({lon:176,lat:12}, {lon:-160,lat:23});
for (let i=1;i<path.length;i++) assert.ok(Math.abs(deltaLon(path[i].lon,path[i-1].lon))<1);
const a = freeGrid(origin), b = freeGrid(origin);
a.fixOrigin(); b.fixOrigin();
for (const k of [1,2,3,4]) {
  assert.equal(a.follow({x:300000*k,z:0}),false);
  assert.equal(b.follow({x:0,z:300000*k}),false);
}
assert.deepEqual(a.fwd(-73.78,40.64),b.fwd(-73.78,40.64));
assert.equal(freeGrid(origin).follow({x:450000,z:0}),true);
globalThis.location = {origin:'https://game.example',pathname:'/',search:''};
const url = new URL(inviteUrl({ room:'test',map:'world',route:{from:'LTFM',to:'KJFK'} }));
assert.equal(url.searchParams.get('from'),'LTFM');
assert.equal(url.searchParams.get('to'),'KJFK');
console.log('PASS chart, date line, shared World frame and invitations');
