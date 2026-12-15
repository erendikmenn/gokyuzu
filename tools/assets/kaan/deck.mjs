// Wide flight panel and side consoles. Shapes are arranged for the game's
// camera, with relief and edge highlights where the pilot catches the light.
import { seat, trim, dark, rim, rubber } from './cabin.mjs';
import { sides } from './form.mjs';
import { placards } from './placards.mjs';

const metal = '#84949f', rubberLip = '#10151b', amber = '#e7a438';
const graphite = '#1b242c', charcoal = '#242c34';
const tau = 2 * Math.PI;
const Z = [0, 0, 1], Y = [0, 1, 0];
const solid = 'solid', alloy = 'alloy';
const screenY = 1.004, screenZ = -7.451;
const front = (x, y, z, w, h) => [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z],
  [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]];
const top = (x, y, z, w, d) => [[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2],
  [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]];
const recessed = (x, y, z, d, along) => [x, y + (along ? d : 0), z + (along ? 0 : d)];

function screw(a, x, y, z, vertical = false, k = 1) {
  const p = d => recessed(x, y, z, d * k, vertical);
  a.rod(a.root, solid, rubberLip, p(0), p(.0015), .0058 * k, { sides: 8 });
  a.rod(a.root, alloy, metal, p(.0015), p(.003), .004 * k, { sides: 8 });
  const size = vertical ? [.0066, .0012, .0014] : [.0066, .0014, .0012];
  a.box(a.root, solid, dark, p(.0032), size.map(c => c * k), { rotation: vertical ? [0, -.49, 0] : [0, 0, .61] });
}

function rotary(a, x, y, z, radius, angle, vertical = false) {
  const p = d => recessed(x, y, z, d * radius, vertical);
  const side = vertical ? Y : Z;
  a.rod(a.root, solid, rubberLip, p(0), p(.18), radius * 1.18, { sides: 20 });
  a.rod(a.root, alloy, metal, p(.18), p(.33), radius * 1.02, { sides: 20 });
  a.rod(a.root, solid, '#353e49', p(.33), p(1.31), radius, { endRadius: radius * .91, sides: 16 });
  a.rod(a.root, solid, '#535b63', p(1.305), p(1.41), radius * .84, { sides: 16 });
  for (let j = 0; j < 10; j++) {
    const c = Math.cos(tau * j / 10), s = Math.sin(tau * j / 10);
    const o = (f, d) => {
      const k = f * radius;
      const point = p(d);
      point[0] += k * c;
      point[vertical ? 2 : 1] += k * s;
      return point;
    };
    a.rod(a.root, solid, '#171d22', o(.986, .36), o(.91, 1.33), .063 * radius, { sides: 4 });
    if (s > -.65) a.rod(a.root, solid, '#b3c1bf', o(1.34, .043), o(1.51, .043), .047 * radius, { sides: 4 });
  }
  a.ring(a.root, solid, '#252f36', p(1.411), side, .62 * radius, .039 * radius, { sides: 14, rings: 4 });
  const loc = p(1.44);
  loc[0] += radius * .439 * Math.sin(angle);
  loc[vertical ? 2 : 1] += radius * (vertical ? -.439 : .439) * Math.cos(angle);
  const scale = vertical ? [.144, .072, .811] : [.144, .811, .072];
  a.box(a.root, solid, '#e5dfcd', loc, scale.map(s => s * radius), { rotation: vertical ? [0, -angle, 0] : [0, 0, -angle] });
}

function rocker(a, x, y, z, left, active) {
  a.rod(a.root, solid, rubberLip, [x, y, z], [x, y + .006, z], .016, { sides: 10 });
  a.rod(a.root, alloy, '#818a8b', [x, y + .005, z], [x, y + .012, z], .013, { sides: 6 });
  const tip = [x, y + .038, z + (left ? -.016 : .016)];
  a.rod(a.root, alloy, '#d1cbc0', [x, y + .01, z], tip, .0041, { endRadius: .005, sides: 8 });
  a.ellipsoid(a.root, solid, active ? '#bcc5bb' : '#565e62', tip, [.0066, .008, .007], { sides: 7, rings: 4 });
}

