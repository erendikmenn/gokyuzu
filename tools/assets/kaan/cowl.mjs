// The public simulator has a deep, angular hood over one recessed panoramic
// panel. Its supporting cheeks flare out over two unlike side consoles.
// All controls and placards below are original, decorative game artwork.
import { mix } from '../lib/airframe.mjs';
import { sides } from './form.mjs';
import { fastener, front, rotary, Z } from './cockpit-kit.mjs';

const ink = '#111820', steel = '#667378';
const tilt = -.193, sin = Math.sin(tilt), cos = Math.cos(tilt);
const normal = [0, -sin, cos], rotation = [tilt, 0, 0];
// Coordinates on the glass. A small rake keeps the lower bezel in reach.
const pt = (x, y, d) => [x, 1.035 + y * cos - d * sin, -7.437 + y * sin + d * cos];
const panel = (x, y, d, w, h) => front(x, y, d, w, h).map(p => pt(...p));
const plate = (a, m, c, x, y, d, w, h, t, radius = 0) =>
  a.box(a.root, m, c, pt(x, y, d), [w, h, t], { rotation, radius });

// Rounded sheet bend with a clipped corner. The layers below form one frame,
// down from the raised outer rim through the gasket onto the glass.
function outline(w, h, r, z) {
  const x = w / 2, y = h / 2;
  return [[-x + r, -y], [x - r, -y], [x, -y + r], [x, y - r], [x - r, y], [-x + r, y],
    [-x, y - r], [-x, -y + r]].map(([u, v]) => pt(u, v, z));
}
function bezel(a, tag) {
  const body = a.root;
  plate(a, 'coat', ink, 0, 0, -.083, .89, .42, .119, .022);
  const layers = [
    [.883, .409, .022, -.027, ink],
    [.878, .404, .019, -.008, '#171f2a'],
    [.866, .39, .015, .001, '#535f67'],
    [.858, .382, .013, .003, '#3b424b'],
    [.811, .354, .011, .003, '#202931'],
    [.801, .344, .009, .002, '#111a1e'],
    [.795, .338, .007, .009, '#515962'],
    [.782, .325, .005, .011, '#283138'],
    [.774, .318, .004, .011, '#11171b'],
    [.764, .309, .003, .003, '#3b4145'],
    [.754, .301, .002, -.003, '#071119'],
  ];
  let prev;
  for (const [w, h, r, d, tint] of layers) {
    const rim = outline(w, h, r, d);
    if (prev) for (let i = 0; i < rim.length; ++i) {
      const j = (i + 1) % rim.length;
      a.quad(body, 'coat', tint, [prev[i], prev[j], rim[j], rim[i]]);
    }
    prev = rim;
  }
  a.quad(a.node('screen_wide'), 'solid', '#070c14', panel(0, 0, 0, .755, .302));
  for (const s of sides) {
    for (const y of [-.157, -.115, .006, .109, .157]) fastener(a, body, pt(.417 * s, y, .003), normal, .81);
    for (const x of [-.379, -.282, -.189, -.071, .071, .189, .282, .379]) {
      fastener(a, body, pt(x, .18 * s, .0031), normal, .72, true);
    }
    plate(a, 'coat', '#16212b', s * .412, -.055, .006, .024, .073, .006, .002);
    for (let i = 0; i < 5; i++) {
      plate(a, 'solid', '#616c70', s * .412, -.085 + i * .015, .009,
        i % 2 ? .012 : .019, .00145, .001);
    }
  }
  // A lock, a brightness dial and a maker's mark embedded in the lower bezel.
  plate(a, 'solid', '#0c131b', -.325, -.178, .005, .054, .021, .009, .003);
  for (let i = 0; i < 3; ++i) {
    plate(a, i === 0 ? 'ready' : 'solid', i === 0 ? '#5b8679' : '#284138', -.341 + i * .016, -.178, .01, .011, .0042, .002);
  }
  for (let i = -5; i < 6; i++) {
    plate(a, 'solid', '#14181f', i * .029, -.179, .004, .022, .007, .003, .001);
  }
  tag(body, 'nameplate', panel(.324, -.18, .005, .086, .031));
}

