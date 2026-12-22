// The force-sensing side stick on the right console with its arm rest, and
// what takes the place of a centre stick: the pedestal below the panel with
// the standby display, and the seat's yellow and black handle.
import * as THREE from 'three';

const steel = '#3d5560', copper = '#a8683e', silver = '#b9c2c8', graphite = '#161d26', trim = '#2a2f36';
const Y = [0, 1, 0];

// The grip and the glove around it are drawn upright on the centre line. One
// rigid move takes both to the console, turned until the forearm lies along it.
const drawn = [0, .825, -4.155], placed = [.382, .902, -4.142], yaw = -35 * Math.PI / 180;
const move = new THREE.Matrix4().makeTranslation(...placed)
  .multiply(new THREE.Matrix4().makeRotationY(yaw))
  .multiply(new THREE.Matrix4().makeTranslation(...drawn.map(v => -v)));
export const gripPoint = p => new THREE.Vector3(...p).applyMatrix4(move).toArray();
export function onGrip(a, draw) {
  const { add } = a;
  a.add = (node, mat, tint, geo, opts) => add.call(a, node, mat, tint, geo.applyMatrix4(move), opts);
  try { draw(); } finally { delete a.add; }
}

export function sideStick(a, m) {
  const [x, , z] = placed, ring = { sides: m.sides, rings: 4 };
  const n = a.node('cockpit_stick', [x, .79, z]);
  // Housing with a turned collar, and the guarded switch beside it.
  a.box(null, 'shell', '#232b34', [.385, .757, -4.128], [.15, .024, .204], { radius: .005 });
  a.rod(null, 'metal', '#3d4852', [x, .766, z], [x, .786, z], .053, { endRadius: .046, sides: 18 });
  a.ring(null, 'metal', copper, [x, .786, z], Y, .0455, .0026, ring);
  for (const dx of [-.066, .066]) for (const dz of [-.092, .092]) {
    a.rod(null, 'metal', silver, [.385 + dx, .769, -4.128 + dz], [.385 + dx, .7715, -4.128 + dz], .0045, { sides: 6 });
  }
  a.box(null, 'soft', '#c9a13a', [.327, .771, -4.062], [.027, .005, .037]);
  a.box(null, 'soft', '#a5372b', [.327, .781, -4.062], [.018, .018, .027], { radius: .004, rotation: [-.16, 0, 0] });
  a.rod(null, 'metal', silver, [.316, .776, -4.078], [.338, .776, -4.078], .0032, { sides: 6 });
  // Gaiter and shaft move with the grip.
  a.grid(n, 'soft', (p, i) => Math.floor(i / 15) % 2 ? graphite : '#3b434c', 14, 8, (u, v, i, j) => {
    const t = Math.PI * 2 * u, r = .042 - j * .0026 - (j % 2 ? 0 : .005);
    return [x + r * Math.cos(t), .776 + v * .064, z + r * Math.sin(t)];
  }, { wrapU: true, reverse: true });
  a.rod(n, 'metal', steel, [x, .80, z], [x, .85, z], .0125, { sides: m.sides });
  a.ring(n, 'metal', silver, [x, .846, z], Y, .0175, .0034, ring);
  onGrip(a, () => {
    a.box(n, 'soft', trim, [0, .825, -4.155], [.046, .11, .05], { radius: .018, segments: m.seg, rotation: [-.1, 0, 0] });
    a.ring(n, 'metal', silver, [0, .872, -4.16], Y, .023, .0018, ring);
    a.ellipsoid(n, 'soft', '#1b1f24', [0, .882, -4.16], [.026, .015, .029], { sides: m.sides, rings: 8 });
    for (let j = 0; j < 5; j++) a.box(n, 'soft', graphite, [0, .791 + .011 * j, -4.129 - .001 * j],
      [.041, .004, .005], { rotation: [-.095, 0, 0] });
    a.rod(n, 'metal', '#687178', [-.022, .86, -4.157], [.023, .86, -4.157], .011, { sides: m.sides });
    a.box(n, 'soft', copper, [-.007, .889, -4.132], [.014, .012, .013], { radius: .004 });
    a.box(n, 'soft', '#687178', [.011, .883, -4.136], [.014, .02, .014], { radius: .004 });
  });
  // Arm rest: a bare plate with its height slots, two lugs, and the pad that
  // climbs towards the wrist.
  a.box(null, 'metal', '#79828a', [.385, .7515, -3.858], [.15, .011, .296], { radius: .004 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; ++i) a.box(null, 'soft', graphite, [.385 + .067 * s, .7575, -3.944 + i * .057], [.007, .002, .034]);
    for (const dz of [-.128, .128]) {
      a.box(null, 'metal', '#565f67', [.385 + .062 * s, .765, -3.858 + dz], [.013, .024, .021]);
      a.rod(null, 'metal', silver, [.385 + .054 * s, .769, -3.858 + dz], [.385 + .071 * s, .769, -3.858 + dz], .0042, { sides: 6 });
    }
  }
  a.box(null, 'soft', '#2b323b', [.385, .784, -3.858], [.114, .03, .262], { radius: .011, segments: m.seg, rotation: [.14, 0, 0] });
  for (const s of [-1, 1]) {
    const p = (d) => [.385 + s * .049, .7995 - d * Math.sin(.14), -3.858 + d * Math.cos(.14)];
    a.rod(null, 'soft', '#8a7a5c', p(-.117), p(.117), .0014, { sides: 4, open: true });
  }
}

// Pedestal. (u, t, d) runs across it, down its face from 0 to 1, and out of it.
const lean = .7076, run = .205, half = .07;
const sn = Math.sin(lean), cs = Math.cos(lean), out = [0, cs, sn];
const at = (u, t, d = 0) => [u, .538 - sn * run * t + cs * d, -4.452 + cs * run * t + sn * d];

