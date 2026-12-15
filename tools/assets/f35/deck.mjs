// The Ayaz display team’s panoramic game cockpit. Coordinates use the same
// +Y up and -Z forward art frame as the exterior.
import { seat } from './seating.mjs';
import { pilot } from './pilot.mjs';
import { finishInterior } from './interior-finish.mjs';
import * as THREE from 'three';
import { svgPng, mix } from '../lib/airframe.mjs';

const PAL = {
  frame: '#1b1f24', shade: '#0d1014', trim: '#2a2f36', steel: '#3d5560', sand: '#c9a36b',
  copper: '#a8683e', silver: '#b9c2c8', cyan: '#1e6f8a', glow: '#46c4e6', white: '#ffffff',
};
const SCR = { y: .92, z: -4.54, half: .43, h: .172, rake: 12 * Math.PI / 180 }; // .86 × .344 = 2.5:1
const SN = [0, Math.sin(SCR.rake), Math.cos(SCR.rake)]; // Display normal
const DN = [0, .139, .990];                             // Lower panel normal
const Y = [0, 1, 0];
const LIP = -4.40, FRONT = -4.84, DECK = .745, FLOOR = .24, SILL = .86;
const CON = { z0: -4.38, z1: -3.38, x0: .30, w: .17 };
const OPEN = [[-5.87, .30], [-5, .47], [-4, .59], [-3.5, .56], [-2.06, .44]];
const REG = {
  L: [0, 0, 176, 1024], R: [176, 0, 176, 1024], strip: [352, 0, 672, 34],
  plateA: [352, 48, 320, 96], plateB: [688, 48, 320, 96],
  station: [362, 164, 644, 96],
  patch: [362, 278, 366, 249],
};
const keys = [[-.28, 'KABİN'], [-.18, 'SES'], [-.08, 'AYAR'], [.08, 'ROTA'], [.18, 'SAAT'], [.28, 'IŞIK']];
const LEFT = [[-.335, -4.30, 'knob', 'PANEL'], [-.435, -4.30, 'knob', 'KABİN'], [-.335, -3.80, 'toggle', 'ISITMA'],
  [-.435, -3.80, 'toggle', 'SİS'], [-.335, -3.62, 'knob', 'SES'], [-.435, -3.62, 'pip', 'HAZIR']];
const RIGHT = [[.335, -4.30, 'knob', 'SAAT'], [.435, -4.30, 'knob', 'IŞIK'], [.335, -4.12, 'toggle', 'SOL'],
  [.385, -4.12, 'toggle', 'ORTA'], [.435, -4.12, 'toggle', 'SAĞ'], [.335, -3.94, 'knob', 'RENK'],
  [.435, -3.94, 'pip', 'KAYIT'], [.385, -3.72, 'knob', 'TELSİZ']];

const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const lin = c => new THREE.Color(c).toArray();
const along = (p, n, k) => p.map((v, i) => v + n[i] * k);
// Tint the palm rests and lower panels toward the shadow colour.
const fade = (c, y0, y1, k = .6) => {
  const top = lin(c), low = lin(PAL.shade);
  return p => mix(top, low, k * clamp((y1 - p[1]) / (y1 - y0)));
};

function opening(z) {
  for (let i = 1; i < OPEN.length; i++) {
    const [z0, w0] = OPEN[i - 1], [z1, w1] = OPEN[i];
    if (z <= z1) return w0 + (w1 - w0) * clamp((z - z0) / (z1 - z0));
  }
  return OPEN.at(-1)[1];
}
const wallX = z => opening(z) - .045;
const dashHalf = z => z >= -4.54 ? .46 : .46 - .25 * (-4.54 - z); // .92 @ -4.54, .78 @ -4.82
const hoodZ = v => LIP + (FRONT - LIP) * v;
const hoodHalf = v => .965 * dashHalf(hoodZ(v));
// The curved sill falls away toward the nose.
const hoodY = (x, v) => 1.175 - .16 * v * v - .022 * (x / .43) ** 2 * (1 - .9 * v);
const dashZ = y => -4.455 - .045 * (y - .40) / .32;
function rk(x, t, d = 0) { // t runs from the lower edge to the top. d offsets along the normal.
  const s = Math.sin(SCR.rake), c = Math.cos(SCR.rake);
  return [x, SCR.y + t * SCR.h * c + d * s, SCR.z - t * SCR.h * s + d * c];
}

