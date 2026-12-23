// What the pilot sees of the canopy bow: a pressed and folded lining over the plain black band of the exterior
// (body.mjs, glazing), with its joints, bolts, latches and placards. It is a node of the cockpit and opens with the canopy
// (`cockpit_arch`, src/aircraft/airshow-rig.js). It grows aft, towards the eye: ahead it covers
// a narrow strip beside the black band and no more.
import * as THREE from 'three';
import { bow, canopyEnd, hinge } from './body.mjs';

const seal = '#0d1115', graphite = '#262d34', panel = '#363f47', worn = '#7b868d', steel = '#59646c', bright = '#a3adb2';
const SIZE = .57;                                  // metres from the middle of the arch to the glass, about
// t: -1 at the left sill, 1 at the right one. r: metres in from the outer edge. d: metres aft of the middle of the bow.
const at = (t, r, d) => bow(d, .004 + .992 * (t + 1) / 2, .988 - r / SIZE);
const minus = (a, b) => a.map((v, i) => v - b[i]);
/** Axes at a point of the arch: x along it (to the right), y inwards to the pilot's head, z aft. */
function axes(t, r, d) {
  const o = at(t, r, d), x = new THREE.Vector3(...minus(at(t + .004, r, d), at(t - .004, r, d))).normalize();
  const z = new THREE.Vector3(...minus(at(t, r, d + .004), at(t, r, d - .004))).normalize(), y = z.clone().cross(x).normalize();
  z.crossVectors(x, y);
  return { quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)),
    at: (u, v, w) => o.map((c, i) => c + u * x.getComponent(i) + v * y.getComponent(i) + w * z.getComponent(i)), y: y.toArray(), z: z.toArray() };
}

// Section from the glass round to the front of the inner face. Every step is a fold of its own with a hard edge; the
// narrow light ones are the edges where hands have rubbed the paint off.
const FOLDS = [
  [.001, .030], [.001, .066, graphite], [.004, .0735, panel], [.0055, .0748, worn], [.0155, .0748, panel], [.0168, .0738, worn],
  [.0172, .064, seal], [.0212, .063, '#171c21'], [.0218, .0705, graphite], [.0232, .0718, worn], [.0305, .0700, panel], [.0345, .0655, panel],
  [.0358, .0635, worn], [.0365, .0420, graphite], [.0378, .0405, worn], [.0378, .0020, panel], [.0365, .0005, worn], [.0365, -.030, graphite], [.033, -.036, seal],
];

// Only what can be seen: a flat washer and the sides and top of a six-sided head.
function bolt(a, part, p, n, size = 1, shiny = false) {
  const z = new THREE.Vector3(...n), x = new THREE.Vector3(...(Math.abs(n[0]) < .8 ? [1, 0, 0] : [0, 1, 0])).cross(z).normalize(), y = z.clone().cross(x);
  const at = (t, r, h) => p.map((v, i) => v + size * (r * (Math.cos(t) * x.getComponent(i) + Math.sin(t) * y.getComponent(i)) + h * n[i])), tau = 2 * Math.PI;
  a.grid(part, 'soft', seal, 8, 1, (u, v) => at(u * tau, v ? .0044 : .0064, .0004));
  a.grid(part, 'metal', shiny ? bright : steel, 6, 1, (u, v) => at(u * tau, v ? .0038 : .0050, v ? .0017 : .0002), { wrapU: true });
  a.face(part, 'metal', shiny ? bright : steel, Array.from({ length: 6 }, (_, i) => at(i / 6 * tau, .0038, .0017)));
}

