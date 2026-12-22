// A hand that holds a control. Bones of a grown man; the fingers close joint by joint until they touch the control, the
// body is one continuous surface. Everything is worked out for the right hand; the left one is its mirror image.
//
// Frame of a grip (game axes: x right, y up, -Z ahead; metres), the same for a stick in the middle and at the side:
//   stick     origin on the axis of the grip at mid-palm, axis along +Y                             (radius about 24 mm)
//   yoke      the same on the upright horn of a control wheel                                       (radius about 18 mm)
//   throttle  origin in the middle of a fighter's throttle head, seen as a block 66 × 62 × 92 mm, palm from above
//   lever     origin in the middle of an airliner's pair of thrust lever knobs, 104 × 44 × 42 mm, palm from above
//   twist     origin on the axis of a collective's twist grip at mid-palm, axis along -Z            (radius about 26 mm)
import * as THREE from 'three';
import { add, sub, dot, cross, unit, lerp, clamp, smooth, blend, limb, gradient, extract, reduce, cut } from './surface.mjs';

const rod = (axis, r, r2 = r) => p => {
  const [u, v] = axis === 'y' ? [p[0], p[2]] : [p[0], p[1]];
  return (Math.hypot(u / r, v / r2) - 1) * Math.min(r, r2);
};
const block = (w, h, d, round) => p => {
  const q = [Math.abs(p[0]) - w / 2 + round, Math.abs(p[1]) - h / 2 + round, Math.abs(p[2]) - d / 2 + round];
  return Math.hypot(...q.map(v => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - round;
};

// ahead: from the wrist to the knuckles; back: out of the back of the hand; hold: the point of the palm (towards the thumb,
// ahead) that lies on the grip's origin; elbow: from the wrist; thumb: its three bones (all in x, y, z of the grip frame). ease: how far a finger stays off the control.
const POSES = {
  stick: { control: rod('y', .0225, .0265), ahead: [.10, .16, -.98], back: [.96, .16, .16], hold: [.004, .062], elbow: [.10, -.10, .99],
    thumb: [[-.52, .52, -.66], [-.62, .36, -.70], [-.56, .18, -.81]], ease: [.006, 0, 0, 0] },
  yoke: { control: rod('y', .0165, .019), ahead: [-.16, .12, -.98], back: [.93, .20, .30], hold: [.004, .060], elbow: [.26, -.22, .94],
    thumb: [[-.58, .48, -.62], [-.74, .52, -.42], [-.72, .42, -.55]], ease: [0, 0, 0, 0] },
  throttle: { control: block(.066, .062, .092, .017), ahead: [.06, -.10, -.99], back: [.10, .99, -.06], hold: [.004, .074], elbow: [.08, .02, 1],
    thumb: [[-.80, -.24, -.55], [-.36, -.50, -.79], [-.02, -.46, -.89]], ease: [0, 0, 0, 0] },
  lever: { control: block(.104, .044, .042, .014), ahead: [.05, -.12, -.99], back: [.05, .99, -.12], hold: [.002, .086], elbow: [.08, .06, 1],
    thumb: [[-.72, -.36, -.60], [-.30, -.66, -.69], [.10, -.62, -.78]], ease: [0, 0, 0, 0] },
  twist: { control: rod('z', .0255), ahead: [.84, .10, -.53], back: [-.18, .96, -.10], hold: [.002, .060], elbow: [-.10, .42, .90],
    thumb: [[-.34, -.20, -.92], [-.10, -.30, -.95], [.16, -.26, -.95]], ease: [0, 0, 0, 0] },
};
export const GRIPS = Object.keys(POSES);

// Knuckle: towards the thumb, towards the back, ahead of the wrist. Then the three bones, their radii and the splay (deg).
const FINGERS = [
  { root: [.027, .003, .091], bones: [.046, .027, .019], radii: [.0109, .0099, .0091, .0079], splay: 3 },
  { root: [.006, .005, .094], bones: [.050, .031, .020], radii: [.0111, .0101, .0093, .0081], splay: 0 },
  { root: [-.0145, .002, .087], bones: [.046, .029, .020], radii: [.0105, .0096, .0089, .0077], splay: -3 },
  { root: [-.032, -.006, .077], bones: [.037, .022, .018], radii: [.0095, .0087, .0080, .0069], splay: -7 },
];
const turn = (v, axis, a) => new THREE.Vector3(...v).applyAxisAngle(new THREE.Vector3(...unit(axis)), a).toArray();
const deg = Math.PI / 180;

/** Bones of the right hand around the control: palm, webs, fingers, thumb, cuff (limbs), wrist and elbow direction. */
function grasp(grip, { control = POSES[grip].control, bare, elbow: point }) {
  const pose = POSES[grip], F = unit(pose.ahead), D = unit(sub(pose.back, F.map(v => v * dot(pose.back, F)))), L = cross(D, F);
  const thin = bare ? .94 : 1.02, size = r => r * thin;
  let wrist = [0, 0, 0];
  const at = ([l, d, f]) => add(add(add(wrist, L, l), D, d), F, f);
  const part = (a, b, ra, rb) => ({ a: at(a), b: at(b), ra: size(ra), rb: size(rb) });
  const palmOf = () => [
    part([.013, .001, .010], FINGERS[0].root, .0165, .0128), part([.004, .002, .008], FINGERS[1].root, .0168, .0130),
    part([-.006, .001, .008], FINGERS[2].root, .0165, .0124), part([-.014, -.002, .010], FINGERS[3].root, .0160, .0114),
    part([.022, -.010, .078], [-.028, -.013, .066], .0098, .0092),              // pad below the fingers
    part([-.017, -.009, .020], [-.030, -.012, .058], .0150, .0118),             // ball of the little finger
  ];
  const reach = l => Array.from({ length: 9 }, (_, i) => control(lerp(l.a, l.b, i / 8)) - l.ra + (l.ra - l.rb) * i / 8);
  // press the palm on the control
  let depth = .06;
  const seat = () => { wrist = add(add(L.map(v => -v * pose.hold[0]), F, -pose.hold[1]), D, depth); };
  for (seat(); depth > -.02 && Math.min(...palmOf().flatMap(reach)) > .0006; depth -= .0005) seat();
  const palm = palmOf();

  const close = (from, dir, hinge, length, ra, rb, first, last, gap) => {
    let best = first;
    for (let a = first; a <= last; a += 1) {
      const l = { a: from, b: add(from, turn(dir, hinge, a * deg), length), ra, rb };
      if (Math.min(...reach(l).slice(2)) < gap) break;
      best = a;
    }
    return best;
  };
  const chain = (from, dir, hinge, bones, radii, limits, gap) => {
    const out = [];
    let total = 0;
    bones.forEach((length, k) => {
      const [ra, rb] = [size(radii[k]), size(radii[k + 1])];
      total = close(from, dir, hinge, length, ra, rb, total + limits[k][0], total + limits[k][1], gap);
      const way = turn(dir, hinge, total * deg), b = add(from, way, length);
      out.push({ a: from, b, ra, rb, way, up: cross(way, hinge) });
      from = b;
    });
    return out;
  };
  const fingers = FINGERS.map((f, i) => {
    const ahead = turn(F, D, f.splay * deg);
    return chain(at(f.root), ahead, unit(cross(D, ahead)), f.bones, f.radii, [[4, 95], [6, 104], [4, 66]], .0006 + pose.ease[i]);
  });
  const base = at([.020, -.007, .020]), t = pose.thumb.map(unit);
  const thumb = [];
  let from = base;
  [[.046, .0168, .0134, 20], [.034, .0128, .0116, 58], [.024, .0116, .0092, 62]].forEach(([length, ra, rb, limit], k) => {
    // out of the control first, then down on it
    let way = t[k];
    const gap = () => Math.min(...reach({ a: from, b: add(from, way, length), ra: size(ra), rb: size(rb) }).slice(k ? 3 : 5));
    const swing = a => {
      const out = gradient(control, add(from, way, length), .002), axis = cross(way, out);
      if (Math.hypot(...axis) > .05) way = unit(turn(way, axis, a * deg));
    };
    for (let i = 0; i < 90 && gap() < .0004; i++) swing(1);
    for (let i = 0; i < limit && gap() > .0014; i++) swing(-1);
    const end = add(from, way, length);
    thumb.push({ a: from, b: end, ra: size(ra), rb: size(rb), way });
    from = end;
  });
  const [first] = thumb;
  for (const b of thumb) { const up = gradient(control, lerp(b.a, b.b, .6), .002); b.up = unit(sub(up, b.way.map(v => v * dot(up, b.way)))); }
  const web = (a, b, r) => ({ a, b, ra: size(r), rb: size(r) });
  const webs = [0, 1, 2].map(i => web(add(fingers[i][0].a, fingers[i][0].way, .015), add(fingers[i + 1][0].a, fingers[i + 1][0].way, .014), .0082));
  webs.push(web(lerp(first.a, first.b, .8), lerp(palm[0].a, palm[0].b, .72), .0088));
  const elbow = unit(point ? sub(point, wrist) : pose.elbow), across = unit(cross(elbow, D));
  const cuff = [-1, 1].map(s => ({ a: add(add(wrist, across, s * .0095), F, .010), b: add(add(wrist, across, s * .0070), elbow, .003),
    ra: size(.0172), rb: size(.0168) }));       // ends round at the wrist: the forearm (cloth.mjs) turns on it
  return { palm, webs, fingers, thumb, cuff, wrist, elbow, control, F, D, L };
}

/** Distance to the hand's surface. */
function bodyOf(h) {
  const digits = [...h.fingers, h.thumb], bump = digits.map((f, i) => f.slice(1).map((b, k) =>
    ({ a: b.a, b: add(b.a, b.way, .001), ra: b.ra * (i === 4 ? 1.03 : 1.05), rb: b.ra * 1.02 })));
  return p => {
    let base = Infinity;
    for (const l of h.palm) base = blend(base, limb(p, l), .010);
    for (const l of h.cuff) base = blend(base, limb(p, l), .012);
    base = blend(base, limb(p, h.webs[3]), .014);
    for (let i = 0; i < 3; i++) base = blend(base, limb(p, h.webs[i]), .007);
    let out = Infinity;
    digits.forEach((f, i) => {
      let d = Infinity;
      for (const l of f) d = blend(d, limb(p, l), .003);
      for (const l of bump[i]) d = blend(d, limb(p, l), .003);
      out = Math.min(out, blend(base, d, i === 4 ? .011 : .008));
    });
    return Math.min(out, base);
  };
}

/** How far a point lies on the back (positive) or the inside of its finger or palm, about -1 … 1. */
function sideOf(h) {
  const limbs = [...h.palm.slice(0, 4).map(l => ({ ...l, up: h.D })), ...h.cuff.map(l => ({ ...l, up: h.D })),
    ...h.fingers.flat(), ...h.thumb];
  return p => {
    let s = 0, w = 0;
    for (const l of limbs) {
      const d = limb(p, l);
      if (d > .02) continue;
      const k = Math.exp(-Math.max(d, -.002) / .003), ab = sub(l.b, l.a), t = clamp(dot(sub(p, l.a), ab) / dot(ab, ab));
      s += k * dot(sub(p, lerp(l.a, l.b, t)), l.up) / l.ra; w += k;
    }
    return w ? s / w : 0;
  };
}

function nailOf(h) {
  const tips = [...h.fingers.map(f => f[2]), h.thumb[2]];
  return p => {
    let best = 1;
    for (const [i, l] of tips.entries()) {
      const side = cross(l.way, l.up), q = sub(p, add(l.b, l.way, -.0005)), up = dot(q, l.up);
      if (up < 0) continue;
      const w = i === 4 ? .0074 : i === 3 ? .0044 : .0056, len = i === 4 ? .0088 : i === 3 ? .0056 : .0070;
      best = Math.min(best, Math.hypot(dot(q, side) / w, dot(q, l.way) / len) - 1 + smooth(.004, .001, up));
    }
    return best;
  };
}

/**
 * Mesh of a hand: { geometry (position, normal), colour (linear rgb per vertex), wrist, elbow, triangles }.
 * paint: { back, palm, cuff } for a glove, { skin, knuckle, nail } for a bare hand (linear rgb). elbow: where the elbow is
 * (a point in the grip's frame); default: the direction in POSES. The hand ends round at the wrist, the lower forearm is part
 * of the sleeve (cloth.mjs), so the two turn on each other over the whole travel of a control.
 */
export async function hand(grip, { side = 1, paint, bare = !!paint.skin, triangles = 2700, control, elbow } = {}) {
  if (!POSES[grip]) throw new Error('Unknown grip ' + grip);
  const h = grasp(grip, { control, bare, elbow: elbow && [elbow[0] * side, elbow[1], elbow[2]] }), field = bodyOf(h);
  const all = [...h.palm, ...h.cuff, ...h.webs, ...h.fingers.flat(), ...h.thumb], lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const l of all) for (const q of [l.a, l.b]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k] - .022); hi[k] = Math.max(hi[k], q[k] + .022); }
  const onto = p => add(p, gradient(field, p), -field(p));
  let mesh = await reduce(extract(field, lo, hi, .0018), field, bare ? triangles : triangles * .84);
  const back = sideOf(h), nail = nailOf(h);
  // back of the glove: thin cloth; inside: leather, up to a seam along the fingers. Knitted cuff behind the wrist.
  const knit = p => dot(sub(p, h.wrist), h.elbow) - .004;
  mesh = cut(mesh, bare ? p => -nail(p) : p => back(p) + .12, onto);
  if (!bare) mesh = cut(mesh, knit, onto);
  const hollow = (p, n) => {              // light that reaches the surface between the fingers and next to the control
    let sum = 0;
    for (const d of [.003, .008, .017, .03]) { const q = add(p, n, d); sum += clamp(Math.min(field(q), h.control(q) + .001) / d); }
    return sum / 4;
  };
  const joints = [...h.fingers.flatMap(f => f.slice(0, 2).map(b => b.b)), ...h.fingers.map(f => f[0].a), h.thumb[0].b, h.thumb[1].b];
  const position = [], normal = [], colour = [];
  mesh.points.forEach((p, i) => {
    const n = gradient(field, p, .0011), z = mesh.zone[i], shade = .40 + .60 * hollow(p, n), b = back(p);
    let c;
    if (bare) {
      const near = Math.min(...joints.map(j => Math.hypot(...sub(p, j)))), red = b > .2 ? smooth(.017, .006, near) : .45 * smooth(-.1, -.6, b);
      c = z ? paint.nail : lerp(paint.skin, paint.knuckle, red);
      if (!z && b < -.2) c = c.map(v => v * 1.09);
    } else c = z & 1 ? paint.cuff : z & 2 ? paint.back : paint.palm;
    position.push(p[0] * side, p[1], p[2]); normal.push(n[0] * side, n[1], n[2]);
    colour.push(c.map(v => clamp(v * shade * (mesh.edge[i] ? bare ? .86 : .66 : 1))));      // seam, edge of a nail
  });
  const index = side < 0 ? mesh.index.map((v, i, a) => a[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]) : mesh.index;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  const mirror = ([x, y, z]) => [x * side, y, z];
  return { geometry, colour, wrist: mirror(h.wrist), elbow: mirror(h.elbow), natural: mirror(unit(POSES[grip].elbow)), triangles: index.length / 3,
    // (test) how near each finger, and last the thumb, comes to the control; negative: inside
    contact: [...h.fingers, h.thumb.slice(1)].map(f => Math.min(...f.flatMap(l => [.25, .5, .75, 1].map(t =>
      h.control(lerp(l.a, l.b, t)) - l.ra + (l.ra - l.rb) * t)))) };
}
