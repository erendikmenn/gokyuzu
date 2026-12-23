// Landing gear of the F-16C in the game's axes (x right, y up, -Z ahead, metres), gear down: legs, wheels, brakes, folding
// links, wells and the inside of the doors. Measured against openly licensed photographs (listed below):
// the main gear is a tripod (shock strut outboard, a long truss from the keel, a folding drag brace ahead), the nose leg has a
// fork with one arm on the right, one door hinged on the right closes the nose well and carries both landing lights.
// Sizes that no source gives (pipes, boxes, ribs) are estimates from the same photographs. On flickr.com/photos/:
//   mark233/8442201744 (CC BY 2.0), makeit3d/5973557558 and pmarkham/51980310228, 51980519609 (CC BY-SA 2.0), hisgett/41840633475,
//   41840637855, 42757477141 (CC BY 2.0), thescang/7979625163 to 7981103722, 8129390031 to 8129416824, 10913537696 (public domain)
import * as THREE from 'three';

const C = { white: '#e2e3de', cream: '#cfd1ca', worn: '#aeb0a9', steel: '#878d91', dark: '#33373b', hose: '#151619', label: '#1a1d22', chrome: '#d4d8da',
  brass: '#8f7a48', rubber: '#1c1d1f', tread: '#262729', groove: '#0b0c0d', hole: '#101114', disc: '#4c5054', red: '#a8252b', blue: '#2d465e', pan: '#b4b9b7' };
const V = (p) => new THREE.Vector3(...p), rgb = (c) => new THREE.Color(c).toArray(), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a.map((x, i) => x + t * (b[i] - x)), add = (a, b, k = 1) => a.map((x, i) => x + k * b[i]), tau = 2 * Math.PI;
const unit = (a, b) => V(b).sub(V(a)).normalize();
export const D = 'gear_detail', CHROME = 'gear_piston';

// Fixed points (right side). T and K carry the leg: the line through them is the axis the shipped leg turns about
// (f16_gear.py MAIN_RETRACT_AXIS_R), K lies 1.5 cm above it inside its fitting.
export const MAIN = { trunnion: [.700, -.720, .285], keel: [.333, -.856, .370], axle: [1.000, -1.560, .505], toe: [.985, -1.632, .500], wheel: [1.180, -1.575, .513],
  R: .3525, half: .111, rim: .184, brace: [.300, -.600, -.500] };
export const NOSE = { trunnion: [0, -.900, -3.355], fork: [0, -1.380, -3.435], wheel: [0, -1.688, -3.481], R: .2286, half: .0725, rim: .102, brace: [0, -.790, -2.480] };
export const WELL = { main: { x: [.045, .780], z: [-1.075, .435], roof: () => -.285 }, nose: { x: [-.255, .255], z: [-3.435, -2.275], roof: (z) => -.890 + .150 * clamp((z + 3.10) / .84) } };     // (nose: just under the intake duct, which hangs lowest in front)

/** Drawing tools for one node: everything is mirrored for the left side; `shade(p)` darkens what lies deep in the wells. */
function pen(a, node, side = 1, shade = () => 1) {
  const m = ([x, y, z]) => [side * x, y, z];
  const tint = (c) => { const q = rgb(c); return (p) => q.map((v) => v * shade(p)); };
  const t = {
    m, tint,
    rod: (p, q, r, c, o = {}) => a.rod(node, o.mat || D, tint(c), m(p), m(q), r, { sides: 12, ...o }),
    ring: (p, axis, r, tube, c, o = {}) => a.ring(node, D, tint(c), m(p), m(axis), r, tube, { sides: 20, rings: 6, ...o }),
    cable: (points, r, c, o = {}) => a.cable(node, D, tint(c), points.map(m), r, { sides: 5, ...o, steps: Math.ceil((o.steps || points.length * 3) * .6) }),
    ball: (p, r, c) => a.ellipsoid(node, D, tint(c), m(p), [r, r, r], { sides: 12, rings: 8 }),
    // a box whose length runs from p to q; `up` gives the direction of its height
    beam(p, q, height, width, c, { up = [0, 1, 0], radius = 0 } = {}) {
      const P = V(m(p)), Q = V(m(q)), x = Q.clone().sub(P), length = x.length(), u = V(m(up));
      x.normalize(); u.addScaledVector(x, -u.dot(x)).normalize();
      const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, x.clone().cross(u)));
      a.box(node, D, tint(c), P.add(Q).multiplyScalar(.5).toArray(), [length, height, width], { quaternion, radius });
    },
    box: (p, size, c, radius = 0) => a.box(node, D, tint(c), m(p), size, { radius }),
    // a flat oval (a lightening hole, seen as a dark spot): half axes l along `along`, s across, facing `normal`
    oval(p, along, normal, l, s, c) {
      const x = V(m(along)).normalize(), n = V(m(normal)); n.addScaledVector(x, -n.dot(x)).normalize();
      a.ellipsoid(node, D, tint(c), m(p), [l, .0025, s], { sides: 10, rings: 2, quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n, x.clone().cross(n))) });
    },
    // turned about the x axis through c: profile of [x, radius, colour]
    turned(c, profile, { sides = 34, out = 1 } = {}) {
      const colors = profile.map((p) => rgb(p[2])), n = sides + 1;
      a.grid(node, D, (p, i) => { const q = colors[Math.floor(i / n)]; return q.map((v) => v * shade(p)); }, sides, profile.length - 1, (u, v, i, j) => {
        const [x, r] = profile[j], k = u * tau;
        return m([c[0] + x * out, c[1] + Math.cos(k) * r, c[2] + Math.sin(k) * r]);
      }, { wrapU: true, reverse: side * out < 0 });
    },
  };
  return t;
}
const inWell = (top, bottom, low = .42) => ([, y]) => low + (1 - low) * clamp((top - y) / (top - bottom));

