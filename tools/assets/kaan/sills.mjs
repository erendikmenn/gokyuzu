// Conformal cockpit trim. The painted sill follows the same aperture as
// the exterior fuselage so that the join holds up from a side or rear glance.
import { cabinBubble as bubble, sides } from './form.mjs';
import { fastener, front, Z } from './cockpit-kit.mjs';
import { mix } from '../lib/airframe.mjs';

const trim = '#2e3943', seal = '#11171d', rim = '#495665', zinc = '#89929a';
const paths = (n, fn) => Array.from({ length: n + 1 }, (_, j) => fn(j / n));

function sill(a, tag, s) {
  const root = a.root, z0 = -7.42, z1 = -6.21;
  const at = (z, inset, raised) => {
    const [x, y] = bubble(z, s);
    return [x - s * inset, y + raised, z];
  };
  const rimPath = (u, inset, lift) => at(z0 + u * (z1 - z0), inset, lift);
  const section = [
    [-.012, -.045, '#19212b'], [.015, .043, trim], [.035, .057, '#263342'],
    [.053, .061, '#515c62'], [.061, .061, '#131c25'], [.065, .055, '#52616a'],
    [.12, .054, '#303d48'], [.123, .051, '#7d868b'], [.132, .049, '#38434c'],
    [.137, .04, '#121b22'], [.137, -.029, '#252f3c'], [.131, -.04, '#4a5965'],
    [.127, -.061, '#151922'], [.107, -.11, '#333c46'], [.109, -.278, '#242f39'],
  ];
  for (let j = 1; j < section.length; ++j) {
    const [r0, h0] = section[j - 1], [r1, h1, coat] = section[j];
    a.grid(root, 'coat', coat, 22, 1, (u, v) => rimPath(u, v ? r1 : r0, v ? h1 : h0), { reverse: s > 0 });
  }
  for (const [inset, height, r, m, c] of [
    [.046, .063, .011, 'solid', seal], [.056, .069, .002, 'solid', '#76868c'],
    [.137, .04, .0056, 'solid', '#0e161c'], [.14, -.029, .0046, 'alloy', zinc],
    [.127, -.074, .012, 'webbing', '#1c2933'], [.122, -.099, .008, 'solid', '#151e28'],
  ]) {
    a.cable(root, m, c, paths(18, u => rimPath(u, inset, height)), r, { steps: 27, sides: 7 });
  }
  for (let i = 0; i < 17; ++i) {
    const z = -7.372 + .069 * i;
    const p = at(z, .076, .055);
    fastener(a, root, p, [0, 1, -.28], i % 4 ? .85 : 1.11, i % 3 !== 0);
    const q = at(z, .137, .005);
    if (!(i % 2)) fastener(a, root, q, [-s, 0, 0], .72);
  }
  // Small engraved placards bolted to the recessed upper channel.
  for (const [z, len, name] of [[-7.085, .167, s > 0 ? 'rightLabel' : 'leftLabel'],
    [-6.799, .134, 'stripes'], [-6.591, .135, 'stencil']]) {
    const p = (u, v) => at(z + u * len / 2, .103 + v * .018, .058);
    const corners = [p(-1, s), p(1, s), p(1, -s), p(-1, -s)];
    if (s < 0) corners.push(...corners.splice(0, 2));
    tag(root, name, corners);
  }
  // Padding on the inside of the latch. Stitches are painted, retaining a
  // simple curved profile even in the closest over-the-shoulder camera.
  for (let i = 0; i < 3; ++i) {
    const z = -7.01 + i * .242;
    const p = at(z, .139, -.014);
    const slope = [0, .278, .354, .439][i + 1];
    a.box(root, 'webbing', '#293238', p, [.04, .051, .236],
      { radius: .012, rotation: [-slope, 0, 0] });
    const ends = [-.109, .109].map(d => [p[0] - .021 * s, p[1] + d * slope, p[2] + d]);
    const points = ends.map(([x, y, z]) => [x, y - .015, z]);
    const bottom = [...points, ...points.slice().reverse().map(([x, y, z]) => [x, y + .031, z])];
    if (s < 0) bottom.push(...bottom.splice(0, 2));
    if (s < 0) bottom.reverse();
    tag(root, 'weave', bottom);
  }
  for (const z of [-7.247, -6.928, -6.407]) {
    const p = at(z, .109, .069);
    const rotation = [z === -6.407 ? -.414 : -.244, 0, 0];
    a.box(root, 'coat', '#1c2b36', p, [.054, .035, .081], { radius: .006, rotation });
    const roller = d => [p[0] - s * d, p[1] + .018, z];
    a.rod(root, 'alloy', zinc, roller(-.023), roller(.029), .013);
    for (const x of [-.019, .017]) a.rod(root, 'solid', '#353840', roller(x), roller(x + .006), .016);
    a.rod(root, 'alloy', '#9a835e', roller(.028), roller(.037), .009, { sides: 6 });
    fastener(a, root, roller(.037), [-s, 0, 0], .64);
  }
  // Bolster and darker acoustic liner below the sill.
  a.box(root, 'coat', '#1d2731', [s * .543, .623, -6.849], [.11, .45, 1.206], { radius: .024 });
  for (let i = 0; i < 3; ++i) {
    const z = -6.91 + i * .228;
    const y = .827 + i * .058;
    a.box(root, 'webbing', '#29323c', [s * .489, y, z], [.036, .149 + i * .071, .215],
      { radius: .014 });
  }
}

