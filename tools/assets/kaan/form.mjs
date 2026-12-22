// Art-space curves for the first-flight paint scheme. These are authored by
// eye and interpolated at export time, independent of the game's flight tuning.
import * as THREE from 'three';
import { mix } from '../lib/airframe.mjs';
import { bodyUV, uv } from './skin.mjs';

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

// Section coordinate, half-width at the chine, chine line, spine and keel.
const stations = [
  [-11.50, .009, -.08, -.072, -.091],
  [-10.85, .242, -.058, .12, -.313],
  [-9.75, .622, -.026, .46, -.66],
  [-8.76, .877, .012, .721, -.84],
  [-8.52, .933, .032, .79, -.88],
  [-7.6, 1.105, .095, 1.16, -.97],
  [-6.65, 1.256, .133, 1.51, -1.015],
  [-5.97, 1.48, .13, 1.812, -1.047],
  [-5.4, 1.79, .077, 1.79, -1.056],
  [-4.65, 2.14, .032, 1.73, -1.064],
  [-3.5, 2.31, .027, 1.6, -1.066],
  [-2.3, 2.41, .031, 1.478, -1.055],
  [-1.2, 2.48, .057, 1.32, -1.048],
  [.42, 2.53, .089, 1.156, -1.008],
  [2.3, 2.48, .105, 1.036, -.91],
  [4.45, 2.27, .121, .82, -.782],
  [5.78, 2.18, .13, .676, -.655],
  [6.6, 2.15, .131, .513, -.44],
  [7.26, 2.058, .126, .34, -.284],
  [7.62, 1.96, .125, .208, -.17],
];
export const [width, chine, crown, keel] = [1, 2, 3, 4].map(c => curve(stations.map(p => [p[0], p[c]])));
const front = -8.52, back = -5.97;
export const archStation = -7.17;
export const canopyPivot = [0, .791, front];
const aperture = curve([[front, .009], [-8.25, .298], [-7.73, .511], [-7.21, .606], [-6.53, .632], [back, .597]]);
const roof = curve([[front, .793], [-8.05, 1.151], [-7.5, 1.52], [-7.02, 1.746], [-6.56, 1.84], [back, 1.812]]);

// `whole` leaves out the waist that makes room for the intake ducts.
export function section(z, r, lower, side, whole = false) {
  const w = width(z), edge = chine(z);
  const rear = ease((z - 1.1) / 6.2);
  const shoulder = ease((z + 7.1) / 2.5) * (1 - ease((z - 3) / 4.3));
  const lobe = Math.sin(Math.PI * r) ** 1.56;
  if (lower) {
    const t = Math.max(.0001, 1 - Math.pow(r, lerp(2.3, 4.9, shoulder)));
    const s = clamp(t ** .74 - .001);
    const y = edge + (keel(z) - edge) * s - rear * .61 * lobe;
    const waist = whole ? 0 : ease((z + 6.68) / .76) * (1 - ease((z + 3.4) / .75));
    return [side * w * r * (1 - .34 * waist * ease((edge - y) / .1)), y, z];
  }
  const body = (1 - r ** 1.82) ** 1.18;
  const shelf = clamp(1 - Math.pow(r, 1.58)) ** 1.67;
  const y = edge + (crown(z) - edge) * lerp(body, shelf, .86 * shoulder) + rear * .576 * lobe;
  return [side * w * r, y, z];
}

export function bubble(z, t) {
  const a = aperture(z);
  const r = Math.sin(t * Math.PI / 2);
  const rim = section(z, a / width(z), false, 1)[1];
  const y = rim + Math.cos(t * Math.PI / 2) * (roof(z) - rim);
  const join = ease((z + 6.34) / .37);
  return [a * r, lerp(y, section(z, Math.abs(r) * a / width(z), false, 1)[1], join), z];
}