// ---- wheels: tyre with grooves, forged rim with its lip, ports and bolts
function tyre(t, c, { R, half, rim }, grooves) {
  const w = half, side = [[.78, rim + .002, C.rubber], [.90, rim + .010, C.rubber], [.985, rim + .036, '#212224'], [1, rim + .40 * (R - rim), C.rubber],
    [.985, rim + .60 * (R - rim), C.rubber], [.93, rim + .78 * (R - rim), C.rubber], [.83, R - .014, C.tread], [.70, R - .005, C.tread]];
  const crown = [];
  for (const g of grooves) for (const [dx, dr, k] of [[-.0065, 0, C.tread], [-.0045, -.007, C.groove], [.0045, -.007, C.groove], [.0065, 0, C.tread]]) crown.push([g * w + dx, R - .004 * (g / .7) ** 2 + dr, k]);
  t.turned(c, [...side.map(([x, r, k]) => [-x * w, r, k]), ...crown, ...side.slice().reverse().map(([x, r, k]) => [x * w, r, k])]);
}
function face(t, c, { half: w, rim }, out, { ports = 0, bolts = 12, cap = C.hole }) {
  const at = (r, k, x) => [c[0] + out * x, c[1] + Math.cos(k) * r, c[2] + Math.sin(k) * r], X = [out, 0, 0];
  t.turned(c, [[.76 * w, rim + .004, C.worn], [.90 * w, rim + .010, C.white], [.93 * w, rim + .004, C.white], [.92 * w, rim - .008, C.white], [.70 * w, rim - .016, C.cream],
    [.62 * w, rim * .80, C.white], [.60 * w, rim * .44, C.white], [.70 * w, rim * .38, C.cream], [.72 * w, rim * .30, C.cream]], { out, sides: 30 });
  for (let i = 0; i < ports; i++) {
    const k = tau * i / ports, n = [0, Math.cos(k), Math.sin(k)];
    t.oval(at(rim * .64, k, .612 * w), n, X, rim * .135, rim * .072, C.hole);
  }
  for (let i = 0; i < bolts; i++) {
    const k = tau * (i + .5) / bolts, r = rim * (ports ? .845 : .72);
    t.rod(at(r, k, .60 * w), at(r, k, .60 * w + .009), .0052, C.steel, { sides: 5 });
  }
  t.rod(at(0, 0, .5 * w), at(0, 0, .84 * w), rim * .27, cap, { sides: 20 });
  t.ring(at(0, 0, .84 * w), X, rim * .22, .004, C.dark);
  t.rod(at(0, 0, .84 * w), at(0, 0, .90 * w), rim * .11, C.steel, { sides: 6 });
  t.beam(at(rim + .008, 2.5, .93 * w), at(rim + .030, 2.5, .965 * w), .010, .004, C.red, { up: [0, .6, -.8] });     // slip mark between tyre and rim
}

export function mainWheel(a, node, side) {
  const t = pen(a, node, side), { wheel: c, half: w, rim } = MAIN;
  tyre(t, c, MAIN, [-.44, -.15, .15, .44]);
  face(t, c, MAIN, 1, { ports: 12 });
  // the inside is open: the brake stands in it (knuckle)
  t.turned(c, [[.76 * w, rim + .004, C.worn], [.90 * w, rim + .010, C.white], [.93 * w, rim + .004, C.white], [.92 * w, rim - .008, C.white], [.4 * w, rim - .014, C.worn], [-.35 * w, rim - .016, C.dark], [-.36 * w, .03, C.hole]], { out: -1, sides: 30 });
  for (let i = 0; i < 9; i++) {                                       // drive keys of the brake rotors
    const k = tau * i / 9;
    t.beam([c[0] - .85 * w, c[1] + Math.cos(k) * (rim - .015), c[2] + Math.sin(k) * (rim - .015)], [c[0] - .1 * w, c[1] + Math.cos(k) * (rim - .015), c[2] + Math.sin(k) * (rim - .015)], .008, .016, C.steel, { up: [0, Math.cos(k), Math.sin(k)] });
  }
}
export function noseWheel(a, node) {
  const t = pen(a, node);
  tyre(t, NOSE.wheel, NOSE, [-.36, 0, .36]);
  for (const out of [1, -1]) face(t, NOSE.wheel, NOSE, out, { bolts: 8, cap: C.steel });
}

