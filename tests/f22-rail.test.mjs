// Canopy rails of the F-22 in the shipped files: the material is one-sided, so on both sides the near face of the rail has
// to look at the pilot (the right rail was inside out: blender/aircraft/f22/cksides.py, tools/assets/f22/rail.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/aircraft/f22');

/** First triangle beyond |x| = 0.40 m on the line through (y, z) to one side: { x, facing: +1 looks at the pilot }. */
function toTheSide({ index, attributes: { POSITION: { array: P } } }, side, y, z) {
  const at = (v, k) => P[3 * v + k];
  let best = null;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3), edge = (p, q) => (at(q, 1) - at(p, 1)) * (z - at(p, 2)) - (at(q, 2) - at(p, 2)) * (y - at(p, 1));
    const w = [edge(b, c), edge(c, a), edge(a, b)], sum = w[0] + w[1] + w[2];
    if (Math.abs(sum) < 1e-9 || !(w.every((k) => k >= 0) || w.every((k) => k <= 0))) continue;
    const x = side * (w[0] * at(a, 0) + w[1] * at(b, 0) + w[2] * at(c, 0)) / sum;
    if (x > 0.40 && (!best || x < best.x)) best = { x, facing: -side * Math.sign(sum) };   // sum = twice the area seen along +x
  }
  return best;
}

for (const name of ['f22_cockpit.glb', 'f22_cockpit.phone.glb']) {
  const file = path.join(DIR, name);
  test(`${name}: both canopy rails look at the pilot`, { skip: !fs.existsSync(file) && 'asset not here' }, async () => {
    const { decodePrimitive } = await import('../tools/assets/lib/draco-edit.mjs');   // (packages of tools/assets: npm ci --prefix tools/assets)
    const { json, bin } = readGlb(fs.readFileSync(file)), mesh = json.meshes[json.nodes.find((n) => n.name === 'ck_main').mesh];
    const main = await decodePrimitive(json, bin, mesh.primitives[0]);
    for (const [y, z] of [[0.575, -6.32], [0.605, -6.09], [0.64, -5.80], [0.665, -5.62]]) {
      const [left, right] = [-1, 1].map((side) => toTheSide(main, side, y, z));
      assert.ok(left && right && Math.abs(left.x - right.x) < 0.03, `a rail on both sides at y ${y}, z ${z}: ${left?.x}, ${right?.x}`);
      assert.deepEqual([left.facing, right.facing], [1, 1], `the rail looks away from the pilot at y ${y}, z ${z}`);
    }
  });
}
