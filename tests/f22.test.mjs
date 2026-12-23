// F-22A: autopilot descent, fuel flow, moving parts of the model.
import assert from 'node:assert/strict';
import * as THREE from 'three';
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
// 0.6 to 1.0 lb/(lbf h) without afterburner at low speed and up to 1.3 at Mach 1.8, 1.5 to 2.5 with it.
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

// ---------------- moving parts of the rig, on a scene of empty nodes (frame of the GLB: x right, y up, z aft)
globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const { createRig } = await import('../src/aircraft/f22/model.js');
const scene = new THREE.Group();
const part = (name, at = [0, 0, 0], parent = scene, mesh = false, material = 'f22_skin') => {
  const o = mesh ? new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), new THREE.MeshStandardMaterial({ name: material })) : new THREE.Group();
  o.name = name; o.position.set(...at); parent.add(o);
  return o;
};
const UP = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, .88, .47).normalize());
for (const s of ['L', 'R']) {
  part('ctl_rudder_' + s, [s === 'L' ? -2 : 2, 1, 6]).quaternion.copy(UP);
  for (const n of ['ctl_aileron_', 'ctl_flaperon_', 'ctl_stabilator_', 'ctl_lef_']) part(n + s);
}
for (const [s, k] of [['L', -1], ['R', 1]]) for (const n of ['gear_main_', 'gear_door_strut_']) {        // local X runs aft on the right, ahead on the left
  part(n + s, [1.36 * k, -.9, .52]).quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, k));
  part(n + s + '_mesh', [0, 0, 0], scene.getObjectByName(n + s), true);
}
part('eye_pilot', [0, .86, -6.05]); part('light_landing', [0, -.9, -4]); part('nozzle_1', [-.7, 0, 5]); part('nozzle_2', [.7, 0, 5]);
part('ab_glow_1', [0, 0, 0], scene, true); part('ab_glow_2', [0, 0, 0], scene, true);
for (const n of ['nozzle_flap_upper_1', 'nozzle_flap_lower_1', 'nozzle_flap_upper_2', 'nozzle_flap_lower_2', 'canopy', 'interior_lite', 'pilot']) part(n);
for (const n of ['gear_nose', 'gear_door_nose_L', 'gear_door_nose_R']) part(n + '_mesh', [0, 0, 0], part(n), true);
part('gear_nose_brace', [0, -.4, 0], scene.getObjectByName('gear_nose'));
part('screen_ufd_R', [0, 0, 0], scene, true);
const rig = createRig(scene), get = (n) => rig.object.getObjectByName(n);
const run = (v, n = 60) => { for (let i = 0; i < n; i++) rig.update(.05, v); };
const tip = (n, local) => get(n).localToWorld(new THREE.Vector3(...local)).sub(get(n).getWorldPosition(new THREE.Vector3()));
const aftOf = (n) => new THREE.Vector3(0, 0, 1).applyQuaternion(UP.clone().invert()).toArray();     // a point aft of the hinge

// a screen stays upright whichever way round the rows of its canvas come: a display of another size may take over in flight (src/app/main.js refitDisplays)
{
  const m = get('screen_ufd_R'), uv = m.geometry.attributes.uv, built = [...uv.array], v = (i) => uv.getY(i), rows = (flipY) => { m.material = new THREE.MeshBasicMaterial({ map: Object.assign(new THREE.Texture(), { flipY }) }); run({}, 2); };
  for (const flipY of [false, true, true, false, true]) { rows(flipY); for (let i = 0; i < uv.count; i++) assert.ok(Math.abs(v(i) - (flipY ? 1 - built[i * 2 + 1] : built[i * 2 + 1])) < 1e-6, `rows ${flipY ? 'bottom' : 'top'} first`); }
}

run({ rudder: 1 });
for (const s of ['L', 'R']) assert.ok(tip('ctl_rudder_' + s, aftOf()).x > .3, 'right pedal: both trailing edges to the right');
run({ rudder: 0, speedbrake: 1 });
assert.ok(tip('ctl_rudder_R', aftOf()).x > .3 && tip('ctl_rudder_L', aftOf()).x < -.3, 'speedbrake: trailing edges apart');
assert.ok(tip('ctl_aileron_R', [0, 0, 1]).y > .3 && tip('ctl_flaperon_R', [0, 0, 1]).y < -.3, 'speedbrake: ailerons up, flaperons down');
run({ elevator: 1 });
assert.ok(tip('ctl_stabilator_L', [0, 0, 1]).y > .3, 'nose up: trailing edge up');
run({ elevator: -1, aileron: 1 });
assert.ok(tip('ctl_stabilator_L', [0, 0, 1]).y < -.3 && tip('ctl_stabilator_L', [0, 0, 1]).y > -.36, 'nose down: trailing edge down, clear of the fin');

