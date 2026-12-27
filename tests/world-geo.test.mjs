// node tests/world-geo.test.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { fromEcef, greatCircle, localFrame, longitude, rebasePose, toEcef } from '../src/maps/world/geo.js';

const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} vs ${y} (±${tol})`);
const sfo = { lat: 37.618972, lon: -122.374889 }, lax = { lat: 33.9425, lon: -118.4081 };
const ist = { lat: 41.280044, lon: 28.725083 }, ath = { lat: 37.9364, lon: 23.9445 }, jfk = { lat: 40.6413, lon: -73.7781 };

near(toEcef({ lat: 0, lon: 90 }).y, 6378137);
near(toEcef({ lat: 90, lon: 0 }).z, 6356752.314245);
near(fromEcef({ x: 0, y: 0, z: -6356751.314245 }).altitudeM, -1);
for (const lat of [-90, -89.9999999, -44, 0, 39, 89.9999999, 90]) {
  for (const lon of [-540, -179.999, 0, 28, 179.999, 180, 361]) for (const altitudeM of [-432, 0, 11300, 35786000]) {
    const v = toEcef({ lat, lon, altitudeM }), g = fromEcef(v);
    near(g.lat, lat, 1e-10);
    near(longitude(g.lon - lon), 0, 1e-10);
    near(g.altitudeM, altitudeM);
    near(toEcef(g).distanceTo(v), 0);
  }
}
for (const bad of [{ lat: 91, lon: 0 }, { lat: NaN, lon: 1 }, { lat: 0, lon: Infinity }, { ...ist, altitudeM: NaN }])
  assert.throws(() => toEcef(bad), RangeError);
assert.throws(() => fromEcef(new Vector3()), RangeError);
console.log('PASS  WGS84 axes, height and round trips, poles and wrapped longitudes');

const frame = localFrame({ ...sfo, altitudeM: 123.4 });
near(frame.toLocal({ ...sfo, altitudeM: 123.401 }).y, .001, 1e-8);
assert.ok(frame.toLocal({ ...sfo, lon: sfo.lon + .01 }).x > 800);
assert.ok(frame.toLocal({ ...sfo, lat: sfo.lat + .01 }).z < -1000);
const pose = { position: new Vector3(.003, 45, 200), velocity: new Vector3(-45, 15, -130),
  forward: new Vector3(1, 0, -1).normalize(), up: new Vector3(.5, 1, .5).normalize() };
const fixed = toEcef(frame.toGlobal(pose.position));
const vectors = ['velocity', 'forward', 'up'].map(k => pose[k].clone().applyMatrix3(frame.axes));
let prev = frame;
for (const p of [{ lat: 80, lon: 179.99 }, { lat: 80, lon: -179.99 }, { lat: 90, lon: 20 }, { lat: -90, lon: -40 }, ist, sfo]) {
  const next = localFrame(p);
  rebasePose(pose, prev, next);
  near(toEcef(next.toGlobal(pose.position)).distanceTo(fixed), 0);
  for (const [i, k] of ['velocity', 'forward', 'up'].entries()) near(pose[k].clone().applyMatrix3(next.axes).distanceTo(vectors[i]), 0, 1e-10);
  prev = next;
}
near(pose.position.x, .003, 1e-8);
console.log('PASS  sub-centimetre local detail, fixed position, velocity, forward and up through rebases');

// Independent haversine distances and initial / reciprocal final bearings.
for (const [a, b, metres, first, last] of [[sfo, lax, 543175.165, 137.626827, 139.947953],
  [ist, ath, 552964.577, 229.311152, 226.261018], [ist, jfk, 8024570.649, 308.904131, 230.417061]]) {
  const arc = greatCircle(a, b);
  near(arc.distanceM, metres, .001);
  near(arc.at(-1).headingDeg, first);
  near(arc.at(metres + 1).headingDeg, last);
  near(greatCircle(a, arc.at(metres / 2)).distanceM, metres / 2);
  near(toEcef(arc.at(arc.distanceM)).distanceTo(toEcef(b)), 0);
}
console.log('PASS  KSFO–KLAX, LTFM–LGAV, LTFM–KJFK distances and changing true courses');

const date = greatCircle({ lat: 0, lon: 179.99, altitudeM: 10 }, { lat: 0, lon: -179.99, altitudeM: 150 });
near(date.distanceM, 2223.902, .001);
const mid = date.at(date.distanceM / 2);
near(Math.abs(mid.lon), 180);
near(mid.headingDeg, 90);
near(mid.altitudeM, 80);
const polar = greatCircle({ lat: 89, lon: 30 }, { lat: 89, lon: -150 });
near(polar.at(polar.distanceM / 2).lat, 90);
near(greatCircle(ist, ist).distanceM, 0);
const antipodes = greatCircle({ lat: 0, lon: 0 }, { lat: 0, lon: 180 });
near(antipodes.at(antipodes.distanceM / 2).lat, 90);
for (const arc of [polar, antipodes, greatCircle(ist, ist), greatCircle({ lat: 90, lon: 90 }, ist)]) {
  for (const t of [0, .4999999, .5, .5000001, 1]) assert.ok(Object.values(arc.at(t * arc.distanceM)).every(Number.isFinite));
}
console.log('PASS  short dateline crossing, height interpolation, pole crossing, coincident and antipodal points');