// ---- main leg: shock strut, truss, hoses. Turns as one piece about the line trunnion - keel.
export function mainLeg(a, node, side) {
  const t = pen(a, node, side, inWell(-.70, -1.02, .5)), { trunnion: T, keel: K, axle: B, toe: Q } = MAIN;
  const at = (k) => mix(T, B, k), axis = unit(T, K).toArray();
  // trunnion with its cross tube, clevis and nuts
  t.rod(add(T, axis, -.030), add(T, axis, .120), .042, C.steel, { sides: 16 });     // (outboard of it is the skin)
  for (const k of [-.022, .112]) t.rod(add(T, axis, k - .008), add(T, axis, k + .008), .050, C.cream, { sides: 16 });
  t.beam(at(-.02), at(.16), .110, .070, C.white, { up: axis, radius: .012 });
  // cylinder: collars, black data band, gland nut, piston, lower end
  t.rod(at(.10), at(.32), .058, C.white, { endRadius: .062, sides: 20 });
  t.rod(at(.32), at(.36), .073, C.cream, { sides: 20 });
  t.rod(at(.36), at(.64), .060, C.white, { sides: 20 });
  t.rod(at(.40), at(.53), .0612, C.label, { sides: 20 });
  for (const k of [.425, .45, .475, .50]) t.rod(at(k), at(k + .006), .0618, k === .45 ? C.brass : '#5d6166', { sides: 20 });
  t.rod(at(.64), at(.675), .068, C.steel, { sides: 12 });
  t.rod(at(.675), at(.84), .042, '#ffffff', { mat: CHROME, sides: 20 });
  t.rod(at(.83), at(.99), .053, C.white, { endRadius: .058, sides: 18 });
  // torque links behind the piston
  const back = [-.18, .10, .98], knee = add(at(.77), back, .150);
  for (const [k, w] of [[.65, .055], [.90, .055]]) for (const s of [-1, 1]) t.beam(add(add(at(k), back, .055), [1, 0, 0], s * w * .5), add(knee, [1, 0, 0], s * .012), .026, .014, C.cream);
  t.rod(add(knee, [-.035, 0, 0]), add(knee, [.035, 0, 0]), .014, C.steel, { sides: 8 });
  // truss from the keel: two flanges, a web with holes, stiffeners, end lugs
  const along = unit(K, Q).toArray(), up = V([0, 1, 0]).addScaledVector(V(along), -along[1]).normalize().toArray(), across = V(along).cross(V(up)).toArray();
  const on = (k, h = 0, w = 0) => add(add(mix(K, Q, k), up, h), across, w), depth = (k) => .034 + .028 * Math.sin(Math.PI * Math.min(1, k * 1.25 + .05)) ** .7 * (1 - .3 * k);
  for (const s of [-1, 1]) {
    t.beam(on(.02, s * depth(.02)), on(.14, s * depth(.14)), .020, .060, C.white, { up });
    t.beam(on(.13, s * depth(.13)), on(.55, s * depth(.55)), .020, .092, C.white, { up });
    t.beam(on(.54, s * depth(.54)), on(.97, s * depth(.97)), .020, .078, C.white, { up });
  }
  t.beam(on(.03), on(.97), .070, .030, C.cream, { up });
  for (const k of [.13, .27, .41, .55, .69, .83]) {
    for (const s of [-1, 1]) t.oval(on(k, 0, s * .0152), along, add([0, 0, 0], across, s), .045, .026 - .008 * k, C.hole);
    t.beam(on(k + .07, -depth(k) + .008), on(k + .07, depth(k) - .008), .016, .078, C.white, { up: along });
  }
  t.rod(on(0, 0, -.036), on(0, 0, .036), .036, C.cream, { sides: 16 });
  t.rod(on(0, 0, -.044), on(0, 0, .044), .020, C.steel, { sides: 10 });
  t.rod(on(1, 0, -.050), on(1, 0, .050), .036, C.white, { sides: 14 });
  t.rod(on(1, 0, -.060), on(1, 0, .060), .018, C.steel, { sides: 8 });
  // bracket of the drag brace, tie between truss and strut
  t.rod(on(.55, .010, -.075), on(.55, .010, .075), .030, C.cream, { sides: 12 });
  t.beam(on(.60, .045), at(.60), .040, .026, C.white, { up: along });
  t.rod(add(at(.60), [0, 0, -.075]), add(at(.60), [0, 0, .075]), .018, C.steel, { sides: 8 });
  // hoses and lines, clamped to the truss and the strut
  t.cable([on(.02, .11, -.03), on(.18, .092, -.02), on(.40, .080, -.026), on(.62, .070, -.02), on(.82, .072, -.03), add(B, [-.02, .075, -.055])], .0085, C.hose, { steps: 26 });
  t.cable([on(.03, .10, .025), on(.22, .088, .030), on(.46, .074, .022), on(.70, .066, .030), on(.90, .070, .036), add(B, [-.01, .050, .070])], .0070, C.hose, { steps: 26 });
  t.cable([on(.08, .082, 0), on(.50, .068, 0), on(.93, .050, 0)], .0050, C.steel, { steps: 12 });
  t.cable([add(at(.06), [-.075, .02, -.03]), add(at(.30), [-.082, 0, -.02]), add(at(.62), [-.080, 0, -.02]), add(at(.80), [-.085, -.01, -.03]), add(at(.97), [-.060, 0, -.06])], .0080, C.hose, { steps: 22 });
  for (const k of [.18, .40, .62, .82]) t.box(on(k, .076, 0), [.018, .018, .080], C.steel);
  for (const k of [.34, .66]) t.rod(add(at(k), [-.080, 0, -.020]), at(k), .008, C.steel, { sides: 6 });
}