// flame: only with afterburner, only from outside, with the vectored flaps
const flame = get('flame_1');
run({ engines: [{ n1: 1, throttle: 1, afterburner: 0 }] });
assert.ok(!flame.visible && get('ab_glow_1').material.emissiveIntensity > .3 && get('ab_glow_1').material.emissiveIntensity < 1, 'dry thrust: dull red, no flame');
run({ engines: [{ n1: 1, throttle: 1, afterburner: 1 }], tvc: { pitch: 1 } });
assert.ok(flame.visible && tip('flame_1', [0, 0, 1]).y > .2 && tip('nozzle_flap_upper_1', [0, 0, 1]).y > .2, 'the jet follows the flaps');
// main legs: they fold outward, each with its strut plate as one piece; plates never hidden, legs only behind closed doors
run({ gear: 1 });
for (const [s, k] of [['L', -1], ['R', 1]]) {
  const leg = get('gear_main_' + s), plate = get('gear_door_strut_' + s);
  const angle = () => leg.quaternion.clone().invert().multiply(plate.quaternion), down = angle(), foot = leg.worldToLocal(leg.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -1, 0))).toArray();
  run({ gear: .5 });
  assert.ok(tip('gear_main_' + s, foot).x * k > .5 && angle().angleTo(down) < 1e-3, 'half way: the wheel is outboard, the plate has turned with the leg');
  run({ gear: .05 }); assert.ok(get(`gear_main_${s}_mesh`).visible);
  run({ gear: 0 });
  assert.ok(!get(`gear_main_${s}_mesh`).visible && get(`gear_door_strut_${s}_mesh`).visible && tip('gear_main_' + s, foot).y > .7, 'up');
  run({ gear: 1 });
}
// nose leg: folds forward behind its open doors, its brace against it; there until the doors have shut
const nose = () => tip('gear_nose', [0, -1, 0]), shown = () => get('gear_nose_mesh').visible;
assert.ok(nose().y < -.99 && get('gear_nose_brace').quaternion.angleTo(new THREE.Quaternion()) < 1e-6, 'down');
assert.ok(get('gear_door_nose_L').quaternion.angleTo(get('gear_door_nose_R').quaternion) > 2.9, 'doors open to both sides');
run({ gear: .5 }); assert.ok(nose().z < -.5, 'half way: the wheel is ahead of the leg');
run({ gear: .1 }); assert.ok(shown(), 'the doors are still closing');
run({ gear: 0 });
assert.ok(!shown() && nose().z < -.9 && nose().y > .2 && get('gear_nose_brace').quaternion.angleTo(new THREE.Quaternion()) > .9, 'up');
assert.ok(get('gear_door_nose_L').quaternion.angleTo(get('gear_door_nose_R').quaternion) < 1e-6, 'doors shut');
run({ canopy: 1 }); assert.ok(tip('canopy', [0, 0, -1]).y > .5, 'the canopy opens at its front'); run({ canopy: 0 });
run({ gear: 1 });
// landing beam: ahead and slightly down, off with the gear up, never out of the light list
const beam = rig.object.getObjectByProperty('isSpotLight', true);
run({ gear: 1, lights: { landing: true } });
const aim = beam.target.getWorldPosition(new THREE.Vector3()).sub(beam.getWorldPosition(new THREE.Vector3())).normalize();
assert.ok(beam.intensity > 100 && aim.z < -.98 && aim.y < 0 && aim.y > -.15);
run({ gear: 0, lights: { landing: true } });
assert.ok(beam.intensity === 0 && beam.visible);

