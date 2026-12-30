// The KC-135R tanker: the rig's contract, its hinges and the published files. The checks of the files run wherever an
// asset pack is present; the rest needs no assets. Geometry is read from the GLB's own bounds, so nothing is decoded.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { BOOM_EXTEND, GROUND_Y, loadTanker, warmUp } from '../src/refuel/kc135-rig.js';
import { receiverFor } from '../src/refuel/receivers.js';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} ± ${tol}`);
const CONTRACT = ['setLod', 'setGear', 'setFlaps', 'setSpoilers', 'setSurfaces', 'setFans', 'setWheels', 'setBoom', 'setDirectorLights', 'setLights', 'setOperatorView', 'dispose'];

function contract(rig) {
  for (const f of CONTRACT) assert.equal(typeof rig[f], 'function', f);
  for (const o of [rig.root, rig.near, rig.far, ...['boomPivot', 'boomTip', 'operatorEye', 'precontact'].map((k) => rig.anchors[k])]) assert.ok(o.isObject3D);
  for (const { a, b, r } of rig.hull) assert.ok(a.length === 3 && b.length === 3 && r > .2 && r < 2.5);
  const reach = (k, s) => Math.max(...rig.hull.flatMap((h) => [h.a[k] * s, h.b[k] * s].map((v) => v + h.r)));
  near(reach(0, 1), 19.94, .5, 'hull half span'); near(reach(2, -1), 20.77, .5, 'hull nose'); near(reach(2, 1), 20.77, .5, 'hull tail');
}
/** Boom: length, direction and stowing, measured on the anchors. */
function boom(rig) {
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  const at = (s) => { rig.setBoom(s); rig.root.updateMatrixWorld(true); rig.anchors.boomPivot.getWorldPosition(p); return rig.anchors.boomTip.getWorldPosition(t).sub(p); };
  const short = at({ pitch: .524, yaw: 0, extend: 0, stowed: 0 }).length();
  near(short, 8.55, .1, 'boom, tube in');
  const v = at({ pitch: .524, yaw: 0, extend: BOOM_EXTEND, stowed: 0 }).clone();
  near(v.length() - short, BOOM_EXTEND, 1e-3, 'telescoping tube');
  near(Math.atan2(-v.y, v.z), .524, 1e-3, 'boom elevation'); near(v.x, 0, 1e-6, 'boom, no yaw');
  assert.ok(at({ pitch: .5, yaw: .2, extend: 3, stowed: 0 }).x > 1, 'yaw + swings the tip to the right wing');
  assert.ok(at({ pitch: .5, yaw: .2, extend: 3, stowed: 1 }).y > 1, 'stowed: up under the tail');
}

// ------------------------------------------------------------------ first use
// With somebody named who draws, nothing has to be drawn to find out who does: sheets, programs of the view and of the shadow
// pass, one after another and each behind a frame, and only then does it show.
{
  const frames = []; globalThis.requestAnimationFrame = (f) => frames.push(f);
  const log = [], linking = [], renderer = {
    isWebGLRenderer: true, shadowMap: { enabled: true }, getRenderTarget: () => null, setRenderTarget() {}, initTexture: () => log.push('sheet'),
    compileAsync: (o) => { const kinds = []; o.traverse((c) => { if (c.material) kinds.push(c.material.type); }); log.push(kinds.sort().join(' ')); return new Promise((r) => linking.push(r)); },
  };
  const frame = async () => { for (const f of frames.splice(0)) f(); await new Promise((r) => setTimeout(r, 2)); };
  const body = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() })); body.castShadow = true;
  const lamp = new THREE.Sprite(), group = new THREE.Group().add(body, lamp); let shown = false;
  const first = warmUp(lamp, { renderer, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() });
  assert.equal(lamp.onBeforeRender, THREE.Object3D.prototype.onBeforeRender, 'the lamp is not drawn for it');
  first.add(group, () => { shown = true; });
  assert.deepEqual(log, [], 'nothing in the frame of the call');
  await frame(); assert.deepEqual(log, ['sheet']);
  await frame(); assert.deepEqual(log.slice(1), ['MeshStandardMaterial SpriteMaterial', 'MeshDepthMaterial'], 'the lamps and the shadow with the rest');
  await frame(); assert.ok(!shown && first.busy && frames.length === 0, 'it waits for the driver, and asks for no frames meanwhile');
  linking.splice(0).forEach((r) => r()); await new Promise((r) => setTimeout(r)); await frame();
  assert.ok(shown && !first.busy);
  delete globalThis.requestAnimationFrame;
}

// ------------------------------------------------------------------ without files
{
  const rig = await loadTanker(null, { night: true });
  contract(rig); boom(rig);
  rig.setGear(1); rig.setLod(2000); rig.setDirectorLights({ vertical: 1, fore: -1, state: 'contact' }); rig.setLights(true); rig.setOperatorView(true);
  rig.dispose(); rig.dispose();
}

// ------------------------------------------------------------------ receivers
for (const id of ['f16', 'f22', 'f35', 'kaan', 'f4']) {
  const r = receiverFor(id);
  assert.equal(r.kind, 'boom');
  assert.equal(r.port[0], 0);
  near(Math.hypot(...r.normal), 1, .01, id + ' normal');
  assert.ok(r.normal[1] > .98 && r.port[1] > .5 && r.port[1] < 1.7);
  r.port[1] = 99;
  assert.notEqual(receiverFor(id).port[1], 99, 'callers get their own copy');
  r.openDoor(null, 1); r.openDoor(new THREE.Group(), 1);           // no page to draw on: nothing happens
}
{   // the F-4 turns the box in its own spine: the port is the mouth of the raised box
  const rig = new THREE.Group(), box = new THREE.Object3D(), mouth = new THREE.Object3D();
  box.name = 'ctl_refuel_port'; box.position.set(0, 1.316, -.692); box.userData.open_angle = .367; mouth.position.set(0, -.084, -.4265);
  rig.add(box); box.add(mouth);
  const r = receiverFor('f4');
  r.openDoor(rig, 1);
  near(mouth.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...r.port)), 0, .02, 'the port is in the mouth of the raised box');
  r.openDoor(rig, 0);
  assert.equal(box.rotation.x, 0);
  assert.equal(rig.children.length, 1, 'nothing hung on the rig');
}
for (const id of ['nf5', 'b737', 'c172', undefined]) assert.equal(receiverFor(id), null);

// ------------------------------------------------------------------ files
const file = (name) => fileURLToPath(new URL('../assets/refuel/' + name, import.meta.url));
const FILES = { 'kc135.glb': [120000, 4.5e6], 'kc135.phone.glb': [120000, 2e6], 'kc135_lod.glb': [6000, 1e5], 'kc135_operator.glb': [60000, 2.5e6], 'kc135_operator.phone.glb': [60000, 1e6] };
if (Object.keys(FILES).some((f) => fs.existsSync(file(f)))) {
  const packs = {};
  for (const [name, [tris, bytes]] of Object.entries(FILES)) {
    assert.ok(fs.existsSync(file(name)), 'Incomplete KC-135R build, missing ' + name);
    const buf = fs.readFileSync(file(name)), g = packs[name] = glbJson(buf);
    assert.ok(buf.length < bytes, `${name}: ${buf.length} bytes`);
    const n = g.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + g.accessors[p.indices].count / 3, 0);
    assert.ok(n > 1000 && n <= tris, `${name}: ${n} triangles`);
    assert.ok((g.images || []).every((i) => i.mimeType === 'image/ktx2'));
  }
  assert.equal(packs['kc135_lod.glb'].images, undefined, 'the far model wears the near model\'s sheets');

  // the scene graph with a box for every primitive, as GLTFLoader names and nests it
  const scene = (g) => {
    const mats = g.materials.map((m) => Object.assign(new THREE.MeshStandardMaterial(), { name: m.name }));
    const box = (p) => {
      const { min, max } = g.accessors[p.attributes.POSITION], s = max.map((v, i) => Math.max(1e-4, v - min[i]));
      return new THREE.Mesh(new THREE.BoxGeometry(...s).translate(...min.map((v, i) => v + s[i] / 2)), mats[p.material]);
    };
    const node = (i) => {
      const n = g.nodes[i], parts = n.mesh === undefined ? [] : g.meshes[n.mesh].primitives.map(box);
      const o = parts.length === 1 ? parts[0] : parts.length ? new THREE.Group() : new THREE.Object3D();
      if (parts.length > 1) o.add(...parts);
      o.name = n.name || '';
      if (n.translation) o.position.fromArray(n.translation);
      if (n.rotation) o.quaternion.fromArray(n.rotation);
      if (n.scale) o.scale.fromArray(n.scale);
      for (const c of n.children || []) o.add(node(c));
      return o;
    };
    const root = new THREE.Group();
    for (const i of g.scenes[g.scene || 0].nodes) root.add(node(i));
    return { scene: root };
  };
  let asked = 0;
  const loader = { async loadGLTF(url) { asked++; return scene(packs[url.split('/').pop()]); } };
  const rig = await loadTanker(loader, { night: true }), second = await loadTanker(loader);
  assert.equal(asked, 2, 'two tankers share one copy of the files');
  { // by night the air lights its paint too (aircraft/night-skin.js), by day its programs stay what they are
    const keys = (r) => { const all = new Set(); for (const g of [r.near, r.far]) g.traverse((o) => { if (o.isBatchedMesh) all.add(o.material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? 'plain' : o.material.customProgramCacheKey()); }); return [...all]; };
    assert.deepEqual([keys(rig), keys(second)], [['night-air'], ['plain']]);
  }
  contract(rig); boom(rig);
  const batches = [];
  rig.near.traverse((o) => { if (o.isBatchedMesh) batches.push(o); });
  assert.equal(batches.length, 2, 'near model: one draw per sheet');

  // where a part is drawn: its slot's place in the batch, applied to its box
  const m4 = new THREE.Matrix4(), b3 = new THREE.Box3(), part = new THREE.Box3();
  const node = (name) => { const o = rig.near.getObjectByName(name); assert.ok(o, 'missing node ' + name); return o; };
  const slots = (o) => { const all = []; o.traverse((c) => all.push(...(c.userData.slots || []))); assert.ok(all.length, o.name + ' draws nothing'); return all; };
  const bounds = (name) => {
    part.makeEmpty();
    for (const [b, id] of slots(node(name))) { b.getMatrixAt(id, m4); b.getBoundingBoxAt(b.getGeometryIdAt(id), b3); part.union(b3.applyMatrix4(m4)); }
    return part.clone();
  };
  const middle = (name) => bounds(name).getCenter(new THREE.Vector3());
  const drawn = (name) => slots(node(name)).every(([b, id]) => b.getVisibleAt(id));

  rig.setGear(1); rig.setBoom({ stowed: 1 });
  const all = new THREE.Box3();
  for (const o of node('kc135').children) if (o.name && !/^boom|^lamp|^lit/.test(o.name) && (() => { let k = 0; o.traverse((c) => { k += (c.userData.slots || []).length; }); return k; })()) all.union(bounds(o.name));
  const size = all.getSize(new THREE.Vector3());
  near(size.x, 39.88, .5, 'span'); near(size.z, 41.53, .8, 'length'); near(size.y, 12.7, .6, 'height');
  for (const w of ['wheel_nose', 'wheel_main_R_f', 'wheel_main_R_a', 'wheel_main_L_f', 'wheel_main_L_a']) { assert.ok(drawn(w)); near(bounds(w).min.y, GROUND_Y, .05, w); }
  rig.setGear(0);
  for (const w of ['wheel_nose', 'wheel_main_R_f', 'gear_main_L', 'gear_bay_R']) assert.ok(!drawn(w), w + ' hidden with the gear up');
  rig.setGear(.1);
  for (const w of ['wheel_nose', 'wheel_main_R_f', 'wheel_main_L_a']) assert.ok(bounds(w).min.y > -2.2, w + ' folded into the fuselage');
  assert.ok(middle('wheel_main_R_f').x < 2 && middle('wheel_main_R_f').x > .8, 'main legs fold inwards');

  // hinge directions (trailing edges against the neutral position)
  const moved = (name, set, reset) => { reset(); const a = middle(name); set(); const d = middle(name).sub(a); reset(); return d; };
  const neutral = () => { rig.setSurfaces({}); rig.setFlaps(0); rig.setSpoilers(0); };
  for (const s of ['R', 'L']) {
    assert.ok(moved('flap_in_' + s, () => rig.setFlaps(1), neutral).y < -.05, 'flaps go down');
    assert.ok(moved('spoiler_in_' + s, () => rig.setSpoilers(1), neutral).y > .05, 'spoilers go up');
    assert.ok(moved('elevator_' + s, () => rig.setSurfaces({ elevator: 1 }), neutral).y > .03, 'elevator + : trailing edge up');
  }
  assert.ok(moved('aileron_in_R', () => rig.setSurfaces({ aileron: 1 }), neutral).y > .01 && moved('aileron_in_L', () => rig.setSurfaces({ aileron: 1 }), neutral).y < -.01, 'aileron + rolls right');
  assert.ok(moved('rudder', () => rig.setSurfaces({ rudder: 1 }), neutral).x > .03, 'rudder + : trailing edge right');
  assert.ok(moved('aileron_out_R', () => rig.setSurfaces({ aileron: 1 }), neutral).length() < 1e-6, 'outboard ailerons are locked with the flaps up');

  // the station's nodes are in its own file
  const names = new Set(packs['kc135_operator.glb'].nodes.map((n) => n.name));
  for (const n of ['station', 'needle_az', 'needle_tel', 'needle_el', 'needle_flow', 'lever', 'stick', 'lit_ready', 'lit_contact', 'lit_disconnect', 'glass']) assert.ok(names.has(n), 'station node ' + n);
  rig.dispose(); second.dispose(); rig.dispose();
} else console.log('kc135: no asset pack here, only the stand-in was checked');
console.log('kc135: ok');
