// Control towers with a shape of their own, measured from openly licensed photographs. Heights without a published
// figure are estimates from the picture. Origin on the ground under the shaft; `top` is the roof of the cab.
import { lathe, lattice, range, strut } from './shapes.mjs';

/** Glass cab leaning outward, its roof and the masts on it. */
function cab(p, y0, y1, r, { n = 12, floor = 'metal', roof = 'white', lean = 1.1, over = 1.24, turn = 0 } = {}) {
  lathe(p, 'glass_cab', [[y0, r], [y1-1, r*lean]], { n, turn });
  for (const i of range(n)) {
    const a = 2*Math.PI*(i+turn)/n, P = (q, y) => [q*Math.cos(a), y, q*Math.sin(a)];
    strut(p, 'dark', P(r*1.01, y0), P(r*lean*1.01, y1-1), .16);
  }
  lathe(p, floor, [[y0-.35, r*.4], [y0-.35, r*1.2], [y0, r*1.2], [y0, r*.4]], { n, turn });
  lathe(p, roof, [[y1-1, r*.5], [y1-1, r*over], [y1-.35, r*over], [y1, r*over*.86], [y1+.05, 0]], { n: Math.max(n, 16), turn });
  strut(p, 'red', [r*.3, y1, 0], [r*.3, y1+6, 0], .14);
  strut(p, 'metal', [-r*.3, y1, r*.2], [-r*.3, y1+3.4, r*.2], .12);
}

export const TOWERS = {
  // Rize-Artvin: a tea glass, white lattice round a slim core
  tea(p, { top }) {
    const k = top/36, r = [[0, 9.6], [3, 10.3], [7, 10.5], [11, 9.9], [15, 8.8], [19, 8.2], [23, 8.7], [26.5, 10], [29.5, 11]].map(([y, q]) => [y*k, q*k]);
    lathe(p, 'metal', r.map(([y, q]) => [y, q*.8]), { n: 14 });
    lattice(p, 'ivory', r, { n: 22, twist: 1.5, wide: .36*k });
    lathe(p, 'white', [[29.3*k, 8.8*k], [29.3*k, 11.2*k], [30*k, 11.2*k], [30*k, 6*k]], { n: 22 });
    cab(p, 30.6*k, top, 8*k, { roof: 'metal', over: 1.18 });
    lathe(p, 'metal', [[30*k, 7.8*k], [30.6*k, 8*k]], { n: 14 });
  },
  // Çukurova: fluted concrete opening like a tulip
  tulip(p, { top }) {
    const k = top/46, r = [[0, 5.2], [6, 4.7], [16, 4.5], [24, 4.9], [30, 6.2], [34.5, 8.4], [37, 10]].map(([y, q]) => [y*k, q*k]);
    lathe(p, 'concrete', r, { n: 12 });
    for (const i of range(6)) {
      const a = Math.PI*2*(i+.5)/6;
      for (let j = 1; j < r.length; j++) strut(p, 'white', [r[j-1][1]*1.03*Math.cos(a), r[j-1][0], r[j-1][1]*1.03*Math.sin(a)], [r[j][1]*1.03*Math.cos(a), r[j][0], r[j][1]*1.03*Math.sin(a)], .9*k, .5);
    }
    lathe(p, 'red', [[37*k, 10*k], [38.6*k, 10.2*k]], { n: 18 });
    cab(p, 38.9*k, top, 9.2*k, { n: 14, over: 1.22 });
  },
  // Kars, Milas-Bodrum: red and white bands, red cab
  striped(p, { top, r }, { n = 16, bands = 7 } = {}) {
    const c = top-7.4, q = r*.66, H = c-2.6, turn = n === 8 ? .5 : 0;
    lathe(p, 'ivory', [[-2, q, 'ivory'], ...range(bands, i => [H*(i+1)/(bands+1), q, i%2 ? 'ivory' : 'red']), [H, q, 'red'], [c, r*1.12]], { n, turn });
    cab(p, c, top, r, { n: 8, roof: 'red', floor: 'red', turn: .5 });
  },
  // Kapadokya: buff octagon, navy cab floor and roof
  octagon(p, { top, r }) {
    const c = top-6.6, q = r*.62;
    lathe(p, 'stone', [[-2, q, 'stone'], [c-5, q, 'paint_blue'], [c-2.4, r*1.08, 'paint_blue'], [c, r*.98]], { n: 8, turn: .5 });
    for (const i of range(4)) { const a = Math.PI*i/2; strut(p, 'brick', [q*.95*Math.cos(a), 0, q*.95*Math.sin(a)], [q*.95*Math.cos(a), c-5, q*.95*Math.sin(a)], .9, .5); }
    cab(p, c, top, r*.98, { n: 8, roof: 'paint_blue', floor: 'paint_blue', turn: .5 });
  },
  // Ordu-Giresun: dark metal cylinder with two widening drums
  drum(p, { top }) {
    const k = top/34;
    lathe(p, 'metal_grey', [[-2, 3.7, 'metal_grey'], [21.5, 3.7, 'metal_grey'], [23.5, 5.6, 'metal_grey'], [25, 5.7, 'glass_cab'], [26.4, 5.8, 'metal_grey'], [27.6, 6, 'metal_grey'], [27.6, 5.4]].map(([y, q, m]) => [y*k, q*k, m]), { n: 20 });
    cab(p, 28.4*k, top, 5.6*k, { n: 16, roof: 'metal_grey', floor: 'metal_grey', lean: 1.16, over: 1.32 });
  },
  // Gaziantep: white square shaft, box cab
  square(p, { top, r }) {
    const c = top-7, q = r*.78;
    p.box('ivory', [0, c/2-1, 0], [q*2, c+2, q*2], 0, 'xXyYzZ');
    for (const a of [0, 1, 2, 3]) { const s = a%2 ? -1 : 1, d = q+.06; p.box('glass', a < 2 ? [s*d, c*.5, 0] : [0, c*.5, s*d], a < 2 ? [.12, c*.72, 1.3] : [1.3, c*.72, .12], 0); }
    p.box('ivory', [0, c-1.4, 0], [q*2.7, 2.6, q*2.7]);
    cab(p, c, top, r*1.18, { n: 4, turn: .5, roof: 'ivory', over: 1.2, lean: 1.08 });
  },
};