// A single console and lettering atlas
const text = (x, y, s, size, fill, weight = 400) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ` +
  `font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${s}</text>`;
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const uvOf = ([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([u, v]) => [u / 1024, v / 1024]);

function consoleSvg([x0, , w, h], side, items, title) {
  const xl = side < 0 ? -CON.x0 - CON.w : CON.x0;
  const px = x => x0 + (x - xl) / CON.w * w, py = z => (z - CON.z0) / (CON.z1 - CON.z0) * h;
  const rim = (y, h, color) => rect(x0 + 7, y, w - 14, h, color,
    'rx="10" stroke="#66747b" stroke-width="1.5"') + rect(x0 + 16, y + 7, w - 32, 1, '#899398');
  let s = rim(4, 168, '#1e2932') + rim(179, 340, '#161f28') + rim(526, 208, '#243039')
    + rim(741, 278, '#202934') + text(x0 + w / 2, 34, title, 20, PAL.sand, 700)
    + text(x0 + w / 2, 1000, 'AYAZ • 035', 10, PAL.steel);
  for (const y of [18, 154, 194, 504, 540, 721, 757, 1002]) {
    for (const x of [x0 + 19, x0 + w - 19]) {
      s += `<circle cx="${x}" cy="${y}" r="5" fill="#475664" stroke="#10171b" stroke-width="2"/>`
        + `<path d="M${x-3},${y-2}l6 4" stroke="#152026" stroke-width="2"/>`;
    }
  }
  for (let i = 2; i < 30; i++) s += rect(x0 + (side < 0 ? 12 : w - 22), i * 32, i % 4 ? 5 : 10, 2, PAL.steel);
  for (const [x, z, kind, name] of items) {
    s += `<circle cx="${px(x)}" cy="${py(z)}" r="23" fill="${PAL.shade}" stroke="${PAL.steel}" stroke-width="2"/>`;
    s += text(px(x), py(z) + 40, name, kind === 'toggle' ? 11 : 13, PAL.silver, 600);
    if (kind === 'knob') for (let j = -5; j <= 5; ++j) {
      s += `<path transform="translate(${px(x)} ${py(z)}) rotate(${j * 24})" d="M0 -19v-5" stroke="#94a9af" stroke-width="1.5"/>`;
    }
  }
  if (side < 0) s += rect(px(-.40) - 9, py(-4.24), 18, py(-3.96) - py(-4.24), PAL.shade, 'rx="9"')
    + text(px(-.40), py(-3.90), 'GAZ', 14, PAL.sand, 700);
  if (side < 0) for (let i = 0; i <= 24; ++i) {
    const y = py(-4.227 + .0105 * i);
    s += rect(x0 + 88, y, i % 4 ? 8 : 19, 2, i < 3 ? '#cd9065' : '#b9c9ca');
    if (!(i % 4)) s += text(x0 + 128, y + 4, 6 - i / 4, 11, PAL.silver, 600);
  }
  if (side > 0) {
    // The two pairs of raised keys share their ink with the side panel.
    s += text(x0 + 88, py(-4.053), 'PARLAKLIK', 12, PAL.sand, 600);
    s += text(x0 + 88, py(-3.825), 'SES', 12, PAL.sand, 600);
    for (const z of [-4.018, -3.79]) {
      s += rect(x0 + 22, py(z) - 17, 132, 34, '#12171c', 'stroke="#445566" stroke-width="2" rx="4"');
      s += text(x0 + 85, py(z) + 5, '−  +', 13, PAL.silver, 700);
    }
    for (let j = 0; j < 8; ++j) s += rect(x0 + 33 + j * 13, py(-3.872), 9, 5, j < 5 ? '#6f9998' : '#44545b');
  }
  return s;
}

function stationSvg() {
  const [u, v, w, h] = REG.station;
  let s = rect(u, v, w, h, PAL.shade);
  for (const [x, name] of keys) {
    const cx = u + w / 2 + w * x / .652;
    s += rect(cx - 42, v + 5, 84, h - 10, '#222c38', 'rx="8" stroke="#445460" stroke-width="2"');
    s += text(cx, v + 26, name, 15, PAL.silver, 600);
    s += rect(cx - 32, v + 37, 64, 41, '#0e151e', 'rx="5"');
  }
  return s + text(u + w / 2, v + 56, '035', 25, PAL.sand, 700);
}

function crewPatch() {
  const [x, y, w, h] = REG.patch;
  return rect(x, y, w, h, '#1c2838', 'rx="12"')
    + rect(x + 6, y + 6, w - 12, h - 12, 'none', 'stroke="#ad8661" stroke-dasharray="8 4" stroke-width="4" rx="12"')
    + `<path transform="translate(${x + w / 2} ${y + 43})" fill="#e1aa68" d="M0 0l59 68 -59 -34 -59 34ZM-25 39l-110 10 91 16ZM25 39l110 10 -91 16Z"/>`
    + text(x + w/2, y + 177, 'A Y A Z', 55, '#c9d5dc', 700)
    + text(x + w/2, y + 212, 'GÖKYÜZÜ   /   035', 24, PAL.sand, 600);
}

function stripSvg() {
  const [x, y, w, h] = REG.strip;
  let s = rect(x, y, w, h, PAL.shade);
  for (let i = 0; i <= 64; i++) s += rect(x + 16 + i * 10, y + (i % 8 ? 28 : 25), 2, i % 8 ? 4 : 7, PAL.steel);
  return s + text(x + w / 2, y + 20, 'G Ö K Y Ü Z Ü    /    A Y A Z    0 3 5', 16, PAL.silver, 600);
}

function plateSvg([x, y, w, h], title, sub) {
  return rect(x + 3, y + 3, w - 6, h - 6, PAL.sand, 'rx="10"')
    + rect(x + 10, y + 10, w - 20, h - 20, 'none', `rx="6" stroke="${PAL.shade}" stroke-width="2"`)
    + text(x + w / 2, y + 46, title, 26, PAL.shade, 700) + text(x + w / 2, y + 72, sub, 15, '#3a2c1a', 600);
}

async function atlas() {
  const size = 1024;
  const body = consoleSvg(REG.L, -1, LEFT, 'KABİN') + consoleSvg(REG.R, 1, RIGHT, 'KONSOL') + stripSvg() + stationSvg()
    + plateSvg(REG.plateA, 'UÇUŞ ÖNCESİ', 'KEMER • KASK • HARİTA') + plateSvg(REG.plateB, 'BELGELER', 'UÇUŞ DEFTERİ')
    + crewPatch();
  return svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">`
    + rect(0, 0, 1024, 1024, PAL.frame) + body + '</svg>');
}

