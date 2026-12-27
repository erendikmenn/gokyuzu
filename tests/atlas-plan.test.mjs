import assert from 'node:assert/strict';
import { atlasPlan } from '../tools/perf/atlas-plan.mjs';
const high = atlasPlan('high'), low = atlasPlan('low');
assert.throws(() => atlasPlan('default'));
assert.deepEqual(high.pages.map(p => p.id), ['tr-A', 'tr-B']);
assert.deepEqual(low.pages.map(p => p.id), ['tr-B', 'tr-A']);
for (const plan of [high,low]) {
  const a = plan.pages.find(p=>p.id==='tr-A'), b = plan.pages.find(p=>p.id==='tr-B');
  assert.deepEqual({...a, id:'tr-B', extra:a.extra+'&terrainExp=atlas'},b);
  assert.ok(!a.extra.includes('terrainExp') && a.extra.includes('telemetry=0'));
  assert.equal(new Set(a.poses.map(p => p.id)).size,5);
  assert.deepEqual(a.poses,high.pages[0].poses);
}
console.log('PASS same five paths, reverse order, only feature flag differs');