// Swept two-dimensional intake. The strake is its upper lip and the cowl starts well
// behind the ramp, so from the side the pale inboard ramp shows through the opening.
// The cowl grows out of a boxy lip into the hull's own section and shares its skin.
function intake(a, part, mat, side) {
  const S = p => [p[0] * side, p[1], p[2]];
  const tail = -2.55;
  const lip = [-4.8, -4.36, -5.68];                      // chine, lower corner, foot of the ramp
  const cowl = (u, v) => {
    const down = v < .5, t = down ? 2 * v : 2 * v - 1;
    const z = lerp(down ? lerp(lip[0], lip[1], t) : lerp(lip[1], lip[2], t), tail, u);
    const r = down ? lerp(1, .84, t) : lerp(.84, .3, t);
    // The boxy lip keeps straight edges, so its corners are taken where each edge ends.
    const [zc, zf] = [lerp(lip[1], tail, u), lerp(lip[0], tail, u)];
    const chineAt = [section(zf, 1, true, 1, true)[0], section(zf, 1, true, 1, true)[1], z];
    const corner = [width(zc) - .15, -.905, z], foot = [.975, -.94, z];
    const box = down ? mix(chineAt, corner, t) : mix(corner, foot, t);
    const p = mix(box, section(z, r, true, 1, true), ease(1.6 * u));
    const proud = v ? .008 * (1 - u ** 6) : 0;
    return { p: S([p[0] + (down ? proud : 0), p[1] - (down ? 0 : proud), z]), uv: bodyUV(z, r, side, true) };
  };
  const strip = (tint, nu, nv, sample, flip, opts = {}) =>
    a.grid(part, opts.skin ? mat : 'solid', tint, nu, nv, sample, { reverse: (side < 0) === flip, ...opts });
  for (const [v0, v1, n] of [[0, .5, 5], [.5, 1, 7]]) {
    strip('#fff', 13, n, (u, v) => cowl(u, lerp(v0, v1, v)).p, true,
      { skin: true, uv: (u, v) => cowl(u, lerp(v0, v1, v)).uv });
  }
  // Duct corners from the lip inwards: ramp top, chine, lower corner, ramp foot.
  const duct = [
    [[1.305, .035, -6.09], [2.06, .0, -4.79], [2.0, -.875, -4.35], [1.005, -.905, -5.67]],
    [[1.355, -.035, -5.60], [2.07, -.02, -4.46], [1.94, -.85, -4.02], [1.07, -.90, -5.19]],
    [[1.585, -.075, -4.58], [2.05, -.06, -4.02], [1.79, -.74, -3.68], [1.335, -.86, -4.27]],
    [[1.56, -.12, -3.46], [1.98, -.11, -3.42], [1.66, -.66, -3.32], [1.31, -.76, -3.40]],
  ];
  const at = (depth, edge, t) => {
    const i = Math.min(2, Math.floor(depth)), k = depth - i;
    const p = c => mix(duct[i][c], duct[i + 1][c], k);
    return S(mix(p(edge), p((edge + 1) % 4), t));
  };
  // Vertex shading stands in for the light that never reaches the engine face.
  const shade = (tint, from) => ([, , z]) => {
    const k = 1 - .97 * ease((z - from) / 1.25);
    return new THREE.Color(tint).multiplyScalar(k).toArray();
  };
  const wall = (edge, tint, from, d0, d1, n) => strip(shade(tint, from), n, 3,
    (u, t) => at(lerp(d0, d1, u), edge, t), false);
  wall(3, '#76838f', -4.7, 0, 1, 2);
  wall(3, '#c3ccd5', -5.1, 1, 3, 9);
  wall(0, '#4a5565', -5.3, 0, 3, 8);
  wall(1, '#aab3bc', -4.55, 0, 3, 7);
  wall(2, '#5a6573', -5.0, 0, 3, 8);
  a.quad(part, 'solid', '#030406', [0, 1, 2, 3].map(c => S(duct[3][c])), { reverse: side < 0 });
  // Ramp back and the diverter slot between it and the fuselage.
  const top = u => S([1.275 + .1 * u, .06, -6.11 + 3.1 * u]);
  strip('#3a4350', 6, 3, (u, t) => mix(cowl(.42 * u, 1).p, top(.42 * u), t), true);
  a.quad(part, 'solid', '#0b0f15', [[.86, -.9, -5.0], [1.06, -.9, -5.0], [1.36, .05, -5.0], [.86, .05, -5.0]].map(S), { reverse: side > 0 });
  // Bare-metal lip between the outer skin and the duct.
  const outer = [top(0), cowl(0, 0).p, cowl(0, .5).p, cowl(0, 1).p];
  for (const [i, j] of [[1, 2], [2, 3], [3, 0]]) {
    const metal = i === 3 ? '#8b97a3' : '#aeb9c3';
    a.quad(part, 'solid', metal, [outer[i], outer[j], S(duct[0][j]), S(duct[0][i])], { reverse: side < 0 });
    a.rod(part, 'solid', metal, outer[i], outer[j], .009, { sides: 6 });
  }
  const fold = [S(duct[1][0]), S(duct[1][3])];
  a.rod(part, 'solid', '#59646f', ...fold, .005, { sides: 5 });
}

