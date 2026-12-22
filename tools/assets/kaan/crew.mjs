// First-person flight suit. The elbows anchor the forearms while hands and
// cuffs are baked into the two grip pivots. No skeleton, skinning or separate
// meshes for fingers. The face is always outside the first-person model.
import { sides } from './form.mjs';
import { top, tau, reach, reached, onGrips } from './cockpit-kit.mjs';

const suit = '#576753', shadow = '#39483e', binding = '#394037', edge = '#78836d';
const belt = '#666650', dark = '#252d2b', metal = '#979681';
const cloth = 'webbing', leather = 'coat';

function pad(a, part, mat, tint, point, size, rotation = [0, 0, 0], sides = 12, rings = 7) {
  a.ellipsoid(part, mat, tint, point, size, { rotation, sides, rings });
}
function seam(a, part, mat, tint, path, r = .002, steps = 12) {
  a.cable(part, mat, tint, path, r, { steps, sides: 6 });
}

// Ring stations run from the body toward the front. Adjacent folds vary in
// amplitude and spacing around the sleeve and knees.
function fabricPoint(profile, j, u, lift = 0) {
  const [x, y, z, w, h, fold] = profile[j];
  const t = u * tau, k = 1 + fold * Math.sin(t * 3 + .6 * j);
  return [x + (w + lift) * k * Math.cos(t), y + (h + lift) * k * Math.sin(t),
    z + fold * .057 * Math.cos(2 * t + j)];
}
function tailored(a, part, profile, color) {
  a.grid(part, cloth, color, 16, profile.length - 1, (u, v, i, j) => fabricPoint(profile, j, u),
    { wrapU: true, reverse: true });
}
function stitch(a, part, color, path, r = .0016) {
  for (let i = 1; i < path.length; ++i) {
    a.rod(part, cloth, color, path[i - 1], path[i], r, { sides: 5, open: true });
  }
}

function leg(a, tag, side) {
  const root = a.root;
  const p = (x, y, z) => [x * side, y, z];
  const ankle = p(.129, .374, -7.238), knee = p(.139, .708, -7.061);
  const boot = '#292d2c';
  a.rod(root, cloth, shadow, ankle, knee, .065, { endRadius: .094, sides: 14 });
  // Reinforced boot, sole, laces and fabric folds over the ankle.
  pad(a, root, leather, boot, p(.127, .38, -7.263), [.065, .119, .081], [-.32, 0, 0]);
  pad(a, root, leather, '#161b1d', p(.127, .379, -7.305), [.064, .122, .028], [-.28, 0, 0]);
  for (let i = 0; i < 4; i++) {
    a.rod(root, cloth, i % 2 ? shadow : suit, p(.132, .441 + i * .026, -7.207 + i * .014),
      p(.132, .453 + i * .026, -7.203 + i * .014), .079, { endRadius: .069, sides: 10 });
  }
  // Continuous thigh with soft knee and sewn cargos. Keep an open gap to the
  // stick at full left deflection and to the panel at maximum camera tilt.
  const profile = [
    [.104, .682, -6.52, .108, .097, .01], [.11, .682, -6.661, .108, .102, .02],
    [.113, .686, -6.744, .104, .099, .034], [.119, .688, -6.803, .106, .108, .043],
    [.123, .694, -6.842, .096, .104, .03], [.127, .698, -6.911, .099, .105, .04],
    [.132, .702, -6.937, .101, .104, .044], [.136, .707, -6.95, .091, .097, .03],
    [.138, .709, -6.99, .092, .103, .05], [.139, .712, -7.047, .096, .106, .014],
    [.14, .707, -7.089, .091, .099, .02], [.14, .692, -7.135, .077, .073, .012],
    [.14, .681, -7.155, .051, .044, .015], [.14, .676, -7.168, .002, .002, 0],
  ].map(([x, ...rest]) => [side * x, ...rest]);
  tailored(a, root, profile, ([x, y, z]) => z < -7.04 ? '#50604e' : suit);
  const turn = k => side < 0 ? .5 - k : k;
  stitch(a, root, binding, profile.map((p, j) => fabricPoint(profile, j, turn(1 / 16), .0005)));
  stitch(a, root, '#66785d', Array.from({ length: 9 }, (_, i) => fabricPoint(profile, 8, i / 16, .001)), .002);
  const pocket = p(.132, .799, -6.866);
  a.box(root, cloth, '#405242', pocket, [.131, .029, .165], { radius: .014, rotation: [.02, side * .096, 0] });
  a.box(root, cloth, '#64715a', p(.131, .814, -6.887), [.124, .013, .093], { radius: .006 });
  a.box(root, 'solid', '#28332e', p(.131, .82, -6.834), [.124, .009, .011], { radius: .004 });
  a.box(root, 'alloy', metal, p(.087, .827, -6.823), [.011, .004, .037], { rotation: [0, -.1, 0] });
  if (side < 0) {
    // A small sewn patch on the left knee and a pen loop on the right.
    tag(root, 'nameplate', top(-.131, .821, -6.89, .085, .037));
  } else {
    a.rod(root, 'alloy', '#323d4b', p(.14, .826, -6.932), p(.14, .826, -6.843), .0055);
    a.rod(root, 'alloy', '#a19981', p(.14, .826, -6.932), p(.14, .826, -6.95), .0055, { endRadius: .002 });
    a.box(root, cloth, shadow, p(.14, .826, -6.869), [.045, .016, .024], { radius: .007 });
  }
}

