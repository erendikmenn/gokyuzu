// The pilot of the F-16 in the reclined seat, seen from outside (exterior.mjs): torso with vest and harness, head with helmet and
// mask, and where the arms, hands and legs of the shared crew kit (../crew) go. The cockpit has its own pilot:
// blender/aircraft/f16/f16_ck_finish.py. One material 'crew', colour per vertex; the visor keeps the model's own material pl_visor.
//
// Seat frame: u along the back (30 degrees reclined), f out of the back, x to the right; origin = hip point.
import * as THREE from 'three';

const HIP = [0, .250, -4.660], RECLINE = 30 * Math.PI / 180, TAU = Math.PI * 2;
const UP = [0, Math.cos(RECLINE), Math.sin(RECLINE)], OUT = [0, Math.sin(RECLINE), -Math.cos(RECLINE)];
export const seat = (x, u, f) => [x, HIP[1] + u * UP[1] + f * OUT[1], HIP[2] + u * UP[2] + f * OUT[2]];
export const SHOULDER = (side) => seat(side * .196, .535, .045);
const SEAT_TURN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...UP), new THREE.Vector3(...OUT).negate()));

// Hand on the side stick: the grip leans 12 degrees ahead and 5 inboard, 38 x 48 mm where the palm lies.
const LEAN = new THREE.Vector3(-.0879, .9765, -.1967).normalize();
export const STICK = { at: [.2936, .482, -4.784], turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), LEAN),
  shape: ([x, , z]) => (Math.hypot(x / .0195, z / .0245) - 1) * .0195 };
// Throttle head, side view about THROTTLE.at: ahead, up.
export const THROTTLE = { at: [-.291, .484, -4.786] };
const HEAD = [[.057, -.006], [.051, .026], [.036, .035], [.011, .033], [-.016, .025], [-.041, .013], [-.061, -.012], [-.075, -.043], [-.040, -.076],
  [.010, -.077], [.034, -.069], [.050, -.040]];
