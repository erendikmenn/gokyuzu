// The terminals people know, each with its own architecture. Plans are the surveyed outlines of OpenStreetMap; shapes,
// colours and heights were read off photographs (sources: tools/geo/tr/AIRFIELDS.md), so heights are estimates.
// halls: building id → { build, bare }, where bare leaves the plain block out because the recipe makes the whole body.
// build(k): k = { p, ring, b, h, name, W(i), wall[i] = { length, role, reach } } in the kit's hall frame.
import { canopy, distance, mix, ribbon, section, sky } from './kit.mjs';
import { letters } from './letters.mjs';
import { alongU, alongV, arch, deck, fill, glaze, heightAt, hip, inset, lathe, mass, range, rect, strut, sweep, tube, uprights, wall } from './shapes.mjs';

const box = ring => { const u = ring.map(r => r[0]), v = ring.map(r => r[1]); return [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)]; };
const rnd = seed => () => (seed = (seed*1103515245+12345)%2147483648)/2147483648;
const say = (w, text, y, size, o = {}) => letters(w, text, y, size, { plate: false, face: 'lamp_sign', out: .5, span: w.length*.9, ...o });

/** Rows of roof lights inside a rectangle. */
function lights(p, [u0, u1, v0, v1], y, cols, rows, [w, d] = [5, 3.4], rim = 'white') {
  for (const i of range(cols)) for (const j of range(rows)) {
    const u = mix(u0, u1, (i+.5)/cols), v = mix(v0, v1, (j+.5)/rows);
    p.box(rim, [u, y+.4, v], [w, .8, d], 0, 'xXzZ');
    sky(p, [u-w/2, y+.81, v-d/2], [u+w/2, y+.81, v-d/2], [u+w/2, y+.81, v+d/2], [u-w/2, y+.81, v+d/2], (i+j)%2 === 0);
  }
}
/** Rows of solar panels, tilted a little. */
function solar(p, [u0, u1, v0, v1], y, pitch = 5) {
  for (let v = v0; v+3 < v1; v += pitch) p.quad('paint_navy', [u0, y+.35, v], [u1, y+.35, v], [u1, y+1, v+3], [u0, y+1, v+3]);
}
/** Entrance doors under a canopy. */
function entrance(w, s, n, step = 9) {
  for (const i of range(n)) {
    const x = s+(i-(n-1)/2)*step;
    if (x < 3 || x > w.length-3) continue;
    w.block('white', x, 1.8, .9, 5, 3.6, 1.2, 'xXYzZ');
    w.plane('glass', x-2.2, x+2.2, .1, 3.1, 1.54);
    w.plane('lamp', x-2.2, x+2.2, 3.2, 3.45, 1.54);
  }
}
const each = (k, min, fn) => k.wall.forEach((s, i) => { if (s.length >= min && s.reach) fn(k.W(i), s, i); });
const longest = (k, role) => k.wall.reduce((m, s, i) => s.role === role && (m < 0 || s.length > k.wall[m].length) ? i : m, -1);

// ---------------------------------------------------------------------------------------------- Kars: folded white shells
function kars({ p, ring, name }) {
  const lim = u => Math.max(-94.5, Math.min(149, u)), air = u => section(ring, lim(u))[1], land = u => section(ring, lim(u))[0];
  const folds = [[-98, .3, -98, .3], [-66, 12.5, -72, 10], [-34, 6.2, -46, 6], [8, 15.5, -2, 14], [46, 7.2, 38, 7], [84, 18.5, 62, 16], [122, 12.5, 112, 9], [153, .3, 147, .3]]
    .map(([u, y, s, z]) => {
      const A = [u, air(u)], L = [s, land(s)], l = distance(A, L), at = t => [mix(A[0], L[0], t), mix(y, z, t), mix(A[1], L[1], t)];
      return { A, L, y, z, front: at(-6/l), back: at(1+4/l) };
    });
  const low = ([u, y, v]) => [u, y-.8, v];
  for (let i = 1; i < folds.length; i++) {
    const a = folds[i-1], b = folds[i], up = i%2 === 1;
    const skin = (m, f) => { const q = [a.front, b.front, b.back, a.back].map(f), t = up ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]; for (const n of t) p.tri(m, ...n.map(j => q[j]), n.map(j => [q[j][0]/18, q[j][2]/18])); };
    skin('roof_white', x => x); skin('ivory', low);
    p.quad('white', low(a.front), low(b.front), b.front, a.front);
    p.quad('white', low(b.back), low(a.back), a.back, b.back);
    for (const [P, y, m] of [['A', 'y', 5], ['L', 'z', 7]]) {
      wall(p, 'fac_glass', a[P], b[P], -1, a[y]-.7, b[y]-.7);
      const n = Math.round(distance(a[P], b[P])/m), side = P === 'A' ? 1 : -1;
      for (let j = 0; j < n; j++) {
        const t = (j+.5)/n, u = mix(a[P][0], b[P][0], t), v = mix(a[P][1], b[P][1], t)+side*.35, h = mix(a[y], b[y], t)-.7;
        if (h > 2) p.box('white', [u, h/2, v], [.36, h, .36], 0, 'xXzZ');
      }
    }
  }
  for (const i of [2, 4]) for (const s of [-1, 1]) {            // branching columns under the valleys
    const { A, y } = folds[i];
    strut(p, 'ivory', [A[0], -1, A[1]+3], [A[0]+s*7, y+1.6, A[1]+4.5], 1, 1);
  }
  const v = air(8);
  p.box('dark', [8, 3.4, v+1.2], [52, .5, 2.4], 0);
  say(alongU(p, -26, 42, v+.8, 1), name, 6.2, 2, { face: 'lamp_yellow' });
  say(alongU(p, -28, 28, land(0)-.8, -1), name, 5.4, 1.7);
}

