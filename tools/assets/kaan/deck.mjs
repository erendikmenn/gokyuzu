// Deep footwell, seat, independent side consoles and canopy lining.
import { seat, trim, dark, rim } from './cabin.mjs';
import { sides } from './form.mjs';
import { placards } from './placards.mjs';
import { coatings, projectCoatings } from './coatings.mjs';
import { sills } from './sills.mjs';
import { cowl } from './cowl.mjs';
import { canopyLiner } from './canopy.mjs';
import { Z, Y, solid, alloy, graphite, charcoal, metal, rubberLip, amber, front, top, screw, rotary, rocker } from './cockpit-kit.mjs';

function lowerPanel(a, tag) {
  const root = a.root;
  a.box(root, solid, dark, [0, .646, -7.49], [.88, .32, .124], { radius: .026 });
  a.box(root, solid, trim, [0, .686, -7.394], [.261, .214, .091], { radius: .021 });
  a.box(root, solid, graphite, [0, .682, -7.348], [.237, .185, .015], { radius: .007 });
  for (let row = 0; row < 3; ++row) for (let col = 0; col < 5; ++col) {
    const x = (col - 2) * .044, y = .733 - row * .052;
    a.box(root, solid, col === 4 ? '#596875' : '#424e58', [x, y, -7.334], [.037, .043, .014], { radius: .004 });
    a.box(root, row === 0 && col === 1 ? 'ready' : solid, '#becacd', [x, y, -7.326], [.012, .003, .002]);
    a.box(root, solid, '#c1c9cb', [x, y - .008, -7.326], [.018, .0022, .002]);
  }
  for (const s of sides) {
    const x = s * .245;
    a.box(root, solid, '#242f37', [x, .681, -7.42], [.174, .183, .071], { radius: .021 });
    a.rod(root, solid, rubberLip, [x, .686, -7.39], [x, .686, -7.363], .078, { sides: 40 });
    a.ring(root, alloy, '#7e8a96', [x, .686, -7.362], Z, .074, .003, { sides: 38, rings: 6 });
    tag(root, 'dial', front(x, .686, -7.36, .117, .117));
    for (const dx of [-.069, .069]) for (const dy of [-.071, .071]) screw(a, x + dx, .686 + dy, -7.381);
    const rail = s * .378;
    a.box(root, solid, '#18232c', [rail, .692, -7.416], [.076, .177, .075], { radius: .013 });
    rotary(a, rail, .72, -7.377, .022, s * .45);
    tag(root, s < 0 ? 'GECE' : 'AYAR', front(rail, .664, -7.372, .061, .022));
    a.box(root, solid, '#38444a', [rail, .624, -7.371], [.044, .042, .012], { radius: .005 });
  }
  a.box(root, solid, graphite, [0, .514, -7.394], [.236, .123, .112], { radius: .014 });
  tag(root, 'nameplate', front(0, .53, -7.335, .175, .075));
}

function sidewalls(a, tag) {
  const root = a.root;
  a.box(root, solid, rubberLip, [0, .178, -6.938], [1.181, .044, 1.99]);
  a.box(root, solid, graphite, [0, .913, -6.068], [1.178, 1.354, .092], { radius: .037 });
  a.box(root, solid, dark, [0, .532, -7.72], [.915, .684, .187], { radius: .045 });
  for (const s of sides) {
    a.rod(root, alloy, '#818e91', [s * .144, .25, -7.398], [s * .144, .421, -7.497], .028);
    a.box(root, solid, '#27343c', [s * .144, .421, -7.432], [.164, .163, .039], { radius: .008, rotation: [-.19, 0, 0] });
    for (let j = -2; j <= 2; ++j) a.box(root, solid, rim, [s * .144, .421 + .028 * j, -7.41 - .005 * j],
      [.137, .013, .007], { rotation: [-.19, 0, 0] });
    a.cable(root, solid, rubberLip, [[s * .441, .847, -7.461], [s * .438, .757, -7.308],
      [s * .421, .778, -7.114], [s * .417, .748, -6.821], [s * .396, .659, -6.495]], .024);
  }
}

