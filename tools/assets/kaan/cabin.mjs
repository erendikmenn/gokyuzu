// The lightweight exterior cabin is visible through the curved canopy while the
// separate full flight deck streams. Seat geometry is shared between the builds.
import { aviator } from '../lib/airshow-trim.mjs';

export const eye = [0, 1.425, -6.69];
export const trim = '#303b49', dark = '#131b24', rim = '#535e68', rubber = '#222932';

export function seat(a, root, detailed) {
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
    if (detailed) {
      a.cable(root, 'solid', '#141c23', [[.29 * s, 1.4, -6.317], [.284 * s, 1.114, -6.4], [.328 * s, .921, -6.466],
        [.372 * s, .732, -6.374], [.319 * s, .611, -6.512]], .022, { sides: 10, steps: 26 });
      for (let i = 0; i < 7; i++) {
        a.box(root, 'solid', i % 2 ? '#485344' : '#50584a', [s * .119, .609 + i * .086, -6.532 + i * .01],
          [.234, .079, .045], { radius: .012, rotation: [taper, 0, 0] });
      }
    }
  }
}

export function lightCabin(a) {
  a.node('eye_pilot', eye);
  const cabin = a.node('interior_lite');
  seat(a, cabin, false);
  aviator(a, a.node('pilot', [0, 0, 0], cabin), eye);
  a.box(cabin, 'solid', dark, [0, .874, -7.525], [.909, .609, .157], { radius: .062 });
  a.box(cabin, 'solid', '#1c242d', [0, 1.191, -7.531], [.734, .094, .223], { radius: .031 });
  a.box(cabin, 'solid', '#28384b', [0, 1.011, -7.435], [.814, .292, .019]);
  for (const s of [-1, 1]) {
    a.box(cabin, 'solid', trim, [s * .436, .634, -6.869], [.218, .202, .84], { radius: .023 });
    a.rod(cabin, 'solid', rim, [s * .199, 1.229, -7.543], [s * .166, 1.392, -7.552], .016);
  }
  for (let i = 0; i < 12; ++i) {
    a.box(cabin, 'solid', i % 3 ? '#637685' : '#628d84', [-.371 + i * .066, .875, -7.424], [.03, .019, .013]);
  }
}