function shroud(a, tag) {
  const root = a.root;
  // Right half of the hood, mirrored at the seam. Each cross section carries
  // the centre, chamfer, shoulder, knuckle and bottom of the cheek.
  const slices = [
    [-7.324, 1.269, .378, .402, 1.258, .533, 1.035, .55, .987, .534, .765],
    [-7.329, 1.275, .378, .407, 1.262, .539, 1.034, .556, .986, .54, .765],
    [-7.358, 1.275, .377, .406, 1.262, .538, 1.033, .555, .985, .54, .765],
    [-7.365, 1.27, .377, .403, 1.259, .534, 1.033, .553, .985, .538, .765],
    [-7.497, 1.267, .363, .389, 1.258, .511, 1.012, .524, .975, .506, .745],
    [-7.63, 1.247, .333, .356, 1.234, .477, .999, .491, .966, .483, .761],
    [-7.864, 1.176, .241, .272, 1.162, .413, .961, .43, .945, .407, .791],
    [-7.949, 1.131, .214, .247, 1.119, .392, .923, .407, .91, .39, .796],
  ];
  const edgeColor = ['#1d242c', '#49515b', '#1e2939', '#0b1117', '#344253', '#374455', '#313c4d', '#212d3c'];
  for (const s of sides) {
    const sections = slices.map(([z, h, x1, x2, h2, x3, h3, x4, h4, x5, h5]) =>
      [[0, h, z], [s * x1, h, z], [s * x2, h2, z], [s * x3, h3, z],
        [s * x4, h4, z], [s * x5, h5, z]]);
    for (let j = 1; j < sections.length; j++) {
      const curr = sections[j], prev = sections[j - 1];
      for (let i = 0; i < curr.length - 1; ++i) {
        const paint = i === 1 && j > 3 ? '#465260' : i === 3 ? '#364354' : edgeColor[j];
        a.quad(root, 'coat', paint, [prev[i], prev[i + 1], curr[i + 1], curr[i]], { reverse: s < 0 });
      }
    }
    // Turn the outside skin around a real flange and down to the display.
    const outer = sections[0];
    const rim = [[0, 1.244, -7.323], [s * .375, 1.244, -7.323], [s * .391, 1.235, -7.323],
      [s * .502, 1.025, -7.323], [s * .514, .987, -7.323], [s * .504, .769, -7.323]];
    const inner = [[0, 1.217, -7.485], [s * .368, 1.217, -7.485], [s * .401, 1.212, -7.485],
      [s * .442, 1.049, -7.467], [s * .445, 1.005, -7.46], [s * .441, .804, -7.418]];
    for (let j = 0; j < outer.length - 1; j++) {
      const k = j + 1;
      a.quad(root, 'coat', j < 2 ? '#2a3138' : '#343e47', [rim[j], rim[k], outer[k], outer[j]], { reverse: s < 0 });
      a.quad(root, 'coat', '#18212a', [inner[j], inner[k], rim[k], rim[j]], { reverse: s < 0 });
      a.rod(root, 'solid', '#0d151a', rim[j], rim[k], .0021, { sides: 6 });
    }
    // The return along the sloping shoulder, abrasion strip and rivets.
    for (let i = 0; i < 6; i++) {
      const p = mix(rim[2], rim[3], .083 + i * .163);
      p[0] += .014 * s;
      fastener(a, root, p, Z, i % 2 ? .76 : .8, i === 0);
    }
    for (const x of [.126, .258, .355]) fastener(a, root, [s * x, 1.2563, -7.3235], Z, .7);
    for (const i of [3, 4, 5]) {
      const p = sections[i][2], q = sections[i + 1][2];
      a.rod(root, 'solid', '#222934', p, q, .0023, { sides: 6 });
    }
    const p = sections[5][0], q = sections[5][1];
    a.rod(root, 'solid', '#141e29', p, q, .0018, { sides: 6 });
    for (const j of [1, 2, 3]) {
      const at = mix(p, q, j * .28);
      at[2] += .012; at[1] += .002;
      fastener(a, root, at, [0, 1, 0], .77);
    }
    // Recessed upper grilles, with a drawn shadow under staggered metal vanes.
    const x = s * .239;
    a.box(root, 'solid', '#101820', [x, 1.266, -7.469], [.19, .018, .137],
      { radius: .008, rotation: [-.077, 0, 0] });
    for (let j = -9; j <= 9; ++j) {
      a.box(root, 'coat', '#3a4958', [x + j * .0085, 1.276, -7.469],
        [.0037, .008, .107], { rotation: [-.077, 0, .26 * s] });
    }
    for (const dx of [-.088, .088]) {
      fastener(a, root, [x + dx, 1.277, -7.469], [0, 1, 0], .66);
    }
    const light = s === 1;
    // Each group has its own brushed lip and dark recess.
    a.box(root, 'solid', '#111b22', [s * .282, 1.25, -7.319], [.172, .023, .019], { radius: .004 });
    tag(root, light ? 'rightLamp' : 'leftLamp', front(s * .282, 1.251, -7.307, .158, .017));
    for (let j = 0; j < 4; ++j) {
      const x = s * (.223 + j * .039);
      a.box(root, 'solid', '#607074', [x, 1.26, -7.307], [.034, .001, .002]);
      if (j === 2) a.box(root, light ? 'ready' : 'solid', light ? '#759f82' : '#deb76f',
        [x, 1.24, -7.311], [.023, .002, .006]);
    }
  }
  // Pressure seams and a small recessed compass cover on the upper shroud.
  a.box(root, 'coat', '#28303a', [0, 1.24, -7.637], [.167, .031, .199],
    { radius: .012, rotation: [-.21, 0, 0] });
  a.box(root, 'coat', '#343b43', [0, 1.26, -7.548], [.183, .019, .105],
    { radius: .009, rotation: [-.146, 0, 0] });
  for (const x of [-.073, .073]) {
    fastener(a, root, [x, 1.271, -7.531], [0, 1, 0], .93, true);
    a.rod(root, 'solid', '#15202d', [x, 1.275, -7.515], [x * 1.02, 1.275, -7.465], .002);
  }
  a.rod(root, 'solid', '#a9b6b9', [0, 1.275, -7.515], [0, 1.274, -7.454], .0017, { sides: 5 });
  a.box(root, 'solid', '#192532', [0, 1.254, -7.321], [.178, .019, .006], { radius: .002 });
  tag(root, 'frontGrille', front(0, 1.254, -7.317, .173, .017));
  for (const s of sides) {
    const x = s * .138;
    a.box(root, 'coat', '#202a35', [x, 1.252, -7.32], [.078, .022, .008], { radius: .002 });
    fastener(a, root, [x, 1.253, -7.316], Z, .83, true);
  }
  // Dark segmented strip above the display. Recessed slits catch the sky.
  a.box(root, 'coat', '#19252e', [0, 1.242, -7.366], [.287, .026, .067], { radius: .004 });
  for (let i = -12; i <= 12; ++i) {
    a.box(root, 'solid', '#0b0e14', [.0105 * i, 1.238, -7.331], [.0063, .011, .006]);
  }
}

