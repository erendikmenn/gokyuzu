import assert from 'node:assert/strict';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { distanceM } from '../src/maps/world-airports/geo.js';
import { onMap } from '../src/flight/long-haul-save.js';
const start={lon:28.75,lat:41.26};
const base=freeGrid(start);
let largest=0;
for(const [lon,lat] of [[174.78,-37.01],[-70.79,-33.39],[151.18,-33.94],[-73.77,40.64],[2.55,49.01],
 [139.78,35.55],[18.6,-33.96],[179.999,68],[-179.999,-68],[-58.35,-62.19]]) {
  const grid=freeGrid(start), [x,n]=base.fwd(lon,lat), z=-n;
  assert.ok(grid.follow({x,z}));
  for(let i=0;i<24;i++){
    const a=grid.inv(x,-z);
    const b=grid.inv(x+4000*Math.cos(i),-z+4000*Math.sin(i));
    largest=Math.max(largest,Math.abs(distanceM(a,b)-4000));
  }
  const p={map:'world',worldFrame:grid.frame,x:x+9000,z,...grid.inv(x+9000,-z)};
  const restored=freeGrid(start), map={id:'world',module:{utm:restored}};
  assert.equal(onMap({...p,lon:0},map),false);
  assert.equal(restored.frame,null);
  assert.equal(onMap(p,map),true);
  assert.equal(restored.follow(p),false);
  assert.deepEqual(restored.inv(p.x,-z),grid.inv(p.x,-z));
  grid.follow({x:0,z:0});
  assert.equal(grid.frame,null);
}
assert.ok(largest<.001);
const grid=freeGrid(start);
let moves=0;
for(let i=0;i<20000;i++) {
  const x=i*830,z=-i*500;
  const before=grid.inv(x,-z);
  if(grid.follow({x,z}))moves++;
  const after=grid.inv(x,-z);
  assert.ok(distanceM(before,after)<.001);
  const forward=grid.inv(x+830,-z+500);
  assert.ok(Math.abs(distanceM(after,forward)-Math.hypot(830,500))<3);
}
assert.ok(moves>50);
console.log('PASS',moves,'continuous frame changes, 10 far fields, 4km radial error',largest,'m');
import { FlightView } from '../src/sim/view.js';
// A jump must refresh the local chart before the host's first terrain query.
const travel=freeGrid(start);
const world={terrain:{preparePosition:p=>travel.follow(p)}};
for(const [lon,lat] of [[151.18,-33.94],[139.78,35.55],[174.78,-37.01],[126.45,37.46]]) {
  const [x,n]=base.fwd(lon,lat);
  const view={_resets:0,_host:{exec(op,p){
    assert.equal(op,'reset');
    assert.ok(distanceM(travel.inv(p.x,-p.z),{lon,lat})<.01);
  }}};
  FlightView.prototype.reset.call(view,{x,z:-n},world);
}
console.log('PASS terrain frame ready before the first host contact after a distant reset');