// Flat harness, bound edges and stitching. Unlike a tube this follows
// the jacket while retaining a consistent ribbon width.
function strap(a, path, axis, width, reverse) {
  const point = (j, u, h) => path[j].map((p, k) => p + axis[k] * u * width + (k === 1 ? h : 0));
  a.grid(a.root, cloth, belt, 4, path.length - 1,
    (u, v, i, j) => point(j, u - .5, .004 * Math.sin(u * Math.PI)), { reverse });
  for (const s of sides) {
    stitch(a, a.root, '#4e5342', path.map((_, j) => point(j, .5 * s, 0)), .0027);
    stitch(a, a.root, '#888775', path.map((_, j) => point(j, .431 * s, .001)), .00083);
  }
}

// A continuous shoulder yoke, folded collar and padded neck cover. These
// surfaces become visible only when the pilot looks down over a shoulder.
function yoke(a) {
  const profile = [
    [.635, .166, -6.599, .082, .011], [.671, .201, -6.592, .109, .028],
    [.708, .214, -6.587, .136, .041], [.788, .22, -6.573, .143, .026],
    [.84, .22, -6.563, .156, .03], [.893, .226, -6.558, .16, .018],
    [.951, .225, -6.546, .155, .026], [1.012, .231, -6.537, .15, .019],
    [1.052, .251, -6.53, .137, .02], [1.091, .263, -6.521, .123, .031],
    [1.121, .253, -6.521, .119, .029], [1.149, .222, -6.528, .105, .02],
    [1.165, .169, -6.527, .096, .018], [1.175, .138, -6.529, .096, .015],
    [1.179, .104, -6.53, .091, .018], [1.181, .003, -6.53, .003, .008],
  ];
  const point = (u, j, lift = 0) => {
    const [y, w, z, d, fold] = profile[j];
    const t = u * tau, k = 1 + fold * Math.cos(5 * t - j * .95);
    return [(w + lift) * k * Math.cos(t), y + fold * .154 * Math.sin(3 * t + j), z + (d + lift) * k * Math.sin(t)];
  };
  a.grid(a.root, cloth, ([, y]) => y > 1.08 ? '#53624d' : '#465347', 24, profile.length - 1,
    (u, v, i, j) => point(u, j), { wrapU: true, reverse: true });
  for (const j of [8, 11]) {
    stitch(a, a.root, '#3b4736', Array.from({ length: 13 }, (_, i) => point(.5 + i / 24, j, .0016)), .0028);
  }
  // Set the folded collar back on the shoulder line. Its dark inner lining
  // disappears down the neckline without putting geometry at the camera.
  const collar = [
    [1.108, .131, .115], [1.136, .139, .117], [1.166, .129, .098],
    [1.178, .132, .103], [1.208, .121, .095], [1.215, .114, .089],
    [1.217, .105, .085], [1.217, .097, .079], [1.212, .091, .076],
    [1.218, .084, .067], [1.229, .079, .061], [1.235, .058, .044],
    [1.238, .008, .006],
  ];
  function neck(u, j) {
    const [y, w, d] = collar[j], t = tau * u;
    return [w * Math.cos(t), y + d * (.19 * Math.sin(t) + .024 * Math.cos(5 * t + j * .4)),
      -6.505 + d * Math.sin(t)];
  }
  a.grid(a.root, cloth, (p, i) => i < 7 * 21 ? '#343d36' : '#101819', 20, collar.length - 1,
    (u, v, i, j) => neck(u, j), { wrapU: true, reverse: true });
  const closure = Array.from({ length: 20 }, (_, i) => neck(i / 20, collar.length - 1));
  a.face(a.root, cloth, '#101819', closure, { reverse: true, uv: closure.map(() => [0, 0]) });
  for (const j of [3, 5]) {
    a.cable(a.root, cloth, j === 3 ? '#5a6451' : '#212a29',
      Array.from({ length: 20 }, (_, i) => neck(i / 20, j)), j === 3 ? .0035 : .0056,
      { loop: true, steps: 30, sides: 5 });
  }
  const hem = [...[9, 10, 11, 12].map(j => neck(.65, j)), ...[12, 11, 10, 9].map(j => neck(.15, j))];
  seam(a, a.root, cloth, '#0b0d15', hem, .0026);
}