function frame(a, tag) {
  const root = a.root, z = screenZ;
  // Recessed aluminium housing and inset gasket. The display itself is a single
  // quad so no seams can appear between the three moving instrument pages.
  a.box(root, solid, '#141b23', [0, .944, z - .105], [1.013, .515, .142], { radius: .037 });
  a.box(root, alloy, '#526170', [0, screenY, z - .047], [.957, .419, .064], { radius: .026 });
  a.box(root, solid, charcoal, [0, screenY, z - .023], [.947, .407, .04], { radius: .012 });
  a.box(root, solid, rubberLip, [0, screenY, z - .011], [.894, .365, .018], { radius: .006 });
  a.quad(a.node('screen_wide'), solid, '#fff', front(0, screenY, z, .856, .3424));
  for (const s of sides) {
    const side = s * .453;
    a.box(root, solid, '#11181e', [side, 1.003, z + .004], [.029, .315, .018], { radius: .003 });
    for (let j = 0; j < 7; j++) {
      const y = .876 + j * .042;
      a.box(root, solid, '#55606a', [side, y, z + .015], [.024, .028, .013], { radius: .004 });
      a.box(root, solid, j === 4 ? amber : '#ccd4d1', [side, y, z + .0218], [.013, .0027, .002]);
    }
    for (const x of [.067, .208, .343, .45]) screw(a, s * x, 1.19, z - .003);
    for (const y of [.838, 1.165]) screw(a, side, y, z + .001, false, 1.21);
    rotary(a, side, .82, z, .021, s * .69);
    a.box(root, solid, '#273442', [s * .455, .993, z - .147], [.125, .428, .077], { radius: .022 });
    a.box(root, solid, '#1a2028', [s * .49, .997, z - .04], [.038, .396, .099], { radius: .015 });
    for (let j = 0; j < 11; j++) {
      a.box(root, alloy, '#44505c', [s * .488, .857 + .026 * j, z + .013], [.021, .009, .011]);
    }
  }
  // Flight strip across the lower edge.
  const keys = ['NAV', 'ROTA', 'HIZ', 'OTO', 'TRİM', 'KAYIT', 'MOTOR', 'FLAP'];
  for (let i = 0; i < keys.length; ++i) {
    const x = (i - 3.5) * .099;
    a.box(root, solid, rubberLip, [x, .812, z + .006], [.094, .036, .026], { radius: .006 });
    a.box(root, solid, '#465160', [x, .812, z + .019], [.086, .03, .014], { radius: .004 });
    tag(root, keys[i], front(x, .8125, z + .027, .073, .025));
  }
  for (const x of [-.413, .413]) a.box(root, 'ready', '#fff', [x, .813, z + .013], [.017, .005, .006]);
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * .049;
    a.box(root, solid, '#2c3945', [x, 1.194, z - .004], [.044, .017, .018]);
    a.box(root, i < 2 ? 'ready' : solid, i < 2 ? '#fff' : '#617263', [x, 1.194, z + .006], [.028, .005, .004]);
  }
}

