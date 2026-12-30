// Coarser copies of a geometry, made in the browser with meshoptimizer's simplifier (MIT, the WebAssembly module three.js
// ships in examples/jsm/libs). It is a download of its own, fetched after the start by the code that wants it; without it
// (no WebAssembly, connection lost) everything is drawn in full, as before.
import * as THREE from 'three';
import { loadCode } from './load-code.js';

let loading = null;
/** The simplifier, or null when this browser cannot run it. A failed download is tried again by the next caller. */
export function loadSimplifier() {
  loading ||= loadCode(() => import('three/addons/libs/meshopt_simplifier.module.js')).then(async ({ MeshoptSimplifier: S }) => {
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

/** The square of the distance from a point to triangle (a, b, c: where its corners begin in P). As THREE.Triangle.closestPointToPoint,
 *  step for step, without its vectors: this is asked millions of times. */
function apart(P, a, b, c, px, py, pz) {
  const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  let x, y, z;
  const d1 = ux * (px - ax) + uy * (py - ay) + uz * (pz - az), d2 = vx * (px - ax) + vy * (py - ay) + vz * (pz - az);
  if (d1 <= 0 && d2 <= 0) { x = ax; y = ay; z = az; } else {
    const d3 = ux * (px - bx) + uy * (py - by) + uz * (pz - bz), d4 = vx * (px - bx) + vy * (py - by) + vz * (pz - bz), vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) { x = bx; y = by; z = bz; } else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); x = ax + ux * t; y = ay + uy * t; z = az + uz * t; } else {
      const d5 = ux * (px - cx) + uy * (py - cy) + uz * (pz - cz), d6 = vx * (px - cx) + vy * (py - cy) + vz * (pz - cz), vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      if (d6 >= 0 && d5 <= d6) { x = cx; y = cy; z = cz; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); x = ax + vx * t; y = ay + vy * t; z = az + vz * t; } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
        const t = (d4 - d3) / (d4 - d3 + (d5 - d6)); x = bx + (cx - bx) * t; y = by + (cy - by) * t; z = bz + (cz - bz) * t;
      } else { const q = 1 / (va + vb + vc), t = vb * q, w = vc * q; x = ax + ux * t + vx * w; y = ay + uy * t + vy * w; z = az + uz * t + vz * w; }
    }
  }
  return (x - px) * (x - px) + (y - py) * (y - py) + (z - pz) * (z - pz);
}

/** The triangles of (P, I) by place: `within(x, y, z)` says whether one lies within `limit` of a point, `nearest(x, y, z)` how far (squared)
 *  the nearest one is. A grid of about as many boxes as triangles, each with all that may lie so near to a point in it (nearly all of an
 *  aircraft is far from any one point: looking at every triangle, the parked models of both maps took an M4 1.3 s in flight; so 0.25 s). */
function byPlace(P, I, limit) {
  const n = I.length / 3, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], box = new Float64Array(n * 6);
  for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) {
    const u = P[I[t * 3] * 3 + c], v = P[I[t * 3 + 1] * 3 + c], w = P[I[t * 3 + 2] * 3 + c], a = Math.min(u, v, w), b = Math.max(u, v, w);
    box[t * 6 + c] = a; box[t * 6 + 3 + c] = b;
    if (a - limit < lo[c]) lo[c] = a - limit;
    if (b + limit > hi[c]) hi[c] = b + limit;
  }
  const size = Math.max(limit, Math.cbrt((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) / Math.max(8, n)), Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 64) || 1;
  const dim = [0, 1, 2].map((c) => Math.max(1, Math.ceil((hi[c] - lo[c]) / size))), [nx, ny, nz] = dim;
  const cell = (v, c) => Math.min(dim[c] - 1, Math.max(0, Math.floor((v - lo[c]) / size)));
  const start = new Uint32Array(nx * ny * nz + 1);
  let list = null;
  for (const count of [true, false]) {
    if (!count) { let sum = 0; for (let k = 0; k < start.length; k++) { const m = start[k]; start[k] = sum; sum += m; } list = new Uint32Array(sum); }
    for (let t = 0; t < n; t++) {
      const o = t * 6, x0 = cell(box[o] - limit, 0), x1 = cell(box[o + 3] + limit, 0), y0 = cell(box[o + 1] - limit, 1), y1 = cell(box[o + 4] + limit, 1), z0 = cell(box[o + 2] - limit, 2), z1 = cell(box[o + 5] + limit, 2);
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = (z * ny + y) * nx + x; if (count) start[k]++; else list[start[k]++] = t; }
    }
  }
  for (let k = start.length - 1; k > 0; k--) start[k] = start[k - 1];   // (the filling moved each start to its end)
  start[0] = 0;
  const near = limit * limit;
  let last = 0;   // (neighbours come one after the other: the triangle that served the last point first)
  const of = (t, x, y, z) => apart(P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3, x, y, z);
  return {
    within(x, y, z) {
      if (!n) return false;
      if (of(last, x, y, z) <= near) return true;
      if (x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2]) return false;
      const k = (cell(z, 2) * ny + cell(y, 1)) * nx + cell(x, 0);
      for (let j = start[k], e = start[k + 1]; j < e; j++) {
        const t = list[j], o = t * 6;
        if (x < box[o] - limit || x > box[o + 3] + limit || y < box[o + 1] - limit || y > box[o + 4] + limit || z < box[o + 2] - limit || z > box[o + 5] + limit) continue;
        if (of(t, x, y, z) <= near) { last = t; return true; }
      }
      return false;
    },
    nearest(x, y, z) {
      let d = n ? of(last, x, y, z) : Infinity;
      for (let t = 0, o = 0; t < n; t++, o += 6) {   // (a triangle whose box is no nearer than the best so far is not looked at)
        const u = Math.max(box[o] - x, 0, x - box[o + 3]), v = Math.max(box[o + 1] - y, 0, y - box[o + 4]), w = Math.max(box[o + 2] - z, 0, z - box[o + 5]);
        if (u * u + v * v + w * w >= d) continue;
        const e = of(t, x, y, z);
        if (e < d) { d = e; last = t; }
      }
      return d;
    },
  };
}

