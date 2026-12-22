// Side-view colour blocking and broken chevrons inspired by the public 2024
// first-flight photographs. Original linework, type, panel breaks and insignia.
import { svgPng } from '../lib/airframe.mjs';
import { surfaceMaps } from '../lib/airframe-relief.mjs';
import { section } from './form.mjs';

const W = 4096, H = 2048;
const u = z => 24 + (z + 11.5) * 200;
export const bodyUV = (z, t, side, lower = false) =>
  [u(z) / W, ((side === 1 ? 640 : 0) + 12 + 375 * t + (lower ? 615 * (1 - t) : 0)) / H];

const tiles = {
  wing: [16, 1289, 1415, 740],
  fin: [1460, 1289, 767, 740],
  tail: [2258, 1289, 810, 740],
  starboardFin: [3124, 1289, 767, 740],
};
export function uv(name, x, y) {
  const [x0, y0, w, h] = tiles[name];
  return [(x0 + w * x) / W, (y0 + h * y) / H];
}

// Starboard wheel well doors (x, z), hinged on their first edge. gear.mjs cuts them out.
export const doorOutlines = {
  nose: [[.26, -6.78], [.26, -5.13], [0, -5.05], [0, -6.90]],
  main: [[1.98, -.38], [1.98, 1.30], [1.7, 1.41], [1.335, 1.33], [1.335, -.41], [1.7, -.52]],
};

// A flat white spot outside the tiles, for vertex-coloured parts drawn with the skin.
export const plain = [3995 / W, 1370 / H];

// The same drawing serves the paint and, with only its gaps, plates and bolts, the height map.
let relief = false;
const rect = (x, y, w, h, fill, a = 1, r = 0) =>
  relief ? '' : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}" opacity="${a}"/>`;
const stroke = (d, c, w = 2, a = 1) =>
  relief ? '' : `<path d="${d}" stroke="${c}" stroke-width="${w}" opacity="${a}" fill="none"/>`;
const shape = (d, fill, a = 1) => relief ? '' : `<path d="${d}" fill="${fill}" opacity="${a}"/>`;
const dark = '#313d50', day = '#e2eff4';
const group = (transform, children) => `<g transform="${transform}">${children}</g>`;
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
function seam(d, a = .53, bolts = false) {
  if (relief) return `<path d="${d}" stroke="#000" stroke-width="5" opacity="${Math.min(1, a * 1.5)}" fill="none"/>`
    + (bolts ? `<path d="${d}" stroke="#1c1c1c" stroke-width="5" stroke-linecap="round" stroke-dasharray="0.6,14" fill="none" transform="translate(9,9)"/>` : '');
  return stroke(d, '#35445b', 10, a * .21) + stroke(d, '#1d2a3f', 3.6, a)
    + group('translate(2.75 2.95)', stroke(d, day, 1.7, a * .74))
    + (bolts ? `<g stroke-linecap="round" stroke-dasharray="0.6,14" transform="translate(6,6)">${stroke(d, dark, 3, a)}</g>` : '');
}

function hatch(x, y, w, h, t = 9, a = .5) {
  const d = `M${x + t} ${y}h${w - 2 * t}l${t} ${t}v${h - 2 * t}l-${t} ${t}h-${w - 2 * t}l-${t} -${t}v-${h - 2 * t}Z`;
  return (relief ? `<path d="${d}" fill="#686868"/>` : shape(d, 'url(#plate)', a * .36)) + seam(d, a, true)
    + rect(x + 8, y + h / 2 - 7, 5, 14, dark, .68) + rect(x + w - 13, y + h / 2 - 7, 5, 14, dark, .68);
}

