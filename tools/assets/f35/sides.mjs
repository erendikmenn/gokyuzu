// What the widest cockpit view shows left and right of the panel: the flat
// sill with its latch plates, the two panels beside the display, the console
// faces towards the seat and the floor.
import * as THREE from 'three';

const graphite = '#161d26', stone = '#687178', silver = '#b9c2c8', bare = '#99a3a9', copper = '#a8683e';
const Z = [0, 0, 1];

// An orthonormal frame: x and y in the plane, d out of it.
function frame(o, ux, vx) {
  const u = new THREE.Vector3(...ux).normalize(), n = u.clone().cross(new THREE.Vector3(...vx)).normalize(), v = n.clone().cross(u);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  return {
    n: n.toArray(), quaternion,
    at: (x, y, d = 0) => o.map((c, i) => c + x * u.getComponent(i) + y * v.getComponent(i) + d * n.getComponent(i)),
  };
}

// The sill runs along the opening and, behind the elbow, up with its edge.
const back = [[.480, .893, -3.49], [.453, .919, -3.41], [.416, .954, -3.30], [.374, .995, -3.18], [.327, 1.037, -3.05], [.29, 1.062, -2.96]];
export function sillAt(v) { // 0 at the panel, .83 behind the elbow, 1 at the bulkhead
  if (v <= .83) return [.46 + .078 * Math.sin(Math.PI * v), .845 + .043 * v, -4.58 + 1.18 * v];
  const t = (v - .83) / .17 * back.length, i = Math.min(back.length - 1, Math.floor(t));
  const p = i ? back[i - 1] : sillAt(.83), q = back[i];
  return p.map((c, k) => c + (q[k] - c) * (t - i));
}

function sill(a, label, s, REG) {
  const roll = [[-.030, -.082], [-.046, -.064], [-.052, -.040], [-.045, -.014], [-.038, -.008], [-.043, .010], [-.037, .025], [-.022, .032]];
  const point = (v, [dx, dy]) => { const [x, y, z] = sillAt(v); return [s * (x + dx), y + dy, z]; };
  const strip = (mat, tint, rows, steps = 22) => a.grid(null, mat, tint, steps, rows.length - 1, (u, v, i, j) => point(u, rows[j]), { reverse: s > 0 });
  strip('soft', '#39424b', roll.slice(0, 5));
  strip('soft', '#20272f', roll.slice(4));
  strip('shell', '#343c44', [[-.022, .032], [.026, .032]]);
  strip('soft', graphite, [[.026, .032], [.033, .024], [.034, -.03]]);
  const line = (dx, dy, n = 14) => Array.from({ length: n }, (_, i) => point(i / (n - 1), [dx, dy]));
  a.cable(null, 'metal', stone, line(-.0215, .0325), .0024, { sides: 5, steps: 24 });
  a.cable(null, 'soft', '#8a7a5c', line(-.0515, -.042), .0014, { sides: 4, steps: 26 });
  const local = v => {
    const p = point(v, [.002, .032]), q = point(v + .01, [.002, .032]);
    const t = p.map((c, i) => q[i] - c);
    return frame(p, [t[2], 0, -t[0]], t.map(c => -c)); // x to the right, y forward, d up
  };
  const plate = (f, mat, tint, x, y, d, size, turn = 0) => a.box(null, mat, tint, f.at(x, y, d), size,
    { quaternion: f.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...Z), turn)) });
  // Canopy latch plates: bare metal with a cross-shaped seat and a dark slot.
  for (const v of [.232, .365, .80]) {
    const f = local(v);
    plate(f, 'metal', '#5a646c', 0, 0, .0015, [.042, .084, .003]);
    for (const turn of [-.5, .5]) plate(f, 'metal', bare, 0, 0, .0045, [.0125, .076, .004], turn);
    a.rod(null, 'metal', bare, f.at(0, 0, .003), f.at(0, 0, .009), .0125, { sides: 12 });
    plate(f, 'soft', graphite, 0, 0, .0092, [.007, .017, .001]);
    for (const y of [-.035, .035]) for (const x of [-.0145, .0145]) a.rod(null, 'soft', graphite, f.at(x, y, .003), f.at(x, y, .0072), .003, { sides: 5 });
  }
  const placard = (v, long, wide, region) => {
    const f = local(v), w = wide / 2, l = long / 2;
    // Read from the seat: the text stands towards the glass.
    const c = [[w, l], [w, -l], [-w, -l], [-w, l]].map(([x, y]) => f.at(s * x, s * y, .001));
    label(c, region);
  };
  placard(.299, .058, .034, REG.latch);
  placard(.462, .1, .032, REG.hazard);
  for (const v of [.175, .423, .515, .695, .745]) {
    const f = local(v);
    for (const x of [-.017, .018]) a.rod(null, 'metal', silver, f.at(x, 0), f.at(x, 0, .0025), .0042, { sides: 6 });
  }
  // Grab loop behind the arm.
  const p = [[.555, .032], [.565, .083], [.60, .096], [.67, .098], [.71, .085], [.722, .034]].map(([v, h]) => point(v, [-.010, h]));
  a.cable(null, 'metal', graphite, p, .0105, { sides: 8, steps: 20 });
  for (const v of [.555, .722]) { const f = local(v); plate(f, 'metal', stone, -.010, 0, .006, [.034, .036, .012]); }
}