function roundVent(a, s, center) {
  const root = a.root;
  const [x, y, z] = center;
  const p = d => [x, y, z + d];
  for (const [col, d, r, t] of [
    ['#131922', .005, .049, .005], ['#596571', .013, .044, .003], ['#262f37', .018, .038, .005],
    ['#899290', .022, .034, .0017], ['#1f232c', .024, .027, .004],
  ]) a.ring(root, 'solid', col, p(d), Z, r, t, { sides: 22, rings: 5 });
  a.rod(root, 'coat', '#0e1217', p(-.025), p(.009), .049, { sides: 20 });
  a.rod(root, 'alloy', '#637283', p(.004), p(.022), .017, { endRadius: .021, sides: 18 });
  for (let i = -2; i < 3; ++i) {
    a.box(root, 'coat', '#354251', [x, y + i * .0095, z + .022],
      [.058 - Math.abs(i) * .006, .004, .009], { rotation: [.35 * s, 0, 0] });
  }
  for (const dx of [-.05, .05]) for (const dy of [-.067, .067]) {
    fastener(a, root, [x + dx, y + dy, z + .003], Z, .82, true);
  }
}

function shoulder(a, tag, s) {
  const root = a.root;
  const sh = (x, y, z) => [s * x, y, z];
  const z = -7.307;
  // Wide black outer trim behind the speaker-like vent, with a stepped
  // joining strap and clamped wire sleeve on the inner side.
  const corners = [sh(.483, .795, z), sh(.605, .862, z), sh(.586, 1.095, z), sh(.486, 1.155, z)];
  const back = [sh(.483, .795, -7.645), sh(.488, .826, -7.592), sh(.469, .994, -7.612), sh(.346, 1.168, -7.65)];
  for (let i = 0; i < 4; ++i) {
    const j = (i + 1) % 4;
    a.quad(root, 'coat', i === 1 ? '#273444' : '#394753',
      [corners[i], back[i], back[j], corners[j]], { reverse: s < 0 });
  }
  a.quad(root, 'coat', '#253341', corners, { reverse: s < 0 });
  a.rod(root, 'solid', '#0f1b26', corners[2], corners[3], .004, { sides: 7 });
  const points = [sh(.585, 1.092, z + .001), sh(.542, 1.092, z + .001), sh(.494, 1.124, z + .001)];
  a.cable(root, 'solid', '#596575', points, .0021, { steps: 9, sides: 6 });
  fastener(a, root, sh(.532, 1.107, z + .002), Z, .77, true);
  a.rod(root, 'solid', '#101821', corners[2], back[2], .005, { sides: 6 });
  const x = s * .535;
  a.box(root, 'solid', '#596267', [x, .998, z + .002], [.124, .166, .012], { radius: .005 });
  a.box(root, 'coat', '#2c3541', [x, .998, z + .009], [.121, .163, .01], { radius: .004 });
  roundVent(a, s, [x, .998, z + .012]);
  a.box(root, 'solid', '#1d262d', [x, .894, z + .007], [.107, .034, .012], { radius: .004 });
  tag(root, s < 0 ? 'leftLabel' : 'rightLabel', front(x, .896, z + .015, .096, .035));
  const cable = [[.57, 1.046, -7.29], [.589, 1.034, -7.267], [.581, .97, -7.261],
    [.568, .953, -7.198], [.56, .984, -7.073]].map(p => sh(...p));
  a.cable(root, 'webbing', '#162028', cable, .012, { sides: 9, steps: 25 });
  for (const u of [.05, .12, .19, .26, .84, .91]) {
    const v = u * 1.9;
    const i = Math.floor(v), d = v - i;
    const from = mix(cable[i], cable[i + 1], d), to = mix(cable[i], cable[i + 1], d + .07);
    a.rod(root, 'solid', '#67707a', from, to, .0135, { sides: 8 });
  }
}

