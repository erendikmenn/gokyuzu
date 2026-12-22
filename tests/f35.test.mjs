import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, PointLight, Texture, Vector3 } from 'three';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { HAS_PLANFORM } from '../src/ui/art.js';
import { AIRCRAFT_INFO } from '../src/ui/data.js';
import sound from '../src/audio/profiles/f35.js';
import { checkContacts, glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';

const { id, name, spec, model, createRig } = await loadAircraftDefinition('f35');
assert.equal(id, spec.id);
assert.equal(name, spec.name);
assert.equal(AIRCRAFT_IDS.indexOf(id), 7);
assert.equal(sound.id, id);
assert.equal(spec.engines, 1);
// Published height of the F-35A, wheels to fin tips.
assert.equal(spec.height, 4.38);
assert.equal(spec.structure.top.height, spec.height);
assert.equal(sound.engines, spec.engines);
assert.equal(AIRCRAFT_INFO[id].short, 'F-35A');
assert.ok(HAS_PLANFORM(id));
assert.ok(Object.values(model.displays).every(type => Object.hasOwn(DISPLAY_SPECS, type)));

// The canopy, animated gear and external pilot must remain independent of
// the late-loaded interior. Verify a round trip while changing the view.
const root = new Group();
function node(name, x = 0, y = 0, z = 0) {
  const o = new Group();
  o.name = name;
  o.position.set(x, y, z);
  root.add(o);
  return o;
}
for (const c of spec.contacts) node(c.name).position.copy(c.position);
node('eye_pilot', 0, 1.28, -3.72);
const pilot = node('pilot'), lite = node('interior_lite');
const flaperon = [node('ctl_flaperon_L'), node('ctl_flaperon_R')];
const flaps = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([.6, 0, 0, 0, .5, 1], 3)), new MeshStandardMaterial());
node('nozzle_flaps', 0, .026, 5.33).add(flaps);
const door = node('canopy'), gear = node('gear_main_R'), wheel = node('wheel_main_R');
const rig = createRig(root);
assert.deepEqual(rig.contacts.map(c => ({ ...c, position: { ...c.position } })), spec.contacts);
const cockpit = new Group();
const legend = new Mesh(undefined,new MeshStandardMaterial({map:new Texture()}));
legend.material.name = 'atlas';
const main = new Mesh(undefined,new MeshBasicMaterial({map:new Texture()}));
main.name = 'screen_wide';
cockpit.add(legend,main);
const fill = new PointLight();
rig.setView('cockpit');
assert.ok(lite.visible && !pilot.visible && !rig.cockpitReady);
rig.attachCockpit(cockpit);
assert.ok(rig.cockpitReady && cockpit.visible && !lite.visible);
rig.illuminateCockpit(fill,0);
const day = fill.intensity, dim = legend.material.emissiveIntensity;
assert.equal(main.material.color.r,1);
assert.equal(legend.material.emissiveMap,legend.material.map);
rig.illuminateCockpit(fill,1);
assert.ok(fill.intensity > 0 && fill.intensity < day);
assert.ok(legend.material.emissiveIntensity > dim && main.material.color.r < 1);
// The cockpit moves over when the full aircraft takes the place of the stand-in: one helmet, not two.
const parts = cockpit.children.length;
createRig(root.clone()).attachCockpit(cockpit);
rig.attachCockpit(cockpit);
assert.equal(cockpit.children.length, parts);
rig.update(.04, { gear: 0, canopy: 1 });
assert.ok(!gear.visible && door.rotation.x < 0);
rig.setView('exterior');
rig.illuminateCockpit(fill,1);
assert.equal(fill.intensity,0);
rig.update(.04, { gear: 1, canopy: 0, wheelSpeed: 10 });
assert.ok(gear.visible && pilot.visible && lite.visible && !cockpit.visible);
assert.ok(wheel.rotation.x !== 0 && door.rotation.x === 0);

// One flaperon a wing: down with the flaps, against each other in a roll, both up as speed brakes.
const drop = v => { rig.update(.04, v); return flaperon.map(f => 2 * Math.asin(f.quaternion.x)); };
let [left, right] = drop({ flaps: 1 });
assert.ok(left > .4 && right > .4);
[left, right] = drop({ aileron: 1 });
assert.ok(left > .3 && right < -.3, 'right roll: left flaperon down');
[left, right] = drop({ speedbrake: 1 });
assert.ok(left < -.3 && right < -.3);
// The nozzle follows the engine at a limited rate, its front edge stays where it is.
const [hinge, exit] = [0, 1].map(i => new Vector3().fromBufferAttribute(flaps.geometry.morphAttributes.position[0], i).length());
assert.ok(hinge === 0 && exit > .05 && exit < .08);
rig.update(.04, { engines: [{ nozzle: 1 }] });
assert.ok(flaps.morphTargetInfluences[0] > 0 && flaps.morphTargetInfluences[0] < .2);
for (let i = 0; i < 30; i++) rig.update(.04, { engines: [{ nozzle: 1 }] });
assert.equal(flaps.morphTargetInfluences[0], 1);
rig.update(.04, {});

