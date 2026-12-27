// Synthetic strips exercise the layout without a catalogue or GPU.
import assert from 'node:assert/strict';
import { layoutFor } from '../src/maps/world/airfield-ground.js';
import { airfieldLights } from '../src/maps/world/airfield-lights.js';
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

for (const sample of [...samples, strip('large_airport', 75, 8000)]) {
  const lamps = airfieldLights(sample, layoutFor(sample));
  const fixture = lamps.geometry.getAttribute('fixture');
  assert.ok(lamps.count < 330 && lamps.count === fixture.count);
  assert.ok(lamps.material.transparent && !lamps.material.depthWrite);
  const thresholds = [0, 0], approach = [0, 0];
  let taxi = 0;
  for (let i = 0; i < lamps.count; i++) {
    const kind = fixture.getX(i), facing = fixture.getY(i);
    const x = lamps.instanceMatrix.array[i * 16 + 12], station = -lamps.instanceMatrix.array[i * 16 + 14];
    assert.ok(Math.abs(x) <= sample.width / 2 + sample.margin);
    assert.ok(station >= -sample.extension && station <= sample.length + sample.extension);
    const end = facing === 1 ? 0 : 1;
    if (kind === 1) {
      assert.ok(station === (end ? sample.length : 0));
      thresholds[end]++;
    } else if (kind === 2) {
      assert.ok(end ? station > sample.length : station < 0);
      approach[end]++;
    } else if (kind === 3) {
      assert.ok(Math.abs(x) > sample.width / 2);
      taxi++;
    }
  }
  assert.deepEqual(thresholds, [13, 13]);
  assert.deepEqual(approach, [35, 35]);
  assert.ok(taxi > 0);
}
console.log('PASS  bidirectional thresholds, approach bars and bounded taxi lights');

const coastal = { ...large, origin: { lat: 0, lon: 179.999 }, heading: 0,
  field: { ...large.field, lat: .01, lon: -179.995 } };
assert.equal(layoutFor(coastal).side, 1);
assert.equal(layoutFor({ ...coastal, heading: Math.PI }).side, -1);
console.log('PASS  airport-side placement follows heading across the date line');
