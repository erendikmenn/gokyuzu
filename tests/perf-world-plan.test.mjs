import assert from 'node:assert/strict';
import { worldPlan } from '../tools/perf/world-plan.mjs';

for (const gpu of ['low', 'high']) {
  const base = worldPlan(gpu);
  assert.deepEqual(base.pages.map(p => p.spawn), ['AIR-CITY', 'TR-AIR-ERCIYES', 'TR-AIR-KACKAR']);
  assert.ok(base.pages.every(p => !p.extra.includes('terrainExp')));
  const { pages } = worldPlan(gpu, 'abba');
  assert.equal(pages.length, 12);
  assert.equal(new Set(pages.map(p => p.id)).size, pages.length);
  for (let i = 0; i < pages.length; i += 4) {
    const group = pages.slice(i, i + 4);
    assert.deepEqual(group.map(p => p.extra.includes('terrainExp=alpine')), [false, true, true, false]);
    for (const p of group) {
      assert.deepEqual(p.poses, group[0].poses);
      assert.ok(Number.isFinite(p.poses[0].alt ?? p.poses[0].agl));
    }
  }
}
assert.throws(() => worldPlan('typo'));
assert.throws(() => worldPlan('high', 'typo'));
console.log('world terrain survey plans passed');
