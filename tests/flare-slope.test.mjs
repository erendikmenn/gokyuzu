// The automatic landing on a runway that rises or falls: the flare is measured against its surface, so that the A320 touches
// down where it does on a level one (before: 0.9 % down let it float for 1.4 km). Run: node tests/flare-slope.test.mjs
import assert from 'node:assert/strict';
import { createFixedWingModel } from './fdm.mjs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createRoute, NM } from '../src/nav/route.js';
import spec from '../src/aircraft/a320neo/spec.js';

function land(percent, own = true) {
  const length = 3000, base = 100, slope = percent / 100, height = z => base + slope * Math.max(0, Math.min(length, -z));
  const ends = [{ ident: '36', x: 0, z: 0, headingTrue: 0, ...(own && { elevation: height(0) }) }, { ident: '18', x: 0, z: -length, headingTrue: 180, ...(own && { elevation: height(-length) }) }];
  const runways = { airports: [{ icao: 'TEST', elevation: base, runways: [{ id: '18/36', width: 45, elevation: base, ends }] }] };
  const on = (x, z) => Math.abs(x) < 22.5 && z < 0 && z > -length;
  const world = { runways, getGroundHeight: (x, z) => height(z), isWater: () => false, isOnRunway: on, getObstacleHeight: () => -Infinity, hitTest: () => null, runwayAt: (x, z) => (on(x, z) ? { airport: 'TEST', name: '18/36' } : null) };
  const [end] = runwayEnds(runways), route = createRoute(), flight = createFixedWingModel(spec), z = 11 * NM;
  flight.reset({ x: 0, z, heading: 0, speed: 128, altitude: base + 800 }, world);
  flight.setRoute(route);
  route.setPosition(0, z, 0);
  route.setApproach(end, 'airliner', { groundAt: world.getGroundHeight });
  let touch;
  flight.on('touchdown', e => { touch ||= { at: -flight.position.z, sink: e.verticalSpeed }; });
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
  flight.step(0, input, world);
  flight.command('autopilot');
  for (let t = 0; t < 420 && !flight.crashed && !(touch && flight.groundSpeed < 1); t += 1 / 60) flight.step(1 / 60, input, world);
  assert.ok(touch && !flight.crashed, `${percent} %: ${flight.crashReason || 'no touchdown'}`);
  const stop = -flight.position.z;
  flight.dispose?.();
  return { slope: end.slope, ...touch, stop };
}

const flat = land(0), rows = { '-1.4': land(-1.4), '-0.9': land(-.9), 0: flat, 1: land(1) };
assert.equal(flat.slope, 0);
assert.ok(Math.abs(rows['-0.9'].slope + .009) < 1e-9 && Math.abs(rows[1].slope - .01) < 1e-9, 'rise per metre of the landing run');
assert.deepEqual(land(0, false), flat, 'ends without an elevation of their own: a level runway');
for (const [name, r] of Object.entries(rows)) {
  assert.ok(r.at > 250 && r.at < 650, `${name} %: touches down ${Math.round(r.at)} m past the threshold`);
  assert.ok(r.sink > -2.4 && r.stop < 1900, `${name} %: ${r.sink.toFixed(2)} m/s, stops at ${Math.round(r.stop)} m`);
}
console.log('PASS flare on sloping runways:', Object.entries(rows).map(([k, r]) => `${k} % ${Math.round(r.at)} m ${r.sink.toFixed(2)} m/s`).join(', '));
