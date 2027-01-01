// F-4 rig on the nodes of the built GLB (no meshes): signs of the controls, gear geometry, slats, brake chute, contacts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { createRig } from '../src/aircraft/f4/model.js';
import { createFixedWingModel } from './fdm.mjs';
import spec from '../src/aircraft/f4/spec.js';
import { hudView } from '../src/aircraft/f4/instruments.js';

const file = new URL('../assets/aircraft/f4/f4.glb', import.meta.url);
if (!fs.existsSync(file)) { console.log('SKIP F-4 rig: no assets/aircraft/f4'); process.exit(0); }
const tree = (url) => {
  const json = glbJson(fs.readFileSync(url)), scene = new THREE.Group(), list = json.nodes.map((n) => {
    const o = new THREE.Group();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    o.userData = n.extras ?? {};
    return o;
  });
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => list[i].add(list[c])));
  for (const i of json.scenes[0].nodes) scene.add(list[i]);
  return scene;
};
const scene = tree(file);
const rig = createRig(scene), node = (n) => rig.nodes[n];
const idle = { gear: 1, onGround: true, wheelSpeed: 0, gearCompression: [.35, .35, .35], engines: [{ throttle: 0 }, { throttle: 0 }], lights: {} };
const go = (v, seconds = 0) => { for (let t = 0; t <= seconds; t += .05) rig.update(.05, { ...idle, ...v }); scene.updateMatrixWorld(true); };
const at = (n, x = 0, y = 0, z = 0) => node(n).localToWorld(new THREE.Vector3(x, y, z));
/** Where a point 0.3 m behind the hinge goes, up positive. */
const moved = (n, v, seconds) => { go({}); const p = at(n).add(new THREE.Vector3(0, 0, .3)), local = node(n).worldToLocal(p.clone()); go(v, seconds); return node(n).localToWorld(local).sub(p); };

for (const c of spec.contacts) assert.ok(rig.contacts.find((r) => r.name === c.name).position.distanceTo(new THREE.Vector3(c.position.x, c.position.y, c.position.z)) < .01, c.name);
assert.ok(moved('ctl_aileron_L', { aileron: 1 }).y < -.1, 'roll right: left aileron down');
assert.ok(moved('ctl_aileron_R', { aileron: 1 }).y > .001, 'roll right: right aileron slightly up');
assert.ok(moved('ctl_spoiler_R_1', { aileron: 1 }).y > .15, 'roll right: right spoiler up');
assert.ok(Math.abs(moved('ctl_spoiler_L_1', { aileron: 1 }).y) < 1e-6, 'roll right: left spoiler shut');
assert.ok(moved('ctl_stabilator_L', { elevator: 1 }).y > .08, 'nose up: trailing edge up');
assert.ok(moved('ctl_rudder', { rudder: 1 }).x > .1, 'right pedal: trailing edge right');
assert.ok(moved('ctl_flap_R', { flaps: 1 }).y < -.1);
assert.ok(moved('ctl_speedbrake_R', { speedbrake: 1 }).y < -.15);

// slats open and close by themselves, with a gap between the two angles
const slat = () => 2 * Math.acos(Math.min(1, Math.abs(node('ctl_slat_R_1').quaternion.dot(rest)))) > .1, rest = new THREE.Quaternion();
go({}); rest.copy(node('ctl_slat_R_1').quaternion);
const air = { onGround: false, gear: 0, gearCompression: [0, 0, 0], airspeed: 100, wheelSpeed: 0 }, deg = Math.PI / 180;
go({ ...air, aoa: 4.2 * deg }, 3); assert.equal(slat(), false);
go({ ...air, aoa: 5 * deg }, 3); assert.equal(slat(), true);
go({ ...air, aoa: 4.2 * deg }, 3); assert.equal(slat(), true, 'stays out until 3.6 degrees');
go({ ...air, aoa: 3 * deg }, 3); assert.equal(slat(), false);