function jacket(a) {
  const root = a.root;
  yoke(a);
  pad(a, root, cloth, '#434f41', [0, .73, -6.636], [.223, .119, .126]);
  for (const s of sides) {
    const p = (x, y, z) => [x * s, y, z];
    const lap = [p(.248, .703, -6.661), p(.213, .781, -6.701),
      p(.157, .806, -6.731), p(.085, .804, -6.748), p(.017, .797, -6.769)];
    strap(a, lap, [0, 0, 1], .055, s > 0);
    const harness = [p(.184, 1.115, -6.401), p(.179, 1.157, -6.451), p(.171, 1.176, -6.509),
      p(.163, 1.17, -6.549), p(.158, 1.15, -6.599), p(.151, 1.098, -6.646),
      p(.139, 1.035, -6.673), p(.127, .979, -6.693),
      p(.108, .952, -6.714), p(.094, .888, -6.719), p(.087, .824, -6.736)];
    strap(a, harness, [1, -.29 * s, .25 * s], .068, false);
    a.box(root, cloth, '#404b3d', p(.166, 1.177, -6.538), [.077, .015, .064],
      { radius: .006, rotation: [-.13, 0, -.22 * s] });
    a.box(root, 'alloy', '#908f82', p(.166, 1.185, -6.538), [.071, .006, .047],
      { radius: .003, rotation: [-.13, 0, -.22 * s] });
    a.box(root, cloth, '#696952', p(.166, 1.19, -6.538), [.054, .005, .038],
      { rotation: [-.13, 0, -.22 * s] });
    a.rod(root, 'alloy', '#736e61', p(.134, 1.201, -6.538), p(.198, 1.187, -6.538), .0046, { sides: 10 });
    for (const x of [.143, .189]) {
      const y = 1.193 - .22 * (x - .166);
      a.rod(root, cloth, '#404b38', p(x, y - .002, -6.555), p(x, y + .002, -6.521), .0014, { sides: 5 });
    }
    a.box(root, 'alloy', metal, p(.111, .956, -6.712), [.065, .047, .022],
      { radius: .004, rotation: [.284, 0, -.41 * s] });
    a.box(root, 'solid', shadow, p(.111, .959, -6.722), [.044, .025, .012],
      { rotation: [.284, 0, -.41 * s] });
    a.box(root, 'alloy', '#73756b', p(.087, .824, -6.742), [.068, .018, .041], { radius: .004 });
    a.box(root, 'solid', '#424b40', p(.087, .834, -6.74), [.046, .005, .021], { radius: .002 });
    // Short folded reinforcing seams follow the convex jacket front.
    const welt = [];
    for (let j = 0; j <= 9; j++) {
      const y = .873 + j * .023;
      const x = .071 - j * .002;
      const d = .167 * Math.sqrt(Math.max(.004, 1 - (x / .234) ** 2 - ((y - .861) / .265) ** 2));
      welt.push(p(x, y + .189 * d, -6.559 + (y - .861) * .19 - d));
    }
    stitch(a, root, shadow, welt, .003);
    stitch(a, root, '#647260', welt.map(([x, y, z]) => [x, y + .002, z - .002]), .0012);
  }
  const zip = Array.from({ length: 21 }, (_, i) => {
    const t = -.42 + i * .072;
    return [0, .861 + .26 * Math.sin(t) + .031 * Math.cos(t),
      -6.569 + .05 * Math.sin(t) - .158 * Math.cos(t)];
  });
  stitch(a, root, '#2b392e', zip, .0069);
  for (let i = 2; i < zip.length - 2; ++i) {
    const [, y, z] = zip[i];
    a.rod(root, 'alloy', '#617061', [-.004, y, z - .008], [.004, y, z - .008], .004, { sides: 5 });
  }
  a.box(root, 'alloy', '#636a65', [0, .807, -6.772], [.108, .042, .082], { radius: .006 });
  a.box(root, 'solid', '#28352d', [0, .826, -6.772], [.099, .008, .074], { radius: .004 });
  a.rod(root, 'solid', dark, [0, .824, -6.774], [0, .838, -6.774], .026, { sides: 10 });
  a.rod(root, 'alloy', '#5e6562', [0, .833, -6.774], [0, .839, -6.774], .019, { sides: 14 });
  a.ring(root, 'alloy', '#a6a895', [0, .84, -6.774], [0, 1, 0], .017, .002, { sides: 15, rings: 5 });
  a.box(root, 'solid', '#28352d', [0, .84, -6.774], [.022, .002, .004], { rotation: [0, .4, 0] });
  for (const x of [-.041, .041]) for (const z of [-6.744, -6.8]) {
    a.rod(root, 'alloy', '#919886', [x, .829, z], [x, .832, z], .0035, { sides: 6 });
  }
}

