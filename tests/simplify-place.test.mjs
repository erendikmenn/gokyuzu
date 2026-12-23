// The checks of the coarser copies (core/simplify.js) look only at the triangles near a point. They must give what looking at every triangle gives:
// which vertices went missing and how far, and whether a copy covers space the surface leaves empty.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { lostVertices, strays } from '../src/core/simplify.js';

let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const tri = new THREE.Triangle(), p = new THREE.Vector3(), q = new THREE.Vector3();
const every = (P, I, x, y, z) => {
  let d = Infinity;
  p.set(x, y, z);
  for (let i = 0; i < I.length; i += 3) {
    tri.a.fromArray(P, I[i] * 3); tri.b.fromArray(P, I[i + 1] * 3); tri.c.fromArray(P, I[i + 2] * 3);
    d = Math.min(d, tri.closestPointToPoint(p, q).distanceTo(p));
  }
  return d;
};

/** Triangles of all sizes and shapes, some without area, over a box of the given size. */
function soup(n, sx, sy, sz) {
  const P = new Float32Array(n * 9), I = Uint32Array.from({ length: n * 3 }, (_, i) => i);
  for (let t = 0; t < n; t++) {
    const x = rnd() * sx, y = rnd() * sy, z = rnd() * sz, r = 0.05 + rnd() ** 4 * Math.max(sx, sy, sz) * 0.5, flat = t % 17 === 0;
    for (let c = 0; c < 3; c++) { P[t * 9 + c * 3] = x + (rnd() - 0.5) * r; P[t * 9 + c * 3 + 1] = flat ? y : y + (rnd() - 0.5) * r; P[t * 9 + c * 3 + 2] = flat ? z : z + (rnd() - 0.5) * r; }
  }
  return { P, I };
}

let asked = 0, missing = 0, yes = 0, no = 0;
for (const [n, ...size] of [[1, 1, 1, 1], [40, 30, 6, 25], [300, 40, 0.001, 40], [600, 60, 15, 50]]) for (const limit of [0.05, 0.4, 3]) {
  const { P, I } = soup(n, ...size), V = Array.from({ length: P.length / 3 }, (_, v) => v), part = I.filter((_, i) => Math.floor(i / 3) % 3 !== 0);
  const got = new Map(lostVertices(P, V, part, limit));
  for (const v of V) {
    const d = every(P, part, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    asked++;
    if (Math.abs(d - limit) < 1e-6) continue;   // (on the line itself the last digit decides)
    assert.equal(got.has(v), d > limit, `vertex ${v} at ${d} m, limit ${limit}`);
    if (d > limit) { missing++; if (part.length) assert.ok(Math.abs(got.get(v) - d) < 1e-6 * (1 + d), `${got.get(v)} instead of ${d}`); }
  }
  assert.deepEqual([...got.values()], [...got.values()].sort((a, b) => b - a), 'the farthest first');
  // A copy that joins corners of different triangles: does it stray?
  const twin = Uint32Array.from(V);
  for (let k = 0; k < 6 && n > 1; k++) {
    const a = Math.floor(rnd() * V.length), near = V.filter((v) => v !== a).sort((u, w) => Math.hypot(P[u * 3] - P[a * 3], P[u * 3 + 1] - P[a * 3 + 1], P[u * 3 + 2] - P[a * 3 + 2]) - Math.hypot(P[w * 3] - P[a * 3], P[w * 3 + 1] - P[a * 3 + 1], P[w * 3 + 2] - P[a * 3 + 2]));
    const idx = Uint32Array.from([a, near[k], near[k + 3]]), step = limit * 2;
    const side = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([i, j]) => Math.hypot(...[0, 1, 2].map((c) => P[idx[i] * 3 + c] - P[idx[j] * 3 + c])))), m = Math.min(8, Math.max(2, Math.ceil(side / step)));
    let far = 0, edge = false;
    for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) {
      if ((u === 0) + (v === 0) + (u + v === m) > 1) continue;
      const w = [u / m, v / m, 1 - (u + v) / m], d = every(P, I, ...[0, 1, 2].map((c) => P[idx[0] * 3 + c] * w[0] + P[idx[1] * 3 + c] * w[1] + P[idx[2] * 3 + c] * w[2]));
      far = Math.max(far, d); edge ||= Math.abs(d - limit) < 1e-6;
    }
    if (edge) continue;
    const s = await strays(P, idx, I, twin, limit, step);
    assert.equal(s, far > limit, `copy ${[...idx]}: ${far} m, limit ${limit}`);
    if (s) yes++; else no++;
  }
}
assert.ok(missing > 100 && asked - missing > 100 && yes > 5 && no > 5, `both answers were tried: ${missing} of ${asked} missing, ${yes} stray, ${no} do not`);
assert.deepEqual(lostVertices(new Float32Array(9), [0], new Uint32Array(0), 1), [[0, Infinity]], 'nothing left: everything is lost');
console.log(`simplify-place: ok (${asked} vertices, ${missing} missing; ${yes} copies stray, ${no} do not)`);
