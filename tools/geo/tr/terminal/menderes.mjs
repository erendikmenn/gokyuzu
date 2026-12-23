// İzmir's two check-in halls face a continuous boarding gallery. The northern
// vault, domestic diamond lights, folded strip and transverse lobby are separate.
import { bays, canopy, edges, frontage, hall, mix, range, roof, sky } from './kit.mjs';
import { letters } from './letters.mjs';

function gallery(p) {
  // The folded ridge is visible along the entire apron, even in a low pass.
  for (let i = 0; i < 55; ++i) {
    const x = -419+i*15, z = -10.2;
    const a = [x, 22.64, z], b = [x+15, 22.64, z], c = [x+15, 22.64, 4.6], d = [x, 22.64, 4.6];
    const tip = [x+10.1, 26.3, -3.85];
    p.tri('ivory', tip, b, a);
    p.tri('white', tip, c, b);
    p.tri('grey', tip, d, c);
    p.tri('fac_terminal', tip, a, d, [[.1, .17], [.8, .56], [.1, .56]]);
    p.beam('ivory', a, tip, .42, .31, 'YzZ');
    p.quad('grey', a, b, [x+15, 20, z], [x, 20, z]);
    p.quad('grey', c, d, [x, 20, 4.6], [x+15, 20, 4.6]);
    // The second, lower row is made from small projecting roof lanterns.
    p.box('metal', [x+7.5, 21.34, -18.5], [14.4, 2.51, 5.2], 0, 'xXzZ');
    p.box('ivory', [x+7.5, 22.61, -18.5], [14.8, .23, 5.7], 0, 'xXYzZ');
    sky(p, [x+1, 22.81, -20.52], [x+14, 22.81, -20.52], [x+14, 22.81, -16.48], [x+1, 22.81, -16.48]);
    p.quad('lamp', [x+.54, 22.74, -21.44], [x+14.46, 22.74, -21.44],
      [x+14.46, 22.26, -21.44], [x+.54, 22.26, -21.44]);
  }
}

// A shallow barrel with exposed steel ribs, clerestories and glazed end walls.
function international(p) {
  const at = (x, t) => [x, 22.76+5.08*Math.sin(Math.PI*t), mix(5, 105.8, t)];
  for (let i = 0; i < 9; ++i) {
    const x = -319+i*20;
    for (let j = 0; j < 12; ++j) {
      const a = at(x, j/12), d = at(x, (j+1)/12);
      const b = at(x+20, j/12), c = at(x+20, (j+1)/12);
      if (j === 1 || j === 9) sky(p, a, b, c, d, true);
      else roof(p, j === 0 || j === 11 ? 'ivory' : 'roof_membrane', a, b, c, d);
      p.beam('white', a, d, .52, .32, 'YzZ');
      if (i === 8) p.beam('white', b, c, .58, .44, 'YzZ');
      if (i === 0 || i === 8) {
        const [u, v] = i ? [b, c] : [a, d];
        p.quad('fac_terminal', u, v, [v[0], 20, v[2]], [u[0], 20, u[2]], [[0, .12], [1, .12], [1, .58], [0, .58]]);
        p.box('ivory', [u[0], (u[1]+20)/2, u[2]], [.54, u[1]-20, .47], 0, 'xXzZ');
      }
    }
    p.quad('ivory', at(x, 1), at(x+20, 1), [x+20, 20, 105.8], [x, 20, 105.8]);
  }
}

function domestic(p) {
  // Diamond lights follow the gentle camber of the main span. Four elliptical
  // wells mark the positions of the flared structural supports.
  const height = u => 22.8+3.75*Math.sin(Math.PI*(u-10)/210);
  const at = (x, z, dy = 0) => [x, height(x)+dy, z];
  const wells = [[55, 32], [175, 32], [55, 78], [175, 78]];
  for (let i = 0; i < 14; ++i) {
    const x = 10+15*i;
    for (let j = 0; j < 7; ++j) {
      const z = 5.4+j*14.15;
      roof(p, 'roof_membrane', at(x, z), at(x+15, z), at(x+15, z+14.15), at(x, z+14.15));
      const u = x+7.5, v = z+7.08;
      if ((i+j)%3 === 0 || wells.some(([a, b]) => Math.hypot(a-u, b-v) < 16)) continue;
      const diamond = (r, dy) => [at(u-r, v, dy), at(u, v-r, dy), at(u+r, v, dy), at(u, v+r, dy)];
      roof(p, 'ivory', ...diamond(6.31, .12));
      sky(p, ...diamond(5.23, .22));
    }
    p.quad('white', at(x, 104.45), at(x+15, 104.45), [x+15, 20, 104.45], [x, 20, 104.45]);
    p.beam('ivory', at(x, 104.45), at(x+15, 104.45), .84, .7, 'yYzZ');
  }
  for (const x of [10, 220]) p.box('white', [x, 21.35, 54.9], [.58, 2.94, 99.1]);
  for (const [u, v] of wells) {
    const ring = range(16, i => at(u+11.7*Math.cos(i*Math.PI/8), v+8.6*Math.sin(i*Math.PI/8), .35));
    for (let i = 0; i < ring.length; ++i) {
      const a = ring[i], b = ring[(i+1)%16], tip = at(u, v, 1.87);
      p.tri(i%4 ? 'glass' : 'lamp', a, tip, b);
      p.beam('ivory', a, b, .59, .46, 'YzZ');
      p.beam('white', a, tip, .24, .27, 'Y');
    }
  }
}