// --------------------------------------------------------------- Kayseri: a red tube along the apron under one slate arch
function kayseri({ p, name }) {
  const u0 = -188, u1 = 123, tubeP = [[11, 4.6], [11.6, 9.4], [9, 12.6], [2, 14.6], [-12, 15.2], [-24, 14.2], [-30, 11.8], [-32, 9]];
  sweep(p, 'roof_red', tubeP, u0, u1, { thick: .8, edge: 'paint_red', under: 'dark' });
  const slope = [[-31.6, 8.6], [-27.6, 4.6]];
  sweep(p, 'fac_glass', slope, u0+3, u1-3);
  sweep(p, 'paint_red', [[-32, 9], [-27.4, 4.4], [-26.4, 3.6]], u0, u0+3); sweep(p, 'paint_red', [[-32, 9], [-27.4, 4.4], [-26.4, 3.6]], u1-3, u1);
  p.box('paint_red', [(u0+u1)/2, 4, -27], [u1-u0, .9, 1.4], 0);
  p.quad('dark', [u0, 3.6, -27], [u1, 3.6, -27], [u1, 3.6, 11], [u0, 3.6, 11]);
  for (const [t, s] of [[u0+2.5, -1], [u1-2.5, 1]]) {           // glazed ends
    fill(p, 'fac_glass', inset(tubeP, .8), t, 4.4, { from: -30, to: 10.6 });
    fill(p, 'dark', [[-30, 8.6], [-26, 4.4]], t, 4.3);
    for (const v of [-20, -9, 2]) p.box('red', [t+s*.2, 9, v], [.3, 9.6, .35]);
  }
  const base = alongU(p, u0+3, u1-3, -24, -1), rear = alongU(p, u0+3, -142, 8, 1), rear2 = alongU(p, 70, u1-3, 6, 1);
  for (const w of [base, rear, rear2]) { w.plane('fac_terminal', 0, w.length, 0, 3.7, 0, [[0, 1], [w.length/18, 1], [w.length/18, .62], [0, .62]]); uprights(w, 'dark', 0, 3.7, { out: 1.4, pitch: 9, wide: .7, deep: .7 }); }
  for (const i of range(9)) { const u = mix(u0+14, u1-14, i/8); if (u < -146 || u > 74) { const y = 15.35; p.quad('glass', [u-7, y, -16], [u+7, y, -16], [u+7, y+.05, -9], [u-7, y+.05, -9]); } }
  for (const s of [-1, 1]) wall(p, 'ivory', [s < 0 ? -142 : 66, -20], [s < 0 ? -142 : 66, 8], -1, 4);
  // the hall
  const a = -144, b = 72, P = arch(-15, 73, 17.4, 6.4, 14), low = inset(P, 1.5);
  sweep(p, 'slate', P, a, b, { thick: 1.5, edge: 'slate', under: 'ivory', ribs: 9, rib: 'metal', wide: .6 });
  p.box('slate', [(a+b)/2, 16, -14.4], [b-a, 1.2, 1.4]); 
  const front = alongU(p, a+7, b-7, -12, -1);
  glaze(front, 14, 18.4, { pitch: 12, fin: 'dark' });
  say(front, name, 15.2, 1.9, { out: 1 });
  for (const [t, s] of [[a+7, -1], [b-7, 1]]) fill(p, 'fac_glass', low, t, 0, { from: -12, to: 61, step: 9, post: 'dark', out: s*.2 });
  const road = alongU(p, a+7, b-7, 61, 1);
  glaze(road, 0, 18.6, { pitch: 14, fin: 'ivory', deep: 1 });
  ribbon(road, 6.4, 1, 3, 'ivory');
  entrance(road, road.length/2, 8, 20);
  say(road, name, 12, 2.2, { out: 1.2 });
  for (const i of range(11)) { const u = mix(a+10, b-10, i/10); strut(p, 'ivory', [u, -1, 64], [u, 15.6, 71], 1, 1.6); }
}

// -------------------------------------------------------------------------- Kapadokya: a dark ribbon sweeping to the ground
function kapadokya({ p, name }) {
  const P = [[-49, 4.4], [-30, 6.5], [0, 9.8], [18, 11.8], [23, 12.2], [27, 11.8], [30.5, 10.3], [33, 7.6], [35.4, 3.6], [37.6, -.6]], low = inset(P, 1.5);
  sweep(p, 'slate', P, -24.5, 24.5, { lengthways: false, thick: 1.5, edge: 'metal_grey', under: 'metal_grey' });
  for (const s of [-1, 1]) {
    fill(p, 'fac_glass', low, s*20.6, -1, { lengthways: false, from: -47.5, to: 34 });
    for (let y = 1.4; y < 11; y += 1.05) {
      const u = low.filter(q => q[1] > y+.5).map(q => q[0]);
      if (u.length < 2) continue;
      const a = Math.max(-47, y < 3.4 ? -47 : (y-4.2)/.108-46), b = Math.max(...u)+.6, gap = s > 0 && y < 5.6 ? [-14, 10] : null;
      for (const [c, d] of gap ? [[a, gap[0]], [gap[1], b]] : [[a, b]]) if (d-c > 3) p.box('metal', [(c+d)/2, y, s*21.4], [d-c, .42, .5], 0, 'yYzZ');
    }
  }
  p.quad('fac_glass', [-47.5, -1, -20.6], [-47.5, -1, 20.6], [-47.5, 3.2, 20.6], [-47.5, 3.2, -20.6], [[0, 1], [7, 1], [7, 0], [0, 0]]);
  // tall block with leaning columns
  const T = [[6, 12.6], [28, 14.6], [40, 14.8], [49.5, 14.2]];
  for (const s of [-1, 1]) {
    fill(p, 'fac_glass', inset(T, .9), s*18.4, -1, { lengthways: false, from: 22, to: 46, step: 6, post: 'dark', out: s*.2 });
    for (const [a, b] of [[34, 43], [40, 34], [46, 42], [46.5, 48]]) strut(p, 'copper', [a, -1, s*22], [b, 13.6, s*21.4], .55, .75);
  }
  glaze(alongV(p, -18.4, 18.4, 46, 1), -1, 13.2, { pitch: 6, fin: 'dark' });
  sweep(p, 'slate', T, -23.5, 23.5, { lengthways: false, thick: .9, edge: 'metal_grey', under: 'metal_grey' });
  const Q = [[-19, 2.7], [-4, 4.6], [5, 5.6], [8.5, 5.3], [11, 4], [13.4, -.4]];                       // the small ribbon over the doors
  sweep(p, 'metal_grey', Q, 20.6, 28, { lengthways: false, thick: .7 });
  entrance(alongU(p, -14, 8, 20.8, 1), 11, 2, 9);
  for (const s of [-1, 1]) say(alongU(p, -8, 26, s*21.8, s), name, 6.7, 1.5, { span: 26 });
}
function kapadokyaOld({ p, ring, W, wall: sides, name }) {
  mass(p, ring, 8.4, { walls: 'ivory' });
  sides.forEach((s, i) => {
    const w = W(i);
    glaze(w, .3, 6.2);
    ribbon(w, 6.3, 2.3, 1.7, 'paint_blue');
    uprights(w, 'brick', -1, 6.3, { out: .1, pitch: 10.5, wide: 1.5, deep: 1.5 });
    if (s.length > 60) { say(w, name, 6.75, 1.25, { out: 1.75 }); entrance(w, s.length/2, 3, 12); }
  });
  lights(p, [-36, 36, -13, 13], 8.4, 6, 2);
}