function stencil(x, y, w, color = dark) {
  return group(`translate(${x} ${y}) scale(${w / 100})`,
    shape('M0 23L13 0 26 23ZM30 0h70v6H30Z', color, .72)
    + times(3, i => rect(32, 10 + i * 6, 56 - i * 7, 2.7, color, .72))
    + shape('M8 18l5-10 5 10Z', '#c6cfcb', .75));
}
function lock(x, y, r) {
  if (relief) return `<circle cx="${x}" cy="${y}" r="${r * .92}" fill="#3a3a3a"/><circle cx="${x}" cy="${y}" r="${r * .72}" fill="#8a8a8a"/>`;
  return group(`translate(${x} ${y}) scale(${r / 40})`,
    '<circle r="37" fill="#536277" stroke="#35415a" stroke-width="3" opacity=".56"/>'
    + '<circle r="28" fill="#8b99a9" stroke="#d7dbe0" stroke-width="2"/>'
    + stroke('M-14 0L-7-10H7L14 0 7 10H-7Z', dark, 3, .9)
    + times(8, i => group(`rotate(${45 * i})`, rect(-2, 29, 4, 6, dark, .92))));
}

// The word is constructed from bars to keep the same footprint on every build host.
function title(x, y, mirror) {
  const letter = '#172031';
  const k = shape('M0 0h21v29L49 0h27L40 36l35 41H47L25 49l-4 5v23H0Z', letter);
  const a = shape('M0 77L31 0h24l31 77H63L43 22l-13 35h20l7 18H0Z', letter);
  const n = shape('M0 0h20l35 43V0h20v77H56L20 33v44H0Z', letter);
  const guide = shape('M75 55l36-4 8-18 6 15 22 1 20-15-8 17 20 7-55-3-7 14-7-13Z', '#798593');
  const word = k + group('translate(66)', a) + group('translate(148)', a) + group('translate(236)', n) + guide;
  return group(`translate(${x + (mirror ? 370 : 0)} ${y}) scale(${mirror ? -1.19 : 1.19} 1.12) skewX(${mirror ? 9 : -9})`, word);
}

function flag(x, y, width) {
  if (relief) return '';
  const star = times(10, i => {
    const r = i % 2 ? 3.6 : 8.6, a = i * Math.PI / 5;
    return (i ? 'L' : 'M') + (68 + r * Math.cos(a)) + ' ' + (33 + r * Math.sin(a));
  });
  return group(`translate(${x} ${y}) scale(${width / 100})`,
    rect(-2, -2, 104, 70, '#e3e7e9', .65) + rect(0, 0, 100, 66, '#bd2337')
    + '<circle cx="40" cy="33" r="18" fill="#fff"/><circle cx="46" cy="33" r="14.5" fill="#bd2337"/>'
    + shape(star + 'Z', '#fff'));
}

function pixelWave() {
  // Paired broken stripes, staggered and gently sloping aft.
  let seed = 32;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  let str = '';
  for (let i = 0; i < 27; ++i) {
    const y = 13 + i * 23, len = 12 + random() * 8;
    // Below the chine the stripes start well behind the intake cowl.
    const aft = y < 387 ? 0 : 270 - 16 * (i - 17);
    const x = 1600 + aft + 170 * Math.sin(i * .28) + 115 * random();
    const tip = x + 500 + 110 * random();
    const dx = 66 + random() * 180;
    const edge = y < 387 ? -19 : 19;
    const stripe = (a, b, c, opacity) => shape(`M${a} ${y}H${b}l${edge} ${len}H${a + edge}Z`, c, opacity);
    str += stripe(x, x + dx, '#bac6d0', .95);
    str += stripe(x + dx + 26, tip, '#bdc9d0', .94);
    str += stripe(tip - 50, tip + 62 + random() * 120, '#748395', .83);
    if (i % 3 !== 1) str += stripe(x - 83, x - 23, '#cad4d9', .79);
  }
  return str;
}

