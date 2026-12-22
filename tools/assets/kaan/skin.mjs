// Paint of the first prototype, drawn from scratch. The places of the colour break, the stripes, the
// radome's edge and the lettering were read off public photographs unwrapped onto this very layout
// (README, "Measurements"). Panel breaks and small print are our own.
import sharp from 'sharp';
import { svgPng } from '../lib/airframe.mjs';
import { surfaceMaps } from '../lib/airframe-relief.mjs';
import { along, canopyEdge, fin as fins, planform } from './form.mjs';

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
// Plan view of each surface at one scale: span position (x, or height for a fin) and z in metres.
const plans = { wing: [-1.95, 5.3, 1.9, 7.1], fin: [2.98, 7.15, .38, 2.93], tail: [5.02, 10.12, 2.85, 5.24] };
plans.starboardFin = plans.fin;
export function plan(name, at, z) {
  const [, , w, h] = tiles[name], [z0, z1, a0, a1] = plans[name];
  return [w * (z - z0) / (z1 - z0), h * (name.toLowerCase().includes('fin') ? 1 - (at - a0) / (a1 - a0) : (at - a0) / (a1 - a0))];
}
export function uv(name, at, z) {
  const [x0, y0] = tiles[name], [x, y] = plan(name, at, z);
  return [(x0 + x) / W, (y0 + y) / H];
}

