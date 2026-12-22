// The hull, canopy, intakes and flying surfaces. The key points were measured on seven public
// photographs of the first and second flight (README, "Measurements"); the curves between them
// are our own. Metres, +Y up, nose -Z, wheels on the ground at y = -2.35.
import * as THREE from 'three';
import { mix } from '../lib/airframe.mjs';
import { bodyUV, plain, uv } from './skin.mjs';

export const sides = [-1, 1];
const sideName = s => s > 0 ? 'R' : 'L';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = v => Math.min(1, Math.max(0, v));
const ease = v => { const t = clamp(v); return t * t * (3 - 2 * t); };

// Nonuniform monotone Hermite interpolation through the silhouette landmarks.
// Zero tangents at local extrema keep tight shoulders from overshooting.
function curve(keys) {
  const dif = (a, b) => (b[1] - a[1]) / (b[0] - a[0]);
  const slopes = keys.map((k, i) => {
    const a = i ? dif(keys[i - 1], k) : dif(k, keys[1]);
    const b = i < keys.length - 1 ? dif(k, keys[i + 1]) : a;
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  return x => {
    let i = 0;
    while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
    const span = keys[i + 1][0] - keys[i][0];
    const t = clamp((x - keys[i][0]) / span);
    return lerp(keys[i][1], keys[i + 1][1], ease(t))
      + t * (1 - t) * span * ((1 - t) * slopes[i] - t * slopes[i + 1]);
  };
}

// Runs straight from key to key, for the edges that have real corners.
const straight = keys => x => {
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
  return lerp(keys[i][1], keys[i + 1][1], clamp((x - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
};

// The nose crease becomes the strake at `split`; the strake turns aft at `elbow`.
export const split = -7.05, elbow = -5.77;
export const hullEnd = 5.2;
const noseWidth = curve([[-11.5, .009], [-10.85, .21], [-9.9, .505], [-9.24, .665], [-8.5, .8], [-7.7, .895], [split, .955]]);
const aftWidth = straight([[split, .955], [elbow, 2.07], [-3.45, 2.4], [-1.2, 2.66], [1.5, 2.72], [4, 2.76], [7.2, 2.85]]);
export const width = z => z < split ? noseWidth(z) : aftWidth(z);
const noseChine = curve([[-11.5, -.08], [-10.85, -.045], [-9.9, .018], [-9.24, .055], [-8.5, .09], [-7.7, .122], [split, .14]]);
const aftChine = straight([[split, .14], [elbow, -.1], [-3.45, -.03], [-1.2, .045], [4, .02], [7.2, 0]]);
export const chine = z => z < split ? noseChine(z) : aftChine(z);
export const crown = curve([[-11.5, -.072], [-10.7, .155], [-9.95, .31], [-9.1, .445], [-8.8, .515], [-8.53, .635], [-8.2, .81],
  [-7.82, 1.045], [-7.39, 1.28], [-7.1, 1.395], [-6.82, 1.46], [-6.45, 1.485], [-6, 1.455], [-5.3, 1.37], [-4.45, 1.265],
  [-3.5, 1.11], [-2.26, .91], [-1.12, .8], [.5, .69], [2.1, .63], [4, .56], [5.4, .46], [6.35, .34], [7.6, .26]]);
export const keel = curve([[-11.5, -.091], [-10.7, -.4], [-10, -.62], [-9.45, -.755], [-8.93, -.86], [-8.2, -.945], [-7.46, -.99],
  [split, -.978], [-6.6, -.93], [-5.9, -.915], [-3.85, -.93], [-1.5, -.95], [.7, -.98], [2.45, -1], [4.2, -.945], [5.36, -.835], [6.35, -.66]]);
// Upper section: a slab with rounded shoulders that carries the wing, and the cabin's hump on it.
const slab = curve([[-11.5, .001], [-9.2, .13], [-7.87, .27], [split, .32], [elbow, .5], [-3.7, .6], [-2, .64], [.5, .68], [3, .62], [hullEnd, .56]]);
const shoulder = curve([[-11.5, 1.2], [-7.1, 1.22], [elbow, 1.5], [-3.7, 2.1], [-1, 3], [2, 4.6], [4.2, 4.6], [hullEnd, 4.2]]);
const hump = curve([[-11.5, .5], [-8.6, .7], [-7.87, .76], [-7.2, .92], [-6, .97], [-4.6, 1.15], [-2, 1.7], [.5, 2.2]]);
const nacelle = curve([[1, 0], [3, .05], [hullEnd, .09]]);
export const engine = { x: 1.05, y: -.12 };
const lobe = (x, top) => Math.exp(-(((x - engine.x - .03) / (top ? .45 : .42)) ** 2));
// 1 - r ** k has a crease on the centre line while k < 2: a parabola of the same slope rounds the first quarter.
function rounded(r, k) {
  if (k >= 2) return 1 - r ** k;
  const a = .25, foot = a ** k * (1 - k / 2);
  return (1 - (r < a ? foot + k / 2 * a ** (k - 2) * r * r : r ** k)) / (1 - foot);
}
function top(z, x) {
  const e = chine(z), w = width(z), h = crown(z) - e, r = Math.min(1, x / w);
  const s = Math.min(slab(z), h), q = Math.min(1, x / hump(z));
  const composite = s * rounded(r, shoulder(z)) + (h - s) * (1 - q ** 3.3) ** 2.6;
  const round = h * rounded(r, 1.9) ** 1.2;
  return e + lerp(round, composite, ease((z + 9.7) / 1.5)) + (z > 1 ? nacelle(z) * lobe(x, true) * (1 - r ** 6) : 0);
}

// Lower section: the strake's underside, the slanted side and the flat belly, as a rounded polyline.
const facet = [curve([[-6.2, .06], [elbow, .24], [-3.5, .34], [-1, .42], [2, .55], [4, .75], [hullEnd, .92]]),
  curve([[-6.2, .2], [elbow, .2], [-3.5, .26], [-1, .26], [2, .22], [4, .18], [hullEnd, .14]])];
const floor = curve([[-6.1, 1.46], [-3, 1.55], [0, 1.62], [3, 1.62], [5, 1.58], [hullEnd, 1.42]]);
const softness = curve([[-11.5, .3], [-9, .2], [split, .07], [2, .07], [hullEnd, .14]]);
function polyline(z, fore = z < split) {
  const w = fore ? noseWidth(Math.min(z, split)) : width(z), e = fore ? noseChine(Math.min(z, split)) : chine(z), k = keel(z);
  if (fore) {
    const c = [w * lerp(.66, .6, ease((z + 10) / 3)), lerp(e, k, .955)];
    return [[0, [0, k]], [.42, c], [.8, [lerp(c[0], w, .55), lerp(c[1], e, .52)]], [1, [w, e]]];
  }
  const rise = z > 3 ? .24 * ease((z - 3) / 2.7) : 0;      // the belly between the engines
  return [[0, [0, k + rise]], [.54, [floor(z), k + .035 + .06 * ease((z - 3) / 3)]],
    [.86, [w - facet[0](z), e - facet[1](z)]], [1, [w, e]]];
}
function under(z, t, fore) {
  const line = polyline(z, fore), d = Math.min(softness(z), 1 - t), n = d > 1e-6 ? 9 : 1;
  const out = [0, 0];
  for (let i = 0; i < n; i++) {
    const s = n > 1 ? t + d * (i / 4 - 1) : t, a = Math.abs(s);
    let j = 0;
    while (j < 2 && a > line[j + 1][0]) j++;
    const p = mix(line[j][1], line[j + 1][1], (a - line[j][0]) / (line[j + 1][0] - line[j][0]));
    out[0] += (s < 0 ? -p[0] : p[0]) / n;
    out[1] += p[1] / n;
  }
  if (z > 3) out[1] -= .24 * ease((z - 3) / 2.7) * lobe(out[0], false);
  return out;
}

// t runs evenly along the section, from the centre line (0) to the crease (1), so the paint keeps its scale.
const tables = new Map();
function table(z) {
  const key = z.toFixed(5);
  if (!tables.has(key)) {
    const n = 240, p = Array.from({ length: n + 1 }, (_, i) => { const x = width(z) * i / n; return [x, top(z, x)]; });
    const s = [0];
    for (let i = 1; i <= n; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    tables.set(key, { p, s });
  }
  return tables.get(key);
}
export function section(z, t, lower, side) {
  if (lower) { const [x, y] = under(z, clamp(t)); return [side * x, y, z]; }
  const { p, s } = table(z), want = clamp(t) * s.at(-1);
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= want) lo = m; else hi = m; }
  const [x, y] = mix(p[lo], p[hi], (want - s[lo]) / (s[hi] - s[lo]));
  return [side * x, y, z];
}
// Where the section passes a height or a half-width.
export function along(z, lower, test) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (test(section(z, m, lower, 1))) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// Canopy. Its outline is drawn on the hull's own surface, so glass, frame and skin are flush.
const frontTop = -8.21, frontSill = -7.87, rearSill = -6.06, rearTop = -5.66;
const seamHeight = straight([[frontSill, .465], [rearSill, .69]]);
const glassHeight = straight([[-7.8, .62], [-7.3, .695], [-6.2, .83]]);
export const seamAt = z => along(z, false, p => p[1] > seamHeight(Math.min(rearSill, Math.max(frontSill, z))));
const glassAt = z => along(z, false, p => p[1] > glassHeight(z));
const seamFront = v => frontTop + (frontSill - frontTop) * v ** 1.7, seamRear = v => rearTop + (rearSill - rearTop) * v ** 1.25;
const opening = z => {
  if (z <= frontTop || z >= rearTop) return 0;
  if (z < frontSill) return seamAt(frontSill) * ((z - frontTop) / (frontSill - frontTop)) ** (1 / 1.7);
  return z > rearSill ? seamAt(rearSill) * ((rearTop - z) / (rearTop - rearSill)) ** (1 / 1.25) : seamAt(z);
};
const bow = [-7.24, -7.13];
// The seam as (z, section coordinate), for the paint.
export const canopyEdge = {
  front: v => [seamFront(v), v * seamAt(frontSill)], rear: v => [seamRear(v), v * seamAt(rearSill)],
  sill: v => { const z = lerp(frontSill, rearSill, v); return [z, seamAt(z)]; },
};

// The cabin was drawn round its own canopy curves, `drop` above its place in the finished hull.
// cabinBubble is that canopy: the flight deck's sills and bow liner follow it.
export const drop = .32;
const cabinFront = -8.52, cabinBack = -5.97;
export const archStation = -7.17;
export const canopyPivot = [0, .471, -8.52], cabinPivot = [0, .471 + drop, -8.52];
const cabinSill = curve([[cabinFront, .009], [-8.25, .298], [-7.73, .511], [-7.21, .606], [-6.53, .632], [cabinBack, .597]]);
const cabinRoof = curve([[cabinFront, .793], [-8.05, 1.151], [-7.5, 1.52], [-7.02, 1.746], [-6.56, 1.84], [cabinBack, 1.812]]);
const cabinRim = curve([[-8.52, .79], [-8.22, .78], [-7.92, .79], [-7.77, .804], [-7.62, .822], [-7.47, .84], [-7.32, .864], [-7.17, .899], [-7.02, .938],
  [-6.87, .978], [-6.72, 1.021], [-6.57, 1.07], [-6.42, 1.142], [-6.27, 1.227], [-6.12, 1.303], [cabinBack, 1.35]]);
export function cabinBubble(z, t) {
  const r = Math.sin(t * Math.PI / 2), rim = cabinRim(z);
  return [cabinSill(z) * r, rim + Math.cos(t * Math.PI / 2) * (cabinRoof(z) - rim), z];
}

// Hull shells between two stations; `from` and `to` bound them along the section.
function shell(a, part, side, lower, z0, z1, rows, cols, from = () => 0, to = () => 1, warp = u => u) {
  const at = (u, v) => { const z = lerp(z0, z1, warp(u)); return [z, lerp(from(z), to(z), v)]; };
  a.grid(part, 'skin', shade, rows, cols, (u, v) => section(...at(u, v), lower, side),
    { reverse: (side < 0) !== lower, uv: (u, v) => bodyUV(...at(u, v), side, lower) });
}
// Fine dirt towards the engines, laid over the paint.
const shade = ([, y, z]) => { const c = 1 - .1 * ease((z - 5.2) / 1.5) - .05 * ease((-.7 - y) / .3); return [c, c, c]; };

// A grid that faces the given point, whatever its winding.
function facing(a, node, mat, tint, nu, nv, sample, view, opts = {}) {
  const p = sample(.5, .5), d = (u, v) => sample(u, v).map((x, i) => x - p[i]);
  const [ux, uy, uz] = d(.6, .5), [vx, vy, vz] = d(.5, .6), away = view.map((x, i) => x - p[i]);
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  a.grid(node, mat, tint, nu, nv, sample, { ...opts, reverse: n[0] * away[0] + n[1] * away[1] + n[2] * away[2] < 0 });
}

const lip = { top: -6.184, corner: -5.877, foot: -6.32 }, columns = 26, inner = 6;
const foreEnd = t => split + .11 * clamp((1 - t) / .58);      // the forebody's raked trailing edge

function hull(a) {
  const part = a.node('airframe');
  for (const side of sides) {
    shell(a, part, side, false, -11.5, frontTop, 16, 26);
    shell(a, part, side, false, frontTop, frontSill, 8, 26, opening, () => 1, u => u ** 2);
    shell(a, part, side, false, frontSill, split, 6, 26, opening);
    shell(a, part, side, false, split, rearSill, 15, 26, opening);
    shell(a, part, side, false, rearSill, rearTop, 8, 26, opening, () => 1, u => 1 - (1 - u) ** 2);
    shell(a, part, side, false, rearTop, 1.4, 46, 26);
    shell(a, part, side, false, 1.4, hullEnd, 32, 26);
    const fore = (u, v) => [lerp(-11.5, foreEnd(v), u), v];
    a.grid(part, 'skin', shade, 26, 22, (u, v) => { const [z, t] = fore(u, v), [x, y] = under(z, t, true); return [side * x, y, z]; },
      { reverse: side > 0, uv: (u, v) => bodyUV(...fore(u, v), side, true) });
    shell(a, part, side, true, -4.6, 1.4, 34, columns);
    shell(a, part, side, true, 1.4, hullEnd, 30, columns);
    intake(a, part, side);
    stern(a, part, side);
  }
  chuteBox(a, part);
  opened(a, part);
  airData(a, part);
}

// Two-dimensional intake. The forebody ends at a slot; the ramp plate stands behind it, its front
// part painted like the hull, the rest pale. The opening is raked: strake above, cowl outboard and below.
function intake(a, part, side) {
  const S = p => [p[0] * side, p[1], p[2]];
  const wall = (mat, tint, nu, nv, sample, view, uv) => facing(a, part, mat, tint, nu, nv, (u, v) => S(sample(u, v)), S(view), { uv });
  // Belly between the intakes, growing out of the forebody.
  const strip = (z, v) => {
    const fore = under(z, .42 * v, true), aft = under(z, inner / columns * v, false);
    return [...mix(fore, aft, ease((z - foreEnd(.42)) / .55)), z];
  };
  const along = u => lerp(foreEnd(.42), -4.6, u);
  wall('skin', shade, 14, inner, (u, v) => strip(along(u), v), [.3, -5, -6],
    (u, v) => bodyUV(along(u), v * lerp(.42, inner / columns, clamp(u * 4)), side, true));
  // Cowl, from the raked lip back into the hull.
  const lipAt = t => t > .54 ? lerp(lip.corner, lip.top, (t - .54) / .46) : lerp(lip.foot, lip.corner, clamp((t - inner / columns) / (.54 - inner / columns)));
  const cowl = (u, v) => { const t = lerp(inner / columns, 1, v); return [lerp(lipAt(t), -4.6, u), t]; };
  wall('skin', shade, 9, columns - inner, (u, v) => section(...cowl(u, v), true, 1), [6, -4, -5], (u, v) => bodyUV(...cowl(u, v), side, true));

  const cut = 1.2e-2, rim = t => { const z = lipAt(t), [x, y] = section(z, t, true, 1), l = Math.hypot(x - 1.2, y + .42); return [x - cut * (x - 1.2) / l, y - cut * (y + .42) / l, z]; };
  const plate = { front: [[1.03, .042, -6.954], [.578, -.875, -6.6]], back: [[.996, .032, -6.675], rim(inner / columns)] };
  const ramp = (u, v) => mix(mix(...plate.front, v), mix(...plate.back, v), u);
  wall('skin', '#fff', 2, 5, ramp, [6, -1, -6.6], (u, v) => bodyUV(-7.45 + .28 * u, .95 - .45 * v, side, true));
  wall('solid', '#59636c', 1, 5, (u, v) => { const p = mix(...plate.front, v); return [p[0] - .03 * u, p[1], p[2] + .02 * u]; }, [.6, -.3, -9]);
  // The slot between forebody and plate.
  const end = t => { const z = foreEnd(t); return [...under(z, t, true), z]; };
  const deep = t => { const [x, y, z] = end(t); return [Math.max(.36, x - .2), Math.max(y, -.9), z + .05]; };
  wall('solid', '#1b2025', 10, 1, (u, v) => { const t = lerp(.4, 1, u); return mix(end(t), deep(t), v); }, [1, -.4, -6]);
  wall('solid', '#0b0e11', 1, 6, (u, v) => { const p = deep(lerp(.4, 1, v)); return [p[0], p[1], lerp(p[2], -6.2, u)]; }, [5, -.4, -6.6]);
  wall('solid', '#14181c', 1, 1, (u, v) => [lerp(.36, .578, v), -.87, lerp(-6.95, -6.3, u)], [.5, 5, -6.6]);
  // A lip under the seam where the raked end of the forebody meets the belly.
  wall('solid', '#1b2025', 6, 1, (u, v) => { const [x, y, z] = end(lerp(.3, .52, u)); return [x * (1 - .02 * v), y + .014 * v, z + .04 * v]; }, [3, -4, -7]);
  // Closes the slot and the plate against the belly.
  wall('solid', '#59636c', 6, 1, (u, v) => {
    const z = lerp(-6.94, lip.foot, u), t = (z + 6.6) / (lip.foot + 6.6);
    return mix(t < 0 ? [.578, -.87, z] : mix(plate.front[1], plate.back[1], t), strip(z, 1), v);
  }, [6, -.9, -6.6]);
  // Strake underside from its edge to the plate and the duct.
  const inside = straight3([[.78, .03, -7], plate.front[0], plate.back[0], [1.7, -.046, lip.top]]);
  // The plate's far side and the slot's end, seen from ahead past the forebody.
  const far = v => { const p = mix(...plate.front, v); return [p[0] - .03, p[1], p[2] + .02]; };
  wall('solid', '#14181c', 1, 5, (u, v) => { const [x, y, z] = far(v); return [x, y, lerp(z, -6.2, u)]; }, [-5, -.4, -6.6]);
  wall('solid', '#0b0e11', 1, 5, (u, v) => { const [x, y] = far(v); return [lerp(.3, x, u), y, -6.2]; }, [.6, -.4, -9]);
  // The slot's ceiling, up to the plate and then to the duct's inner wall behind it.
  const [bx, by, bz] = plate.back[0], ceiling = z => z < bz ? inside(z) : [bx - .008 * (z - bz), by - .016 * (z - bz), z];
  wall('solid', '#14181c', 12, 1, (u, v) => { const [x, y, z] = ceiling(lerp(split, lip.top, u)); return [lerp(x, .6, v), y, z]; }, [.9, -5, -6.6]);      // same rows as the strake's
  wall('skin', '#fff', 12, 3, (u, v) => { const z = lerp(split, lip.top, u); return mix([width(z), chine(z), z], inside(z), v); }, [1.2, -6, -6.6],
    (u, v) => bodyUV(lerp(split, lip.top, u), 1 - .12 * v, side, true));

  // Duct: the opening follows the lip, then four corners lead to the engine.
  const rounds = [
    [[.99, .02, -5.95], [1.68, -.09, -5.6], [1.41, -.84, -5.35], [.63, -.86, -5.65]],
    [[.9, .06, -4.7], [1.6, .02, -4.5], [1.44, -.76, -4.35], [.66, -.79, -4.5]],
    [[.7, .12, -3.1], [1.42, .12, -3.1], [1.42, -.62, -3.1], [.7, -.62, -3.1]],
  ];
  const mouth = [t => mix(plate.back[0], rim(1), t), t => rim(lerp(1, .54, t)), t => rim(lerp(.54, inner / columns, t)), t => mix(rim(inner / columns), plate.back[0], t)];
  const ring = (i, edge, t) => i ? mix(rounds[i - 1][edge], rounds[i - 1][(edge + 1) % 4], t) : mouth[edge](t);
  const duct = (depth, edge, t) => { const i = Math.min(2, Math.floor(depth)); return mix(ring(i, edge, t), ring(i + 1, edge, t), depth - i); };
  // Vertex shading stands in for the light that never reaches the engine face.
  const fade = (tint, from, length) => ([, , z]) => new THREE.Color(tint).multiplyScalar(1 - .97 * ease((z - from) / length)).toArray();
  for (const [edge, tint, from, n] of [[3, '#e9ecee', -5.9, 12], [0, '#7e8890', -6.3, 3], [1, '#c3cad0', -6.1, 8], [2, '#a4adb4', -6.1, 8]]) {
    wall('solid', fade(tint, from, 1.7), 18, n, (u, t) => duct(3 * u, edge, t), [1.2, -.4, -5.6]);
  }
  wall('solid', '#030406', 1, 1, (u, v) => mix(mix(rounds[2][0], rounds[2][1], u), mix(rounds[2][3], rounds[2][2], u), v), [1.1, -.3, -9]);
  wall('solid', '#88929a', columns - inner, 1, (u, v) => { const t = lerp(inner / columns, 1, u); return mix(section(lipAt(t), t, true, 1), rim(t), v); }, [1.2, -.4, -9]);
}
// The point of a polyline (sorted by z) at a station.
const straight3 = line => { const [x, y] = [0, 1].map(k => straight(line.map(p => [p[2], p[k]]))); return z => [x(z), y(z), z]; };

// Aft of the last section the hull closes round each engine, ends in a toothed edge, and
// leaves a flat boom outboard that carries the stabilator.
export const cowlEnd = 6.22, cowlRadius = .605, teeth = 10;
const boom = 1.62;
function stern(a, part, side) {
  const S = p => [p[0] * side, p[1], p[2]];
  const cap = (x, lower) => section(hullEnd, along(hullEnd, lower, p => p[0] < x), lower, 1)[1];
  // Around the engine: over the top, down the boom's wall, back along the belly, up the centre line.
  const rows = [[18, t => [boom * t, cap(boom * t, false)]], [6, t => [boom, lerp(cap(boom, false), cap(boom, true), t)]],
    [18, t => [boom * (1 - t), cap(boom * (1 - t), true)]], [6, t => [0, lerp(cap(0, true), cap(0, false), t)]]];
  const hub = [engine.x, engine.y];
  for (const [n, edge] of rows) {
    const line = Array.from({ length: n + 1 }, (_, i) => {
      const p = edge(i / n), angle = Math.atan2(p[1] - hub[1], p[0] - hub[0]);
      return { p, q: [hub[0] + cowlRadius * Math.cos(angle), hub[1] + cowlRadius * Math.sin(angle)] };
    });
    facing(a, part, 'skin', shade, n, 9, (u, v) => {
      const { p, q } = line[Math.round(u * n)] ?? line[0];
      return S([...mix(p, q, ease(v) * .85 + .15 * v), lerp(hullEnd, cowlEnd, v)]);
    }, S([line[n >> 1].p[0] * 4 - 3 * hub[0], line[n >> 1].p[1] * 4 - 3 * hub[1], 6]), { uv: (u, v) => {
      const { p } = line[Math.round(u * n)] ?? line[0], lower = p[1] < hub[1], x = Math.max(.02, p[0]);
      return bodyUV(lerp(hullEnd, cowlEnd, v), along(hullEnd, lower, q => q[0] < x), side, lower);
    } });
  }
  const n = teeth * 6, tooth = i => .17 * [0, 0, .5, 1, 1, .5][i % 6];
  const edge = (u, v, i, r = cowlRadius) => S([hub[0] + r * Math.cos(u * 2 * Math.PI), hub[1] + r * Math.sin(u * 2 * Math.PI), cowlEnd - .004 + v * (.02 + tooth(i))]);
  a.grid(part, 'skin', '#fff', n, 1, (u, v, i) => edge(u, v, i), { reverse: side < 0, uv: (u, v) => bodyUV(cowlEnd + .1 * v, .5, side, u > .5) });
  a.grid(part, 'solid', '#2a3036', n, 1, (u, v, i) => edge(u, 1, i, cowlRadius - .022 * v), { reverse: side < 0 });
  // The boom: the hull's shoulder comes down to a thin deck beside the engine and ends square.
  const end = straight([[boom, 7.12], [2.86, 7.24]]);
  const flap = lower => (u, v) => {
    const x0 = lerp(boom, width(hullEnd) - 1e-4, v), z = lerp(hullEnd, end(x0), u), x = lerp(boom, width(z), v);
    const deck = lower ? lerp(-.24, -.03, ease(v)) : lerp(-.075, .03, v), taper = lower ? ease((u - .7) / .3) * .5 : 0;
    return [x, lerp(cap(x0, lower), lerp(deck, chine(z), taper), ease(u * 2.1)), z];
  };
  for (const lower of [false, true]) {
    facing(a, part, 'skin', shade, 16, 8, (u, v) => S(flap(lower)(u, v)), S([2.3, lower ? -9 : 9, 6.3]),
      { uv: (u, v) => { const p = flap(lower)(u, v); return bodyUV(p[2], along(hullEnd, lower, q => q[0] < lerp(boom, width(hullEnd), v)), side, lower); } });
  }
  const rimAt = (u, v, t) => S(mix(flap(false)(u, v), flap(true)(u, v), t));
  facing(a, part, 'solid', '#7f8a93', 16, 1, (u, v) => rimAt(u, 0, v), S([0, 0, 7]));
  facing(a, part, 'solid', '#7f8a93', 16, 1, (u, v) => rimAt(u, 1, v), S([9, 0, 6.5]));
  facing(a, part, 'solid', '#76818a', 8, 1, (u, v) => rimAt(1, u, v), S([2.3, 0, 12]));
}

// Brake parachute housing between the nozzles.
function chuteBox(a, part) {
  const outline = Array.from({ length: 28 }, (_, i) => {
    const q = i / 28 * 2 * Math.PI, c = Math.cos(q), s = Math.sin(q), k = (Math.abs(c) ** 3.6 + Math.abs(s) ** 3.6) ** (-1 / 3.6);
    return [c * k, s * k];
  });
  const top = curve([[5.6, .4], [6.23, .33], [6.72, .22], [7.15, .085]]), low = curve([[5.6, -.62], [6.3, -.58], [7.15, -.43]]);
  const at = (i, z, k = 1) => { const [x, y] = outline[i % 28], h = (top(z) - low(z)) / 2; return [x * .31 * k, (top(z) + low(z)) / 2 + y * h * k, z]; };
  facing(a, part, 'skin', '#fff', 28, 6, (u, v) => at(Math.round(u * 28), lerp(5.6, 7.15, v)), [0, 0, 6],
    { wrapU: true, uv: (u, v) => bodyUV(lerp(5.6, 6.6, v), .16 * Math.abs(2 * u - 1), 1, u > .5) });
  flip(part, 'skin', 28 * 6 * 2);
  const cap = (z, k) => outline.map((_, i) => at(i, 7.15, k).with(2, z));
  a.grid(part, 'solid', '#b9c2c9', 28, 1, (u, v) => { const i = Math.round(u * 28) % 28; return mix(at(i, 7.15), cap(7.2, .9)[i], v); }, { wrapU: true });
  a.face(part, 'solid', '#d3d9dd', cap(7.2, .9));
  const mid = (top(7.15) + low(7.15)) / 2;
  a.box(part, 'solid', '#20262b', [0, mid, 7.201], [.2, .32, .006], { radius: .002 });
  a.box(part, 'solid', '#8b969e', [0, mid + .02, 7.206], [.07, .16, .01], { radius: .003 });
}
// Turn the last triangles of a group inside out.
function flip(node, mat, count) {
  const { i, n } = node.groups.get(mat);
  const used = new Set();
  for (let t = i.length - count * 3; t < i.length; t += 3) { [i[t + 1], i[t + 2]] = [i[t + 2], i[t + 1]]; for (let k = 0; k < 3; k++) used.add(i[t + k]); }
  for (const v of used) for (let k = 0; k < 3; k++) n[v * 3 + k] *= -1;
}

// Edge of the open cockpit: a painted ledge and the wall down to the tub.
function opened(a, part) {
  const loop = [];
  const add = (z, t, s) => loop.push([z, t, s]);
  const half = [];
  for (let i = 0; i <= 8; i++) { const v = i / 8; half.push([seamFront(v), v * seamAt(frontSill)]); }
  for (let i = 1; i <= 12; i++) { const z = lerp(frontSill, rearSill, i / 12); half.push([z, seamAt(z)]); }
  for (let i = 7; i >= 0; i--) { const v = i / 8; half.push([seamRear(v), v * seamAt(rearSill)]); }
  for (const [z, t] of half) add(z, t, 1);
  for (const [z, t] of half.slice(1, -1).reverse()) add(z, t, -1);
  loop.push(loop[0]);
  const mid = -6.95;
  const at = (i, row) => {
    const [z, t, s] = loop[i], [x, y] = section(z, t, false, s);
    if (row === 0) return [x, y, z];
    const X = x * .925, Z = z + (mid - z) * .035;
    if (row === 1) return [X, y - .012, Z];
    return [X, -.125, Z];
  };
  const n = loop.length - 1;
  a.grid(part, 'solid', '#aab4bb', n, 1, (u, v, i, j) => at(i, j), { reverse: true });
  a.grid(part, 'solid', '#27313a', n, 1, (u, v, i, j) => at(i, j + 1), { reverse: true });
}

// Air data boom with its vanes.
function airData(a, part) {
  const y = -.081;
  a.rod(part, 'solid', '#dfe4e6', [0, y, -11.48], [0, y, -11.72], .021, { endRadius: .017, sides: 10 });
  a.rod(part, 'solid', '#8b959d', [0, y, -11.72], [0, y, noseTip + .25], .0125, { endRadius: .01, sides: 8 });
  a.rod(part, 'solid', '#c8ced2', [0, y, noseTip + .26], [0, y, noseTip], .008, { endRadius: .005, sides: 8 });
  for (const [z, angle] of [[-12.42, 0], [-12.5, Math.PI / 2]]) for (const s of sides) {
    const c = Math.cos(angle) * s, q = Math.sin(angle) * s;
    a.rod(part, 'solid', '#5c666e', [0, y, z], [c * .085, y + q * .085, z], .005, { sides: 6 });
    const w = [c * .085, y + q * .085], t = [c * .135, y + q * .135];
    for (const reverse of [false, true]) a.quad(part, 'solid', '#e6eaeb', [[...w, z - .02], [...t, z + .015], [...t, z + .05], [...w, z + .045]], { reverse });
  }
}
export const noseTip = -12.97;

// Glass and frame share the hull's surface. The frame carries the hull's own paint.
function windshield(a) {
  const pivot = a.node('canopy', canopyPivot);
  a.paint('canopy_glass', { opacity: .3, metal: .55, rough: .1, double: true });
  const glassFront = v => -8.06 + .25 * v ** 1.7, glassRear = v => -5.89 - .32 * v ** 1.25;
  const lift = ([z, t], s, d) => {
    const p = section(z, t, false, s);
    if (!d) return p;
    if (t < .01) return [p[0], p[1] + d, z];
    const e = .004, [x0, y0] = section(z, Math.max(0, t - e), false, s), [x1, y1] = section(z, Math.min(1, t + e), false, s);
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    return [p[0] + d * s * -(y1 - y0) / l, p[1] + d * s * (x1 - x0) / l, z];
  };
  a.grid(pivot, 'canopy_glass', '#7f97a4', 30, 32, (u, v) => {
    const q = Math.abs(2 * v - 1), z = lerp(glassFront(q) - .02, glassRear(q) + .02, u);
    return lift([z, q * (glassAt(z) + .012)], v < .5 ? -1 : 1, -.007);
  });
  const pane = '#e9edf0', dark = '#39434b', edge = '#7b868e';
  for (const s of sides) {
    // Outer and inner border of each frame member, from the centre line round to the centre line.
    const members = [
      [10, 2, v => [seamFront(v), v * seamAt(frontSill)], v => [glassFront(v), v * glassAt(glassFront(1))]],
      [16, 2, v => { const z = lerp(frontSill, rearSill, v); return [z, seamAt(z)]; },
        v => { const z = lerp(glassFront(1), glassRear(1), v); return [z, glassAt(z)]; }],
      [10, 3, v => [seamRear(1 - v), (1 - v) * seamAt(rearSill)], v => [glassRear(1 - v), (1 - v) * glassAt(glassRear(1))]],
    ];
    for (const [nu, nv, outer, glass] of members) {
      const at = (u, v) => mix(outer(u), glass(u), v);
      a.grid(pivot, 'skin', pane, nu, nv, (u, v) => lift(at(u, v), s, 0), { reverse: s > 0, uv: (u, v) => bodyUV(...at(u, v), s, false) });
      a.grid(pivot, 'skin', dark, nu, nv, (u, v) => lift(at(u, v), s, -.034), { reverse: s < 0, uv: () => plain });
      for (const v of [0, 1]) {
        a.grid(pivot, 'skin', v ? dark : edge, nu, 1, (u, d) => lift(at(u, v), s, -.034 * d), { reverse: (s < 0) === !v, uv: () => plain });
      }
    }
    const strip = (u, v) => { const z = lerp(...bow, v); return [z, u * (glassAt(z) + .01)]; };
    a.grid(pivot, 'skin', pane, 16, 1, (u, v) => lift(strip(u, v), s, .003), { reverse: s > 0, uv: (u, v) => bodyUV(...strip(u, v), s, false) });
    a.grid(pivot, 'skin', dark, 16, 1, (u, v) => lift(strip(u, v), s, -.016), { reverse: s < 0, uv: () => plain });
    for (const v of [0, 1]) a.grid(pivot, 'skin', dark, 16, 1, (u, d) => lift(strip(u, v), s, lerp(.003, -.016, d)), { reverse: (s < 0) === !v, uv: () => plain });
  }
}

// Planforms, starboard: x and z in metres. Hinge lines and edges are straight.
const wing = {
  tip: 7.042, le: x => -1.2 + .856 * (x - 2.66),
  nose: x => wing.le(x) + .62,
  flap: x => 3.96 - .203 * (x - 2.66), aileron: x => 3.86 - .18 * (x - 4.86),
  te: x => x < 4.845 ? 5.12 - .155 * (x - 2.74) : x < 6.65 ? 4.47 - .125 * (x - 4.86) : 4.25 - .125 * (x - 6.65),
  base: x => 5.12 - .214 * (x - 2.74),
  half: x => .15 * (1 - .74 * clamp((x - 2.66) / 4.38)), mid: x => .035 - .012 * (x - 2.66),
};
const stab = {
  root: 2.88, tip: 5.2, le: x => 5.1 + .862 * (x - 2.88), te: x => 10.05 - .49 * (x - 2.88),
  half: x => .085 * (1 - .72 * clamp((x - 2.88) / 2.32)), mid: x => .03 + .012 * (x - 2.88),
};
stab.base = stab.te;
export const planform = { wing, stab };
const profile = r => Math.sin(Math.PI * clamp(r) ** .86) ** .66;
function wingPoint(kind, s, x, z, lower) {
  const { le, te, base, half, mid } = kind, r = (z - le(x)) / (base(x) - le(x));
  const thick = half(x) * profile(r) * Math.min(1, (Math.max(0, te(x) - z) / .3 + .02) ** .7) + .004;
  return [s * x, mid(x) + (lower ? -1 : 1) * thick, z];
}
export const fin = {
  low: .52, high: 2.9, base: .74, x: y => 1.4 + .449 * (y - .4),
  le: y => 3.05 + .86 * (y - .4), te: y => 6.05 + .41 * (y - .4), hinge: y => 5.0 + .41 * (y - .4),
};
function finPoint(s, y, z, inside) {
  const r = (z - fin.le(y)) / (fin.te(y) - fin.le(y));
  const thick = .075 * (1 - .6 * clamp((y - fin.low) / 2.5)) * profile(r) + .004;
  return [s * (fin.x(y) + thick * (inside ? -1 : 1)), y, z];
}

// Closed foil sections between two span stations and two chord lines. The gaps between hinged
// panels are real geometry. `open` drops the walls that another panel covers (root, tip, front, back).
function foil(a, node, kind, side, [s0, s1], front, back, open = '') {
  const upright = kind === 'fin', plan = kind === 'tail' ? stab : wing;
  const sample = (u, v, inner) => {
    const at = lerp(s0, s1, u), z = lerp(front(at), back(at), v);
    return { p: upright ? finPoint(side, at, z, inner) : wingPoint(plan, side, at, z, inner), at, z };
  };
  const length = Math.abs(s1 - s0), chord = back((s0 + s1) / 2) - front((s0 + s1) / 2);
  const nu = Math.max(1, Math.round(length * (upright ? 3 : 2.6))), nv = Math.max(2, Math.round(chord * 7));
  // The nose of each section is round: more rows there when the panel owns the leading edge.
  const warp = Math.abs(front(s0) - (upright ? fin : plan).le(s0)) < .001 ? v => v ** 1.7 : v => v;
  for (const inner of [false, true]) {
    const name = upright ? ((side > 0) !== inner ? 'starboardFin' : 'fin') : kind;
    a.grid(node, 'skin', inner && !upright ? '#ccd3d9' : '#fff', nu, nv, (u, v) => sample(u, warp(v), inner).p, {
      uv: (u, v) => { const { at, z } = sample(u, warp(v), inner); return uv(name, at, z); },
      reverse: upright ? (side > 0) === inner : (side > 0) !== inner,
    });
  }
  // A panel's own leading and trailing edge is closed in the paint, a wall beside another panel stays dark.
  const own = upright ? fin : plan, free = { front: Math.abs(front(s0) - own.le(s0)) < .001, back: Math.abs(back(s0) - own.te(s0)) < .001 };
  const walls = [['front', nu, t => [t, 0]], ['tip', nv, t => [1, t]], ['back', nu, t => [1 - t, 1]], ['root', nv, t => [0, 1 - t]]];
  for (const [name, n, edge] of walls) {
    if (open.includes(name)) continue;
    a.grid(node, 'skin', free[name] ? '#fff' : '#5f6a74', n, 1, (t, h) => {
      const [u, v] = edge(t);
      return mix(sample(u, warp(v), false).p, sample(u, warp(v), true).p, h);
    }, { reverse: upright ? side > 0 : side < 0, uv: t => {
      if (!free[name]) return plain;
      const { at, z } = sample(...edge(t), false);
      return uv(upright ? (side > 0 ? 'starboardFin' : 'fin') : kind, at, z);
    } });
  }
}

function surfaces(a) {
  const main = a.nodes.get('airframe'), gap = .012;
  for (const side of sides) {
    const suffix = sideName(side), pivot = (tag, at) => a.node('ctl_' + tag + '_' + suffix, at);
    const hinge = (line, x) => [side * x, wing.mid(x), line(x)];
    const lead = pivot('lef', hinge(wing.nose, 2.8)), flap = pivot('flaperon', hinge(wing.flap, 2.75)), roll = pivot('aileron', hinge(wing.aileron, 4.86));
    const nose = [2.8, 6.86], before = x => wing.nose(x) - gap, after = x => wing.nose(x) + gap;
    foil(a, main, 'wing', side, [1.95, nose[0] - .01], wing.le, () => 4, 'root back');
    foil(a, main, 'wing', side, [nose[0] - .01, 4.845], after, x => wing.flap(x) - gap, 'root tip');
    foil(a, main, 'wing', side, [4.845, 6.65], after, x => wing.aileron(x) - gap, 'root tip');
    foil(a, main, 'wing', side, [6.65, nose[1] + .01], after, wing.te, 'tip');
    foil(a, main, 'wing', side, [nose[1] + .01, wing.tip], wing.le, wing.te);
    foil(a, lead, 'wing', side, nose, wing.le, before);
    foil(a, flap, 'wing', side, [2.75, 4.835], x => wing.flap(x) + gap, wing.te);
    foil(a, roll, 'wing', side, [4.86, 6.638], x => wing.aileron(x) + gap, wing.te);
    // Fin: a fixed base right along the root, then the rudder behind its hinge line.
    const rudder = pivot('rudder', [side * fin.x(.75), .75, fin.hinge(.75)]);
    foil(a, main, 'fin', side, [fin.low, fin.base], fin.le, fin.te);
    foil(a, main, 'fin', side, [fin.base, fin.high], fin.le, y => fin.hinge(y) - gap, 'root');
    foil(a, rudder, 'fin', side, [fin.base + .012, fin.high], y => fin.hinge(y) + gap, fin.te);
    const stabilator = pivot('stabilator', [stab.root * side, stab.mid(stab.root), 7.55]);
    foil(a, stabilator, 'tail', side, [stab.root, stab.tip], stab.le, stab.te);
    // Navigation light in the tip's leading edge, strobe behind it, a small lamp on the fin.
    const at = [side * (wing.tip - .05), wing.mid(wing.tip), wing.le(wing.tip) + .1];
    a.node('light_nav_' + suffix, at);
    a.node('light_strobe_' + suffix, [side * 6.72, wing.mid(6.72) + .045, 3.05]);
    a.ellipsoid(main, 'solid', side === 1 ? '#2c9a68' : '#c4232f', at, [.062, .024, .12], { sides: 10, rings: 6 });
    a.ellipsoid(main, 'solid', '#e4e9ea', [side * 6.72, wing.mid(6.72) + .03, 3.05], [.03, .018, .07], { sides: 10, rings: 6 });
    a.ellipsoid(main, 'solid', '#dfe5e7', [side * fin.x(2.78), 2.78, fin.le(2.78) - .01], [.018, .022, .07], { sides: 8, rings: 5 });
  }
}

export function form(a) {
  hull(a);
  windshield(a);
  surfaces(a);
  weld([...a.nodes.values()].filter(n => ['airframe', 'canopy'].includes(n.name)), 'skin');
}

// Neighbouring shells were built apart: give the vertices they share one normal, up to a crease of 35°.
function weld(nodes, mat) {
  const places = new Map();
  for (const node of nodes) {
    const g = node.groups.get(mat);
    for (let i = 0; i < g.p.length; i += 3) {
      const key = [0, 1, 2].map(k => Math.round((g.p[i + k] + node.pivot[k]) * 2000)).join();
      if (!places.has(key)) places.set(key, []);
      places.get(key).push([g.n, i, g.n.slice(i, i + 3)]);
    }
  }
  for (const list of places.values()) {
    if (list.length < 2) continue;
    for (const [n, i, own] of list) {
      const sum = [0, 0, 0];
      for (const [, , other] of list) if (own[0] * other[0] + own[1] * other[1] + own[2] * other[2] > .82) for (let k = 0; k < 3; k++) sum[k] += other[k];
      const l = Math.hypot(...sum) || 1;
      for (let k = 0; k < 3; k++) n[i + k] = sum[k] / l;
    }
  }
}