// This pilot holds a side stick on the right console. Exercise the actual exported
// arm offsets with the game's rig, without decoding the mesh payload.
function checkPilot(doc) {
  const body = new Group();
  for (const n of ['eye_pilot', ...spec.contacts.map(c => c.name)]) body.add(root.getObjectByName(n).clone());
  const aircraft = createRig(body);
  const parts = doc.nodes.map(n => {
    const part = new Group();
    part.name = n.name;
    part.position.fromArray(n.translation || [0, 0, 0]);
    return part;
  });
  for (const [i, n] of doc.nodes.entries()) {
    for (const child of n.children || []) parts[i].add(parts[child]);
  }
  const deck = parts[doc.scenes[doc.scene ?? 0].nodes[0]];
  const find = name => deck.getObjectByName(name);
  assert.deepEqual(find('screen_wide').position.toArray(), [0, .92, -4.54]);
  const arms = ['L', 'R'].map(side => {
    const sleeve = find('sleeve_' + side), wrist = find('wrist_' + side);
    assert.equal(wrist.parent.name, side === 'R' ? 'cockpit_stick' : 'cockpit_throttle');
    assert.equal(sleeve.parent, wrist.parent.parent);
    const span = wrist.getWorldPosition(new Vector3()).distanceTo(sleeve.position);
    assert.ok(span > .3 && span < .46, 'sleeve reaches the hand in its neutral pose');
    return { sleeve, wrist, span };
  });
  const [throttle, stick] = ['cockpit_throttle', 'cockpit_stick'].map(n => find(n).position);
  assert.ok(stick.x > .3 && throttle.x < -.3 && Math.abs(stick.z - throttle.z) < .1, 'controls stand on the side consoles');
  aircraft.attachCockpit(deck);
  aircraft.setView('cockpit');
  for (const aileron of [-1, 0, 1]) for (const elevator of [-1, 0, 1]) for (const throttle of [0, .5, 1]) {
    aircraft.update(1 / 60, { aileron, elevator, engines: [{ throttle }] });
    for (const { sleeve, wrist, span } of arms) {
      const end = sleeve.localToWorld(new Vector3(0, 0, -span));
      assert.ok(end.distanceTo(wrist.getWorldPosition(new Vector3())) < 1e-6, 'detached sleeve');
      assert.ok(sleeve.scale.z > .68 && sleeve.scale.z < 1.36, 'sleeve stretch beyond the modelled range');
    }
  }
}

const files = [model.url, model.lodUrl, model.cockpitUrl].map(f => fileURLToPath(f));
if (files.some(f => fs.existsSync(f))) {
  const variants = f => [f, f.replace(/\.glb$/, '.phone.glb')].filter(v => fs.existsSync(v));
  assert.deepEqual(checkContacts(spec, variants(files[0])), []);
  const required = [
    ['canopy', 'pilot', 'interior_lite', 'nozzle_1', 'nozzle_flaps', 'gear_door_nose_R', 'wheel_nose', 'wheel_main_L', 'wheel_main_R',
      ...['L','R'].flatMap(s => ['stabilator','rudder','lef','flaperon'].map(p => 'ctl_'+p+'_'+s))],
    [],
    ['cockpit_throttle', 'cockpit_stick', 'wrist_L', 'wrist_R', 'sleeve_L', 'sleeve_R', 'cockpit_gear', 'screen_wide'],
  ];
  for (const [index, path] of files.entries()) {
    assert.ok(fs.existsSync(path), path);
    for (const file of variants(path)) {
      const doc = glbJson(fs.readFileSync(file));
      const parts = doc.meshes.flatMap(m => m.primitives);
      const triangles = parts.reduce((sum, part) => sum + doc.accessors[part.indices].count / 3, 0);
      assert.ok(parts.length > 0 && parts.length <= [44, 14, 16][index]);
      assert.ok(triangles > 0 && triangles <= [105000, 25000, 56000][index]);
      const names = new Set(doc.nodes.map(n => n.name));
      for (const key of required[index]) assert.ok(names.has(key), file + ' ' + key);
      if (index === 0) {
        const eye = nodePositions(doc, /^eye_pilot$/).eye_pilot;
        assert.ok(eye.every((v, i) => Math.abs(v-rig.eye.pilot.getComponent(i)) < .001));
        assert.ok(!names.has('nozzle_2'));
        assert.ok(![...names].some(n => n.startsWith('ctl_aileron')), 'one flaperon on each wing');
      } else if (index === 1) {
        // The stand-in carries the skin, and its gear hangs on the rig's own pivots.
        assert.ok(doc.textures.length === 1 && triangles > 15000);
        const parts = /^(gear_(nose|main_[LR])|gear_door_(nose|main)_[LR]|canopy|pilot|interior_lite)$/;
        assert.equal(doc.nodes.filter(n => parts.test(n.name) && n.mesh !== undefined).length, 9);
        assert.deepEqual(nodePositions(doc, parts), nodePositions(glbJson(fs.readFileSync(files[0])), parts));
      } else {
        checkPilot(doc);
      }
    }
  }
}
console.log('PASS F-35A roster, controls, cockpit lifecycle, geometry limits and contact alignment');
