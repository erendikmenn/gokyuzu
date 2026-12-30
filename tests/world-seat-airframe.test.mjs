// node tests/world-seat-airframe.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { aircraft } from './world-a350-fixture.mjs';

const { body, rig, scene, view, host, world } = await aircraft();
const dt = 1/60, spot = rig.object.getObjectByName('landing_spot');
const flex = side => body.getObjectByName('flex_' + side + '_1').rotation.z;
const frame = host.frame(), lamps = frame.lights, engines = frame.engines;
function draw(night) {
  scene.userData.nightK = +night;
  const vis = host.frame();
  assert.equal(vis, frame);
  assert.equal(vis.lights, lamps);
  assert.equal(vis.engines, engines);
  const physical = structuredClone(vis);
  rig.update(dt, vis);
  assert.deepEqual(vis, physical, 'rendering must not mutate the simulation clock, lights or engine state');
  return spot.intensity;
}
assert.equal(frame.airspeed, 0);
assert.ok(frame.onGround && lamps.taxi && !lamps.landing);
assert.equal(draw(false), 0);
const taxi = draw(true);
assert.ok(taxi > 0);
assert.equal(Math.abs(flex('L')), 0);

view.reset(world.spawns.find(s => s.final), world, { approach: true });
const landing = draw(false);
assert.ok(frame.airspeed > 65 && frame.airspeed < 90);
assert.ok(!frame.onGround && !lamps.taxi && lamps.landing);
assert.ok(landing > 0 && draw(true) > taxi);
assert.equal(draw(false), landing);
assert.ok(flex('L') < 0 && flex('R') > 0);
view.command('lights');
assert.equal(draw(true), 0);
assert.ok(!body.getObjectByName('a350_lamps').visible);

view.reset({ x: 0, z: 0, altitude: 10668, heading: 1, speed: 238 }, world);
assert.equal(draw(true), 0);
assert.ok(Math.abs(frame.airspeed - 238) < .01 && !lamps.taxi && !lamps.landing);
assert.ok(Math.abs(view.gForce - 1) < .01);
const input = { throttle: view.throttle, pitch: .2, roll: .35, brake: 0, yaw: 0 };
for (let i = 0; i < 60; i++) {
  host.step(dt, input);
  draw(i < 30);
}
assert.ok(Math.abs(frame.time - 1) < .001);
assert.ok(Math.abs(flex('L') + flex('R')) > 1e-5, 'differential wing load in a turn');
assert.ok(view.gForce > 1 && Number.isFinite(view.gForce));
assert.equal(frame.airspeed, view.airspeed);
assert.ok(engines.every(e => e.n1 > 0));
console.log('PASS  World A350 host, physical wing load, taxi/landing lamps, gear and day/night clock');