export const pedestalPrint = ([x, y, w, h], text) => {
  const px = u => x + (u / (2 * half) + .5) * w, py = t => y + t * h;
  const box = (u0, u1, t0, t1, fill, extra = '') => `<rect x="${px(u0)}" y="${py(t0)}" width="${px(u1) - px(u0)}" height="${py(t1) - py(t0)}" fill="${fill}" ${extra}/>`;
  let s = box(-half, half, 0, 1, '#1d262f') + box(-.066, .066, .02, .985, 'none', 'stroke="#59666e" stroke-width="1.5" rx="7"')
    + box(-.063, .063, .5, .765, '#121a21', 'rx="5"') + text(px(.024), py(.065), 'YEDEK', 12, '#c9a36b', 700)
    + text(px(-.044), py(.255), 'IŞIK', 10, '#b9c2c8', 600) + text(px(-.044), py(.475), 'BASINÇ', 10, '#b9c2c8', 600)
    + text(px(.046), py(.965), 'HAVA', 10, '#b9c2c8', 600);
  for (const t of [.165, .385]) for (let j = -4; j <= 4; ++j) {
    s += `<path transform="translate(${px(-.044)} ${py(t)}) rotate(${j * 30})" d="M0 -26v-6" stroke="#94a9af" stroke-width="1.6"/>`;
  }
  return s;
};

export function pedestal(a, m, { knob, label, screen, print }) {
  const box = (mat, tint, u, t, d, size, radius = 0) => a.box(null, mat, tint, at(u, t, d), size, { radius, rotation: [lean, 0, 0] });
  // A boxed column that tapers to the floor between the shins.
  const side = [[.538, -4.452], [.4045, -4.2965], [.372, -4.312], [.262, -4.42], [.25, -4.60], [.52, -4.60]];
  for (const s of [-1, 1]) a.face(null, 'shell', p => p[1] > .45 ? '#26303a' : '#151b22', side.map(([y, z]) => [s * half, y, z]), { reverse: s > 0 });
  for (let i = 1; i < 4; ++i) {
    const [y0, z0] = side[i], [y1, z1] = side[i + 1];
    a.quad(null, 'shell', i === 1 ? '#323d47' : '#1a2129', [[-half, y0, z0], [half, y0, z0], [half, y1, z1], [-half, y1, z1]], { reverse: true });
  }
  label([at(-half, 0, 0), at(half, 0, 0), at(half, 1, 0), at(-half, 1, 0)]);
  for (const s of [-1, 1]) {
    a.rod(null, 'metal', '#5b6871', at(s * half, .0, 0), at(s * half, 1, 0), .0036, { sides: 6 });
    for (const t of [.035, .97]) a.rod(null, 'metal', silver, at(s * .06, t), at(s * .06, t, .003), .0036, { sides: 6 });
  }
  a.rod(null, 'metal', '#5b6871', at(-half, 1, 0), at(half, 1, 0), .0036, { sides: 6 });
  // Standby display: a repeat of the live flight page in a deep bezel.
  box('soft', '#10151b', .024, .285, .004, [.074, .012, .072]);
  for (const s of [-1, 1]) {
    box('metal', '#46525c', .024 + s * .034, .285, .012, [.005, .005, .072]);
    box('metal', '#46525c', .024, .285 + s * .163, .012, [.073, .005, .005]);
  }
  const [w, h] = [.031, .0295 / run], d = .0112;
  screen([at(.024 - w, .285 + h, d), at(.024 + w, .285 + h, d), at(.024 + w, .285 - h, d), at(.024 - w, .285 - h, d)]);
  for (const t of [.165, .385]) knob(at(-.044, t), out);
  for (let j = 0; j < 2; ++j) for (let i = 0; i < 5; ++i) {
    const u = -.048 + i * .024, t = .568 + j * .125;
    box('soft', '#46525b', u, t, .004, [.019, .008, .019]);
    if ((i + j) % 2) box('glow', '#46c4e6', u, t - .02, .0085, [.009, .001, .002]);
  }
  // Round air outlet with three vanes.
  a.rod(null, 'soft', '#0b1015', at(-.012, .875, -.004), at(-.012, .875, .003), .0165, { sides: 18 });
  a.ring(null, 'metal', '#8a949b', at(-.012, .875, .003), out, .0165, .0028, { sides: 18, rings: 5 });
  for (const k of [-1, 0, 1]) box('soft', '#39444d', -.012, .875 + k * .042, .004, [.029 - Math.abs(k) * .006, .003, .003]);
  a.rod(null, 'soft', '#39444d', at(-.012, .875, .002), at(-.012, .875, .007), .0045, { sides: 8 });
}

/** The seat's handle between the thighs. */
export function seatHandle(a) {
  const path = [[-.021, .53, -3.846], [-.024, .57, -3.852], [-.027, .606, -3.86], [-.021, .632, -3.866], [0, .641, -3.869],
    [.021, .632, -3.866], [.027, .606, -3.86], [.024, .57, -3.852], [.021, .53, -3.846]];
  for (let i = 1; i < path.length; ++i) for (const k of [0, .5]) {
    const p = path[i - 1].map((v, j) => v + (path[i][j] - v) * k), q = path[i - 1].map((v, j) => v + (path[i][j] - v) * (k + .5));
    a.rod(null, 'soft', k ? '#d2a532' : '#14181d', p, q, .0076, { sides: 8 });
  }
  a.box(null, 'metal', '#5b656d', [0, .553, -3.842], [.074, .034, .02], { radius: .005 });
}
