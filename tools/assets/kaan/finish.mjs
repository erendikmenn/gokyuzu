// Sculpted metallic finish for the rear view and recessed exterior trim.
import { sides } from './form.mjs';

const tau = 2 * Math.PI;
const gray = ['#69717a', '#878a8b', '#7c756d', '#626872', '#94918c', '#757878', '#766d68'];
const inner = ['#323234', '#453f3b', '#393837', '#484542', '#373432'];

function exhaust(a, lod, s) {
  const part = lod ? a.root : a.nodes.get('airframe');
  const mat = lod ? 'solid' : 'steel';
  const x = s * .98, y = .005;
  const point = (z, r, angle) => [x + r * Math.cos(angle), y + r * Math.sin(angle), z];
  const count = lod ? 14 : 56;
  const band = (z0, z1, r0, r1, tint, reverse = false) => {
    a.grid(part, mat, tint, count, 1, (u, v) => point(v ? z1 : z0, v ? r1 : r0, u * tau), { reverse, wrapU: true });
  };
  // Swept fairing, brushed lip, deep graphite core. LOD keeps the hollow silhouette.
  band(6.81, 7.58, .72, .845, '#738294');
  band(7.58, 7.745, .845, .809, '#5c646e');
  if (lod) {
    band(7.745, 8.46, .809, .648, '#65636a');
    band(8.46, 8.46, .648, .602, '#aaa8a0');
    band(8.46, 7.85, .602, .476, '#282a30');
    band(7.85, 7.85, .476, .004, '#0a1018');
    return;
  }
  a.node('engine_' + (s < 0 ? 1 : 2), [x, y, 5.49]);
  a.node('nozzle_' + (s < 0 ? 1 : 2), [x, y, 8.46]);
  band(7.745, 7.875, .809, .797, '#a3998a');
  band(7.861, 7.911, .81, .8, '#4b4c4f');
  band(7.91, 8.45, .796, .641, '#332d32');
  band(8.45, 8.45, .641, .605, '#a0a2a0');
  band(8.45, 8.08, .605, .535, '#2c2527');
  band(8.08, 7.709, .535, .53, '#141316');
  band(7.71, 7.71, .531, .001, '#15151a');
  for (const [z, r, thickness, c] of [
    [7.60, .838, .026, '#778590'], [7.658, .823, .019, '#332e2c'],
    [7.718, .813, .009, '#babbb4'], [7.763, .809, .012, '#55443c'],
    [7.842, .801, .012, '#c0b5a7'], [8.46, .638, .012, '#aaa59d'],
    [7.91, .513, .013, '#644339'], [7.99, .514, .019, '#4a3f38'],
    [7.746, .413, .012, '#3b3032'], [7.735, .241, .013, '#292127'],
  ]) a.ring(part, mat, c, [x, y, z], [0, 0, 1], r, thickness, { sides: 56, rings: 6 });
  for (let j = 0; j < 28; j++) {
    const d = tau / 28;
    const w = .489;
    const p = (r, z, o) => point(z, r, (j + o) * d);
    const cap = j % 2 ? .006 : -.01;
    const grayPanel = gray[(j * 3 + (s === 1 ? 0 : 2)) % gray.length];
    a.quad(part, mat, grayPanel, [
      p(.813, 7.906, -w), p(.813, 7.906, w), p(.665, 8.447 + cap, w * .95), p(.665, 8.447 + cap, -w * .95),
    ]);
    a.quad(part, mat, '#9ba19e', [
      p(.665, 8.447 + cap, -w), p(.665, 8.447 + cap, w), p(.625, 8.463 + cap, w), p(.625, 8.463 + cap, -w),
    ]);
    a.quad(part, mat, inner[j % inner.length], [
      p(.595, 8.449 + cap, -w), p(.595, 8.449 + cap, w), p(.513, 8.088, w), p(.513, 8.088, -w),
    ]);
    a.quad(part, mat, '#414147', [
      p(.809, 7.963, -.41), p(.809, 7.963, -.3), p(.69, 8.38, -.32), p(.69, 8.38, -.43),
    ]);
    a.quad(part, mat, '#cec4ae', [
      p(.805, 7.981, -.12), p(.805, 7.981, .12), p(.781, 8.061, .12), p(.781, 8.061, -.12),
    ]);
    if (j % 2) continue;
    a.rod(part, mat, '#211c1c', p(.815, 7.829, 0), p(.834, 7.829, 0), .018, { sides: 6 });
    a.rod(part, mat, '#b8b2a8', p(.827, 7.829, 0), p(.84, 7.829, 0), .012, { sides: 6 });
  }
}

function trim(a) {
  const part = a.nodes.get('airframe');
  // Spine trim: a short ridge, a pair of inlaid panels and tiny cap lights.
  const fin = [
    [0, 1.68, -4.32], [0, 1.865, -4.121], [0, 1.855, -3.998], [0, 1.63, -3.89],
  ];
  const left = fin.map(([x, y, z]) => [x - .025, y, z]), right = fin.map(([x, y, z]) => [x + .025, y, z]);
  a.quad(part, 'solid', '#dce4ec', left, { reverse: true });
  a.quad(part, 'solid', '#cedbe4', right);
  for (let i = 0; i < 3; ++i) a.quad(part, 'solid', '#e6e8e7', [left[i], right[i], right[i + 1], left[i + 1]], { reverse: true });
  a.node('light_beacon_top', [0, 1.767, -3.72]);
  a.node('light_beacon_bottom', [0, -1.105, -.3]);
  a.node('light_tail', [0, .251, 7.57]);
  for (const [where, color, size] of [
    [[0, 1.657, -3.72], '#da3446', [.069, .081, .114]],
    [[0, -1.02, -.3], '#da3446', [.077, .096, .139]],
    [[0, .219, 7.58], '#f3eaca', [.041, .047, .075]],
  ]) a.ellipsoid(part, 'solid', color, where, size);
  for (const side of sides) {
    // Fairing around the tail roots casts a soft, continuous edge in close-up views.
    a.cable(part, 'solid', '#758194', [
      [side * 1.485, .36, 3.76], [side * 1.542, .41, 4.3], [side * 1.59, .506, 5.2],
      [side * 1.587, .548, 6.2], [side * 1.566, .481, 7.24],
    ], .085, { sides: 10, steps: 14 });
  }
}

export function finish(a, lod) {
  if (!lod) a.paint('steel', { rough: .38, metal: .61 });
  for (const s of sides) exhaust(a, lod, s);
  if (!lod) trim(a);
}
