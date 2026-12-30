// Fits airport pavement and paint to the terrain mesh: a pavement triangle is flat between its corners, the ground is
// not, so where a bump (or a dip) of the 2 m terrain grid lies inside a large triangle the terrain came up through the
// taxiway as a grey patch. Only the triangles that miss the ground by more than the layer offsets allow are split, at
// their longest edge together with the neighbour across it (Rivara), so there are no T-junctions and no new gaps.
// Heights stay out of the file: src/world-sf/airports_ground.js drapes every vertex at run time as before.
//   node tools/geo/airport_refine.mjs --map sf --src data/sf/cache/apt_orig [--icao ksfo,koak] [--apply]
//   node tools/geo/airport_refine.mjs --map ist --src data/ist/cache/apt_orig --icao ltfm,ltfj,ltba [--apply]
// Add --legacy-kngz only for the old Alameda layout with two fences (airport-kngz.mjs).
// Always starts from the untouched files in --src (<icao>.bin/.json as airports_build.py wrote them): repeatable.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WB, parseHeightFile, decodeTile, heightFileOf } from '../../src/world-sf/terrain-heights.js';
import { sampleNode } from '../../src/world-sf/terrain-sampler.js';

const TYPES = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, u8: Uint8Array, i16: Int16Array };
/** Layer offsets of airports_ground.js LAYERS (m above the terrain). */
export const OFF = { shoulder: 0.03, apron: 0.05, taxiway: 0.05, pad: 0.06, blast: 0.06, runway: 0.07, marks: 0.09 };
const CLEAR = 0.01;      // m the surface keeps above what lies under it
// dip: m the pavement may bridge a dip (more would swallow the paint, which follows the ground); edge: m, triangles as
// small as the terrain's own quads are left alone. hang: m the paint may hang over the ground between its corners.
export const FIT = { dip: 0.03, edge: 2.5, hang: 0.1 };

/** Finest terrain surface of a map: (x, z) -> height, read from the published height files. */
export function terrainSurface(dir) {
  const at = tileReader(dir);
  return (x, z) => sampleNode(at(x, z), x, z);
}

/** (x, z) -> is it water on the finest tiles (nearest sample)? */
export function waterMask(dir) {
  const at = tileReader(dir);
  return (x, z) => {
    const n = at(x, z), d = n.size / 64, k = (Math.round((z - n.z0) / d) + 1) * 67 + Math.round((x - n.x0) / d) + 1;
    return (n.wbits[k >> 3] >> (7 - (k & 7)) & 1) === 1;
  };
}

function tileReader(dir) {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const have = new Set(idx.nodes.map((n) => `${n[0]}/${n[1]}/${n[2]}`));
  const nodes = new Map(), files = new Map();
  const load = (L, i, j) => {
    const f = heightFileOf(idx.heightFiles, L, i, j);
    if (!files.has(f.path)) {
      const b = zlib.inflateSync(fs.readFileSync(path.join(dir, f.path)));
      const u = new Uint8Array(b);
      files.set(f.path, { u, tiles: parseHeightFile(u.buffer) });
    }
    const F = files.get(f.path), rec = decodeTile(F.u, F.tiles.get(f.key)), dv = new DataView(rec), size = idx.rootSize / 2 ** L;
    return { L, size, x0: idx.rootMinX + i * size, z0: idx.rootMinZ + j * size, hBase: dv.getFloat32(0, true), hScale: dv.getFloat32(4, true), heights: new Uint16Array(rec, 8, 67 * 67), wbits: new Uint8Array(rec, 8 + 67 * 67 * 2, WB) };
  };
  return (x, z) => {
    let L = 10, i = 0, j = 0;
    for (; L > 0; L--) {
      const s = idx.rootSize / 2 ** L;
      i = Math.floor((x - idx.rootMinX) / s); j = Math.floor((z - idx.rootMinZ) / s);
      if (have.has(`${L}/${i}/${j}`)) break;
    }
    const k = `${L}/${i}/${j}`;
    let n = nodes.get(k);
    if (!n) nodes.set(k, n = load(L, i, j));
    return n;
  };
}

