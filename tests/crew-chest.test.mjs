// Weave on the pilot's vest in the shipped F-16 and F-22 cockpits: unrolled round the axis of the body, one way round the
// collar (blender/common/crew_dress.py, tools/assets/crew-chest.mjs). Round the middle of the part's box, which the oxygen
// hose and the lap push ahead of the neck, the front of the collar ran back against the rest: zigzags under the pilot's eyes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/aircraft');

/** Area (m²) of the collar's outside, and how much of it has a weave that runs against the way round the neck. Local axes: x right, y back, z down the spine. */
function collar({ index, attributes: { POSITION: { array: P }, TEXCOORD_0: { array: T } } }) {
  let all = 0, against = 0;
  for (let t = 0; t < index.length; t += 3) {
    const v = [...index.subarray(t, t + 3)], p = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    if (!p.every(([x, y, z]) => z < -0.013 && Math.hypot(x, y) < 0.11 && Math.hypot(x, y) > 0.03)) continue;
    const a = p[1].map((q, k) => q - p[0][k]), b = p[2].map((q, k) => q - p[0][k]);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], area = Math.hypot(...n) / 2;
    const c = [0, 1].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3), r = Math.hypot(...c);
    if (!area || (n[0] * c[0] + n[1] * c[1]) / (2 * area * r) < 0.5) continue;             // only what faces away from the neck
    const turn = p.map(([x, y]) => { const d = Math.atan2(y, x) - Math.atan2(c[1], c[0]); return d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); });
    const u = v.map((i) => T[i * 2]), mean = (q) => (q[0] + q[1] + q[2]) / 3;
    const along = u.reduce((s, q, k) => s + (q - mean(u)) * (turn[k] - mean(turn)), 0);
    all += area;
    if (along <= 0) against += area;
  }
  return { all, against };
}

for (const id of ['f16', 'f22']) for (const kind of ['', '.phone']) {
  const file = path.join(DIR, id, `${id}_cockpit${kind}.glb`);
  test(`${path.basename(file)}: the weave runs one way round the pilot's collar`, { skip: !fs.existsSync(file) && 'asset not here' }, async () => {
    const { decodePrimitive } = await import('../tools/assets/lib/draco-edit.mjs');   // (packages of tools/assets: npm ci --prefix tools/assets)
    const { json, bin } = readGlb(fs.readFileSync(file)), mesh = json.meshes[json.nodes.find((n) => n.name === 'crew_chest').mesh];
    const { all, against } = collar(await decodePrimitive(json, bin, mesh.primitives[0]));
    assert.ok(all > 0.005, `the collar was not found: ${(all * 1e4).toFixed(0)} cm²`);
    assert.ok(against < 0.01 * all, `${(against * 1e4).toFixed(1)} of ${(all * 1e4).toFixed(1)} cm² run against the rest`);
  });
}
