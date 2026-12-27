// node tests/world-journey.test.mjs
import assert from 'node:assert/strict';
import { greatCircle, toEcef } from '../src/maps/world/geo.js';
import { createJourney, REBASE_M, SPEED_MPS } from '../src/maps/world/journey.js';

const ist = { lat: 41.280044, lon: 28.725083 }, jfk = { lat: 40.6413, lon: -73.7781 };
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const ecef = f => toEcef(f.frame.toGlobal(f.pose.position));
const forward = f => f.pose.forward.clone().applyMatrix3(f.frame.axes);

for (const [label, a, b] of [['Atlantic', ist, jfk], ['dateline', { lat: -20, lon: 179 }, { lat: -20, lon: -179 }],
  ['pole', { lat: 89, lon: 30 }, { lat: 89, lon: -150 }]]) {
  const f = createJourney(a, b);
  let pos = ecef(f), dir = forward(f);
  const steps = 2 * Math.ceil(f.remainingM / 4800), dt = f.remainingM / SPEED_MPS / steps;
  for (let i = 1; i <= steps; i++) {
    f.step(dt);
    const next = ecef(f), heading = forward(f);
    assert.ok(f.pose.position.length() < REBASE_M);
    near(next.distanceTo(pos), SPEED_MPS * dt, SPEED_MPS * dt * .008);   // sphere distance vs ellipsoid at height
    assert.ok(dir.dot(heading) > .999999);
    near(next.distanceTo(toEcef(f.point)), 0);
    near(f.pose.forward.dot(f.pose.up), 0);
    if (i < steps) near(f.pose.velocity.length(), SPEED_MPS);
    pos = next;
    dir = heading;
  }
  f.step(1);
  assert.ok(f.arrived && f.rebases >= 10);
  near(f.remainingM, 0);
  near(f.pose.velocity.length(), 0);
  near(ecef(f).distanceTo(toEcef({ ...b, altitudeM: 10668 })), 0);
  console.log(`PASS  ${label}: ${f.rebases} origin changes, continuous steps and arrival over destination`);
}

const f = createJourney(ist, jfk);
f.seek(f.route.distanceM / 2);
const before = { ...f.point };
f.step(10, 90, 12);
assert.ok(!f.guided);
near(greatCircle(before, f.point).distanceM, 2400);
near(greatCircle(before, f.point).at(0).headingDeg, (before.headingDeg + 90) % 360);
near(f.point.altitudeM, 10788);
near(f.pose.velocity.dot(f.pose.up), 12);
for (let i = 0; i < 200; i++) f.step(4);
near(greatCircle(before, f.point).distanceM, 810 * SPEED_MPS);
near(greatCircle(f.point, jfk).distanceM, f.remainingM);
const offRoute = ecef(f);
f.direct();
assert.ok(f.guided);
near(ecef(f).distanceTo(offRoute), 0);
f.step(1e5);
assert.ok(f.arrived);
near(greatCircle(f.point, jfk).distanceM, 0);
near(f.point.altitudeM, 10788);
f.seek(-1);
assert.ok(!f.arrived);
near(ecef(f).distanceTo(offRoute), 0);
console.log('PASS  turn, climb, free flight, direct-to from here, overflight and seek');
