import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Group, Vector3 } from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { bindGear } from '../src/aircraft/a350/gear.js';
import { createInspection, createRig, model } from '../src/aircraft/a350/model.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < .00001, a + ' vs ' + b);
const parked = Object.freeze({ flaps: .28, slats: .6, spoilers: 0, speedbrake: 0, elevator: -.1, rudder: .2,
  engines: [Object.freeze({ n1: .22, reverser: 0 }), Object.freeze({ n1: .23, reverser: .1 })] });
for (const hz of [20, 60, 120]) {
  let pose;
  const inspection = createInspection(parked, (v) => { pose = v; });
  const advance = (seconds) => {
    for (let i = 0; i < Math.round(hz * seconds); i++) inspection.step(1 / hz);
  };
  inspection.aim(1);
  inspection.step(0);
  assert.deepEqual(pose, parked);
  advance(.6);
  near(pose.spoilers, .5);
  near(pose.flaps, .64);
  near(pose.engines[0].reverser, .5);
  advance(.7);
  near(pose.spoilers, 1);
  inspection.aim(0);
  advance(.6);
  near(pose.speedbrake, .5);
  inspection.aim(.8);
  inspection.step(0);
  near(pose.spoilers, .5);
  advance(.1);
  assert.ok(pose.spoilers > .5 && pose.spoilers < .8);
  advance(.3);
  near(pose.spoilers, .8);
  inspection.aim(null);
  assert.equal(inspection.done, false);
  advance(.4);
  assert.ok(pose.spoilers > 0 && pose.spoilers < .8);
  advance(.6);
  assert.equal(inspection.done, true);
  assert.deepEqual(pose, parked);
}
console.log('PASS A350 parked inspection at 20/60/120 Hz, retargeting and exact restoration');

const nodes = new Map();
function find(name) {
  if (!nodes.has(name)) nodes.set(name, new Group());
  return nodes.get(name);
}
for (const name of ['nose', 'main_L', 'main_R']) {
  const d = name === 'nose' ? 0 : name === 'main_L' ? -1 : 1;
  find('brace_' + name + '_upper').position.set(-2 * d, 0, d ? 0 : -2);
  find('brace_' + name + '_lower').position.set(-d * 1.25, -1.25, d ? 0 : -1.25);
  find('brace_' + name + '_pin').position.y = -2;
  find('torque_' + name + '_upper').position.y = .8;
  find('pin_' + name + '_upper').position.set(0, -.4, .47);
  if (d) find('damper_' + name + '_rod').position.set(0, -.67, -.75);
}
const step = bindGear(find);
const v = { gear: 1, gearCompression: [.35, .35, .35, .35, .35], steer: .25, wheelSpeed: 7 };
step(.1, v);
near(find('oleo_main_L').position.y, 0);
near(find('wheel_main_R_A').rotation.x, -1);
near(find('truck_nose').rotation.y, -.25);
v.gearCompression[1] = .5;
v.gearCompression[2] = .2;
step(.1, v);
assert.ok(find('truck_main_L').rotation.x > .1);
near(find('truck_main_R').rotation.x, 0);
v.gearCompression.fill(0);
for (const gear of [1, .87, .68, .5, .24, .1, 0, .24, .5, .7, 1]) {
  step(.1, { gear, gearCompression: v.gearCompression });
  for (const key of ['nose', 'main_L', 'main_R']) {
    const leg = find('gear_' + key);
    if (!leg.visible) continue;
    const pin = find('brace_' + key + '_pin').position.clone().applyQuaternion(leg.quaternion);
    const upper = find('brace_' + key + '_upper'), lower = find('brace_' + key + '_lower');
    near(lower.position.distanceTo(upper.position), Math.hypot(.75, 1.25));
    near(lower.position.distanceTo(pin), Math.hypot(1.25, .75));
  }
  assert.equal(find('gear_main_L').visible, gear > .16);
}
near(find('oleo_main_R').position.y, -.32);
near(find('gear_door_nose_L').rotation.z, 0);
console.log('PASS A350 axle articulation, oleos, steering, wheel spin and folding braces');

