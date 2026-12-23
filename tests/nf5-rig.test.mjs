// The moving parts of the NF-5A model outside: struts with their torque links, nose-wheel steering, flaps, lights.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRig } from '../src/aircraft/nf5/model.js';
import spec from '../src/aircraft/nf5/spec.js';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };

const V = (...a) => new THREE.Vector3(...a);
// local +X down the strut, local +Y aft, as blender/aircraft/nf5/airframe.py exports them
const DOWN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0)));
const LINK = { nose: { gap: 0.126, reach: 0.110 }, main: { gap: 0.205, reach: 0.160 } };

function airframe() {
  const root = new THREE.Group();
  const node = (name, parent, at, q, data = {}) => {
    const o = new THREE.Group(); o.name = name; o.position.copy(at); if (q) o.quaternion.copy(q); Object.assign(o.userData, data); parent.add(o); return o;
  };
  for (const [leg, slide, link, wheel, x, z, L] of [
    ['gear_nose', 'gear_nose_slide', 'gear_link_nose', 'wheel_nose', 0, -4, LINK.nose],
    ['gear_main_L', 'gear_main_slide_L', 'gear_link_L', 'wheel_main_L', -1.684, 0.686, LINK.main],
    ['gear_main_R', 'gear_main_slide_R', 'gear_link_R', 'wheel_main_R', 1.684, 0.686, LINK.main],
  ]) {
    const l = node(leg, root, V(x, -0.2, z), null, { retract_angle: 1.5 });
    const s = node(slide, l, V(0, -0.8, 0), DOWN);
    node(wheel, s, V(0.05, 0, 0));
    node(link, l, V(0, -0.8, 0.03), DOWN, L);
  }
  node('gear_brace_L', root, V(-1.2, 0, 0.64), null, { retract_angle: 0.96, lead: 1.8 });
  node('gear_door_nose_R', root, V(0.15, -0.3, -5), null, { open_angle: 1.6, sequence: 'cycle' });
  node('gear_door_leg_L', root, V(-1.7, -0.2, 0.7), null, { open_angle: 1.8, sequence: 'leg' });
  node('ctl_louvre', root, V(0, 0.18, 1.8));
  for (const n of ['ctl_lef_L', 'ctl_lef_R', 'ctl_flap_L', 'ctl_flap_R', 'light_strobe_L', 'light_strobe_R', 'light_landing_L', 'light_display_L', 'light_display_R'])
    node(n, root, V(0, 0, 0));
  return root;
}
const NEUTRAL = { gear: 1, engines: [], lights: {} };
function fly(rig, v, n = 60) { for (let i = 0; i < n; i++) rig.update(1 / 60, { ...NEUTRAL, ...v }); rig.object.updateMatrixWorld(true); }
const at = (rig, name, p = V()) => rig.nodes[name].localToWorld(p.clone());

test('struts: at rest in the exported pose, hanging longer in the air, shorter under load; the torque links keep both arms', () => {
  const rig = createRig(airframe());
  fly(rig, { gearCompression: [0.35, 0.35, 0.35] });
  const rest = ['gear_nose_slide', 'gear_main_slide_L', 'gear_main_slide_R'].map((n) => at(rig, n));
  const joint = (which, name, L) => ({ top: at(rig, name), knee: at(rig, name, V(L.gap / 2, L.reach, 0)), low: at(rig, name, V(L.gap, 0, 0)) });
  const arms = (j) => [j.top.distanceTo(j.knee), j.knee.distanceTo(j.low)];
  const parts = [['nose', 'gear_link_nose', LINK.nose], ['main', 'gear_link_L', LINK.main], ['main', 'gear_link_R', LINK.main]];
  const link0 = parts.map((p) => joint(...p));
  const pose = (comp, expected) => {
    fly(rig, { gearCompression: comp });
    ['gear_nose_slide', 'gear_main_slide_L', 'gear_main_slide_R'].forEach((n, i) => {
      const drop = rest[i].y - at(rig, n).y;
      assert.ok(Math.abs(drop - expected[i]) < 1e-3, `${n}: ${drop.toFixed(3)} m, expected ${expected[i]}`);
      const j = joint(...parts[i]);
      assert.ok(Math.abs((link0[i].low.y - j.low.y) - drop) < 1e-3, 'the lower pivot stays on the sliding part');
      arms(j).forEach((l, k) => assert.ok(Math.abs(l - arms(link0[i])[k]) < 2e-3, `${n}: arm ${l.toFixed(3)} m`));
      assert.ok(j.knee.z > j.low.z, 'the knee points aft');
    });
  };
  pose([0.35, 0.35, 0.35], [0, 0, 0]);
  pose([0, 0, 0], [0.1, 0.17, 0.17]);
  pose([0.525, 0.525, 0.525], [-0.05, -0.05, -0.05]);
  pose([1, 1, 1], [-0.07, -0.11, -0.11]);          // the stops of the struts
});