export function headShape([x, y, z]) {
  let d = Infinity, inside = false;
  const u = -z, v = y;
  for (let i = 0, j = HEAD.length - 1; i < HEAD.length; j = i++) {
    const [ax, ay] = HEAD[j], [bx, by] = HEAD[i], ex = bx - ax, ey = by - ay;
    const t = Math.max(0, Math.min(1, ((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(u - ax - t * ex, v - ay - t * ey));
    if ((ay > v) !== (by > v) && u < ax + (v - ay) / (by - ay) * ex) inside = !inside;
  }
  const r = .012, side = Math.abs(x) - .031 + r, face = (inside ? -d : d) + r;
  return Math.hypot(Math.max(side, 0), Math.max(face, 0)) + Math.min(Math.max(side, face), 0) - r;
}

export const ARM = {
  R: { elbow: [.318, .462, -4.418], shoulder: [.205, .690, -4.290] },
  L: { elbow: [-.322, .474, -4.424], shoulder: [-.205, .690, -4.290] },
};
export const LEG = { hip: [.108, .262, -4.690], knee: [.158, .305, -5.070] };

const SUIT = '#5f6b51', VEST = '#4a5240', DARK = '#2c322a', WEB = '#6d705a', SEAM = '#3b4335', STEEL = '#8d918d', BLACK = '#1d2022';

/** Rows of numbers read at any way between them (Catmull-Rom), first column = way. */
function read(rows) {
  return (s) => {
    let i = 0;
    while (i < rows.length - 2 && s > rows[i + 1][0]) i++;
    const r = (k) => rows[Math.max(0, Math.min(rows.length - 1, k))], [a, b, c, d] = [r(i - 1), r(i), r(i + 1), r(i + 2)];
    const t = Math.max(0, Math.min(1, (s - b[0]) / (c[0] - b[0])));
    return b.map((_, k) => (k ? .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) : s));
  };
}

// way, half width, back, front, squareness (2 = ellipse)
const BODY = read([[-.10, .165, -.012, .120, 2.6], [-.03, .186, -.014, .158, 2.7], [.06, .184, -.014, .168, 2.5], [.16, .170, -.014, .164, 2.4], [.26, .168, -.014, .163, 2.4],
  [.36, .182, -.014, .170, 2.6], [.44, .194, -.012, .166, 2.7], [.51, .196, -.008, .148, 2.6], [.56, .170, .000, .124, 2.4], [.60, .120, .010, .106, 2.2], [.625, .080, .018, .100, 2]]);
function skin(way, turn, lift = 0) {
  const [, w, back, front, n] = BODY(way), a = turn * TAU, c = Math.cos(a), s = Math.sin(a), p = 2 / n;
  const depth = (front - back) / 2 + lift, x = Math.sign(c) * Math.abs(c) ** p * (w + lift), f = Math.sign(s) * Math.abs(s) ** p * depth;
  return seat(x, way, (front + back) / 2 + f);
}
/** Point on the front of the body at x, with the way up. */
function front(x, way, lift = 0) {
  const [, w, back, fore, n] = BODY(way), k = Math.min(.999, Math.abs(x) / (w + lift));
  return seat(x, way, (fore + back) / 2 + ((fore - back) / 2 + lift) * (1 - k ** n) ** (1 / n));
}
function fold(way, turn) {        // soft creases across the belly and under the arms
  return .0034 * Math.sin(way * 74 + 2.2 * Math.sin(turn * TAU * 2)) * Math.exp(-(((way - .12) / .13) ** 2)) + .0022 * Math.sin(way * 51 + turn * 19);
}

/** A flat strap on a path of points, `wide` across `dir`. */
function strap(a, node, path, wide, tint = WEB, thick = .0035) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), n = Math.max(6, path.length * 4), V = new THREE.Vector3();
  const middle = new THREE.Vector3(...seat(0, .3, .05)), frame = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), out = p.clone().sub(middle); out.addScaledVector(t, -out.dot(t)).normalize();
    frame.push([p, new THREE.Vector3().crossVectors(t, out).normalize(), out]);
  }
  const ring = [[-.5, 0], [-.46, 1], [.46, 1], [.5, 0]];
  a.grid(node, 'crew', (p, i) => ((i % 4 === 1 || i % 4 === 2) ? tint : SEAM), 3, n, (u, v, i, j) => {
    const [p, across, out] = frame[j], [k, h] = ring[i];
    return V.copy(p).addScaledVector(across, k * wide).addScaledVector(out, h * thick).toArray();
  }, { reverse: true });
}
const box = (a, node, tint, x, u, f, size, { radius = .004, turn = 0 } = {}) => a.box(node, 'crew', tint, seat(x, u, f), size,
  { radius, quaternion: SEAT_TURN.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -turn)) });