function hull(a) {
  const part = a.node('airframe');
  const mat = 'skin';
  const paint = ([x, y, z]) => {
    const fin = Math.exp(-(((Math.abs(x) - 1.66) / .31) ** 2)) * ease((z - 3) / 1.3) * ease((8 - z) / 1.4);
    const ankle = ease((z - 6.6) / .98);
    const c = 1 - .1 * ease((.43 - y) / .6) * ease((z + 5.1) / .7) - .43 * fin - .42 * ankle;
    return [c, c, c];
  };
  for (const side of sides) {
    for (const lower of [false, true]) {
      for (const [a0, a1, rows] of [[-11.5, front, 13], [front, back, 24], [back, 7.62, 65]]) {
        const cut = a0 === front && !lower;
        const radius = (v, z) => lerp(cut ? aperture(z) / width(z) : 0, 1, lower ? 1 - (1 - v) ** 1.6 : v);
        a.grid(part, mat, paint, rows, 21,
          (u, v) => {
            const z = lerp(a0, a1, u);
            return section(z, radius(v, z), lower, side);
          }, {
            reverse: (side < 0) !== lower,
            uv: (u, v) => {
              const z = lerp(a0, a1, u);
              return bodyUV(z, radius(v, z), side, lower);
            },
          });
      }
    }
    intake(a, part, mat, side);
  }
  // Aft fairing closes the gap between the engine clusters when seen in chase view.
  for (const side of sides) {
    a.grid(part, 'solid', '#606978', 20, 1,
      (u, v) => mix(section(7.62, u, true, side), section(7.62, u, false, side), v), { reverse: side < 0 });
  }
  a.rod(part, 'solid', '#939fab', [0, -.081, -11.494], [0, -.081, -12.1], .027, { endRadius: .009, sides: 8 });
  a.rod(part, 'solid', '#bfc6ca', [0, -.081, -12.095], [0, -.081, -12.39], .01, { endRadius: .005, sides: 8 });
  for (const s of sides) {
    const edgePoints = Array.from({ length: 45 }, (_, i) => section(-11.43 + i * 18.78 / 44, 1, false, s));
    a.cable(part, 'solid', '#8492a5', edgePoints, .008, { sides: 5, steps: 84 });
  }
}

function windshield(a) {
  const pivot = a.node('canopy', canopyPivot);
  a.paint('canopy_glass', { opacity: .37, metal: .62, rough: .14, double: true });
  a.grid(pivot, 'canopy_glass', '#4d6d81', 31, 38,
    (u, v) => bubble(lerp(front, back, u), 2 * v - 1));
  const arch = archStation;
  for (const z of [front + .035, arch, back - .024]) {
    const pts = Array.from({ length: 19 }, (_, j) => bubble(z, j / 9 - 1));
    const r = z === arch ? .018 : .046;
    a.cable(pivot, 'solid', '#646f80', pts, r, { sides: 12, steps: 34 });
    a.cable(pivot, 'solid', '#17212f', pts.map(([x, y, z]) => [x * .972, y - r * .72, z]), r * .85);
  }
  // Recessed seal follows the opening canopy. The inboard edge stays dark
  // against a bright horizon, with a slim metal witness line either side.
  const seal = (t, dr, dz) => {
    const [x, y, z] = bubble(arch, t);
    const angle = t * Math.PI / 2;
    return [x - dr * Math.sin(angle), y - dr * Math.cos(angle), z + dz];
  };
  for (const [dr, color, r, dz] of [
    [.005, '#1a242e', .014, .014], [.021, '#101820', .007, .012],
    [-.005, '#61717d', .0016, .024], [.015, '#47555f', .0018, .025],
  ]) {
    const path = Array.from({ length: 35 }, (_, i) => seal(i / 17 - 1, dr, dz));
    a.cable(pivot, 'solid', color, path, r, { sides: 7, steps: 48 });
  }
  for (let j = -12; j <= 12; ++j) {
    const screw = dz => seal(j / 12.5, .003, dz);
    a.rod(pivot, 'solid', '#090f13', screw(.026), screw(.029), .0061, { sides: 8 });
    a.rod(pivot, 'solid', '#61717d', screw(.029), screw(.03), .0039, { sides: 8 });
    a.box(pivot, 'solid', '#111920', screw(.03), [.006, .0015, .0012], { rotation: [0, 0, j * .73] });
  }
  const collar = a.node('cockpit_rim');
  for (const s of sides) {
    const edge = Array.from({ length: 27 }, (_, i) => bubble(lerp(front, back, i / 26), s));
    a.cable(pivot, 'solid', '#737f93', edge, .039, { sides: 9, steps: 42 });
    a.cable(collar, 'solid', '#252f3b', edge.map(([x, y, z]) => [x, y - .034, z]), .053, { sides: 10, steps: 42 });
    a.grid(collar, 'solid', '#232f39', 28, 1, (u, v) => {
      const [x, y, z] = bubble(lerp(front, back, u), s);
      return [x, lerp(y, .18, v), z];
    }, { reverse: s > 0 });
    for (let i = 1; i < edge.length; i++) {
      const [x, y, z] = edge[i];
      a.ellipsoid(collar, 'solid', '#acb7ba', [x * 1.02, y + .024, z], [.009, .005, .009], { sides: 6, rings: 3 });
    }
  }
}