/** Of the vertices `V` of P, those farther than `limit` from the surface (P, I): [[vertex, distance]], the farthest first. */
export function lostVertices(P, V, I, limit) {
  const out = [], at = byPlace(P, I, limit);
  for (const v of V) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    if (!at.within(x, y, z)) out.push([v, Math.sqrt(at.nearest(x, y, z))]);
  }
  return out.sort((a, b) => b[1] - a[1]);
}

/** Does the copy (P, idx) cover space the surface (P, I) leaves empty: a point of it farther than `limit` from there?
 *  Sampled every `step` metres, at most 8 to a side; a triangle of the surface itself needs no look. rest(): a promise when it is time
 *  for a pause, else nothing. place: byPlace(P, I, limit), when it is there already. */
export async function strays(P, idx, I, twin, limit, step, rest = () => null, place = null) {
  const N = P.length / 3, name = (L, i) => { const a = twin[L[i]], b = twin[L[i + 1]], c = twin[L[i + 2]]; return a < b && a < c ? (a * N + b) * N + c : b < c ? (b * N + c) * N + a : (c * N + a) * N + b; };
  const own = new Set(), at = place || byPlace(P, I, limit);
  for (let i = 0; i < I.length; i += 3) own.add(name(I, i));
  for (let j = 0; j < idx.length; j += 3) {
    if (own.has(name(idx, j))) continue;
    const wait = rest();
    if (wait) await wait;
    const a = idx[j] * 3, b = idx[j + 1] * 3, c = idx[j + 2] * 3, side = (p, q) => Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]);
    const m = Math.min(8, Math.max(2, Math.ceil(Math.max(side(a, b), side(b, c), side(c, a)) / step)));
    for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) {
      if ((u === 0) + (v === 0) + (u + v === m) > 1) continue;   // (a corner is a vertex of the surface)
      const p = u / m, q = v / m, r = 1 - (u + v) / m;
      if (!at.within(P[a] * p + P[b] * q + P[c] * r, P[a + 1] * p + P[b + 1] * q + P[c + 1] * r, P[a + 2] * p + P[b + 2] * q + P[c + 2] * r)) return true;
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
const STINT = 2;     // ms of work between two pauses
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
  const rest = () => (performance.now() - since > STINT ? Promise.resolve(pause()).then(() => { since = performance.now(); }) : null);
  const flags = ['ErrorAbsolute', 'Permissive', 'Prune'];
  const twin = S.generatePositionRemap(P, 3), used = [...new Set(Array.from(I, (v) => twin[v]))], piece = pieces(I, twin);
  if (shadow) A = new Float32Array(n);   // (nothing to weigh; this entry point is the one that takes locked vertices)
  for (const error of errors) {
    const w = error * 4;   // (a colour step of a quarter weighs as much as the error in metres)
    const lock = new Uint8Array(n), whole = new Set();   // (pieces that stay as they are)
    let idx, lost, over, round = 0, loose = I, fixed = [], aim = error, place = null;
    do {   // simplify, look what went missing, hold on to its ends, again
      await rest();
      idx = loose;
      if (loose.length) [idx] = S.simplifyWithAttributes(loose, P, 3, A, shadow ? 1 : 6, shadow ? [0] : [w, w, w, 0.05, 0.05, 0.05], lock, 0, aim, flags);
      await rest();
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
      await rest();
      over = !lost.length && await strays(P, idx, I, twin, error * OVER, error * 2, rest, place ||= byPlace(P, I, error * OVER));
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