/** Torso from the lap to the collar, for the pilot seen from outside. */
export function torso(a, node) {
  const sides = 36, rows = 30, from = -.10, to = .625;
  a.grid(node, 'crew', SUIT, sides, rows, (u, v) => skin(from + (to - from) * v, u, fold(from + (to - from) * v, u)), { wrapU: true });
  // lap: closes the body below and carries on into the thighs
  a.ellipsoid(node, 'crew', SUIT, seat(0, -.055, .085), [.165, .075, .105], { sides: 20, rings: 10 });
  for (const s of [-1, 1]) a.ellipsoid(node, 'crew', SUIT, seat(s * .100, -.025, .105), [.092, .088, .110], { sides: 18, rings: 10 });
  // survival vest: two panels with a zip between them, armholes left free
  for (const s of [-1, 1]) {
    a.grid(node, 'crew', (p, i) => VEST, 10, 16, (u, v) => {
      const way = .115 + .395 * v, x = s * (.008 + (.150 - .035 * Math.max(0, (v - .6) / .4) ** 1.5) * u);
      return front(x, way, .010 + .006 * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** .5);
    }, { reverse: s > 0 });
    // bound edge, pockets with flaps
    a.cable(node, 'crew', SEAM, Array.from({ length: 13 }, (_, i) => front(s * (.158 - .035 * Math.max(0, (i / 12 - .6) / .4) ** 1.5), .115 + .395 * i / 12, .0125)), .0042, { sides: 6, steps: 24 });
    for (const [u, h, w] of [[.185, .080, .092], [.292, .074, .092]]) {
      const x = s * .096, p = front(x, u, .018), lean = s * .42;
      const q = SEAT_TURN.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -lean));
      a.box(node, 'crew', '#434b3a', p, [w, h, .026], { radius: .008, quaternion: q });
      const flap = front(x, u + h * .34, .029);
      a.box(node, 'crew', '#515a46', flap, [w + .004, h * .36, .012], { radius: .004, quaternion: q });
      a.box(node, 'crew', BLACK, front(x, u + h * .20, .037), [.018, .007, .004], { quaternion: q });
    }
    // harness: over the shoulder, down the chest to the lap belt
    strap(a, node, [seat(s * .085, .600, -.004), seat(s * .100, .612, .050), front(s * .108, .560, .013), front(s * .103, .480, .020), front(s * .094, .400, .021), front(s * .082, .345, .020)], .044);
    const buckle = front(s * .094, .400, .030);
    a.box(node, 'crew', STEEL, buckle, [.052, .036, .010], { radius: .003, quaternion: SEAT_TURN });
    a.box(node, 'crew', BLACK, front(s * .094, .400, .036), [.034, .014, .006], { radius: .002, quaternion: SEAT_TURN });
    strap(a, node, [seat(s * .178, .010, .010), front(s * .176, .036, .006), front(s * .120, .042, .010), front(s * .030, .046, .012)], .042, '#62664f');
    // koch fitting at the collar bone
    const koch = front(s * .106, .535, .026);
    a.box(node, 'crew', STEEL, koch, [.046, .040, .014], { radius: .004, quaternion: SEAT_TURN });
    a.box(node, 'crew', '#5b605d', front(s * .106, .538, .034), [.030, .016, .008], { radius: .002, quaternion: SEAT_TURN });
  }
  // zip, chest strap, lap buckle
  a.cable(node, 'crew', '#777a70', Array.from({ length: 12 }, (_, i) => front(0, .12 + .40 * i / 11, .009)), .0036, { sides: 6, steps: 22 });
  strap(a, node, [front(-.100, .352, .020), front(-.050, .356, .024), front(0, .357, .026), front(.050, .356, .024), front(.100, .352, .020)], .034);
  a.box(node, 'crew', STEEL, front(0, .357, .031), [.050, .040, .008], { radius: .003, quaternion: SEAT_TURN });
  a.box(node, 'crew', STEEL, front(0, .046, .018), [.074, .050, .012], { radius: .004, quaternion: SEAT_TURN });
  a.box(node, 'crew', '#5b605d', front(0, .050, .026), [.046, .026, .008], { radius: .003, quaternion: SEAT_TURN });
  // oxygen connector on the left strap with the hose to the console
  const plug = front(-.112, .455, .034);
  a.box(node, 'crew', '#3c4146', plug, [.040, .052, .030], { radius: .006, quaternion: SEAT_TURN });
  a.cable(node, 'crew', '#474b45', [front(-.118, .432, .040), front(-.140, .380, .058), seat(-.186, .290, .150), seat(-.216, .190, .090), seat(-.236, .120, .010)], .0125, { sides: 10, steps: 28 });
  // G suit hose from the left side
  a.cable(node, 'crew', '#3d4238', [seat(-.178, .060, .105), seat(-.205, .085, .110), seat(-.232, .080, .070), seat(-.240, .050, .020)], .011, { sides: 8, steps: 18 });
  // collar
  for (let k = 0; k < 2; k++) {
    a.cable(node, 'crew', k ? DARK : SUIT, Array.from({ length: 16 }, (_, i) => skin(.606 + .012 * k, i / 16, .004 - .010 * k)), .0105 - .002 * k, { sides: 8, steps: 40, loop: true });
  }
}