// Panels left and right of the display.
const W = .118, H = .146;
export const sidePrint = ([x, y, w, h], left, text) => {
  const px = u => x + u / W * w, py = v => y + (1 - v / H) * h;
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#1b232b"/>`
    + `<rect x="${x + 5}" y="${y + 5}" width="${w - 10}" height="${h - 10}" fill="none" stroke="#66747b" stroke-width="1.5" rx="8"/>`;
  const [u0, u1, v0, v1] = [.028, .09, .066, .122];
  const [cx, cy, cw, ch] = [px(u0), py(v1), px(u1) - px(u0), py(v0) - py(v1)];
  s += `<clipPath id="g${x}"><path clip-rule="evenodd" d="M${cx},${cy}h${cw}v${ch}h${-cw}zM${cx + 11},${cy + 11}v${ch - 22}h${cw - 22}v${-(ch - 22)}z"/></clipPath><g clip-path="url(#g${x})">`
    + `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" fill="#d8a92f"/>`;
  for (let i = -8; i < 14; ++i) s += `<path d="M${cx + i * 15},${cy + ch}l${ch},${-ch}h7l${-ch},${ch}z" fill="#14181d"/>`;
  s += '</g>' + text(px(.059), py(.129), left ? 'ACİL' : 'KANOPİ', 13, '#c9a36b', 700);
  for (const [u, name] of left ? [[.032, 'FREN'], [.086, 'IŞIK']] : [[.032, 'BUZ'], [.086, 'SES']]) s += text(px(u), py(.013), name, 11, '#b9c2c8', 600);
  return s;
};
export const sillPrint = (REG, text) => {
  let [x, y, w, h] = REG.hazard;
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#d8a92f"/><clipPath id="hz"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#hz)">`;
  for (let i = -3; i < 12; ++i) s += `<path d="M${x + i * 34},${y + h}l${h},${-h}h17l${-h},${h}z" fill="#14181d"/>`;
  s += '</g>';
  [x, y, w, h] = REG.latch;
  return s + `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#1d252d"/><rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" fill="none" stroke="#a9b4b8" stroke-width="2"/>`
    + text(x + w / 2, y + h * .45, 'KANOPİ', 25, '#c5ced1', 700) + text(x + w / 2, y + h * .8, 'KİLİT  ▸', 20, '#d8a92f', 700);
};

