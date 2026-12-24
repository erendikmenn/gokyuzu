// The far models of two fighters (f22_lod, f35_lod: parked aircraft, traffic, until the full model has arrived): the repairs of 24 December 2026.
//   F-22   a corner's normal fits its face (one normal for both sides of a fin's edge drew dark smears over the skin)
//   F-35   the nozzle keeps the full model's surface (the reduction took the corners of the petals: holes)
//   both   stay under their triangle budget
// Run: node tests/parked-surfaces.test.mjs   Another assets folder: ASSETS=<folder> node tests/parked-surfaces.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Matrix4, Quaternion, Triangle, Vector3 } from 'three';

const ASSETS = path.resolve(process.env.ASSETS || path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets')), DRACO = 'KHR_draco_mesh_compression';
const at = (name) => path.join(ASSETS, 'aircraft', name);
let tools = null;
try { tools = { ...await import('../tools/assets/lib/glb.mjs'), ...await import('../tools/assets/lib/draco-edit.mjs') }; } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const skip = (...files) => (!tools ? 'no packages in tools/assets' : files.some((f) => !fs.existsSync(at(f))) ? 'the aircraft files are not here' : false);
const read = (name) => { const glb = tools.readGlb(fs.readFileSync(at(name))); return { ...glb, triangles: glb.json.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + glb.json.accessors[p.indices].count / 3, 0) }; };

/** Triangles of a material in the model's frame: [[a, b, c]]. */
async function surface({ json, bin }, material) {
  const out = [];
  const visit = async (i, parent) => {
    const n = json.nodes[i], own = n.matrix ? new Matrix4().fromArray(n.matrix) : new Matrix4().compose(new Vector3(...(n.translation || [0, 0, 0])), new Quaternion(...(n.rotation || [0, 0, 0, 1])), new Vector3(...(n.scale || [1, 1, 1])));
    own.premultiply(parent);
    for (const p of n.mesh == null ? [] : json.meshes[n.mesh].primitives) {
      if (json.materials[p.material].name !== material) continue;
      const { index, attributes: { POSITION: { array } } } = await tools.decodePrimitive(json, bin, { ...p, extensions: { [DRACO]: { ...p.extensions[DRACO], attributes: { POSITION: p.extensions[DRACO].attributes.POSITION } } } });
      for (let t = 0; t < index.length; t += 3) out.push([0, 1, 2].map((k) => new Vector3().fromArray(array, index[t + k] * 3).applyMatrix4(own)));
    }
    for (const c of n.children || []) await visit(c, own);
  };
  for (const root of json.scenes[json.scene || 0].nodes) await visit(root, new Matrix4());
  return out;
}

for (const name of ['f22/f22_lod.glb', 'f22/f22_lod.phone.glb']) {
  test(`${name}: the normals fit their faces`, { skip: skip(name) }, async (t) => {
    const glb = read(name), [{ primitive }] = tools.primitivesOf(glb.json, 'f22_skin_lod');
    const { index, attributes: { POSITION: { array: P }, NORMAL: { array: N } } } = await tools.decodePrimitive(glb.json, glb.bin, primitive);
    let off = 0;
    for (let q = 0; q < index.length; q += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(P, index[q + k] * 3)), face = b.sub(a).cross(c.sub(a));
      if (face.length() < 1e-6) continue;
      face.normalize();
      for (let k = 0; k < 3; k++) if (face.dot(new Vector3().fromArray(N, index[q + k] * 3).normalize()) < .5) off++;
    }
    t.diagnostic(`${off} of ${index.length} corners are more than 60° off their face; ${glb.triangles} triangles`);
    assert.ok(index.length > 50000 && off <= 10, `${off} of ${index.length} corners are more than 60° off their face`);
    assert.ok(glb.triangles <= 36000, `${glb.triangles} triangles`);
  });
}

test('f35/f35_lod.glb: the nozzle has no holes', { skip: skip('f35/f35.glb', 'f35/f35_lod.glb') }, async (t) => {
  const far = read('f35/f35_lod.glb'), faces = (await surface(far, 'titanium')).map((p) => new Triangle(...p)), hit = new Vector3();
  const balls = faces.map((f) => { const c = f.a.clone().add(f.b).add(f.c).divideScalar(3); return { c, r: Math.max(c.distanceTo(f.a), c.distanceTo(f.b), c.distanceTo(f.c)) }; });
  let area = 0, bare = 0;
  for (const [a, b, c] of await surface(read('f35/f35.glb'), 'titanium')) {
    const size = new Triangle(a, b, c).getArea(), n = Math.min(100, Math.ceil(size / 4e-4));
    area += size;
    for (let i = 0; i < n; i++) {                    // points spread over the full model's face: how far is the far model's surface?
      const u = Math.sqrt((i + .5) / n), v = (i * .618034 + .5) % 1, p = a.clone().multiplyScalar(1 - u).addScaledVector(b, u * (1 - v)).addScaledVector(c, u * v);
      if (!faces.some((f, k) => p.distanceTo(balls[k].c) - balls[k].r < .02 && f.closestPointToPoint(p, hit).distanceTo(p) < .02)) bare += size / n;
    }
  }
  t.diagnostic(`${(bare * 1e4).toFixed(0)} cm² of ${area.toFixed(1)} m² have no surface within 2 cm; ${faces.length} triangles, the whole model ${far.triangles}`);
  assert.ok(area > 5 && bare < .01, `${(bare * 1e4).toFixed(0)} cm² of the nozzle have no surface within 2 cm`);
  assert.ok(far.triangles <= 25000, `${far.triangles} triangles`);
});
