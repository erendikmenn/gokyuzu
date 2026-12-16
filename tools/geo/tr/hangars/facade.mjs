import { clamp } from './plan.mjs';

// Existing paint, cladding and glass. The old glazed facade atlas also
// contains an independently lit row of windows. Sample just those panes.
function finishes(b) {
  const classic = b.icao === 'ltba' || b.icao === 'ltbj';
  const inset = b.sequence % 3;
  return {
    trim: classic && inset === 1 ? 'navy' : 'red',
    frame: inset === 2 ? 'white' : 'ivory',
    head: classic && inset === 0 ? 'navy' : 'grey',
    door: classic ? 'fac_hangar' : 'fac_hangar_door',
    stripe: b.icao === 'ltfj' ? .61 : [.48, .56, .70][inset],
  };
}

// Coordinates are x along this edge, y up, z outwards. Keep clearances
// between skins large enough to survive the compression of a 340 m shed.
function wallPart(part, face) {
  const point = face.point, yaw = Math.atan2(-face.tangent[1], face.tangent[0]);
  function panel(material, x, y, w, h, z, uv) {
    part.quad(material, point(x, y, z), point(x + w, y, z), point(x + w, y + h, z), point(x, y + h, z), uv);
  }
  function rail(material, x, y, w, h, z, faces = 'xXYZ', base = -.04) {
    part.box(material, point(x + w/2, y + h/2, (base + z)/2), [w, h, z - base], yaw, faces);
  }
  function web(material, x0, y0, x1, y1, thick, z) {
    const s = thick / (2 * Math.hypot(x1 - x0, y1 - y0)), u = (y1 - y0) * s, v = (x0 - x1) * s;
    part.quad(material, point(x0 + u, y0 + v, z), point(x1 + u, y1 + v, z),
      point(x1 - u, y1 - v, z), point(x0 - u, y0 - v, z));
  }
  return { panel, rail, web, width: face.width };
}

function envelope(wall, b, front, colours) {
  const { width: w, rail, panel } = wall, h = b.height;
  // Follow the footprint through the terrain. The game drapes each whole
  // building at its centre, so a sloping apron can expose the bottom edge.
  panel('concrete', 0, -16, w, 16.48, .041);
  panel('dark', 0, .48, w, .18, .05);
  const cap = b.cargo ? .5 : .8;
  panel(front ? colours.head : 'grey', 0, h - .17, w, cap + .09, .10);
  rail('white', 0, h + cap - .12, w, .16, .16, 'YZ', -.32);
}

function entry(wall, x, y, width, height, z, colours) {
  const { panel, rail } = wall;
  rail('dark', x, y - 3, width, height + 3, z, 'xXZ');
  panel(colours.frame, x + width * .10, y - 3, width * .8, height + 2.85, z + .035);
  panel('glass', x + width * .18, y + height * .53, width * .64, height * .27, z + .065);
  panel('dark', x + width * .20, y + height * .4, width * .22, .09, z + .071);
  rail('metal', x - .12, y + height, width + .24, .19, z + .36, 'yYZ');
  panel('lamp', x + .14 * width, y + height, width * .72, .11, z + .40);
}

// A small stencil, kept at the end of the lintel and away from existing
// signboards. Its digits are fictional bay IDs, not real airport markings.
const segments = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abcdfg'];
function bayNumber(wall, x, y, size, digit, colour) {
  const p = (a, b, w, h) => wall.panel(colour, x + a * size, y + b * size, w * size, h * size, .24);
  const rectangles = { a:[0, .87, .61, .13], b:[.48, .56, .13, .28], c:[.48, .16, .13, .25],
    d:[0, 0, .61, .13], e:[0, .16, .13, .25], f:[0, .56, .13, .28], g:[0, .44, .61, .1] };
  for (const key of segments[digit]) p(...rectangles[key]);
}