// wheels in the wells: the nose pair ahead, the main wheels flat in the wing roots; down: tracks and wheelbase, every axle level
const near = (p, q, d, what) => assert.ok(p.distanceTo(new THREE.Vector3(...q)) < d, `${what}: ${p.toArray().map((x) => x.toFixed(3))}`);
const axle = (w) => new THREE.Vector3(1, 0, 0).transformDirection(node(w).matrixWorld);
const turned = (n) => 2 * Math.acos(Math.min(1, Math.abs(node(n).quaternion.dot(shutAt[n])))) / deg;
const doors = ['gear_door_nose_R', ...['L', 'R'].flatMap((s) => [`gear_door_main_${s}_inner`, `gear_door_main_${s}_outer`])], shutAt = {};
go(air);
for (const n of [...doors, 'canopy', 'canopy_rear']) shutAt[n] = node(n).quaternion.clone();
near(at('wheel_nose'), [0, -.273, -4.524], .02, 'nose wheels up');
for (const [s, x] of [['L', -1], ['R', 1]]) {
  near(at(`wheel_main_${s}`), [x * 1.726, -.39, 1.174], .02, `${s} wheel up`);
  assert.ok(Math.abs(axle(`wheel_main_${s}`).y) > .99, `${s} wheel lies flat in the wing`);
}
go({});
near(at('wheel_nose'), [0, -1.73, -5.938], .02, 'nose wheels down');
for (const [s, x] of [['L', -1], ['R', 1]]) near(at(`wheel_main_${s}`), [x * 2.73, -1.574, 1.164], .02, `${s} wheel down`);
for (const w of ['wheel_nose', 'wheel_main_L', 'wheel_main_R']) assert.ok(Math.abs(axle(w).x) > .999, `${w}: axle level`);
for (const n of doors) assert.ok(turned(n) > 70, `${n} is open: ${turned(n)}`);
// the legs are hidden in the wells, the doors on them close their part of the wells: they stay in sight
for (const s of ['L', 'R']) for (const [door, on] of [['strut', 'gear_main_'], ['wheel', 'slide_main_']]) assert.equal(node(`gear_door_main_${s}_${door}`).parent.name, on + s);
{
  const own = tree(file), mesh = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), new THREE.MeshStandardMaterial({ name: 'skin' })), on = {};
  own.traverse((o) => { if (/^(gear|slide|wheel|link|brace|rod)_/.test(o.name)) on[o.name] = o; });
  for (const o of Object.values(on)) { const m = mesh.clone(); m.material = mesh.material.clone(); m.name = ''; o.add(m); on[o.name] = m; }
  const r = createRig(own), seen = (gear) => { r.update(.05, { ...idle, onGround: !!gear, gear }); return Object.keys(on).filter((n) => on[n].visible).sort(); };
  assert.deepEqual(seen(1), Object.keys(on).sort());
  const left = seen(0);
  assert.deepEqual(left, Object.keys(on).filter((n) => n.startsWith('gear_door')).sort());
  assert.equal(left.length, 10, 'four on each main gear, two at the nose: ' + left);
}
go({ ...air, gear: .5 });
for (const s of ['L', 'R']) assert.ok(turned(`gear_door_main_${s}_inner`) > 80, 'the inner doors are out of the way before the wheels pass');
go({ steer: 1 }); assert.ok(axle('wheel_nose').z > .3 && Math.abs(axle('wheel_nose').y) < .05, 'steering right: the wheels turn level, right side back');
go({ canopy: 1 }, 3); for (const n of ['canopy', 'canopy_rear']) assert.ok(Math.abs(turned(n) - 50) < .5, `${n}: ${turned(n)}`);
// the two torque links of each leg share one hinge pin at every position of the strut, folded and steered
go({}, 3);
const pin = Object.fromEntries([['nose', -1], ['main_L', 1], ['main_R', 1]].map(([leg, side]) => {
  const [u, l] = [node(`link_${leg}_u`), node(`link_${leg}_l`)], { link, half } = u.userData, p = at(u.name).add(at(l.name)).multiplyScalar(.5);
  p.z += side * Math.sqrt(link * link - half * half);
  return [leg, [u, l].map((n) => n.worldToLocal(p.clone()))];
}));
for (const gear of [0, .4, .7, 1]) for (const c of [0, .35, .7, 1]) for (const steer of [-.5, 0, .5]) {
  go({ gear, gearCompression: [c, c, c], steer });
  for (const leg of Object.keys(pin)) {
    const gap = node(`link_${leg}_u`).localToWorld(pin[leg][0].clone()).distanceTo(node(`link_${leg}_l`).localToWorld(pin[leg][1].clone()));
    assert.ok(gap < .004, `${leg}: links ${(gap * 1000).toFixed(1)} mm apart at ${gear} / ${c} / ${steer}`);
  }
}
// brake chute: only after a flight, below 200 kt with the levers back, gone at taxi speed. As the flight models tell it: in
// the air the wheels run down, on touching down their speed jumps to that over the ground
const roll = (v, seconds) => go({ airspeed: v, wheelSpeed: v }, seconds), MAX = { engines: [{ throttle: 1 }, { throttle: 1 }] };
go({ airspeed: 0 }, 1);
assert.equal(node('chute').visible, false);
roll(20); roll(40); roll(60); roll(70, 2); assert.equal(node('chute').visible, false, 'not without a flight before');
go(air, 6); go({ ...air, airspeed: 80 });
roll(75, 2); assert.equal(node('chute').visible, true);
assert.ok(node('chute').scale.x > .9);
for (const v of [55, 35, 15]) roll(v);
roll(10, .3); assert.equal(node('chute').visible, true, 'let go, it stays behind');
assert.ok(node('chute').position.z > 11);
roll(10, 6); assert.equal(node('chute').visible, false);
const again = (v = 80) => { go({ airspeed: 0 }); go({ ...air, airspeed: v }, 6); };
again(); go({ airspeed: 75, wheelSpeed: 75, ...MAX }, 2); assert.equal(node('chute').visible, false, 'not on a touch and go');
// a bounce does not lose it; let go at once it lies behind; a flight begun again starts without it
const shut = node('chute_door').quaternion.clone(), out = () => node('chute').visible, open = () => node('chute_door').quaternion.angleTo(shut) > .5;
again(); roll(75, 1); go({ ...air, airspeed: 74, wheelSpeed: 70 }, .3); roll(73, 1);
assert.ok(out() && node('chute').scale.x > .9, 'still there after a bounce');
go({ ...air, airspeed: 74, wheelSpeed: 60 }, 1.5); assert.ok(node('chute').position.z > 30, 'flying again: let go');
go({ ...air, airspeed: 74 }, 5); assert.ok(!out() && !open(), 'the door is shut on the next flight');
roll(75, .1); go({ airspeed: 75, wheelSpeed: 75, ...MAX }, 1);
assert.ok(node('chute').position.toArray().every(Number.isFinite), 'let go before it was out');
for (const v of [{ airspeed: 0 }, { ...air, airspeed: 150 }]) { again(); roll(75, 2); assert.ok(out() && open()); go(v); assert.ok(!out() && !open(), 'a new start: packed'); }
// the stand-in of a start in the air holds its struts still and tells the loads apart (aircraft-lod.js): the chute waits for the nose wheel there too
again(); go({ airspeed: 75, wheelSpeed: 75, loads: [0, .6, .6] }, 2); assert.ok(!out() && !open(), 'not with the nose up');
go({ airspeed: 70, wheelSpeed: 70, loads: [.3, .4, .4] }, 2); assert.ok(out() && open(), 'out with the nose wheel down');
// the same with the flight model: approach, touch-down, roll-out
{
  const ELEV = 4, ends = [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }];
  const world = {
    runways: { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 60, elevation: ELEV, ends }] }] },
    getGroundHeight: () => ELEV, isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050, getObstacleHeight: () => -Infinity, hitTest: () => null,
  };
  const f = createFixedWingModel(spec, {}), input = { pitch: 0, roll: 0, yaw: 0, throttle: .3, brake: 0 };
  go({ airspeed: 0 });
  f.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + 25, speed: 76 }, world, { mass: 16102, approach: true, throttle: .3 }); f.pendingThrottle = null;
  let down = 0, opened = 0, full = 0, gone = 0;
  for (let i = 0; i < 90 * 60 && f.groundSpeed > .5; i++) {
    input.brake = down && f.pitch < 1 ? 1 : 0; if (down) input.throttle = 0;
    f.step(1 / 60, input, world);
    rig.update(1 / 60, f.getVisualState());
    const V = f.groundSpeed, S = node('chute').scale.x;
    if (f.onGround && !down) { down = V; assert.ok(!out(), 'not before the wheels are down'); }
    if (out() && !opened) opened = V;
    if (out() && S > .9 && !full) full = V;
    if (full && V < 14 && !gone && node('chute').position.z > 11) gone = V;
  }
  assert.ok(down > 60 && opened > 45 && opened < down && full > 40 && gone > 5, `touched down at ${down.toFixed(0)} m/s, chute out at ${opened.toFixed(0)}, full at ${full.toFixed(0)}, let go at ${gone.toFixed(0)}`);
}
// (one light, whatever is on: the number of lights must not change)
let spots = 0; rig.object.traverse((o) => { if (o.isLight) spots++; });
assert.equal(spots, 1);
rig.setView('cockpit'); assert.equal(node('pilot').visible, false); assert.equal(node('pilot_rear').visible, true);