test('touchdown: the hanging wheels come up to the strut within a sixth of a second, not in one frame', () => {
  const rig = createRig(airframe());
  fly(rig, { gearCompression: [0, 0, 0] });
  const y = () => at(rig, 'gear_main_slide_L').y;
  const air = y();
  let last = air, frames = 0;
  while (frames < 60) {
    fly(rig, { gearCompression: [0, 0.01, 0.01] }, 1);
    assert.ok(y() - last < 0.013, `${((y() - last) * 1000).toFixed(0)} mm in one frame`);
    if (y() - last < 1e-6) break;
    last = y(); frames++;
  }
  assert.ok(Math.abs(last - air - 0.07 - 0.01 / 3.5) < 1e-3, `${(last - air).toFixed(3)} m`);
  assert.ok(frames >= 5 && frames <= 10, `${frames} frames`);
});

test('gear doors: the long nose door is shut with the gear up and with the gear down, the leg doors stay with the legs, the braces lead', () => {
  const rig = createRig(airframe());
  const turn = (n) => 2 * Math.acos(Math.min(1, Math.abs(rig.nodes[n].quaternion.w)));
  const pose = (gear) => { fly(rig, { gear }, 2); return [turn('gear_door_nose_R'), turn('gear_door_leg_L'), turn('gear_brace_L')]; };
  for (const [gear, nose, leg, brace] of [[1, 0, 1.8, 0], [0.5, 1.6, 0.9, 0.96 * 0.9], [0, 0, 0, 0.96]]) {
    pose(gear).forEach((a, i) => assert.ok(Math.abs(a - [nose, leg, brace][i]) < 1e-3, `gear ${gear}: part ${i} at ${a.toFixed(3)}`));
  }
});

test('auxiliary intake louvres: open on the ground, shut above Mach 0.4, open again below 0.375', () => {
  const rig = createRig(airframe()), louvre = rig.nodes.ctl_louvre;
  const state = (mach) => { fly(rig, { mach }, 120); return louvre.visible ? louvre.scale.x : 0; };
  assert.equal(state(0), 1);
  assert.equal(state(0.39), 1);
  assert.equal(state(0.41), 0);
  assert.equal(state(0.38), 0);
  assert.equal(state(0.37), 1);
});

test('nose wheel: steers to the right for a positive angle, and only with the gear down', () => {
  const rig = createRig(airframe());
  const nose = () => at(rig, 'gear_nose_slide', V(0, -1, 0)).sub(at(rig, 'gear_nose_slide'));      // ahead of the wheel
  fly(rig, { gearCompression: [0.35, 0.35, 0.35], steer: 0.3 });
  assert.ok(nose().x > 0.25 && nose().z < -0.9, `points to ${nose().toArray().map((x) => x.toFixed(2))}`);
  fly(rig, { gear: 0, steer: 0.3 });
  assert.ok(Math.abs(nose().x) < 1e-6);
});

test('leading-edge flaps droop with the flap lever on the ground too, and with the manoeuvre schedule in flight', () => {
  const rig = createRig(airframe());
  const lef = () => 2 * Math.asin(rig.nodes.ctl_lef_R.quaternion.x) * 180 / Math.PI;
  fly(rig, { flaps: 1, slats: 0 });
  assert.ok(Math.abs(lef() + 23) < 0.1, `${lef()}`);
  fly(rig, { flaps: 0, slats: 0.5 });
  assert.ok(Math.abs(lef() + 11.5) < 0.1, `${lef()}`);
  fly(rig, { flaps: 0, slats: 0 });
  assert.ok(Math.abs(lef()) < 0.1);
});