function cheeks(a, tag) {
  const root = a.root;
  for (const side of sides) {
    const x = side * .44;
    const y = 1.003, z = -7.362;
    // Chamfered tray on each side of the display. A turned-in hood darkens
    // the outer edge. The upper wedges sit behind the illuminated strips.
    const box = (m, color, x, y, z, w, h, depth, r, options = {}) =>
      a.box(root, m, color, [x, y, z], [w, h, depth], { radius: r, ...options });
    box('coat', '#333e49', x, y, z - .044, .109, .287, .088, .011);
    box('solid', '#778086', x, y + .01, z - .005, .099, .242, .013, .005);
    box('coat', '#141b21', x, y + .01, z + .001, .095, .24, .006, .003);
    tag(root, side < 0 ? 'leftFace' : 'rightFace', front(x, y + .011, z + .005, .09, .229));
    // Exposed mounting bolts and stamped upper filler tucked into the angle.
    const fill = [[.393, 1.134], [.45, 1.134], [.407, 1.226], [.393, 1.226]];
    a.quad(root, 'coat', '#29343e', fill.map(([x, y]) => [x * side, y, z + .002]), { reverse: side < 0 });
    for (let n = 0; n < 4; ++n) {
      const start = [.409 * side, 1.155 + .014 * n, z + .003];
      const end = [(.432 - .006 * n) * side, start[1], z + .003];
      a.rod(root, 'solid', '#151d24', start, end, .0035, { sides: 6 });
    }
    fastener(a, root, [.404 * side, 1.208, z + .004], Z, .8, true);
    for (const dx of [-.034, .034]) for (const dy of [-.093, .12]) {
      fastener(a, root, [x + dx, y + dy, z + .005], Z, .56, true);
    }
    a.rod(root, 'alloy', '#5f6263', [side * .393, .941, z], [side * .393, 1.166, z], .0028, { sides: 7 });
    a.rod(root, 'solid', '#0e151b', [side * .398, .941, z], [side * .398, 1.163, z], .0035, { sides: 7 });
    // Short toggle row below a knurled brass or aluminium cap.
    rotary(a, x, .989, z + .005, .0215, side < 0 ? -.91 : .62);
    for (const d of sides) {
      const k = x + d * .02;
      if (side < 0) {
        a.rod(root, 'alloy', '#a6a69a', [k, .927, z], [k, .927, z + .012], .009, { sides: 6 });
        a.rod(root, 'alloy', steel, [k, .927, z + .012], [k, .927 + d * .007, z + .033], .0033,
          { endRadius: .0043, sides: 8 });
      } else {
        box('coat', '#545d65', k, .922, z + .013, .027, .027, .019, .004, { rotation: [.18 * d, 0, 0] });
        box('solid', '#dfddd6', k, .924, z + .022, .015, .003, .002, .0006);
      }
    }
    if (side < 0) {
      // A guarded red switch with a steel hinge, darker recess and gold tip.
      box('solid', '#171a20', x - .011, 1.072, z + .008, .046, .056, .009, .003);
      box('coat', '#ac3228', x - .011, 1.081, z + .022, .036, .046, .029, .005,
        { rotation: [-.23, 0, 0] });
      box('solid', '#d3694d', x - .011, 1.105, z + .021, .039, .005, .023, .001);
      a.rod(root, 'alloy', '#a89779', [x - .036, 1.054, z + .017], [x + .014, 1.054, z + .017],
        .005, { sides: 8 });
      for (let i = 0; i < 4; ++i) box('solid', '#782a22', x - .011, 1.07 + .006 * i, z + .041 - i * .0015,
        .028, .002, .002, 0);
      for (let i = 0; i < 3; ++i) box('solid', i ? '#443e29' : '#eabe5a', x + .024, 1.053 + i * .017,
        z + .009, .012, .009, .007, .001);
    } else {
      // A fabric strain relief and two split rockers on the opposite tray.
      for (const n of sides) {
        const k = x + n * .018;
        box('solid', '#0d141a', k, 1.075, z + .008, .031, .049, .012, .003);
        box('coat', '#46525f', k, 1.075, z + .018, .027, .04, .016, .005, { rotation: [.22 * n, 0, 0] });
        box('solid', '#9fb6b8', k, 1.078, z + .027, .017, .003, .002, .0008);
        box('solid', '#1b2225', k, 1.07, z + .026, .017, .002, .002, 0);
      }
    }
  }
}

export function cowl(a, tag) {
  bezel(a, tag);
  shroud(a, tag);
  cheeks(a, tag);
  // An unframed, transparent flight overlay. No free-standing glass, posts
  // or other geometry across the principal view out of the windscreen.
  // The first shadow pass precedes asynchronous screen binding. A clear
  // placeholder prevents a white flash or a floating rectangular shadow.
  a.paint('projection', { opacity: 0 });
  a.quad(a.node('screen_hud'), 'projection', '#fff', front(0, 1.43, -7.407, .5, .31));
}
