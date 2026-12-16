// Sabiha Gökçen. The original roof rises from the pier towards the entrance.
// Seven parallel arched bays cross that long barrel above the check-in hall.
import { bays, canopy, edges, frontage, hall, mix, roof, sky } from './kit.mjs';
import { letters } from './letters.mjs';

const fascia = 'saw_copper_light';
function base(v) {
  const t = (v+144)/221.6;
  return 18.24+32*t*(1-t);
}

function hallRoof(p) {
  const width = 275/7;
  for (let n = 0; n < 7; ++n) {
    const x = -146.6+width*n, edge = u => -80.5+(u+146.6)*3/275;
    const sheet = (i, j, dy = 0) => {
      const u = x+i*width/10, z = mix(edge(u), 52.8, j/6);
      return [u, base(z)+4.03*Math.sin(Math.PI*i/10)+dy, z];
    };
    for (let i = 0; i < 10; ++i) {
      for (let j = 0; j < 6; ++j) {
        const a = sheet(i, j), b = sheet(i+1, j), c = sheet(i+1, j+1), d = sheet(i, j+1);
        if ((i === 4 || i === 5) && j > 0 && j < 5) {
          sky(p, a, b, c, d);
          p.beam('white', a, b, .4, .33, 'YzZ');
        } else roof(p, i === 0 || i === 9 ? 'metal' : 'roof_membrane', a, b, c, d);
        if (i === 0 || i === 9) {
          const [s, t] = i ? [b, c] : [a, d];
          p.beam('ivory', s, t, .64, .44, 'YzZ');
        }
        if (i === 0 && n === 0 || i === 9 && n === 6) {
          const [s, t] = i ? [b, c] : [a, d];
          p.quad(fascia, s, t, [t[0], t[1]-1.13, t[2]], [s[0], s[1]-1.13, s[2]]);
        }
      }
      // The exposed wave continues out over the public doors. A lower
      // reflecting liner and a narrow light reveal follow the same curve.
      const edgePoint = (k, depth, dy) => {
        const [u, y, v] = sheet(k, 0);
        return [u, y+dy, v-depth];
      };
      const pair = (mat, depth, a, b) => p.quad(mat, edgePoint(i, depth, a), edgePoint(i+1, depth, a),
        edgePoint(i+1, depth, b), edgePoint(i, depth, b));
      roof(p, fascia, sheet(i, 0), sheet(i+1, 0), edgePoint(i+1, 9.5, 0), edgePoint(i, 9.5, 0));
      pair(fascia, 9.5, 0, -1.54);
      pair('ivory', 9.49, -1.54, -1.96);
      pair('lamp', 9.51, -1.96, -2.2);
      pair('fac_glass', .26, 0, -4.4);
      roof(p, 'grey', edgePoint(i, .26, -2.2), edgePoint(i+1, .26, -2.2),
        edgePoint(i+1, 9.5, -2.2), edgePoint(i, 9.5, -2.2));
      p.beam('white', edgePoint(i, .95, -2.31), edgePoint(i, 9.5, -2.31), .31, .44, 'yzZ');
      p.beam('ivory', edgePoint(i, 7.55, -3.22), edgePoint(i+1, 7.55, -3.22), .22, .21, 'YzZ');
      p.beam('grey', edgePoint(i, 7.55, i%2 ? -3.22 : -2.12),
        edgePoint(i+1, 7.55, i%2 ? -2.12 : -3.22), .17, .19, 'zZ');
      const a = sheet(i, 6), b = sheet(i+1, 6);
      p.quad('fac_terminal', a, b, sheet(i+1, 6, -4.37), sheet(i, 6, -4.37),
        [[0, .12], [.5, .12], [.5, .58], [0, .58]]);
      p.beam(fascia, a, b, .64, .68, 'yYzZ');
      if (i%2 === 0) p.beam('metal', a, sheet(i, 6, -4.55), .38, .38, 'yYzZ');
    }
    if (n === 0) p.box('ivory', [x, 10.35, edge(x)-7.58], [1.12, 24.7, 1.25]);
    const q = x+width;
    p.box('ivory', [q, 10.53, edge(q)-7.58], [1.12, 24.91, 1.25]);
    for (const side of [-1, 1]) {
      const foot = [q, 16., edge(q)-7.58];
      p.beam('white', foot, [q+side*4.2, base(edge(q))-1.36, edge(q)-7.58], .61, .66);
    }
  }
}