function wingPoint(s, t, r, lower, tail) {
  const x = tail ? lerp(1.69, 4.82, t) : lerp(1.76, 7.042, t);
  const start = tail ? lerp(4.97, 8.10, t) : lerp(-4.30, 2.117, t);
  const end = tail ? (t < .63 ? lerp(8.2, 10.05, t / .63) : lerp(10.05, 9.20, (t - .63) / .37))
    : lerp(5.56, 3.68, t);
  const z = lerp(start, end, r);
  const camber = (tail ? .12 : .26) * (1 - .81 * t) * Math.sin(Math.PI * r) ** .61;
  const mid = tail ? .102 + .072 * t : .046 + .047 * t;
  return [s * x, mid + (lower ? -1 : 1) * (.014 + camber), z];
}

function finPoint(s, t, r, inside) {
  const z = lerp(lerp(4.045, 6.227, t), lerp(7.14, 7.982, t), r);
  const thick = .015 + .147 * (1 - .78 * t) * Math.sin(r * Math.PI) ** .7;
  return [s * (lerp(1.542, 3.12, t) + thick * (inside ? -1 : 1)), lerp(.282, 3.58, t), z];
}

// Closed foil sections. Gaps between hinged panels are real geometry. All
// surfaces reuse one skin atlas.
function foil(a, node, kind, side, start, end, front, back) {
  const fin = kind === 'fin', tail = kind === 'tail';
  const sample = (u, v, inner) => {
    const x = lerp(start, end, u), z = lerp(front, back, v);
    return fin ? finPoint(side, x, z, inner) : wingPoint(side, x, z, inner, tail);
  };
  const span = tail ? 27 : fin ? 7 : 12;
  const chord = Math.max(3, Math.ceil((back - front) * 17));
  for (const inner of [false, true]) {
    const reverse = (side > 0) !== inner;
    const tile = (u, v) => {
      const x = lerp(start, end, u), z = lerp(front, back, v);
      return fin ? uv((side > 0) !== inner ? 'starboardFin' : kind, z, 1 - x) : uv(kind, x, z);
    };
    a.grid(node, 'skin', inner ? '#dfe5eb' : '#fff', span, chord,
      (u, v) => sample(u, v, inner), { uv: tile, reverse: fin ? !reverse : reverse });
  }
  const walls = [
    [span, t => [t, 0]], [chord, t => [1, t]], [span, t => [1 - t, 1]], [chord, t => [0, 1 - t]],
  ];
  for (const [slices, edge] of walls) {
    a.grid(node, 'solid', '#6d7a89', slices, 1,
      (t, h) => mix(sample(...edge(t), false), sample(...edge(t), true), h),
      { reverse: fin ? side > 0 : side < 0 });
  }
}

function surfaces(a) {
  for (const side of sides) {
    const suffix = sideName(side);
    const pivot = (tag, at) => a.node('ctl_' + tag + '_' + suffix, at);
    const main = a.nodes.get('airframe');
    const lead = pivot('lef', wingPoint(side, .06, .088, false, false));
    const flap = pivot('flaperon', wingPoint(side, .11, .79, false, false));
    const roll = pivot('aileron', wingPoint(side, .5, .79, false, false));
    const rudder = pivot('rudder', finPoint(side, .09, .71, false));
    foil(a, main, 'wing', side, 0, 1, .09, .79);
    foil(a, lead, 'wing', side, 0, 1, 0, .087);
    foil(a, flap, 'wing', side, 0, .493, .793, 1);
    foil(a, roll, 'wing', side, .496, 1, .793, 1);
    foil(a, main, 'fin', side, 0, 1, 0, .70);
    foil(a, rudder, 'fin', side, 0, 1, .705, 1);
    const stabilator = pivot('stabilator', [1.82 * side, .095, 6.23]);
    foil(a, stabilator, 'tail', side, 0, 1, 0, 1);
    const pos = wingPoint(side, 1, .225, false, false);
    pos[1] += .013;
    a.node('light_nav_' + suffix, pos);
    a.node('light_strobe_' + suffix, [pos[0], pos[1], pos[2] + 1.10]);
    a.ellipsoid(main, 'solid', side === 1 ? '#31b67a' : '#e52a37', pos, [.052, .042, .131]);
    a.ellipsoid(main, 'solid', '#c6d3d7', [pos[0], pos[1], pos[2] + 1.10], [.04, .037, .103]);
  }
}

export function form(a) {
  hull(a);
  windshield(a);
  surfaces(a);
}