function sleeve(a, grip, wrist, s) {
  const suffix = s < 0 ? 'L' : 'R', elbow = [wrist[0], wrist[1], wrist[2] + .314];
  const joint = a.node('sleeve_' + suffix, elbow);
  a.node('wrist_' + suffix, wrist, grip);
  const p = (x, y, z) => [elbow[0] + x * s, elbow[1] + y, elbow[2] - z];
  const sleeveCap = [
    [1.168, .18, -6.524, .014], [1.154, .213, -6.522, .054],
    [1.141, .219, -6.521, .068], [1.117, .227, -6.525, .079],
    [1.082, .241, -6.529, .091], [1.068, .247, -6.538, .091],
    [1.055, .257, -6.54, .085], [1.044, .266, -6.541, .091],
    [.994, .293, -6.549, .086], [.972, .318, -6.568, .078], [elbow[1] - reach[1], Math.abs(elbow[0]), elbow[2] - reach[2], .074],
  ];
  // The upper arm swings forward from the shoulder, and its rings lean with it.
  const swing = sleeveCap.map(([y]) => Math.max(0, (1.141 - y) / (1.141 - sleeveCap.at(-1)[0])));
  const cap = (u, j, dr = 0) => {
    const [y, x, z, r] = sleeveCap[j], t = u * tau, f = swing[j];
    const radial = (r + dr) * (1 + .027 * Math.sin(3 * t - .4 * j));
    return [s * (x + radial * Math.cos(t)),
      y + f * reach[1] + radial * (.342 * Math.cos(t) + .05 * Math.sin(t * 3 + j) - .55 * f * Math.sin(t)),
      z + f * reach[2] + radial * Math.sin(t)];
  };
  a.grid(a.root, cloth, suit, 16, sleeveCap.length - 1, (u, v, i, j) => cap(u, j),
    { wrapU: true, reverse: s < 0 });
  stitch(a, a.root, '#3b4b3d', sleeveCap.map((_, j) => cap(.75, j, .0015)), .0033);
  for (const j of [3, 5]) {
    stitch(a, a.root, j === 3 ? shadow : edge, Array.from({ length: 11 }, (_, i) => cap((i - 5) / 16, j, .0012)), .002);
  }
  // A rolled hem closes the upper arm over the elbow.
  stitch(a, a.root, '#4a5947', Array.from({ length: 17 }, (_, i) => cap(i / 16, sleeveCap.length - 1, .001)), .0065);
  pad(a, a.root, cloth, '#61705a', elbow, [.081, .079, .087]);
  const rings = [
    [0, .075, .073, .03], [.04, .073, .071, .04], [.061, .08, .071, .05],
    [.089, .068, .063, .05], [.119, .071, .066, .06], [.15, .068, .067, .034],
    [.166, .062, .061, .042], [.2, .065, .06, .041], [.23, .059, .059, .023],
    [.244, .058, .055, .067], [.25, .052, .054, .028], [.264, .045, .048, .025],
  ];
  const sleeveProfile = rings.map(([z, w, h, f]) => [...p(0, 0, z), w, h, f]);
  tailored(a, joint, sleeveProfile, suit);
  const angle = s < 0 ? .125 : .375;
  stitch(a, joint, '#39483e', sleeveProfile.map((_, j) => fabricPoint(sleeveProfile, j, angle, .001)), .0034);
  stitch(a, joint, edge, sleeveProfile.map((_, j) => fabricPoint(sleeveProfile, j, angle, .0037)), .0009);
  const band = (color, i, j, r, r1) => a.rod(joint, cloth, color, p(0, 0, i), p(0, 0, j), r, { endRadius: r1, sides: 15 });
  band(shadow, .24, .271, .058, .052);
  band(dark, .266, .308, .053, .048);
  band('#556053', .269, .275, .054, .054);
  band('#414b42', .291, .304, .052, .049);
  if (s < 0) {
    a.box(joint, cloth, dark, p(0, .052, .25), [.06, .021, .049], { radius: .009 });
    a.box(joint, cloth, '#535e61', p(0, .062, .25), [.05, .007, .044], { radius: .003 });
    a.box(joint, cloth, '#17232b', p(0, .066, .25), [.046, .004, .04], { radius: .002 });
    a.ring(joint, cloth, '#719689', p(0, .069, .249), [0, 1, 0], .016, .0011, { sides: 18, rings: 4 });
    for (let i = 0; i < 4; ++i) {
      const x = Math.cos(i * tau / 4), z = Math.sin(i * tau / 4);
      a.rod(joint, cloth, '#88938e', p(x * .012, .069, .249 + z * .012),
        p(x * .015, .069, .249 + z * .015), .0008, { sides: 5 });
    }
    a.rod(joint, cloth, '#c2d7c5', p(0, .069, .249), p(.009, .069, .256), .001, { sides: 5 });
    a.rod(joint, cloth, '#b6c6b2', p(0, .069, .249), p(-.005, .069, .256), .0013, { sides: 5 });
    a.box(joint, cloth, '#798074', p(.031, .053, .254), [.005, .009, .011]);
    for (let i = 0; i < 6; ++i) {
      a.box(joint, cloth, '#25332e', p(.034 + .003 * i, .043 - i * .0032, .248), [.002, .005, .036]);
    }
  }
}

