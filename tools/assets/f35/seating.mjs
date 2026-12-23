// Diamond-cut cushions on a slightly reclined seat. Each pad uses four
// profiles and a single front cap, leaving the hidden back against the shell.
import { Color, Vector3 } from 'three';
import { mix } from '../lib/airframe.mjs';

const dark = '#151c24', cold = '#3f5162', warm = '#ad8661', thread = '#525f6d';
const sides = [-1, 1];
const tau = 2 * Math.PI;

function cushion(a, centre, width, height, depth, radius, tint, piping) {
  const [cx, cy, cz] = centre;
  const steps = height > .22 ? 4 : 2, count = 4 * steps;
  const profile = (margin, push) => {
    const x = width / 2 - margin, y = height / 2 - margin;
    const r = Math.min(x * .6, y * .65, radius - margin * .31);
    return Array.from({ length: count }, (_, i) => {
      const q = Math.floor(i / steps), t = (q + (i % steps) / (steps - 1)) * tau / 4;
      const u = (q === 0 || q === 3 ? x - r : r - x) + r * Math.cos(t);
      const v = (q < 2 ? y - r : r - y) + r * Math.sin(t);
      return [cx + u, cy + v, cz + .169 * v - push];
    });
  };
  const rings = [profile(0, 0), profile(0, depth * .63),
    profile(radius * .29, depth * .94), profile(radius * .73, depth)];
  a.grid(null, 'cloth', tint, count, 3, (u, v, i, j) => rings[j][i % count], { wrapU: true, reverse: true });
  a.face(null, 'cloth', tint, rings[3], { reverse: true });
  if (piping) {
    const seam = profile(radius * .48, depth * .988);
    for (let i = 0; i < count; ++i) {
      a.rod(null, 'soft', piping, seam[i], seam[(i+1)%count], .0023, { sides: 5, open: true });
    }
  }
}

// Rubber sleeve with soft folds round a rail. Both ends are bands closed against it, the lower one a sand-coloured clamp:
// [metres from its foot, radius].
const FOLDS = [0, 1, 2].flatMap(k => [[.0140 + .0195 * k, .0242], [.0190 + .0195 * k, .0264], [.0285 + .0195 * k, .0264]]);
const SLEEVE = [[0, .0176], [0, .0268], [.0110, .0268], [.0112, .0250], ...FOLDS, [.0725, .0242], [.0730, .0264], [.0860, .0264], [.0860, .0176]];
function sleeve(a, foot, top) {
  const n = 14, o = new Vector3(...foot), up = new Vector3(...top).sub(o).normalize();
  const x = new Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize(), z = x.clone().cross(up);
  const rubber = new Color(dark).toArray(), sand = new Color(warm).toArray();
  a.grid(null, 'soft', (_, i) => (i < 3 * (n + 1) ? sand : rubber), n, SLEEVE.length - 1, (u, v, i, j) => {
    const [h, r] = SLEEVE[j], t = tau * i / n;
    return o.clone().addScaledVector(up, h).addScaledVector(x, r * Math.cos(t)).addScaledVector(z, r * Math.sin(t)).toArray();
  }, { wrapU: true, reverse: true });
}

export function seat(a) {
  a.paint('cloth', { rough: .965, metal: .015 });
  const metal = '#677682';
  const shell = p => [p[0], p[1], -3.248 + .169 * (p[1] - .92)];
  const pad = (mat, color, c, size, radius, rotation = [0, 0, 0]) =>
    a.box(null, mat, color, c, size, { radius, rotation });
  pad('shell', dark, [0, .371, -3.53], [.465, .224, .48]);
  pad('cloth', '#334053', [0, .493, -3.569], [.454, .121, .528], .039);
  pad('shell', dark, [0, .93, -3.188], [.512, .864, .123], .035, [.168, 0, 0]);
  pad('shell', '#252e39', [0, 1.256, -3.176], [.372, .35, .157], .046, [.168, 0, 0]);
  cushion(a, [0, 1.256, -3.228], .331, .337, .084, .059, '#222c39', dark);
  cushion(a, [0, 1.263, -3.292], .276, .251, .045, .047, '#34414c', '#52616e');
  for (let j = 0; j < 5; ++j) {
    const y = .614 + j * .102;
    cushion(a, shell([0, y]), .414, .108, .108, .026, j % 2 ? '#354454' : '#3b4a59', '#232c33');
  }
  for (const s of sides) {
    const at = (x, y, z) => [s * x, y, z];
    pad('cloth', cold, at(.222, .543, -3.609), [.059, .124, .493], .025);
    pad('shell', '#293042', at(.231, .934, -3.281), [.073, .804, .123], .014, [.155, 0, s * .032]);
    const bottom = at(.251, .642, -3.451), top = at(.224, 1.244, -3.322);
    const rail = d => mix(bottom, top, d);
    a.rod(null, 'metal', '#63656b', bottom, top, .018, { sides: 10 });
    for (const offset of [.14, .44]) {
      a.rod(null, 'soft', dark, rail(offset), rail(offset + .088), .023, { sides: 10 });
      a.rod(null, 'metal', warm, rail(offset), rail(offset + .008), .024, { sides: 10 });
    }
    // The raised side wings and bound edge are visible over the shoulder.
    const tilt = [.17, -.125 * s, 0];
    pad('shell', '#151d29', at(.201, 1.253, -3.257), [.116, .315, .153], .032, tilt);
    cushion(a, at(.201, 1.261, -3.31), .092, .248, .06, .026, '#354454', thread);
    pad('shell', '#293341', at(.247, 1.28, -3.353), [.034, .209, .056], .008, [.169, 0, 0]);
    for (const y of [1.20, 1.36]) {
      const z = -3.385 + .17 * (y - 1.28);
      a.rod(null, 'metal', metal, at(.247, y, z + .01), at(.247, y, z), .012, { sides: 10 });
      a.rod(null, 'metal', dark, at(.247, y, z + .002), at(.247, y, z - .0015), .0065, { sides: 6 });
    }
    for (let j = 0; j < 4; ++j) {
      const y = 1.253 + j * .012;
      pad('soft', j === 1 ? '#d2be98' : '#a86746', at(.247, y, -3.383 + .17 * (y - 1.28)),
        [.024, .006, .004], 0, [.17, 0, .32 * s]);
    }
    // Accordion sleeve on the rail and the woven anchor entering the seatback.
    sleeve(a, rail(.735), top);
    pad('cloth', '#8d7858', at(.164, 1.016, -3.401), [.069, .148, .035], .009, [.45, 0, .065 * s]);
  }
}