function passage(ctx) {
  const { part, ring, mount } = hall(ctx, 'w1299560958', 76.43);
  for (let i = 0; i < 10; i++) {
    const x = -64+i*13.35;
    sky(part, [x, 22.56, -19], [x+11.8, 23.51, -19], [x+11.8, 23.51, 31], [x, 22.56, 31], true);
    roof(part, 'white', [x+11.8, 23.51, -19], [x+13.35, 22.56, -19], [x+13.35, 22.56, 31], [x+11.8, 23.51, 31]);
    for (const z of [-19, 31]) part.box('grey', [x+6.68, 21.45, z], [13.35, 3., .25], 0, 'zZY');
  }
  const w = frontage(part, ring[2], ring[3], 1);
  bays(w, { spacing: 11, top: 20.1 });
  canopy(w, 1, w.length-1, 9.7, 5.14, 8);
  mount();
}

function entrance(w) {
  // Project the arch over the glazing, returning to the columns at either side.
  const span = Math.min(112, w.length-3), mid = w.length/2;
  const arch = (i, t, dy = 0) => {
    const u = i/10-1;
    return w.point(mid+span*.5*u, 22.76-6.7*u*u+dy, t);
  };
  for (let i = 0; i < 20; ++i) {
    roof(w.part, 'white', arch(i, .26), arch(i, 7.9), arch(i+1, 7.9), arch(i+1, .26));
    w.part.quad('ivory', arch(i, 7.9), arch(i+1, 7.9), arch(i+1, 7.9, -.83), arch(i, 7.9, -.83));
    w.part.quad('lamp', arch(i, 7.74, -.83), arch(i+1, 7.74, -.83),
      arch(i+1, 7.74, -1.12), arch(i, 7.74, -1.12));
    w.part.beam('grey', arch(i, .15, -.49), arch(i, 7.75, -.49), .29, .58, 'yYzZ');
  }
  for (const i of [0, 2, 18, 20]) {
    const s = mid+span*(i/20-.5);
    const foot = w.point(s, -.6, 6.43);
    w.part.beam('ivory', foot, arch(i, 6.43), .69, .74);
    w.part.beam('metal', w.point(s, 10.12, 6.43), arch(i < 10 ? i+1 : i-1, 6.43), .37, .48);
  }
}

export function menderes(ctx) {
  const { part, ring, mount } = hall(ctx, 'w739787803', 76.43);
  gallery(part);
  domestic(part);
  international(part);
  edges(ring, 14, (a, b, side, length, i) => {
    if (i >= 9 && i <= 13) return; // internal junction with the transverse lobby
    const w = frontage(part, a, b, side);
    bays(w, { top: 20.48, sill: 8.28, spacing: 10.5, depth: 1.23 });
    if (i === 0) {
      letters(w, 'İZMİR ADNAN MENDERES', 14.21, 4.3, { out: 2.2 });
      for (let j = 0; j < 43; j++) {
        const x = (j+.5)*length/43;
        w.plane('glass', x-2.45, x+2.45, 18.04, 19.89, 1.03);
        w.plane('lamp', x-2.45, x+2.45, 19.48, 19.71, 1.11);
      }
    }
    if ([6, 7, 14, 15, 16].includes(i)) canopy(w, .24, length-.24, 8.92, 5.25, Math.ceil(length/17));
    if (i === 6 || i === 15) {
      entrance(w);
      letters(w, i === 6 ? 'İÇ HATLAR' : 'DIŞ HATLAR', 14.47, 3.73, { out: 2.07 });
    }
  });
  mount();
  passage(ctx);
}