function pier(p) {
  for (let i = 0; i < 32; ++i) {
    const x = -341+i*20;
    const at = (u, z, dy = 0) => [u, base(z)+dy, z];
    roof(p, 'white', at(x, 54), at(x+20, 54), at(x+20, 75), at(x, 75));
    sky(p, at(x+1, 60, .52), at(x+19, 60, .52), at(x+19, 68, .52), at(x+1, 68, .52), i%2 === 0);
    p.beam('grey', at(x, 54), at(x, 75), .56, .46, 'YzZ');
    p.beam('white', at(x+10, 60, .66), at(x+10, 68, .66), .38, .34, 'YzZ');
  }
}

function oldHall(ctx) {
  const { part: p, ring, mount } = hall(ctx, 'w75842803', -28.059, 'terminal_ist_saw75842803');
  const lo = Math.min(...ring.map(q => q[0])), hi = Math.max(...ring.map(q => q[0]));
  for (let k = 0; k < 3; ++k) {
    const point = (u, v) => [mix(lo, hi, (k+u)/3), 12.14+20*u*(1-u), v];
    for (let i = 0; i < 14; ++i) {
      const a = point(i/14, -42.3), b = point((i+1)/14, -42.3);
      p.beam('ivory', a, b, .64, .76, 'yYzZ');
      const c = point((i+1)/14, -46.1), d = point(i/14, -46.1);
      roof(p, 'white', a, b, c, d);
      p.quad(fascia, c, d, [d[0], d[1]-1.18, d[2]], [c[0], c[1]-1.18, c[2]]);
      if (i === 6 || i === 7) sky(p, a, b, point((i+1)/14, 38), point(i/14, 38));
    }
  }
  edges(ring, 16, (a, b, side, length) => {
    const w = frontage(p, a, b, side);
    bays(w, { top: 11.96, sill: 5.74, spacing: 9, depth: .62 });
    if (length > 100) canopy(w, .32, length-.32, 5.04, 3.67, 14);
  });
  mount();
}

export function sabiha(ctx) {
  // The patinated curved eaves need a turquoise finish absent from the
  // shared greyscale swatches. Share one small opaque material across both halls.
  if (!ctx.gltf.materials.some(m => m.name === fascia)) ctx.gltf.materials.push({
    name: fascia, doubleSided: true, emissiveFactor: [.055, .34, .25],
    pbrMetallicRoughness: { baseColorFactor: [.055, .56, .47, 1], metallicFactor: .21, roughnessFactor: .46 },
  });
  const { part, ring, mount } = hall(ctx, 'w595327339', -27.726, 'terminal_ist_saw595327339');
  hallRoof(part);
  pier(part);
  edges(ring, 17, (a, b, side, length, i) => {
    const w = frontage(part, a, b, side);
    const land = i === 1 || i === 2;
    const top = land ? 20.3 : Math.min(base(a[1]), base(b[1]))-.29;
    bays(w, { top, sill: 7.06, spacing: 11.7, depth: 1.16, slim: !land && i < 15 });
    if (land) canopy(w, .44, length-.44, 8.29, 5.6, 8);
    if (i >= 15 && i <= 20) {
      w.plane(fascia, 0, length, top-1.26, top-.57, .66);
      w.plane('red', 0, length, 6.84, 7.02, 1.32);
    }
    if (i === 15) letters(w, 'SABİHA GÖKÇEN', 12.37, 3.7, { out: 2.12, x: 335 });
    if (i === 1) {
      letters(w, 'SABİHA', 12.37, 3.76, { out: 2.12, x: 58.66 });
      letters(w, 'GÖKÇEN', 12.37, 3.76, { out: 2.12, x: 97.95 });
    }
  });
  mount();
  oldHall(ctx);
}