function shell(mirror) {
  const teeth = times(31, i => `l${i % 2 ? -13 : 12} 21`);
  return rect(0, 0, 4096, 640, 'url(#base)')
    + rect(0, 387, 4096, 253, 'url(#underside)')
    + shape('M900 387h1200l-12 29-940 10Z', '#273340', .69)
    + pixelWave()
    + shape('M0 0H552' + teeth + 'H0Z', '#b4c3ce')
    + shape('M0 388H543l-9 252H0Z', '#667588', .32)
    + seam('M545 0' + teeth, .49)
    + seam('M674 0l-32 93 47 66-6 136 19 87-31 23 14 80-13 98 39 52', .5)
    + seam('M746 312H1330l63-27 502 28 193-61 817 7 178-25 372 9 75-22 385 8', .4, true)
    + seam('M1193 0l-10 66h-76l-28 25v137l-25 26 2 53M1625 0l29 35v46l-36 79 53 124-11 27', .38)
    + seam('M2031 0l-64 51v95l50 64-11 75-16 17M2464 0l-24 29v91l65 52v77l-32 14', .45)
    + seam('M2248 0l-11 80 64 80-22 63h-114l-72-76v-95l-31-52M2672 0v70l110 92h170l81-56 315 4 75 56v213', .48, true)
    + seam('M3022 0l-59 35v60l65 53 355-2 120-39 328 2 96 68', .56, true)
    + seam('M2308 0v38h245l70-39M2978 1l63 23h285l39-23M3391 0v43h185l66 49h112l64-34v-54', .69, true)
    + seam('M3133 326h254l59-43 322 7 88 53 88-1M3413 113l-31 22 116 65 256-2 116-64', .57, true)
    + shape('M2681 0h285l-18 65-56 66h-87l-34-45-89-16Z', '#596b81', .15)
    + shape('M3504 102h277l63-38v275l-67-34-211-2-36-80Z', 'url(#steel)', .49)
    + seam('M2744 0l-7 18 135 2 27 24h43M2856 96l-33 21-1 77 212 1 54-39', .57, true)
    + seam('M3365 24l45 36 217 1 53-29h96M3144 117h231l47-24h166M3676 209l27 34 64-1 42 31M3784 1l16 57 9 67 17 64v107', .63)
    + hatch(2877, 214, 126, 40, 4, .62) + hatch(2972, 270, 172, 50, 6, .66)
    + lock(3331, 198, 21) + lock(2681, 172, 13)
    + times(7, i => rect(3606 + i * 25, 121, 12, 52, '#485564', .35))
    + times(6, i => shape(`M${3236 + i * 12} 52l-9 24h6l10-24Z`, dark, .69))
    + stencil(3355, 272, 73) + stencil(2785, 274, 55) + stencil(2520, 166, 58)
    + hatch(3165, 172, 114, 66) + hatch(3456, 77, 74, 51)
    + times(9, i => shape(`M${3608 + 16 * i} 68l16 14h-8l-16-14Z`, dark, .89))
    + times(6, i => shape(`M${2723 + 18 * i} 47l19 28h-10l-19-28Z`, dark, .76))
    + seam('M1050 447l120 30 1114-7 285-14 539 7 290-28 418 20M832 391l-50 142 120 59 420 8 198-26 1150-4 250-25 420 6 315-13', .43)
    + seam('M1746 409v63l86 66v65l-34 32M2710 385l-37 34v52l43 70v56l-32 34M3497 386v69l-55 78v72l-24 23', .46)
    + hatch(2137, 66, 88, 130) + hatch(2468, 330, 175, 38) + hatch(3100, 36, 142, 52)
    + hatch(1571, 350, 71, 24, 4, .34) + hatch(866, 460, 87, 73) + hatch(1264, 503, 164, 67)
    + hatch(2005, 514, 357, 73) + hatch(2998, 466, 167, 53)
    + times(9, i => seam(`M${2300 + i * 131} 320l43-20h55`, .28))
    + times(5, i => shape(`M${2490 + 16 * i} 82l41 31h-8l-41-31Z`, dark, .72))
    + times(6, i => shape(`M${3018 + 16 * i} 177l34 25h-9l-34-25Z`, dark, .63))
    + shape('M664 437h72l-10 12h-72Z', '#cbd3c2') + shape('M1108 342h111l-24 9h-110Z', dark, .85)
    + hatch(719, 254, 95, 28, 5, .62) + hatch(847, 335, 113, 29, 7, .53)
    + hatch(1123, 185, 49, 65, 4, .53) + lock(1064, 343, 14)
    + stencil(962, 262, 82) + stencil(1143, 279, 65, '#4f3037')
    + times(8, i => rect(1218 + i * 25, 298, 9, 3.5, dark, .53))
    + seam('M1510 256l31-18h71M786 320h131l58-59h116M791 435H929l13 11 39-20h209', .54, true)
    + group('rotate(-6 1380 158)', title(1197, 130, mirror))
    + times(4, i => rect(1295, 221 + i * 6, 108 - i * 11, 2, dark, .59))
    + rect(8, 3, W - 20, 10, '#29394e', .1);
}

