import assert from 'node:assert/strict';
import {freeGrid} from '../src/maps/world/free-grid.js';
import {distanceM} from '../src/maps/world-airports/geo.js';
const points=[[28.74,41.26],[2.55,49.01],[-73.77,40.64],[139.78,35.55],[151.18,-33.94],
  [18.6,-33.96],[-46.47,-23.44],[179.999,68],[-179.999,-68],[-58.35,-62.19]];
let worst=0,n=0;
for(const [lon,lat] of points) {
  const grid=freeGrid({lat,lon});
  for(let i=0;i<1440;i++){
    const point={lon:(i*137.508%360)-180,lat:Math.asin((i+.5)/720-1)*180/Math.PI};
    const result=grid.inv(...grid.fwd(point.lon,point.lat));
    worst=Math.max(worst,distanceM(result,point));n++;
  }
  for(const [lng,phi] of points) {
    const p=grid.inv(...grid.fwd(lng,phi));
    assert.ok(distanceM(p,{lon:lng,lat:phi})<.001);
  }
}
assert.ok(worst<.001);
console.log('PASS',n,'free grid round trips, worst error (m)',worst);
