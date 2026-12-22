// Sleeves, trouser legs and boots of the crew. Each part is made at the origin along -Z (from the elbow to the wrist, from
// the hip to the knee, from the knee to the ankle), x across, y up; kit.mjs puts them in place.
import * as THREE from 'three';
import { Airframe } from '../lib/airframe.mjs';
import { add, sub, unit, cross, lerp, clamp, smooth, blend, limb, gradient, extract, reduce, cut } from './surface.mjs';

const tau = Math.PI * 2;
const linear = c => Array.isArray(c) ? c : new THREE.Color(c).toArray();

/** An empty part: an assembler with one node and the kit's material. */
export function part() {
  const a = new Airframe('part');
  a.paint('crew');
  return a;
}
function mesh(a, points, index, normals, colour) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setIndex(index);
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.flat(), 3)); else g.computeVertexNormals();
  a.add(a.root, 'crew', (p, i) => colour(p, i), g);
}

function random(seed) {
  let s = seed;
  return () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296);
}
// Folds of the cloth: short ridges across the limb, a little askew, denser where it bends. Height in metres at (turn, way).
function folds(seed, places) {
  const rand = random(seed), list = [];
  for (const { at, spread, count, height, length = .17, wide = .020 } of places) for (let i = 0; i < count; i++) {
    list.push({ u: rand(), s: at + (rand() - .5) * 2 * spread, tilt: (rand() - .5) * .16, h: height * (.55 + .75 * rand()) * (rand() < .3 ? -1 : 1),
      l: length * (.6 + .8 * rand()), w: wide * (.7 + .7 * rand()) });
  }
  return (u, s) => {
    let h = 0;
    for (const f of list) {
      const du = u - f.u - Math.round(u - f.u), ds = s - f.s - du * f.tilt;
      h += f.h * Math.exp(-((du / f.l) ** 2) - (ds / f.w) ** 2);
    }
    return h;
  };
}

/** Rows of [way, x, y, half width, half height] read at any way (Catmull-Rom). */
function profile(rows) {
  return s => {
    let i = 0;
    while (i < rows.length - 2 && s > rows[i + 1][0]) i++;
    const r = k => rows[clamp(k, 0, rows.length - 1)], [a, b, c, d] = [r(i - 1), r(i), r(i + 1), r(i + 2)];
    const t = clamp((s - b[0]) / (c[0] - b[0]));
    return b.map((_, k) => k ? .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) : s);
  };
}

/**
 * A tube of cloth. `shape(s)` → [_, x, y, half width, half height]; `path(s)` (optional) bends it: { at, up, ahead }.
 * `camo` → list of lines, each splits off one more colour: colours[1], colours[2] …
 */