// ---- axle end: turns with the wheel about the strut when the leg folds; the brake with its five cylinders
export function knuckle(a, node, side) {
  const t = pen(a, node, side), { axle: B, wheel: c } = MAIN, y = c[1], z = c[2], X = [1, 0, 0];
  const on = (x, r = 0, k = 0) => [x, y + Math.cos(k) * r, z + Math.sin(k) * r];
  t.box([B[0] - .004, y + .012, z - .004], [.095, .150, .125], C.white, .022);
  t.rod(on(.975), on(1.245), .040, C.steel, { sides: 16 });
  t.rod(on(1.035), on(1.066), .072, C.cream, { endRadius: .062, sides: 18 });
  t.rod(on(1.056), on(1.072), .132, C.cream, { sides: 10 });
  for (let i = 0; i < 6; i++) t.rod(on(1.078 + i * .013), on(1.086 + i * .013), i % 2 ? .150 : .160, i % 2 ? C.dark : C.disc, { sides: 24 });
  for (let i = 0; i < 5; i++) {
    const k = tau * (i + .35) / 5;
    t.rod(on(1.026, .096, k), on(1.060, .096, k), .029, C.white, { sides: 14 });
    t.rod(on(1.016, .096, k), on(1.028, .096, k), .017, C.steel, { sides: 8 });
    t.beam(on(1.052, .05, k + .63), on(1.052, .142, k + .63), .034, .020, C.cream, { up: X });
  }
  for (let i = 0; i < 4; i++) { const k = tau * (i + .35) / 5; t.cable([on(1.018, .096, k), on(.998, .118, k + .6), on(1.018, .096, k + tau / 5)], .0055, C.steel, { steps: 8, sides: 5 }); }
  t.cable([[.985, y + .115, z - .07], [.99, y + .13, z - .10], on(1.012, .130, -.85), on(1.016, .10, tau * .35 / 5)], .0075, C.hose, { steps: 12 });
  t.beam([.965, y - .062, z - .03], [.965, y - .062, z + .05], .030, .036, C.cream);
  t.rod([.955, y - .02, z + .055], [.955, y - .02, z + .100], .016, C.brass, { sides: 8 });
}

