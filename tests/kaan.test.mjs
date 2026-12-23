// KAAN is built offline. Exercise registration even on source-only checkouts,
// and the actual published geometry wherever an asset pack is present.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { HAS_PLANFORM } from '../src/ui/art.js';
import sound from '../src/audio/profiles/kaan.js';
import { checkContacts, glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';

const { id, name, model, spec, createRig } = await loadAircraftDefinition('kaan');
assert.equal(AIRCRAFT_IDS.indexOf(id), 6);
assert.equal(id, spec.id);
assert.equal(id, sound.id);
assert.equal(name, spec.name);
assert.equal(sound.engines, spec.engines);
assert.ok(HAS_PLANFORM(id));
assert.ok(Object.values(model.displays).every(type => Object.hasOwn(DISPLAY_SPECS, type)));

const [body, lod, cabin] = [model.url, model.lodUrl, model.cockpitUrl].map(s => fileURLToPath(s));
const built = [body, lod, cabin].some(f => fs.existsSync(f));

const scene = new Group();
for (const { name, position } of [...spec.contacts, { name: 'eye_pilot', position: { x: 0, y: 1.0496, z: -6.3543 } }]) {
  const marker = new Group();
  marker.name = name;
  marker.position.copy(position);
  scene.add(marker);
}
const filters = [[1024, 1, 1], [2048, 1, 2], [4096, 1, 4], [4096, 8, 8]].map(([width, initial, expected]) => {
  const map = new Texture({ width });
  map.anisotropy = initial;
  scene.add(new Mesh(undefined, new MeshStandardMaterial({ name: 'skin', map })));
  return { map, expected };
});
const rig = createRig(scene);
for (const { map, expected } of filters) assert.equal(map.anisotropy, expected);
assert.equal(rig.bounds.span, spec.span);
assert.equal(rig.bounds.length, spec.length);
assert.equal(rig.bounds.height, spec.height);
assert.deepEqual(rig.contacts.map(c => ({ ...c, position: { ...c.position } })), spec.contacts);

// (the workshop has packages of its own, npm ci --prefix tools/assets: a checkout without them and without built files goes on)
const fit = await import('../tools/assets/kaan/fit.mjs').catch(e => { if (built || !/^Cannot find package /.test(e.message)) throw e; });
if (!fit) console.log('SKIP the fitting of the KAAN cabin: no packages in tools/assets');
else {
  // Fitting the cabin to the canopy once squeezed the display's upper corners in: slanted, unequal symbols.
  const p = [-.2, 1.305, -7.264, .2, 1.305, -7.264, .2, 1.553, -7.264, -.2, 1.553, -7.264], was = [...p];
  fit.settle({ nodes: new Map([['screen_hud', { name: 'screen_hud', pivot: [0, 0, 0], groups: new Map([['projection', { p }]]) }]]) });
  assert.deepEqual(p, was, 'the head-up display stays an upright rectangle');
}

const json = file => glbJson(fs.readFileSync(file));
if (!built) console.log('SKIP the built KAAN: no files in assets/');
else {
  const variants = file => [file, file.replace('.glb', '.phone.glb')].filter(f => fs.existsSync(f));
  assert.deepEqual(checkContacts(spec, variants(body)), []);
  for (const [file, drawMax, triMax] of [[body, 45, 120000], [lod, 14, 25000], [cabin, 16, 180000]]) {
    assert.ok(fs.existsSync(file), 'Incomplete KAAN build, missing ' + file);
    for (const variant of variants(file)) {
      const glb = json(variant);
      const parts = glb.meshes.flatMap(m => m.primitives);
      assert.ok(parts.length > 0 && parts.length <= drawMax);
      const triangles = parts.reduce((n, p) => n + glb.accessors[p.indices].count / 3, 0);
      assert.ok(triangles > 0 && triangles <= triMax);
      const names = new Set(glb.nodes.map(n => n.name));
      if (file === body) {
        const eye = nodePositions(glb, /^eye_pilot$/).eye_pilot;
        assert.ok(eye && eye.every((v, i) => Math.abs(v - rig.eye.pilot.getComponent(i)) < .001));
        for (const n of ['pilot', 'interior_lite', 'gear_nose', 'wheel_main_L', 'wheel_main_R',
          'nozzle_1', 'nozzle_2', 'petals_1', 'petals_2', 'gear_slots', 'canopy', 'ctl_rudder_L', 'ctl_rudder_R']) assert.ok(names.has(n), n);
      } else if (file === cabin) {
        for (const n of [...Object.keys(model.displays), 'cockpit_stick', 'cockpit_throttle', 'cockpit_arch']) assert.ok(names.has(n), n);
        const hinge = nodePositions(glb, /^cockpit_arch$/).cockpit_arch;
        const shell = nodePositions(json(body), /^canopy$/).canopy;
        assert.ok(hinge.every((v, i) => Math.abs(v - shell[i]) < 1e-6), 'interior lining and exterior canopy share an opening pivot');
        const sleeves = nodePositions(glb, /^(sleeve|wrist)_[LR]$/);
        for (const s of ['L', 'R']) {
          const [x, y, z] = sleeves['sleeve_' + s];
          const [wx, wy, wz] = sleeves['wrist_' + s];
          assert.ok(Math.hypot(x - wx, y - wy, z - wz - .314 * 13.4 / 14.108) < 1e-5, 'rest sleeve meets grip ' + s);
          const grip = glb.nodes.find(n => n.name === (s === 'L' ? 'cockpit_throttle' : 'cockpit_stick'));
          assert.ok(grip.children?.some(i => glb.nodes[i].name === 'wrist_' + s), 'wrist moves with its grip');
        }
        const hud = glb.nodes.find(n => n.name === 'screen_hud');
        const surface = glb.materials[glb.meshes[hud.mesh].primitives[0].material];
        assert.equal(surface.alphaMode, 'BLEND');
        assert.equal(surface.pbrMetallicRoughness.baseColorFactor[3], 0, 'clear before avionics are ready');
      } else {
        // The stand-in carries the skin, and its gear hangs on the rig's own pivots.
        assert.equal(glb.textures.length, 1);
        assert.ok(triangles > 15000);
        const rig = /^(gear_(nose|main_[LR])|gear_door_(nose|main)_[LR]|canopy|pilot|interior_lite)$/;
        assert.equal(glb.nodes.filter(n => rig.test(n.name) && n.mesh !== undefined).length, 10);
        assert.deepEqual(nodePositions(glb, rig), nodePositions(json(body), rig));
      }
    }
  }
  console.log('PASS KAAN mesh budgets, eye, ground contacts, pivots, panels and stand-in');
}
console.log('PASS KAAN registry, flight data, worker ID, audio, camera bounds and display bindings');
