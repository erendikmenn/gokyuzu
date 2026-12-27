import assert from 'node:assert/strict';
import { atlasPolicy } from '../src/world-sf/city-atlas.js';
import { resolveQuality, lighterScene } from '../src/core/quality.js';

const base = { r0: 1300, r1: 3600, r2: 8000, rMax: 26000, maxLoads: 4, uploadsPerFrame: 1 };
const opt = { ...base }, apply = atlasPolicy(opt);
const quality = (id, tier = 'integrated') => resolveQuality(id, { kind: 'desktop', tier });
for (const id of ['medium', 'high', 'ultra']) {
  const q = quality(id), before = { ...q }, detail = apply(q);
  assert.deepEqual(q, before);
  assert.ok(opt.r0 > base.r0 && opt.r0 * q.cityLodScale <= 1800);
  assert.ok(opt.r1 > base.r1 && opt.r1 * q.cityLodScale <= 4600);
  assert.deepEqual({ ...opt, r0: base.r0, r1: base.r1 }, base);
  assert.ok(detail.cityShadows && detail.treeDensity >= 0.9 && detail.treeDistance <= 1.3);
  const reduced = lighterScene(q);
  assert.equal(apply(reduced), reduced);
  assert.deepEqual(opt, base);
}
assert.equal(apply({ ...quality('medium'), shadows: false }).cityShadows, false);
for (const q of [quality('low'), ...['phone', 'tablet', 'entry', 'software'].map(tier => quality('high', tier))]) {
  apply(quality('medium'));
  assert.equal(apply(q), q);
  assert.deepEqual(opt, base);
}
console.log('PASS Türkiye atlas near city budgets and live quality changes');
