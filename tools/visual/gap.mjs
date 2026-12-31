// The smallest gap between two sets of triangles, metres; 0 when they cut each other. Plain arrays, runs in Node.
//   const tree = treeOf(Float64Array of 9 numbers per triangle);  gap(tree, triangles, limit) → { d, at: [x, y, z] }
// Triangles farther apart than `limit` are not looked at: then d = limit and at = null.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t], clamp = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Squared distance of two segments p + s·u, q + t·v; the point on the first in `out`. */
function segments(p, u, q, v, out) {
  const w = sub(p, q), a = dot(u, u), e = dot(v, v), f = dot(v, w), b = dot(u, v), c = dot(u, w), den = a * e - b * b;
  let s = den > 1e-14 ? clamp((b * f - c * e) / den) : 0, t = e > 1e-14 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = a > 1e-14 ? clamp(-c / a) : 0; } else if (t > 1) { t = 1; s = a > 1e-14 ? clamp((b - c) / a) : 0; }
  const x = along(p, u, s), y = along(q, v, t), d = sub(x, y);
  out[0] = x[0]; out[1] = x[1]; out[2] = x[2];
  return dot(d, d);
}
/** Is the foot of p on the triangle's plane inside it? The squared height if so, else Infinity (its edges are nearer). */
function height(p, T, n, nn) {
  const w = sub(p, T[0]), h = dot(w, n) / nn, q = along(p, n, -h);
  for (let i = 0; i < 3; i++) if (dot(cross(sub(T[(i + 1) % 3], T[i]), sub(q, T[i])), n) < 0) return Infinity;
  return h * h * nn;
}
/** Where a segment goes through a triangle, or null. */
function through(p, u, T, n) {
  const k = dot(n, u);
  if (Math.abs(k) < 1e-14) return null;
  const t = dot(n, sub(T[0], p)) / k;
  if (t < 0 || t > 1) return null;
  const q = along(p, u, t);
  for (let i = 0; i < 3; i++) if (dot(cross(sub(T[(i + 1) % 3], T[i]), sub(q, T[i])), n) < 0) return null;
  return q;
}
const tri = (P, i) => [[P[i], P[i + 1], P[i + 2]], [P[i + 3], P[i + 4], P[i + 5]], [P[i + 6], P[i + 7], P[i + 8]]];

function pairDistance(A, B, best) {
  const nA = cross(sub(A[1], A[0]), sub(A[2], A[0])), nB = cross(sub(B[1], B[0]), sub(B[2], B[0])), a2 = dot(nA, nA), b2 = dot(nB, nB), x = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const q = (b2 > 1e-20 && through(A[i], sub(A[(i + 1) % 3], A[i]), B, nB)) || (a2 > 1e-20 && through(B[i], sub(B[(i + 1) % 3], B[i]), A, nA));
    if (q) { best.d2 = 0; best.at = q; return; }
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) { const d = segments(A[i], sub(A[(i + 1) % 3], A[i]), B[j], sub(B[(j + 1) % 3], B[j]), x); if (d < best.d2) { best.d2 = d; best.at = [...x]; } }
    if (b2 > 1e-20) { const d = height(A[i], B, nB, b2); if (d < best.d2) { best.d2 = d; best.at = [...A[i]]; } }
    if (a2 > 1e-20) { const d = height(B[i], A, nA, a2); if (d < best.d2) { best.d2 = d; best.at = [...B[i]]; } }
  }
}

const boxOf = (P, list) => {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const i of list) for (let k = 0; k < 9; k++) { const c = k % 3, v = P[i + k]; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; }
  return b;
};
const boxGap2 = (a, b) => { let s = 0; for (let c = 0; c < 3; c++) { const d = Math.max(a[c] - b[c + 3], b[c] - a[c + 3], 0); s += d * d; } return s; };

export function treeOf(P) {
  const build = (list) => {
    const box = boxOf(P, list), node = { box, list: null, kids: null };
    if (list.length <= 6) { node.list = list; return node; }
    const c = [0, 1, 2].reduce((m, k) => (box[k + 3] - box[k] > box[m + 3] - box[m] ? k : m), 0), mid = (i) => P[i + c] + P[i + 3 + c] + P[i + 6 + c];
    list.sort((i, j) => mid(i) - mid(j));
    node.kids = [build(list.slice(0, list.length >> 1)), build(list.slice(list.length >> 1))];
    return node;
  };
  return { P, root: build(Array.from({ length: P.length / 9 }, (_, i) => 9 * i)) };
}

export function gap(tree, Q, limit = 0.3) {
  const best = { d2: limit * limit, at: null };
  for (let i = 0; i < Q.length && best.d2 > 0; i += 9) {
    const box = boxOf(Q, [i]);
    let B = null;
    const visit = (n) => {
      if (boxGap2(n.box, box) >= best.d2) return;
      if (n.list) { B ??= tri(Q, i); for (const j of n.list) if (boxGap2(boxOf(tree.P, [j]), box) < best.d2) pairDistance(tri(tree.P, j), B, best); return; }
      const [a, b] = n.kids;
      if (boxGap2(a.box, box) <= boxGap2(b.box, box)) { visit(a); visit(b); } else { visit(b); visit(a); }
    };
    visit(tree.root);
  }
  return { d: Math.sqrt(best.d2), at: best.at };
}
