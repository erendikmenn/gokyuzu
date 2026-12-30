import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWasmFactories } from '../src/flight/wasm-load.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { pages } from '../src/aircraft/a350/displays.js';
import { deviation } from '../src/aircraft/a350/efis.js';
import spec from '../src/aircraft/a350/spec.js';
import { world, final } from '../src/aircraft/a350/strip.js';

const state = createFlightState();
const runway = runwayEnds(world.runways)[0];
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

function exercise(create) {
  const f = create(spec);
  f.reset({ x: 0, z: 0 }, world);
  readFlight(state, f, world, .03);
  assert.ok(draw('ecam').includes('PARK BRK'));
  assert.ok(draw('capt').includes('VR 141'));
  assert.ok(draw('data').includes('205000'));
  assert.ok(draw('chart').includes('GS 0 KT'));
  assert.equal(deviation(state, runway), null);

  // The service tug drives the wheels while the flight velocity remains zero.
  const tow = { spec, onGround: true, velocity: { x: 0, y: 0, z: 0 }, visual: { wheelSpeed: -1.5 } };
  readFlight(state, tow, world, .03);
  assert.ok(draw('chart').includes('GS 3 KT'));
  assert.equal(state.ias, 0);
  tow.onGround = false;
  readFlight(state, tow, world, .03);
  assert.equal(state.gs, 0, 'ignore a spinning wheel in flight');

  f.reset(final, world);
  f.command('autopilot');
  f.step(.03, { throttle: .5, pitch: 0, yaw: 0, roll: 0, brake: 0 }, world);
  readFlight(state, f, world, .03);
  const path = deviation(state, runway);
  assert.ok(Math.abs(path.lateral) < .01 && Math.abs(path.vertical) < .05);
  const highRight = deviation({ ...state, x: 110, alt: state.alt + 100 }, runway);
  assert.ok(highRight.lateral < 0 && highRight.vertical < 0);
  assert.equal(deviation({ ...state, track: 180 }, runway), null);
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
  const labels = Object.keys(pages).map((id) => draw(id.slice(5)));
  state.gearTransit = true;
  state.engines[1].n1 = 72.6;
  state.warn.overspeed = true;
  for (const s of ['TRANSIT', '72.6', 'OVERSPEED']) assert.ok(draw('ecam').includes(s));
  state.gearUp = true;
  state.gearTransit = false;
  state.spoilers = .83;
  assert.ok(draw('ecam').includes('F/CTL') && draw('ecam').includes('83%'));
  f.dispose?.();
  return labels;
}
const js = exercise(createFixedWingModel);
console.log('PASS A350 split EFIS, ECAM, MFD, OIS, standby and guidance at park and on approach');
if (process.env.GK_FDM_WASM) {
  const wasm = await loadWasmFactories(readFileSync(process.env.GK_FDM_WASM));
  assert.deepEqual(exercise(wasm.fixedWing), js);
  console.log('PASS A350 JS and Rust/WASM display readouts match on approach');
}