/** Neck, HGU-55 helmet with visor and cover, MBU-20 mask with its hose. eye: the design eye point. */
export function head(a, node, eye) {
  const at = (x, y, z) => [eye[0] + x, eye[1] + y, eye[2] + z];
  const c = [0, .022, .078];                                    // middle of the head behind the eyes
  a.rod(node, 'crew', '#3a4437', seat(0, .585, .055), at(0, -.090, .085), .062, { endRadius: .058, sides: 20 });
  // shell: a sphere pulled down over the ears and cut free at the face
  const shell = (u, v, lift = 0) => {
    const th = Math.PI * v, ph = TAU * u, y = Math.cos(th), r = Math.sin(th) ** .92;
    const face = Math.max(0, -Math.cos(ph)), low = Math.max(0, -y);
    const w = .124 + lift - .010 * low, d = .142 + lift - .006 * low;
    return at(r * Math.sin(ph) * w, c[1] + (y > 0 ? .140 + lift : .128) * y, c[2] + r * Math.cos(ph) * d + .030 * low * face);
  };
  a.grid(node, 'crew', '#8f9591', 36, 22, (u, v) => shell(u, v * .86), { wrapU: true, reverse: true });
  a.grid(node, 'crew', '#23282a', 36, 3, (u, v) => { const p = shell(u, .86 + .02 * v), q = at(0, c[1] - .118, c[2]); return p.map((k, i) => k + (q[i] - k) * v * .8); }, { wrapU: true, reverse: true });
  // edge roll, ear cups, visor track
  a.cable(node, 'crew', '#24292b', Array.from({ length: 28 }, (_, i) => shell(i / 28, .855, .002)), .0065, { sides: 8, steps: 56, loop: true });
  for (const s of [-1, 1]) {
    a.ellipsoid(node, 'crew', '#868c88', at(s * .108, -.030, .090), [.024, .050, .044], { sides: 18, rings: 12 });
    a.rod(node, 'crew', '#33393b', at(s * .118, .040, .030), at(s * .132, .040, .030), .014, { sides: 14 });
    a.box(node, 'crew', '#3b4144', at(s * .108, -.062, -.012), [.014, .022, .048], { radius: .004 });      // mask bayonet
  }
  // visor: a smoked shell over the eyes, its upper edge under a rail
  a.grid(node, 'pl_visor', '#ffffff', 26, 10, (u, v) => {
    const ph = Math.PI + (u - .5) * 2.55, y = .078 - .142 * v - .016 * Math.cos((u - .5) * TAU) * v, r = 1 - .16 * (Math.abs(v - .42)) ** 1.6;
    return at(Math.sin(ph) * .131 * r, y, c[2] + .004 + Math.cos(ph) * .152 * r);
  }, { reverse: true });
  a.cable(node, 'crew', '#262b2d', Array.from({ length: 15 }, (_, i) => { const ph = Math.PI + (i / 14 - .5) * 2.62; return at(Math.sin(ph) * .127, .080, c[2] + .004 + Math.cos(ph) * .148); }), .0055, { sides: 8, steps: 30 });
  // oxygen mask, valve, hose to the connector on the chest
  a.ellipsoid(node, 'crew', '#3f4548', at(0, -.076, -.050), [.047, .050, .046], { sides: 20, rings: 12 });
  a.box(node, 'crew', '#33393c', at(0, -.066, -.084), [.052, .046, .032], { radius: .010 });
  a.rod(node, 'crew', '#2a2f31', at(0, -.086, -.088), at(0, -.112, -.098), .019, { sides: 14 });
  a.cable(node, 'crew', '#4b4f4a', [at(0, -.108, -.098), at(-.018, -.165, -.108), at(-.062, -.215, -.092), front(-.108, .492, .044), front(-.112, .470, .040)], .0145, { sides: 10, steps: 30 });
}
