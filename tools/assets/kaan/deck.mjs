// Deep footwell, seat, independent side consoles and canopy lining.
import { cockpitCrew } from './crew.mjs';
import { pilotSeat } from './seat.mjs';
import { footwell } from './footwell.mjs';
import { sides } from './form.mjs';
import { placards } from './placards.mjs';
import { coatings, projectCoatings } from './coatings.mjs';
import { sills } from './sills.mjs';
import { cowl } from './cowl.mjs';
import { canopyLiner } from './canopy.mjs';
import { Y, solid, alloy, graphite, metal, rubberLip, amber, top, screw, rotary, rocker, onGrips } from './cockpit-kit.mjs';

function consoleStrip(a, tag, s) {
  const x = s * .375, y = .727, root = a.root;
  // The control stands first, right behind the lower side panel, as in the
  // simulator: the hands are in the picture from the first frame.
  const covers = [
    [-7.137, .29, null],
    [-6.944, .084, s < 0 ? ['SOL', 'SAĞ'] : ['EKRAN', 'KAYIT']],
    [-6.815, .164, s < 0 ? ['GAZ', 'MOTOR'] : ['PUSULA', 'İZ']],
    [-6.659, .137, s < 0 ? ['TAXI', 'FLAP'] : ['AYAR', 'PANEL']],
    [-6.481, .22, s < 0 ? ['KABİN', 'GECE'] : ['ANA', 'YEDEK']],
  ];
  a.box(root, 'coat', graphite, [x, .564, -6.925], [.246, .315, 1.295], { radius: .018 });
  for (let i = 0; i < covers.length; ++i) {
    const [z, len, labels] = covers[i];
    a.box(root, 'coat', i % 2 ? '#3a4650' : '#29343d', [x, y, z], [.196, .039, len], { radius: .006 });
    for (const n of sides) {
      for (const d of sides) screw(a, x + .082 * n, y + .02, z + d * (len / 2 - .011), true);
      if (!labels) continue;
      const xp = x + .042 * n;
      const labelZ = z + (i === 1 ? -.016 : i === 3 ? -.045 : -.052);
      tag(root, labels[n > 0 ? 1 : 0], top(xp, y + .021, labelZ, .075, .029));
      if (i !== 1) {
        if ((i + n) % 2) rotary(a, xp, y + .021, z, .0198, .6 * s * n, true);
        else rocker(a, xp, y + .021, z, n > 0, s < 0);
      }
      const switchZ = i === 1 ? z + .017 : z + (i === 3 ? .046 : .055);
      a.box(root, 'solid', '#0c1319', [xp, y + .026, switchZ], [.049, .013, .026], { radius: .003 });
      a.box(root, 'coat', '#313e49', [xp, y + .034, switchZ], [.042, .013, .021], { radius: .003 });
      const lit = (i === 1 && n < 0) || i === 4;
      a.box(root, lit ? 'ready' : solid, lit ? '#689179' : '#515a57', [xp, y + .042, switchZ], [.027, .002, .005]);
    }
  }
  // Each control runs in its own cradle. The small separators, data plates
  // and inset screws remain behind the grip throughout its entire travel.
  tag(root, s < 0 ? 'leftLabel' : 'rightLabel', top(x, .748, -7.035, .141, .055));
  a.box(root, 'coat', '#202c37', [s * .27, .728, -6.92], [.052, .062, 1.043], { radius: .011 });
  a.rod(root, alloy, '#566366', [s * .27, .76, -7.389], [s * .27, .76, -6.463], .0068);
  for (let i = 0; i < 9; i++) {
    const z = -7.354 + .107 * i;
    a.box(root, 'coat', '#202830', [s * .271, .758, z], [.029, .015, .025]);
    screw(a, s * .271, .767, z, true, .82);
  }
}

function handControls(a) {
  const base = [.322, .783, -6.974];
  a.box(a.root, solid, '#111a22', [.354, .752, -6.973], [.127, .06, .163], { radius: .015 });
  for (const x of [-.321, -.381]) {
    a.box(a.root, solid, '#151f27', [x, .757, -6.95], [.051, .057, .209], { radius: .008 });
    a.box(a.root, solid, '#080e15', [x, .785, -6.95], [.037, .007, .186], { radius: .005 });
  }
  for (let i = -4; i <= 4; i++) {
    a.box(a.root, solid, '#c2c3b9', [-.416, .7315, -6.95 + .023 * i],
      [i % 2 ? .009 : .021, .003, .004]);
  }
  const stick = a.node('cockpit_stick', base);
  a.rod(stick, 'coat', '#1e282d', base, [.321, .853, -6.975], .036, { endRadius: .021, sides: 14 });
  for (let i = 0; i < 4; i++) a.ring(stick, 'coat', rubberLip, [.322, .786 + .014 * i, -6.974], Y,
    .037 - .0035 * i, .007, { sides: 14, rings: 6 });
  a.rod(stick, 'coat', '#293643', [.322, .841, -6.976], [.334, .957, -6.987], .025, { endRadius: .028 });
  a.box(stick, 'coat', '#2f3c45', [.322, .971, -6.997], [.087, .066, .059], { radius: .02, rotation: [.08, -.36, -.18] });
  a.rod(stick, 'coat', metal, [.313, .974, -6.967], [.313, .979, -6.953], .014);
  a.rod(stick, 'coat', rubberLip, [.313, .979, -6.952], [.313, .981, -6.943], .017, { sides: 8 });
  a.box(stick, 'coat', amber, [.344, .992, -6.968], [.017, .012, .009], { radius: .003 });
  a.ring(stick, 'coat', '#79858b', [.313, .981, -6.943], [0, 0, 1], .014, .0017, { sides: 15, rings: 5 });
  for (let i = -2; i <= 2; ++i) {
    a.box(stick, 'coat', '#3d464d', [.313, .981 + .0038 * i, -6.941], [.02 - Math.abs(i) * .004, .0016, .002]);
  }
  a.box(stick, 'coat', '#26323a', [.314, 1.006, -6.996], [.045, .009, .033], { radius: .004 });
  for (let i = -2; i <= 2; ++i) {
    a.box(stick, 'coat', '#556269', [.314 + i * .007, 1.013, -6.996], [.004, .006, .022]);
  }
  const lever = a.node('cockpit_throttle', [-.341, .766, -6.934]);
  for (const x of [-.321, -.381]) {
    a.box(lever, 'coat', '#303e4b', [x, .804, -6.958], [.029, .125, .035], { radius: .009, rotation: [-.38, 0, 0] });
    a.box(lever, 'coat', '#222b32', [x, .871, -6.986], [.057, .054, .098], { radius: .018 });
    a.box(lever, 'coat', '#75818d', [x, .896, -6.978], [.04, .005, .029]);
    for (let i = 0; i < 6; ++i) a.box(lever, 'coat', '#444d4f', [x, .894, -7.025 + i * .005], [.044, .008, .0027]);
  }
}

export async function deck(a) {
  await coatings(a);
  const tag = await placards(a);
  pilotSeat(a, tag);
  cowl(a, tag);
  canopyLiner(a, tag);
  footwell(a, tag);
  sills(a, tag);
  for (const side of sides) consoleStrip(a, tag, side);
  onGrips(a, () => handControls(a));
  cockpitCrew(a, tag);
  projectCoatings(a);
}
