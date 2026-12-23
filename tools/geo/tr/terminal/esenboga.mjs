// The main hall follows the crescent of the terminal. A second, narrower
// roof sweeps past both ends over the boarding galleries.
import { bays, canopy, edges, frontage, hall, mix, range, roof, section, sky } from './kit.mjs';
import { letters } from './letters.mjs';

function gallery(p, ring) {
  const samples = range(54, i => {
    const x = mix(-296, 452, i/53), [a, b] = section(ring, x);
    const end = Math.min(a+31.5, b-.25);
    return [[x, 21.46, a-.74], [x, 22.5, a+4.4], [x, 23.02, mix(a, end, .5)],
      [x, 22.7, end-5.8], [x, 21.5, end]];
  });
  for (let i = 1; i < samples.length; ++i) {
    const a = samples[i-1], b = samples[i];
    for (let j = 0; j < 4; j++) {
      if (j === 1 || j === 2) sky(p, a[j], b[j], b[j+1], a[j+1], j === 2);
      else roof(p, 'ivory', a[j], b[j], b[j+1], a[j+1]);
    }
    for (const j of [0, 4]) {
      const u = a[j], v = b[j];
      p.quad('white', u, v, [v[0], 20, v[2]], [u[0], 20, u[2]]);
    }
    const above = ([x, y, z]) => [x, y+.09, z];
    for (let j = 1; j < 3; ++j) {
      const left = above(b[j]), right = above(b[j+1]);
      roof(p, 'white', left, right, [right[0]-.46, right[1], right[2]], [left[0]-.46, left[1], left[2]]);
    }
  }
}

function wave(p, ring) {
  // Transverse skylights follow the roof curvature, with a deeper white
  // return at each end. The upturned rim faces the public entrances.
  const cuts = [0, .09, .18, .33, .51, .69, .83, .94, 1];
  const heights = [22.12, 23.26, 24.64, 26.17, 26.53, 25.17, 23.42, 23.74, 25.34];
  const row = x => {
    const [front, back] = section(ring, x);
    return cuts.map((v, i) => [x, heights[i], mix(front+30.9, back+2.2, v)]);
  };
  const count = 24;
  for (let i = 0; i < count; i++) {
    const start = mix(-55, 324, i/count), end = mix(-55, 324, (i+1)/count);
    const bands = [start, start+1.62, end-1.62, end].map(row);
    for (let j = 0; j < 3; ++j) {
      const a = bands[j], b = bands[j+1];
      for (let k = 0; k < cuts.length-1; ++k) {
        if (j === 1 && k >= 2 && k < 6)
          sky(p, a[k], b[k], b[k+1], a[k+1], k === 2 || k === 5);
        else roof(p, 'ivory', a[k], b[k], b[k+1], a[k+1]);
      }
      for (const k of [0, cuts.length-1]) {
        const [ax, ay, az] = a[k], [bx, by, bz] = b[k];
        p.quad('white', a[k], b[k], [bx, by-1.47, bz], [ax, ay-1.47, az]);
        p.quad('glass', [ax, ay-1.47, az], [bx, by-1.47, bz], [bx, 20, bz], [ax, 20, az]);
      }
    }
    for (const k of [4, 6]) p.beam('metal', bands[0][k], bands[3][k], .24, .34, 'YzZ');
    if (i === 0 || i === count-1) {
      const edge = bands[i === 0 ? 0 : 3];
      for (let j = 1; j < edge.length; j++) {
        const a = edge[j-1], b = edge[j];
        p.quad('lamp', a, b, [b[0], 20, b[2]], [a[0], 20, a[2]]);
        p.beam('ivory', a, b, .6, 1.28, 'yYzZ');
        p.box('grey', [a[0], 21.5, a[2]], [.42, 3.2, .43], 0, 'xXzZ');
      }
    }
  }
}

export function esenboga(ctx) {
  const { part, ring, mount } = hall(ctx, 'w68560146', -30.466);
  gallery(part, ring);
  wave(part, ring);
  edges(ring, 16, (a, b, side, length, i) => {
    const w = frontage(part, a, b, side);
    bays(w, { top: 20.3, spacing: 10.5, depth: 1.32, colour: 'ivory' });
    if (i < 9) {
      canopy(w, .18, length-.18, 9.12, 5.4, Math.ceil(length/18));
      w.plane('lamp', 0, length, 18.31, 18.67, 1.5);
    }
    if (i === 33 || i === 4) letters(w, 'ESENBOĞA', 15.45, 3.97, { out: 2.34 });
    if (i === 29) letters(w, 'ANKARA', 15.45, 3.97, { out: 2.34 });
  });
  mount();
}