// ---- nose leg: cylinder with its A-frame, steering unit, links behind; the fork turns with the wheel
export function noseLeg(a, node) {
  const t = pen(a, node, 1, inWell(-.90, -1.10, .5)), { trunnion: T, fork: F } = NOSE, at = (k, x = 0, ahead = 0) => add(mix(T, F, k), [x, 0, -ahead]);
  t.rod(at(0, -.115), at(0, .115), .034, C.steel, { sides: 14 });
  for (const s of [-1, 1]) {
    t.beam(at(-.02, s * .098), at(.30, s * .045), .058, .030, C.white, { up: [0, 0, 1], radius: .006 });
    t.oval(at(.13, s * .092), [-.2 * s, -1, 0], [s, 0, 0], .034, .012, C.hole);
  }
  t.rod(at(0), at(.52), .052, C.white, { sides: 20 });
  t.rod(at(.16), at(.27), .0535, C.label, { sides: 20 });
  for (const k of [.10, .33, .47]) t.rod(at(k), at(k + .035), .061, C.cream, { sides: 20 });
  // steering collar with its teeth, actuator and hoses ahead of it
  t.rod(at(.50), at(.60), .068, C.white, { sides: 24 });
  for (let i = 0; i < 14; i++) { const k = tau * i / 14, q = [Math.sin(k) * .068, 0, Math.cos(k) * .068]; t.box(add(at(.585), q), [.013, .020, .013], C.cream); }
  t.rod(at(.60), at(.625), .060, C.steel, { sides: 12 });
  t.box(at(.40, -.018, .068), [.120, .092, .070], C.white, .012);
  t.rod(at(.44, -.105, .076), at(.44, .095, .076), .028, C.cream, { sides: 14 });
  for (const s of [-1, 1]) t.rod(at(.44, s * .100 - .005, .076), at(.44, s * .122 - .005, .076), .020, C.steel, { sides: 8 });
  t.rod(at(.33, .036, .080), at(.33, .036, .108), .018, C.dark, { sides: 10 });
  t.cable([at(.02, -.06, .05), at(.18, -.092, .070), at(.34, -.094, .100), at(.44, -.100, .096)], .010, C.hose, { steps: 16 });
  t.cable([at(.02, .05, .05), at(.15, .085, .070), at(.27, .072, .100), at(.33, .036, .110)], .010, C.hose, { steps: 16 });
  t.cable([at(.03, .02, .055), at(.16, .030, .095), at(.30, -.015, .106), at(.38, -.030, .100)], .008, C.hose, { steps: 14 });
  t.cable([at(.40, .055, -.02), at(.58, .082, .02), at(.80, .070, .02), at(.97, .050, .03)], .0065, C.hose, { steps: 14 });
  t.rod(at(.62), at(.97), .037, '#ffffff', { mat: CHROME, sides: 20 });
  // torque links behind, bracket of the brace
  const knee = at(.80, 0, -.112);
  for (const k of [.57, .985]) for (const s of [-1, 1]) t.beam(at(k, s * .034, -.055), add(knee, [s * .012, 0, 0]), .024, .012, C.white, { up: [0, 0, 1] });
  t.rod(add(knee, [-.038, 0, 0]), add(knee, [.038, 0, 0]), .013, C.steel, { sides: 8 });
  for (const s of [-1, 1]) t.beam(at(.42, s * .030, -.03), at(.40, s * .030, -.105), .050, .014, C.cream);
}
export function noseFork(a, node) {
  const t = pen(a, node), { fork: F, wheel: c } = NOSE, x = .112;
  t.rod(add(F, [0, .030, 0]), add(F, [0, -.040, 0]), .054, C.white, { sides: 18 });
  t.beam(add(F, [0, -.010, .062]), add(F, [0, -.010, -.050]), .046, .070, C.white, { radius: .010 });
  // one arm on the right, bent over the tyre
  const bend = [add(F, [-.004, -.018, 0]), add(F, [.050, -.022, -.004]), add(F, [.096, -.052, -.010]), [x, F[1] - .110, F[2] - .022], [x, c[1] + .10, c[2] + .010], [x, c[1] + .015, c[2]]];
  t.cable(bend, .031, C.white, { steps: 26, sides: 12 });
  t.rod([x - .026, c[1], c[2]], [x + .030, c[1], c[2]], .040, C.white, { sides: 18 });
  t.rod([-.075, c[1], c[2]], [x + .040, c[1], c[2]], .019, C.steel, { sides: 12 });
  t.rod([x + .030, c[1], c[2]], [x + .046, c[1], c[2]], .027, C.steel, { sides: 6 });
  t.cable([add(F, [.030, .035, .03]), [x + .034, F[1] - .09, F[2] + .02], [x + .036, c[1] + .09, c[2] + .02], [x + .024, c[1] + .03, c[2] + .02]], .005, C.hose, { steps: 14, sides: 5 });
}

// ---- links: a folding brace (two arms) for the main leg, a sliding one (cylinder and rod) for the nose leg
export function links() {
  const { keel: K, toe: Q, brace } = MAIN, to = mix(K, Q, .55), { trunnion: T, fork: F } = NOSE, eye = add(mix(T, F, .40), [0, 0, .105]);
  return [
    ...[1, -1].map((side) => { const m = ([x, y, z]) => [side * x, y, z]; return { name: 'link_main_' + (side > 0 ? 'R' : 'L'), leg: 'gear_main_' + (side > 0 ? 'R' : 'L'), kind: 'fold', side, from: m(brace), to: m(to) }; }),
    { name: 'link_nose', leg: 'gear_nose', kind: 'slide', side: 1, from: NOSE.brace, to: eye },
  ];
}
/** Elbow of a folding link: arms of `arm` metres between `from` and `to`, bent upwards. */
export function elbow(from, to, arm) {
  const d = V(to).sub(V(from)), l = d.length(), up = V([0, 1, 0]).addScaledVector(d, -d.y / (l * l)).normalize();
  return V(from).addScaledVector(d, .5).addScaledVector(up, Math.sqrt(Math.max(0, arm * arm - l * l / 4))).toArray();
}
export const armOf = ({ from, to }) => V(to).distanceTo(V(from)) * .5 * 1.004;
export function link(a, upper, lower, l) {
  const s = inWell(-.60, -.95, .45);
  if (l.kind === 'fold') {
    const e = elbow(l.from, l.to, armOf(l)), t = pen(a, upper, 1, s), b = pen(a, lower, 1, s), X = [1, 0, 0];
    const half = (p, from, to, spread) => {
      for (const k of [-1, 1]) p.beam(add(from, X, k * spread), add(to, X, k * spread), .040, .015, C.white);
      for (const k of [.3, .5, .7]) p.beam(add(mix(from, to, k), X, -spread), add(mix(from, to, k), X, spread), .030, .014, C.cream);
      p.rod(add(from, X, -spread - .012), add(from, X, spread + .012), .024, C.steel, { sides: 10 });
    };
    half(t, l.from, e, .040);
    half(b, e, l.to, .024);
    b.rod(add(e, X, -.058), add(e, X, .058), .030, C.cream, { sides: 14 });
    t.cable([add(l.from, [.05, .03, 0]), add(mix(l.from, e, .4), [.056, .030, 0]), add(mix(l.from, e, .92), [.056, .026, 0])], .007, C.hose, { steps: 10 });
    return;
  }
  const t = pen(a, upper, 1, s), b = pen(a, lower, 1, s), on = (k) => mix(l.from, l.to, k), X = [1, 0, 0];
  t.rod(on(.03), on(.55), .034, C.white, { sides: 18 });
  t.rod(on(.10), on(.24), .035, C.label, { sides: 18 });
  for (const k of [.05, .30, .53]) t.rod(on(k), on(k + .025), .041, C.cream, { sides: 18 });
  t.rod(add(l.from, X, -.050), add(l.from, X, .050), .026, C.steel, { sides: 12 });
  t.cable([add(on(.08), [.036, .02, 0]), add(on(.30), [.052, .02, 0]), add(on(.50), [.040, .012, 0])], .006, C.hose, { steps: 10 });
  b.rod(on(.42), on(.97), .020, '#ffffff', { mat: CHROME, sides: 14 });
  b.rod(on(.90), on(.965), .028, C.cream, { sides: 14 });
  b.rod(add(l.to, X, -.040), add(l.to, X, .040), .024, C.steel, { sides: 12 });
}

