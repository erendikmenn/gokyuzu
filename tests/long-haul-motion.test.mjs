// The same saved attitude and velocity must reach the model, its published view and the next physics step.
// node tests/long-haul-motion.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/b737/spec.js';
import { createInThreadHost } from '../src/sim/host.js';

const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => null };
const host = createInThreadHost({ world });
const view = host.attach(createFixedWingModel(spec));
const weather = view.setWeather({ windFromDeg: 90, windKt: 28, turbulence: 'light', seed: 19 });
assert.deepEqual(host.model.weatherConfig, weather);
view.reset({ x: 1100, z: 50, heading: 0.7, altitude: 4600, speed: 210 }, world, { bank: 8 });
for (let i = 0; i < 20; i++) host.step(1 / 60, { throttle: view.throttle, roll: 0.25 });
host.frame();
const motionOf = (f) => [...f.quaternion.toArray(), ...f.velocity.toArray(), ...f.angularVelocity.toArray()];
const motion = motionOf(view), { x, y, z } = view.position, fuel = view.fuel, mass = view.mass;
const start = { x, z, altitude: y, speed: view.airspeed, heading: view.heading * Math.PI / 180 };
view.reset(start, world);
assert.notDeepEqual(motionOf(view), motion);
view.reset(start, world, { fuel, mass, motion });
assert.deepEqual(motionOf(host.model), motion);
assert.deepEqual(motionOf(view), motion);
assert.equal(view.fuel, fuel);
assert.equal(view.mass, mass);
assert.equal(view.verticalSpeed, motion[5]);
host.step(1 / 60, { throttle: view.throttle });
host.frame();
assert.ok(Math.abs(view.velocity.x - motion[4]) < 1);
assert.ok(Math.abs(view.roll) > 5);
assert.ok(view.fuel < fuel);
view.setWeather(null);
assert.equal(host.model.weatherConfig, null);
console.log('PASS long-haul motion, crosswind, mass and fuel', FDM);
