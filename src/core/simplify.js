// Coarser copies of a geometry, made in the browser with meshoptimizer's simplifier (MIT, the WebAssembly module three.js
// ships in examples/jsm/libs). It is a download of its own, fetched after the start by the code that wants it; without it
// (no WebAssembly, connection lost) everything is drawn in full, as before.
import * as THREE from 'three';

let loading = null;
/** The simplifier, or null when this browser cannot run it. A failed download is tried again by the next caller. */
export function loadSimplifier() {
  loading ||= import('three/addons/libs/meshopt_simplifier.module.js').then(async ({ MeshoptSimplifier: S }) => {
    if (!S.supported) return null;
    await S.ready;
    return S;
  }).catch(() => { loading = null; return null; });
  return loading;
}

/** Only the vertices `index` uses, renumbered; every attribute of `geo` kept. */
function compact(geo, index) {
  const to = new Map(), idx = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    let k = to.get(index[i]);
    if (k === undefined) { k = to.size; to.set(index[i], k); }
    idx[i] = k;
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const n = a.itemSize, src = a.array, out = new src.constructor(to.size * n);
    for (const [from, k] of to) for (let c = 0; c < n; c++) out[k * n + c] = src[from * n + c];
    g.setAttribute(name, new THREE.BufferAttribute(out, n, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** The surface's area and mean colour. */
function surface(P, C, I) {
  const m = [0, 0, 0], n = C ? C.itemSize : 0, c = C ? C.array : null;
  let area = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    area += s * 3;
    if (c) for (let k = 0; k < 3; k++) m[k] += s * (c[I[i] * n + k] + c[I[i + 1] * n + k] + c[I[i + 2] * n + k]);
  }
  return { area, colour: m.map((x) => x / (area || 1)) };
}

const FEW = 40;      // triangles: a part this simple (an airliner's coloured fin) stays as it is
const KEEP = 0.72;   // a copy with less of the surface than this has lost something seen from afar (a mast, a wing)
/**
 * Copies of `geo` (indexed, Float32 position / normal / colour, not interleaved) that differ from it by at most about
 * `errors` metres each, coarser and coarser; one that saves less than a tenth of the triangles of the one before, or
 * loses more than a quarter of the surface, is left out. shadow: only the shape counts (the depth pass reads positions). Otherwise colours and normals count too, and the
 * copy keeps the mean colour: a car whose dark windows are smaller than the error is a little darker all over instead of
 * turning white in the distance.
 * @returns {{ error: number, geo: THREE.BufferGeometry }[]}
 */
export function coarser(S, geo, errors, { shadow = false } = {}) {
  const P = geo.attributes.position.array, C = geo.attributes.color, n = P.length / 3, out = [];
  let I = new Uint32Array(geo.index.array), A = null, last = I.length;
  if (last < FEW * 3) return out;
  const whole = surface(P, shadow ? null : C, I);
  if (shadow) { const same = S.generatePositionRemap(P, 3); I = I.map((v) => same[v]); }
  else {
    const N = geo.attributes.normal;
    A = new Float32Array(n * 6);
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { A[v * 6 + c] = C ? C.getComponent(v, c) : 1; A[v * 6 + 3 + c] = N.getComponent(v, c); }
  }
  const flags = ['ErrorAbsolute', 'Permissive', 'Prune'];
  for (const error of errors) {
    const w = error * 4;   // (a colour step of a quarter weighs as much as the error in metres)
    const [idx] = shadow ? S.simplify(I, P, 3, 0, error, flags) : S.simplifyWithAttributes(I, P, 3, A, 6, [w, w, w, 0.05, 0.05, 0.05], null, 0, error, flags);
    const now = surface(P, shadow ? null : C, idx);
    if (idx.length > last * 0.9 || now.area < whole.area * KEEP) continue;
    last = idx.length;
    const g = compact(geo, idx), c = g.attributes.color;
    if (c && !shadow) for (let v = 0; v < c.count; v++) for (let k = 0; k < 3; k++) c.setComponent(v, k, Math.min(1, Math.max(0, c.getComponent(v, k) + whole.colour[k] - now.colour[k])));
    out.push({ error, geo: g });
  }
  return out;
}