test('both fin-tip beacons flash together; landing lamps need the gear, the tank lights do not', () => {
  const rig = createRig(airframe());
  const lit = (n) => rig.nodes[n].children.some((o) => o.isSprite && o.visible);
  let on = 0, off = 0;
  for (let i = 0; i < 120; i++) {
    rig.update(1 / 60, { ...NEUTRAL, lights: { beacon: true } });
    assert.equal(lit('light_strobe_L'), lit('light_strobe_R'));
    lit('light_strobe_L') ? on++ : off++;
  }
  assert.ok(on > 8 && on < 24 && off > 90, `${on} / ${off}`);
  fly(rig, { gear: 0, lights: { landing: true } });
  assert.ok(!lit('light_landing_L') && lit('light_display_L') && lit('light_display_R'));
  fly(rig, { gear: 1, lights: { landing: true } });
  assert.ok(lit('light_landing_L'));
});

test('the wheels of the flight model stand where the model has them', () => {
  const rig = createRig(airframe());                // (no contact nodes: the fallbacks of model.js)
  for (const c of spec.contacts) {
    const m = rig.contacts.find((k) => k.name === c.name);
    assert.ok(m.position.distanceTo(V(c.position.x, c.position.y, c.position.z)) < 1e-6, c.name);
  }
});

test('the landing gear is one draw per material, follows its nodes, and is not drawn behind the shut doors', () => {
  const root = airframe(), steel = new THREE.MeshStandardMaterial({ name: 'gear' }), rubber = new THREE.MeshStandardMaterial({ name: 'tire' });
  const names = [];
  root.traverse((o) => { if (/^(gear_(?!door)|wheel_)/.test(o.name)) names.push(o.name); });
  for (const n of names) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), n.startsWith('wheel') ? rubber : steel);
    root.getObjectByName(n).add(m);
  }
  let rig = createRig(root);
  const drawn = () => { const out = []; root.traverseVisible((o) => { if (o.isMesh && o.material.visible && !o.material.transparent && /^(gear|tire)$/.test(o.material.name)) out.push(o); }); return out; };
  const follows = () => {
    root.updateMatrixWorld(true);
    const at = new THREE.Matrix4(), all = [], inv = root.matrixWorld.clone().invert();
    for (const b of drawn()) for (let i = 0; i < b.instanceCount; i++) { b.getMatrixAt(i, at); all.push(at.toArray()); }
    for (const n of names) {
      const want = inv.clone().multiply(root.getObjectByName(n).matrixWorld).toArray();
      assert.ok(all.some((a) => a.every((v, i) => Math.abs(v - want[i]) < 1e-5)), `${n} is drawn where its node is`);
    }
  };
  assert.equal(drawn().length, 2);
  fly(rig, { gear: 1, gearCompression: [0, 0.6, 0.2], steer: 0.2, wheelSpeed: 20 }); follows();
  fly(rig, { gear: 0.4, gearCompression: [0, 0, 0] }); follows();
  fly(rig, { gear: 0 });
  assert.equal(drawn().length, 0);
  fly(rig, { gear: 1 });
  assert.equal(drawn().length, 2);
  rig = createRig(root);                            // the loader hands the same model out again
  fly(rig, { gear: 0.7 });
  assert.equal(drawn().length, 2); follows();
});

test('the canopy never casts a shadow, and looks shadows up only from outside', () => {
  const root = airframe(), pane = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'canopy_glass', transparent: true }));
  root.add(pane);
  const rig = createRig(root);
  pane.castShadow = pane.receiveShadow = true;      // as the host sets every mesh after createRig
  fly(rig, {}, 1);
  assert.deepEqual([pane.castShadow, pane.receiveShadow], [false, true]);
  rig.setView('cockpit'); fly(rig, {}, 1);
  assert.deepEqual([pane.castShadow, pane.receiveShadow], [false, false]);
  rig.setView('exterior'); fly(rig, {}, 1);
  assert.equal(pane.receiveShadow, true);
});