export function arch(a, label, REG) {
  const part = a.node('cockpit_arch', hinge);
  for (let i = 1; i < FOLDS.length; i++) {
    const [p, q] = [FOLDS[i - 1], FOLDS[i]], edge = q[2] === worn;
    // Rubbed edges are not even: bare on some stretches, still painted on others.
    const base = new THREE.Color(q[2]), under = new THREE.Color(panel);
    a.grid(part, 'soft', (_, k) => {
      if (!edge) return base.toArray();
      const s = (k % 45) * 1.45, w = .5 + .5 * Math.sin(s * 1.9 + i * 2.3) * Math.sin(s * .61 + i);
      return under.clone().lerp(base, .25 + .75 * w).toArray();
    }, 44, 1, (u, v) => { const [r, d] = v ? q : p; return at(2 * u - 1, r, d); }, { reverse: true });
  }
  for (const t of [-1, 1]) a.face(part, 'soft', graphite, FOLDS.map(([r, d]) => at(t, r, d)));         // its cut ends, seen when it is open
  const line = (from, to, r, d, n = 40) => Array.from({ length: n + 1 }, (_, i) => at(from + (to - from) * i / n, r, d));
  // The rubber in the groove, and the lead of the clearing charge in its clips along the inner face.
  a.cable(part, 'soft', '#20262b', line(-.985, .985, .0192, .0665), .0026, { sides: 4, steps: 44 });
  a.cable(part, 'soft', '#8d8468', line(-.955, .955, .0405, .0105), .0026, { sides: 4, steps: 44 });
  for (let i = -6; i <= 6; i++) {
    const f = axes(i / 6.6, .0378, .0105);
    a.box(part, 'metal', steel, f.at(0, .0022, 0), [.010, .0062, .0135], { quaternion: f.quaternion });
    a.rod(part, 'metal', bright, f.at(0, .004, .0092 - .0165), f.at(0, .0062, .0092 - .0165), .0024, { sides: 5, open: true });
  }
  const joints = [.27, .67], signs = [.475], foot = .87;
  const busy = t => [...joints, ...signs, foot].some((c, i) => Math.abs(Math.abs(t) - c) < (i === 2 ? .085 : .05));
  for (let i = -14; i <= 14; i++) {
    const t = i / 15;
    if (busy(t)) continue;
    const f = axes(t, .0105, .0748);
    bolt(a, part, f.at(0, 0, 0), f.z, 1, i % 4 === 0);
  }
  for (const s of [-1, 1]) {
    for (const c of joints) {                      // strap over the joint between two pressings
      const f = axes(s * c, .018, .0745), block = (mat, tint, u, v, w, size, radius) => a.box(part, mat, tint, f.at(u, v, w), size, { quaternion: f.quaternion, radius });
      block('soft', '#1c2228', 0, .001, .000, [.060, .040, .010]);
      block('soft', '#4b555d', 0, .001, .0045, [.052, .034, .006], .0025);
      for (const u of [-.017, .017]) for (const v of [-.0095, .0105]) bolt(a, part, f.at(u, v, .0076), f.z, .8, v > 0);
      const g = axes(s * c, .0375, .030);
      a.box(part, 'soft', '#4b555d', g.at(0, .0008, 0), [.052, .005, .046], { quaternion: g.quaternion, radius: .002 });
    }
    for (const [c, region, long] of [[signs[0] - .047, REG.latch, .050], [signs[0] + .04, REG.hazard, .062]]) {
      const f = axes(s * c, .0275, .0716), w = .0062, p = (u, v) => f.at(u, v, .0008);
      // Along the arch, the head of the letters towards the glass.
      label(part, [p(-long / 2, -w), p(long / 2, -w), p(long / 2, w), p(-long / 2, w)], region);
    }
    // Latch at the foot: housing, hook and its roller.
    const f = axes(s * foot, .020, .076), box = (mat, tint, u, v, w, size, radius = 0) => a.box(part, mat, tint, f.at(u, v, w), size, { quaternion: f.quaternion, radius });
    box('soft', '#2b333a', 0, .002, .002, [.094, .044, .022], .005);
    box('soft', '#12171c', 0, .003, .0135, [.074, .022, .004]);
    box('metal', '#87929a', s * .006, .003, .0155, [.044, .010, .010], .003);
    a.rod(part, 'metal', bright, f.at(-s * .021, -.009, .0165), f.at(-s * .021, .015, .0165), .0052, { sides: 10 });
    for (const u of [-.040, .040]) for (const v of [-.013, .017]) bolt(a, part, f.at(u, v, .013), f.z, .75, true);
  }
}

// The closed end of the canopy from inside: a folded edge along the glass, a dark lining with two ribs and the wall at the spine.
// Its outside belongs to the exterior, which draws outer faces only.
export function canopyTail(a) {
  const part = a.nodes.get('cockpit_arch');
  const rows = [[.004, .958], [.030, .952, panel], [.0335, .949, worn], [.044, .934, graphite], [.45, .934, '#1a2026'], [1, .934, '#12171b'], [1, .45, '#0e1216'], [1, .02, '#0e1216']];
  const strip = (p, q, n) => a.grid(part, 'soft', q[2], n, 1, (u, v) => { const [t, k] = v ? q : p; return canopyEnd(t, .004 + .992 * u, k); }, { reverse: true });
  strip([-.006, 1], [.006, .948, seal], 34);                       // in the steps of the glass (body.mjs), so that no light comes in between
  for (let j = 1; j < rows.length; j++) strip(rows[j - 1], rows[j], 20);
  for (const t of [.36, .70]) a.cable(part, 'soft', graphite, Array.from({ length: 15 }, (_, i) => canopyEnd(t, .02 + .96 * i / 14, .929)), .0075, { sides: 4, steps: 18 });
}