function lintel(wall, b, style, top, bays) {
  const { width: w, panel, rail, web } = wall;
  const rise = b.height - top, band = rise * .60;
  rail('dark', 0, top - .64, w, .92, .54, 'xXyYZ');
  rail(style.frame, 0, top - .11, w, .39, .76, 'xXyYZ');
  panel(style.trim, 0, top - .12, w, .16, .79);
  // Open diagonal braces under the overhang, repeated on each door bay.
  for (let i = 0; i < bays; i++) {
    const centre = w * (i + .5) / bays, step = w / bays * .065;
    for (const sign of [-1, 1]) {
      web('metal', centre + sign * 2.4 * step, top - .61, centre + sign * 3.4 * step, top - .14, .14, .59);
      panel('lamp', centre + sign * 2.4 * step - .52, top - .52, 1.04, .22, .63);
    }
  }
  const riseAt = top + rise * .21, size = band * .74;
  const badge = Math.min(w * .21, 1.65 * band);
  panel('navy', 1, riseAt, badge, band, .14);
  panel('ivory', 1 + badge * .1, riseAt, badge * .9, band, .19);
  bayNumber(wall, 1 + badge * .55 - .71 * size, riseAt + .13 * band, size, Math.floor(b.label / 10) % 10, 'lamp');
  bayNumber(wall, 1 + badge * .55 + .10 * size, riseAt + .13 * band, size, b.label % 10, 'lamp');
  if (b.sequence % 3 === 0) {
    for (let i = 0; i < 3; ++i) {
      const a = w - 1.45 - i * .38 * band - band * .28;
      web(i === 0 ? 'navy' : style.trim, a, riseAt + .07, a + band * .28, riseAt + band - .07, .20 * band, .15);
    }
  } else {
    const x = w - badge - .8;
    panel('dark', x, riseAt, badge, band, .12);
    for (let i = 1; i < 5; ++i) panel('metal', x, riseAt + i * band / 5, badge, .13, .19);
  }
}

function panes(wall, x, y, width, height, depth, seed) {
  const u = (seed % 6) / 6, v = u + Math.max(2, Math.round(width / 1.92)) / 6;
  wall.panel('fac_terminal', x, y, width, height, depth, [[u, .59], [v, .59], [v, .10], [u, .10]]);
}

function apronFront(wall, b, style) {
  const { width: w, panel, rail } = wall;
  const top = Math.min(.82 * b.height, b.height - 3);
  const jamb = clamp(w * .065, 1.3, 4.35), span = w - 2 * jamb;
  const bays = clamp(Math.round(w / 69), 1, 5);
  const leafCount = clamp(Math.round(span / (bays * 9)), 3, 6), step = span / (bays * leafCount);
  const y = top * style.stripe, strip = clamp(top * .11, .97, 2.4);
  const { trim, frame, door } = style;

  for (const x of [0, w - jamb]) {
    rail(frame, x, -5, jamb, top + 5, .34, 'xXZ');
    panel('dark', x, -5, jamb, 5.95, .39);
    panel(trim, x + .17 * jamb, top * .33, jamb * .24, .67 * top - .65, .39);
  }
  // Individual leaves overlap in depth. A dark gasket remains visible along
  // each return. Use a continuous region of ribbed sheet for the metal skins.
  panel('dark', jamb, -5, span, top + 4.90, .084);
  for (let k = 0; k < bays * leafCount; ++k) {
    const x = jamb + step * k, gap = k % leafCount === 0 ? .46 : .23;
    const z = .13 + (k % 2) * .085, left = x + gap / 2;
    const right = x + step - ((k + 1) % leafCount === 0 ? .23 : .115);
    const width = right - left, u = width / 9;
    panel(door, left, -5, width, top + 4.46, z, [[0, .98], [u, .98], [u, .21], [0, .21]]);
    panel('glass', left, y, width, strip, z + .04);
    // Smoked panes and pools of light, never one giant luminous door.
    if ((k + b.sequence) % 4 !== 0) panes(wall, left + .21, y + .12, width - .42, strip - .24, z + .075, k);
    if (k > 0) rail(k % leafCount ? 'metal' : 'white', x - gap * .36, -5, gap * .72, top + 4.43, .374, 'xXZ');
  }
  const entryBay = span > 29 ? 2.76 : 0;
  rail('metal', jamb + entryBay, .49, span - entryBay, .31, .41, 'YZ');
  panel(trim, jamb + entryBay, .80, span - entryBay, .19, .30);
  if (entryBay) entry(wall, jamb + .62, .06, 1.48, 3.07, .36, style);
  lintel(wall, b, style, top, bays);
}