/** Points where a flat triangle can miss a surface made of `step` m quads: grid points inside, points along the edges. */
export function samplePoints(a, b, c, step, visit) {
  for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (step / 2)));
    for (let k = 0; k < n; k++) visit(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n);
  }
  const x0 = Math.ceil(Math.min(a[0], b[0], c[0]) / step), x1 = Math.floor(Math.max(a[0], b[0], c[0]) / step);
  const z0 = Math.ceil(Math.min(a[1], b[1], c[1]) / step), z1 = Math.floor(Math.max(a[1], b[1], c[1]) / step);
  const side = (p, q, x, z) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const x = i * step, z = j * step, u = side(a, b, x, z), v = side(b, c, x, z), w = side(c, a, x, z);
    if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) visit(x, z);
  }
}

/**
 * Split triangles until none is `bad`. verts: [[x, z, ...attributes]], tris: [[i, j, k]] (corner order kept).
 * bad(a, b, c) looks at three vertices. Neighbours are found by position, so surfaces with doubled vertices stay closed.
 */
export function refine(verts, tris, bad, minEdge = FIT.edge) {
  const V = verts.map((v) => v.slice()), T = tris.map((t) => t.slice()), key = (i) => `${Math.round(V[i][0] * 1000)},${Math.round(V[i][1] * 1000)}`;
  const K = V.map((_, i) => key(i)), ek = (i, j) => (K[i] < K[j] ? K[i] + '|' + K[j] : K[j] + '|' + K[i]);
  const edges = new Map(), mids = new Map();
  const link = (t) => { const q = T[t]; for (let e = 0; e < 3; e++) { const k = ek(q[e], q[(e + 1) % 3]); if (!edges.has(k)) edges.set(k, new Set()); edges.get(k).add(t); } };
  const unlink = (t) => { const q = T[t]; for (let e = 0; e < 3; e++) edges.get(ek(q[e], q[(e + 1) % 3])).delete(t); };
  const len = (i, j) => Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1]);
  // the longest edge; equal lengths: by key, so both sides of an edge agree
  const longest = (t) => { const q = T[t]; let b = 0, bl = -1, bk = ''; for (let e = 0; e < 3; e++) { const l = len(q[e], q[(e + 1) % 3]), k = ek(q[e], q[(e + 1) % 3]); if (l > bl + 1e-6 || (Math.abs(l - bl) <= 1e-6 && k > bk)) { b = e; bl = l; bk = k; } } return { e: b, l: bl, k: bk }; };
  const mid = (i, j) => { const k = i < j ? `${i}_${j}` : `${j}_${i}`; if (!mids.has(k)) { mids.set(k, V.length); V.push(V[i].map((v, w) => (v + V[j][w]) / 2)); K.push(key(V.length - 1)); } return mids.get(k); };
  const queue = [];
  const split = (t, k) => {
    const q = T[t]; let e = 0; while (ek(q[e], q[(e + 1) % 3]) !== k) e++;
    const a = q[e], b = q[(e + 1) % 3], c = q[(e + 2) % 3], m = mid(a, b);
    unlink(t); T[t] = [a, m, c]; T.push([m, b, c]); link(t); link(T.length - 1); queue.push(t, T.length - 1);
  };
  for (let t = 0; t < T.length; t++) { link(t); queue.push(t); }
  while (queue.length) {
    const t = queue.pop();
    if (longest(t).l <= minEdge || !bad(V[T[t][0]], V[T[t][1]], V[T[t][2]])) continue;
    const before = T[t].join();
    for (let guard = 0; guard < 200 && T[t].join() === before; guard++) {
      let cur = t, g = longest(t);   // walk to the pair of triangles that share their longest edge
      for (let hop = 0; hop < 200; hop++) {
        const nb = [...edges.get(g.k)].find((n) => n !== cur && longest(n).k !== g.k);
        if (nb === undefined) break;
        cur = nb; g = longest(nb);
      }
      for (const n of [...edges.get(g.k)]) split(n, g.k);
    }
  }
  return { verts: V, tris: T };
}

