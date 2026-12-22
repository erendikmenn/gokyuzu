// Geometry of single buildings in the city tile format (tools/geo/city_patch.mjs puts it into the finished tiles):
// prisms, tapers, slanted tops and beams with the facade atlas' layers, plus their cells in the 4 m obstacle raster.
//
// A building: { id, x, z (its ground anchor, map metres), parts: [{ r: outline [[dx, dz], …] counter-clockwise in x/z,
// o?: holes, z0, z1 (above the anchor's ground), s: atlas layer name, t: [r, g, b] tint, k1?: top scale (taper),
// slant?: how much lower the far end of the top is }], beams?: [{ a, b: [dx, dz, y], w, s, t }] }.
// Levels: 0 everything; 1 outlines to 0.8 m; 2 and 3 (merged far blocks) to 2.5 m, no small parts.
import { ShapeUtils, Vector2 } from 'three';

const FOUNDATION = 5;      // walls go this far below the anchor's ground (sloped streets), L0 / L1
const LOBBY = 6;           // height of the lobby storey
const PARAPET = 1.1;

export const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
const centre = (r) => { let x = 0, z = 0, a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const c = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += c; x += (r[j][0] + r[i][0]) * c; z += (r[j][1] + r[i][1]) * c; } return [x / (3 * a), z / (3 * a)]; };

/** Douglas-Peucker on a closed ring; never below 3 corners. */
export function simplify(ring, tol) {
  if (ring.length <= 4 || !tol) return ring;
  const far = (p, q, i, j) => { const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1e-9; let m = 0, k = -1; for (let n = i + 1; n < j; n++) { const c = ring[n % ring.length], d = l < 1e-6 ? Math.hypot(c[0] - p[0], c[1] - p[1]) : Math.abs((c[0] - p[0]) * dz - (c[1] - p[1]) * dx) / l; if (d > m) { m = d; k = n; } } return [m, k]; };
  const n = ring.length, keep = new Set();
  let a = 0, b = 0, best = -1;   // start from the two corners furthest apart
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]); if (d > best) { best = d; a = i; b = j; } }
  const walk = (i, j) => { const [m, k] = far(ring[i % n], ring[j % n], i, j); if (m > tol) { walk(i, k); keep.add(k % n); walk(k, j); } };
  keep.add(a); keep.add(b); walk(a, b); walk(b, a + n);
  const out = [...keep].sort((p, q) => p - q).map((i) => ring[i]);
  return out.length >= 3 && Math.abs(area(out)) > 1 ? out : ring;
}

export class TileMesh {
  constructor(layers, seed = 0.5) {
    this.layer = Object.fromEntries(layers.map((l) => [l.name, l]));
    this.P = []; this.N = []; this.UV = []; this.L = []; this.C = []; this.I = []; this.seed = seed;
  }
  /** Corners in order (counter-clockwise from outside), uv per corner. */
  poly(pts, uv, style, tint, normal = null) {
    const l = this.layer[style];
    if (!l) throw new Error(`no atlas layer "${style}"`);
    const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = normal || [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1; n = n.map((q) => q / len);
    const first = this.P.length / 3;
    pts.forEach((p, i) => { this.P.push(...p); this.N.push(...n); this.UV.push(...uv[i]); this.L.push(l.index, this.seed); this.C.push(...tint); });
    for (let i = 2; i < pts.length; i++) this.I.push(first, first + i - 1, first + i);
  }
  flat(ring, holes, yAt, style, tint) {   // a roof: triangulated outline, texture in map metres
    const l = this.layer[style], all = [...ring, ...holes.flat()];
    for (const f of ShapeUtils.triangulateShape(ring.map((p) => new Vector2(...p)), holes.map((h) => h.map((p) => new Vector2(...p))))) {
      let [a, b, c] = f.map((i) => all[i]);
      if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) [b, c] = [c, b];
      const q = [a, b, c];
      this.poly(q.map((p) => [p[0], yAt(p), p[1]]), q.map((p) => [p[0] / l.W, p[1] / l.H]), style, tint);
    }
  }
}

/** Add one building to a TileMesh (positions relative to its anchor) for a level of detail. */
export function addBuilding(m, b, level) {
  const tol = [0, 0.8, 2.5, 2.5][level], minArea = [0, 30, 110, 110][level], minTop = [0, 0, 8, 24][level];
  for (const p of b.parts) {
    if (Math.abs(area(p.r)) < minArea || p.z1 < minTop || p.z1 - p.z0 < 0.3) continue;
    prism(m, p, level, simplify(p.r, p.r.length > 8 ? tol : Math.min(tol, 0.8)), level < 2 ? p.o || [] : []);
  }
  for (const q of b.beams || []) if (level === 0 || (level === 1 && q.w >= 1) || (q.w >= 0.9 && q.a[0] === q.b[0] && q.a[1] === q.b[1])) beam(m, q);
  // (one bad number would spoil the whole tile: its attributes share a quantisation range)
  for (const k of ['P', 'N', 'UV', 'L', 'C']) if (!m[k].every(Number.isFinite)) throw new Error(`${b.id}: ${k} is not finite`);
}

