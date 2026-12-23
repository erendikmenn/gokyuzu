// Finished exterior of the F-16 (tools/assets/f16/exterior.mjs) in the shipped files: the intake is open to the fan, every petal of
// the nozzle hangs on one mesh (the game draws them as instances), and the parts are where the game looks for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/aircraft/f16');

/** Places z where the line through (x, y) along the axis meets the triangles. */
function along({ index, attributes: { POSITION: { array: P } } }, x, y) {
  const hits = [], at = (i, k) => P[3 * i + k];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.slice(t, t + 3), side = (p, q) => (at(q, 0) - at(p, 0)) * (y - at(p, 1)) - (at(q, 1) - at(p, 1)) * (x - at(p, 0));
    const w = [side(b, c), side(c, a), side(a, b)], sum = w[0] + w[1] + w[2];
    if (Math.abs(sum) > 1e-12 && (w.every((k) => k >= 0) || w.every((k) => k <= 0))) hits.push((w[0] * at(a, 2) + w[1] * at(b, 2) + w[2] * at(c, 2)) / sum);
  }
  return hits.sort((a, b) => a - b);
}

for (const name of ['f16.glb', 'f16.phone.glb']) {
  const file = path.join(DIR, name);
  test(`${name}: open intake, one petal for all, finished ends`, { skip: !fs.existsSync(file) && 'asset not here' }, async () => {
    const { decodePrimitive } = await import('../tools/assets/lib/draco-edit.mjs');   // (packages of tools/assets: npm ci --prefix tools/assets)
    const glb = readGlb(fs.readFileSync(file)), { json } = glb, node = (n) => json.nodes.find((k) => k.name === n);
    const decode = (n, material) => {                                  // (positions only: the reader takes no byte colours)
      const p = json.meshes[node(n).mesh].primitives.find((q) => json.materials[q.material].name === material), draco = p.extensions.KHR_draco_mesh_compression;
      return decodePrimitive(json, glb.bin, { ...p, attributes: { POSITION: p.attributes.POSITION }, extensions: { KHR_draco_mesh_compression: { ...draco, attributes: { POSITION: draco.attributes.POSITION } } } });
    };
    const skin = await decode('fuselage', 'skin'), body = await decode('trim_body', 'gear_detail');
    for (const [x, y] of [[.05, -.62], [.3, -.62], [-.3, -.60], [.05, -.76], [-.45, -.6]]) {
      assert.deepEqual(along(skin, x, y).filter((z) => z > -4.6 && z < -2.6), [], `skin across the duct at ${x}, ${y}`);
      const wall = along(body, x, y).find((z) => z > -4);
      assert.ok(wall > -3.4 && wall < -1.1, `the duct ends at ${wall} at ${x}, ${y}`);
    }
    const petals = json.nodes.filter((n) => /^nozzle_petal_\d+$/.test(n.name));
    assert.equal(petals.length, 14);
    assert.equal(new Set(petals.map((n) => n.mesh)).size, 1);
    for (const [child, parent] of [['trim_pilot', 'pilot'], ['trim_head', 'pilot_helmet'], ...['L', 'R'].flatMap((s) => ['upper', 'lower'].map((h) => [`trim_brake_${s}_${h}`, `speedbrake_${s}_${h}`]))]) {
      assert.ok(node(parent).children.includes(json.nodes.indexOf(node(child))), `${child} hangs on ${parent}`);
    }
    assert.ok(!json.nodes.some((n) => /^(intake_duct|pilot_(body|helmet)_\w+)$/.test(n.name)), 'the plain parts are gone');
  });
}
