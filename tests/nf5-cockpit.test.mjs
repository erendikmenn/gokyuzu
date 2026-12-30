// Two places of the shipped NF-5 cockpit that showed holes and rags (tools/assets/nf5/repair.mjs, blender/aircraft/nf5): the wall behind
// the head box, seen past the box when the pilot looks far back, and the zip on the pocket of his right sleeve.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/aircraft/nf5');
const EYE = new THREE.Vector3(0, 0.905, -2.62), LEAN = 0.11, NECK = 0.1;                  // (eye_pilot of nf5.glb; head: src/ui/camera.js updateCockpit)

for (const kind of ['', '.phone']) {
  const file = path.join(DIR, `nf5_cockpit${kind}.glb`), skip = !fs.existsSync(file) && 'asset not here';
  const part = async (name) => {
    const { decodePrimitive } = await import('../tools/assets/lib/draco-edit.mjs');       // (packages of tools/assets: npm ci --prefix tools/assets)
    const { json, bin } = readGlb(fs.readFileSync(file)), n = json.nodes.find((o) => o.name === name), g = await decodePrimitive(json, bin, json.meshes[n.mesh].primitives[0]);
    const m = new THREE.Matrix4();
    for (let k = json.nodes.indexOf(n); k >= 0; k = json.nodes.findIndex((o) => o.children?.includes(k))) {
      const o = json.nodes[k];
      m.premultiply(new THREE.Matrix4().compose(new THREE.Vector3(...(o.translation || [0, 0, 0])), new THREE.Quaternion(...(o.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(o.scale || [1, 1, 1]))));
    }
    const P = g.attributes.POSITION.array, C = g.attributes.COLOR_0;
    return { V: Array.from({ length: P.length / 3 }, (_, i) => new THREE.Vector3().fromArray(P, i * 3).applyMatrix4(m)), index: g.index, C };
  };
  const hits = ({ V, index }, from, to, use = () => true) => {                            // distances of what faces `from` on the way to `to` and past it
    const ray = new THREE.Ray(from, to.clone().sub(from).normalize()), at = new THREE.Vector3(), out = [];
    for (let t = 0; t < index.length; t += 3) if (use(index[t]) && ray.intersectTriangle(V[index[t]], V[index[t + 1]], V[index[t + 2]], true, at)) out.push(at.distanceTo(from));
    return out;
  };

  test(`nf5_cockpit${kind}.glb: no hole in the wall beside the head box when he looks back`, { skip }, async () => {
    const main = await part('ck_main'), open = [];
    for (const side of [-1, 1]) for (const yaw of [130, 140, 150]) {
      const a = yaw * Math.PI / 180, from = EYE.clone().add(new THREE.Vector3(side * (LEAN + NECK * Math.sin(a)), 0, NECK - NECK * Math.cos(a)));
      for (const [x, y] of [[0.12, 1.03], [0.11, 1.04], [0.10, 1.05], [0.10, 1.07], [0.09, 1.08], [0.06, 1.09], [0.10, 1.01], [0.08, 0.99]]) for (const s of [-1, 1]) {
        const to = new THREE.Vector3(s * x, y, -2.12);
        if (!hits(main, from, to).some((d) => d < from.distanceTo(to) + 0.05)) open.push(`${side * yaw} deg: ${s * x}, ${y}`);
      }
    }
    assert.deepEqual(open, []);
  });

  test(`nf5_cockpit${kind}.glb: the zip on the sleeve lies on the cloth`, { skip }, async () => {
    const arm = await part('crew_upper_R'), { array: C, size } = arm.C, zip = (i) => C[i * size + 1] > 0.45 * C[i * size];      // (the suit is red, the zip is not)
    let seen = 0, all = 0;
    for (let i = 0; i < arm.V.length; i++) if (zip(i)) {
      const far = arm.V[i].distanceTo(EYE);
      all++;
      if (!hits(arm, EYE, arm.V[i], (k) => !zip(k)).some((d) => d < far - 1e-4)) seen++;
    }
    assert.ok(all > 100 && seen > 0.97 * all, `${seen} of its ${all} points are above the cloth`);
  });
}
