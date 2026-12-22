// Larger shapes for terminals modelled from photographs: whole masses, swept and folded roofs, glazing, columns, turned
// bodies. Same frame as kit.mjs: u along the hall, v across, height up, metres; every material is double-sided.
import { ShapeUtils, Vector2 } from 'three';
import { distance, frontage, mix, range as each } from './kit.mjs';

export const range = (n, f = i => i) => each(n, f);

const GLASS = [6, 4.2];                                    // metres one tile of the curtain wall covers
const paned = m => m === 'fac_glass';
const seamed = m => m.startsWith('roof_') && m !== 'roof_tile' && m !== 'roof_red';

/** Façade panel basis for a wall along u (facing +v or -v) or along v (facing +u or -u). */
export const alongU = (p, u0, u1, v, out) => frontage(p, [u0, v], [u1, v], out);
export const alongV = (p, v0, v1, u, out) => frontage(p, [u, v0], [u, v1], -out);

/** Upright wall from plan point a to b; the top may differ at both ends. */
export function wall(p, mat, a, b, y0, ya, yb = ya) {
  if (Math.max(ya, yb)-y0 < .05 || distance(a, b) < .05) return;
  const l = distance(a, b)/GLASS[0], V = y => -y/GLASS[1];
  p.quad(mat, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], Math.max(yb, y0+.01), b[1]], [a[0], Math.max(ya, y0+.01), a[1]],
    paned(mat) ? [[0, V(y0)], [l, V(y0)], [l, V(yb)], [0, V(ya)]] : undefined);
}

/** Flat roof or floor over any plan. */
export function deck(p, mat, ring, y) {
  for (const t of ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), []))
    p.tri(mat, ...t.map(i => [ring[i][0], y, ring[i][1]]), seamed(mat) ? t.map(i => [ring[i][0]/18, ring[i][1]/18]) : [[0, 0], [1, 0], [1, 1]]);
}

/** A plain body: walls and roof. */
export function mass(p, ring, top, { walls = 'ivory', roof = 'roof_membrane', foot = -2, rim = .7 } = {}) {
  ring.forEach((a, i) => wall(p, typeof walls === 'function' ? walls(i) : walls, a, ring[(i+1)%ring.length], foot, top+rim));
  deck(p, roof, ring, top);
}
export const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** Points of a shallow arch, as [position, height]. */
export const arch = (a, b, y, rise, n = 10) => range(n+1, i => [mix(a, b, i/n), y+rise*(1-(2*i/n-1)**2)]);
export function heightAt(profile, s) {
  for (let i = 1; i < profile.length; i++) {
    const [a, y] = profile[i-1], [b, z] = profile[i];
    if ((a <= s && s <= b) || (b <= s && s <= a)) return a === b ? Math.max(y, z) : mix(y, z, (s-a)/(b-a));
  }
  return s < profile[0][0] === profile[0][0] < profile.at(-1)[0] ? profile[0][1] : profile.at(-1)[1];
}

/** The same profile moved inwards by a thickness. */
export function inset(profile, d) {
  return profile.map((q, i) => {
    const a = profile[Math.max(0, i-1)], b = profile[Math.min(profile.length-1, i+1)], l = distance(a, b), s = Math.sign(profile.at(-1)[0]-profile[0][0]) || 1;
    return [q[0]+(b[1]-a[1])/l*d*s, q[1]-(b[0]-a[0])/l*d*s];
  });
}

/** A skin with one profile [position, height] drawn along the other plan axis from a to b. lengthways: profile across (v), run in u. */
export function sweep(p, mat, profile, a, b, { lengthways = true, thick = 0, edge = mat, under = edge, ribs = 0, rib = 'metal', wide = .5 } = {}) {
  const at = (t, [s, y]) => lengthways ? [t, y, s] : [s, y, t], low = thick ? inset(profile, thick) : null;
  let along = 0;
  for (let i = 1; i < profile.length; i++) {
    const q = profile[i-1], r = profile[i], l = distance(q, r), U = t => t/(paned(mat) ? GLASS[0] : 18), V = x => x/(paned(mat) ? GLASS[1] : 18);
    const uv = lengthways ? [[U(a), V(along)], [U(b), V(along)], [U(b), V(along+l)], [U(a), V(along+l)]] : [[V(along), U(a)], [V(along), U(b)], [V(along+l), U(b)], [V(along+l), U(a)]];
    p.quad(mat, at(a, q), at(b, q), at(b, r), at(a, r), paned(mat) || seamed(mat) ? uv : undefined);
    along += l;
    if (low) {
      p.quad(under, at(a, low[i-1]), at(b, low[i-1]), at(b, low[i]), at(a, low[i]));
      for (const t of [a, b]) p.quad(edge, at(t, low[i-1]), at(t, low[i]), at(t, r), at(t, q));
    }
    for (let k = 0; k < ribs; k++) {
      const t = mix(a, b, (k+.5)/ribs), up = ([s, y]) => [s, y+.16];
      p.quad(rib, at(t-wide/2, up(q)), at(t+wide/2, up(q)), at(t+wide/2, up(r)), at(t-wide/2, up(r)));
    }
  }
  if (low) for (const i of [0, profile.length-1]) p.quad(edge, at(a, low[i]), at(b, low[i]), at(b, profile[i]), at(a, profile[i]));
}