const glove = '#454d46', palm = '#333a36', seamColor = '#636d60';
function finger(a, grip, points, radius) {
  seam(a, grip, leather, glove, points, radius, 9);
  const end = points[points.length - 1];
  pad(a, grip, leather, palm, end, [radius, radius, radius], [0, 0, 0], 7, 4);
  pad(a, grip, leather, '#303731', points[1], [radius * 1.08, radius, radius * 1.07], [0, 0, 0], 7, 4);
}

function rightHand(a, stick) {
  sleeve(a, stick, reached([.347, .889, -6.895]), 1);
  onGrips(a, () => rightGlove(a, stick));
}

function rightGlove(a, stick) {
  a.rod(stick, leather, palm, [.347, .888, -6.868], [.348, .897, -6.949], .042, { endRadius: .035 });
  pad(a, stick, leather, glove, [.354, .898, -6.952], [.04, .054, .048], [-.31, -.259, .05]);
  pad(a, stick, leather, palm, [.366, .9, -6.96], [.031, .042, .041], [-.27, -.26, .05]);
  // Four fingertips turn around the far side. Thumb sits across the near face.
  for (let i = 0; i < 4; ++i) {
    const y = .929 - i * .0193, len = i === 3 ? .009 : 0;
    finger(a, stick, [[.363, y, -6.962], [.364, y, -6.99], [.341, y, -7.009 + len],
      [.312 + len, y - .002, -7.005 + len], [.296 + len, y - .008, -6.985]],
    i === 3 ? .0094 : .0102);
  }
  finger(a, stick, [[.344, .907, -6.925], [.325, .927, -6.932], [.302, .939, -6.94],
    [.294, .948, -6.961]], .014);
  a.rod(stick, leather, '#29302d', [.347, .888, -6.89], [.347, .889, -6.901], .043);
  for (let i = 0; i < 3; ++i) {
    pad(a, stick, leather, seamColor, [.365, .925 - i * .019, -6.99], [.012, .008, .008],
      [-.28, .17, .2], 8, 5);
  }
}