/** Height field of triangles: at(x, z) = the highest surface there, -Infinity outside. */
export function surfaceIndex(cell = 16) {
  const grid = new Map();
  return {
    add(a, b, c, ya, yb, yc) {
      const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(d) < 1e-6) return;
      const t = [a[0], a[1], b[0], b[1], c[0], c[1], ya, yb, yc, d];
      for (let i = Math.floor(Math.min(a[0], b[0], c[0]) / cell); i <= Math.floor(Math.max(a[0], b[0], c[0]) / cell); i++)
        for (let j = Math.floor(Math.min(a[1], b[1], c[1]) / cell); j <= Math.floor(Math.max(a[1], b[1], c[1]) / cell); j++) { const k = i * 65536 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
    },
    at(x, z) {
      let y = -Infinity;
      for (const t of grid.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) {
        const u = ((x - t[0]) * (t[5] - t[1]) - (t[4] - t[0]) * (z - t[1])) / t[9], v = ((t[2] - t[0]) * (z - t[1]) - (x - t[0]) * (t[3] - t[1])) / t[9];
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) y = Math.max(y, t[6] * (1 - u - v) + t[7] * u + t[8] * v);
      }
      return y;
    },
  };
}

const plane = (a, b, c, ya, yb, yc) => {
  const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  return Math.abs(d) < 1e-6 ? null : (x, z) => { const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (z - a[1])) / d, v = ((b[0] - a[0]) * (z - a[1]) - (x - a[0]) * (b[1] - a[1])) / d; return ya * (1 - u - v) + yb * u + yc * v; };
};

/** The arrays of one airport ({name: typed array}), refined against ground(x, z) (local coordinates). */
export function refineAirport(A, ground, { fit = FIT, log = () => {} } = {}) {
  const out = { ...A }, top = surfaceIndex();
  const H = (v) => ground(v[0], v[1]);
  const run = (name, p, i, attrs, bad) => {
    const n = p.length / 2, verts = [], tris = [];
    for (let k = 0; k < n; k++) verts.push([p[2 * k], p[2 * k + 1], ...attrs.flatMap(([a, w]) => Array.from(a.subarray(w * k, w * k + w)))]);
    for (let k = 0; k < i.length; k += 3) tris.push([i[k], i[k + 1], i[k + 2]]);
    const r = refine(verts, tris, bad, fit.edge);
    log(name, tris.length, '->', r.tris.length);
    const P = new Float32Array(r.verts.length * 2), I = new (r.verts.length > 65535 ? Uint32Array : Uint16Array)(r.tris.length * 3);
    r.verts.forEach((v, k) => { P[2 * k] = v[0]; P[2 * k + 1] = v[1]; });
    r.tris.forEach((t, k) => I.set(t, 3 * k));
    let o = 2; const B = attrs.map(([a, w]) => { const b = new a.constructor(r.verts.length * w); r.verts.forEach((v, k) => { for (let c = 0; c < w; c++) b[w * k + c] = a instanceof Float32Array ? v[o + c] : Math.round(v[o + c]); }); o += w; return b; });
    return { P, I, B, r };
  };
  for (const s of ['shoulder', 'apron', 'taxiway', 'pad', 'blast', 'runway']) {
    if (!A[`surf.${s}.p`]) continue;
    const off = OFF[s];
    const bad = (a, b, c) => {
      const f = plane(a, b, c, H(a), H(b), H(c)); let hit = false;
      if (f) samplePoints(a, b, c, 2, (x, z) => { if (!hit) { const d = ground(x, z) - f(x, z); hit = d > off - CLEAR || d < -fit.dip; } });
      return hit;
    };
    const e = A[`surf.${s}.e`], { P, I, B, r } = run(s, A[`surf.${s}.p`], A[`surf.${s}.i`], e ? [[e, 4]] : [], bad);
    out[`surf.${s}.p`] = P; out[`surf.${s}.i`] = I; if (e) out[`surf.${s}.e`] = B[0];
    for (const [i, j, k] of r.tris) { const [a, b, c] = [r.verts[i], r.verts[j], r.verts[k]]; top.add(a, b, c, H(a) + off, H(b) + off, H(c) + off); }
  }
  if (A['marks.p']) {
    const off = OFF.marks;
    // Paint over a dip: a long triangle bridges it, and a sliver without area in plan (the outlines are full of them)
    // stands on the ground with its middle corner only and is seen from the side as a yellow wall. Hence edge by edge.
    const hangs = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l), ya = H(a), yb = H(b);
      if (l > fit.edge) for (let k = 1; k < n; k++) { const t = k / n; if (ya + (yb - ya) * t - ground(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) > fit.hang) return true; }
      return false;
    };
    const bad = (a, b, c) => {
      const f = plane(a, b, c, H(a), H(b), H(c)); let hit = false;
      if (f) samplePoints(a, b, c, 2, (x, z) => { if (!hit) hit = f(x, z) + off < Math.max(ground(x, z), top.at(x, z)) + CLEAR / 2; });
      return hit || hangs(a, b) || hangs(b, c) || hangs(c, a);
    };
    const q = A['marks.e16'] ? 'marks.e16' : 'marks.e', { P, I, B } = run('marks', A['marks.p'], A['marks.i'], [[A['marks.c'], 1], [A[q], 4]], bad);
    out['marks.p'] = P; out['marks.i'] = I; out['marks.c'] = B[0]; out[q] = B[1];
  }
  return out;
}