// the front cockpit comes in its own file: the simple one goes, the dials are put on its panels, the controls follow the pilot
const cockpit = new URL('../assets/aircraft/f4/f4_cockpit.glb', import.meta.url);
if (fs.existsSync(cockpit)) {
  assert.equal(rig.cockpitReady, false);
  assert.equal(node('interior_lite').visible, true, 'the simple cockpit until then');
  const cabin = tree(cockpit), c = (n) => cabin.getObjectByName(n), tip = (n, x, y, z) => c(n).localToWorld(new THREE.Vector3(x, y, z));
  rig.attachCockpit(cabin);
  assert.equal(rig.cockpitReady, true);
  assert.equal(node('interior_lite').visible, false);
  assert.equal(rig.screens.screen_instruments.geometry.index.count, 6 * 16, 'sixteen dials');
  const eye = rig.eye.pilot, face = rig.screens.screen_instruments.geometry.attributes, p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < face.position.count; i++) {
    p.fromBufferAttribute(face.position, i); n.fromBufferAttribute(face.normal, i);
    assert.ok(n.dot(eye.clone().sub(p).normalize()) > .5 && p.distanceTo(eye) < 1.3, 'every dial faces the pilot');
  }
  const json = glbJson(fs.readFileSync(cockpit)), hud = json.nodes.find((o) => o.name === 'screen_hud'), { min, max } = json.accessors[json.meshes[hud.mesh].primitives[0].attributes.POSITION];
  const at = hud.translation ?? [0, 0, 0], above = (y, z) => Math.atan2(y + at[1] - eye.y, eye.z - z - at[2]) * 180 / Math.PI;      // (the glass leans back: upper edge aft)
  assert.ok(above(max[1], max[2]) > hudView.top + .5, 'the nose is well inside the upper edge of the glass');
  assert.ok(above(min[1], min[2]) < hudView.top - .87 * hudView.height, 'the heading scale is on the glass');
  assert.ok(.78 * hudView.height - hudView.top > 11.9, 'the flight path marker is free at the approach angle of attack');
  for (const name of ['hand_L', 'hand_R']) {                   // looking straight ahead at 16:9 the picture ends 1.23 below the eye per metre ahead
    const box = json.accessors[json.meshes[json.nodes.find((o) => o.name === name).mesh].primitives[0].attributes.POSITION];
    const q = tip(name, ...box.min.map((v, i) => (v + box.max[i]) / 2)).sub(eye);
    assert.ok(q.z < 0 && q.y / q.z < 1.12 && Math.abs(q.x / q.z) < 1.5, `${name} is in the picture: ${(q.y / q.z).toFixed(2)} below, ${(q.x / -q.z).toFixed(2)} aside`);
  }
  const grip = () => tip('cockpit_stick', 0, .3, 0), lever = () => tip('cockpit_throttle', 0, .3, 0), knob = () => tip('cockpit_gear', 0, 0, .1);
  const power = (k) => ({ engines: [{ throttle: k }, { throttle: k }] });
  go({}); let was = grip();
  go({ elevator: 1 }); assert.ok(grip().z - was.z > .03, 'nose up: the stick comes back');
  go({ aileron: 1 }); assert.ok(grip().x - was.x > .03, 'roll right: the stick goes right');
  go(power(0)); was = lever(); go(power(1)); assert.ok(was.z - lever().z > .08, 'full power: levers forward');
  go({}); was = c('cockpit_pedal_R').position.z; go({ rudder: 1 }); assert.ok(c('cockpit_pedal_R').position.z < was - .03, 'right pedal goes forward');
  go({}, 1); was = knob(); go(air, 1); assert.ok(knob().y - was.y > .04, 'gear up: the handle goes up');
  rig.setView('chase');
  assert.equal(node('interior_lite').visible, true); assert.equal(node('pilot').visible, true); assert.equal(c('interior').visible, false);
}
console.log('PASS F-4 rig: controls, slats, gear links, brake chute, contacts, cockpit');
