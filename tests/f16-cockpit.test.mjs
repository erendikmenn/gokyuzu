// F-16C: stick, throttle, pedals and gear handle move with the flight state and the pilot's hands stay on them
// (src/aircraft/f16/cockpit.js; the nodes come from blender/aircraft/f16/f16_ck_finish.py).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { TRAVEL, livingCockpit } from '../src/aircraft/f16/cockpit.js';

const CONTROLS = ['cockpit_stick', 'cockpit_throttle', 'cockpit_pedal_L', 'cockpit_pedal_R', 'cockpit_gear_handle'];
const crew = new THREE.MeshStandardMaterial({ name: 'crew' }), panel = new THREE.MeshStandardMaterial({ name: 'ck_baked' });
const put = (name, parent, x, y, z, material) => {
  const o = material ? new THREE.Mesh(new THREE.BoxGeometry(.02, .02, .06), material) : new THREE.Object3D();
  o.name = name; o.position.set(x, y, z); parent.add(o); return o;
};
const cabin = new THREE.Object3D();
put('ck_main', cabin, 0, 0, 0, panel);
const [stick, lever, left, right, handle] = [[.3, .39, -4.77], [-.29, .37, -4.73], [-.12, .14, -5.53], [.12, .14, -5.53], [-.25, .28, -4.96]].map((p, i) => put(CONTROLS[i], cabin, ...p, panel));
put('hand_R', stick, 0, .1, 0, crew); put('wrist_R', stick, 0, .12, .05);
put('hand_L', lever, 0, .1, 0, crew); put('wrist_L', lever, 0, .12, .05);
put('sleeve_R', cabin, .32, .46, -4.42, crew); put('sleeve_L', cabin, -.32, .47, -4.42, crew);

const loaded = []; cabin.traverse((o) => loaded.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
const living = livingCockpit(cabin, .9);
assert.ok(living, 'a cockpit with controls comes alive');
assert.equal(livingCockpit(cabin, .9), living, 'the same cockpit is joined once (stand-in, then the full model)');
assert.equal(livingCockpit(new THREE.Object3D(), .9), null, 'an old cockpit without controls stays as it was');
assert.equal(living.parts.meshes.length, 2, 'two draws: controls and crew');

const v = { elevator: 0, aileron: 0, rudder: 0, gear: 1, engines: [{ throttle: 0 }] };
const settle = (o) => { Object.assign(v, o); for (let i = 0; i < 120; i++) living.update(1 / 60, v); };
settle({});
assert.ok(stick.rotation.x === 0 && Math.abs(stick.rotation.z) === 0, 'stick centred');
assert.ok(Math.abs(lever.position.z - (-4.73 + TRAVEL.idle)) < 1e-4, 'throttle at idle, aft');
settle({ elevator: 1, aileron: 1 });
assert.ok(stick.rotation.x > .05, 'pull: the grip comes aft'); assert.ok(stick.rotation.z < -.05, 'roll right: the grip goes right');
const idle = lever.position.z;
settle({ engines: [{ throttle: .89 }] });
const mil = lever.position.z, slot = lever.position.x;
assert.ok(mil < idle - .08, 'more power: forward');
settle({ engines: [{ throttle: 1 }] });
assert.ok(lever.position.z < mil - .02 && lever.position.x < slot - .004, 'afterburner: over the step, outboard and further forward');
settle({ rudder: 1 });
assert.ok(right.position.z < -5.53 && left.position.z > -5.53, 'right rudder: right pedal forward, left pedal aft');
assert.ok(Math.abs(handle.rotation.x) < 1e-9, 'gear down: handle down');
settle({ gear: .5 });
assert.ok(Math.abs(handle.rotation.x) > 1, 'handle is up as soon as the legs start to move');
settle({ gear: 0 }); assert.ok(Math.abs(handle.rotation.x) > 1);
settle({ gear: .3 }); assert.ok(Math.abs(handle.rotation.x) < 1e-9, 'handle down again while the legs are still on their way');

// the hand-over from the stand-in: every node is put back as loaded while the throttle stands still, the arm still reaches the hand
{
  const arm = cabin.getObjectByName('sleeve_L'), pose = () => [...arm.quaternion.toArray(), arm.scale.z];
  for (let i = 0; i < 6; i++) settle({ engines: [{ throttle: 0 }] });   // (until the lever stands still to the last bit)
  const held = pose();
  for (const [o, p, q, k] of loaded) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(k); }
  assert.ok(pose().some((x, i) => Math.abs(x - held[i]) > .01), 'at idle the arm is not where it was modelled');
  livingCockpit(cabin, .9); living.update(1 / 60, v);
  pose().forEach((x, i) => assert.ok(Math.abs(x - held[i]) < 1e-6, 'the left forearm reaches the throttle hand after the hand-over'));
  settle({});
}

// a still cockpit uploads nothing and allocates no new parts
const versions = () => living.parts.meshes.map((m) => m._matricesTexture.version), before = versions();
living.update(1 / 60, v); living.update(1 / 60, v);
assert.deepEqual(versions(), before, 'nothing moves: nothing is uploaded');

for (const file of ['f16_cockpit.glb', 'f16_cockpit.phone.glb']) {
  const path = new URL(`../assets/aircraft/f16/${file}`, import.meta.url);
  if (!fs.existsSync(path)) continue;
  const glb = fs.readFileSync(path), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
  const names = new Set(json.nodes.map((n) => n.name));
  for (const name of [...CONTROLS, 'hand_R', 'hand_L', 'wrist_R', 'wrist_L', 'sleeve_R', 'sleeve_L']) assert.ok(names.has(name), `${file}: ${name}`);
}
console.log('PASS F-16 cockpit: controls follow the flight, hands follow the controls');
