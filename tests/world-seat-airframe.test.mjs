// node tests/world-seat-airframe.test.mjs
import assert from 'node:assert/strict';
import { routeAirframe } from '../src/maps/world/route-view.js';
import { SPEED_MPS } from '../src/maps/world/journey.js';

const update = routeAirframe(), dt = 1 / 60;
let frame;
const rig = { update(step, state) { assert.equal(step, dt); frame = state; } };
const point = Object.freeze({ altitudeM: 1250 });
update(rig, point, dt, 0, null, false);
assert.equal(frame.airspeed, SPEED_MPS);
assert.equal(frame.gForce, 1);
const route = frame;
update(rig, point, dt, -.38, null, true);
assert.equal(frame, route);
assert.ok(frame.gForce > 1 && frame.gForce < 1.1);
const lamps = frame.lights;
assert.ok(lamps.landing && !lamps.taxi);
update(rig, { ...point, bankRad: 0, speedMps: 0, gear: 1 }, dt, .38, null, true);
assert.equal(frame.gForce, 1);
assert.equal(frame.airspeed, 0);
assert.equal(frame.lights, lamps);
assert.ok(lamps.taxi);

// Flight dynamics own their visual state. Entering night must not change
// the aircraft clock or leave the taxi light override enabled on exit.
const physical = Object.freeze({ time: 30, gear: 1, airspeed: 78, gForce: 1.2,
  lights: Object.freeze({ taxi: false }), engines: [{ n1: .67 }, { n1: .66 }] });
const flight = { getVisualState: () => physical };
update(rig, point, dt, 0, flight, true);
const nightFlight = frame;
assert.notEqual(frame, physical);
assert.equal(frame.airspeed, physical.airspeed);
assert.equal(frame.gForce, physical.gForce);
assert.equal(frame.engines, physical.engines);
assert.equal(frame.lights, lamps);
assert.equal(frame.time, dt * 4);
update(rig, point, dt, 0, flight, true);
assert.equal(frame, nightFlight);
update(rig, point, dt, 0, flight, false);
assert.equal(frame, physical);
assert.equal(frame.lights.taxi, false);
update(rig, point, dt, 0, null, false);
assert.equal(frame, route);
assert.equal(frame.lights, null);
assert.equal(frame.airspeed, SPEED_MPS);
console.log('PASS world A350 wing load, physical handoff and reusable night lighting');