// The labels use clockwise corners as seen by the seated player.
const label = (a, pts, r) => a.quad(null, 'atlas', PAL.white, pts, { uv: uvOf(r), reverse: true });
const screw = (a, p, n) => a.rod(null, 'metal', PAL.silver, p, along(p, n, .003), .0045, { sides: 6 });

function knob(a, p, n, m) {
  const top = along(p, n, .022);
  a.rod(null, 'soft', PAL.trim, p, top, .015, { endRadius: .013, sides: m.sides });
  a.ring(null, 'metal', PAL.copper, along(p, n, .019), n, .0135, .0018, { sides: m.sides, rings: 4 });
  a.rod(null, 'metal', PAL.silver, top, along(top, n, .0015), .004, { sides: 6 });
  const dx = p[0] < 0 ? -.51 : .39;
  const index = r => [top[0] + r * dx, top[1] + .001 * n[1] + r * .85 * n[2], top[2] + .001 * n[2] - r * .85 * n[1]];
  a.rod(null, 'soft', '#c5d1c6', index(.004), index(.013), .0013, { sides: 5 });
}

function toggle(a, [x, y, z], m) {
  const tip = [x, y + .028, z + .01];
  a.rod(null, 'metal', PAL.steel, [x, y, z], [x, y + .006, z], .011, { sides: m.sides });
  a.ring(null, 'metal', PAL.copper, [x, y + .006, z], Y, .011, .0015, { sides: m.sides, rings: 4 });
  a.rod(null, 'metal', PAL.silver, [x, y + .006, z], tip, .0026, { endRadius: .002, sides: 6 });
  a.ellipsoid(null, 'soft', PAL.trim, tip, [.0045, .006, .0045], { sides: 8, rings: 6 });
}

