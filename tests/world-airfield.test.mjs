// Synthetic strips exercise the layout without a catalogue or GPU.
import assert from 'node:assert/strict';
import { layoutFor } from '../src/maps/world/airfield-ground.js';
import { grainMap } from '../src/maps/world/airfield-material.js';

function strip(type, width, length, id = 'LOCAL') {
  return { field: { type, id }, ends: [{ ident: '17R' }, { ident: '35L' }],
    width, length, margin: 100, extension: 300 };
}

const small = strip('small_airport', 18, 950);
const large = strip('large_airport', 60, 4127);
const samples = [small, strip('medium_airport', 36, 2333), large];
for (const sample of samples) {
  const plan = layoutFor(sample);
  assert.deepEqual(layoutFor(structuredClone(sample)), plan);
  assert.equal(Math.abs(plan.side), 1);
  assert.ok(plan.taxi - plan.span / 2 > sample.width / 2);
  assert.ok(plan.taxi + plan.span / 2 < plan.outer);
  assert.ok(plan.outer < sample.width / 2 + sample.margin);
  assert.ok(plan.start > 0 && plan.end < sample.length);
  for (const { at, rapid } of plan.links) {
    const reach = rapid ? 92 : 23;
    assert.ok(at >= reach && at <= sample.length - reach);
  }
}
assert.ok(layoutFor(small).stands < layoutFor(large).stands);
assert.ok(!layoutFor(small).links.some(l => l.rapid));
assert.ok(layoutFor(large).links.some(l => l.rapid));
const other = strip('large_airport', 60, 4127, 'OTHER');
assert.notDeepEqual(layoutFor(large), layoutFor(other));
const pixels = s => grainMap(s).image.data;
assert.deepEqual(pixels(large), pixels(structuredClone(large)));
assert.notDeepEqual(pixels(large), pixels(other));
console.log('PASS  deterministic airfield variation, small and large taxiway and apron bounds');