function tube(a, { from, to, rows, sides, shape, path, fold = () => 0, colours, camo = [], shade = 1 }) {
  const spot = (u, s) => {
    const [, x, y, w, h] = shape(s), t = u * tau, f = fold(u, s), q = [x + (w + f) * Math.cos(t), y + (h + f) * Math.sin(t)];
    if (!path) return [q[0], q[1], -s];
    const { at, up } = path(s);
    return add([at[0] + q[0], at[1], at[2]], up, q[1]);
  };
  const points = [], index = [], light = new Map();
  const where = Array.from({ length: rows + 1 }, (_, j) => from + (to - from) * j / rows);
  for (const s of where) for (let i = 0; i < sides; i++) {
    const u = i / sides, p = spot(u, s), f = fold(u, s);
    light.set(p.join(), clamp(.86 + (f - (fold(u + .03, s) + fold(u - .03, s) + fold(u, s + .012) + fold(u, s - .012)) / 4) * 130, .5, 1.12) * shade);
    points.push(p);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
    const p = j * sides + i, q = j * sides + (i + 1) % sides;
    index.push(p, q + sides, q, p, p + sides, q + sides);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3)); g.setIndex(index); g.computeVertexNormals();
  const n = g.attributes.normal, normals = new Map(points.map((p, i) => [p.join(), [n.getX(i), n.getY(i), n.getZ(i)]]));
  const tones = colours.map(linear);
  if (!camo.length) return mesh(a, points, index, points.map(p => normals.get(p.join())), (p, i) => tones[0].map(v => v * light.get(points[i].join())));
  // the split points take the mean of the edge they lie on: read normal and light from the nearest two grid points
  const near = p => {
    let one = null, two = null, d1 = 1e9, d2 = 1e9;
    for (const q of points) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < d1) { two = one; d2 = d1; one = q; d1 = d; } else if (d < d2) { two = q; d2 = d; } }
    const k = Math.sqrt(d1) / (Math.sqrt(d1) + Math.sqrt(d2) || 1);
    return { normal: unit(lerp(normals.get(one.join()), normals.get(two.join()), k)), light: light.get(one.join()) * (1 - k) + light.get(two.join()) * k };
  };
  let m = { points, index };
  for (const line of camo) m = cut(m, line);
  const seen = m.points.map(near), tone = z => { for (let k = camo.length; k > 0; k--) if ((z >> (camo.length - k)) & 1) return tones[k]; return tones[0]; };
  mesh(a, m.points, m.index, seen.map(q => q.normal), (p, i) => tone(m.zone[i]).map(v => v * seen[i].light));
}
const blot = (seed, size, level) => {
  const r = random(seed), waves = Array.from({ length: 7 }, () => [unit([r() - .5, r() - .5, (r() - .5) * .8]).map(v => v * size * (.6 + .9 * r())), r() * tau, .5 + r()]);
  return p => waves.reduce((s, [k, f, w]) => s + w * Math.sin(p[0] * k[0] + p[1] * k[1] + p[2] * k[2] + f), 0) / 3 - level;
};
const pattern = look => look.camo ? [blot(11, 118, .22), blot(29, 150, .52)] : [];

function band(a, color, z0, z1, r0, r1, flat = .82, sides = 22) {
  a.grid(a.root, 'crew', color, sides, 1, (u, v) => { const t = u * tau, r = v ? r1 : r0; return [r * Math.cos(t), r * flat * Math.sin(t), -(v ? z1 : z0)]; }, { wrapU: true, reverse: true });
}
/** The turned-in edge of a sleeve: outside, rim, dark inside. */
function hem(a, color, z, r, inside, flat) {
  band(a, color, z, z + .0015, r, r - .003, flat);
  band(a, inside, z + .0015, z - .018, r - .003, r - .006, flat);
}

function watch(a, z, r, flat) {
  const y = r * flat, dark = '#15181b';
  // (the sleeve widens towards the elbow: a straight strap sank into it there and its edge came out jagged)
  band(a, '#202326', z - .011, z + .011, r + .0046, r + .0016, flat);
  a.rod(a.root, 'crew', '#3a3f43', [0, y - .003, -z], [0, y + .0085, -z], .0215, { endRadius: .0200, sides: 20 });
  a.rod(a.root, 'crew', '#5a6064', [0, y + .0085, -z], [0, y + .0098, -z], .0198, { endRadius: .0184, sides: 20 });
  a.rod(a.root, 'crew', dark, [0, y + .0098, -z], [0, y + .0101, -z], .0162, { sides: 20 });
  for (let k = 0; k < 12; k++) {
    const t = k * tau / 12, l = k % 3 ? .0022 : .0038, c = [Math.sin(t) * .0132, y + .0103, -z - Math.cos(t) * .0132];
    a.box(a.root, 'crew', '#cfe3cf', c, [.0010, .0005, l], { rotation: [0, -t, 0] });
  }
  for (const [t, l, w] of [[.9, .0080, .0014], [5.3, .0115, .0010]]) {
    a.box(a.root, 'crew', '#dfeadd', [Math.sin(t) * l / 2, y + .0107, -z - Math.cos(t) * l / 2], [w, .0005, l], { rotation: [0, -t, 0] });
  }
  a.rod(a.root, 'crew', '#6a7074', [.0205, y + .004, -z], [.0245, y + .004, -z], .0026, { sides: 8 });
}

/** Lower forearm in the sleeve, with a round end at the wrist: hand and arm turn on each other at any angle. */
function wristOf(a, L, colour) {
  const rows = [[-.075, 1], [-.012, 1], [.004, .95], [.011, .78], [.016, .5], [.0185, .02]];
  a.grid(a.root, 'crew', colour, 14, rows.length - 1, (u, v, i, j) => { const [z, k] = rows[j], t = u * tau, r = .0205 * k; return [r * Math.cos(t), r * .94 * Math.sin(t), -(L + z)]; }, { wrapU: true, reverse: true });
}