function pip(a, [x, y, z], m) {
  a.ring(null, 'metal', PAL.silver, [x, y + .002, z], Y, .008, .002, { sides: m.sides, rings: 4 });
  a.ellipsoid(null, 'glow', PAL.glow, [x, y + .002, z], [.0065, .003, .0065], { sides: 10, rings: 5 });
}
const PART = { knob: (a, p, m) => knob(a, p, Y, m), toggle, pip };

function hood(a, m) {
  const base = lin(PAL.frame), hi = lin(PAL.steel);
  a.grid(null, 'shell', p => mix(base, hi, .12 * (1 - Math.abs(p[0]) / .46)), m.nu, m.nv, (u, v) => {
    const x = (2 * u - 1) * hoodHalf(v);
    return [x, hoodY(x, v), hoodZ(v)];
  });
  a.grid(null, 'shell', PAL.shade, m.nu, 1, (u, v) => {
    const x = (2 * u - 1) * hoodHalf(1), y = hoodY(x, 1);
    return [x, y + (.70 - y) * v, FRONT];
  }, { reverse: true });
  const curve = (v, dy, dz, k = 1, n = 9) => Array.from({ length: n }, (_, i) => {
    const x = k * hoodHalf(v) * (2 * i / (n - 1) - 1);
    return [x, hoodY(x, v) + dy, hoodZ(v) + dz];
  });
  const lip = curve(0, -.014, .006);
  a.cable(null, 'soft', PAL.trim, lip, .016, { sides: m.sides });
  for (const p of [lip[0], lip.at(-1)]) a.ellipsoid(null, 'soft', PAL.trim, p, [.016, .016, .016], { sides: m.sides, rings: 8 });
  a.cable(null, 'metal', PAL.steel, curve(0, -.026, -.016, .94), .004, { sides: 6 });
  a.cable(null, 'soft', PAL.sand, curve(.1, .0015, 0, .86), .0022, { sides: 5 });
  for (const x of [-.36, -.21, .21, .36]) screw(a, [x, hoodY(x, .05), hoodZ(.05)], Y);
  // Recess under the lip. The upper screen corners stay visible at neutral head pose.
  a.grid(null, 'shell', PAL.shade, m.nu, 1, (u,v) => {
    const x = (2*u-1)*hoodHalf(0);
    return mix([x,hoodY(x,0)-.012,LIP],rk(.43*(2*u-1),1.012,-.007),v);
  }, {reverse:true});
  a.box(null, 'shell', PAL.shade, [0,.847,-4.594], [.908,.468,.039], {rotation:[-SCR.rake,0,0]});
  // A gently domed dark shock pad under the screen.
  a.cable(null,'metal',PAL.steel,[rk(-.424,-1.22,.036),rk(0,-1.245,.036),rk(.424,-1.22,.036)],.006);
}

function bezel(a, m) {
  const rot = { rotation: [-SCR.rake, 0, 0], segments: m.seg };
  a.box(null, 'metal', PAL.trim, rk(0, -1.12, .012), [.92, .05, .035], { ...rot, radius: .012 });
  a.rod(null, 'metal', PAL.silver, rk(-.44, -.975, .03), rk(.44, -.975, .03), .0022, { sides: 6 });
  for (const s of [-1, 1]) {
    a.box(null, 'metal', PAL.trim, rk(s * .444, -.6, .012), [.03, .172, .035], { ...rot, radius: .01 });
    a.rod(null, 'metal', PAL.trim, rk(s * .444, -.1, .012), rk(s * .425, .95, .006), .012, { endRadius: .009, sides: m.sides });
    for (const x of [.42, .14]) screw(a, rk(s * x, -1.12, .0295), SN);
  }
}

function screen(a) {
  const n = a.node('screen_wide', [0, SCR.y, SCR.z]);
  const h = SCR.half;
  a.quad(n, 'screen', '#08111b', [rk(-h, -1), rk(h, -1), rk(h, 1), rk(-h, 1)]); // dark until the live panel is bound
}