/** Upright glazing under a profile, at one place of the run, with uprights every `step` metres. */
export function fill(p, mat, profile, t, base, { lengthways = true, from = -Infinity, to = Infinity, step = 0, post = 'white', out = 0, wide = .3 } = {}) {
  const P = lengthways ? s => [t, s] : s => [s, t];
  for (let i = 1; i < profile.length; i++) {
    const [s0, s1] = [profile[i-1][0], profile[i][0]].map(s => Math.min(to, Math.max(from, s)));
    if (Math.abs(s1-s0) > .02) wall(p, mat, P(s0), P(s1), base, heightAt(profile, s0), heightAt(profile, s1));
  }
  if (!step) return;
  const lo = Math.max(from, Math.min(...profile.map(q => q[0]))), hi = Math.min(to, Math.max(...profile.map(q => q[0]))), n = Math.max(1, Math.round((hi-lo)/step));
  for (let i = 0; i <= n; i++) {
    const s = mix(lo+wide/2, hi-wide/2, i/n), y = heightAt(profile, s), Q = (x, h) => lengthways ? [t+out, h, x] : [x, h, t+out];
    if (y-base > 1) p.quad(post, Q(s-wide/2, base), Q(s+wide/2, base), Q(s+wide/2, y), Q(s-wide/2, y));
  }
}

/** Curtain wall on a façade basis: glass, a sill, and cast uprights if wanted. */
export function glaze(w, y0, y1, { out = .3, from = 0, to = w.length, pitch = 0, fin = 'white', wide = .35, deep = .6 } = {}) {
  const l = to-from, V = y => -y/GLASS[1];
  w.plane('fac_glass', from, to, y0, y1, out, [[0, V(y0)], [l/GLASS[0], V(y0)], [l/GLASS[0], V(y1)], [0, V(y1)]]);
  if (pitch) uprights(w, fin, y0, y1, { out, from, to, pitch, wide, deep });
}
export function uprights(w, mat, y0, y1, { out = 0, from = 0, to = w.length, pitch = 6, wide = .4, deep = .6 } = {}) {
  const n = Math.max(1, Math.round((to-from-wide)/pitch));
  for (let i = 0; i <= n; i++) w.block(mat, mix(from+wide/2, to-wide/2, i/n), (y0+y1)/2, out+deep/2, wide, y1-y0, deep, 'xXzZ');
}

/** Bullnose along a façade: a round eave of radius r. */
export function tube(w, mat, y, out, r, { from = 0, to = w.length, n = 8 } = {}) {
  const P = (s, i) => { const a = -Math.PI*.5+Math.PI*1.15*i/n; return w.point(s, y+r*Math.sin(a), out+r*Math.cos(a)); };
  for (let i = 0; i < n; i++) w.part.quad(mat, P(from, i), P(to, i), P(to, i+1), P(from, i+1));
}

export const strut = (p, mat, a, b, w = .5, d = w) => p.beam(mat, a, b, w, d, 'yYzZ');

/** Turned body: rings of [height, radius, material of the band above]. */
export function lathe(p, mat, rings, { n = 16, at = [0, 0], turn = 0 } = {}) {
  const P = (k, i) => { const a = 2*Math.PI*(i+turn)/n; return [at[0]+rings[k][1]*Math.cos(a), rings[k][0], at[1]+rings[k][1]*Math.sin(a)]; };
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < n; i++) {
    const m = rings[k-1][2] || mat, q = [P(k-1, i), P(k-1, i+1), P(k, i+1), P(k, i)];
    if (rings[k][1] < .02) p.tri(m, q[0], q[1], q[2]);
    else if (rings[k-1][1] < .02) p.tri(m, q[1], q[2], q[3]);
    else p.quad(m, ...q);
  }
}

/** Two families of crossing strips on a turned body. */
export function lattice(p, mat, rings, { n = 20, twist = 1.6, wide = .34 } = {}) {
  const m = rings.length-1;
  for (const sign of [-1, 1]) for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const P = (j, side) => { const a = 2*Math.PI*i/n+sign*twist*j/m, r = rings[j][1]; return [r*Math.cos(a)-Math.sin(a)*side*wide/2, rings[j][0], r*Math.sin(a)+Math.cos(a)*side*wide/2]; };
    p.quad(mat, P(k, -1), P(k, 1), P(k+1, 1), P(k+1, -1));
  }
}

/** Hipped roof with a wide eave over a rectangle; the ridge follows u. */
export function hip(p, [u0, u1, v0, v1], y, rise, { mat = 'roof_tile', eave = 3, soffit = 'timber', left = true, right = true } = {}) {
  const a = u0-(left ? eave : 0), b = u1+(right ? eave : 0), c = v0-eave, d = v1+eave, m = (c+d)/2, run = Math.min((d-c)/2, (b-a)*.3);
  const r0 = [a+(left ? run : 0), y+rise, m], r1 = [b-(right ? run : 0), y+rise, m], A = [a, y, c], B = [b, y, c], C = [b, y, d], D = [a, y, d];
  p.quad(mat, A, B, r1, r0); p.quad(mat, C, D, r0, r1);
  p.tri(mat, D, A, r0); p.tri(mat, B, C, r1);
  p.quad(soffit, [a, y-.5, c], [b, y-.5, c], [b, y-.5, d], [a, y-.5, d]);
  const q = [A, B, C, D];
  q.forEach((s, i) => { const t = q[(i+1)%4]; p.quad(soffit, [s[0], y-.5, s[2]], [t[0], y-.5, t[2]], t, s); });
  return { slope: v => y+rise*(1-Math.abs(v-m)/((d-c)/2)), ridge: [r0[0], r1[0]] };
}
