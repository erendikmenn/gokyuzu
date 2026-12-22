// The visual state carries the stabilizer trim (rigs turn the tailplane and the trim wheels with it): same number as the
// flight model's own `trim`, in the JS models and in the WASM core. Run with both node and GK_FDM=wasm.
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
  const seen = new Set();
  for (let i = 0; i < 1200; i++) {
    input.throttle = i < 300 ? .5 : .1;
    f.step(1 / 60, input, world);
    const v = f.getVisualState();
    assert.equal(v.trim, f.trim, `${spec.id}: visual trim`);
    assert.ok(Math.abs(v.trim) <= 1);
    seen.add(v.trim.toFixed(3));
  }
  assert.ok(seen.size > 3, `${spec.id}: the trim follows the speed`);
}
console.log('PASS', FDM, 'visual state carries the stabilizer trim');