function lowerDash(a, m) {
  const at = (x, y, d = .004) => [x, y, dashZ(y) + d];
  const face = (l, r, top, bottom) => a.quad(null, 'shell', fade(PAL.frame, .40, .72, .7),
    [at(l, top, 0), at(r, top, 0), at(r, bottom, 0), at(l, bottom, 0)], { reverse: true });
  face(-.44, .44, .72, .536);
  face(-.44, -.248, .536, .40);
  face(.248, .44, .536, .40);
  label(a, [at(-.40, .68), at(.40, .68), at(.40, .64), at(-.40, .64)], REG.strip);
  label(a, [at(-.42, .52), at(-.26, .52), at(-.26, .472), at(-.42, .472)], REG.plateA);
  label(a, [at(-.326, .64), at(.326, .64), at(.326, .544), at(-.326, .544)], REG.station);
  for (const [x] of keys) {
    const rot = { rotation: [-.14, 0, 0] };
    a.box(null, 'soft', '#4d5c64', at(x, .582, .016), [.049, .03, .022], { radius: .004, ...rot });
    a.box(null, 'soft', '#2b3645', at(x, .582, .027), [.042, .023, .006], rot);
    a.box(null, 'glow', PAL.glow, at(x, .585, .031), [.018, .003, .002], rot);
  }
  a.box(null, 'metal', '#53626a', at(0, .54, .01), [.668, .008, .024], { rotation: [-.14, 0, 0] });
  for (const x of [-.334, .334]) {
    a.box(null, 'metal', '#40515c', at(x, .591, .015), [.011, .109, .038], { rotation: [-.14, 0, 0] });
    for (const y of [.558, .625]) screw(a, at(x, y, .034), DN);
  }
  for (const x of [.28, .34, .40]) knob(a, at(x, .50, 0), DN, m);
  for (const x of [-.42, .42]) for (const y of [.70, .43]) screw(a, at(x, y, 0), DN);
}

function cheek(a, m, s) {
  a.grid(null, 'shell', fade(PAL.frame, .40, 1.0, .5), 6, 6, (u, v) => {
    const z = hoodZ(u), top = hoodY(hoodHalf(u), u), y = .40 + (top - .40) * v;
    return [s * dashHalf(z) * (1 - .035 * ease((y - .91) / (top - .91))), y, z];
  }, { reverse: s > 0 });
}

// Interior walls
function wall(a, m, s) {
  a.grid(null, 'shell', fade(PAL.trim, FLOOR, SILL, .75), m.nu, m.nv, (u, v) => {
    const z = -4.98 + 2.18 * u;
    return [s * wallX(z) * (1 - .16 * (1 - v) ** 2), FLOOR + (SILL - FLOOR) * v, z];
  }, { reverse: s < 0 });
  a.grid(null, 'shell', PAL.frame, 6, 1, (u, v) => {
    const z = LIP + (FRONT - LIP) * u;
    return [s * (dashHalf(z) + (wallX(z) - dashHalf(z)) * v), SILL, z];
  }, { reverse: s > 0 });
}

function sideConsole(a, m, s) {
  const xl = s < 0 ? -CON.x0 - CON.w : CON.x0, zc = (CON.z0 + CON.z1) / 2, len = CON.z1 - CON.z0, y = DECK + .001;
  a.box(null, 'shell', fade(PAL.trim, FLOOR, DECK, .65), [xl + CON.w / 2, (FLOOR + DECK) / 2, zc],
    [CON.w, DECK - FLOOR, len], { radius: .008, segments: m.seg });
  label(a, [[xl, y, CON.z0], [xl + CON.w, y, CON.z0], [xl + CON.w, y, CON.z1], [xl, y, CON.z1]], s < 0 ? REG.L : REG.R);
  a.box(null, 'soft', PAL.trim, [s * .4875, .735, zc], [.035, .06, len], { radius: .008, segments: m.seg });
  a.rod(null, 'metal', PAL.copper, [s * .48, .772, CON.z0], [s * .48, .772, CON.z1], .007, { sides: m.sides });
  for (const [x, z, kind] of s < 0 ? LEFT : RIGHT) PART[kind](a, [x, y, z], m);
  if (s > 0) for (const z of [-4.018, -3.79]) {
    for (const x of [.345, .425]) {
      a.box(null,'metal',PAL.steel,[x,y+.006,z],[.037,.012,.025]);
      a.box(null,'soft',PAL.trim,[x,y+.013,z],[.032,.007,.022]);
      for (let j = -2; j <= 2; ++j) {
        a.box(null,'soft',j === 0 ? '#7a817f' : '#47535b',[x+j*.005,y+.017,z],[.002,.002,.018]);
      }
    }
  }
  for (const x of [CON.x0 + .012, CON.x0 + CON.w - .012]) {
    for (const z of [CON.z0 + .012, CON.z1 - .012]) screw(a, [s * x, y, z], Y);
  }
}