function hood(a, tag) {
  const root = a.root;
  // A faceted shroud flaring out from the combiner, with a soft rubber rolled edge.
  for (const s of sides) {
    const d = [s * .18, 1.25, -7.401], e = [s * .416, 1.224, -7.388], f = [s * .54, .998, -7.36];
    const d2 = [s * .151, 1.237, -7.746], e2 = [s * .362, 1.176, -7.67], f2 = [s * .493, .971, -7.555];
    const j = [s * .187, 1.204, -7.394], k = [s * .403, 1.196, -7.394], l = [s * .521, .995, -7.366];
    a.quad(root, solid, '#23303b', [d, e, e2, d2], { reverse: s < 0 });
    a.quad(root, solid, '#1d252f', [e, f, f2, e2], { reverse: s < 0 });
    a.quad(root, solid, '#202834', [j, k, e, d], { reverse: s < 0 });
    a.quad(root, solid, '#313944', [k, l, f, e], { reverse: s < 0 });
    a.cable(root, solid, '#141b21', [d, e, f], .0095, { steps: 17, sides: 8 });
    a.rod(root, alloy, '#697782', j, k, .0033, { sides: 7 });
    a.rod(root, solid, '#151c23', k, l, .006, { sides: 7 });
    for (let i = 0; i < 4; ++i) screw(a, s * (.22 + i * .0525), 1.224 - .0045 * i, -7.388, false, .85);
    // Vent hood with real alternating gaps in front of the coated aperture.
    const x = s * .307;
    a.box(root, solid, rubberLip, [x, 1.229, -7.532], [.17, .036, .118], { radius: .009, rotation: [-.108, 0, -.069 * s] });
    for (let i = 0; i < 13; i++) {
      a.box(root, solid, '#4a5460', [s * (.24 + i * .011), 1.253 - i * .00076, -7.53],
        [.0065, .009, .092], { rotation: [-.108, 0, -.069 * s] });
    }
    // Circular defog nozzle and a lighted control on each side.
    const knobX = s * .475;
    a.box(root, solid, '#212b35', [knobX, 1.151, -7.411], [.076, .093, .12], { radius: .013 });
    rotary(a, knobX, 1.162, -7.351, .022, s > 0 ? .21 : -1.05);
    tag(root, s > 0 ? 'IŞIK' : 'SES', front(knobX, 1.12, -7.349, .056, .021));
    const cap = [s * .221, 1.252, -7.397];
    a.box(root, solid, '#323e49', cap, [.062, .097, .092], { radius: .009 });
    for (let i = 0; i < 3; ++i) {
      const y = 1.232 + i * .024;
      a.box(root, solid, '#0c1823', [cap[0], y, -7.351], [.049, .019, .006], { radius: .002 });
      a.box(root, i === 1 ? 'ready' : solid, i === 1 ? '#fff' : i ? '#3c3833' : '#18342e',
        [cap[0], y, -7.347], [.035, .006, .004]);
    }
  }
}