// Starboard openings of the wheel wells (x, z). The doors hinge on their first edge and are shut
// again once the wheels are down; the slots, where the legs come through, have covers that slide.
export const doorOutlines = {
  nose: [[.24, -6.86], [.24, -5.62], [0, -5.62], [0, -6.86]],
  main: [[1.76, -.5], [1.76, .62], [1, .62], [1, -.5]],
  noseSlot: [[.17, -5.62], [.17, -4.86], [0, -4.86], [0, -5.62]],
  mainSlot: [[1.36, .62], [1.36, 1.47], [.7, 1.47], [.7, .62]],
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
// (whole steps of the 5-bit colours ETC1S stores: other tones come out pink or green beside a line)
const ink = '#29313a', slate = '#637384', pale = '#adbdce', stripe = '#c5d6de', radome = '#bdcede', lining = '#a5b5c5';
const group = (transform, children) => `<g transform="${transform}">${children}</g>`;
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const fixed = x => +x.toFixed(1);
// A closed joint between two panels: a hair line in the paint, a shallow groove in the relief.
function seam(d, a = .5, bolts = false) {
  if (relief) return `<path d="${d}" stroke="#383838" stroke-width="3" opacity="${Math.min(1, a * 1.1)}" fill="none"/>`;
  return stroke(d, ink, 6, a * .1) + stroke(d, ink, 1.9, a * .7)
    + (bolts ? `<g stroke-linecap="round" stroke-dasharray="0.6,13" transform="translate(8,8)">${stroke(d, ink, 2, a * .3)}</g>` : '');
}
// An open gap: doors, the canopy, hinged panels.
const gap = (d, w = 4) => relief ? `<path d="${d}" stroke="#000" stroke-width="${w + 2}" fill="none"/>` : stroke(d, ink, w + 5, .16) + stroke(d, '#1a1f25', w, .82);

function hatch(x, y, w, h, t = 6, a = .5) {
  const box = i => `M${x + t} ${y + i}h${w - 2 * t}l${t - i} ${t - i}v${h - 2 * t}l-${t - i} ${t - i}h-${w - 2 * t}l-${t - i} -${t - i}v-${h - 2 * t}Z`;
  const bolts = `<path d="${box(5)}" stroke="${relief ? '#6a6a6a' : ink}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0.6,11" fill="none" opacity="${a * .5}"/>`;
  return (relief ? `<path d="${box(0)}" fill="#7a7a7a"/>` : '') + seam(box(0), a) + bolts;
}
function lock(x, y, r) {
  if (relief) return `<circle cx="${x}" cy="${y}" r="${r * .9}" fill="#4a4a4a"/><circle cx="${x}" cy="${y}" r="${r * .7}" fill="#848484"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${ink}" stroke-width="1.8" opacity=".5"/>` + rect(x - r * .5, y - 1, r, 2, ink, .5);
}
// A few lines of small print, too small to read at the distances the game shows.
const print = (x, y, w, color = ink, rows = 3) => times(rows, i => rect(x, y + i * 5, w * [1, .72, .86, .5][i % 4], 2.4, color, .6));

// The word is built from bars to keep the same footprint on every build host. The aircraft seen from
// ahead is drawn over it as a thin line with a clear edge, so all four letters stay readable.
function title(x, y, w, h, mirror, ground = '#8993a0') {
  const letter = '#171c24', glyph = (at, d) => group(`translate(${at})`, shape(d, letter));
  const word = glyph(8, 'M8 0h24l-3 28L60 0h31L51 34l33 43H54L31 47l-6 6-3 24H0Z')
    + glyph(100, 'M0 77L50 0h32l13 77H67l-3-15H33L25 77ZM43 45h18l-4-25Z') + glyph(206, 'M0 77L56 0h30l12 77H70l-2-15H37L27 77ZM49 45h17l-3-24Z')
    + glyph(306, 'M9 0h27l31 40 5-40h26l-9 77H63L31 35l-5 42H0Z');
  const plane = 'M-6 50H128L166 44L176 36L138 -7M412 50H258L220 44L210 36L248 -7M176 36Q193 14 210 36M166 44L172 53 158 58 166 74H184L193 66 202 74H220L228 58 214 53 220 44M172 53Q193 60 214 53';
  const line = (c, k) => stroke(plane, c, k, 1);
  return group(`translate(${mirror ? x + w : x} ${y}) scale(${(mirror ? -1 : 1) * w / 408} ${h / 77})`, word + line(ground, 7) + line(letter, 2.4));
}

function flag(width) {
  if (relief) return '';
  const star = times(10, i => {
    const r = i % 2 ? 3.6 : 8.6, a = i * Math.PI / 5;
    return (i ? 'L' : 'M') + fixed(68 + r * Math.cos(a)) + ' ' + fixed(33 + r * Math.sin(a));
  });
  return group(`scale(${width / 100})`, rect(0, 0, 100, 66, '#c0202f')
    + '<circle cx="40" cy="33" r="18" fill="#fff"/><circle cx="45.500" cy="33" r="14.500" fill="#c0202f"/>' + shape(star + 'Z', '#fff'));
}

// The stripes. A light row: height and thickness at x = 1900 and at x = 2150, the lean of its ends
// (+1 falls aft, -1 falls forward), then where its pieces start and stop; the last one runs on into
// the pale rear. The slate front reaches aft between the light rows in the same way: lean, the end
// of the first piece, then loose pieces. Starboard, port and underside.
const stripes = {
  starboard: {
    from: 0, to: 390,
    light: [[41, 27, 51, 18, 1, 1840], [89, 21, 92, 20, 1, 1935], [128, 25, 133, 17, 1, 1808, 1890, 1918],
      [159, 12, 162, 12, -1, 1679, 1708, 1716, 1746, 1764, 1816, 1840], [186, 12, 188, 13, -1, 1917], [205, 13, 216, 12, -1, 1642, 1688, 1708, 1786, 1806],
      [231, 20, 246, 12, 1, 1738, 1818, 1855], [265, 16, 275, 14, -1, 1940], [291, 18, 301, 9, 1, 1607, 1638, 1658, 1692, 1714, 1804, 1832],
      [318, 17, 326, 9, 1, 1662, 1718, 1748, 1836, 1866], [340, 11, 343, 7, -1, 1764], [361, 13, 360, 10, -1, 1722, 1755, 1771], [384, 8, 386, 8, 1, 1716]],
    dark: [[1, 2000, 2022, 2290, 2380, 2458, 2530, 2602], [1, 2165, 2215, 2322, 2390, 2524], [1, 2072, 2119, 2252, 2310, 2364, 2430, 2482], [1, 2155, 2206, 2346],
      [-1, 2008, 2056, 2264], [-1, 2178, 2220, 2368], [1, 2020, 2068, 2246], [1, 2190, 2232, 2245], [-1, 1998, 2042, 2263], [-1, 2034, 2068, 2154, 2208, 2258],
      [1, 2068, 2116, 2258], [-1, 1950, 1988, 2158], [1, 2064]],
  },
  port: {
    from: 0, to: 390,
    light: [[41, 27, 51, 18, 1, 1840], [92, 21, 98, 19, 1, 1880], [143, 16, 153, 14, 1, 1680, 1712, 1722, 1782, 1802], [169, 12, 176, 10, 1, 1772],
      [192, 11, 198, 11, -1, 1683, 1725, 1748, 1820, 1842], [213, 12, 222, 12, 1, 1812], [239, 17, 251, 14, 1, 1754, 1862, 1886],
      [272, 16, 282, 14, -1, 1640, 1688, 1703, 1787, 1808], [302, 14, 310, 13, 1, 1605, 1640, 1658, 1722, 1750], [325, 12, 329, 11, -1, 1692, 1798, 1818],
      [347, 11, 351, 9, 1, 1610, 1646, 1666, 1720, 1748], [365, 11, 368, 9, -1, 1698, 1785, 1810], [385, 7, 388, 7, 1, 1706]],
    dark: [[1, 2000, 2022, 2290, 2380, 2458], [1, 2140, 2190, 2300, 2360, 2440], [1, 1990, 2036, 2210], [1, 1928, 1976, 2118], [1, 2028], [1, 1975, 2016, 2102],
      [1, 1930, 1968, 2060], [-1, 2104], [-1, 1930, 1974, 2140], [1, 2066], [1, 1902, 1938, 2158], [-1, 2046], [-1, 1974, 2010, 2120]],
  },
  under: {
    from: 387, to: 640,
    light: [[411, 13, 413, 12, 1, 1678, 1708, 1732], [437, 12, 440, 11, 1, 1732], [459, 12, 461, 11, -1, 1632, 1686, 1714, 1796, 1824],
      [482, 13, 484, 12, 1, 1598, 1632, 1644, 1674, 1692, 1778, 1800], [552, 36, 556, 34, 1, 1738, 1764, 1788, 1870, 1894], [612, 30, 616, 30, 1, 1842, 1908, 1930]],
    dark: [[1, 2004, 2040, 2100], [1, 1984, 2030, 2140], [-1, 2024, 2066, 2200], [1, 2004, 2032, 2122, 2164, 2204], [1, 2070, 2110, 2226], [1, 2010, 2060, 2180], [1, 1990]],
  },
};
function pattern({ light, dark, from, to }) {
  // Upper and lower border of light row i at x.
  const border = (i, x) => {
    const [y0, h0, y1, h1] = light[i], t = (x - 1900) / 250, y = y0 + (y1 - y0) * t, h = h0 + (h1 - h0) * Math.min(1, Math.max(0, t));
    return [y - h / 2, y + h / 2];
  };
  const bar = (top, low, lean, x0, x1, fill) => {
    const end = x => { const k = lean * (low(x) - top(x)) * .42; return [[x - k, top(x)], [x + k, low(x)]]; };
    const [[a, b], [c, d]] = [end(x0), end(x1)];
    return shape('M' + [a, c, d, b].map(p => p.map(fixed).join(' ')).join('L') + 'Z', fill);
  };
  let out = '';
  dark.forEach(([lean, ...ends], i) => {
    const top = x => i ? border(i - 1, x)[1] - .5 : from, low = x => i < light.length ? border(i, x)[0] + .5 : to;
    for (let k = -1; k < ends.length; k += 2) out += bar(top, low, lean, ends[k] ?? 1880, ends[k + 1], slate);
  });
  light.forEach(([, , , , lean, ...ends], i) => {
    for (let k = 0; k < ends.length; k += 2) out += bar(x => border(i, x)[0], x => border(i, x)[1], lean, ends[k], ends[k + 1] ?? 1990, 'url(#stripe)');
  });
  return out;
}

// A line on the hull through points (z, x or height), for joints that follow the real shape.
const hullLine = (points, lower, side) => points.map(([z, t], i) => {
  const [a, b] = bodyUV(z, t, side, lower);
  return (i ? 'L' : 'M') + fixed(a * W) + ' ' + fixed(b * H);
}).join('');

function canopySeam() {
  const { front, rear, sill } = canopyEdge, line = [];
  for (let i = 0; i <= 10; i++) line.push(front(i / 10));
  for (let i = 1; i < 12; i++) line.push(sill(i / 12));
  for (let i = 10; i >= 0; i--) line.push(rear(i / 10));
  return gap(hullLine(line, false, -1), 3);
}

function shell(side) {
  const starboard = side === 1, names = starboard ? stripes.starboard : stripes.port;
  // Edge of the radome: a slanted row of small teeth, stepped at the crease.
  const edge = (x, y, dx, n, step) => times(n, i => `L${fixed(x + dx * i / n + (i % 2 ? 9 : 0))} ${fixed(y + i * step)}`);
  const upper = `M508 0${edge(503, 12, -30, 25, 15.6)}L476 387`, lower = `M462 387${edge(456, 396, -36, 19, 13)}L418 640`;
  const out = [
    rect(0, 0, 4096, 640, slate),
    shape('M1900 0H4096V640H1900Z', pale),
    pattern(names), pattern(stripes.under),
    shape(`${upper}H0V0Z`, radome), shape(`${lower}H0V387Z`, radome),
    seam(upper, .42), seam(lower, .42),
    // Formation light, blade antenna seat, dark outlet behind the canopy, small print.
    shape('M724 408h55l-10 10h-55Z', '#eef3ea'), seam('M722 405h62l-13 16h-62Z', .4),
    shape('M1164 221l18-14 90-6-24 15Z', '#3c4650'), stroke('M1164 221l18-14 90-6-24 15Z', '#262d35', 2, .8),
    relief ? '' : '<circle cx="1252" cy="40" r="15" fill="#4d5762" opacity=".4"/>',
    print(1424, 471, 28, '#d9e0e2', 2), print(1650, 508, 22, '#d9e0e2', 2), print(842, 442, 30), print(1010, 300, 24, '#cfd7dc', 3),
    print(1330, 246, 34, '#cfd7dc', 3), print(2540, 262, 40), print(2860, 330, 34), print(3180, 250, 40), print(3105, 470, 44),
    title(1166, 76, 402, 76, starboard),
    canopySeam(),
    // Frame joints and long panel breaks: faint, as on the real skin.
    seam('M664 387V640M902 232V387M1424 12V186l20 22V640M2132 12V640M2486 12V640M2880 12V640M3216 12V640M3420 60V600', .34),
    seam('M1424 292H1704M2132 262H2486l30-24H2880l26 24h510M2132 470H2486l24 18H3216M664 510H886M1130 512H1424l20-16h688', .32, true),
    seam('M2880 122h336l22 22h182M2486 120h160l24-20h210', .3, true),
    hatch(2600, 40, 120, 46), hatch(2950, 176, 130, 58), hatch(2240, 330, 96, 34), hatch(3266, 176, 104, 66), hatch(2700, 296, 118, 40),
    hatch(1492, 214, 84, 44), hatch(1098, 288, 66, 40), hatch(724, 250, 72, 44), hatch(560, 300, 58, 40),
    hatch(1500, 430, 92, 40), hatch(2250, 420, 128, 40), hatch(2560, 520, 176, 64), hatch(2930, 400, 150, 46), hatch(3010, 520, 150, 60), hatch(760, 470, 70, 34),
    lock(1240, 452, 9), lock(1270, 452, 9), lock(2060, 300, 9), lock(3150, 420, 11), lock(2440, 188, 9), lock(810, 330, 8),
    // Refuelling receptacle on the spine, its lead-in marks and the engines' cooling outlets.
    seam('M1700 12V34h150V12M1775 12v22', .8), stroke('M1690 12v30h-60M1860 12v30h54', '#e3e9ea', 3, .75),
    times(5, i => shape(`M${3120 + 14 * i} 300l20 26h-7l-20-26Z`, ink, .66)), times(6, i => shape(`M${2330 + 13 * i} 224l15 20h-6l-15-20Z`, ink, .6)),
    // Warm grey and soot where the skin gets hot.
    rect(3380, 0, 260, 640, 'url(#heat)'),
  ];
  return out.join('');
}

// Joints and marks of a flying surface, given in metres (span or height, then z).
function drawing(name) {
  const at = (s, z) => plan(name, s, z).map(fixed).join(' ');
  const path = points => points.map((p, i) => (i ? 'L' : 'M') + at(...p)).join('');
  return { at, line: (points, a, bolts) => seam(path(points), a, bolts), slot: (points, w) => gap(path(points), w), fill: (points, c, a) => shape(path(points) + 'Z', c, a),
    small: (s, z, w, c, rows) => { const [x, y] = plan(name, s, z); return print(x, y, w, c, rows); }, pin: (s, z, r = 8) => { const [x, y] = plan(name, s, z); return lock(x, y, r); } };
}

function wing() {
  const { line, small, pin, fill } = drawing('wing'), { le, nose, flap, aileron, te } = planform.wing;
  const across = (x, f, g, k) => [x, f(x) + (g(x) - f(x)) * k];
  const inner = x => x < 4.85 ? flap(x) : aileron(x);
  return rect(-8, -8, 1440, 760, pale)
    + fill([[1.9, -1.95], [7.1, -1.95], ...[7.05, 2.66].map(x => [x, le(x) + .05])], lining, .5)
    + line([[2.9, nose(2.9) + .13], [6.6, nose(6.6) + .1]], .42, true) + line([[2.8, flap(2.8) - .16], [4.8, flap(4.8) - .14]], .42, true)
    + line([[4.9, aileron(4.9) - .13], [6.6, aileron(6.6) - .1]], .42, true)
    + times(4, i => { const x = 3.35 + i * .82; return line([[x, nose(x) + .1], [x + .1, inner(x) - .16]], .32, true); })
    + line([across(2.7, nose, inner, .46), across(6.7, nose, inner, .46)], .3, true)
    + times(5, i => { const x = 3.05 + i * .8; return line([[x, le(x)], [x, nose(x) - .05]], .24); })
    + line([[3.5, flap(3.5) + .05], [3.5, te(3.5)]], .3) + line([[4.2, flap(4.2) + .05], [4.2, te(4.2)]], .3) + line([[5.75, aileron(5.75) + .05], [5.75, te(5.75)]], .3)
    + times(6, i => pin(2.95 + i * .62, inner(2.95 + i * .62) - .28)) + times(5, i => pin(3.2 + i * .7, nose(3.2 + i * .7) + .22, 7))
    // Hoist and "no step" lines on the walkway.
    + times(9, i => fill([[2.86, .3 + i * .36], [2.89, .3 + i * .36], [2.89, .5 + i * .36], [2.86, .5 + i * .36]], ink, .5))
    + small(3.0, 1.1, 34) + small(4.6, 2.2, 30) + small(5.6, 2.9, 26, '#9c3a40', 2) + small(3.6, 4.35, 28)
    // Thin wear along the leading edge.
    + fill([[2.66, le(2.66)], [7.04, le(7.04)], [7.04, le(7.04) + .035], [2.66, le(2.66) + .05]], '#7f8b95', .5);
}

function fin(starboard = false) {
  const { line, small, pin, fill } = drawing('fin'), { le, te, hinge } = fins;
  const k = 767 / 4.17, r = 740 / 2.55;      // pixels a metre along z and up
  const [x, y] = plan('fin', 2.555, 5.09);
  return rect(-6, -6, 780, 754, lining)
    + line([[.74, le(.74)], [.74, te(.74)]], .75) + line([[1.35, le(1.35)], [1.35, hinge(1.35)]], .3, true) + line([[2.05, le(2.05)], [2.05, hinge(2.05)]], .3, true)
    + line([[.74, le(.74) + .16], [2.88, le(2.88) + .12]], .45, true) + line([[.76, hinge(.76) - .15], [2.88, hinge(2.88) - .12]], .45, true)
    + line([[.76, le(.76) + 1.05], [2.88, le(2.88) + .62]], .26) + line([[1.5, hinge(1.5) + .05], [1.5, te(1.5)]], .28) + line([[2.2, hinge(2.2) + .05], [2.2, te(2.2)]], .28)
    + line([[2.7, le(2.7)], [2.7, te(2.7)]], .5) + times(6, i => pin(.95 + i * .34, hinge(.95 + i * .34) - .26, 7))
    + line([[.95, 4.0], [.95, 4.35], [1.2, 4.42], [1.2, 4.1], [.95, 4.0]], .4, true)
    + fill([[2.22, 4.95], [2.22, 5.03], [1.98, 4.85], [1.98, 4.77]], '#edf3e8') + small(1.12, 4.7, 30) + small(1.7, 5.9, 24)
    + fill([[.52, le(.52)], [2.9, le(2.9)], [2.9, le(2.9) + .035], [.52, le(.52) + .05]], '#75818b', .5)
    // The hoist side points forward on both fins.
    + group(`translate(${fixed(x)} ${fixed(y)}) scale(${fixed(k * .47) / 100} ${fixed(r * .47) / 100})`, flag(100))
    + word(starboard, k, r);
}
const word = (starboard, k, r) => { const [x, y] = plan('fin', 1.72, 4.62); return title(x, y, .62 * k, .115 * r, starboard); };

function tail() {
  const { line, small, pin, fill } = drawing('tail'), { le, te } = planform.stab, at = (x, k) => [x, le(x) + (te(x) - le(x)) * k];
  return rect(-6, -6, 823, 756, pale)
    + line([[2.9, le(2.9) + .2], [5.15, le(5.15) + .16]], .42, true) + line([[2.9, te(2.9) - .3], [5.15, te(5.15) - .2]], .42, true)
    + line([at(3.25, .04), at(3.25, .95)], .36, true) + line([at(4.1, .08), at(4.1, .9)], .3, true) + line([at(4.75, .1), at(4.75, .9)], .28)
    + line([at(3.25, .5), at(4.75, .5)], .28, true) + times(5, i => pin(3.0, 6.7 + i * .42, 8))
    + fill([[2.88, 7.2], [3.04, 7.3], [3.04, 7.8], [2.88, 7.9]], slate, .25) + small(3.4, 7.2, 34) + small(4.3, 7.9, 26, '#9c3a40', 2)
    + fill([[2.88, le(2.88)], [5.2, le(5.2)], [5.2, le(5.2) + .035], [2.88, le(2.88) + .05]], '#7f8b95', .5);
}

// Gap painted round the doors, following the belly's own curve.
const doorSeams = side => Object.values(doorOutlines).map(outline => {
  const points = outline.flatMap(([x, z], i) => {
    const [X, Z] = outline[(i + 1) % outline.length];
    return Array.from({ length: 8 }, (_, k) => {
      const zk = z + (Z - z) * k / 8, xk = x + (X - x) * k / 8;
      return [zk, along(zk, true, p => p[0] < xk)];
    });
  });
  return gap(hullLine(points, true, side) + 'Z', 2.6);
}).join('');

const sheet = () => {
  const paint = (name, content) => group(`translate(${tiles[name][0]} ${tiles[name][1]})`, content);
  return `<svg width="4096" height="2048" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="stripe" gradientUnits="userSpaceOnUse" x1="1780" x2="1985"><stop stop-color="${stripe}"/><stop offset="1" stop-color="${pale}"/></linearGradient>
      <linearGradient id="heat"><stop stop-color="#7a6f66" stop-opacity="0"/><stop offset=".8" stop-color="#6f665f" stop-opacity=".22"/><stop offset="1" stop-color="#5d5650" stop-opacity=".38"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="${relief ? '#808080' : pale}"/>
    ${shell(-1)}${group('translate(0 640)', shell(1))}
    ${paint('wing', wing())}${paint('fin', fin())}${paint('tail', tail())}
    ${paint('starboardFin', fin(true))}${rect(3930, 1300, 130, 140, '#f4f5f0')}
  </svg>`;
};

export const skin = () => svgPng(sheet());

export async function skinSurface(rough, metal) {
  relief = true;
  let maps;
  try { maps = await surfaceMaps(sheet(), { width: 2048, height: 1024, depth: .8, rough, metal }); }
  finally { relief = false; }
  // The black lettering and the open gaps are matt: at the paint's own gloss a low sun turns them brown.
  const { data, info } = await sharp(maps.surface).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const tone = await sharp(await skin()).resize(info.width, info.height, { fit: 'fill' }).removeAlpha().greyscale().raw().toBuffer();
  for (let i = 0; i < tone.length; i++) {
    const k = Math.min(1, Math.max(0, (95 - tone[i]) / 50));
    data[i * 3 + 1] += (242 - data[i * 3 + 1]) * k;
    data[i * 3 + 2] *= 1 - k;
  }
  return { ...maps, surface: await sharp(data, { raw: info }).png().toBuffer() };
}
