import assert from 'node:assert/strict';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
const grid=freeGrid({lon:28.75,lat:41.26}), rad=Math.PI/180;
let max=0;
for(const [lon,lat] of [[-73.78,40.64],[2.55,49],[151.18,-33.94],[139.78,35.55],
  [-46.47,-23.43],[28.24,-26.14],[179.9999,-17],[18.91,78.22]]) {
  const [a,b,k,d]=surfaceFrame(grid,lon,lat), [x,n]=grid.fwd(lon,lat);
  // Compare a local tile against independent great-circle displacements.
  for(let t=0;t<360;t+=15){
    const r=1000/6371008.8, p=lat*rad,h=t*rad;
    const q=Math.asin(Math.sin(p)*Math.cos(r)+Math.cos(p)*Math.sin(r)*Math.cos(h));
    const dl=Math.atan2(Math.sin(h)*Math.sin(r)*Math.cos(p),Math.cos(r)-Math.sin(p)*Math.sin(q));
    const [X,N]=grid.fwd(lon+dl/rad,q/rad), u=1000*Math.sin(h),v=-1000*Math.cos(h);
    max=Math.max(max,Math.hypot(X-x-a*u-k*v,n-N-b*u-d*v));
  }
}
assert.ok(max<1.5,String(max));
console.log('PASS projected 1km offsets in 8 regions, worst deviation (m)',max);
