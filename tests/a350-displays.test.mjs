import assert from 'node:assert/strict';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { pages } from '../src/aircraft/a350/displays.js';
import spec from '../src/aircraft/a350/spec.js';
import { world, final } from '../src/aircraft/a350/strip.js';

const state = createFlightState(), f = createFixedWingModel(spec);
const runway = world.runways.airports[0].runways[0].ends[0];
function draw(id) {
  const strings = [];
  const ctx = new Proxy({
    fillText: (s) => {
      assert.doesNotMatch(s, /NaN|undefined|Infinity/);
      strings.push(s);
    },
  }, { get: (target, key) => target[key] ?? ((...args) => {
    for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), key);
  }) });
  pages['a350.' + id][0](ctx, state, runway);
  return strings;
}

f.reset({ x: 0, z: 0 }, world);
readFlight(state, f, world, .03);
assert.ok(draw('ecam').includes('PARK BRK'));
assert.ok(draw('capt').includes('VR 141'));
assert.ok(draw('data').includes('205000'));
assert.ok(draw('chart').includes('GS 0 KT'));

f.reset(final, world);
f.command('autopilot');
f.step(.03, { throttle: .5, pitch: 0, yaw: 0, roll: 0, brake: 0 }, world);
readFlight(state, f, world, .03);
for (const role of ['capt', 'fo']) {
  const lines = draw(role);
  for (const s of ['AP 1', 'LOC', 'G/S', 'TEST 36', 'FLAPS FULL', String(Math.round(state.ias))]) assert.ok(lines.includes(s), s);
  assert.equal(lines.indexOf('AP 1') < lines.indexOf('TEST 36'), role === 'capt');
}
assert.ok(draw('isis').includes(String(Math.round(state.alt))));
assert.ok(draw('fcu').includes('00700'));
assert.ok(draw('mfd').includes('2.16 NM'));
assert.ok(draw('chart').includes('GS ' + Math.round(state.gs) + ' KT'));
assert.ok(draw('data').includes('LOC G/S'));
assert.ok(draw('ecam').includes(state.engines[0].n1.toFixed(1)));
assert.ok(!draw('ecam').includes('PARK BRK'));
state.gearTransit = true;
state.engines[1].n1 = 72.6;
state.warn.overspeed = true;
for (const s of ['TRANSIT', '72.6', 'OVERSPEED']) assert.ok(draw('ecam').includes(s));
console.log('PASS A350 split EFIS, ECAM, MFD, OIS, standby and guidance at park and on approach');
