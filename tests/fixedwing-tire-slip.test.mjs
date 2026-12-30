// One contact substep on level ground. Set GK_FDM_WASM to compare the Rust core bit for bit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const world = { getGroundHeight: () => 0, isOnRunway: () => true, isWater: () => false };
const DEG = Math.PI / 180, KT = 0.514444;
function run(make) {
  const states = [];
  function contact(speed, drift, gear, bank = 0) {
    const f = make({ ...spec, gear: { ...spec.gear, ...gear } });
    const half = bank * DEG / 2;
    const motion = [0, 0, -Math.sin(half), Math.cos(half), drift, 0, -speed, 0, 0, 0];
    f.reset({ x: 0, z: 0, altitude: f.gearHeight, heading: 0, speed }, world, { gearDown: true, motion });
    f.step(spec.substep ?? 1 / 240, { throttle: 0, pitch: 0, roll: 0, yaw: 0, brake: 0 }, world);
    if (bank) {
      assert.ok(f.crashed);
      assert.match(f.crashReason, /Motor yere çarptı/);
    } else assert.ok(f.onGround && !f.crashed, f.crashReason);
    states.push([...f.velocity.toArray(), ...f.angularVelocity.toArray(), f.crashReason]);
    const vx = f.velocity.x;
    f.dispose?.();
    return vx;
  }

  // Subtract the same step without side grip to isolate the tyre impulse from aerodynamics.
  // At half the peak slip tangent we expect 75% grip, at and beyond the peak 100%.
  const curve = { peakSlipDeg: 10 };
  for (const speed of [35, 72]) for (const sign of [-1, 1]) for (const fraction of [0.01, 0.5, 1, 1.5]) {
    const drift = sign * speed * Math.tan(10 * DEG) * fraction;
    const free = contact(speed, drift, { lateralFriction: 0 });
    const full = contact(speed, drift, {}) - free;
    const impulse = contact(speed, drift, curve) - free;
    assert.ok(full * sign < 0 && impulse * sign < 0);
    const expected = fraction >= 1 ? 1 : fraction * (2 - fraction);
    assert.ok(Math.abs(impulse / full - expected) < 1e-10, `${speed} m/s, drift ${drift}: ${impulse / full}`);
    const halfGrip = contact(speed, drift, { ...curve, lateralFriction: spec.gear.lateralFriction / 2 }) - free;
    assert.ok(Math.abs(halfGrip / impulse - 0.5) < 1e-10);
  }
  for (const speed of [0, 10 * KT, 15 * KT]) assert.equal(contact(speed, 0.3, curve), contact(speed, 0.3, {}));
  // Halfway through the taxi transition, a half-peak slip gives the mean of full and 75% grip.
  const mid = 22.5 * KT, drift = mid * Math.tan(10 * DEG) / 2;
  const free = contact(mid, drift, { lateralFriction: 0 });
  const ratio = (contact(mid, drift, curve) - free) / (contact(mid, drift, {}) - free);
  assert.ok(Math.abs(ratio - 0.875) < 1e-10);
  for (const peakSlipDeg of [0, -1, 90]) assert.equal(contact(72, 0.3, { peakSlipDeg }), contact(72, 0.3, {}));
  for (const bank of [-8, 8]) contact(72, 0, curve, bank);
  return states;
}

const js = run(createFixedWingModel);
if (process.env.GK_FDM_WASM) {
  const core = await loadFdmWasm(readFileSync(process.env.GK_FDM_WASM));
  assert.deepEqual(run((s) => createWasmFixedWing(core, s)), js);
}
console.log(`PASS tyre slip, grip limit, taxi and nacelle strikes (${js.length} steps, ${process.env.GK_FDM_WASM ? 'JS = WASM' : 'JS'})`);