// ---- wells: painted walls with frames, pipes, hydraulic parts and the fittings of the legs. `floor(x, z)` = height of the skin.
export function wells(a, node, floor) {
  const wall = (t, p, q, low, high, inward, c) => {
    const n = Math.max(2, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / .16)), N = t.m([p[1] - q[1], 0, q[0] - p[0]]), flip = N[0] * t.m(inward)[0] + N[2] * inward[2] < 0;
    a.grid(node, D, t.tint(c), n, 4, (u, v) => { const x = p[0] + u * (q[0] - p[0]), z = p[1] + u * (q[1] - p[1]); return t.m([x, low(x, z) + v * (high(z) - low(x, z)), z]); }, { reverse: t.m([1, 0, 0])[0] < 0 ? !flip : flip });
  };
  const box = (t, { x: [x0, x1], z: [z0, z1], roof }, low) => {
    for (const [p, q, i] of [[[x0, z0], [x1, z0], [0, 0, 1]], [[x1, z0], [x1, z1], [-1, 0, 0]], [[x1, z1], [x0, z1], [0, 0, -1]], [[x0, z1], [x0, z0], [1, 0, 0]]]) wall(t, p, q, low, roof, i, C.cream);
    a.grid(node, D, t.tint(C.cream), 2, 8, (u, v) => { const z = z0 + v * (z1 - z0); return t.m([x0 + u * (x1 - x0), roof(z), z]); }, { reverse: t.m([1, 0, 0])[0] < 0 });
    const n = Math.round((z1 - z0) / .19);
    for (let i = 1; i < n; i++) {
      const z = z0 + (z1 - z0) * i / n;
      t.box([(x0 + x1) / 2, roof(z) - .018, z], [x1 - x0, .036, .028], C.white);
      for (const [x, s] of [[x0, 1], [x1, -1]]) { const y = low(x + s * .012, z) + .025; t.box([x + s * .010, (y + roof(z)) / 2, z], [.020, roof(z) - y, .026], C.white); }
    }
    for (const k of [.3, .7]) t.beam([x0 + k * (x1 - x0), roof(z0) - .012, z0], [x0 + k * (x1 - x0), roof(z1) - .012, z1], .024, .022, C.white);
  };
  for (const side of [1, -1]) {
    const t = pen(a, node, side, inWell(-.30, -.86, .30)), { trunnion: T, keel: K, brace: B } = MAIN, w = WELL.main;
    box(t, w, (x, z) => floor(side * x, z));
    // fittings of the leg and the brace
    for (const s of [-1, 1]) {
      t.box([T[0] - .045 - s * .050, -.500, T[2] + s * .012], [.026, .420, .120], C.white, .006);
      t.box([K[0], -.590, K[2] + s * .082 > w.z[1] - .012 ? w.z[1] - .016 : K[2] + s * .082], [.110, .600, .024], C.white, .006);
      t.box([B[0] + s * .066, -.460, B[2]], [.020, .340, .080], C.white);
    }
    // hydraulic lines along the keel wall and the roof
    for (const [i, c] of [C.hose, C.steel, C.blue, C.hose, C.steel, C.hose].entries()) {
      const x = .075 + .012 * (i % 3), y = -.37 - .062 * i, j = .030 * ((i * 7) % 3);
      t.cable([[x, y, -1.06], [x, y, -.70 + j], [x + .022, y - .022, -.60 + j], [x + .022, y - .022, -.10], [x, y, .02 + j], [x, y, .42]], .008 + .003 * (i % 2), c, { steps: 24 });
    }
    for (const [x, c] of [[.36, C.steel], [.40, C.hose], [.52, C.blue]]) t.cable([[x, -.335, -1.06], [x, -.335, -.55], [x + .035, -.350, -.42], [x + .035, -.350, .10], [x, -.335, .42]], .009, c, { steps: 20 });
    for (const z of [-.88, -.42, .10]) t.box([.090, -.52, z], [.040, .36, .018], C.steel);
    // accumulator, filter housings, valve block, junction boxes
    t.rod([.640, -.400, -.86], [.640, -.400, -.46], .058, C.dark, { sides: 18 });
    for (const z of [-.80, -.52]) t.ring([.640, -.400, z], [0, 0, 1], .060, .006, C.steel);
    t.ball([.640, -.400, -.86], .057, C.dark); t.ball([.640, -.400, -.46], .057, C.dark);
    for (const z of [-.30, -.20]) { t.rod([.655, -.33, z], [.655, -.50, z], .034, C.white, { sides: 14 }); t.rod([.655, -.50, z], [.655, -.52, z], .022, C.steel, { sides: 6 }); }
    t.box([.240, -.345, -.90], [.200, .090, .170], C.label, .008);
    t.box([.250, -.350, -.18], [.150, .100, .200], C.steel, .010);
    for (const k of [-.05, .02, .09]) t.rod([.250 + k, -.40, -.18], [.250 + k, -.43, -.18], .013, C.brass, { sides: 8 });
    t.box([.480, -.345, .140], [.130, .085, .110], C.dark, .008);
    t.cable([[.655, -.505, -.30], [.60, -.58, -.12], [.62, -.56, .08], [.68, -.62, .20]], .011, C.hose, { steps: 16 });
    t.cable([[.25, -.42, -.10], [.30, -.55, .05], [.27, -.62, .22], [.25, -.76, .33]], .011, C.hose, { steps: 16 });
    t.cable([[.29, -.42, -.10], [.42, -.52, .05], [.40, -.56, .24], [.30, -.74, .34]], .008, C.hose, { steps: 16 });
    t.cable([[.24, -.39, -.82], [.42, -.46, -.70], [.55, -.42, -.62], [.59, -.42, -.60]], .009, C.hose, { steps: 14 });
  }
  const t = pen(a, node, 1, inWell(-.70, -.96, .38)), w = WELL.nose, { trunnion: T, brace: B } = NOSE;
  box(t, w, floor);
  for (const s of [-1, 1]) {
    t.box([s * .132, T[1] - .005, T[2]], [.026, .070, .090], C.white, .005);
    t.box([s * .066, B[1] - .002, B[2]], [.020, .070, .080], C.white);
    for (const [i, c] of [C.hose, C.steel, C.hose].entries()) t.cable([-3.42, -3.00, -2.93, -2.60, -2.29].map((z, k) => [s * (.226 - .020 * i - .012 * (k > 1)), w.roof(z) - .012 - .008 * (i % 2), z]), .008, c, { steps: 18 });
  }
  t.box([-.150, w.roof(-2.60) - .022, -2.60], [.100, .050, .150], C.label, .006);
  t.rod([.150, w.roof(-2.62) - .030, -2.62], [.150, w.roof(-2.36) - .030, -2.36], .026, C.white, { sides: 14 });
  t.cable([[-.12, -.82, -2.68], [-.09, -.88, -2.90], [-.06, -.91, -3.12], [-.06, -.92, -3.30]], .010, C.hose, { steps: 14 });
}