/** Forearm: elbow at the origin, cuff at -length. `watch`: worn over the sleeve. */
export function sleeve(look, { side = 1, length = .27, watch: worn = side < 0 && !look.jacket } = {}) {
  const a = part(), L = length, k = L / .27, flat = .83;
  wristOf(a, L, look.hand.skin || look.hand.cuff);
  if (look.jacket) {
    const end = L - .020, shape = profile([[-.02, 0, 0, .056, .053], [.05, 0, -.002, .058, .053], [.13, 0, -.001, .053, .047], [.20, 0, 0, .048, .041], [L, 0, 0, .0445, .0370]]);
    const fold = folds(side < 0 ? 5 : 8, [{ at: .035 * k, spread: .05, count: 13, height: .0042 }, { at: .11 * k, spread: .04, count: 5, height: .0022 }]);
    tube(a, { from: -.012, to: end, rows: 21, sides: 24, colours: [look.suit], shape, fold });
    hem(a, look.suit, end, .0445, '#0b0d12', flat);
    for (let i = 0; i < (look.stripes ?? 4); i++) {
      const z = end - .048 - i * .0165;
      tube(a, { from: z, to: z + .0095, rows: 1, sides: 24, colours: [look.braid], shape, fold: (u, s) => fold(u, s) + .0011 });
    }
    band(a, look.shirt, end - .006, L - .003, .0375, .0368, .86); hem(a, look.shirt, L - .003, .0368, '#8d8f90', .86);
    for (let i = 0; i < 3; i++) {
      const t = side < 0 ? Math.PI - .35 : .35, z = end - .012 - i * .013, r = .0452;
      a.rod(a.root, 'crew', look.braid, [r * Math.cos(t), r * flat * Math.sin(t), -z], [(r + .0022) * Math.cos(t), (r + .0022) * flat * Math.sin(t), -z], .0048, { endRadius: .0040, sides: 8 });
    }
    return a;
  }
  const cuff = L - .036, dial = cuff - .024;
  const loose = folds(side < 0 ? 3 : 7, [{ at: .03 * k, spread: .045, count: 13, height: .0052 }, { at: .12 * k, spread: .055, count: 7, height: .0030 },
    { at: cuff - .022, spread: .014, count: 9, height: .0032, length: .08, wide: .011 }]);
  tube(a, { from: -.012, to: cuff, rows: look.camo ? 15 : 22, sides: look.camo ? 14 : 24, colours: look.camo || [look.suit], camo: pattern(look),
    shape: profile([[-.02, 0, 0, .055, .053], [.05, 0, -.002, .058, .054], [.12, 0, -.002, .053, .048], [.19, 0, 0, .047, .040], [cuff - .02, 0, 0, .0435, .0365], [cuff, 0, 0, .0385, .0318]]),
    fold: (u, s) => loose(u, s) * (worn ? 1 - Math.exp(-(((s - dial) / .017) ** 2)) : 1) });
  // gathered cuff with its hook-and-loop tab
  band(a, look.trim, cuff - .003, cuff + .004, .0395, .0405, flat); band(a, look.trim, cuff + .004, L - .003, .0405, .0392, flat);
  hem(a, look.trim, L - .003, .0392, '#14170f', flat);
  const tab = side < 0 ? .30 : .70;
  a.grid(a.root, 'crew', look.dark, 6, 1, (u, v) => { const t = (tab - .5 + .19 * (u - .5) + .25) * tau, r = .0421; return [r * Math.cos(t), r * flat * Math.sin(t), -(cuff + .008 + v * .018)]; }, { reverse: true });
  if (worn) watch(a, dial, .0440, flat);
  return a;
}

