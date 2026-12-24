// Which way everything goes: every steering key and every axis of a gamepad, through the shipped input source, into every aircraft on
// the ground, in the air and (helicopter) in the hover, with and without the flight assist. D banks right and turns right, S lifts the
// nose, E turns it right, more throttle is faster or higher. Then the parts one sees: rudders, ailerons, elevators and the nose wheel of
// the real models (skipped without the asset files). A right pedal that turned seven aircraft left had passed every other test: they all
// compared one version of the model with another. Run: node tests/control-directions.test.mjs [ids]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { build, have, settle } from './real-rigs.mjs';
import { createInput } from '../src/flight/input.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';

const IDS = (process.argv[2] || 'a320neo,b737,f16,f4,f22,f35,kaan,nf5,uh60').split(',');
const pad = { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
let pads = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const WORLD = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const wrap = (a) => ((a % 360) + 540) % 360 - 180;

/** An aircraft with the hands on it: `hold(what)` presses, `run(s)` flies. where: 'ground' | 'cruise' | 'hover' */
function sit(spec, where, assist) {
  const heli = spec.category === 'helicopter', f = (heli ? createHelicopterModel : createFixedWingModel)(spec, {}), h = {};
  f.reset(where === 'ground' ? { x: 0, z: 0, heading: 1 } : { x: 0, z: 0, heading: 1, altitude: 2500, speed: where === 'hover' ? 0 : spec.spawnSpeed }, WORLD); f.setAssist(assist);
  pads = [pad]; pad.axes.fill(0);
  const input = createInput({ addEventListener: (t, fn) => { h[t] = fn; } }); input.setAircraft(spec); input.setThrottle(f.pendingThrottle ?? f.throttle ?? 0); f.pendingThrottle = null;
  const run = (s) => { for (let k = 0; k < Math.round(s * 60); k++) { input.update(1 / 60); f.step(1 / 60, input.state, WORLD); } return f; };
  const key = (type) => (code) => h[type]({ code, key: code, repeat: false, target: null, preventDefault() {} });
  const hold = (what) => { if (typeof what === 'string') key('keydown')(what); else pad.axes[what[0]] = what[1]; }, drop = (what) => { if (typeof what === 'string') key('keyup')(what); else pad.axes[what[0]] = 0; };
  run(2);
  return { f, input, run, hold, drop };
}
// [control, the way it has to go]
const PITCH = [['KeyS', 1], ['KeyW', -1], ['ArrowDown', 1], ['ArrowUp', -1], [[1, 1], 1], [[1, -1], -1]];
const ROLL = [['KeyD', 1], ['KeyA', -1], ['ArrowRight', 1], ['ArrowLeft', -1], [[0, 1], 1], [[0, -1], -1]];
const YAW = [['KeyE', 1], ['KeyQ', -1], [[2, 1], 1], [[2, -1], -1]];
const LEVER = [['KeyX', 1], ['KeyZ', -1], ['ShiftLeft', 1], [[3, -1], 1], [[3, 1], -1]];

let count = 0;
for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter';
  for (const assist of [false, true]) {
    for (const where of heli ? ['hover', 'cruise'] : ['cruise']) {
      const goes = (list, what, secs, least, read, { then = 0 } = {}) => {
        for (const [control, way] of list) {
          const s = sit(spec, where, assist), was = read(s.f, s.input), about = `${id}, ${where}, ${assist ? 'assisted' : 'by hand'}, ${Array.isArray(control) ? `pad axis ${control}` : control}: ${what}`;
          s.hold(control); if (then) { for (let k = 0; k < 40 && Math.abs(s.f.roll) < 8; k++) s.run(0.05); s.drop(control); s.run(then); } else s.run(secs);
          const d = way * wrap(read(s.f, s.input) - was);
          assert.ok(!s.f.crashed && d > least, `${about} went ${d.toFixed(2)} the right way, more than ${least} expected`); count++;
        }
      };
      goes(PITCH, 'the nose', 1, 1, (f) => f.pitch);
      goes(ROLL, 'the bank', 0.7, 1.5, (f) => f.roll);
      if (where !== 'hover') goes(ROLL, 'the turn once it banks 8°', 0, 0.3, (f) => f.heading, { then: 4 });
      goes(YAW, 'the nose', 1.5, 3, (f) => f.heading);
      if (!heli) { goes(YAW, 'the rudder', 0.7, 0.02, (f) => f.rudder); goes(YAW, 'the drawn rudder', 0.7, 0.02, (f) => f.getVisualState().rudder); goes(ROLL, 'the drawn ailerons', 0.3, 0.02, (f) => f.getVisualState().aileron); goes(PITCH, 'the drawn elevator', 0.3, 0.005, (f) => f.getVisualState().elevator); }
    }
    if (heli) {   // the collective, from the hover
      for (const [control, way] of LEVER) { const s = sit(spec, 'hover', assist), was = s.f.altitude; s.hold(control); s.run(0.6); s.drop(control); s.run(2.5); assert.ok(way * (s.f.altitude - was) > 1, `${id}, hover, ${control}: ${(s.f.altitude - was).toFixed(1)} m`); count++; }
      continue;
    }
    // rolling at taxi speed: the pedals and, with the assist, nothing else turn it; the nose wheel stands that way
    for (const [control, way] of YAW) {
      const s = sit(spec, 'ground', assist); s.input.setThrottle(0.6); while (s.f.groundSpeed < 12) s.run(0.5); s.input.setThrottle(0);
      const was = s.f.heading; s.hold(control); s.run(2); const d = way * wrap(s.f.heading - was);
      assert.ok(d > 2, `${id}, on the ground, ${control}: the nose went ${d.toFixed(2)}° the right way`); assert.ok(way * s.f.getVisualState().steer > 0.01, `${id}, on the ground, ${control}: the nose wheel stands at ${s.f.getVisualState().steer}`); count += 2;
    }
    for (const [control, way] of LEVER) { const s = sit(spec, 'cruise', assist); s.input.setThrottle(0.5); s.run(6); const was = s.f.ias; s.hold(control); s.run(8); const d = way * (s.f.ias - was); assert.ok(d > 1, `${id}, ${control}: ${d.toFixed(1)} m/s faster that way`); count++; }
  }
}

