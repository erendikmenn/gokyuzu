// The reference simulator has a completely open footwell below the main
// display, a row of small push buttons, two skeletal pedals and uneven
// side panels. The brass tread catches stray light down the centre.
import { sides } from './form.mjs';
import { fastener, front, top, Z } from './cockpit-kit.mjs';

const black = '#121a20', steel = '#5b6973', brass = '#827f72';

function pedal(a, side) {
  const root = a.root, cx = .128 * side;
  const angle = -.29;
  const P = (x, y, z) => [cx + x, .442 + y * Math.cos(angle) - z * Math.sin(angle),
    -7.328 + y * Math.sin(angle) + z * Math.cos(angle)];
  const rod = (from, to, r, c, n = 9) => a.rod(root, 'alloy', c, from, to, r, { sides: n });
  const box = (c, x, y, z, w, h, d) => a.box(root, 'coat', c, P(x, y, z), [w, h, d], { rotation: [angle, 0, 0] });
  const rim = [[-.068, -.078], [-.066, .079], [-.037, .112], [.037, .112], [.066, .079], [.068, -.078]];
  // Recessed rectangular holes, turned perimeter and two different tread patterns.
  a.face(root, 'solid', '#111b24', rim.map(([x, y]) => P(x, y, -.003)), { reverse: true });
  for (let i = 0; i < rim.length; ++i) {
    const p = rim[i], q = rim[(i + 1) % rim.length];
    rod(P(...p, 0), P(...q, 0), .0081, brass);
  }
  for (let i = -2; i <= 2; ++i) {
    const x = i * .026;
    rod(P(x, .012, .001), P(x, Math.abs(i) === 2 ? .093 : .111, .001), .0046, '#868376', 6);
  }
  for (const y of [.012, .059]) rod(P(-.066, y, .002), P(.066, y, .002), .0052, '#a69a78', 8);
  for (let j = 0; j < 4; ++j) box('#8c8975', 0, -.004 - j * .02, .005, .133, .009, .016);
  box('#394859', 0, -.088, -.003, .151, .031, .036);
  rod(P(-.088, -.092, .016), P(.088, -.092, .016), .009, '#909790');
  for (const s of sides) {
    const x = s * .056;
    const joint = [cx + x, .268, -7.145];
    a.box(root, 'coat', '#262f35', joint, [.043, .077, .147], { radius: .006 });
    rod(joint, P(x, -.091, -.024), .013, '#6e7570');
    rod(P(x, -.096, -.015), P(x, .096, -.015), .011, steel);
    fastener(a, root, P(x, -.083, .016), Z, 1.09);
  }
  a.box(root, 'solid', '#42505c', [cx, .219, -7.145], [.199, .021, .514], { radius: .006 });
  a.box(root, 'coat', '#161f25', [cx, .23, -7.136], [.181, .014, .479]);
  for (let i = -3; i <= 3; ++i) {
    a.box(root, 'coat', '#333d42', [cx + .023 * i, .237, -7.141], [.015, .007, .393]);
  }
}

