// The lightweight exterior cabin is visible through the curved canopy while the
// separate full flight deck streams. Seat geometry is shared between the builds.
export const eye = [0, 1.425, -6.69];
export const trim = '#303b49', dark = '#131b24', rim = '#535e68', rubber = '#222932';
const olive = '#455147', harness = '#918b71';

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

function aviator(a, part) {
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
}

export function lightCabin(a) {
  a.node('eye_pilot', eye);
  a.paint('visor', { rough: .19, metal: .72 });
  const cabin = a.node('interior_lite');
  seat(a, cabin, false);
  aviator(a, a.node('pilot', [0, 0, 0], cabin));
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
