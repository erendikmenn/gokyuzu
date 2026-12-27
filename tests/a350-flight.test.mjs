import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import spec from '../src/aircraft/a350/spec.js';
import { world, final } from '../src/aircraft/a350/strip.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { loadWasmFactories } from '../src/flight/wasm-load.js';

const [nose, lf, la, rf, ra] = spec.contacts.map((c) => c.position);
const near = (x, expected) => assert.ok(Math.abs(x - expected) < 1e-6, x + ' vs ' + expected);
near(spec.length, 66.8);
near(spec.span, 64.75);
near(rf.x - lf.x, 10.6);
near((la.z + lf.z) / 2 - nose.z, 28.66);
near(ra.z - rf.z, la.z - lf.z);
assert.ok(la.z > lf.z && lf.z > 0 && nose.z < 0);
assert.equal(new Set(spec.contacts.map((c) => c.position.y)).size, 1);
const zfw = spec.mass.typical - spec.mass.fuelTypical;
assert.ok(zfw <= spec.mass.mzfw && spec.mass.mtow - zfw <= spec.mass.fuelCapacity);

function exercise(create) {
  const f = create(spec);
  const trace = [];
  for (const mass of [spec.mass.typical, spec.mass.mtow]) {
    f.reset({ x: 0, z: 0, heading: 0 }, world, { mass, fuel: mass - zfw, parkingBrake: false });
    assert.deepEqual(f.getVisualState().gearCompression, Array(5).fill(0.35));
    f.command('gear');
    let distance;
    for (let i = 0; i < 70 * 30; i++) {
      if (f.agl > 12 && f.gearHandleDown) f.command('gear');
      const pitch = f.ias >= f.vSpeeds.vr && f.pitch < 11 ? 0.85 : 0;
      f.step(1 / 30, { throttle: 1, pitch, roll: 0, yaw: 0, brake: 0 }, world);
      assert.ok(!f.crashed && !f.tailStrike, f.crashReason);
      if (i < 300) assert.equal(f.gear, 1, 'wheel lock');
      if (f.agl >= 10.67) distance ??= -f.position.z;
      if (i % 30 === 0) trace.push(f.position.y, f.ias, f.pitch, f.gear, ...f.getVisualState().gearCompression);
    }
    assert.ok(distance > 1000 && distance < 3000, 'distance to 35 ft: ' + distance);
    assert.ok(f.agl > 130 && !f.onGround && f.gear === 0);
  }
  f.reset({ x: 0, z: 0, heading: 0, altitude: spec.cruiseAltitude, speed: spec.cruiseSpeed }, world);
  const throttle = f.pendingThrottle;
  for (let i = 0; i < 300; i++) f.step(1 / 30, { throttle, pitch: 0, roll: 0, yaw: 0, brake: 0 }, world);
  assert.ok(Math.abs(f.mach - spec.cruiseMach) < 0.01 && Math.abs(f.verticalSpeed) < 0.5 && throttle < 1);
  trace.push(f.mach, f.altitude, f.verticalSpeed);
  f.reset(final, world);
  f.command('autopilot');
  const approach = { throttle: f.pendingThrottle, pitch: 0, roll: 0, yaw: 0, brake: 0 };
  let touchdown, spoilers = false;
  f.on('touchdown', (e) => { touchdown ??= { ...e, z: f.position.z }; });
  for (let i = 0; i < 90 * 30; i++) {
    if (f.pendingThrottle != null) { approach.throttle = f.pendingThrottle; f.pendingThrottle = null; }
    f.step(1 / 30, approach, world);
    assert.ok(!f.crashed && !f.tailStrike, f.crashReason);
    spoilers ||= f.onGround && f.spoilers > .9;
    if (i % 30 === 0) trace.push(f.position.y, f.position.z, f.verticalSpeed, f.brakes, f.spoilers);
  }
  assert.ok(touchdown?.onRunway && Math.abs(touchdown.verticalSpeed) < 2);
  assert.ok(touchdown.z < 128 && touchdown.z > -900);
  assert.ok(spoilers && f.onGround && f.groundSpeed < 1 && f.position.z > -2200);
  f.dispose?.();
  return trace;
}
const js = exercise(createFixedWingModel);
console.log('PASS A350-900 axle geometry, gear lock, 205/283 t rotation, climb, cruise and autoland (JS)');
const wasm = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url);
if (process.env.GK_FDM_WASM || existsSync(wasm)) {
  const factories = await loadWasmFactories(readFileSync(wasm));
  assert.deepEqual(exercise(factories.fixedWing), js);
  console.log('PASS A350-900 flight traces match (Rust/WASM)');
}