function prism(m, p, level, ring, holes) {
  const c = centre(ring), k = p.k1 ?? 1, l = m.layer[p.s];
  const top = (q) => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k];
  // slanted top: highest at one end of the longest side's direction
  let dir = null, lo = 0, span = 1;
  if (p.slant) {
    let best = 0;
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > best) { best = d; dir = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; } }
    const s = ring.map((q) => q[0] * dir[0] + q[1] * dir[1]); lo = Math.min(...s); span = Math.max(...s) - lo;
  }
  const yTop = (q) => (dir ? p.z1 - p.slant * (1 - (q[0] * dir[0] + q[1] * dir[1] - lo) / span) : p.z1);
  const fits = (len, w) => (len > w * 0.8 ? Math.max(1, Math.round((len / w) * 2)) / 2 : len / w);   // whole half-repeats on long walls
  const lobby = level === 0 && p.z0 === 0 && p.z1 > 40 && l.floors > 0;
  const y0 = lobby ? LOBBY : p.z0, vRep = Math.max(0.5, Math.round(((p.z1 - y0) / l.H) * 2) / 2);
  for (const r of [ring, ...holes]) {
    let u = 0;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) continue;
      const u1 = u + fits(len, l.W), A = top(a), B = top(b), ya = yTop(a), yb = yTop(b), v = (y) => ((y - y0) / (p.z1 - y0)) * vRep;
      m.poly([[a[0], y0, a[1]], [A[0], ya, A[1]], [B[0], yb, B[1]], [b[0], y0, b[1]]], [[u, 0], [u, v(ya)], [u1, v(yb)], [u1, 0]], p.s, p.t);
      if (lobby) { const w = m.layer.gf_lobby, q = fits(len, w.W); m.poly([[a[0], 0, a[1]], [a[0], LOBBY, a[1]], [b[0], LOBBY, b[1]], [b[0], 0, b[1]]], [[0, 0], [0, 1], [q, 1], [q, 0]], 'gf_lobby', [0.9, 0.9, 0.9]); }
      if (p.z0 === 0 && level < 2) m.poly([[a[0], -FOUNDATION, a[1]], [a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], -FOUNDATION, b[1]]], [[0, 0], [0, 0.8], [len / 8, 0.8], [len / 8, 0]], 'blank_stucco', [0.6, 0.6, 0.58]);
      u = u1;
    }
  }
  const flatTop = !p.k1 && !p.slant && Math.abs(area(ring)) > 100 && p.s !== 'hvac', drop = level === 0 && flatTop ? PARAPET : 0;
  if (drop) for (const r of [ring, ...holes]) if (r.length <= 40) for (let i = 0; i < r.length; i++) {   // the parapet's inner face
    const a = r[i], b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 0.5) m.poly([[b[0], p.z1 - drop, b[1]], [b[0], p.z1, b[1]], [a[0], p.z1, a[1]], [a[0], p.z1 - drop, a[1]]], [[0, 0], [0, 0.18], [len / 8, 0.18], [len / 8, 0]], 'blank_stucco', p.t.map((q) => q * 0.9));
  }
  const roof = p.slant ? p.s : p.s === 'roof_metal' ? 'roof_metal' : p.s === 'hvac' ? 'roof_metal' : 'roof_gravel';
  m.flat(ring.map(top), holes.map((h) => h.map(top)), (q) => (dir ? yTop(q) : p.z1 - drop), roof, p.slant || p.s === 'roof_metal' ? p.t : [0.78, 0.78, 0.76]);
}

function beam(m, q) {   // square bar between two points ([dx, dz, y])
  const a = [q.a[0], q.a[2], q.a[1]], b = [q.b[0], q.b[2], q.b[1]], d = b.map((v, i) => v - a[i]), len = Math.hypot(...d);
  if (len < 0.05) return;
  const f = d.map((v) => v / len), up = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], h = q.w / 2;
  const cross = (p, r) => [p[1] * r[2] - p[2] * r[1], p[2] * r[0] - p[0] * r[2], p[0] * r[1] - p[1] * r[0]], unit = (p) => { const n = Math.hypot(...p); return p.map((v) => v / n); };
  const s = unit(cross(f, up)), t = cross(s, f), corner = (o, i, j) => o.map((v, k) => v + s[k] * i * h + t[k] * j * h), l = m.layer[q.s];
  for (const [i0, j0, i1, j1] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) {
    m.poly([corner(a, i0, j0), corner(b, i0, j0), corner(b, i1, j1), corner(a, i1, j1)], [[0, 0], [len / l.W, 0], [len / l.W, q.w / l.H], [0, q.w / l.H]], q.s, q.t, [s[0] * (i0 + i1) + t[0] * (j0 + j1), s[1] * (i0 + i1) + t[1] * (j0 + j1), s[2] * (i0 + i1) + t[2] * (j0 + j1)]);
  }
}

/** The building's solids: [{ ring (map metres), top }], lowest first (a raster keeps the tallest per cell). */
export function solidsOf(b) {
  return b.parts.map((p) => ({ ring: p.r.map((q) => [q[0] + b.x, q[1] + b.z]), top: p.z1 })).sort((p, q) => p.top - q.top);
}
