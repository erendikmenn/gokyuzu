// The heart a pilot draws with the display smoke: its line in the sky, and how well a flown line matches it. Pure numbers
// (no DOM, no three.js; tests/missions-tr-anma.test.mjs).
//
// One unbroken line, as a single aircraft can fly it: from the point below up the left side, right round the left lobe,
// a left turn through the notch, right round the right lobe and down to where it began. The turns are ones an old fighter
// holds without losing its speed: at 230 kt the lobes (R) and the notch (Rn) take 49° of bank and 1.5 g.
import { DEG } from '../../util.js';

export const HEART = { R: 1250, Rn: 1250, side: 40, notch: 56 };   // turn radii (m); the sides' and the notch's angle to the axis (deg)

/**
 * The line as points { x, y } in metres, y along the axis from the point to the notch, the middle at (0, 0), in the
 * order it is flown; with { len, w, h }: its length, width and height.
 */
export function heartLine({ R, Rn, side, notch } = HEART, step = 25) {
  const a = side * DEG, n = notch * DEG;
  const L = (R * (Math.cos(a) + Math.sin(n)) + Rn * Math.sin(n)) / Math.sin(a);   // (so that the notch comes to lie on the axis)
  const legs = [[L, 0], [R * (a + Math.PI / 2 + n), 1 / R], [Rn * 2 * n, -1 / Rn], [R * (a + Math.PI / 2 + n), 1 / R], [L, 0]];
  const pts = [];
  let x = 0, y = 0, h = -a, s = 0;
  for (const [len, k] of legs) {
    const m = Math.max(1, Math.round(len / step)), d = len / m;
    for (let i = 0; i < m; i++) {
      pts.push({ x, y, h, s, k });
      const c = h + k * d / 2;
      x += Math.sin(c) * d; y += Math.cos(c) * d; h += k * d; s += d;
    }
  }
  pts.push({ x: 0, y: 0, h, s, k: 0 });
  let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  for (const p of pts) p.y -= y1 / 2;
  return { pts, len: s, w: x1 - x0, h: y1 };
}

const N = 96;
/** n points at equal distances along a line: a flat list x, y, x, y … */
export function resample(line, count, n = N) {
  const out = new Float64Array(n * 2);
  let len = 0;
  for (let i = 1; i < count; i++) len += Math.hypot(line[2 * i] - line[2 * i - 2], line[2 * i + 1] - line[2 * i - 1]);
  let i = 1, at = 0, seg = count > 1 ? Math.hypot(line[2] - line[0], line[3] - line[1]) : 0;
  for (let k = 0; k < n; k++) {
    const want = len * k / (n - 1);
    while (i < count - 1 && at + seg < want) { at += seg; i++; seg = Math.hypot(line[2 * i] - line[2 * i - 2], line[2 * i + 1] - line[2 * i - 1]); }
    const f = seg > 0 ? Math.min(1, (want - at) / seg) : 0;
    out[2 * k] = line[2 * i - 2] + (line[2 * i] - line[2 * i - 2]) * f;
    out[2 * k + 1] = line[2 * i - 1] + (line[2 * i + 1] - line[2 * i - 1]) * f;
  }
  return { pts: out, len };
}

/**
 * How much a flown line looks like the heart. Where it lies, how large it is and how it is turned do not matter: it is laid
 * over the ideal one as well as it goes, and what is left of the distance counts, as a share of the heart's size.
 * flown: flat x, y list (the same axes as heartLine), count points → { shape 0..1, off m, close 0..1, gap m, size }
 */
export function judge(flown, count, ideal) {
  if (count < 8) return { shape: 0, off: Infinity, close: 0, gap: Infinity, size: 0 };
  const I = ideal.flat || (ideal.flat = resample(ideal.pts.flatMap((p) => [p.x, p.y]), ideal.pts.length).pts);
  const { pts: F } = resample(flown, count), n = N;
  const mean = (a, o) => { let s = 0; for (let i = o; i < a.length; i += 2) s += a[i]; return s / n; };
  const ix = mean(I, 0), iy = mean(I, 1), fx = mean(F, 0), fy = mean(F, 1);
  let c = 0, s = 0, ff = 0, ii = 0;
  for (let i = 0; i < n; i++) {
    const a = I[2 * i] - ix, b = I[2 * i + 1] - iy, p = F[2 * i] - fx, q = F[2 * i + 1] - fy;
    c += a * p + b * q; s += b * p - a * q; ff += p * p + q * q; ii += a * a + b * b;
  }
  const k = Math.hypot(c, s) / (ff || 1), t = Math.atan2(s, c), ct = Math.cos(t) * k, st = Math.sin(t) * k;   // the best turn and size
  let off = 0;
  for (let i = 0; i < n; i++) {
    const p = F[2 * i] - fx, q = F[2 * i + 1] - fy;
    off += Math.hypot(p * ct - q * st - (I[2 * i] - ix), p * st + q * ct - (I[2 * i + 1] - iy));
  }
  off /= n;
  const r = Math.sqrt(ii / n), gap = Math.hypot(flown[0] - flown[2 * count - 2], flown[1] - flown[2 * count - 1]) * k;
  const share = (v, good, bad) => Math.max(0, Math.min(1, (bad - v) / (bad - good)));
  return { shape: share(off / r, 0.03, 0.4), off, close: share(gap / r, 0.12, 0.6), gap, size: 1 / k };   // (a generous eye: a tenth off is still a fine heart)
}
