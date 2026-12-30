// node tests/world-flight-pose.test.mjs or GK_FDM=wasm node tests/world-flight-pose.test.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { FDM, createFixedWingModel, createHelicopterModel } from './fdm.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import { localFrame, rebasePose, toEcef } from '../src/maps/world/geo.js';
import { createFlightPoseReader } from '../src/maps/world/flight-pose.js';

const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false,
  isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const from = localFrame({ lat: 65, lon: 179.999 });
const next = localFrame({ lat: 65.01, lon: -179.997, altitudeM: 1000 });
const read = createFlightPoseReader();
for (const [specId, factory] of [['a320neo', createFixedWingModel], ['uh60', createHelicopterModel]]) {
  const spec = (await import(`../src/aircraft/${specId}/spec.js`)).default;
  const host = createInThreadHost({ world }), view = host.attach(factory(spec, {}));
  view.reset({ x: 0, z: 0, heading: Math.PI / 2, altitude: 1200, speed: spec.spawnSpeed }, world);
  const input = { throttle: view.pendingThrottle ?? .55, pitch: .05, yaw: .02, roll: .1, brake: 0 };
  view.clearPendingThrottle();
  const pose = read(view, from, from);
  assert.ok(pose.point.lon > 179);
  for (let i = 0; i < 180; i++) {
    host.step(1 / 60, input);
    host.frame();
    const target = i < 50 ? from : next;
    const position = view.position.clone(), velocity = view.velocity.clone(), attitude = view.quaternion.clone();
    const expected = rebasePose({ position: position.clone(), velocity: velocity.clone(),
      forward: new Vector3(0, 0, -1).applyQuaternion(attitude), up: new Vector3(0, 1, 0).applyQuaternion(attitude) }, from, target);
    assert.equal(read(view, from, target), pose);
    assert.ok(view.position.equals(position) && view.velocity.equals(velocity) && view.quaternion.equals(attitude));
    for (const k of ['position', 'velocity', 'forward', 'up']) assert.ok(pose[k].distanceTo(expected[k]) < 1e-7, k);
    assert.ok(toEcef(target.toGlobal(pose.position)).distanceTo(toEcef(pose.point)) < 1e-7);
  }
  assert.ok(!view.crashed && pose.point.lon < -179);
  rebasePose(pose, next, from);
  assert.ok(pose.position.distanceTo(view.position) < 1e-7 && pose.velocity.distanceTo(view.velocity) < 1e-9);
  assert.ok(Math.abs(1 - Math.abs(pose.quaternion.dot(view.quaternion))) < 1e-10);
  assert.ok(new Vector3(0, 0, -1).applyQuaternion(pose.quaternion).distanceTo(pose.forward) < 1e-10);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(pose.quaternion).distanceTo(pose.up) < 1e-10);
  console.log(`PASS  ${FDM} ${specId} FlightView across the dateline, attitude, velocity and immutable input`);
}