function combiner(a, tag) {
  const root = a.root;
  a.paint('hud_glass', { opacity: .081, rough: .14, metal: .19, double: true });
  a.box(root, solid, '#1d2832', [0, 1.229, -7.5], [.427, .055, .197], { radius: .023 });
  a.box(root, solid, rubberLip, [0, 1.257, -7.476], [.392, .029, .134], { radius: .011 });
  a.box(root, alloy, '#436773', [0, 1.27, -7.459], [.284, .009, .08], { radius: .004 });
  a.box(root, solid, '#222c35', [0, 1.239, -7.399], [.339, .047, .026], { radius: .007 });
  for (let i = 0; i < 11; ++i) {
    if (Math.abs(i - 5) < 3) continue;
    const x = .0256 * (i - 5);
    a.box(root, solid, '#101820', [x, 1.242, -7.385], [.017, .02, .005]);
    a.box(root, alloy, '#596570', [x, 1.251, -7.382], [.016, .003, .003]);
  }
  a.box(root, solid, '#101820', [0, 1.24, -7.384], [.125, .047, .005], { radius: .002 });
  tag(root, 'nameplate', front(0, 1.24, -7.38, .12, .046));
  // Top corners clipped on the rim only. Flight glyphs sit on their own
  // transparent plane so glass tint does not reduce contrast.
  const lower = 1.273, upper = 1.543, z = -7.388;
  const pane = [[-.168, lower, z], [.168, lower, z], [.165, upper - .018, z - .017],
    [.143, upper, z - .021], [-.143, upper, z - .021], [-.165, upper - .018, z - .017]];
  a.face(root, 'hud_glass', '#7ccecb', pane);
  a.quad(a.node('screen_hud'), solid, '#fff', front(0, (lower + upper) / 2, z + .002, .306, .258));
  for (let i = 0; i < pane.length; ++i) {
    const next = pane[(i + 1) % pane.length];
    a.rod(root, alloy, i === 3 ? '#4e736e' : '#558981', pane[i], next, .0021, { sides: 6 });
  }
  for (const s of sides) {
    const low = [s * .173, 1.249, z - .01], high = [s * .171, 1.478, z - .018];
    a.rod(root, solid, '#232e38', low, high, .008, { sides: 9 });
    a.rod(root, alloy, '#596a72', [s * .168, 1.262, z - .011], [s * .163, 1.468, z - .018], .0026, { sides: 6 });
    a.rod(root, solid, '#25303a', [s * .185, 1.247, -7.565], [s * .169, 1.345, z - .014], .009);
    a.box(root, solid, trim, [s * .173, 1.296, z - .013], [.026, .076, .045], { radius: .005 });
    for (const y of [1.28, 1.304, 1.327]) screw(a, s * .173, y, z + .01, false, .75);
  }
}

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
    const side = s * .51;
    a.box(root, solid, '#29343e', [side, .65, -6.888], [.145, .81, 1.12], { radius: .024 });
    a.box(root, solid, dark, [s * .451, .942, -6.69], [.034, .233, .782], { radius: .016 });
    a.box(root, solid, '#15222b', [s * .435, 1.005, -6.794], [.052, .066, .984], { radius: .012 });
    const railTilt = [-.158, 0, 0];
    a.box(root, solid, rim, [s * .479, 1.065, -6.836], [.146, .048, .953], { radius: .008, rotation: railTilt });
    a.box(root, solid, '#1b242d', [s * .479, 1.088, -6.836], [.149, .031, .949], { radius: .008, rotation: railTilt });
    a.rod(root, alloy, metal, [s * .404, .993, -7.291], [s * .404, 1.136, -6.39], .009);
    for (let i = 0; i < 10; i++) {
      const z = -7.261 + .094 * i;
      screw(a, s * .428, 1.036 + i * .015, z, true, .98);
    }
    for (let i = 0; i < 3; ++i) {
      const z = -6.772 + i * .158, y = 1.106 + .158 * (z + 6.836);
      const corners = top(s * .489, y, z, .074, .128);
      for (const p of corners) p[1] += .158 * (p[2] - z);
      corners.push(...corners.splice(0, s > 0 ? 3 : 1));
      tag(root, i === 0 ? 'stripes' : i === 1 ? 'KABİN' : 'TR • 01', corners);
      for (const dz of [-.065, .066]) {
        a.box(root, solid, '#586068', [s * .483, y + dz * .158, z + dz],
          [.089, .004, .003], { rotation: railTilt });
      }
    }
    const grab = [[side, .987, -7.238], [s * .481, 1.116, -7.194], [s * .481, 1.153, -7.051],
      [s * .481, 1.155, -6.915], [side, 1.057, -6.894]];
    a.cable(root, solid, '#101b21', grab, .019, { sides: 9, steps: 16 });
    for (const dz of [-7.226, -6.895]) {
      const y = 1.104 + .16 * (dz + 6.836);
      a.box(root, solid, '#333e48', [side, y, dz], [.074, .035, .084], { radius: .007, rotation: railTilt });
      screw(a, side + s * .021, y + .02, dz, true);
    }
    for (let i = 0; i < 4; ++i) {
      a.box(root, solid, '#171f27', [s * .399, .988, -6.78 + .092 * i],
        [.043, .055, .074], { radius: .006, rotation: [.11, 0, 0] });
    }
    const duct = [s * .431, .931, -7.207];
    a.rod(root, solid, charcoal, [s * .431, .931, -7.323], duct, .047, { sides: 20 });
    a.ring(root, alloy, metal, duct, Z, .046, .0044, { sides: 18, rings: 7 });
    for (let j = -2; j <= 2; j++) a.box(root, solid, '#4b535c', [duct[0], duct[1] + j * .013, duct[2] + .005],
      [.073 - Math.abs(j) * .01, .004, .012], { rotation: [.47, 0, 0] });
    // Textured edge trim, handle and footwell.
    a.box(root, solid, '#263639', [s * .389, .861, -7.275], [.058, .19, .066], { radius: .011 });
    tag(root, 'stripes', front(s * .389, .865, -7.24, .052, .018));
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
  a.paint(alloy, { rough: .41, metal: .69 });
  a.paint('ready', { rough: .47, emissive: '#4cd6aa' });
  const tag = await placards(a);
  seat(a, a.root, true);
  frame(a, tag);
  hood(a, tag);
  combiner(a, tag);
  lowerPanel(a, tag);
  sidewalls(a, tag);
  for (const side of sides) consoleStrip(a, tag, side);
  handControls(a);
}
