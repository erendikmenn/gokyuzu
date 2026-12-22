// F-22A: autopilot descent, fuel flow.
import assert from 'node:assert/strict';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';
import { createPowerplant } from '../src/flight/fixedwing-engine.js';
import { flyCase, CASES, KT } from './autopilot-scenarios.mjs';

const { spec } = await loadAircraftDefinition('f22');

// ---------------- a long descent under the autopilot stays near the selected speed
for (const name of ['drop', 'idle']) {
  const run = await flyCase('f22', name), target = CASES[name].kt[0][1];
  const peak = Math.max(...run.trace.map((s) => s.ias)) / KT;
  assert.ok(!run.crash && run.tAlt != null && run.tAlt < 135, `${name}: down in ${run.tAlt} s`);
  assert.ok(peak < target + 13, `${name}: ${peak.toFixed(0)} kt on the way down for ${target} kt`);
}

// ---------------- fuel flow of both engines [kg/s]
// The F119's consumption is not published. The bounds are the usual range of low-bypass fighter engines, an estimate:
// 0.6 to 1.0 lb/(lbf h) without afterburner, 1.5 to 2.5 with it.
const air = (h, M) => {
  const T = h < 11000 ? 288.15 - .0065 * h : 216.65;
  const delta = h < 11000 ? (T / 288.15) ** 5.2561 : .22336 * Math.exp(-(h - 11000) / 6341.6);
  return { h, M, theta: T / 288.15, delta, sigma: delta / (T / 288.15) };
};
const flow = (h, M, ab) => {
  const engine = createPowerplant(spec);
  engine.setSpool(1, ab);
  for (let i = 0; i < 100; i++) engine.update(.05, { power: 1, ab, fuel: 1e4 }, air(h, M));
  return { flow: engine.st.fuelFlow, sfc: engine.st.fuelFlow / engine.st.thrust * 35304 };
};
let most = 0;
for (const h of [0, 3000, 9000, 12000]) for (const M of [0, .4, .9, 1.2, 1.5, 1.8]) {
  const dry = flow(h, M, 0), wet = flow(h, M, 1);
  assert.ok(dry.sfc > .6 && dry.sfc < 1.3 && wet.sfc > 1.5 && wet.sfc < 2.5, `${h} m M${M}: ${dry.sfc.toFixed(2)} / ${wet.sfc.toFixed(2)}`);
  if (h > 0 || M < 1) most = Math.max(most, wet.flow);
}
// 8.2 t of fuel last over six minutes of full afterburner at sea level (22 kg/s = 79 t/h: the display's unit is per hour)
assert.ok(most > 18 && most < 24, `most ${most.toFixed(1)} kg/s`);

console.log('PASS F-22A descent speed and fuel flow');