/** <icao>.bin bytes and the `arrays` table for its json (every array 4-byte aligned). */
export function packArrays(A) {
  const table = {}, parts = []; let off = 0;
  for (const [k, a] of Object.entries(A)) {
    table[k] = [off, a.length, Object.keys(TYPES).find((t) => a instanceof TYPES[t])];
    const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length & 3)) & 3;
    parts.push(b, Buffer.alloc(pad)); off += b.length + pad;
  }
  return { table, bin: Buffer.concat(parts) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const root = fileURLToPath(new URL('../../', import.meta.url)), map = arg('--map', 'sf'), dir = path.join(root, 'assets', map), src = path.resolve(root, arg('--src', `data/${map}/cache/apt_orig`));
  const surface = terrainSurface(path.join(dir, 'terrain'));
  for (const id of arg('--icao', 'ksfo,koak,kngz').split(',')) {
    const meta = JSON.parse(fs.readFileSync(path.join(src, `${id}.json`), 'utf8')), raw = fs.readFileSync(path.join(src, `${id}.bin`)), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), A = {};
    for (const [k, [off, n, t]] of Object.entries(meta.arrays)) A[k] = new TYPES[t](buf, off, n);
    const [ox, oz] = meta.origin;
    const fence = map === 'sf' && id === 'kngz' && process.argv.includes('--legacy-kngz')
      ? (await import('./airport-kngz.mjs')).repairAlameda(meta, A) : null;
    // At Alameda the grade changes sharply at the dike and beside the apron.
    // Allow one more split there even on triangles the size of a terrain cell.
    const fit = fence ? { ...FIT, edge: 1 } : FIT;
    const { table, bin } = packArrays(refineAirport(A, (x, z) => surface(x + ox, z + oz), { fit, log: (...m) => console.log(id, ...m) }));
    console.log(id, 'bytes', raw.length, '->', bin.length);
    if (!process.argv.includes('--apply')) continue;
    const layout = JSON.parse(fs.readFileSync(path.join(dir, 'airports', `${id}.json`), 'utf8'));
    if (fence) layout.fence = fence;
    const json = JSON.stringify({ ...layout, arrays: table });
    for (const [f, data] of [[`${id}.bin`, bin], [`${id}.json`, json]]) { const p = path.join(dir, 'airports', f); fs.writeFileSync(p + '.tmp', data); fs.renameSync(p + '.tmp', p); }
  }
}