function alcove(a, m, s) {
  const x = s * .446, [zl, zr] = s > 0 ? [-3.30, -3.00] : [-3.00, -3.30];
  a.box(null, 'soft', PAL.frame, [s * .468, .60, -3.15], [.04, .16, .36], { radius: .01, segments: m.seg });
  label(a, [[x, .65, zl], [x, .65, zr], [x, .56, zr], [x, .56, zl]], REG.plateB);
  a.rod(null, 'metal', PAL.copper, [x, .665, -3.31], [x, .665, -2.99], .004, { sides: 8 });
}

function floorAndBulkhead(a) {
  a.quad(null, 'shell', PAL.shade, [[-.43, FLOOR, -2.80], [.43, FLOOR, -2.80], [.43, FLOOR, -5.05], [-.43, FLOOR, -5.05]]);
  const w = wallX(-2.80);
  a.quad(null, 'shell', fade(PAL.trim, FLOOR, SILL, .8), [[-w, SILL, -2.80], [w, SILL, -2.80], [w, FLOOR, -2.80], [-w, FLOOR, -2.80]]);
  // Open the centre into a recessed toe box under the switch bank.
  const block = (mat, color, p, size, x = 0) => a.box(null, mat, color, p, size, { rotation: [x, 0, 0] });
  block('shell', '#161c26', [0,.429,-4.77], [.89,.41,.024]);
  block('shell', '#212b39', [0,.528,-4.617], [.52,.024,.285]);
  block('shell', '#22303e', [0,.405,-4.541], [.079,.248,.132]);
  for (let j = -2; j <= 2; ++j) {
    block('soft', '#0b141c', [j * .012,.449,-4.471], [.006,.088,.009]);
  }
  for (const s of [-1, 1]) {
    const x = s * .151;
    block('shell', '#394553', [s*.259,.393,-4.614], [.026,.3,.314]);
    block('metal', '#505e69', [s*.245,.395,-4.456], [.012,.253,.022]);
    block('soft', '#3a4851', [x,.255,-4.381], [.154,.021,.451]);
    for (const d of [-.047,.047]) {
      block('metal', '#394e5d', [x+d,.278,-4.388], [.014,.024,.451]);
      a.rod(null, 'metal', '#63717b', [x+d,.282,-4.527], [x+d,.423,-4.448], .011, { sides: 8 });
    }
    block('soft', '#171f29', [x,.382,-4.46], [.126,.157,.018], -.35);
    for (let j=0; j<6; ++j) {
      block('metal', '#737981', [x,.324+j*.023,-4.427-j*.0084], [.126,.007,.012], -.35);
    }
    for (const d of [-.064,.064]) {
      block('metal', '#98a3aa', [x+d,.382,-4.445], [.009,.16,.017], -.35);
    }
    block('metal', PAL.copper, [x,.457,-4.465], [.133,.009,.021], -.35);
    block('glow', '#507c91', [x,.513,-4.49], [.075,.003,.006]);
  }
}

// Animated controls rotate about independent local pivots.
function stick(a, m) {
  const base = [0, .40, -4.14], n = a.node('cockpit_stick', base), o = { sides: m.sides, rings: 4 };
  a.rod(null, 'soft', PAL.frame, [0, FLOOR + .02, -4.14], [0, .46, -4.14], .075, { endRadius: .03, sides: m.sides });
  a.ring(null, 'metal', PAL.copper, [0, .30, -4.14], Y, .066, .004, o);
  a.rod(n, 'metal', PAL.steel, base, [0, .77, -4.15], .011, { sides: m.sides });
  a.ring(n, 'metal', PAL.copper, [0, .765, -4.15], Y, .016, .0035, o);
  a.box(n, 'soft', PAL.trim, [0, .825, -4.155], [.046, .11, .05], { radius: .018, segments: m.seg, rotation: [-.1, 0, 0] });
  a.ring(n, 'metal', PAL.silver, [0, .872, -4.16], Y, .023, .0018, o);
  a.ellipsoid(n, 'soft', PAL.frame, [0, .882, -4.16], [.026, .015, .029], { sides: m.sides, rings: 8 });
}

