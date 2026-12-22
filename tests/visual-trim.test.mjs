// The visual state carries the stabilizer trim (rigs turn the tailplane and the trim wheels with it) and whether the autothrust
// flies (an Airbus' levers then stay at CL): the flight model's own values, in the JS models and in the WASM core. Run with both node and GK_FDM=wasm.
import assert from 'node:assert/strict';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';
import { createFixedWingModel, FDM } from './fdm.mjs';

const world = {
  getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null, runways: { airports: [] },
};
const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
for (const spec of [a320, b737]) {
  const f = createFixedWingModel(spec, {});
  f.reset({ x: 0, z: 0, altitude: 3000, speed: 150, heading: 0 }, world);
  const seen = new Set(), auto = new Set();
  for (let i = 0; i < 1200; i++) {
    input.throttle = i < 300 ? .5 : .1;
    if (i === 600) f.command('autopilot');
    f.step(1 / 60, input, world);
    const v = f.getVisualState();
    assert.equal(v.trim, f.trim, `${spec.id}: visual trim`);
    assert.ok(Math.abs(v.trim) <= 1);
    assert.equal(v.athr, f.autopilot.athr, `${spec.id}: visual autothrust`);
    seen.add(v.trim.toFixed(3)); auto.add(v.athr);
  }
  assert.ok(seen.size > 3, `${spec.id}: the trim follows the speed`);
  assert.equal(auto.size, 2, `${spec.id}: autothrust off, then on`);
}
console.log('PASS', FDM, 'visual state carries the stabilizer trim and the autothrust');
