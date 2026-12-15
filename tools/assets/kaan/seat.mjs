// Woven seat pads, seams and the headrest frame seen over either shoulder.
// Detailed interior only. The exterior uses its own small seat and avatar.
import { sides } from './form.mjs';
import { fastener, front } from './cockpit-kit.mjs';

const olive = '#515743', black = '#141b22', steel = '#515a61', canvas = '#303936';
const rear = (x, y, z, w, h) => {
  const q = front(x, y, z, w, h);
  return [q[1], q[0], q[3], q[2]];
};

export function pilotSeat(a, tag) {
  const root = a.root;
  const cover = (color, center, size, radius, angle = .12) =>
    a.box(root, 'webbing', color, center, size, { radius, rotation: [angle, 0, 0] });
  const rim = (color, center, size, radius, rotation = [0, 0, 0]) =>
    a.box(root, 'coat', color, center, size, { radius, rotation });
  const tube = (color, path, r) =>
    a.cable(root, 'solid', color, path, r, { sides: 6, steps: 18 });
  rim('#24313a', [0, 1.011, -6.214], [.585, 1.172, .184], .038, [.12, 0, 0]);
  rim('#1a242c', [0, .451, -6.711], [.541, .205, .641], .029);
  cover('#404638', [0, .527, -6.726], [.488, .134, .537], .034, .018);
  cover(olive, [0, .575, -6.958], [.46, .073, .122], .019, -.094);
  tube('#484f45', [[-.214, .591, -6.985], [-.182, .614, -6.973], [0, .616, -6.97],
    [.182, .614, -6.973], [.214, .591, -6.985]], .0021);
  cover('#424a3e', [0, .887, -6.333], [.46, .739, .135], .038);
  // Headrest with a leather welt around the inset cushion and a narrow back
  // plate. Keep the area immediately behind the moving camera clear.
  rim('#202d35', [0, 1.437, -6.213], [.411, .352, .182], .029, [.072, 0, 0]);
  cover('#21292b', [0, 1.423, -6.277], [.366, .294, .134], .048, .067);
  cover('#2b3537', [0, 1.419, -6.305], [.29, .246, .102], .041, .067);
  tube('#182225', [[-.173, 1.55, -6.313], [-.117, 1.561, -6.323], [0, 1.562, -6.323],
    [.117, 1.561, -6.323], [.173, 1.55, -6.313]], .0058);
  for (const side of sides) {
    const p = (x, y, z) => [side * x, y, z];
    rim(steel, p(.274, .947, -6.296), [.06, 1.221, .077], .008, [.112, 0, 0]);
    rim('#1c252a', p(.282, .596, -6.749), [.052, .221, .478], .013);
    for (let i = 0; i < 7; ++i) {
      const y = .62 + .091 * i, z = -6.437 + .011 * i;
      cover(i % 2 ? '#555c46' : '#494e41', p(.111, y, z), [.218, .087, .069], .014);
      tube('#34382c', [p(.008, y - .033, z - .037), p(.106, y - .031, z - .039),
        p(.205, y - .033, z - .037)], .0023);
    }
    // Raked wing, outer shell and two steel barrels tucked under the pad.
    const rot = [.075, side * .136, 0];
    rim('#252e36', p(.245, 1.396, -6.257), [.095, .381, .152], .019, rot);
    rim('#565f65', p(.244, 1.392, -6.322), [.085, .297, .044], .007, rot);
    rim('#243140', p(.242, 1.396, -6.336), [.072, .281, .022], .007, rot);
    cover('#2e3738', p(.215, 1.467, -6.331), [.054, .203, .089], .023, .075);
    const strip = [.165, 1.421, -6.340];
    tube('#10191d', [p(.139, 1.54, -6.331), p(.159, 1.513, -6.334), p(...strip),
      p(.161, 1.331, -6.345), p(.119, 1.303, -6.350), p(.1, 1.314, -6.315)], .0041);
    for (let i = 0; i < 18; i++) {
      const y = 1.332 + .01 * i;
      a.rod(root, 'solid', '#68726c', p(.136, y, -6.349 + (y - 1.419) * .067),
        p(.136, y + .0051, -6.349 + (y - 1.414) * .067), .00091, { sides: 4, open: true });
    }
    const x = side * .261;
    rim(black, [x, 1.431, -6.357], [.042, .239, .018], .004);
    for (const y of [1.327, 1.543]) fastener(a, root, [x, y, -6.367], [0, 0, -1], .92, true);
    const art = rear(x, 1.451, -6.368, .031, .116);
    art.push(art.shift());
    tag(root, side > 0 ? 'caution' : 'stripes', art);
    a.rod(root, 'alloy', '#626869', [x, 1.359, -6.364], [x, 1.359, -6.378], .017, { sides: 12 });
    fastener(a, root, [x, 1.359, -6.378], [0, 0, -1], 1.3, true);
    for (const y of [1.225, 1.269]) {
      a.rod(root, 'alloy', '#798585', p(.207, y, -6.325), p(.292, y, -6.325), .013);
      fastener(a, root, p(.207, y, -6.325), [-side, 0, 0], 1.24, true);
      a.rod(root, 'solid', black, p(.215, y, -6.325), p(.275, y, -6.325), .014);
    }
    // Canvas side belt and raised binding leading down to the lap.
    cover(canvas, p(.189, .964, -6.420), [.066, .504, .034], .008);
    tube('#171f25', [p(.292, 1.408, -6.226), p(.32, 1.297, -6.302), p(.345, 1.154, -6.326),
      p(.346, .914, -6.337), p(.379, .803, -6.326), p(.366, .651, -6.431)], .017);
  }
}
