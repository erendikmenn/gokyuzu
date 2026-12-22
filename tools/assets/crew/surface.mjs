// A closed surface from a distance function: surface nets, reduction to a triangle budget, and cuts along a line, so that
// two colours meet in a sharp edge although colour is stored per vertex. Offline only (crew kit).
import { MeshoptSimplifier } from 'meshoptimizer';

export const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => add(a, sub(b, a), t);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Smooth minimum: two bodies grow together over the width k. */
export function blend(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * .25;
}

/** Distance to a limb: a segment with a radius at each end. */
export function limb(p, { a, b, ra, rb }) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}

export function gradient(field, p, e = .0007) {
  return unit([field([p[0] + e, p[1], p[2]]) - field([p[0] - e, p[1], p[2]]),
    field([p[0], p[1] + e, p[2]]) - field([p[0], p[1] - e, p[2]]),
    field([p[0], p[1], p[2] + e]) - field([p[0], p[1], p[2] - e])]);
}

/** Zero set of `field` inside the box lo..hi: { points: [[x,y,z]…], index: [a,b,c,…] }, counter-clockwise from outside. */
export function extract(field, lo, hi, step) {
  const [nx, ny, nz] = lo.map((v, k) => Math.ceil((hi[k] - v) / step) + 1);
  const at = (i, j, k) => i + nx * (j + ny * k), value = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    value[at(i, j, k)] = field([lo[0] + i * step, lo[1] + j * step, lo[2] + k * step]);
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), points = [], index = [], edges = [];
  const corner = [0, 1, 2, 3, 4, 5, 6, 7].map(c => [c & 1, (c >> 1) & 1, c >> 2]);
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) edges.push([a, a | bit]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = corner.map(([x, y, z]) => value[at(i + x, j + y, k + z)]);
    const inside = v.filter(x => x < 0).length;
    if (!inside || inside === 8) continue;
    let s = [0, 0, 0], m = 0;
    for (const [a, b] of edges) if ((v[a] < 0) !== (v[b] < 0)) { s = add(s, lerp(corner[a], corner[b], v[a] / (v[a] - v[b]))); m++; }
    let p = [i, j, k].map((c, q) => lo[q] + (c + s[q] / m) * step);
    for (let r = 0; r < 2; r++) p = add(p, gradient(field, p), -.8 * field(p));
    cell[at(i, j, k)] = points.push(p) - 1;
  }
  const quad = (a, b, c, d, flip) => index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = value[at(i, j, k)] < 0;
    if (v !== value[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !v);
    if (v !== value[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !v);
    if (v !== value[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !v);
  }
  return { points, index };
}

/** Fewer triangles, creases kept (the normals count in the error). */
export async function reduce({ points, index }, field, triangles) {
  await MeshoptSimplifier.ready;
  const normals = new Float32Array(points.flatMap(p => gradient(field, p)));
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index), new Float32Array(points.flat()), 3,
    normals, 3, [.16, .16, .16], null, triangles * 3, 1);
  const map = new Map(), out = [];
  return { index: Array.from(kept, i => { if (!map.has(i)) map.set(i, out.push(points[i]) - 1); return map.get(i); }), points: out };
}

/**
 * Splits the triangles along the zero line of `line`. `zone` (per point) tells the sides apart; the points on the line
 * exist once for each side and are marked in `edge`. Zones of an earlier cut are kept: zone = 2 × earlier + side.
 */
export function cut({ points, index, zone, edge }, line, onto = p => p) {
  points = points.map(p => [...p]);
  const old = zone || points.map(() => 0), value = points.map(line), moved = new Set();
  const zero = (a, b) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) { const t = (lo + hi) / 2; if ((line(lerp(points[a], points[b], t)) < 0) === (value[a] < 0)) lo = t; else hi = t; }
    return (lo + hi) / 2;
  };
  // a crossing next to a corner takes the corner along: no slivers
  if (!zone) for (let e = 0; e < index.length; e++) {
    const a = index[e], b = index[e - e % 3 + (e + 1) % 3];
    if (!(value[a] * value[b] < 0)) continue;
    const t = zero(a, b), near = t < .2 ? a : t > .8 ? b : -1;
    if (near < 0 || moved.has(near)) continue;
    points[near] = onto(lerp(points[a], points[b], t)); value[near] = 0; moved.add(near);
  }
  const out = { points: [], index: [], zone: [], edge: [] }, seen = new Map(), mid = new Map();
  const emit = ({ key, p, v }, z) => {
    const id = key + '/' + z;
    if (!seen.has(id)) { seen.set(id, out.points.push(p) - 1); out.zone.push(z); out.edge.push(v === 0 || !!edge?.[key]); }
    out.index.push(seen.get(id));
  };
  const split = (a, b) => {
    const key = a < b ? a + ':' + b : b + ':' + a;
    if (!mid.has(key)) mid.set(key, onto(lerp(points[a], points[b], zero(a, b))));
    return { key, p: mid.get(key), v: 0 };
  };
  for (let i = 0; i < index.length; i += 3) {
    const tri = [index[i], index[i + 1], index[i + 2]], z = 2 * old[tri[0]], flat = tri.every(v => value[v] === 0);
    for (const side of flat ? [0] : [0, 1]) {
      const poly = [];
      for (let k = 0; k < 3; k++) {
        const a = tri[k], b = tri[(k + 1) % 3];
        if (side ? value[a] >= 0 : value[a] <= 0) poly.push({ key: String(a), p: points[a], v: value[a] });
        if (value[a] * value[b] < 0) poly.push(split(a, b));
      }
      if (poly.length < 3 || (!flat && poly.every(q => q.v === 0))) continue;
      for (let k = 2; k < poly.length; k++) for (const q of [poly[0], poly[k - 1], poly[k]]) emit(q, z + side);
    }
  }
  return out;
}
