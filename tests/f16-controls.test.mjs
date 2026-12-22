// F-16: which way the control surfaces, the nose wheel and the glass answer, measured on the rig the game builds
// (src/aircraft/f16/model.js) from the hinges of the shipped files. Game frame: x right, y up, z aft.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createRig } from '../src/aircraft/f16/model.js';
import { readGlb } from '../tools/assets/lib/glb.mjs';

// the rig paints two glow sprites on a canvas
const ink = new Proxy({}, { get: (_, k) => (/Gradient$|ImageData$/.test(String(k)) ? () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink }), createElementNS: () => ({ style: {} }) };

/** The nodes of a file without their meshes, and one pane of canopy glass. */
function skeleton(url) {
  const { json } = readGlb(fs.readFileSync(url)), parts = json.nodes.map((n) => {
    const o = new THREE.Object3D(); o.name = n.name; o.userData = { ...n.extras };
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
}