// (the models are not in git: a checkout without them skips these)
const glb = (name) => new URL(`../assets/aircraft/nf5/${name}.glb`, import.meta.url);
const gltf = (name) => { const b = fs.readFileSync(glb(name)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };

test('from the seat, the lining of the canopy frame (bow, rails, handles, mirrors) opens together with the canopy outside', () => {
  const root = airframe(), hinge = V(0, 0.9, -1.2);
  const lid = new THREE.Group(); lid.name = 'canopy'; lid.position.copy(hinge); lid.userData.open_angle = 0.8; root.add(lid);
  const rig = createRig(root);
  const cockpit = new THREE.Group(), interior = new THREE.Group(), lining = new THREE.Group();
  interior.name = 'interior'; lining.name = 'cockpit_canopy'; lining.position.copy(hinge); interior.add(lining); cockpit.add(interior);
  rig.attachCockpit(cockpit);
  rig.setView('cockpit');
  const bow = V(0, 0.4, -1.1);
  for (const canopy of [0, 0.4, 1, 0]) {
    fly(rig, { canopy }, 240);
    assert.ok(lid.localToWorld(bow.clone()).distanceTo(lining.localToWorld(bow.clone())) < 1e-4, `canopy ${canopy}`);
  }
  assert.ok(Math.abs(lining.rotation.x) < 1e-4, 'closed again');
});

test('the joined parts of the cockpit have materials of their own: a shared one changes its program twice in every frame', () => {
  const cockpit = new THREE.Group(), interior = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ name: 'ck_baked' });
  const bit = (name) => { const o = new THREE.Mesh(new THREE.BoxGeometry(), paint); o.name = name; interior.add(o); return o; };
  interior.name = 'interior'; cockpit.add(interior);
  const fixed = bit('ck_main'); bit('cockpit_stick'); bit('cockpit_throttle');
  createRig(airframe()).attachCockpit(cockpit);
  const joined = interior.children.filter((o) => o.isBatchedMesh);
  assert.equal(joined.length, 1);
  assert.ok(fixed.material === paint && joined[0].material !== paint && joined[0].material.name === 'ck_baked');
});

test('the cockpit file: lining on the hinge of the canopy, one atlas and one cloth, small enough for a phone', { skip: !fs.existsSync(glb('nf5_cockpit')) || !fs.existsSync(glb('nf5_cockpit.phone')) }, () => {
  const node = (j, n) => j.nodes.find((o) => o.name === n);
  const full = gltf('nf5_cockpit'), out = gltf('nf5'), phone = gltf('nf5_cockpit.phone');
  node(out, 'canopy').translation.forEach((v, i) => assert.ok(Math.abs(v - node(full, 'cockpit_canopy').translation[i]) < 1e-3, `hinge ${'xyz'[i]}`));
  assert.deepEqual(full.materials.map((m) => m.name).sort(), ['ck_baked', 'crew', 'gauge_glass', 'hud_glass']);
  assert.equal(phone.textures.length, 2, 'no relief or gloss map on phones');
  assert.ok(fs.statSync(glb('nf5_cockpit.phone')).size < 655_000);
});

test('the start-up stand-in has the legs, doors and pilot on the same nodes as the full model', { skip: !fs.existsSync(glb('nf5_lod')) }, () => {
  const nodes = (name) => new Map(gltf(name).nodes.map((n) => [n.name, n]));
  const full = nodes('nf5'), lod = nodes('nf5_lod');
  for (const n of ['gear_nose', 'gear_main_L', 'gear_main_R', 'gear_door_nose_R', 'gear_door_nose_A', 'gear_door_leg_L', 'gear_door_leg_R', 'gear_door_main_L', 'gear_door_main_R', 'pilot']) {
    assert.ok(lod.get(n)?.mesh !== undefined, `${n} has a mesh of its own`);
    for (const [k, rest] of [['translation', [0, 0, 0]], ['rotation', [0, 0, 0, 1]]])
      (lod.get(n)[k] ?? rest).forEach((v, i) => assert.ok(Math.abs(v - (full.get(n)[k] ?? rest)[i]) < 1e-4, `${n} ${k}`));
  }
});
