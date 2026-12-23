// The old international terminal has a steel-and-glass roof on a 24 m grid.
// The fixed boarding fingers are part of its outline. LTBA has no movable
// bridge records in the game, so no new arms extend onto the vacant stands.
import { bays, canopy, edges, frontage, hall, ribbon, roof, sky } from './kit.mjs';
import { letters } from './letters.mjs';

function inside(poly, x, z) {
  let a = poly.at(-1), hit = false;
  for (const b of poly) {
    if ((a[1] > z) !== (b[1] > z) && x < a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1])) hit = !hit;
    a = b;
  }
  return hit;
}

function pyramids(p, ring) {
  const cells = new Map();
  for (let x = -258; x < 175; x += 24) {
    for (let z = -132; z < 42; z += 24) {
      const contour = (size, y) => [[x-size, y, z-size], [x+size, y, z-size], [x+size, y, z+size], [x-size, y, z+size]];
      const base = contour(12, 21.37);
      if (!base.every(([u, , v]) => inside(ring, u, v))) continue;
      cells.set(x+','+z, { x, z, base });
      const tip = contour(5.62, 24.58);
      for (let i = 0; i < 4; i++) {
        const k = (i+1)%4;
        roof(p, i%2 ? 'white' : 'roof_membrane', base[i], base[k], tip[k], tip[i]);
      }
      sky(p, ...tip);
      p.beam('ivory', tip[0], tip[2], .39, .25, 'YzZ');
      p.beam('ivory', tip[1], tip[3], .39, .25, 'YzZ');
    }
  }
  for (const { x, z, base } of cells.values()) {
    const neighbours = [[x, z-24], [x+24, z], [x, z+24], [x-24, z]];
    for (const [i, cell] of neighbours.entries()) {
      if (cells.has(cell.join(','))) continue;
      const a = base[i], b = base[(i+1)%4];
      p.quad('grey', a, b, [b[0], 20, b[2]], [a[0], 20, a[2]]);
    }
  }
  // Linear roof monitor on the eastern gallery.
  for (let i = 0; i < 14; ++i) {
    const x = 428+18.4*i;
    p.box('grey', [x+9.2, 21.4, 3], [18.18, 2.8, 15.8], 0, 'xXzZ');
    sky(p, [x, 22.82, -4.9], [x+18.4, 22.82, -4.9], [x+18.4, 22.82, 10.9], [x, 22.82, 10.9], true);
    p.box('white', [x, 22.89, 3], [.82, .28, 16.2]);
  }
}

function screen(w) {
  // The dark upper curtain projects beyond the lower cladding. Alternating
  // braces taper towards the apron-level gallery.
  const { part, length, point } = w;
  const n = Math.max(2, Math.round(length/8)), pitch = length/n;
  for (let i = 0; i < n; i++) {
    const a = i*pitch, b = a+pitch;
    part.quad('fac_glass', point(a, 8.44, .83), point(b, 8.44, .83),
      point(b, 18.87, 2.22), point(a, 18.87, 2.22), [[0, 2], [1.5, 2], [1.5, 0], [0, 0]]);
    part.beam('white', point(a, 8.44, .89), point(a, 18.87, 2.36), .36, .37, 'yYzZ');
    if (i%2 === 0) part.beam('grey', point(a, 8.44, .9), point(b, 18.87, 2.36), .27, .22, 'yYzZ');
  }
  ribbon(w, 18.83, .7, 3.28, 'ivory');
  ribbon(w, 8.01, .42, 1.24, 'white');
  w.plane('lamp', .28, length-.28, 19.54, 19.72, 3.18);
}

function domestic(ctx) {
  const { part, ring, mount } = hall(ctx, 'w288197552', -57.127);
  edges(ring, 12, (a, b, side, length, i) => {
    const w = frontage(part, a, b, side);
    bays(w, { top: 15.46, sill: 5.7, depth: 1.04, spacing: 9.5 });
    if (length > 32) {
      ribbon(w, 12.91, .34, 1.69, 'metal');
      for (let s = 5; s < length; s += 11) {
        w.block('grey', s, 16.44, -4.6, 7.2, 2.59, 4.2, 'xXzZ');
        w.block('ivory', s, 17.8, -4.6, 7.41, .14, 4.53);
        w.block('dark', s, 17.93, -4.6, 5.94, .09, 2.23, 'Y');
      }
    }
    if (i === 57) {
      canopy(w, 0, length, 5.17, 4.6, 6);
      letters(w, 'İÇ HATLAR', 10.23, 2.95, { out: 2.1 });
    }
  });
  mount();
}

export function ataturk(ctx) {
  const { part, ring, mount } = hall(ctx, 'r7400912', -12.034);
  pyramids(part, ring);
  edges(ring, 4.5, (a, b, side, length, i) => {
    const w = frontage(part, a, b, side);
    if (length >= 18) {
      bays(w, { top: 20.38, sill: 8.04, spacing: 12.1, depth: 1.21, slim: i > 34 && i < 85 });
      if (i >= 217 && i <= 278 || i === 95 || i === 96) screen(w);
      if (i === 95 || i === 96) canopy(w, .2, length-.2, 8.34, 6.39, Math.ceil(length/20));
      if (i === 95) letters(w, 'İSTANBUL ATATÜRK', 14.64, 3.87, { out: 3.61 });
      if (i === 251 || i === 259) letters(w, i === 251 ? 'İSTANBUL' : 'ATATÜRK', 14.64, 3.97, { out: 3.61 });
    } else if (Math.max(a[1], b[1]) > 42) {
      // Glazed galleries on the narrow finger ends, within their surveyed bays.
      ribbon(w, 20.4, .98, 1.17, 'white');
      w.plane('glass', 0, length, 7.3, 8.7, .29);
      w.plane('lamp', .26, length-.26, 7.8, 8.17, .36);
    }
  });
  mount();
  domestic(ctx);
}
