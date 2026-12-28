import assert from 'node:assert/strict';
import { regionalAxes, movingChart } from '../src/maps/world/game-chart.js';
import { routeProjection } from '../src/maps/world/game-route.js';

const grid={transform(){return {a:.2,b:.8,c:-.99,d:.6,u:3500,v:-2145};}};
const [a,b,c,d,x,z]=regionalAxes(grid,{},7400000,-5200000);
for(const [dx,dz] of [[0,0],[-205,980],[14000,-6897]]) {
  const u=3500+.2*dx+.8*dz, v=-2145-.99*dx+.6*dz;
  assert(Math.abs(a*u+c*v+x-7400000-dx)<.001);
  assert(Math.abs(b*u+d*v+z+5200000-dz)<.001);
}
const sf={lon:-122.4,lat:37.63};
for(const origin of [{lat:41.2,lon:28.8},{lat:35,lon:139}]) {
  const utm=routeProjection(origin,sf), [east,north]=utm.fwd(sf.lon,sf.lat);
  const chart=movingChart(utm), at=chart({x:east,z:-north});
  assert.equal(chart({x:east,z:2000-north}),at);
  assert.notEqual(chart({x:east,z:9500-north}),at);
  const [a,b,c,d,x,z]=at.axes;
  assert(Math.abs(a*d-b*c-1)<.012);
  assert.deepEqual([x,z],[east,-north]);
}
console.log('PASS chart transform in both hemispheres and across date line');