// Between sill and console, where the sleeves leave the wall in view: two clamped lines, a chart
// pocket behind the starboard elbow and the service block with its hose behind the port one.
function wall(a, s) {
  const root = a.root, tilt = [-.25, 0, 0];
  const at = (x, y, z) => [s * x, y + (z + 6.7) * .25, z];
  for (const [y, r, c] of [[.99, .0065, '#5d6862'], [.972, .0045, '#8f979a']]) {
    a.cable(root, 'solid', c, [[.5, y - .02, -7.24], [.466, y, -7.12], [.464, y, -6.8], [.464, y, -6.46], [.485, y - .01, -6.24], [.53, y - .05, -6.16]]
      .map(p => at(...p)), r, { steps: 16, sides: 6 });
  }
  for (const z of [-7.13, -6.89, -6.65, -6.43]) {
    a.box(root, 'coat', '#76828a', at(.465, .981, z), [.02, .042, .013], { rotation: tilt });
    fastener(a, root, at(.4545, .981, z), [-s, 0, 0], .7, true);
  }
  if (s > 0) {
    a.box(root, 'webbing', '#4b5547', at(.468, .93, -6.325), [.024, .12, .15], { radius: .007, rotation: tilt });
    a.box(root, 'solid', '#c8c6b6', at(.471, .995, -6.33), [.006, .05, .125], { rotation: tilt });
    a.box(root, 'solid', '#8fa7a4', at(.465, .988, -6.312), [.004, .045, .08], { rotation: tilt });
    a.box(root, 'webbing', '#2c352d', at(.456, .955, -6.325), [.005, .02, .153], { rotation: tilt });
    fastener(a, root, at(.4525, .955, -6.325), [-1, 0, 0], .9, true);
    return;
  }
  a.box(root, 'coat', '#3d4a55', at(.47, .945, -6.33), [.026, .1, .14], { radius: .006, rotation: tilt });
  for (const [dy, dz, c, r] of [[.018, -.033, '#4f7f6a', .015], [.018, .033, '#8f979a', .017]]) {
    const [x, y, z] = at(.457, .945 + dy, -6.33 + dz);
    a.rod(root, 'alloy', '#8d989f', [x, y, z], [x + .008, y, z], r * 1.2, { sides: 6 });
    a.rod(root, 'alloy', c, [x, y, z], [x + .022, y, z], r, { sides: 12 });
  }
  const hose = [[.436, .963, -6.297], [.42, .957, -6.275], [.42, .92, -6.25], [.43, .84, -6.26], [.44, .76, -6.3]].map(p => at(...p));
  a.cable(root, 'solid', '#39423f', hose, .0125, { steps: 16, sides: 8 });
  for (const dz of [-.055, .055]) fastener(a, root, at(.4565, .91, -6.33 + dz), [1, 0, 0], .8, true);
}

export function sills(a, tag) {
  for (const s of sides) {
    sill(a, tag, s);
    shoulder(a, tag, s);
    wall(a, s);
  }
}