// ----------------------------------------------------------------------------- Ordu-Giresun: a white frame round dark glass
function ordu({ p, ring, name }) {
  const h = 15, low = 9, u1 = 3, [a, , c, d] = box(ring);
  mass(p, [[a, c], [u1, c], [u1, 40], [-109, 40], [-109, 26], [-83, 26], [-83, 15], [a, 15]], h, { rim: 1 });
  mass(p, [[u1, c], [97, c], [97, -15], [119, -15], [119, 34], [93, 34], [93, 16], [83, 16], [83, 34], [9, 34], [9, 25], [u1, 25]], low, { rim: .6 });
  for (const i of range(7)) { const u = mix(a+9, u1-9, i/6); sweep(p, 'roof_white', arch(u-7.6, u+7.6, h+.6, 1.5, 6), c+2, 38, { lengthways: false, thick: .3, edge: 'white' }); }
  for (const [w, from, s] of [[alongU(p, -109, u1, 40, 1), 0, 1], [alongU(p, a, u1, c, -1), 0, -1]]) {
    const L = w.length, solid = 34, D = s > 0 ? 5 : 3;
    w.block('white', L/2, h+.2, D/2, L, 2.6, D, 'xXyYzZ');
    for (const x of [.8, L-.8]) w.block('white', x, h/2-1, D/2, 1.6, h+2, D, 'xXzZ');
    glaze(w, .2, h-1.1, { to: L-solid, pitch: 9, fin: 'dark' });
    glaze(w, .2, h-1.1, { from: L-solid });
    uprights(w, 'white', 0, h-1, { from: L-solid, to: L-1.6, pitch: 3.6, wide: 1.2, deep: D-.6, out: .3 });
    w.plane('lamp', 2, L-solid, h-1.2, h-1.05, D-.5);
    if (s > 0) entrance(w, 38, 4, 15);
    say(w, name, h-.5, 1.6, { out: D+.1, span: 70, face: 'lamp_blue' });
  }
  for (const w of [alongU(p, 9, 83, 34, 1), alongU(p, 93, 119, 34, 1), alongU(p, u1, 97, c, -1), alongV(p, -15, 34, 119, 1)]) {
    glaze(w, .3, low-1.2, { pitch: 7, fin: 'white' });
    ribbon(w, low-1, 1.5, 1.6, 'white');
  }
  lights(p, [12, 90, -20, 12], low, 6, 2);
}

