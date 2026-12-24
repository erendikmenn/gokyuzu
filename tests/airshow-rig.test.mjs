import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createAirshowRig, exhaust } from '../src/aircraft/airshow-rig.js';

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
part('nozzle_1');
part('nozzle_2');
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
// One draw per engine: a dim glow in dry thrust, the flame with afterburner, nothing with a stopped engine or from inside.
for (const f of ['airshow-rig.js', 'f16/model.js', 'nf5/model.js']) assert.ok(!/(?<!abs\()atan\(vPos/.test(fs.readFileSync(new URL('../src/aircraft/' + f, import.meta.url), 'utf8')), `${f}: the angle round the flame jumps at the underside, a seam`);
const flames = [1, 2].map(i => rig.object.getObjectByName('flame_' + i));
const lit = () => flames.map(f => f.visible);
const engines = (n1, afterburner) => rig.update(.02, { engines: [{ n1, afterburner }, { n1, afterburner }] });
assert.ok(flames.every(f => f.parent.children.length === 1 && !Array.isArray(f.material) && f.material.forceSinglePass));
engines(0, 0);
assert.deepEqual(lit(), [false, false]);
engines(1, 0);
assert.deepEqual(lit(), [true, true]);
const u = flames[0].material.uniforms, dry = u.uGlow.value;
assert.ok(u.uAB.value === 0 && dry > .1 && dry < .6);
engines(1, 1);
assert.ok(u.uAB.value === 1 && u.uGlow.value > 2 * dry);
rig.setView('cockpit');
engines(1, 1);
assert.deepEqual(lit(), [false, false]);
// the flames alone, for a rig of its own (F-4): one draw an engine, dark at idle
const jets = [1, 2].map((i) => part('jet_' + i));
const burn = exhaust((n) => jets[+n.at(-1) - 1], { radius: .46, throat: .37, depth: .55 });
const flame = (i) => jets[i].getObjectByProperty('isMesh', true);
burn({ engines: [{ n1: 1, afterburner: 1 }, { n1: .65 }] }, 1, false);
assert.ok(flame(0).visible && !flame(1).visible);
// Nozzle flaps: narrow at full dry thrust, wide at idle and with afterburner; the hinge line stays, the flame follows.
{
  const jet = new THREE.Group(), add = (name, child = new THREE.Group()) => jet.add(Object.assign(child, { name }));
  for (const name of ['eye_pilot', 'contact_nose', 'contact_main_L', 'contact_main_R', 'nozzle_1', 'nozzle_2']) add(name);
  const ring = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([.6, 0, 0, .4, 0, .8, 0, -.4, .8], 3));
  for (const name of ['petals_1', 'petals_2']) add(name, new THREE.Mesh(ring()));
  const rig = createAirshowRig(jet, { id: 'test', bounds: {}, nozzle: { radius: .55, throat: .5, depth: .6, open: .15, flap: .8 } });
  const flaps = jet.getObjectByName('petals_1').geometry.attributes.position, flame = jet.getObjectByName('flame_1');
  const run = (engine, seconds) => { for (let t = 0; t < seconds; t += .05) rig.update(.05, { engines: [engine, engine] }); };
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} ${b}`);
  run({ n1: 1, afterburner: 0, nozzle: 0 }, .1);
  near(flaps.getX(1), .4);
  near(flame.scale.x, .4 / .55);
  const still = flaps.version;
  run({ n1: 1, afterburner: 0, nozzle: 0 }, .5);
  assert.equal(flaps.version, still, 'nothing is uploaded while the nozzle rests');
  run({ n1: 1, afterburner: 1, nozzle: 1 }, .4);
  assert.ok(flaps.getX(1) > .44 && flaps.getX(1) < .52, 'the flaps take their time');
  run({ n1: 1, afterburner: 1, nozzle: 1 }, 1);
  near(flaps.getX(1), .55);
  near(flaps.getY(2), -.55);
  near(flaps.getX(0), .6);
  near(flame.scale.x, 1);
  run({ n1: .7 }, 2);
  assert.ok(flaps.getX(1) > .47 && flaps.getX(1) < .54, 'open at idle');
}
console.log('PASS airshow model pivots, gear, constant lighting, lazy flight deck, glass and flames');