// ---- the parts one sees ------------------------------------------------------------------------------------------------------------------------
let drawn = 0;
for (const id of IDS.filter((x) => x !== 'uh60' && have(x))) {
  const rig = await build(id), parts = {}; rig.object.traverse((o) => { if (/^(ctl_|wheel_nose|gear_nose_steer)/.test(o.name)) parts[o.name] = o; });
  const now = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  // (the F-4's ailerons hardly go up: 1°)
  /** How far the trailing edge (what points aft at rest) of each part goes to the right and up. */
  const moved = (over) => { settle(rig, {}, 6); const was = Object.fromEntries(Object.entries(parts).map(([n, o]) => [n, now(o).invert()])); settle(rig, over, 6); return Object.fromEntries(Object.entries(parts).map(([n, o]) => { const v = new THREE.Vector3(0, 0, 1).applyQuaternion(was[n]).applyQuaternion(now(o)); return [n, v]; })); };
  const say = (list, over, axis, way, text) => { const m = moved(over), names = Object.keys(parts).filter((n) => list.test(n)); assert.ok(names.length, `${id}: no part for "${text}"`); for (const n of names) { assert.ok(way * m[n][axis] > 0.05, `${id}, ${text}: ${n} ${m[n][axis].toFixed(2)}`); drawn++; } };
  say(/^ctl_rudder/, { rudder: 1 }, 'x', 1, 'right pedal, trailing edge right'); say(/^ctl_rudder/, { rudder: -1 }, 'x', -1, 'left pedal, trailing edge left');
  const wing = Object.keys(parts).some((n) => /^ctl_aileron/.test(n)) ? 'aileron' : 'flaperon';
  say(new RegExp(`^ctl_${wing}_L`), { aileron: 1 }, 'y', -1, 'roll right, the left one down'); if (id !== 'f4') say(new RegExp(`^ctl_${wing}_L`), { aileron: -1 }, 'y', 1, 'roll left, the left one up');
  say(new RegExp(`^ctl_${wing}_R`), { aileron: -1 }, 'y', -1, 'roll left, the right one down');
  say(/^ctl_(elevator|stabilator)/, { elevator: 1 }, 'y', 1, 'nose up, trailing edge up'); say(/^ctl_(elevator|stabilator)/, { elevator: -1 }, 'y', -1, 'nose down, trailing edge down');
  say(/^wheel_nose/, { steer: 0.5 }, 'x', -1, 'steering right, the back of the wheel goes left'); say(/^wheel_nose/, { steer: -0.5 }, 'x', 1, 'steering left, the back of the wheel goes right');
}
console.log(`PASS every control goes its way: ${count} presses in ${IDS.length} aircraft, ${drawn} drawn parts${drawn ? '' : ' (no model files)'}`);