function sidePanel(a, label, knob, s, REG) {
  // Bottom left corner as the pilot sees it. The panel stands in front of the
  // cheek and stays outside the line from the eye to the display's edge.
  const o = s > 0 ? [.4245, .957, -4.494] : [-.4465, .957, -4.378];
  const f = frame(o, [.187, 0, .982 * s], [-.05 * s, 1, .0]);
  const box = (mat, tint, x, y, d, size) => a.box(null, mat, tint, f.at(x, y, d), size, { quaternion: f.quaternion });
  box('shell', '#2b333b', W / 2, H / 2, -.0085, [W + .006, H + .006, .016]);
  label([f.at(0, H, .0003), f.at(W, H, .0003), f.at(W, 0, .0003), f.at(0, 0, .0003)], s < 0 ? REG.sideL : REG.sideR);
  for (const x of [.007, W - .007]) for (const y of [.007, H - .007]) a.rod(null, 'metal', silver, f.at(x, y), f.at(x, y, .0025), .0036, { sides: 6 });
  if (s < 0) { // guarded push switch
    box('soft', '#7d261d', .059, .094, .003, [.030, .026, .006]);
    box('soft', '#b33c2f', .059, .0925, .0105, [.024, .021, .011]);
    a.rod(null, 'metal', silver, f.at(.043, .108, .007), f.at(.075, .108, .007), .0032, { sides: 6 });
  } else { // pull handle
    a.rod(null, 'metal', '#46525c', f.at(.059, .094, 0), f.at(.059, .094, .018), .0055, { sides: 8 });
    for (let i = 0; i < 5; ++i) a.rod(null, 'soft', i % 2 ? '#14181d' : '#d8a92f', f.at(.037 + i * .0088, .094, .021), f.at(.0458 + i * .0088, .094, .021), .0062, { sides: 8 });
  }
  knob(f.at(.086, .039, 0), f.n);
  const [p, q, r] = [f.at(.032, .039, 0), f.at(.032, .039, .006), f.at(.032, .047, .024)];
  a.rod(null, 'metal', stone, p, q, .0085, { sides: 10 });
  a.rod(null, 'metal', silver, q, r, .0024, { endRadius: .0034, sides: 6 });
  box('glow', '#46c4e6', .059, .039, .002, [.012, .004, .003]);
}

// The console's face towards the leg.
function consoleFace(a, s, knee) {
  const x = d => s * (knee - d);
  const box = (mat, tint, d, y, z, size, r = 0) => a.box(null, mat, tint, [x(d), y, z], size, { radius: r });
  box('shell', '#2b343d', .003, .605, -4.19, [.006, .2, .33]);
  box('shell', '#1b2229', .0065, .605, -4.19, [.002, .15, .27]);
  for (let i = -1; i <= 1; ++i) box('soft', '#39434c', .008, .605 + i * .042, -4.19, [.004, .008, .25]);
  for (const y of [.518, .692]) for (const z of [-4.34, -4.04]) a.rod(null, 'metal', silver, [x(.006), y, z], [x(.0085), y, z], .0052, { sides: 6 });
  // Map pocket with its flap and a folded chart.
  box('soft', '#2e3740', .009, .585, -3.80, [.018, .19, .30], .007);
  box('soft', '#434e57', .0185, .655, -3.80, [.004, .06, .285]);
  if (s < 0) {
    box('soft', '#7f7c6e', .010, .690, -3.815, [.006, .024, .2]);
    box('soft', '#5f7078', .0145, .688, -3.78, [.003, .018, .13]);
  } else { // a torch in its clip
    a.rod(null, 'metal', '#3a444d', [x(.013), .706, -3.90], [x(.013), .706, -3.75], .0115, { sides: 10 });
    a.rod(null, 'metal', '#77828a', [x(.013), .706, -3.75], [x(.013), .706, -3.72], .015, { sides: 10 });
    box('metal', stone, .013, .7, -3.86, [.026, .03, .012]);
  }
  for (const z of [-3.90, -3.70]) a.rod(null, 'metal', copper, [x(.0195), .64, z], [x(.023), .64, z], .0065, { sides: 8 });
  a.rod(null, 'metal', '#46525c', [x(.004), .728, -4.36], [x(.004), .728, -3.42], .0045, { sides: 6 });
}

function floor(a, y) {
  const box = (mat, tint, p, size) => a.box(null, mat, tint, p, size);
  box('shell', '#262e36', [0, y + .004, -4.02], [.13, .008, .5]);
  for (let i = 0; i < 9; ++i) box('soft', '#4a545d', [0, y + .0095, -4.24 + i * .055], [.108, .004, .012]);
  for (const s of [-1, 1]) {
    box('metal', '#59646c', [s * .15, y + .004, -4.02], [.15, .008, .3]);
    for (let i = 0; i < 5; ++i) box('soft', '#2a323a', [s * .15, y + .0095, -4.13 + i * .055], [.13, .004, .018]);
    a.rod(null, 'metal', '#3b454e', [s * .078, y + .012, -4.27], [s * .078, y + .012, -3.8], .006, { sides: 6 });
  }
}

/** `label(points, region)` prints from the atlas, `knob(point, normal)` is the deck's rotary knob. */
export function sides(a, { label, knob, REG, knee, floorY }) {
  for (const s of [-1, 1]) {
    sill(a, label, s, REG);
    sidePanel(a, label, knob, s, REG);
    consoleFace(a, s, knee);
  }
  floor(a, floorY);
}