// A direct spawn with the gear up must solve the same geometry as a slow
// retraction, including the final pose before the doors close.
v.gearCompression.fill(.35);
step(0, v);
step(0, { ...v, gear: 0 });
for (const [key, side] of [['main_L', -1], ['main_R', 1]]) {
  const leg = find('gear_' + key), truck = find('truck_' + key);
  near(leg.rotation.z, -side * Math.PI / 2);
  near(find('oleo_' + key).position.y, -.32);
  near(truck.rotation.x, -9.3 * Math.PI / 180);
  const forward = new Vector3(0, 0, -1).applyQuaternion(truck.quaternion).applyQuaternion(leg.quaternion);
  assert.ok(side * forward.x < -.16);
  near(forward.y, 0);
}
for (const gear of [0, .16, .48, .87, .52, .16, .87]) {
  step(0, { ...v, gear });
  near(find('truck_nose').rotation.y, 0);
  near(find('gear_door_main_L').rotation.z, gear ? Math.PI / 2 : 0);
  near(find('gear_door_main_R').rotation.z, gear ? -Math.PI / 2 : 0);
}
step(0, v);
near(find('truck_nose').rotation.y, -.25);
near(find('truck_main_L').rotation.x, 0);
console.log('PASS A350 toe-down trim, mirrored stowage, steering centring and reversal');

