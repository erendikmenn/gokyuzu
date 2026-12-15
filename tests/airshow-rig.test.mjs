import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAirshowRig } from '../src/aircraft/airshow-rig.js';

const scene = new THREE.Group();
const part = (name, parent = scene, x = 0, y = 0, z = 0) => {
  const n = new THREE.Group();
  n.name = name;
  n.position.set(x, y, z);
  parent.add(n);
  return n;
};
const pivot = part('pivot', scene, 1, 0, 2);
part('eye_pilot', pivot, -1, 1, -6);
part('contact_nose', scene, 0, -2, -4);
part('contact_main_L', scene, -1, -2, 1);
part('contact_main_R', scene, 1, -2, 1);
const nose = part('gear_nose');
const wheel = part('wheel_nose', nose);
part('light_landing', nose);
part('light_strobe_L');
const left = part('ctl_aileron_L');
const right = part('ctl_aileron_R');
const lite = part('interior_lite');
const pilot = part('pilot', lite);
const canopy = part('canopy');
const glass = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'canopy_glass', transparent: true, opacity: .34 }));
scene.add(glass);
const rig = createAirshowRig(scene, { id: 'test', bounds: {} });
assert.deepEqual(rig.eye.pilot.toArray(), [0, 1, -4]);
assert.deepEqual(rig.contacts.map(c => c.kind), ['nose', 'main', 'main']);
const beam = rig.object.getObjectByProperty('isSpotLight', true);
rig.update(.02, { gear: 1, wheelSpeed: 5, lights: { landing: true }, aileron: .5 });
assert.ok(beam.visible && beam.intensity > 0 && wheel.rotation.x !== 0);
assert.ok(left.rotation.x > 0 && Math.abs(left.rotation.x + right.rotation.x) < 1e-6);
rig.update(.02, { gear: 0 });
assert.ok(!nose.visible && beam.intensity === 0 && beam.visible, 'light count constant even with hidden gear');
rig.setView('cockpit');
assert.ok(lite.visible && !pilot.visible && !rig.cockpitReady);
const cabin = new THREE.Group(), screen = new THREE.Mesh();
const arch = part('cockpit_arch', cabin);
const stick = part('cockpit_stick', cabin, .322, .783, -6.974);
const lever = part('cockpit_throttle', cabin, -.341, .766, -6.934);
const sleeves = [lever, stick].map((grip, i) => {
  const side = i ? 'R' : 'L';
  const wrist = part('wrist_' + side, grip, .015, .128, .077);
  const p = wrist.position.clone().add(grip.position);
  const arm = part('sleeve_' + side, cabin, p.x, p.y, p.z + .314);
  return [arm, wrist];
});
screen.name = 'screen_wide';
cabin.add(screen);
rig.attachCockpit(cabin);
assert.ok(cabin.visible && !lite.visible && rig.cockpitReady && glass.material.opacity < .1);
assert.equal(rig.screens.screen_wide, screen);
rig.update(.02, { canopy: .72, gear: 1 });
assert.ok(arch.rotation.x < 0 && arch.quaternion.angleTo(canopy.quaternion) < 1e-6, 'inner canopy trim follows glass');
for (const aileron of [-1, 0, 1]) for (const elevator of [-1, 0, 1]) for (const throttle of [0, .5, 1]) {
  rig.update(.02, { aileron, elevator, engines: [{ throttle }] });
  for (const [arm, wrist] of sleeves) {
    const cuff = arm.localToWorld(new THREE.Vector3(0, 0, -.314));
    assert.ok(cuff.distanceTo(wrist.getWorldPosition(new THREE.Vector3())) < 1e-6, 'grip follows the sleeve');
    assert.ok(arm.scale.z > .8 && arm.scale.z < 1.2, 'natural cuff travel');
  }
}
rig.setView('chase');
assert.ok(!cabin.visible && lite.visible && pilot.visible && glass.material.opacity === .34);
assert.deepEqual(rig.shadowProxies(), []);
console.log('PASS airshow model pivots, gear, constant lighting, lazy flight deck and glass');