// ---- doors: the pressed inner sheet follows the skin; `up(x, z)` = [height, normal] of the skin there
export function doorInside(a, node, { x: [x0, x1], z: [z0, z1] }, skin, { side = 1, ribs, bars, thick = .022, ridge = .020 }) {
  const t = pen(a, node, side), edge = .010, w = .042, e = .012;
  const lines = (lo, hi, centers) => {
    const raised = [[lo + edge, lo + edge + w], ...centers.map((c) => [c - w * .42, c + w * .42]), [hi - edge - w, hi - edge]], out = [[lo, 0]];
    for (const [p, q] of raised) out.push([p - (p - e > lo ? e : .004), 0], [p, 1], [q, 1], [q + (q + e < hi ? e : .004), 0]);
    out.push([hi, 0]);
    // pans between the ribs get a middle row, so that they follow the curve of the skin
    return out.flatMap((p, i) => (i && p[0] - out[i - 1][0] > .07 ? [[(p[0] + out[i - 1][0]) / 2, 0], p] : [p]));
  };
  const X = lines(x0, x1, bars), Z = lines(z0, z1, ribs), lift = (i, j) => thick + ridge * Math.max(X[i][1], Z[j][1]);
  const at = (x, z, h) => { const [y, n] = skin(side * x, z); return [side * x + n[0] * h, y + n[1] * h, z + n[2] * h]; };
  const nx = X.length - 1, nz = Z.length - 1, ridgeTint = rgb(C.white), pan = rgb(C.pan), foot = rgb('#8f9594');
  a.grid(node, D, (_, k) => { const i = k % (nx + 1), j = Math.floor(k / (nx + 1)), on = Math.max(X[i][1], Z[j][1]); if (on) return ridgeTint;
    const near = [X[i - 1]?.[1], X[i + 1]?.[1], Z[j - 1]?.[1], Z[j + 1]?.[1]].some(Boolean); return near ? foot : pan; },
  nx, nz, (u, v, i, j) => at(X[i][0], Z[j][0], lift(i, j)), { reverse: side > 0 });
  // rim between the skin and the sheet
  const rim = (n, f, flip) => a.grid(node, D, t.tint(C.worn), n, 1, (u, v) => { const [x, z] = f(u); return at(x, z, v * thick); }, { reverse: flip });
  const m = side > 0;
  rim(nx, (u) => [x0 + u * (x1 - x0), z0], m); rim(nx, (u) => [x0 + u * (x1 - x0), z1], !m);
  rim(nz, (u) => [x0, z0 + u * (z1 - z0)], !m); rim(nz, (u) => [x1, z0 + u * (z1 - z0)], m);
  // rivets on the ridges
  const dot = (x, z) => { const [, n] = skin(side * x, z), p = at(x, z, thick + ridge + .0008), q = new THREE.Quaternion().setFromUnitVectors(V([0, 1, 0]), V(n));
    const g = [0, 1, 2, 3, 4].map((k) => V([Math.cos(k * tau / 5) * .0042, 0, -Math.sin(k * tau / 5) * .0042]).applyQuaternion(q).add(V(p)).toArray());
    a.face(node, D, rgb('#7d8382'), g); };
  const mid = edge + w / 2, step = (lo, hi, d) => { const n = Math.round((hi - lo) / d); return Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n); };
  for (const x of step(x0 + mid, x1 - mid, .062)) for (const z of [z0 + mid, ...ribs, z1 - mid]) dot(x, z);
  for (const z of step(z0 + mid + .06, z1 - mid - .06, .062)) for (const x of [x0 + mid, ...bars, x1 - mid]) dot(x, z);
  return { t, at };
}
export function mainDoor(a, node, side, skin) {
  const w = WELL.main, { t, at } = doorInside(a, node, w, skin, { side, ribs: [-.78, -.47, -.16, .15], bars: [.40] });
  // actuator: from the middle rib to its lug near the hinge
  const p = at(.40, -.32, .050), q = at(.735, -.32, .150), own = (v) => [side * v[0], v[1], v[2]];
  t.rod(own(p), own(mix(p, q, .55)), .013, C.chrome, { sides: 10 });
  t.rod(own(mix(p, q, .45)), own(q), .024, C.dark, { sides: 12 });
  t.box(own(at(.40, -.32, .046)), [.050, .024, .050], C.cream);
  for (const z of [-.345, -.295]) t.beam(own(at(.752, z, .030)), [q[0], q[1], z].map((v, k) => (k ? v : v * side)), .060, .014, C.cream, { up: [0, 0, 1] });
}
/** The one nose door: hinged on the right, both landing lights at its front edge (they look ahead at every door angle). */
export const LAMPS = [[.255 - .150, -.865, -3.385], [.255 - .315, -.865, -3.385]];
export function noseDoor(a, node, skin, glass) {
  const { t, at } = doorInside(a, node, WELL.nose, skin, { ribs: [-3.12, -2.86, -2.58], bars: [0] });
  for (const [x, y, z] of LAMPS) {
    t.rod([x, y, z + .072], [x, y, z], .030, C.white, { endRadius: .066, sides: 22 });
    t.ring([x, y, z - .001], [0, 0, 1], .064, .0055, C.steel, { sides: 26 });
    t.rod([x, y, z + .010], [x, y, z - .002], .060, '#c9ced0', { sides: 22 });
    a.rod(node, glass, '#ffffff', [x, y, z - .002], [x, y, z - .007], .060, { sides: 22 });
    for (const s of [-1, 1]) t.beam([x + s * .040, y, z + .030], [x + s * .044, y - .066, z + .034], .012, .040, C.cream, { up: [1, 0, 0] });
    t.cable([[x, y, z + .072], [x + .01, y - .010, z + .110], [x + .04, y - .038, z + .150], [.19, y - .045, z + .24]], .007, C.hose, { steps: 12 });
  }
  const p = at(.05, -2.72, .046), q = at(.215, -2.72, .130);
  t.rod(p, mix(p, q, .6), .011, C.chrome, { sides: 10 }); t.rod(mix(p, q, .45), q, .020, C.dark, { sides: 12 });
  for (const z of [-2.742, -2.698]) t.beam(at(.228, z, .030), [q[0], q[1], z], .050, .012, C.cream, { up: [0, 0, 1] });
}