function throttle(a, m) {
  const p = [-.40, .72, -4.10], n = a.node('cockpit_throttle', p);
  a.box(null, 'glow', PAL.glow, [-.40, DECK + .002, -4.10], [.006, .002, .26]);
  for (const s of [-1, 1]) {
    a.rod(null, 'metal', PAL.silver, [-.40 + s * .009, DECK + .003, -4.235], [-.40 + s * .009, DECK + .003, -3.965], .0025, { sides: 6 });
  }
  a.rod(n, 'metal', PAL.steel, p, [-.40, .90, -4.10], .009, { sides: m.sides });
  a.ring(n, 'metal', PAL.copper, [-.40, .898, -4.10], Y, .013, .0025, { sides: m.sides, rings: 4 });
  a.box(n, 'soft', PAL.trim, [-.405, .925, -4.10], [.05, .055, .09], { radius: .016, segments: m.seg });
  a.ellipsoid(n, 'glow', PAL.glow, [-.40, .953, -4.08], [.007, .003, .007], { sides: 10, rings: 5 });
}

// Tactile fittings are merged into the shell's existing materials. The dark
// recesses and small facets catch different light during an orbit or a roll.
function fittings(a, m) {
  const stone = '#687178', pad = '#444b54', graphite = '#161d26';
  const rail = (s, v) => [s*(.46+.078*Math.sin(Math.PI*v)),.845+.043*v,-4.58+1.18*v];
  for (const s of [-1,1]) {
    const p = Array.from({length:11},(_,i)=>rail(s,i/10));
    a.cable(null,'soft',graphite,p,.038,{sides:12,steps:20});
    a.cable(null,'metal',stone,p.map(([x,y,z])=>[x-s*.02,y+.029,z]),.004,{sides:8});
    a.cable(null,'soft',pad,p.map(([x,y,z])=>[x-s*.017,y-.044,z]),.022);
    for (let i=0;i<7;i++) {
      const [x,y,z] = rail(s,(1+i)/8);
      screw(a,[x,y+.037,z],Y);
    }
    // Faceted fairing framing the panoramic display on either side.
    const b=[s*.432,1.109,-4.519], c=[s*.462,1.122,-4.391];
    const d=rail(s,.234), e=[s*.46,.745,-4.4];
    a.face(null,'shell',pad,[b,c,d,rail(s,0)]);
    a.face(null,'shell',fade(stone,.70,1.115,.58),[e,d,c,b]);
    a.rod(null,'soft',PAL.trim,c,d,.014,{sides:8});
    a.rod(null,'metal',stone,c,b,.012,{sides:8});
    // Partly recessed dial at the end of the raised console.
    const p0=[s*.467,.89,-4.395], p1=[s*.485,.906,-4.362];
    a.box(null,'shell',pad,[s*.47,.861,-4.394],[.076,.162,.048],{radius:.009});
    for (const y of [.806, .928]) screw(a, [s*.445,y,-4.3695], [0,0,1]);
    for (let j = 0; j < 5; ++j) {
      const y = .821 + j * .009;
      a.box(null, 'soft', j === 2 ? '#aa8965' : '#273543', [s*.446,y,-4.369],
        [j === 2 ? .019 : .012,.003,.003]);
    }
    a.rod(null,'metal',graphite,p0,p1,.028,{sides:24});
    a.rod(null,'soft',pad,p1,along(p1,SN,.024),.024,{sides:24});
    a.ring(null,'metal',stone,along(p1,SN,.024),SN,.021,.0025,{sides:20,rings:6});
    for(let j=0;j<16;j++){
      const t=j*Math.PI/8;
      const q=[p1[0]+.024*Math.sin(t),p1[1]+.023*Math.cos(t),p1[2]-.004*Math.cos(t)];
      a.rod(null,'soft',graphite,q,along(q,SN,.022),.002,{sides:5});
    }
    a.box(null,'metal',PAL.silver,along(p1,SN,.025),[.004,.028,.003],
      {rotation:[-.18,0,s*.6]});
    // The cable trunk runs past the footwell edge.
    a.cable(null,'soft',PAL.shade,[[s*.351,.63,-4.452],[s*.333,.56,-4.433],[s*.264,.48,-4.457],
      [s*.266,.302,-4.41],[s*.261,.29,-3.724]],.021);
    const tilt={rotation:[-.14,0,0]};
    for(let j=0;j<7;j++){
      const x=s*(.26+.0242*j);
      a.box(null,'soft',PAL.shade,[x,.433,-4.452],[.016,.026,.009],tilt);
      a.box(null,'metal',stone,[x,.448,-4.448],[.016,.003,.004],tilt);
    }
    // Three small independent sill lamps, recessed rather than floating.
    for(let i=0;i<3;i++){
      const x=s*(.313+i*.041);
      a.box(null,'shell',PAL.shade,[x,1.142,-4.431],[.039,.015,.046]);
      a.box(null,'soft',i===2?PAL.copper:'#506e67',[x,1.14,-4.407],[.03,.008,.004]);
    }
    for(let i=0;i<6;i++) {
      const x=s*(.105+i*.029);
      a.box(null,'shell',graphite,[x,1.142,-4.432],[.019,.008,.076],{rotation:[-.094,0,0]});
    }
    const p4=[s*.313,.397,-4.166];
    a.box(null,'shell',stone,p4,[.048,.021,.336],{radius:.006});
    for(let i=0;i<6;i++) screw(a,[p4[0],p4[1]+.011,p4[2]+i*.047-.12],Y);
    for(let i=0;i<9;i++){
      const z=-3.565+.014*i;
      a.rod(null,'soft',pad,[s*.405,.755,z],[s*.45,.755,z],.005,{sides:6});
    }
    // Grab loop and foot located just below the canopy seal.
    a.cable(null,'metal',graphite,[[s*.507,.874,-4.264],[s*.493,.941,-4.239],
      [s*.49,.952,-4.18],[s*.491,.957,-4.064],[s*.51,.894,-4.044]],.014,{sides:9});
    for(const z of [-4.267,-4.04]){
      a.box(null,'metal',stone,[s*.51,.874,z],[.04,.023,.046],{radius:.004});
      screw(a,[s*.505,.885,z+.016],Y);
    }
  }
  // The grip boot is a continuous stack of rubber pleats. One strip lets
  // adjacent folds share edges and avoids drawing overlapping ring interiors.
  a.grid(null, 'soft', (p, i) => Math.floor(i / 34) % 2 ? graphite : pad, 16, 16, (u, v, i, j) => {
    const t = Math.PI * 2 * u;
    const r = .072 - j * .003 - (j % 2 ? 0 : .008);
    return [r * Math.cos(t), .388 + v * .091, -4.14 + r * Math.sin(t)];
  }, { wrapU: true, reverse: true });
  const grip=a.nodes.get('cockpit_stick');
  for(let j=0;j<5;j++) a.box(grip,'soft',graphite,[0,.791+.011*j,-4.129-.001*j],
    [.041,.004,.005],{rotation:[-.095,0,0]});
  a.rod(grip,'metal',stone,[-.022,.86,-4.157],[.023,.86,-4.157],.011,{sides:m.sides});
  a.box(grip,'soft',PAL.copper,[-.007,.889,-4.132],[.014,.012,.013],{radius:.004});
  a.box(grip,'soft',stone,[.011,.883,-4.136],[.014,.02,.014],{radius:.004});
  const lever=a.nodes.get('cockpit_throttle');
  for(let j=0;j<8;j++) a.rod(lever,'soft',PAL.shade,[-.425,.951,-4.134+j*.009],
    [-.388,.951,-4.134+j*.009],.0029,{sides:6});
}

export async function buildSoloDeck(a) {
  const m = { sides: 16, seg: 2, nu: 28, nv: 10 };
  a.paint('shell', { rough: .92, metal: .05, double: true });
  a.paint('soft', { rough: .75, metal: .04, double: true });
  a.paint('metal', { rough: .4, metal: .7 });
  a.paint('glow', { rough: .5, metal: 0, emissive: PAL.cyan });
  a.paint('screen', { rough: .18, metal: 0 });
  a.paint('atlas', { rough: .62, metal: .1, texture: await atlas() });
  hood(a, m); bezel(a, m); screen(a); lowerDash(a, m);
  for (const s of [-1, 1]) { cheek(a, m, s); wall(a, m, s); sideConsole(a, m, s); alcove(a, m, s); }
  floorAndBulkhead(a); seat(a); stick(a, m); throttle(a, m);
  fittings(a,m);
  pilot(a, (airframe, points) => label(airframe, points, REG.patch));
  await finishInterior(a);
  return a;
}