function wing() {
  return rect(-8, -8, 1432, 756, 'url(#wing)')
    + shape('M0 0H1415V45H0Z', day, .14)
    + rect(1273, 0, 14, 740, '#455368', .36) + rect(1381, 0, 35, 740, '#526174', .39)
    + shape('M135 93H1218L1190 409H538L321 570H176Z', '#737e90', .21)
    + seam('M0 66H1415M34 581H1415M24 609H1415', .68, true)
    + rect(47, 697, 1363, 12, '#52627a', .23)
    + times(4, i => hatch(385 + i * 228, 624, 91, 36, 8, .67))
    + seam('M195 69L232 310 195 582M373 69L396 249 475 290V530L528 579M579 64L700 113V232L742 295V581M940 66L957 328 902 581M1150 65V581', .35)
    + seam('M102 351L374 275 527 284 688 253 748 293 953 280 1148 253H1273M55 176H321L421 205H860L909 180H1271', .37)
    + seam('M718 583L722 740M1221 590V742', .83)
    + shape('M95 72H362L324 238H233L182 381 170 562H97Z', '#405063', .28)
    + seam('M126 102H291L249 175 212 186 209 320 137 352ZM271 444L437 381 609 394 678 458V539H438L328 487H256Z', .6, true)
    + seam('M714 82H932M770 331H918L912 475 819 493 772 464ZM989 261L1102 254 1174 232M1105 295V568', .52, true)
    + times(4, i => lock(354 + 183 * i, 98, 15))
    + times(5, i => lock(372 + 184 * i, 555, 12))
    + times(14, i => rect(214 + 72 * i, 572, 17, 4, '#35435b', .77))
    + times(6, i => hatch(234 + 189 * i, 189 + (i % 2) * 107, 53, 30, 5, .42))
    + stencil(367, 233, 61) + stencil(979, 444, 66) + stencil(1055, 349, 44)
    + group('translate(127 445) rotate(-14)', stencil(0, 0, 83, '#9c4045'))
    + hatch(242, 351, 134, 105, 16, .39)
    + hatch(578, 340, 99, 137, 12, .35)
    + hatch(782, 424, 86, 76, 13, .36)
    + hatch(1020, 113, 90, 68)
    + times(8, i => rect(265 + i * 140, 596, 30, 4, dark, .59))
    + shape('M1326 128h27v391h-27Z', '#d5d9c2', .83)
    + seam('M1316 116h48v419h-48Z', .42);
}

function fin(mirror = false) {
  const marks = group(mirror ? 'translate(720) scale(-1 1)' : 'translate(0)',
    group('translate(216 73) scale(1 .562)', flag(0, 0, 232))
    + shape('M298 232h66l18 19h-65Z', '#e9f2e4')
    + shape('M185 337l117-18 39-25-38 38-65 6 62 1-15 7Z', '#273449')
    + group('translate(114 346) scale(.63 .38)', title(40, 11, false))
    + stroke('M394 369h32M449 354h27v29h-27v-29M497 354h8v29', dark, 6)
    + times(4, i => rect(151, 395 + i * 5, 142 - i * 17, 2.7, dark, .76)));
  return rect(-6, -6, 780, 754, '#909fae')
    + rect(0, 0, 768, 50, '#b6c2cd', .45) + rect(544, 0, 223, 740, '#ccd2da', .39)
    + seam('M62 0L99 325 61 740M0 127H545M0 510H766M531 0V740', .6)
    + seam('M0 588H542L663 565H762M179 504V656H476V509M31 698H766', .35, true)
    + hatch(192, 562, 130, 68) + hatch(375, 557, 87, 123)
    + seam('M64 433L147 409H531M531 164H759M495 626h174v71M256 514v36h267', .42, true)
    + lock(104, 559, 21) + lock(498, 472, 15)
    + stencil(565, 280, 92)
    + times(7, i => rect(537, 55 + i * 99, 7, 26, dark, .43))
    + marks;
}

