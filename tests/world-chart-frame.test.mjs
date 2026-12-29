// A restored free flight can return to the same simulator coordinates in
// a transported geographic frame. Both the HUD and the wide sheet must
// follow that frame even if the aircraft hasn't moved by a whole pixel.
import assert from 'node:assert/strict';
import { movingChart } from '../src/maps/world/game-chart.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { distanceM } from '../src/maps/world-airports/geo.js';

for(const origin of [{lon:-122.3748,lat:37.6198},{lon:179.92,lat:-17},{lon:28.97,lat:41.02}]) {
  const flight=freeGrid(origin);
  const p={x:0,z:0};
  for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    for(let step=0;step<12;step++) {
      p.x+=dx*100000;p.z+=dz*100000;
      flight.follow(p);
    }
  }
  const place=flight.inv(p.x,-p.z);
  assert(distanceM(place,origin)>10000);
  const restored=freeGrid(origin);
  const hud=movingChart(restored), wide=movingChart(restored,430000);
  const before=[hud(p),wide(p)];
  assert(restored.restore(flight.frame,{...p,...place}));
  for (const [index,chart] of [hud,wide].entries()) {
    const after=chart(p);
    assert.notEqual(after,before[index]);
    assert(distanceM(after.geo,place)<.001);
    assert.equal(chart({x:p.x+50,z:p.z+50}),after);
    const [a,b]=after.axes;
    const [east,north]=restored.fwd(place.lon+100/(111320*Math.cos(place.lat*Math.PI/180)),place.lat);
    assert(Math.hypot(a*100-east,b*100+north)<1e-6);
    chart.dispose();
  }
}
const grid=freeGrid({lon:179,lat:22});
const sheet=movingChart(grid);
assert(!grid.follow({x:279990,z:0}));
const prev=sheet({x:279990,z:0});
assert(grid.follow({x:280010,z:0}));
const next=sheet({x:280010,z:0});
assert.notEqual(prev,next);
assert(distanceM(next.geo,grid.inv(280010,0))<.001);
sheet.dispose();
const seam=freeGrid({lat:10,lon:177});
const view=movingChart(seam);
const [x,n]=seam.fwd(179.999,10);
const at={x,z:-n};
const tile=view(at), image=tile.image, basis=tile.axes;
assert(seam.follow(at));
assert.equal(view(at),tile);
assert.equal(view(at).image,image);
assert.notDeepEqual(view(at).axes,basis);
view.dispose();
console.log('PASS free flight sheets and axes follow normal and restored frame changes');
