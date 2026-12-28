// node tests/airliner-arrival.test.mjs and GK_FDM=wasm with the current core.
// Real flight models, surveyed runway geometry, flat terrain and still air.
import assert from 'node:assert/strict';
import { createRoute, findRunwayEnd } from '../src/nav/route.js';
import { approachGeometry } from '../src/flight/fixedwing-autopilot.js';
import { createFixedWingModel, FDM } from './fdm.mjs';
import { makeWorld } from './sim-worker-world.mjs';
import spec from '../src/aircraft/a350/spec.js';

const world = makeWorld('sf', 4);
const rw = findRunwayEnd(world.runways, 'KSFO 28R');
const cases = [
  // label, metres before threshold, right of course, heading offset in degrees, MSL m, TAS m/s
  ['too high', 9200, 0, 0, 3200, 168],
  ['behind', -3100, 0, 0, 440, 113],
  ['reversal', 13000, 3700, 165, 1450, 139],
  ['cruise', 7500, 0, 0, 10668, 238],
  ['established', 9000, 0, 0, 485, 89],
  ['departure', 0, 0, 0, 0, 0],
];
for (const [name, along, offset, angle, altitude, speed] of cases) {
  const f = createFixedWingModel(spec, {}), route = createRoute();
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 0 };
  const at = { x: rw.x - rw.dx * along - rw.dz * offset, z: rw.z - rw.dz * along + rw.dx * offset,
    heading: rw.course + angle * Math.PI / 180 };
  f.reset(altitude ? { ...at, altitude, speed } : at, world);
  f.setRoute(route);
  input.throttle = f.throttle;
  f.step(0, input, world);
  if (!altitude) {
    f.setAssist(true);
    input.throttle = 1;
    for (let i = 0; i < 3000 && f.agl < 100; i++) {
      if (!f.onGround && f.agl > 12) input.pitch = 0;
      else if (f.ias >= f.vSpeeds.vr) input.pitch = Math.min(1, input.pitch + .06);
      f.step(1 / 30, input, world);
    }
    assert.ok(f.agl >= 100);
    if (f.gearHandleDown) f.command('gear');
  }
  route.setPosition(f.position.x, f.position.z, f.heading * Math.PI / 180);
  const env = { groundAt: world.getGroundHeight, flight: f };
  route.setApproach(rw, 'airliner', env);
  const length = route.remaining(), fixes = route.length;
  route.setApproach(rw, 'airliner', env);
  assert.equal(route.length, fixes, 'reselection replaces, never appends');
  assert.equal(route.active, 0);
  if (name === 'cruise') assert.ok(length > 250000);
  if (name === 'established') assert.equal(fixes, 2);
  if (name === 'departure') assert.equal(route.activeWaypoint.name, 'TIRMAN');
  assert.ok(f.engageNav(), name);
  let landed = null, cross = 0, bank = 0, movement = 0, previous = f.roll, captured = false;
  const legs = new Set();
  let descentFrames = 0, flatFrames = 0, worstDeviation = 0;
  f.on('touchdown', e => { landed ??= e; });
  for (let i = 0; i < 30 * 2300 && !landed && !f.crashed && f.autopilot.on; i++) {
    f.step(1 / 30, input, world);
    // Sample the middle of the long generated legs, away from turn
    // anticipation, speed changes and the localizer capture.
    if (name === 'cruise' && f.nav?.valid) {
      const n = f.nav, fix = route.waypoints[n.index], prev = route.legFrom();
      if (fix.kind === 'wpt' && fix.fixedAlt && fix.fixedSpd && prev?.alt - fix.alt > 400 &&
          n.legLength > 10000 && n.along > 2000 && n.along + 2500 < n.legLength) {
        const path = fix.alt + (prev.alt - fix.alt) * (1 - n.along / n.legLength);
        legs.add(n.index);
        descentFrames++;
        if (f.verticalSpeed > -1.5) flatFrames++;
        worstDeviation = Math.max(worstDeviation, Math.abs(f.altitude - path));
      }
    }
    if (f.nav?.valid) cross = Math.max(cross, Math.abs(f.nav.xtk));
    if (f.autopilot.mode.includes('G/S')) captured = true;
    bank = Math.max(bank, Math.abs(f.roll));
    movement += Math.abs(f.roll - previous);
    previous = f.roll;
  }
  if (name === 'cruise') {
    assert.ok(legs.size >= 6 && descentFrames > 12000, 'sample the entire descent');
    assert.equal(flatFrames, 0, 'no intermediate level-off');
    assert.ok(worstDeviation < 60, 'track the generated crossing altitudes');
    console.log('PASS', FDM, descentFrames, 'descent frames across', legs.size,
      'legs, maximum deviation', worstDeviation.toFixed(1), 'm');
  }
  const lateral = approachGeometry(rw, f.position.x, f.position.z).lateral;
  assert.ok(!f.crashed && captured && landed?.onRunway && Math.abs(lateral) < 5, name);
  assert.ok(Math.abs(landed.verticalSpeed) < 2 && cross < 160 && bank < 26 && movement < 200, name);
  console.log('PASS', FDM, name, Math.round(length / 1000), 'km', Math.round(cross), 'm max XTK', Math.round(bank), 'deg bank');
  route.clearApproach();
  assert.equal(route.length, 0, 'cancel also removes generated vectors');
  f.dispose?.();
}