/** Upper arm: elbow at the origin, shoulder at -length. Its round end is the elbow, on which the forearm turns. */
export function upperArm(look, { side = 1, length = .28 } = {}) {
  const a = part();
  const L = length;
  tube(a, { from: 0, to: L + .070, rows: look.camo ? 13 : 16, sides: look.camo ? 16 : 20, colours: look.camo || [look.suit], camo: pattern(look),
    shape: profile([[0, 0, 0, .0555, .0545], [.06, 0, 0, .063, .061], [.16, 0, 0, .069, .068], [L - .03, 0, 0, .076, .080], [L + .02, 0, 0, .074, .080], [L + .055, 0, 0, .048, .052], [L + .070, 0, 0, .002, .002]]),
    fold: folds(side < 0 ? 13 : 17, [{ at: .03, spread: .04, count: 10, height: .0050 }, { at: .15, spread: .08, count: 7, height: .0032 }]) });
  a.ellipsoid(a.root, 'crew', look.camo ? look.camo[0] : linear(look.suit).map(v => v * .9), [0, 0, 0], [.0556, .0546, .0556], { sides: 18, rings: 9 });
  if (!look.jacket && side < 0) {          // pen pocket of a flight suit, on the left arm
    const y = .067;
    a.box(a.root, 'crew', look.trim, [0, y, -.155], [.052, .010, .118], { radius: .004 });
    a.box(a.root, 'crew', look.dark, [0, y + .005, -.115], [.050, .003, .005]);
    for (const x of [-.012, .002, .014]) a.rod(a.root, 'crew', x < 0 ? '#23292c' : x < .01 ? '#8f9598' : '#2c3a55', [x, y + .006, -.10], [x, y + .003, -.058], .0036, { endRadius: .0034, sides: 8 });
  }
  return a;
}

/** Thigh: hip at the origin, knee joint at -length, the cloth turns down over the knee. */
export function thigh(look, { side = 1, length = .43 } = {}) {
  const a = part(), L = length, bend = .075, arc = bend * Math.PI / 2 * .8, end = L - .02 + arc + .05;
  const path = s => {
    const t = clamp((s - (L - .02)) / arc) * Math.PI / 2 * .8, over = Math.max(0, s - (L - .02) - arc), at = Math.min(s, L - .02);
    const ahead = [0, -Math.sin(t), -Math.cos(t)];
    return { at: add([0, -bend * (1 - Math.cos(t)), -at - bend * Math.sin(t)], ahead, over), up: [0, Math.cos(t), -Math.sin(t)] };
  };
  const seat = u => smooth(-.45, -1, Math.sin(u * tau));     // flat where it lies on the cushion
  const f = folds(side < 0 ? 23 : 31, look.jacket
    ? [{ at: .03, spread: .05, count: 9, height: .0060, length: .2 }, { at: L - .03, spread: .05, count: 6, height: .0030, length: .2 }]
    : [{ at: .03, spread: .06, count: 11, height: .0075, length: .2, wide: .024 }, { at: .22, spread: .10, count: 8, height: .0036, wide: .028 }, { at: L - .02, spread: .055, count: 11, height: .0050 }]);
  const crease = u => look.jacket ? .0052 * Math.exp(-(((u - .25) / .022) ** 2)) : 0;
  tube(a, { from: 0, to: end, rows: look.camo ? 17 : 25, sides: look.camo ? 16 : 24, colours: look.camo || [look.legs || look.suit], camo: pattern(look), path,
    shape: profile([[0, 0, 0, .096, .086], [.12, 0, 0, .093, .083], [.26, side * .002, 0, .084, .078], [L - .06, side * .003, 0, .074, .072], [L, side * .003, 0, .072, .072], [end - .035, side * .003, 0, .068, .070], [end, side * .003, 0, .054, .055]]),
    fold: (u, s) => f(u, s) * (1 - .8 * seat(u)) - .014 * seat(u) * smooth(L, L - .1, s) + crease(u) });
  if (look.jacket) return a;
  // map pocket with its zip on top of the thigh
  const top = z => .079 - z * .012, zip = [];
  a.box(a.root, 'crew', look.trim, [side * .012, top(.20) + .003, -.235], [.092, .012, .150], { radius: .005, rotation: [.030, 0, -side * .10] });
  for (let i = 0; i <= 8; i++) zip.push([side * (-.024 + .0035 * i), top(.2) + .0125 - .0005 * i, -.175 - .0145 * i]);
  a.cable(a.root, 'crew', look.dark, zip, .0024, { sides: 5, steps: 10 });
  a.box(a.root, 'crew', '#8d8f86', zip[0], [.004, .003, .012], { rotation: [0, .2, 0] });
  return a;
}

