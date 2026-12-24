// An aircraft that starts with less in its tanks is lighter by that, and full again it weighs what a full one does. (A mission's F-16 with
// 2,000 of its 3,200 kg weighed as much as with all of them; topped up at the tanker it was 1,760 kg too heavy.)
//   node tests/start-fuel.test.mjs         (also the WASM model when it is built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
let n = 0;
for (const id of ['a320neo', 'b737', 'f16', 'f22', 'f35', 'f4', 'kaan', 'nf5']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, M = spec.mass, dry = M.typical - M.fuelTypical;
  assert.ok(dry >= M.empty, `${id}: typical mass less its fuel is under the empty mass`);
  for (const [name, make] of Object.entries({ JS: () => createFixedWingModel(spec, {}), ...(fdm && { WASM: () => createWasmFixedWing(fdm, spec, {}) }) })) {
    const m = make(), start = { x: 0, z: 0, heading: 0, altitude: 3000, speed: spec.spawnSpeed };
    for (const [opts, fuel] of [[{}, M.fuelTypical], [{ fuel: 0.4 * M.fuelCapacity }, 0.4 * M.fuelCapacity], [{ fuel: M.fuelCapacity }, M.fuelCapacity], [{ fuel: 2 * M.fuelCapacity }, M.fuelCapacity]]) {
      m.reset(start, world, opts); n++;
      assert.equal(m.fuel, fuel, `${id} (${name}): fuel`);
      assert.ok(Math.abs(m.mass - dry - fuel) < 1e-6, `${id} (${name}) with ${Math.round(fuel)} kg of fuel weighs ${Math.round(m.mass)}, not ${Math.round(dry + fuel)} kg`);
    }
    m.reset(start, world, { mass: 1.1 * M.typical }); assert.equal(m.mass, 1.1 * M.typical, `${id} (${name}): a mass that was asked for`); n++;
  }
}
console.log(`PASS an aircraft weighs what its fuel makes it weigh (${n} starts, ${fdm ? 'JS and WASM' : 'JS'})`);
