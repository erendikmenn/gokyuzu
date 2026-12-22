// F-4 rig on the nodes of the built GLB (no meshes): signs of the controls, gear geometry, slats, brake chute, contacts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { createRig } from '../src/aircraft/f4/model.js';
import spec from '../src/aircraft/f4/spec.js';

const file = new URL('../assets/aircraft/f4/f4.glb', import.meta.url);
if (!fs.existsSync(file)) { console.log('SKIP F-4 rig: no assets/aircraft/f4'); process.exit(0); }
const json = glbJson(fs.readFileSync(file));
const list = json.nodes.map((n) => {
  const o = new THREE.Group();
  o.name = n.name;
  if (n.translation) o.position.fromArray(n.translation);
  if (n.rotation) o.quaternion.fromArray(n.rotation);
  o.userData = n.extras ?? {};
  return o;
});
json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => list[i].add(list[c])));
const scene = new THREE.Group();
for (const i of json.scenes[0].nodes) scene.add(list[i]);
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
const air = { onGround: false, gear: 0, gearCompression: [0, 0, 0], wheelSpeed: 100 }, deg = Math.PI / 180;
go({ ...air, aoa: 4.2 * deg }, 3); assert.equal(slat(), false);
go({ ...air, aoa: 5 * deg }, 3); assert.equal(slat(), true);
go({ ...air, aoa: 4.2 * deg }, 3); assert.equal(slat(), true, 'stays out until 3.6 degrees');
go({ ...air, aoa: 3 * deg }, 3); assert.equal(slat(), false);

// wheels in the wells inside the fuselage and wing; torque links meet at every position of the strut
go(air);
for (const w of ['wheel_nose', 'wheel_main_L', 'wheel_main_R']) assert.ok(at(w).y > -.75, w + ' is up');
assert.ok(Math.abs(at('wheel_main_R').x) < 2.3 && Math.abs(at('wheel_main_R').x) > 1.4);
for (const gear of [0, .4, .7, 1]) for (const c of [0, .35, .7, 1]) for (const steer of [0, .5]) {
  go({ gear, gearCompression: [c, c, c], steer });
  for (const leg of ['nose', 'main_L', 'main_R']) {
    const [u, l] = [`link_${leg}_u`, `link_${leg}_l`], span = at(u).distanceTo(at(l));
    assert.ok(span < 2 * Math.abs(node(u).userData.link) + 1e-3, `${leg}: links reach each other at ${gear} / ${c}`);
  }
}
// brake chute: only after a flight, below 200 kt with the levers back, gone at taxi speed
go({}, 1);
assert.equal(node('chute').visible, false);
go({ wheelSpeed: 70 }, 2); assert.equal(node('chute').visible, false, 'not without a flight before');
go(air, 6);
go({ wheelSpeed: 75 }, 2); assert.equal(node('chute').visible, true);
assert.ok(node('chute').scale.x > .9);
go({ wheelSpeed: 10 }, .3); assert.equal(node('chute').visible, true, 'let go, it stays behind');
assert.ok(node('chute').position.z > 11);
go({ wheelSpeed: 10 }, 6); assert.equal(node('chute').visible, false);
go(air, 6);
go({ wheelSpeed: 75, engines: [{ throttle: 1 }, { throttle: 1 }] }, 2); assert.equal(node('chute').visible, false, 'not on a touch and go');
// (one light, whatever is on: the number of lights must not change)
let spots = 0; rig.object.traverse((o) => { if (o.isLight) spots++; });
assert.equal(spots, 1);
rig.setView('cockpit'); assert.equal(node('pilot').visible, false); assert.equal(node('pilot_rear').visible, true);
console.log('PASS F-4 rig: controls, slats, gear links, brake chute, contacts');