// No mesh decode needed to exercise every generated transform in Node.
if (existsSync(new URL(model.url))) {
  const glb = glbJson(readFileSync(new URL(model.url)));
  const scene = new Group();
  const parts = glb.nodes.map((n) => {
    const o = new Group();
    o.name = n.name;
    o.userData = n.extras || {};
    if (n.translation) o.position.fromArray(n.translation);
    return o;
  });
  glb.nodes.forEach((n, i) => n.children?.forEach((j) => parts[i].add(parts[j])));
  for (const i of glb.scenes[glb.scene].nodes) scene.add(parts[i]);
  const rig = createRig(scene);
  const at = (name) => scene.getObjectByName(name);
  const pos = (name) => at(name).getWorldPosition(new Vector3());
  const spoiler = (side, i) => 2 * Math.acos(at('ctl_spoiler_' + side + '_' + i).quaternion.w) / (51 * Math.PI / 180);
  const out = Object.freeze({ speedbrake: 1 }), stowed = Object.freeze({ speedbrake: 0 });
  for (const hz of [20, 60, 120]) {
    const advance = (v, seconds) => {
      for (let i = 0; i < Math.round(hz * seconds); i++) rig.update(1 / hz, v);
    };
    advance(out, .3);
    near(spoiler('L', 3), .74 * .3 / .66);
    near(spoiler('R', 7), spoiler('L', 3));
    near(spoiler('L', 1), 0);
    rig.update(0, stowed);
    near(spoiler('L', 3), .74 * .3 / .66);
    advance(stowed, .1);
    near(spoiler('L', 3), .74 * .2 / .66);
    advance(out, .7);
    near(spoiler('L', 3), .74);
    advance(stowed, .3);
    near(spoiler('L', 3), .74 * (1 - .3 / .66));
    advance(stowed, .4);
    near(spoiler('L', 3), 0);
  }
  rig.update(.3, out);
  const partial = spoiler('L', 3);
  const demo = rig.inspect({ ...parked, speedbrake: 1, onGround: true });
  demo.aim(1);
  demo.step(.6);
  near(spoiler('L', 3), (partial + 1) / 2);
  near(spoiler('L', 1), .5);
  demo.aim(null);
  demo.step(1);
  near(spoiler('L', 3), partial);
  rig.update(0, out);
  near(spoiler('L', 3), partial);
  rig.resetSpeedbrake();
  rig.update(0, stowed);
  near(spoiler('R', 3), 0);
  for (const spoilers of [.24, .8, 1, .35, 0]) {
    rig.update(.01, { onGround: true, spoilers });
    for (const side of ['L', 'R']) for (let i = 1; i <= 8; i++) near(spoiler(side, i), spoilers);
  }
  rig.update(.01, { aileron: 1 });
  near(spoiler('R', 4), .62);
  near(spoiler('L', 4), 0);
  console.log('PASS A350 K travel, reversal, reset, roll and direct touchdown spoilers');
  for (const load of [0, .08, .35, .8, 1]) {
    rig.update(.1, { gear: 1, gearCompression: [load, load, load * .6, load * .75, load] });
    for (const name of ['nose', 'main_L', 'main_R']) {
      near(pos('pin_' + name + '_upper').distanceTo(pos('pin_' + name + '_lower')), 0);
      if (name === 'nose') continue;
      const body = at('damper_' + name + '_body'), rod = at('damper_' + name + '_rod');
      const direction = new Vector3(0, -.67, -.75).normalize();
      const axis = pos(rod.name).sub(pos(body.name)).normalize();
      near(direction.clone().transformDirection(body.matrixWorld).distanceTo(axis), 0);
      near(direction.transformDirection(rod.matrixWorld).distanceTo(axis), 0);
    }
  }
  const door = pos('door_1L'), tip = pos('light_nav_R'), fuel = pos('service_fuel_L');
  assert.equal(Object.keys(rig.service).length, 17);
  assert.equal(rig.service.tow.parent.name, 'truck_nose');
  rig.update(.1, { onGround: true, steer: .5 });
  assert.ok(pos('service_tow').x > .1);
  rig.update(4, { gear: 1, onGround: true, doors: { '1L': 1, FWD: 1 } });
  assert.ok(at('door_FWD').rotation.z > 2 && pos('door_1L').z < door.z - 1);
  assert.equal(at('door_AFT').rotation.z, 0);
  rig.update(4, { gear: 0, airspeed: 123, flaps: 1, slats: 1, speedbrake: 1, engines: [{ n1: .5 }] });
  near(pos('door_1L').distanceTo(door), 0);
  near(at('door_FWD').rotation.z, 0);
  assert.ok(pos('light_nav_R').y > tip.y + 1.5);
  assert.ok(pos('service_fuel_L').y > fuel.y + .1);
  assert.ok(at('ctl_flap_R_1').rotation.x > .4 && at('ctl_slat_L_1').rotation.x < -.2);
  assert.ok(at('ctl_spoiler_L_3').rotation.x < -.4 && at('fan_1').rotation.z !== 0);
  const lamps = at('a350_lamps');
  assert.ok(!lamps.visible);
  const lights = { nav: true, beacon: true, strobe: true };
  rig.update(.1, { time: 0, lights, gear: 0, airspeed: 123 });
  assert.equal(lamps.geometry.drawRange.count, 7);
  const lens = new Vector3().fromBufferAttribute(lamps.geometry.attributes.position, 1);
  near(lens.distanceTo(pos('light_nav_R')), 0);
  rig.update(.1, { time: .5, lights, gear: 0, airspeed: 123 });
  assert.equal(lamps.geometry.drawRange.count, 3);
  rig.update(4, { onGround: true, gear: 1 });
  assert.ok(!lamps.visible);
  for (const c of rig.contacts) {
    const wheel = pos(c.name.replace('contact_', 'wheel_'));
    near(wheel.y - c.position.y, c.kind === 'nose' ? .525 : .7);
  }
  console.log('PASS generated A350 rig returns to rest after flight and ground service');
}

// The airborne scrubber must never edit the FDM or actuate another surface.
for (const initial of [0, .37, 1]) {
  const state = { gear: initial, engines: [], flaps: .25, onGround: false };
  let pose;
  const study = createInspection(state, p=>{ pose=p; }, true);
  for (const target of [1,.48,0,null]) {
    study.aim(target);
    for (let i=0;i<90;i++) study.step(1/60);
    assert.equal(pose.gear, target ?? initial);
    assert.equal(state.gear, initial);
    assert.equal(pose.flaps,.25);
  }
  assert.ok(study.done);
}
console.log('PASS A350 airborne gear inspection and return to the flight pose');