function sideWall(wall, b, style, index, service) {
  const { width: w, panel, rail } = wall, h = b.height;
  const n = clamp(Math.round(w / 17), 2, 12), pitch = (w - 1.6) / n;
  const top = h * (b.cargo ? .67 : .63), glassH = clamp(h * .14, .74, 2.5);
  panel('glass', .58, top, w - 1.16, glassH, .081);
  rail(style.frame, .45, top - .22, w - .90, .25, .23, 'YZ');
  const seed = b.sequence + index;
  panes(wall, .79, top + .15, w - 1.58, glassH - .30, .13, seed);
  for (let k = 0; k <= n; ++k) {
    const x = .8 + pitch * k;
    rail(k === 0 || k === n ? 'white' : 'metal', x - .19, -2, .38, h + 1.83, .34, 'xXZ');
  }
  if (service && w > 19 && h > 6) {
    const x = .8 + pitch * (seed % 2 ? 1.46 : .46);
    entry(wall, x - .82, .04, 1.64, 2.60, .21, style);
  }
}

// The cargo depots use compact roller doors with individual surrounds and
// a shared shallow loading canopy instead of aircraft-height sliding leaves.
function loadingBays(wall, b, style) {
  const { width: w, panel, rail } = wall, h = b.height;
  const docks = clamp(Math.round((w - 6) / 7), 1, 9);
  const pitch = (w - 4) / docks, width = Math.min(4.25, .74 * pitch);
  const lintel = Math.min(h - .55, 5.2);
  if (lintel < 2.5) return;
  panel('concrete', 0, -5, w, lintel + 5, .09);
  for (let i = 0; i < docks; i++) {
    const x = 2 + pitch * (i + .5) - width / 2;
    rail('dark', x, -4, width, lintel + 3.7, .36, 'xXZ');
    panel('fac_hangar', x + .3, -.5, width - .6, lintel - .15, .41, [[0, 0], [0, .82], [1, .82], [1, 0]]);
    panel('navy', x + .19, .29, width - .38, .27, .46);
    if ((i + b.sequence) % 3 !== 0) panes(wall, x + .51, lintel - 1.52, width - 1.02, .55, .47, i);
    for (const edge of [x, x + width - .19]) panel('red', edge, .51, .19, .73, .44);
  }
  rail(style.frame, .86, lintel, w - 1.72, .32, .78, 'xXyYZ');
  panel(style.trim, .86, lintel, w - 1.72, .13, .82);
  if (h > 7) panes(wall, 1.8, h - 1.60, w - 3.6, 1.17, .12, b.sequence);
}

export function facade(part, b) {
  const style = finishes(b);
  const service = b.faces.filter(f => f !== b.front && f.clear).sort((a, b) => b.width - a.width)[0];
  for (const face of b.faces) {
    if (!face.clear) continue;
    const front = face === b.front, wall = wallPart(part, face);
    envelope(wall, b, front, style);
    if (face.width < 10) continue;
    if (front && b.cargo) loadingBays(wall, b, style);
    else if (front && b.height > 7) apronFront(wall, b, style);
    else if (b.cargo && face !== service) continue;
    else sideWall(wall, b, style, face.index, face === service);
  }
}
