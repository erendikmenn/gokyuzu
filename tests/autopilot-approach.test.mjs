// The approach the autopilot arms by itself with the gear down (src/flight/fixedwing-autopilot.js): no runway whose glide path meets a hill on
// the way to it (KSFO 01L / 01R from the south-west: of 84 flights 8 to 10 hit the ridge), but the same runway once the hill is behind, or
// when it was chosen on the chart; and a fighter's pilot who turns has the aircraft back, as an airliner's.
//   node tests/autopilot-approach.test.mjs         (also the WASM model when it is built)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createRoute } from '../src/nav/route.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const KT = 0.514444, RAD = Math.PI / 180;
const built = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url), fdm = fs.existsSync(built) ? await loadFdmWasm(fs.readFileSync(built)) : null;
const SPEC = {}; for (const id of ['a320neo', 'b737', 'f16', 'nf5']) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const MODELS = { JS: (id) => createFixedWingModel(SPEC[id], {}), ...(fdm && { WASM: (id) => createWasmFixedWing(fdm, SPEC[id], {}) }) };
const runways = JSON.parse(fs.readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')), ends = runwayEnds(runways), end = (n) => ends.find((e) => e.name === n);
const O1 = end('KSFO 01L'), out = (e, d, side = 0) => [e.x - e.dx * d - e.dz * side, e.z - e.dz * d + e.dx * side];
// a ridge of 330 m across the finals of 01L / 01R, 5 to 8 km before them (as the real one), flat ground elsewhere
const along = (x, z) => -((x - O1.x) * O1.dx + (z - O1.z) * O1.dz), across = (x, z) => Math.abs((x - O1.x) * -O1.dz + (z - O1.z) * O1.dx);
const ground = (x, z) => (across(x, z) < 4000 && along(x, z) > 5000 && along(x, z) < 8000 ? 330 : 3);
const world = { runways, getGroundHeight: ground, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };

function start(make, id, [x, z], heading, altitude, kt, gearDown = false) {
  const m = make(id), input = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
  m.reset({ x, z, altitude, speed: kt * KT, heading: heading * RAD }, world, { gearDown, approach: false });
  let t = 0;
  const run = (s, until = () => false) => { for (const end = t + s; t < end && !m.crashed && !until(); t += 1 / 60) { m.step(1 / 60, input, world); if (m.pendingThrottle != null) { input.throttle = m.pendingThrottle; m.pendingThrottle = null; } } return m; };
  run(1 / 60); m.command('autopilot'); run(3);
  return { m, input, run };
}
let n = 0;
for (const [name, make] of Object.entries(MODELS)) {
  for (const id of ['a320neo', 'b737', 'f16']) for (const side of [-1500, 0, 1500]) { // from the south-west towards the field, gear down
    const f = start(make, id, out(O1, 15000, side), O1.course / RAD, 750, id === 'f16' ? 230 : 190);
    f.m.command('gear'); f.run(300, () => along(f.m.position.x, f.m.position.z) < 4000); n++;
    assert.ok(!f.m.crashed, `${name}, ${id}, ${side} m beside the final: not into the ridge`);
  }
  for (const d of [3500, 4500]) { // the ridge is behind: 01L is a runway as any other
    const f = start(make, 'a320neo', out(O1, d + 400), O1.course / RAD, O1.elevation + (d + 700) * O1.gsTan, 150, true);
    f.m.command('flaps', 3); f.run(20); n++;
    assert.match(String(f.m.autopilot.mode), /LOC|GS|LAND|APP/, `${name}: 01L from ${d} m, ${f.m.autopilot.mode}`);
  }
  { // chosen on the chart: the pilot's runway stays
    const f = start(make, 'a320neo', out(O1, 15000), O1.course / RAD, 750, 190);
    const route = createRoute(); route.env = { groundAt: ground }; f.m.setRoute(route); route.setApproach(O1, 'airliner', route.env); f.m.command('gear'); f.run(60, () => /LOC/.test(f.m.autopilot.mode)); n++;
    assert.match(String(f.m.autopilot.mode), /LOC|GS|APP/, `${name}: 01L when it is chosen`);
  }
  for (const id of ['a320neo', 'b737', 'f16', 'nf5']) for (const stick of [1, 0.12]) { // armed, not captured yet: the pilot turns right
    const E = end('KSFO 28R'), f = start(make, id, out(E, 22000, 3500), E.course / RAD, 900, id[0] === 'a' || id[0] === 'b' ? 200 : 260), told = [];
    f.m.on('nav', (e) => told.push(e.type)); f.m.command('gear'); f.run(4); const h = f.m.heading;
    f.input.roll = stick; f.run(5); f.input.roll = 0; f.run(6); n++;
    const turned = ((f.m.heading - h + 540) % 360) - 180;
    if (stick === 1) { assert.ok(turned > (id[0] === 'f' || id[0] === 'n' ? 15 : 6), `${name}, ${id}: full stick turned ${turned.toFixed(0)}°`); assert.ok(told.includes('hdg')); } else assert.ok(!told.includes('hdg'), `${name}, ${id}: a stick that trembles leaves the approach armed`);
    assert.ok(f.m.autopilot.on);
  }
}
console.log(`PASS the approach the autopilot arms by itself (${n} flights, ${Object.keys(MODELS).join(' and ')})`);
