// node tests/world-journey-resume.test.mjs
import assert from 'node:assert/strict';
import { createJourney } from '../src/maps/world/journey.js';
import { toEcef } from '../src/maps/world/geo.js';

const a = { lat: 40, lon: 28 }, b = { lat: 41, lon: -74 };
const forward = f => f.pose.forward.clone().applyMatrix3(f.frame.axes);
function roundTrip(f, start = a, end = b) {
  const saved = JSON.parse(JSON.stringify(f.snapshot()));
  const restored = createJourney(start, end);
  assert.ok(restored.restore(saved));
  assert.deepEqual(restored.point, f.point);
  assert.equal(restored.guided, f.guided);
  assert.equal(restored.route.distanceM, f.route.distanceM);
  assert.ok(Math.abs(restored.remainingM - f.remainingM) < 1e-6);
  assert.ok(forward(restored).distanceTo(forward(f)) < 1e-10);
  assert.deepEqual(restored.snapshot(), saved);
  f.step(5);
  restored.step(5);
  assert.ok(toEcef(restored.point).distanceTo(toEcef(f.point)) < 1e-6);
  assert.ok(forward(restored).distanceTo(forward(f)) < 1e-10);
  return restored;
}

let f = createJourney(a, b);
f.seek(f.route.distanceM * .58);
f.step(8, 0, 12);
f = roundTrip(f);
f.step(4, 145, -12);
f = roundTrip(f);
const origin = { ...f.point };
f.direct();
f.step(31);
f = roundTrip(f);
f.step(1, -60);
f = roundTrip(f);
f.seek(0);
assert.ok(toEcef(f.point).distanceTo(toEcef(origin)) < 1e-6);
f.seek(f.route.distanceM);
assert.equal(f.snapshot(), null);
console.log('PASS  guided, manual, direct-to and subsequent manual flight resume with matching pose and next step');

for (const [start, end] of [[{ lat: 89, lon: 30 }, { lat: 89, lon: -150 }],
  [{ lat: 10, lon: 179 }, { lat: 10, lon: -179 }]]) {
  const g = createJourney(start, end);
  g.seek(g.route.distanceM / 2);
  roundTrip(g, start, end);
}
const g = createJourney(a, b), before = g.snapshot();
for (const change of [{ alongM: -1 }, { alongM: g.route.distanceM }, { alongM: '1' },
  { directFrom: b }, { directFrom: { lat: 91, lon: 0 } }, { altitudeM: Infinity }, { altitudeM: 999 },
  { manual: { ...a, headingDeg: 360 } }, { manual: { ...a, lon: 181, headingDeg: 0 } }, { manual: {} }]) {
  assert.equal(g.restore({ ...before, ...change }), false);
  assert.deepEqual(g.snapshot(), before);
}
console.log('PASS  polar and dateline crossings, invalid or completed snapshots leave the journey intact');
