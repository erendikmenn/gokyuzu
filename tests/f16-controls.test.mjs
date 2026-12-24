// F-16: which way the control surfaces, the nose wheel and the glass answer, and what casts the shadow, on the rig the game builds
// (src/aircraft/f16/model.js) from the hinges of the shipped files. Game frame: x right, y up, z aft.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createRig } from '../src/aircraft/f16/model.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';
import { readGlb } from '../tools/assets/lib/glb.mjs';

// the rig paints two glow sprites on a canvas
const ink = new Proxy({}, { get: (_, k) => (/Gradient$|ImageData$/.test(String(k)) ? () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink }), createElementNS: () => ({ style: {} }) };

/** The nodes of a file without their meshes (`boxes`: with a small box for each), and one pane of canopy glass. */
function skeleton(url, boxes = false) {
  const { json } = readGlb(fs.readFileSync(url)), parts = json.nodes.map((n) => {
    const o = boxes && n.mesh != null ? new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), new THREE.MeshStandardMaterial({ name: json.materials[json.meshes[n.mesh].primitives[0].material].name })) : new THREE.Object3D(); o.name = n.name; o.userData = { ...n.extras };
    if (n.translation) o.position.set(...n.translation);
    if (n.rotation) o.quaternion.set(...n.rotation);
    return o;
  });
  json.nodes.forEach((n, i) => n.children?.forEach((c) => parts[i].add(parts[c])));
  const scene = new THREE.Group();
  for (const i of json.scenes[0].nodes) scene.add(parts[i]);
  const pane = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'canopy_glass' }));
  parts.find((o) => o.name === 'canopy').add(pane);
  return { scene, pane, node: (name) => parts.find((o) => o.name === name) };
}

for (const file of ['f16.glb', 'f16.phone.glb']) {
  const url = new URL(`../assets/aircraft/f16/${file}`, import.meta.url);
  test(`${file}: surfaces and nose wheel go the way the pilot asks`, { skip: !fs.existsSync(url) }, () => {
    const { scene, pane, node } = skeleton(url), rig = createRig(scene), still = { gear: 1, engines: [{ n1: .3, throttle: .3, afterburner: 0 }] };
    /** How far a point half a metre behind (or in front of) the node's hinge moves when the controls do. */
    const moved = (name, dz, change) => {
      const at = (v) => { for (let i = 0; i < 3; i++) rig.update(1, { ...still, ...v }); scene.updateMatrixWorld(true); return node(name).matrixWorld.clone(); };
      const rest = at({}), p = new THREE.Vector3().setFromMatrixPosition(rest).add(new THREE.Vector3(0, 0, dz)), local = p.clone().applyMatrix4(rest.invert());
      return local.applyMatrix4(at(change)).sub(p);
    };
    assert.ok(moved('ctl_rudder', .5, { rudder: 1 }).x > .15, 'right rudder: trailing edge to the right');
    assert.ok(moved('ctl_rudder', .5, { rudder: -1 }).x < -.15, 'left rudder: trailing edge to the left');
    for (const side of 'LR') assert.ok(moved('ctl_stabilator_' + side, .5, { elevator: 1 }).y > .1, 'nose up: trailing edges of the tail up');
    assert.ok(moved('ctl_flaperon_R', .5, { aileron: 1 }).y > .1 && moved('ctl_flaperon_L', .5, { aileron: 1 }).y < -.1, 'roll right: right flaperon up, left one down');
    assert.ok(moved('gear_nose_twist', -.5, { steer: .5 }).x > .15, 'steering right: the front of the nose wheel to the right');
    // the gold of the canopy is a reflection: seen from the seat the world keeps its colours
    const outside = pane.material.opacity;
    rig.setView('cockpit'); assert.ok(pane.material.opacity < .08, 'clear glass from the seat');
    rig.setView('exterior'); assert.equal(pane.material.opacity, outside, 'the same gold as before from outside');
  });
  test(`${file}: red on the left, green on the right, at the intake and at the wing tips, white at the tail, all dark by hand`, { skip: !fs.existsSync(url) }, () => {
    const { scene } = skeleton(url), rig = createRig(scene), at = new THREE.Vector3(), lit = (lights) => {
      rig.update(1 / 60, { gear: 0, engines: [{ n1: .8, throttle: .8, afterburner: 0 }], lights }); scene.updateMatrixWorld(true); const out = [];
      scene.traverseVisible((o) => { if (o.isSprite) { o.getWorldPosition(at); const { r, g, b } = o.material.color; out.push({ x: at.x, z: at.z, red: r > 2 * g, green: g > 2 * r && g >= b, white: Math.min(r, g, b) > .8 }); } }); return out;
    };
    const on = lit({ nav: true }), side = (s) => on.filter((l) => l.x * s > .3);
    assert.equal(on.length, 5); assert.ok(side(-1).every((l) => l.red) && side(1).every((l) => l.green), 'no green on the left, no red on the right');
    for (const s of [-1, 1]) assert.ok(side(s).length === 2 && side(s).some((l) => Math.abs(l.x) > 4.6 && l.z > .5 && l.z < 1.3), 'one at the intake, one at the wing tip');
    assert.ok(on.some((l) => l.white && l.z > 6), 'white at the tail');
    rig.darkNav(true); assert.equal(lit({ nav: true }).length, 0); rig.darkNav(false); assert.equal(lit({ nav: true }).length, 5); assert.equal(lit({ nav: false }).length, 0);
  });
  test(`${file}: the airframe casts through one proxy, gear down or up, whatever the paint hides`, { skip: !fs.existsSync(url) }, (t) => {
    const { scene } = skeleton(url, true), rig = createRig(scene), frustum = new THREE.Frustum(), casts = [];
    frustum.planes.forEach((p) => { p.constant = 100; });
    const shadowMap = { enabled: true, render() { casts.length = 0; scene.traverseVisible((o) => { if (o.isMesh && o.castShadow && o.intersectsFrustum(frustum)) casts.push(o.name); }); } };
    setShadowRenderer({ shadowMap }); t.after(() => setShadowRenderer(null));
    scene.traverse((o) => { o.castShadow = o.isMesh; });
    rig.shadowProxies();
    const paints = Object.values(JSON.parse(fs.readFileSync(new URL('../assets/aircraft/f16/liveries.json', import.meta.url)))), hidden = new Set(paints.flatMap((p) => p.hideMaterials || []));
    assert.ok(hidden.size, 'SoloTürk hides the bands of the missiles');
    for (const gear of [1, 0]) for (const paint of [false, true]) {
      scene.traverse((o) => { if (o.isMesh && hidden.has(o.material.name)) o.visible = !paint; });
      for (let i = 0; i < 3; i++) rig.update(1, { gear, engines: [{ n1: .3, throttle: .3, afterburner: 0 }] });
      scene.updateMatrixWorld(true); shadowMap.render();
      assert.ok(casts.includes('rig_shadow') && !casts.includes('fuselage'), `gear ${gear}, ${paint ? 'bands hidden' : 'standard paint'}: the fuselage casts by itself (${casts.length} casters)`);
    }
  });
}
