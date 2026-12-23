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

const _t = new THREE.Triangle(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
/** Of the vertices `V` of P, those farther than `limit` from the surface (P, I): [[vertex, distance]], the farthest first. */
export function lostVertices(P, V, I, limit) {
  const out = [], n = I.length, near = limit * limit;
  let at = 0;   // (neighbours in the list lie close together: start at the triangle that served the last one)
  for (const v of V) {
    _p.fromArray(P, v * 3);
    let d = Infinity;
    for (let k = 0; k < n && d > near; k += 3) {
      const i = (at + k) % n;
      _t.a.fromArray(P, I[i] * 3); _t.b.fromArray(P, I[i + 1] * 3); _t.c.fromArray(P, I[i + 2] * 3);
      const e = _t.closestPointToPoint(_p, _q).distanceToSquared(_p);
      if (e < d) { d = e; if (d <= near) at = i; }
    }
    if (d > near) out.push([v, Math.sqrt(d)]);
  }
  return out.sort((a, b) => b[1] - a[1]);
}

/** Does the copy (P, idx) cover space the surface (P, I) leaves empty: a point of it farther than `limit` from there?
 *  Sampled every `step` metres, at most 8 to a side; a triangle of the surface itself needs no look. rest: awaited in between. */
export async function strays(P, idx, I, twin, limit, step, rest = () => null) {
  const name = (L, i) => { const a = twin[L[i]], b = twin[L[i + 1]], c = twin[L[i + 2]]; return a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`; };
  const own = new Set(), n = I.length, near = limit * limit, x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) own.add(name(I, i));
  let at = 0;
  for (let j = 0; j < idx.length; j += 3) {
    if (own.has(name(idx, j))) continue;
    await rest();
    x.fromArray(P, idx[j] * 3); y.fromArray(P, idx[j + 1] * 3); z.fromArray(P, idx[j + 2] * 3);
    const m = Math.min(8, Math.max(2, Math.ceil(Math.max(x.distanceTo(y), y.distanceTo(z), z.distanceTo(x)) / step)));
    for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) {
      if ((u === 0) + (v === 0) + (u + v === m) > 1) continue;   // (a corner is a vertex of the surface)
      _p.set(0, 0, 0).addScaledVector(x, u / m).addScaledVector(y, v / m).addScaledVector(z, 1 - (u + v) / m);
      let hit = false;
      for (let k = 0; k < n && !hit; k += 3) {
        const i = (at + k) % n;
        _t.a.fromArray(P, I[i] * 3); _t.b.fromArray(P, I[i + 1] * 3); _t.c.fromArray(P, I[i + 2] * 3);
        if (_t.closestPointToPoint(_p, _q).distanceToSquared(_p) <= near) { hit = true; at = i; }
      }
      if (!hit) return true;
    }
  }
  return false;
}

/** For every vertex the lowest-numbered one of the connected piece it belongs to (`twin`: the vertices sharing a position). */
function pieces(I, twin) {
  const up = Uint32Array.from(twin), root = (v) => { while (up[v] !== v) v = up[v] = up[up[v]]; return v; };
  for (let i = 0; i < I.length; i += 3) for (let k = 1; k < 3; k++) { const a = root(I[i]), b = root(I[i + k]); if (a < b) up[b] = a; else up[a] = b; }
  return up.map((_, v) => root(v));
}

const FEW = 40;      // triangles: a part this simple (an airliner's coloured fin) stays as it is
const KEEP = 0.72;   // a copy with less of the surface than this has lost something seen from afar (a mast, a wing)
const FAR = { view: 1, shadow: 1.5 };   // times the error: no vertex lies farther than this from the copy (the quadric error
                     // is a mean over area: alone it lets go of a winglet, a tailplane or a tow bar whole, metres of outline)
const OVER = 1.5;    // times the error: no point of the copy lies farther than this from the original (a filled-in wing root)
const ROUNDS = 12;
const STINT = 4;     // ms of work between two pauses
/**
 * Copies of `geo` (indexed, Float32 position / normal / colour, not interleaved) that differ from it by at most `errors`
 * metres each (a shadow by one and a half times that), coarser and coarser; one that saves less than a tenth of the
 * triangles of the one before, or loses more than a quarter of the surface, is left out. shadow: only the shape counts (the
 * depth pass reads positions). Otherwise colours and normals count too, and the copy keeps the mean colour: a car whose dark
 * windows are smaller than the error is a little darker all over instead of turning white in the distance. pause: awaited
 * after every few milliseconds of work.
 * @returns {Promise<{ error: number, geo: THREE.BufferGeometry }[]>}
 */
export async function coarser(S, geo, errors, { shadow = false, pause = () => null } = {}) {
  const P = geo.attributes.position.array, C = geo.attributes.color, n = P.length / 3, out = [];
  let I = new Uint32Array(geo.index.array), A = null, last = I.length;
  if (last < FEW * 3) return out;
  const all = surface(P, shadow ? null : C, I);
  if (shadow) { const same = S.generatePositionRemap(P, 3); I = I.map((v) => same[v]); }
  else {
    const N = geo.attributes.normal;
    A = new Float32Array(n * 6);
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { A[v * 6 + c] = C ? C.getComponent(v, c) : 1; A[v * 6 + 3 + c] = N.getComponent(v, c); }
  }
  let since = performance.now();
  const rest = async () => { if (performance.now() - since > STINT) { await pause(); since = performance.now(); } };
  const flags = ['ErrorAbsolute', 'Permissive', 'Prune'];
  const twin = S.generatePositionRemap(P, 3), used = [...new Set(Array.from(I, (v) => twin[v]))], piece = pieces(I, twin);
  if (shadow) A = new Float32Array(n);   // (nothing to weigh; this entry point is the one that takes locked vertices)
  for (const error of errors) {
    const w = error * 4;   // (a colour step of a quarter weighs as much as the error in metres)
    const lock = new Uint8Array(n), whole = new Set();   // (pieces that stay as they are)
    let idx, lost, over, round = 0, loose = I, fixed = [], aim = error;
    do {   // simplify, look what went missing, hold on to its ends, again
      await rest();
      idx = loose;
      if (loose.length) [idx] = S.simplifyWithAttributes(loose, P, 3, A, shadow ? 1 : 6, shadow ? [0] : [w, w, w, 0.05, 0.05, 0.05], lock, 0, aim, flags);
      if (fixed.length) { const a = new Uint32Array(idx.length + fixed.length); a.set(idx); a.set(fixed, idx.length); idx = a; }
      lost = idx.length ? lostVertices(P, used, idx, error * FAR[shadow ? 'shadow' : 'view']) : used.map((v) => [v, Infinity]);
      // Its ends are enough for something that hangs on the rest. A piece of its own (a wheel, a bar) goes in spite of them:
      // it is left out of the simplifying.
      const held = [], hold = new Set(), had = whole.size;
      for (const [v] of lost) {
        if (lock[v]) { whole.add(piece[v]); continue; }
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        if (held.some((h) => Math.hypot(P[h * 3] - x, P[h * 3 + 1] - y, P[h * 3 + 2] - z) < error * 4)) continue;
        held.push(v); hold.add(v);
      }
      for (let k = 0; k < n; k++) if (hold.has(twin[k])) lock[k] = 1;
      if (whole.size > had) {
        const a = [], b = [];
        for (let i = 0; i < I.length; i += 3) (whole.has(piece[I[i]]) ? b : a).push(I[i], I[i + 1], I[i + 2]);
        loose = Uint32Array.from(a); fixed = b;
      }
      over = !lost.length && await strays(P, idx, I, twin, error * OVER, error * 2, rest);
      if (over) aim *= 0.75;   // (which vertex would have kept the gap open is not known: simplify less)
    } while ((lost.length || over) && ++round < ROUNDS);
    const now = surface(P, shadow ? null : C, idx);
    if (lost.length || over || idx.length > last * 0.9 || now.area < all.area * KEEP) continue;
    last = idx.length;
    const g = compact(geo, idx), c = g.attributes.color;
    if (c && !shadow) for (let v = 0; v < c.count; v++) for (let k = 0; k < 3; k++) c.setComponent(v, k, Math.min(1, Math.max(0, c.getComponent(v, k) + all.colour[k] - now.colour[k])));
    out.push({ error, geo: g });
  }
  return out;
}
