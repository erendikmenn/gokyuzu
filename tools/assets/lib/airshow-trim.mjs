// Reusable original game avatar and wheel trim for static and playable models.
// Supply an empty pivot for each. All coordinates and sizes are in the game frame.
const defaultEye = [0, 1.425, -6.69];
const olive = '#455147', harness = '#918b71';
const rubber = '#23252b', graphite = '#40454c', white = '#e0e2dd';
const tau = 2 * Math.PI, X = [1, 0, 0];

export function tyre(a, node, center, r, w) {
  const [x, y, z] = center;
  const side = s => [x + s, y, z];
  const around = (s, f, k) => [x + s, y + Math.cos(k) * r * f, z + Math.sin(k) * r * f];
  const rod = (p, q, d, color, sides = 28) => a.rod(node, 'solid', color, p, q, d, { sides });
  const ring = (s, f, d, color) => a.ring(node, 'solid', color, side(s), X, r * f, d, { sides: 28, rings: 6 });
  for (const s of [-1, 1]) {
    const profile = [[0, 1], [.58, .997], [.85, .947], [.98, .844], [1, .665], [.93, .602], [.8, .57]];
    a.grid(node, 'solid', rubber, 36, profile.length - 1,
      (u, v, i, j) => around(s * w * profile[j][0], profile[j][1], u * tau),
      { wrapU: true, reverse: s < 0 });
    ring(s * .935 * w, .652, .008, '#31343c');
    ring(s * .95 * w, .58, .016, white);
    ring(s * .953 * w, .505, .009, '#7c8489');
    ring(s * .165 * w, .994, .0036, '#6b6a68');
    ring(s * .489 * w, .99, .005, '#13141b');
    rod(side(s * .7 * w), side(s * .91 * w), r * .569, '#7f8789');
    rod(side(s * .917 * w), side(s * .963 * w), r * .435, graphite);
    rod(side(s * .947 * w), side(s * 1.023 * w), r * .29, '#c2c8c1');
    rod(side(s * 1.026 * w), side(s * 1.132 * w), r * .181, white);
    rod(side(s * 1.137 * w), side(s * 1.195 * w), r * .117, graphite, 10);
    for (let j = 0; j < 10; j++) {
      const angle = tau * j / 10;
      rod(around(s * .962 * w, .429, angle), around(s * .964 * w, .197, angle), r * .043, white, 6);
      rod(around(s * 1.01 * w, .224, angle + .32), around(s * 1.07 * w, .224, angle + .32), r * .029, graphite, 6);
    }
  }
}

export function aviator(a, part, eye = defaultEye) {
  if (!a.materials.has('visor')) a.paint('visor', { rough: .19, metal: .72 });
  // Express the authored figure relative to this seat's requested eye,
  // restoring the original rigid pivot before exporting the node.
  const pivot = part.pivot;
  part.pivot = pivot.map((p, i) => p - (eye[i] - defaultEye[i]));
  a.ellipsoid(part, 'solid', olive, [0, .88, -6.616], [.25, .391, .185], { rotation: [.144, 0, 0] });
  a.box(part, 'solid', '#5c6753', [0, 1.054, -6.69], [.38, .23, .184], { radius: .052, rotation: [.128, 0, 0] });
  a.ellipsoid(part, 'solid', '#1f2b31', [0, 1.192, -6.616], [.141, .15, .139]);
  // Sculpted ivory shell, smoked visor, chin cushion and curved trim.
  const c = [0, 1.406, -6.654];
  a.ellipsoid(part, 'solid', '#c2c8c4', c, [.169, .215, .183], { sides: 24, rings: 15 });
  a.ellipsoid(part, 'solid', '#293640', [0, 1.408, -6.764], [.151, .123, .108], { sides: 20, rings: 10 });
  a.ellipsoid(part, 'visor', '#142636', [0, 1.423, -6.783], [.147, .098, .102], { sides: 20, rings: 10 });
  a.ellipsoid(part, 'solid', '#444844', [0, 1.316, -6.78], [.099, .084, .107], { sides: 12, rings: 7 });
  a.cable(part, 'solid', '#303738', [[0, 1.307, -6.86], [-.026, 1.216, -6.895], [-.119, 1.145, -6.902],
    [-.124, .96, -6.88], [-.084, .88, -6.811]], .026);
  for (const s of [-1, 1]) {
    const side = x => s * x;
    a.rod(part, 'solid', '#343e46', [side(.128), 1.385, -6.654], [side(.179), 1.385, -6.654], .091, { sides: 14 });
    a.rod(part, 'solid', '#bfc9c8', [side(.17), 1.386, -6.654], [side(.187), 1.386, -6.654], .068, { sides: 12 });
    a.box(part, 'solid', '#8c3c3e', [side(.187), 1.393, -6.664], [.006, .031, .069]);
    const shoulder = [side(.207), 1.102, -6.601], elbow = [side(.279), .791, -6.692], hand = [side(.311), .807, -6.998];
    a.rod(part, 'solid', olive, shoulder, elbow, .091, { endRadius: .068 });
    a.ellipsoid(part, 'solid', '#5a6d59', shoulder, [.109, .116, .108], { sides: 12, rings: 7 });
    a.rod(part, 'solid', '#435444', elbow, hand, .075, { endRadius: .054 });
    a.ellipsoid(part, 'solid', '#303a37', hand, [.065, .082, .089], { sides: 10, rings: 7 });
    a.box(part, 'solid', '#a83338', [side(.321), 1.077, -6.616], [.009, .06, .084], { rotation: [0, 0, s * .18] });
    a.cable(part, 'solid', harness, [[side(.122), 1.096, -6.413], [side(.145), 1.194, -6.605],
      [side(.142), 1.099, -6.788], [side(.138), .864, -6.833], [side(.078), .717, -6.785]], .026, { sides: 6, steps: 12 });
    a.box(part, 'solid', '#b5b6a9', [side(.142), 1.087, -6.81], [.071, .063, .023], { radius: .007 });
    a.rod(part, 'solid', olive, [side(.126), .689, -6.697], [side(.169), .625, -7.106], .113);
  }
  part.pivot = pivot;
}