function dashboard(a, tag) {
  const root = a.root;
  a.box(root, 'coat', '#1c2733', [0, .808, -7.49], [.87, .103, .155], { radius: .012 });
  a.box(root, 'solid', '#566169', [0, .778, -7.42], [.435, .11, .059], { radius: .011 });
  a.box(root, 'coat', '#172229', [0, .779, -7.396], [.425, .104, .021], { radius: .005 });
  tag(root, 'breakers', front(0, .781, -7.383, .405, .096));
  for (let i = 0; i < 8; ++i) {
    const x = (i - 3.5) * .0473;
    a.rod(root, 'alloy', '#798086', [x, .781, -7.382], [x, .781, -7.374], .016, { sides: 8 });
    a.rod(root, 'solid', black, [x, .781, -7.373], [x, .781, -7.356], .0132, { sides: 12, endRadius: .011 });
    a.rod(root, 'solid', i === 3 ? '#9b4538' : '#535e65', [x, .781, -7.355], [x, .781, -7.352], .0098, { sides: 12 });
  }
  for (const s of sides) for (const y of [.747, .815]) fastener(a, root, [.195 * s, y, -7.382], Z, .78);
  a.box(root, 'solid', '#0c1118', [0, .71, -7.418], [.338, .041, .076], { radius: .006 });
  tag(root, 'stencil', front(0, .71, -7.378, .125, .039));
  // Left auxiliary switch plate. The narrower right panel houses a covered
  // socket with louvres, a carrying grip and two wire keepers.
  for (const s of sides) {
    const x = s * .323;
    a.box(root, 'coat', '#273543', [x, .75, -7.404], [.191, .151, .159], { radius: .011 });
    a.box(root, 'solid', '#59616a', [x, .785, -7.322], [.175, .112, .015], { radius: .004 });
    a.box(root, 'coat', '#1c2227', [x, .785, -7.313], [.17, .108, .011], { radius: .004 });
    for (const dx of [-.077, .077]) for (const y of [.749, .823]) {
      fastener(a, root, [x + dx, y, -7.306], Z, .82, true);
    }
    if (s < 0) {
      tag(root, 'leftLabel', front(x, .809, -7.306, .129, .05));
      for (let i = 0; i < 4; i++) {
        const u = x - .057 + .037 * i;
        a.rod(root, 'alloy', brass, [u, .769, -7.306], [u, .769, -7.298], .0117, { sides: 6 });
        const end = [u, .77 + (i % 2 ? -.012 : .012), -7.268];
        a.rod(root, 'alloy', '#9aa3a7', [u, .769, -7.301], end, .004, { sides: 7 });
        a.ellipsoid(root, 'coat', i === 0 ? '#bd5837' : '#bec3b4', end, [.005, .006, .009], { sides: 7, rings: 4 });
      }
      a.rod(root, 'solid', '#d4972f', [x + .001, .75, -7.303], [x + .001, .78, -7.269], .0036);
    } else {
      tag(root, 'shutter', front(x, .788, -7.306, .132, .089));
      const path = [[x - .059, .768, -7.306], [x - .048, .768, -7.278],
        [x, .768, -7.277], [x + .048, .768, -7.278], [x + .059, .768, -7.306]];
      a.cable(root, 'alloy', steel, path, .005);
    }
  }
}

export function footwell(a, tag) {
  const root = a.root;
  dashboard(a, tag);
  a.box(root, 'coat', black, [0, .178, -6.938], [1.181, .044, 1.99]);
  // Access plate with grip strips between the pilot's boots.
  a.box(root, 'solid', '#39444c', [0, .203, -6.98], [.27, .01, .46]);
  for (let i = 0; i < 6; ++i) a.box(root, 'solid', '#59646a', [0, .21, -7.16 + .072 * i], [.22, .005, .016]);
  for (const s of sides) for (const z of [-7.19, -6.77]) fastener(a, root, [.122 * s, .209, z], [0, 1, 0], 1.1, true);
  a.box(root, 'coat', '#16222b', [0, .913, -6.068], [1.178, 1.354, .092], { radius: .037 });
  a.box(root, 'webbing', '#13191d', [0, .532, -7.72], [.915, .684, .187], { radius: .045 });
  a.box(root, 'coat', '#2d3944', [0, .475, -7.556], [.069, .563, .149], { radius: .009 });
  a.box(root, 'solid', '#11171f', [0, .339, -7.366], [.068, .246, .519]);
  tag(root, 'stripes', top(0, .463, -7.25, .057, .127));
  for (const s of sides) {
    pedal(a, s);
    // Bundled data cables entering the underside of each panel.
    for (let j = 0; j < 3; ++j) {
      const x = s * (.17 + .022 * j);
      const path = [[x, .767, -7.411], [x, .663, -7.455], [x - .023 * s, .59, -7.568],
        [x - .022 * s, .471, -7.55], [x - .03 * s, .361, -7.498]];
      a.cable(root, 'solid', j === 1 ? '#3d423c' : '#1d2427', path, .01, { sides: 6, steps: 13 });
      a.rod(root, 'alloy', '#6f7778', path[0], [x, .713, -7.427], .012, { sides: 7 });
    }
  }
}