/** Shin: knee at the origin, ankle at -length. */
export function shin(look, { side = 1, length = .40 } = {}) {
  const a = part(), end = length + (look.jacket ? .010 : -.045);
  tube(a, { from: -.02, to: end, rows: look.camo ? 10 : 14, sides: look.camo ? 14 : 18, colours: look.camo || [look.legs || look.suit], camo: pattern(look),
    shape: look.jacket ? profile([[-.02, 0, 0, .066, .066], [.12, 0, 0, .068, .070], [end - .06, 0, 0, .062, .070], [end, 0, 0, .060, .070]])
      : profile([[-.02, 0, 0, .064, .066], [.10, 0, 0, .066, .068], [.24, 0, 0, .058, .060], [end - .03, 0, 0, .056, .058], [end, 0, 0, .050, .052]]),
    fold: folds(side < 0 ? 41 : 43, [{ at: .04, spread: .06, count: 8, height: .0040 }, { at: end - .06, spread: .05, count: 9, height: .0050 }]), shade: .96 });
  return a;
}

/** Flying boot or black shoe: origin under the ball of the foot, sole on y = 0, toe to -Z. Ankle joint at ANKLE. */
export const ANKLE = [0, .098, .118];
export async function boot(look, { side = 1 } = {}) {
  const a = part(), shoe = !!look.jacket, l = (p, q, ra, rb) => ({ a: p, b: q, ra, rb });
  const last = [l([side * .004, .030, .118], [side * .002, .036, .010], .031, .036), l([side * .002, .036, .010], [-side * .006, .029, -.062], .038, .026),
    l([0, .050, .112], [-side * .002, .046, .010], .034, .036), l([0, .060, .112], shoe ? [0, .118, .122] : [0, .215, .150], .034, shoe ? .040 : .046), l([0, .075, .090], [0, .050, .025], .033, .030)];
  const field = p => Math.max(last.reduce((d, q) => blend(d, limb(p, q), .022), Infinity), .004 - p[1]);
  const sole = p => {
    const x = p[0] + side * .002, z = p[2], w = z < .02 ? .047 - Math.max(0, -.03 - z) * .55 : .047 - .010 * smooth(.02, .06, z) ;
    const d = Math.max(Math.abs(x) - w, Math.abs(z - .028) - .118 + (x * x) * 5);
    return Math.max(d, p[1] - (z > .072 ? .020 : .015), -p[1] - (z > .072 ? .008 : 0));
  };
  const onto = p => add(p, gradient(field, p), -field(p));
  const upper = cut(await reduce(extract(field, [-.07, -.01, -.11], [.07, .275, .22], .0032), field, 620), shoe ? p => -1 : p => p[1] - .150 + .12 * (p[2] - .12), onto);
  mesh(a, upper.points, upper.index, upper.points.map(p => gradient(field, p, .0015)), (p, i) => {
    const n = gradient(field, p, .0015), c = linear(upper.zone[i] ? look.sock || look.boot : look.boot);
    return c.map(v => v * (.62 + .38 * smooth(0, .05, p[1])) * (upper.edge[i] ? .7 : 1) * (n[1] < -.5 ? .5 : 1));
  });
  const under = await reduce(extract(sole, [-.07, -.016, -.11], [.07, .03, .17], .0035), sole, 190);
  mesh(a, under.points, under.index, under.points.map(p => gradient(sole, p, .0012)), () => linear('#17191a'));
  const lace = shoe ? [] : Array.from({ length: 7 }, (_, i) => .045 - i * .0165);
  lace.forEach((_, i) => {
    const t = i / 6, z = .020 + .092 * t * (1 - .15 * t), y0 = [0, .12, z - .10];
    let p = y0; for (let k = 0; k < 60 && field(p) > .0008; k++) p = add(p, unit([0, -.72 + .5 * t, .70 * t + .12]), Math.max(field(p) * .8, .0004));
    a.rod(a.root, 'crew', '#22262a', add(p, [-.017, -.002, 0]), add(p, [.017, -.002, .003]), .0022, { sides: 6 });
  });
  return a;
}
