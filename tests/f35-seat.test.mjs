// Cloth of the F-35's seat in the shipped cockpit: the weave keeps its proportions on the wide cushions too. (Their triangles
// lie across the middle, where the weave is mirrored: one column of it was drawn out from side to side.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb } from '../tools/assets/lib/glb.mjs';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/aircraft/f35/f35_cockpit.glb');

/** Area of a triangle in m², and how many times longer the texture is drawn along one direction than across it. */
function stretch(P, U, [a, b, c]) {
  const d = (A, n, i, j) => Array.from({ length: n }, (_, k) => A[n * j + k] - A[n * i + k]);
  const e = d(P, 3, a, b), f = d(P, 3, a, c), l = Math.hypot(...e), along = e.reduce((s, v, k) => s + v * f[k], 0) / l;
  const high = Math.hypot(...f.map((v, k) => v - along * e[k] / l)), [u1, v1] = d(U, 2, a, b), [u2, v2] = d(U, 2, a, c);
  const ux = u1 / l, vx = v1 / l, uy = (u2 - ux * along) / high, vy = (v2 - vx * along) / high;
  const half = (ux * ux + uy * uy + vx * vx + vy * vy) / 2, root = Math.sqrt(Math.max(0, half * half - (ux * vy - uy * vx) ** 2));
  return { area: l * high / 2, ratio: Math.sqrt((half + root) / Math.max(1e-12, half - root)) };
}

test('f35_cockpit.glb: the cloth of the seat is not drawn out into streaks', { skip: !fs.existsSync(file) && 'asset not here' }, async () => {
  const { decodePrimitive } = await import('../tools/assets/lib/draco-edit.mjs');   // (packages of tools/assets: npm ci --prefix tools/assets)
  const { json, bin } = readGlb(fs.readFileSync(file)), mesh = json.meshes[json.nodes.find((n) => n.name === 'interior').mesh];
  const prim = mesh.primitives.find((p) => json.materials[p.material].name === 'cloth'), [[key, draco]] = Object.entries(prim.extensions);
  const { POSITION, TEXCOORD_0 } = draco.attributes;                               // (its colours are bytes: the decoder takes floats only)
  const cloth = await decodePrimitive(json, bin, { ...prim, extensions: { [key]: { ...draco, attributes: { POSITION, TEXCOORD_0 } } } });
  const P = cloth.attributes.POSITION.array, U = cloth.attributes.TEXCOORD_0.array;
  let all = 0, streaks = 0;
  for (let t = 0; t < cloth.index.length; t += 3) {
    const { area, ratio } = stretch(P, U, cloth.index.subarray(t, t + 3));
    if (!(area > 1e-10)) continue;
    all += area;
    if (ratio > 20) streaks += area;
  }
  assert.ok(streaks / all < 0.06, `${streaks.toFixed(2)} of ${all.toFixed(2)} m² of cloth drawn out more than 20 times`);
});
