// Landing gear of the F-16 (tools/assets/f16/gear.mjs, src/aircraft/f16/gear-links.js): the folding links stay together at every
// angle, and in the shipped files the retracted gear lies inside the fuselage and the doors close the whole opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { gearLinks } from '../src/aircraft/f16/gear-links.js';
import { links, elbow, armOf } from '../tools/assets/f16/gear-parts.mjs';
import { surface } from '../tools/assets/f16/gear.mjs';
import { decodePrimitive } from '../tools/assets/lib/draco-edit.mjs';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const X = new THREE.Vector3(1, 0, 0), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

test('links hold both ends while the leg swings, and rest without work', () => {
  for (const l of links()) {
    const leg = new THREE.Object3D(), upper = new THREE.Object3D(), lower = new THREE.Object3D();
    leg.name = l.leg; leg.position.set(...l.to).add(new THREE.Vector3(0, .35, -.05));
    upper.name = l.name + '_upper'; lower.name = l.name + '_lower';
    upper.position.set(...l.from); lower.position.set(...(l.kind === 'fold' ? elbow(l.from, l.to, armOf(l)) : l.to));
    upper.userData = { link: l.kind, leg: l.leg, from: l.from, to: l.to, arm: l.kind === 'fold' ? armOf(l) : undefined };
    const run = gearLinks({ [leg.name]: leg, [upper.name]: upper, [lower.name]: lower });
    assert.deepEqual(run.nodes, [upper, lower]);
    const eye = new THREE.Vector3(...l.to).sub(leg.position), knee = lower.position.clone(), restUpper = knee.clone().sub(upper.position).normalize(), restLower = new THREE.Vector3(...l.to).sub(knee);
    for (let k = 0; k <= 10; k++) {
      leg.quaternion.setFromAxisAngle(X, k * .16);
      run.update();
      const end = eye.clone().applyQuaternion(leg.quaternion).add(leg.position);
      if (l.kind === 'fold') {
        const arm = armOf(l), a = upper.position.clone().addScaledVector(restUpper.clone().applyQuaternion(upper.quaternion), arm);
        assert.ok(a.distanceTo(lower.position) < 1e-3, `${l.name}: elbow open at step ${k}`);
        assert.ok(restLower.clone().applyQuaternion(lower.quaternion).add(lower.position).distanceTo(end) < 2e-3, `${l.name}: end off the leg at step ${k}`);
      } else {
        assert.ok(lower.position.distanceTo(end) < 1e-9);
        const d = end.clone().sub(upper.position).normalize();
        assert.ok(new THREE.Vector3(...l.to).sub(upper.position).normalize().applyQuaternion(upper.quaternion).distanceTo(d) < 1e-6);
      }
    }
    const was = lower.quaternion.clone(); lower.quaternion.set(0, 0, 0, 1); run.update();
    assert.ok(lower.quaternion.equals(new THREE.Quaternion())); lower.quaternion.copy(was);
  }
});

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/aircraft/f16');
for (const name of ['f16.glb', 'f16.phone.glb']) test(`${name}: the retracted gear is inside, the doors close the wells`, { skip: !fs.existsSync(path.join(dir, name)) }, async () => {
  const glb = readGlb(fs.readFileSync(path.join(dir, name))), { json } = glb, at = (n) => json.nodes.findIndex((q) => q.name === n), parts = new Map();
  json.nodes.forEach((n) => { const o = new THREE.Object3D(); o.name = n.name; if (n.translation) o.position.set(...n.translation); if (n.rotation) o.quaternion.set(...n.rotation); o.userData = n.extras || {}; parts.set(n.name, o); });
  json.nodes.forEach((n) => n.children?.forEach((c) => parts.get(n.name).add(parts.get(json.nodes[c].name))));
  const root = parts.get('F16'), points = async (node, material) => {
    const out = [];
    for (const p of json.meshes[json.nodes[at(node)].mesh].primitives) if (!material || json.materials[p.material].name === material) {
      const d = p.extensions.KHR_draco_mesh_compression, { POSITION, NORMAL } = d.attributes;       // (byte colours are not decoded)
      const g = await decodePrimitive(json, glb.bin, { ...p, extensions: { KHR_draco_mesh_compression: { ...d, attributes: { POSITION, NORMAL } } } }), P = g.attributes.POSITION.array, N = g.attributes.NORMAL.array;
      out.push([...g.index].map((i) => ({ p: new THREE.Vector3().fromArray(P, i * 3), n: new THREE.Vector3().fromArray(N, i * 3) })));
    }
    return out.flat();
  };
  const placed = (list, node) => { const m = parts.get(node).matrixWorld, r = new THREE.Matrix3().setFromMatrix4(m); return list.map((v) => ({ p: v.p.clone().applyMatrix4(m).toArray(), n: v.n.clone().applyMatrix3(r).toArray() })); };
  root.updateMatrixWorld(true);
  const belly = [];
  for (const node of ['fuselage', 'gear_door_main_R', 'gear_door_nose_R', 'nose_door_skin']) {
    const v = placed(await points(node, 'skin'), node);
    for (let i = 0; i < v.length; i += 3) if (v[i].p[1] < -.66 && v[i].n[1] < -.2 && v[i].p[2] > -3.7 && v[i].p[2] < 1) belly.push([v[i], v[i + 1], v[i + 2]]);
  }
  const skin = surface(belly);
  // no gap between door and fuselage: the skin is there at every place of both openings
  for (let x = .06; x < .77; x += .09) for (let z = -1.05; z < .43; z += .07) { const [y] = skin(x, z); assert.ok(y < -.70 && y > -.98, `hole at ${x.toFixed(2)}, ${z.toFixed(2)}`); }
  // folded: as the game does it (src/aircraft/f16/model.js)
  const run = gearLinks(Object.fromEntries(parts));
  for (const leg of ['gear_nose', 'gear_main_R']) parts.get(leg).quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(X, parts.get(leg).userData.retract_angle));
  for (const t of ['gear_nose_twist', 'gear_main_R_twist']) parts.get(t).quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(X, parts.get(t).userData.twist_angle));
  run.update(); root.updateMatrixWorld(true);
  for (const node of ['leg_nose', 'fork_nose', 'rim_nose', 'leg_main_R', 'knuckle_main_R', 'rim_main_R', 'link_nose_upper', 'link_nose_lower', 'link_main_R_upper', 'link_main_R_lower']) {
    const v = placed((await points(node)).filter((_, i) => i % 7 === 0), node);
    let low = 0, where = '';
    for (const { p } of v) { const d = skin(Math.abs(p[0]) < .001 ? .001 : p[0], p[2])[0] - p[1]; if (d > low) { low = d; where = p.map((q) => q.toFixed(2)).join(); } }
    assert.ok(low < .03,          // (3 cm: the lining of a shut door is that thick)
      `${node} reaches ${(low * 100).toFixed(1)} cm out of the belly at ${where}`);
  }
});