function tail() {
  return rect(-6, -6, 823, 756, '#8e9fae')
    + rect(0, 7, 810, 53, '#f0f7fa', .14)
    + shape('M136 96H658L642 530 675 670H269L184 604Z', '#8998ad', .22)
    + seam('M0 60H816M0 667H816M55 0L70 598 54 737M758 0V740', .72, true)
    + shape('M69 98h81v480l-19 73H53Z', '#5c6e80', .32)
    + times(3, i => hatch(127 + 181 * i, 538, 84, 54, 8, .6))
    + seam('M94 175H660L694 423 586 626H218L184 604 180 247Z', .39)
    + seam('M119 112H574L642 172M350 194L327 277l99 42v188M525 174l12 178-75 61-3 100M158 404l76 103h168', .65, true)
    + hatch(432, 327, 73, 73) + hatch(112, 271, 82, 56)
    + lock(556, 275, 22) + lock(682, 426, 15)
    + stencil(191, 220, 86) + stencil(367, 492, 68)
    + hatch(238, 334, 125, 132) + hatch(315, 105, 78, 42);
}

// Panel gap painted along the doors, following the belly's own curve.
function doorSeams(side) {
  const across = (x, z) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const r = (lo + hi) / 2; if (section(z, r, true, 1)[0] < x) lo = r; else hi = r; }
    return lo;
  };
  return Object.values(doorOutlines).map(outline => {
    const points = outline.flatMap(([x, z], i) => {
      const [X, Z] = outline[(i + 1) % outline.length];
      return Array.from({ length: 8 }, (_, k) => {
        const zk = z + (Z - z) * k / 8, [a, b] = bodyUV(zk, across(x + (X - x) * k / 8, zk), side, true);
        return `${(a * W).toFixed(1)} ${(b * H).toFixed(1)}`;
      });
    });
    return seam(`M${points.join('L')}Z`, .78);
  }).join('');
}

const sheet = () => {
  const paint = (name, content) => group(`translate(${tiles[name][0]} ${tiles[name][1]})`, content);
  return `<svg width="4096" height="2048" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="base"><stop stop-color="#748297"/><stop offset=".475" stop-color="#68798d"/>
        <stop offset=".566" stop-color="#93a2b3"/><stop offset="1" stop-color="#8796a8"/></linearGradient>
      <linearGradient id="steel"><stop stop-color="#6b7586"/><stop offset=".525" stop-color="#938781"/>
        <stop offset=".77" stop-color="#626472"/><stop offset="1" stop-color="#404e5f"/></linearGradient>
      <linearGradient id="plate" x1="0" y1="0" x2=".6" y2=".8"><stop stop-color="#1b2a3d"/>
        <stop offset=".32" stop-color="#4a596d"/><stop offset="1" stop-color="#d3d9df"/></linearGradient>
      <linearGradient id="underside"><stop stop-color="#5c677b"/><stop offset=".47" stop-color="#596479"/>
        <stop offset=".585" stop-color="#8390a4"/><stop offset="1" stop-color="#718096"/></linearGradient>
      <linearGradient id="wing"><stop stop-color="#708197"/><stop offset=".34" stop-color="#8f9eae"/>
        <stop offset=".95" stop-color="#98a8b7"/><stop offset="1" stop-color="#8192a4"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="${relief ? '#808080' : '#9aa8b8'}"/>
    ${shell(false)}${group('translate(0 640)', shell(true))}${doorSeams(-1)}${doorSeams(1)}
    ${paint('wing', wing())}${paint('fin', fin())}${paint('tail', tail())}
    ${paint('starboardFin', fin(true))}${rect(3930, 1300, 130, 140, '#f4f5f0')}
  </svg>`;
};

export const skin = () => svgPng(sheet());

export async function skinSurface(rough, metal) {
  relief = true;
  try { return await surfaceMaps(sheet(), { width: 2048, height: 1024, depth: .8, rough, metal }); }
  finally { relief = false; }
}