// ---------------- cockpit: the controls move the way the pilot moves them, hands and boots with them
const cabin = new THREE.Group(); cabin.name = 'interior';
const grips = { cockpit_stick: [.39, .1, -6.3], cockpit_throttle: [-.42, .1, -6.2], cockpit_pedal_L: [-.17, .1, -7.1], cockpit_pedal_R: [.17, .1, -7.1], cockpit_gear: [-.35, .3, -6.5] };
for (const [n, at] of Object.entries(grips)) part(n + '_mesh', [0, 0, 0], part(n, at, cabin), true, 'ck_baked');
const palms = { cockpit_stick: [0, .16, 0], cockpit_throttle: [0, .22, 0], cockpit_pedal_L: [0, -.2, .1], cockpit_pedal_R: [0, -.2, .1] };
const tags = { cockpit_stick: 'R', cockpit_throttle: 'L', cockpit_pedal_L: 'foot_L', cockpit_pedal_R: 'foot_R' };
for (const [n, at] of Object.entries(palms)) {
  part('hand_' + tags[n], at, cabin.getObjectByName(n), true, 'crew');
  part('wrist_' + tags[n], at, cabin.getObjectByName(n));
  part('sleeve_' + tags[n], [grips[n][0], grips[n][1] + at[1], grips[n][2] + at[2] + .3], cabin, true, 'crew');
}
const shared = {};
cabin.traverse((o) => { if (o.isMesh) o.material = shared[o.material.name] ??= o.material; });
rig.attachCockpit(cabin);
assert.ok(!cabin.visible && rig.cockpitReady);
rig.setView('cockpit');
assert.ok(cabin.visible && !get('pilot').visible);
const batches = cabin.children.filter((o) => o.isBatchedMesh);
assert.equal(batches.length, 2, 'one draw for the controls, one for the crew');
const hand = (n) => tip(n, palms[n]).sub(new THREE.Vector3(...palms[n]));
run({ elevator: 1 }); assert.ok(hand('cockpit_stick').z > .02, 'stick aft for nose up');
run({ elevator: 0, aileron: 1 }); assert.ok(hand('cockpit_stick').x > .02, 'stick right for roll right');
run({ rudder: 1 }); assert.ok(hand('cockpit_pedal_R').z < -.02 && hand('cockpit_pedal_L').z > .02, 'right pedal ahead');
run({ engines: [{ throttle: 0 }] }); const idle = hand('cockpit_throttle').z;
run({ engines: [{ throttle: 1, afterburner: 1 }] }); assert.ok(hand('cockpit_throttle').z < idle - .1, 'throttles ahead for power');
for (const [n, tag] of Object.entries(tags)) {
  const cuff = cabin.getObjectByName('sleeve_' + tag).localToWorld(new THREE.Vector3(0, 0, -.3));
  assert.ok(cuff.distanceTo(cabin.getObjectByName('wrist_' + tag).getWorldPosition(new THREE.Vector3())) < 1e-6, tag + ': the sleeve ends at the glove');
}
run({ gear: 1 }); const down = get('cockpit_gear').quaternion.clone();
rig.update(.05, { gear: .98 }); run({ gear: .98 }, 20);
assert.ok(get('cockpit_gear').quaternion.angleTo(down) > .8, 'the handle is up while the gear still travels');
run({ gear: 1 }); assert.ok(get('cockpit_gear').quaternion.angleTo(down) < .01);
// the stand-in's cockpit moves on to the full aircraft (app/main.js swapAircraft): everything back to rest, bound again
{
  run({ elevator: 0, aileron: 0, rudder: 0, engines: [{ throttle: 0 }] }, 200);
  const second = createRig(new THREE.Group()), slots = () => batches.map((b) => { const m = new THREE.Matrix4(), all = []; for (let i = 0; i < b.instanceCount; i++) { b.getMatrixAt(i, m); all.push(...m.elements); } return all; }).flat();
  second.attachCockpit(cabin); second.setView('cockpit');
  assert.deepEqual(cabin.children.filter((o) => o.isBatchedMesh), batches, 'no second set of draws');
  const rest = slots();
  for (let i = 0; i < 60; i++) second.update(.05, { elevator: 1, rudder: 1, engines: [{ throttle: 1 }] });
  assert.ok(slots().filter((v, i) => Math.abs(v - rest[i]) > .01).length > 20, 'stick, pedals, throttles and hands still move');
  rig.attachCockpit(cabin); rig.setView('cockpit');
}
const lamp = new THREE.PointLight();
rig.illuminateCockpit(lamp, 0); const day = lamp.intensity;
rig.illuminateCockpit(lamp, 1); assert.ok(lamp.intensity > 0 && lamp.intensity < day * .6);     // (the flood light of the KAAN: .65)
rig.setView('chase'); rig.illuminateCockpit(lamp, 0);
assert.ok(lamp.intensity === 0 && !cabin.visible && get('pilot').visible);

console.log('PASS F-22A descent speed, fuel flow and moving parts');