// --------------------------------------------------- Rize-Artvin: stone below, timber lattice above, long red tiled roofs
function rize({ p, ring, name }) {
  const [u0, u1, v0, v1] = box(ring), cut = u0+76, H = [10.4, 12.2];
  const parts = [[u0, cut, v0+3, v1-3, H[0]], [cut, u1, v0, v1, H[1]]];
  parts.forEach(([a, b, c, d, h], n) => {
    mass(p, rect(a, b, c, d), h, { walls: 'stone_pale', rim: 0 });
    const { slope } = hip(p, [a, b, c, d], h+.5, n ? 7.4 : 6.2, { eave: 3.6, right: true, left: true });
    const m = (c+d)/2;
    for (const s of [-1, 1]) for (const i of range(n ? 9 : 3)) {        // glazed strips on both slopes
      const u = mix(a+(n ? 30 : 22), b-(n ? 30 : 22), (i+.5)/(n ? 9 : 3)), x = m+s*9, z = m+s*21, l = y => slope(y)+.14;
      p.quad('fac_terminal', [u-3.6, l(x), x], [u+3.6, l(x), x], [u+3.6, l(z), z], [u-3.6, l(z), z], [[0, .5], [1, .5], [1, .15], [0, .15]]);
    }
    for (const w of [alongU(p, a, b, d, 1), alongU(p, a, b, c, -1), ...(n ? [alongV(p, c, d, b, 1)] : [alongV(p, c, d, a, -1)])]) {
      const N = Math.max(2, Math.round(w.length/9.4)), step = w.length/N, land = w.point(0, 0, 1)[2] > d;
      w.plane('timber', 0, w.length, h-1.3, h+.4, .5);
      w.plane('stone', 0, w.length, 5.2, 5.9, .55);
      w.plane('stone', 0, w.length, h-2.1, h-1.3, .4);
      for (let i = 0; i < N; i++) {
        const s = i*step;
        w.block('stone', s+.9, h/2-.7, .5, 1.8, h+.6, 1, 'xXzZ');
        w.plane('glass', s+2.3, s+step-.5, .1, 4.4, .12);
        w.block('stone', s+step/2+.9, 4.8, .35, step-1.8, .7, .7, 'yYzZ');
        const bay = land || i%6 > 1 && i%6 < 4;                          // dark timber bays with small panes, wall between on the apron
        if (bay) {
          w.block('timber', s+step/2+.9, (5.9+h-2.1)/2, .45, step-2.6, h-8.2, .9, 'xXyzZ');
          w.plane('fac_office', s+2.7, s+step-.9, 6.3, h-2.5, .95, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        } else for (const t of [.38, .62, .86]) w.plane('glass', s+step*t-.7, s+step*t+.7, 6.6, h-2.8, .12);
      }
    }
  });
  const m = (cut+u1)/2, road = alongU(p, m-34, m+34, v1, 1), air = alongU(p, m-34, m+34, v0, -1);
  road.block('stone_pale', 34, 6.6, 5, 68, 1, 10, 'xXyYzZ');
  for (const i of range(6)) road.block('stone', 2+i*12.8, 2.8, 8.6, 1.8, 7.6, 1.8, 'xXzZ');
  entrance(road, 34, 4, 14);
  for (const w of [road, air]) { w.block('metal', 34, H[1]+1.5, 3.9, 62, .3, .3); say(w, name, H[1]+1.8, 2.4, { out: 4, span: 60 }); }
}

// ------------------------------------------------- Çukurova: one flat timber-edged roof on white tree columns, stone piers
function cukurova({ p, ring, name }) {
  const a = -103, b = 95, back = -116, h = 16.4;
  const striped = (w, y0, y1) => { const n = Math.round((y1-y0)/1.1); for (let i = 0; i < n; i++) w.plane(i%2 ? 'stone_dark' : 'stone_pale', 0, w.length, mix(y0, y1, i/n), mix(y0, y1, (i+1)/n), .06); };
  mass(p, rect(a, b, back, 6), h, { walls: 'stone_dark', rim: 0 });
  for (const w of [alongU(p, a, b, back, -1), alongV(p, back, 2, a, -1), alongV(p, back, 2, b, 1)]) striped(w, 0, h);
  const front = alongU(p, a, b, back, -1);
  for (const s of [.17, .5, .83]) { const x = s*front.length; glaze(front, .2, 6.4, { from: x-24, to: x+24, out: .5 }); front.block('timber', x, 7, 1.8, 50, 1.2, 3.6); entrance(front, x, 4, 11); }
  say(front, 'GİDEN YOLCU', 8.4, 1.5, { x: front.length*.5, span: 60, face: 'lamp_orange' });
  for (const w of [alongV(p, back, 2, a, -1), alongV(p, back, 2, b, 1)]) glaze(w, 7.4, 13, { from: 12, to: w.length-10, pitch: 8, fin: 'timber', out: .4 });
  // roof
  const u0 = a-9, u1 = b+9, v0 = back-32, v1 = 10, y = 18.6;
  p.box('timber', [(u0+u1)/2, y, (v0+v1)/2], [u1-u0, 1.7, v1-v0], 0, 'xXzZ');
  deck(p, 'roof_membrane', rect(u0, u1, v0, v1), y+.85); deck(p, 'ivory', rect(u0, u1, v0, v1), y-.85);
  const cols = range(6, i => mix(u0+16, u1-16, i/5));
  for (const u of cols) for (const v of [v0+11]) lathe(p, 'ivory', [[-1, 1.05], [8.6, 1.05], [11.6, 1.6], [14, 3], [15.9, 5.6], [17.2, 9.6]], { n: 10, at: [u, v] });
  for (const i of range(5)) { const u = (cols[i]+cols[i+1])/2; for (const f of [-1, 1]) { const Y = y+f*.9; p.quad('fac_terminal', [u-9, Y, v0+4], [u+9, Y, v0+4], [u+9, Y, v0+19], [u-9, Y, v0+19], [[0, .5], [2, .5], [2, .12], [0, .12]]); } }
  lights(p, [a+8, b-8, back+10, 0], y+.85, 9, 4, [8, 3]);
  // pier and the stone blocks of the bridges
  const pier = [-167, 206, 3, 37];
  mass(p, rect(...pier), 12.4, { walls: 'metal_grey', rim: .8 });
  for (const w of [alongU(p, pier[0], pier[1], pier[3], 1), alongU(p, pier[0], a, pier[2], -1), alongU(p, b, pier[1], pier[2], -1), alongV(p, 3, 37, pier[0], -1), alongV(p, 3, 37, pier[1], 1)]) {
    glaze(w, 4.8, 11.4, { pitch: 7.5, fin: 'metal' });
    ribbon(w, 11.5, 1.7, 1.8, 'ivory');
    w.plane('stone_grey', 0, w.length, 0, 4.6, .2);
  }
  solar(p, [pier[0]+8, pier[1]-8, 9, 33], 12.6, 6);
  const tips = ring.filter(r => r[1] > 60).map(r => r[0]).sort((x, y) => x-y), blocks = [];
  for (const u of tips) { const g = blocks.at(-1); if (g && u-g[0] < 20) g[1] = u; else blocks.push([u, u]); }
  blocks.forEach(([l, r], i) => {
    mass(p, rect(l, r, 37, 75), 8.8, { walls: 'stone_grey', rim: .7 });
    const w = alongU(p, l, r, 75, 1);
    w.block('paint_yellow', w.length/2, 10.6, -.6, 3, 2.4, .3);
    for (const [u, s] of [[l, -1], [r, 1]]) glaze(alongV(p, 40, 72, u, s), 4.6, 7.4, { out: .1 });
  });
  const air = alongU(p, a, b, 10, 1);
  p.box('metal', [(a+b)/2, 19.6, 10], [96, .3, .3]);
  say(air, name, 19.8, 3, { x: air.length/2, span: 94, face: 'lamp_orange' });
  p.box('metal', [(a+b)/2, 19.6, v0], [96, .3, .3]);
  say(alongU(p, a, b, v0, -1), name, 19.8, 3, { span: 94, face: 'lamp_orange' });
}

// ------------------------------------------------------------ Dalaman: a louvred roof on slim columns, detached over the glass
function dalaman(k) {
  const { p, ring, h, name } = k, [u0, u1, v0, v1] = box(ring), H = h+3.4, out = 9.5;
  deck(p, 'roof_metal', rect(u0+1, u1-1, v0+1, v1-1), H+.4); deck(p, 'metal_grey', rect(u0+1, u1-1, v0+1, v1-1), H);
  lights(p, [u0+12, u1-12, v0+12, v1-12], H+.4, 10, 4, [7, 4], 'metal');
  each(k, 40, (w, { length, role, reach }) => {
    glaze(w, 4.7, h-.5, { pitch: 7.8, fin: 'metal', deep: .5 });
    w.plane('concrete', 0, length, h-.6, h+.9, .4);
    ribbon(w, 3.9, .9, 1.1, 'concrete');
    w.plane('glass', 0, length, .2, 3.8, .12);
    uprights(w, 'concrete', -1, 3.9, { out: .2, pitch: 15.6, wide: 1, deep: 1 });
    if (role === 'air') { ribbon(w, 8.4, .8, 2.8, 'metal'); w.plane('fac_glass', 0, length, 5, 8.4, 2.7, [[0, 1], [length/6, 1], [length/6, .2], [0, .2]]); }
    const n = Math.round(length/2.6);
    for (let i = 0; i <= n; i++) w.block('metal', mix(.2, length-.2, i/n), H+.1, out/2, .22, .5, out, 'xXy');
    for (const t of [.6, out*.5, out]) w.block('metal', length/2, H, t, length+(t > 9 ? 2*out : 0), .7, .35, 'yYzZ');
    if (reach >= 9) for (let i = 0, m = Math.round(length/10); i <= m; i++) w.block('metal', mix(.3, length-.3, i/m), H/2-1, out-.6, .46, H+2, .46, 'xXzZ');
    if (role === 'land' && reach >= 4) entrance(w, length/2, 6, 18);
    if (role !== 'end' && name) say(w, name, h-4, 2.4, { out: role === 'air' ? 1.2 : 1, span: length*.4, plate: true });
  });
}
function dalamanLink(k) {
  each(k, 20, (w, { length }) => { glaze(w, 5, k.h-1.6, { pitch: 9, fin: 'concrete', deep: .9 }); w.plane('concrete', 0, length, k.h-1.5, k.h+.7, .4); ribbon(w, 4.2, .8, 1.1, 'concrete'); });
  const [u0, u1, v0, v1] = box(k.ring); lights(k.p, [u0+8, u1-60, Math.max(v0, -28)+4, v1-6], k.h, 5, 3, [6, 4], 'metal');
}

// --------------------------------------------------- Milas-Bodrum: yellow-banded domestic hall, stone and glass for the other
function bodrumDomestic(k) {
  const { p, h, ring, name } = k;
  each(k, 9, (w, { length, role }) => {
    ribbon(w, h-2.9, 3.4, 1.7, 'ivory');
    ribbon(w, h-4.2, 1.2, 1.3, 'paint_yellow');
    for (const y of [h-3.9, h-3.5]) w.plane('dark', 0, length, y, y+.08, 1.34);
    glaze(w, .3, h-4.3);
    if (length > 20) uprights(w, 'dark', -1, h-4.2, { out: .2, pitch: 9.4, wide: .8, deep: .9 });
    if (length > 50 && role !== 'end') { say(w, name, h-2.2, 1.8, { out: 1.8, span: length*.55, face: 'lamp_yellow' }); if (role === 'land') { canopy(w, 20, length-20, 5, 8, 10); entrance(w, length/2, 5, 20); } }
  });
  const [u0, u1, , v1] = box(ring); lights(p, [u0+8, u1-8, -30, v1-6], h, 9, 3);
}
function bodrumInternational(k) {
  const { p, h, W, wall: sides, name } = k;
  sides.forEach(({ length, role, reach }, i) => {
    const w = W(i);
    if (i >= 33 && i <= 35) {                                   // the box clad in local stone
      const n = Math.max(3, Math.round(length/14.5)), step = length/n;
      w.plane('stone_pale', 0, length, 0, h+.8, .3);
      for (let y = 1.6; y < h; y += 2.2) w.plane('stone', 0, length, y, y+.18, .34);
      for (let j = 0; j < n; j++) {
        const s = j*step, wide = j%3 === 1 ? step*.72 : step*.3;
        glaze(w, j%3 === 1 ? .2 : 7.6, h-3.4, { from: s+(step-wide)/2, to: s+(step+wide)/2, out: .38 });
        w.block('stone', s+(step-wide)/2-.4, (h-3.4)/2, .6, .7, h-3.4, 1.2, 'xXzZ'); w.block('stone', s+(step+wide)/2+.4, (h-3.4)/2, .6, .7, h-3.4, 1.2, 'xXzZ');
      }
      if (i === 34) { canopy(w, 22, length-22, 6.4, Math.min(11, Math.max(6, reach-1)), 12); entrance(w, length/2, 7, 22); say(w, name, h-2.9, 2.4, { out: 1, span: 120, face: 'lamp_blue' }); }
      return;
    }
    if (length < 7) return;
    glaze(w, 4.7, h-1.2, { pitch: length > 60 ? 8 : 6, fin: 'metal', deep: .5, wide: .28 });
    w.plane('stone_pale', 0, length, 0, 4.2, .2);
    ribbon(w, 4.1, .6, .9, 'metal');
    ribbon(w, h-1.1, 1.1, 2.2, 'ivory');
  });
  lights(p, [-92, 108, 16, 78], h, 6, 3, [12, 7]);
  solar(p, [-190, 185, -24, 6], h, 7);
  p.box('metal', [0, h+1, -29], [96, .3, .3]);
  say(alongU(p, -48, 48, -29, -1), name, h+1.2, 2.8, { span: 92 });
}

// ------------------------------------------------------------------ Trabzon: blue frame, white bands, a small dome by the sea
function trabzonDomestic(k) {
  const { p, h, ring, name } = k;
  each(k, 6, (w, { length }) => {
    glaze(w, .3, h-1.6);
    ribbon(w, h-1.5, 2, 1.5, 'paint_blue');
    ribbon(w, 5, .7, .9, 'paint_blue');
    uprights(w, 'paint_blue', -1, h-1.5, { out: .1, pitch: length > 20 ? 8.4 : length, wide: .8, deep: 1.2 });
    if (length > 30 && length < 60) say(w, 'İÇ HATLAR', h-1.05, 1.2, { out: 1.6 });
  });
  canopy(k.W(3), 2, k.wall[3].length-2, 4.6, 7, 4); entrance(k.W(3), k.wall[3].length/2, 3, 10);
  p.box('metal', [0, h+1, -28], [60, .3, .3]);
  say(alongU(p, -30, 30, -28, -1), name, h+1.2, 2.4, { span: 58 });
  lights(p, [box(ring)[0]+8, box(ring)[1]-8, -20, 22], h, 6, 3);
}
const trabzonBand = dome => k => {
  const { p, h, ring, name } = k, [u0, u1, v0, v1] = box(ring);
  each(k, 9, (w, { length, role }) => {
    ribbon(w, h-3.2, 3.7, 1.6, 'ivory');
    for (let s = 6; s < length-1; s += 6) w.plane('metal', s-.05, s+.05, h-3.1, h+.4, 1.64);
    glaze(w, .3, h-3.4, { pitch: 6.6, fin: 'white', deep: .4 });
    if (length > 80) { say(w, dome ? name : 'DIŞ HATLAR', h-2.4, 1.9, { out: 1.7, span: length*.6, face: 'lamp_blue' }); if (role === 'land') { canopy(w, length*.2, length*.8, 4.8, 7.5, 6); entrance(w, length/2, 4, 15); } }
  });
  if (dome) lathe(p, 'glass_cab', [[h, 9, 'white'], [h+1.4, 9, 'glass_cab'], [h+4.6, 8, 'glass_cab'], [h+7.2, 5.6, 'glass_cab'], [h+8.8, 2.6, 'white'], [h+9.3, 0]], { n: 18, at: [(u0+u1)/2, (v0+v1)/2] });
  lights(p, [u0+10, dome ? (u0+u1)/2-14 : u1-40, v0+4, dome ? v1-6 : 14], h, 4, 2);
  if (dome) lights(p, [(u0+u1)/2+14, u1-10, v0+4, v1-6], h, 4, 2);
};

// ------------------------------------------------------- Gaziantep: white upright stripes, a dark slab roof over the forecourt
function gaziantep(k) {
  const { p, h, W, wall: sides, name } = k, r = rnd(27);
  sides.forEach(({ length }, i) => {
    const w = W(i);
    glaze(w, .4, h-1.6);
    ribbon(w, h-1.7, 2.3, 1.2, 'ivory');
    for (let s = 0; s < length-1;) { const wide = Math.min(length-s, 1.2+r()*3.2); w.block('ivory', s+wide/2, (h-1.7)/2-.5, .5, wide, h-.7, 1, 'xXzZ'); s += wide+1.3+r()*1.7; }
  });
  const y = h+.5, a = -104, b = 100, c = 34, d = 68;
  p.box('metal_grey', [(a+b)/2, y, (c+d)/2], [b-a, 2, d-c]);
  for (const i of range(9)) { const u = mix(a+10, b-10, i/8); for (const s of [-1, 1]) strut(p, 'ivory', [u, -1, 63], [u+s*3.6, y-1, 64], 1, 1.2); }
  const road = W(4);
  ribbon(road, 6.4, .9, 7, 'ivory'); entrance(road, road.length/2, 7, 22);
  p.box('metal', [(a+b)/2, y+1.2, d-.6], [104, .3, .3]);
  say(alongU(p, a, b, d-.6, 1), name, y+1.5, 3, { span: 100 });
  p.box('metal', [70, h+1, -50], [92, .3, .3]);
  say(alongU(p, 20, 120, -50.4, -1), name, h+1.2, 2.6, { span: 88 });
  for (const [q, m, n] of [[[-60, 60, -8, 2], 10, 1], [[-6, 4, -38, 28], 1, 7]]) lights(p, q, h, m, n, [9, 6]);
  solar(p, [100, 220, -46, -30], h, 5);
}

// ----------------------------------------------------------------------------- Van: grey upper floor under a projecting roof
function van(k) {
  const { p, h, ring, name } = k;
  each(k, 9, (w, { length, role, reach }) => {
    w.plane('metal_grey', 0, length, 6.6, h, .3);
    glaze(w, 8.4, h-2.2, { out: .4, from: 1, to: length-1, pitch: 7.5, fin: 'metal' });
    w.plane('brick', 0, length, 0, 5.6, .25);
    if (length > 25) glaze(w, .3, 4.4, { from: 3, to: length-3, out: .35, pitch: 10, fin: 'brick', wide: 2, deep: .3 });
    ribbon(w, 5.6, 1, 1.4, 'ivory');
    w.plane('paint_blue', 0, length, 5.9, 6.25, 1.46);
    if (role === 'end' && length < 40) { ribbon(w, h-.2, .9, Math.min(1.5, reach), 'ivory'); return; }
    const out = Math.min(role === 'end' ? 2 : 6, Math.max(2, reach-1));
    w.block('ivory', length/2, h+.5, out/2-1, length+2, 1.1, out+2);
    for (let s = 6; s < length; s += 12.5) w.part.beam('metal', w.point(s, h-2.4, .4), w.point(s, h, out-.8), .3, .4, 'yYzZ');
    if (length > 60) say(w, name, h-1.8, 1.6, { out: .8, span: length*.5 });
    if (role === 'land' && length > 50) { canopy(w, 6, length-6, 4.8, Math.min(8, Math.max(4, reach-1)), 6); entrance(w, length/2, 3, 16); }
  });
  const [u0, u1] = box(ring); lights(p, [u0+12, u1-10, -18, 16], h, 9, 2);
}

// ------------------------------------------------------------------ Erzurum: silver tube along the eave, leaning red pylons
function erzurum(k) {
  const { p, h, ring, name } = k;
  each(k, 15, (w, { length, role }) => {
    w.plane('ivory', 0, length, 0, 6.2, .25);
    for (let s = 3; s < length; s += 3) w.plane('metal', s-.04, s+.04, 0, 6.2, .28);
    glaze(w, 6.4, h-1.6, { pitch: 6, fin: 'dark', wide: .2, deep: .3 });
    tube(w, 'metal_white', h-.2, 1.1, 1.7);
    if (length > 25 && role !== 'end') {
      for (const s of [1.2, length-1.2]) { const q = (x, y, t) => w.point(x, y, t); p.beam('brick', q(s, -1, 1.2), q(s, h+3.4, 3.6), 2.6, 3.4); }
      if (length > 60) { glaze(w, .2, 7, { from: length/2-22, to: length/2+22, out: .5, pitch: 5.5, fin: 'dark', wide: .2 }); if (role === 'land') { canopy(w, length/2-18, length/2+18, 4.6, 6.5, 4); entrance(w, length/2, 3, 11); } }
    }
  });
  const land = k.W(longest(k, 'land')), air = k.W(4);
  for (const w of [land, air]) if (w) say(w, name, h-5.4, 2.1, { out: 1, span: w.length*.62, face: 'lamp_red' });
  p.box('metal', [0, h+1.6, 30], [74, .3, .3]);
  say(alongU(p, -38, 38, 30, 1), name, h+1.9, 2.4, { span: 72, face: 'lamp_red' });
  const [u0, u1] = box(ring); lights(p, [u0+12, u1-12, -22, 24], h, 7, 3);
}

// -------------------------------------------------------------- Ercan: sunshade panels before the glass, a white open frame
function ercan(k) {
  const { p, h, ring, W, wall: sides, name } = k, r = rnd(2023), [u0, u1, v0, v1] = box(ring);
  sides.forEach(({ length }, i) => {
    const w = W(i), n = Math.round(length/3.3), rows = 5, top = h-.4;
    glaze(w, .3, top, { out: .3 });
    for (let j = 0; j < rows; j++) {
      const y0 = mix(4.6, top, j/rows), y1 = mix(4.6, top, (j+1)/rows);
      w.plane('dark', 0, length, y0-.14, y0+.14, .95);
      for (let a = 0; a < n;) {                                   // runs of panels; the gaps show the glass
        const m = Math.min(n-a, 1+Math.floor(r()*4)), open = r() < .36;
        if (!open) for (const [f, g] of [[.06, .32], [.38, .64], [.7, .95]]) w.plane('bronze', a*length/n+.1, (a+m)*length/n-.1, mix(y0, y1, f), mix(y0, y1, g), .85);
        a += m;
      }
    }
    ribbon(w, h-.4, 1.2, 1.2, 'ivory');
  });
  // open steel frame, rising to the corner over the forecourt
  const E = 3.2, C = [[u0-E, v1+E], [91+E, v1+E], [91+E, 2+E], [u1+E, 2+E], [u1+E, v0-E], [u0-E, v0-E]], rise = [7.6, 4.4, 3.6, 3.4, 3.4, 5.4];
  C.forEach((a, i) => {
    const j = (i+1)%C.length, b = C[j], l = distance(a, b), n = Math.max(1, Math.round(l/9)), at = t => [mix(a[0], b[0], t), h+mix(rise[i], rise[j], t), mix(a[1], b[1], t)];
    strut(p, 'white', at(0), at(1), .9, 1.1);
    const mid = ([x, , z]) => [x+Math.sign(-x)*E*(Math.abs(x) > 80 ? 1 : 0), h+.8, z+(Math.abs(b[1]-a[1]) < 1 ? -Math.sign(z)*E*1.6 : 0)];
    for (let q = 0; q < n; q++) { const t = (q+.5)/n; strut(p, 'white', mid(at(t)), at(t), .5, .6); }
  });
  const road = W(1);
  canopy(road, 30, road.length-30, 6.2, Math.min(11, Math.max(6, sides[1].reach-1)), 14);
  entrance(road, road.length/2, 8, 22);
  const s = alongU(p, -140, 84, v1+E, 1);
  say(s, name, h+1.3, 3.2, { x: 70, span: 120, out: .3, face: 'lamp_blue' });
  say(alongU(p, -140, 140, v0-E, -1), name, h+.9, 2.8, { span: 120, out: .3, face: 'lamp_blue' });
  lights(p, [u0+14, 80, -54, 56], h, 8, 5, [13, 6]);
}
function ercanOld(k) {
  const { p, h, ring, name } = k;
  each(k, 15, (w, { length, role }) => {
    w.plane('stone_pale', 0, length, 0, h+.6, .2);
    glaze(w, .3, h-4.4, { out: .3 });
    const n = Math.max(1, Math.round(length/19)), step = length/n;
    for (let i = 0; i <= n; i++) w.block('stone_pale', Math.min(length-1.3, Math.max(1.3, i*step)), h/2-.7, .9, 2.6, h+1.6, 1.8, 'xXzZ');
    w.block('stone_pale', length/2, h-2.2, .9, length, 3.6, 1.8, 'yYzZ');
    w.plane('dark', 0, length, h-4.5, h-4.1, 1.7);
    if (length > 100) { say(w, name, h-3.2, 2, { out: 1.9, span: length*.55, face: 'lamp_blue' }); if (role === 'land') { canopy(w, 20, length-20, 4.8, 7, 8); entrance(w, length/2, 5, 19); } }
  });
  const [u0, u1] = box(ring); lights(p, [u0+10, u1-14, -26, 26], h, 7, 3);
}

// ------------------------------------------------- Diyarbakır: arches along the apron, a white arched roof over leaning glass
function diyarbakir({ p, name }) {
  const u0 = -131, u1 = 177, B = [[-88, -1], [-90.6, 5], [-90, 9.6], [-86.6, 13.6], [-79, 16.4], [-69, 17.3], [-58, 16.2], [-48.6, 13.6]];
  sweep(p, 'metal_white', B, u0, u1, { thick: .9, edge: 'white', under: 'ivory', ribs: 26, rib: 'white', wide: .3 });
  for (const t of [u0+2, u1-2]) fill(p, 'fac_glass', inset(B, .8), t, -1, { step: 6, post: 'white', out: t < 0 ? -.2 : .2 });
  for (const [a, b] of [[u0, -91], [86, u1]]) { const w = alongU(p, a, b, -51, 1); w.plane('ivory', 0, w.length, -1, 13.4, 0); glaze(w, 5, 11, { pitch: 7, fin: 'white' }); }
  for (const i of range(7)) {                                   // the row of arches
    const c = mix(u0+22, u1-22, i/6), A = arch(c-15.5, c+15.5, 1.6, 12.6, 12), rim = A.map(([s, y]) => [s, y]);
    sweep(p, 'metal_white', rim, -94, -76, { lengthways: false, thick: .7, edge: 'white', under: 'ivory' });
    fill(p, 'fac_glass', inset(A, .6), -93, -1, { lengthways: false });
    for (const f of [-.6, -.3, 0, .3, .6]) strut(p, 'white', [c+f*8, 0, -93.3], [c+f*16.4, heightAt(A, c+f*16.4)-.6, -93.3], .3, .3);
    p.box('white', [c, 4.6, -93.3], [30, .5, .5]);
  }
  // the hall
  const a = -91, b = 86, R = arch(a-8, b+8, 17.2, 6.4, 14), low = inset(R, 1.3);
  sweep(p, 'roof_white', R, -58, 99, { lengthways: false, thick: 1.3, edge: 'white', under: 'ivory' });
  for (const [u, s] of [[a, -1], [b, 1]]) { const w = alongV(p, -50, 86, u, s); w.plane('ivory', 0, w.length, -1, heightAt(low, u), 0); glaze(w, 5, 14.6, { pitch: 8, fin: 'white' }); }
  const n = 22;                                                // forecourt glass leans outward, with fins across it
  for (let i = 0; i < n; i++) {
    const x = mix(a, b, i/n), z = mix(a, b, (i+1)/n), top = (heightAt(low, x)+heightAt(low, z))/2;
    p.quad('fac_glass', [x, -1, 85], [z, -1, 85], [z, heightAt(low, z), 91], [x, heightAt(low, x), 91], [[x/6, .2], [z/6, .2], [z/6, -top/4.2], [x/6, -top/4.2]]);
  }
  for (let y = 5.4; y < 21; y += 1.7) { const at = R.filter(q => q[1] > y+2).map(q => q[0]); if (at.length > 1) p.box('metal', [(Math.max(a, at[0])+Math.min(b, at.at(-1)))/2, y, 85.9+y*.27], [Math.min(b, at.at(-1))-Math.max(a, at[0]), .34, 1.1], 0, 'yYzZ'); }
  const road = alongU(p, a, b, 86.4, 1);
  canopy(road, 24, road.length-24, 5, 9, 9); entrance(road, road.length/2, 7, 18);
  p.box('metal', [0, 19.5, 99], [92, .3, .3]);
  say(alongU(p, -48, 48, 99, 1), name, 24.6, 3, { span: 92, out: -1 });
  say(alongU(p, -48, 48, -58.4, -1), name, 24.8, 2.8, { span: 92, out: -.8 });
  for (const v of [-20, 8, 36, 64]) for (const i of range(10)) { const u = mix(a+16, b-16, (i+.5)/10), y = s => heightAt(R, s)+.12; p.quad('fac_terminal', [u-5, y(u-5), v-4], [u+5, y(u+5), v-4], [u+5, y(u+5), v+4], [u-5, y(u-5), v+4], [[0, .5], [1, .5], [1, .15], [0, .15]]); }
}

// ---------------------------------------------------------- Antalya: white panels and fins, cones over the round gate halls
function cone(p, [u, v], r, h) {
  lathe(p, 'roof_white', [[h+.4, r*.97, 'ivory'], [h+1.6, r*.97, 'roof_white'], [h+6.4, r*.5, 'glass_cab'], [h+8.6, r*.5, 'ivory'], [h+9.2, r*.56, 'roof_white'], [h+12.6, r*.12, 'white'], [h+13, 0]], { n: 28, at: [u, v] });
}
const antalya = ({ cones = [], names = 2, sun = [], light = [] } = {}) => k => {
  const { p, h, name } = k;
  let said = 0;
  const order = k.wall.map((s, i) => i).filter(i => k.wall[i].length > 60 && k.wall[i].role !== 'end' && k.wall[i].reach >= 4).sort((a, b) => k.wall[b].length-k.wall[a].length).slice(0, names);
  each(k, 9, (w, { length, role, reach }, i) => {
    glaze(w, 5.2, h-2, { pitch: length > 20 ? 4.6 : length, fin: 'ivory', wide: .7, deep: .8 });
    w.plane('ivory', 0, length, h-2.1, h+.9, .5);
    for (let s = 4.6; s < length; s += 4.6) w.plane('metal', s-.05, s+.05, h-2, h+.8, .54);
    ribbon(w, h+.6, .5, 1.2, 'white');
    ribbon(w, 4.3, .9, 1.1, 'ivory');
    w.plane('dark', 0, length, .2, 4.2, .15);
    uprights(w, 'ivory', -1, 4.3, { out: .2, pitch: 9.2, wide: .9, deep: .7 });
    if (length > 45) for (const s of [2.6, length-2.6]) w.block('ivory', s, h/2+.2, .8, 5, h+2.4, 1.6, 'xXYzZ');
    if (role === 'land' && length > 28 && reach >= 9) {         // translucent awnings on white frames
      const d = Math.min(13, reach-1), n = Math.max(2, Math.round(length/11)), A = arch(1, d, 6.2, 2.4, 6);
      for (let j = 1; j < A.length; j++) w.part.quad('roof_white', w.point(2, A[j-1][1], A[j-1][0]), w.point(length-2, A[j-1][1], A[j-1][0]), w.point(length-2, A[j][1], A[j][0]), w.point(2, A[j][1], A[j][0]));
      for (let q = 0; q <= n; q++) { const s = mix(3, length-3, q/n); w.block('white', s, 2.6, d-.8, .5, 7.2, .5, 'xXzZ'); for (let j = 1; j < A.length; j++) strut(p, 'white', w.point(s, A[j-1][1]-.3, A[j-1][0]), w.point(s, A[j][1]-.3, A[j][0]), .25, .5); }
      if (length > 60) entrance(w, length/2, Math.round(length/22), 18);
    }
    if (order.includes(i) && said++ < names) { w.block('metal', length/2, h+1.7, .4, Math.min(length*.7, 78), .25, .25); say(w, name, h+1.9, 2.9, { span: Math.min(length*.7, 76), out: .5 }); }
  });
  for (const [c, r] of cones) cone(p, c, r, h);
  for (const q of sun) solar(p, q, h, 5.5);
  for (const [q, m, n] of light) lights(p, q, h, m, n, [7, 4]);
};

const bare = build => ({ build, bare: true }), over = build => ({ build });
export const RECIPES = {
  LTCF: { tower: { kind: 'striped' }, halls: { w562557079: bare(kars) } },
  LTAU: { title: 'KAYSERİ HAVALİMANI', halls: { w1339858755: bare(kayseri) } },
  LTAZ: { title: 'KAPADOKYA HAVALİMANI', tower: { kind: 'octagon' }, halls: { w1479625198: bare(kapadokya), w149845170: bare(kapadokyaOld) } },
  LTCB: { title: 'ORDU GİRESUN HAVALİMANI', tower: { kind: 'drum' }, halls: { w484258597: bare(ordu) } },
  LTFO: { title: 'RİZE ARTVİN HAVALİMANI', tower: { kind: 'tea' }, halls: { w1034570355: bare(rize) } },
  LTDB: { title: 'ÇUKUROVA HAVALİMANI', tower: { kind: 'tulip' }, halls: { r17918447: bare(cukurova) } },
  LTBS: { title: 'DALAMAN HAVALİMANI', halls: { w35845349: over(dalaman), w1075193595: over(dalaman), w1188315492: over(dalamanLink) } },
  LTFE: { title: 'MİLAS BODRUM HAVALİMANI', tower: { kind: 'striped', n: 8, bands: 7 }, halls: { w4986704: over(bodrumDomestic), r7313330: over(bodrumInternational) } },
  LTCG: { title: 'TRABZON HAVALİMANI', halls: { w135667545: over(trabzonDomestic), w135667546: over(trabzonBand(true)), w1265693785: over(trabzonBand(false)) } },
  LTAJ: { title: 'GAZİANTEP HAVALİMANI', tower: { kind: 'square' }, halls: { w1015223709: over(gaziantep) } },
  LTCI: { title: 'VAN FERİT MELEN HAVALİMANI', halls: { w130008378: over(van) } },
  LTCE: { title: 'ERZURUM HAVALİMANI', halls: { w383219170: over(erzurum) } },
  LCEN: { title: 'ERCAN HAVALİMANI', halls: { w624460625: over(ercan), w13289803: over(ercanOld) } },
  LTCC: { title: 'DİYARBAKIR HAVALİMANI', halls: { r8868381: bare(diyarbakir) } },
  LTAI: { title: 'ANTALYA HAVALİMANI', halls: {
    w118694333: over(antalya({ cones: [[[-38, 34], 46]], light: [[[-10, 40, -110, -60], 3, 3], [[70, 130, -20, 40], 3, 3]] })),
    w118694334: over(antalya({ cones: [[[-266, -203], 47]], sun: [[-280, -130, 14, 46], [50, 230, 26, 46]], light: [[[-110, 34, -46, 8], 7, 3], [[-172, -120, -320, -60], 2, 9]] })),
    w161891639: over(antalya({ light: [[[-160, 200, -28, 26], 14, 2]], sun: [[-300, -180, -36, -14]] })),
  } },
};
/** Buildings whose plain body stays out of the file because the recipe draws all of it. */
export const isBare = (icao, node) => {
  const r = RECIPES[icao];
  return !!r && (node === 'tower_generic' ? !!r.tower : Object.entries(r.halls).some(([id, x]) => x.bare && node === 'terminal_'+id));
};
