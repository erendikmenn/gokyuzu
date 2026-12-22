// The lightweight exterior cabin is visible through the curved canopy while the
// separate full flight deck and full seat upholstery stream.
import { hood } from './hood.mjs';
import { aviator } from '../lib/airshow-trim.mjs';
import { bubble } from './form.mjs';

export const eye = [0, 1.425, -6.69];
export const trim = '#303b49', dark = '#131b24', rim = '#535e68', rubber = '#222932';

function seat(a, root) {
  const taper = .12;
  a.box(root, 'solid', dark, [0, 1.032, -6.298], [.604, 1.113, .201], { radius: .063, rotation: [taper, 0, 0] });
  a.box(root, 'solid', '#353b39', [0, .885, -6.45], [.491, .73, .117], { radius: .042, rotation: [taper, 0, 0] });
  a.box(root, 'solid', '#262d31', [0, 1.43, -6.335], [.379, .372, .132], { radius: .066, rotation: [taper, 0, 0] });
  a.box(root, 'solid', '#374539', [0, .465, -6.734], [.515, .19, .569], { radius: .037 });
  for (const s of [-1, 1]) {
    a.box(root, 'solid', rim, [s * .286, .96, -6.396], [.058, 1.18, .056], { radius: .009, rotation: [taper, 0, 0] });
    a.box(root, 'solid', '#404950', [s * .251, 1.433, -6.344], [.088, .316, .165], { radius: .027, rotation: [taper, 0, 0] });
    a.box(root, 'solid', '#c9892a', [s * .255, 1.341, -6.448], [.044, .084, .013]);
    a.box(root, 'solid', rubber, [s * .283, .596, -6.757], [.06, .205, .531], { radius: .024 });
  }
}

// The tub behind and below the seat. Without it the canopy opens into the hollow
// hull, whose far side is culled. It belongs to the exterior cabin only, so the
// flight deck never shows it.
function tub(a, root) {
  const front = -8.5, rear = -5.966, floor = .2, slope = .16;
  a.grid(root, 'solid', ([, y]) => (y > 1.2 ? '#2b343e' : '#1c242d'), 26, 4, (u, v) => {
    const [x, top] = bubble(rear, 2 * u - 1);
    const y = floor + (top + .003 - floor) * (1 - v);
    return [x, y, rear - slope * (1 - (y - floor) / 1.6)];
  });
  a.grid(root, 'solid', '#141b22', 12, 2, (u, v) => {
    const z = front + (rear - front) * u;
    return [bubble(z, 1)[0] * (2 * v - 1), floor, z];
  });
  // Seat rails, the pressure bulkhead's stiffeners and two boxes of the oxygen system.
  for (const s of [-1, 1]) {
    a.box(root, 'solid', '#3d4853', [s * .2, 1.0, -6.12], [.05, 1.42, .06], { rotation: [.1, 0, 0] });
    a.box(root, 'solid', '#36414c', [s * .43, 1.0, -6.105], [.035, .8, .04], { rotation: [.1, 0, 0] });
    a.box(root, 'solid', '#4a5661', [s * .47, .66, -6.2], [.17, .3, .13], { radius: .018 });
  }
  for (const y of [.72, 1.3]) a.box(root, 'solid', '#36414c', [0, y, -6.12 + (y - .72) * .1], [1.02, .04, .035]);
}

export function lightCabin(a) {
  a.node('eye_pilot', eye);
  const cabin = a.node('interior_lite');
  tub(a, cabin);
  seat(a, cabin);
  aviator(a, a.node('pilot', [0, 0, 0], cabin), eye);
  // A painted miniature of the raked panoramic panel. Only vertex colours
  // are used through the glazing, so the flight display canvases stay asleep.
  const tilt = -.193, sn = Math.sin(tilt), cs = Math.cos(tilt);
  const pt = (x, y, d = 0) => [x, 1.035 + y * cs - d * sn, -7.437 + y * sn + d * cs];
  const patch = (c, x, y, w, h, d) => a.quad(cabin, 'solid', c,
    [pt(x, y, d), pt(x + w, y, d), pt(x + w, y + h, d), pt(x, y + h, d)]);
  a.box(cabin, 'solid', dark, pt(0, -.027, -.086), [.89, .468, .143], { radius: .021, rotation: [tilt, 0, 0] });
  patch(rim, -.39, -.164, .78, .328, -.009);
  patch('#101c2e', -.377, -.151, .754, .302, -.005);
  patch('#1f536e', -.361, .005, .271, .11, 0);
  patch('#403932', -.361, -.112, .271, .116, 0);
  patch('#699798', -.361, .001, .271, .008, .003);
  for (let i = 0; i < 7; i++) {
    patch(i % 3 ? '#81ae92' : '#deb76f', -.057, -.112 + i * .035, .05 + (i % 3) * .023, .009, 0);
    patch('#496e83', .12 + i * .035, -.092, .018, .137 + .056 * Math.cos(i * .57), 0);
  }
  for (const s of [-1, 1]) {
    const { sections } = hood(a, cabin, s, 'solid');
    const edge = sections.at(-1);
    // Close the front of the shell below the curved windscreen.
    const bottom = [s * .214, .796, -7.949];
    for (const face of [[edge[0], edge[1], bottom, [0, .796, -7.949]],
      [edge[1], edge[2], edge[5], bottom], [edge[2], edge[3], edge[4], edge[5]]]) {
      a.quad(cabin, 'solid', '#192431', face, { reverse: s < 0 });
    }
    a.box(cabin, 'solid', trim, [s * .436, .634, -6.869], [.218, .202, .84], { radius: .023 });
    a.box(cabin, 'solid', '#111a22', [s * .239, 1.266, -7.469], [.19, .018, .137], { rotation: [-.077, 0, 0] });
    for (let i = -3; i <= 3; ++i) {
      a.box(cabin, 'solid', '#364959', [s * .239 + i * .024, 1.275, -7.469], [.007, .007, .11], { rotation: [-.077, 0, 0] });
    }
    a.cable(cabin, 'solid', '#465262', [[s * .448, .77, -7.44], [s * .473, .804, -7.192],
      [s * .484, .855, -6.63], [s * .431, .986, -6.38], [s * .359, 1.096, -6.307]], .017, { steps: 12, sides: 6 });
    for (let i = 0; i < 4; ++i) {
      a.box(cabin, 'solid', i === 0 ? '#d79e46' : '#87939d', [s * .452, .766, -7.18 + i * .103], [.051, .068, .031]);
    }
  }
}
