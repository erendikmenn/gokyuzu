import assert from 'node:assert/strict';
import {coverPlan} from '../src/maps/world/cover.js';
for (const lon of [-180,-179.999,0,179.999,180]) for(const lat of [-84.94,0,84.94]) for (const side of [3,5]) {
  const plan=coverPlan({lat,lon,headingDeg:90},side);
  assert.equal(plan.length,side**2);
  assert.equal(new Set(plan.map(t=>t.slot)).size,plan.length);
  assert.equal(plan[0].score,0);
  assert.ok(plan.every(t=>t.x>=0 && t.x<16384 && t.y>=0 && t.y<16384));
}
assert.deepEqual(coverPlan({lat:85,lon:33},3),[]);
assert.deepEqual(coverPlan({lat:34,lon:33},5,false),[]);
console.log('World cover slots, dateline and polar fallback ok');