function leftHand(a, lever) {
  sleeve(a, lever, reached([-.348, .899, -6.887]), -1);
  onGrips(a, () => leftGlove(a, lever));
}

function leftGlove(a, lever) {
  a.rod(lever, leather, palm, [-.348, .899, -6.86], [-.348, .918, -6.96], .042, { endRadius: .038 });
  pad(a, lever, leather, glove, [-.351, .916, -6.971], [.055, .036, .059], [-.13, 0, -.093]);
  pad(a, lever, leather, palm, [-.349, .94, -6.97], [.045, .014, .047], [-.13, 0, -.093]);
  for (let i = 0; i < 4; ++i) {
    const x = -.384 + i * .021;
    const dz = i === 0 ? .014 : i === 1 ? .005 : 0;
    finger(a, lever, [[x, .924, -6.994], [x, .926, -7.015], [x, .906, -7.04 + dz],
      [x - .002, .882, -7.045 + dz], [x, .858, -7.031 + dz]], i ? .0111 : .01);
    pad(a, lever, leather, '#434c43', [x, .945 - .005 * Math.abs(i - 1.5), -6.991],
      [.0086, .009, .024], [-.23, -.043 + .016 * i, -.05], 8, 5);
  }
  finger(a, lever, [[-.321, .912, -6.94], [-.296, .906, -6.952], [-.283, .885, -6.98],
    [-.29, .869, -7.001]], .014);
}

export function cockpitCrew(a, tag) {
  for (const side of sides) leg(a, tag, side);
  jacket(a);
  leftHand(a, a.nodes.get('cockpit_throttle'));
  rightHand(a, a.nodes.get('cockpit_stick'));
}