function consoleStrip(a, tag, s) {
  const x = s * .375, y = .727;
  const root = a.root;
  const groups = s < 0
    ? [['GAZ', 'MOTOR'], ['SOL', 'SAĞ'], null, ['TAXI', 'FLAP'], ['KABİN', 'GECE']]
    : [['PUSULA', 'İZ'], ['EKRAN', 'KAYIT'], null, ['AYAR', 'PANEL'], ['ANA', 'YEDEK']];
  a.box(root, solid, graphite, [x, .564, -6.925], [.246, .315, 1.295], { radius: .018 });
  for (let i = 0; i < groups.length; ++i) {
    const z = -7.29 + i * .209;
    a.box(root, solid, i % 2 ? '#2f3a43' : '#25303b', [x, y, z], [.197, .039, .206], { radius: .009 });
    for (const n of sides) {
      screw(a, x + .082 * n, y + .02, z + .092, true);
      screw(a, x + .082 * n, y + .02, z - .092, true);
      if (!groups[i]) continue;
      const xp = x + .044 * n;
      tag(root, groups[i][n > 0 ? 1 : 0], top(xp, y + .021, z - .063, .082, .034));
      if (s < 0 && i === 1) continue;
      if ((i + n) % 2) {
        rotary(a, xp, y + .021, z, .022, .6 * s * n, true);
      } else {
        rocker(a, xp, y + .021, z, n > 0, s < 0);
      }
      a.box(root, solid, '#1a1f25', [xp, y + .028, z + .063], [.048, .021, .034], { radius: .004 });
      a.box(root, i === 1 || i === 4 ? 'ready' : solid, '#72807f', [xp, y + .04, z + .063], [.029, .0027, .009]);
    }
  }
  const rail = s * .278;
  a.box(root, solid, '#1b242d', [rail, .728, -6.932], [.063, .062, 1.11], { radius: .016 });
  a.rod(root, alloy, '#566366', [rail, .763, -7.45], [rail, .763, -6.523], .009);
}

function handControls(a) {
  const base = [.322, .783, -6.974];
  a.box(a.root, solid, '#111a22', [.354, .762, -6.973], [.127, .04, .163], { radius: .015 });
  for (const x of [-.321, -.381]) {
    a.box(a.root, solid, '#151f27', [x, .767, -6.95], [.051, .037, .209], { radius: .008 });
    a.box(a.root, solid, '#080e15', [x, .785, -6.95], [.037, .007, .186], { radius: .005 });
  }
  for (let i = -4; i <= 4; i++) {
    a.box(a.root, solid, '#c2c3b9', [-.416, .753, -6.95 + .023 * i],
      [i % 2 ? .009 : .021, .003, .004]);
  }
  const stick = a.node('cockpit_stick', base);
  a.rod(stick, solid, '#1e282d', base, [.321, .853, -6.975], .036, { endRadius: .021, sides: 14 });
  for (let i = 0; i < 4; i++) a.ring(stick, solid, rubberLip, [.322, .786 + .014 * i, -6.974], Y,
    .037 - .0035 * i, .007, { sides: 14, rings: 6 });
  a.rod(stick, solid, '#293643', [.322, .841, -6.976], [.334, .957, -6.987], .025, { endRadius: .028 });
  a.box(stick, solid, '#2f3c45', [.322, .971, -6.997], [.087, .066, .059], { radius: .02, rotation: [.08, -.36, -.18] });
  a.rod(stick, alloy, metal, [.313, .974, -6.967], [.313, .979, -6.953], .014);
  a.rod(stick, solid, rubberLip, [.313, .979, -6.952], [.313, .981, -6.943], .017, { sides: 8 });
  a.box(stick, solid, amber, [.344, .992, -6.968], [.017, .012, .009], { radius: .003 });
  const lever = a.node('cockpit_throttle', [-.341, .766, -6.934]);
  for (const x of [-.321, -.381]) {
    a.box(lever, solid, '#303e4b', [x, .804, -6.958], [.029, .125, .035], { radius: .009, rotation: [-.38, 0, 0] });
    a.box(lever, solid, '#222b32', [x, .871, -6.986], [.057, .054, .098], { radius: .018 });
    a.box(lever, alloy, '#75818d', [x, .896, -6.978], [.04, .005, .029]);
    for (let i = 0; i < 6; ++i) a.box(lever, solid, '#444d4f', [x, .894, -7.025 + i * .005], [.044, .008, .0027]);
  }
}

export async function deck(a) {
  await coatings(a);
  const tag = await placards(a);
  seat(a, a.root, true);
  cowl(a, tag);
  canopyLiner(a, tag);
  lowerPanel(a, tag);
  sills(a, tag);
  sidewalls(a, tag);
  for (const side of sides) consoleStrip(a, tag, side);
  handControls(a);
  projectCoatings(a);
}
