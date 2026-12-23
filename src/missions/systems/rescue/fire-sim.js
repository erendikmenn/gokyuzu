// A forest fire's front, without a picture (Node-testable; view.js draws it). The front is a row of CELLS of CELL m
// along the slope; each has a place up the slope, an intensity 0..1 and what the water left. It climbs, spreads sideways,
// and shrinks where water falls.
//   Spread: a crown / surface fire in Turkish red pine on a gentle slope climbs some 0.1-0.4 m/s; 10 degrees of slope double
//   it (McArthur's rule), wind up the slope speeds it up (about a tenth of the wind is a crown fire's pace). The numbers
//   below sit in the calm half of that: a mission is five minutes.
//   Water: litres per m2 on the ground. Forest services ask 1.2-1.6 l/m2 (coverage 3-4 gal / 100 sq ft) for short-needle
//   conifers; KNOCK lets half of that put out nine tenths of what burns (tuned for the game: two or three good drops win).
// Coordinates: u along the front (to the right, looking up the slope), v up the slope, metres from the fire's origin.
import { clamp, dirOf, rng, KT } from '../../util.js';

export const CELLS = 48, CELL = 7;
const KNOCK = 0.21;          // l/m2 that leave 1/e of the intensity
const DEPTH = 7;             // m, half the depth of the flames behind the front line
const HALF = (CELLS * CELL) / 2;

/** o: { x, z, up (deg: the way up the slope), length (m of front at the start), groundAt, windFromDeg, windKt, seed } */
export function createFire(o) {
  const U = dirOf(o.up + 90), V = dirOf(o.up), ground = o.groundAt || (() => 0);
  const n = CELLS;
  const s = new Float32Array(n), v = new Float32Array(n), wet = new Float32Array(n), v0 = new Float32Array(n), rough = new Float32Array(n);
  const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
  let total0 = 1, slopeK = 1, windK = 0, t = 0, peak = 1, turn = 0;
  const feed = 0.6 + 0.1 * (o.windKt || 0) * KT;                          // the wind feeds the flames, whichever way it blows: 1 at 8 kt, twice that at 27 (estimate)

  const uOf = (i) => (i + 0.5) * CELL - HALF;
  const place = (i) => {
    const u = uOf(i), w = v[i];
    x[i] = o.x + U.dx * u + V.dx * w; z[i] = o.z + U.dz * u + V.dz * w; y[i] = ground(x[i], z[i]);
  };
  const wx = -Math.sin((o.windFromDeg || 0) * Math.PI / 180), wz = Math.cos((o.windFromDeg || 0) * Math.PI / 180);   // (the way it blows)

  const f = {
    n, s, v, v0, wet, x, y, z, U, V, get behind() { return o.behind; }, origin: { x: o.x, z: o.z }, cell: CELL, half: HALF,
    /** Share of the starting fire that burns now (1 = as it began). */
    get strength() { let a = 0; for (let i = 0; i < n; i++) a += s[i]; return a / total0; },
    get peak() { return peak; },
    get time() { return t; },
    wind: { x: wx, z: wz, speed: (o.windKt || 0) * KT },
    reset() {
      const r = rng(o.seed || 7);
      t = 0; total0 = 0;
      let a = 0;
      for (let i = 0; i < n; i++) {
        a += (r() - 0.5) * 3.2; a *= 0.86;                                // a wandering line, not a ruler
        const u = uOf(i), k = Math.abs(u) / (o.length / 2);
        v0[i] = v[i] = a + 9 * (1 - Math.min(1, k * k)) - 4;              // the middle is ahead: the head of the fire
        rough[i] = 0.75 + 0.5 * r();
        s[i] = k < 1 ? clamp((1 - k) * 6, 0.4, 1) * (0.88 + 0.12 * r()) : 0;
        wet[i] = 0; total0 += s[i];
        place(i);
      }
      const d = 40, up = (ground(o.x + V.dx * d, o.z + V.dz * d) - ground(o.x - V.dx * d, o.z - V.dz * d)) / (2 * d);
      slopeK = Math.exp(0.069 * clamp(Math.atan(up) * 57.3, -20, 30));
      windK = Math.max(0, (wx * V.dx + wz * V.dz) * (o.windKt || 0) * KT);
      peak = 1;
    },
    update(dt) {
      if (!(dt > 0)) return;
      t += dt;
      const climb = 0.045 * slopeK + 0.012 * windK;                       // m/s at full intensity
      for (let i = 0; i < n; i++) {
        if (wet[i] > 0) wet[i] = Math.max(0, wet[i] - dt / 180);
        const near = Math.max(i ? s[i - 1] : 0, i < n - 1 ? s[i + 1] : 0);
        if (s[i] > 0.02) {
          s[i] = clamp(s[i] + dt * s[i] * (1 - s[i]) * 0.003 * feed * rough[i] * (1 - Math.min(1, wet[i] * 1.6)), 0, 1);
          v[i] += climb * rough[i] * s[i] * dt;
          place(i);
        } else if (near > 0.7 && wet[i] < 0.12) {                          // the neighbour sets it alight: slowly, sideways
          s[i] += dt * 0.00035 * feed * near;
          if (s[i] > 0.02) { v[i] = Math.max(v[i], (i && s[i - 1] > 0.5 ? v[i - 1] : v[Math.min(n - 1, i + 1)]) - 6); place(i); }
        } else s[i] = 0;
      }
      peak = Math.max(peak, f.strength);
    },
    /** `k` cells a frame, burning or not, down onto the ground as it is now: it comes finer while the card is up and on the way
     *  there, and a flame is drawn between two cells. True when one of them moved. */
    settle(k) {
      let moved = false;
      for (; k > 0; k--) { const h = ground(x[turn], z[turn]); if (Math.abs(h - y[turn]) > 0.05) { y[turn] = h; moved = true; } turn = (turn + 1) % n; }
      return moved;
    },
    /** How much of the fire (share of the start) a drop with this footprint (water.js) would put out. */
    wouldDouse(foot) {
      let gone = 0;
      for (let i = 0; i < n; i++) {
        if (s[i] <= 0) continue;
        const w = foot.depth(x[i] - V.dx * DEPTH * 0.5, z[i] - V.dz * DEPTH * 0.5);
        if (w > 0.02) gone += s[i] * (1 - Math.exp(-w / KNOCK));
      }
      return gone / total0;
    },
    /** A packet of water comes down at (px, pz), spread sig: litres l. */
    splash(px, pz, sig, l) {
      const k = l / (6.2832 * sig * sig), lim = 12 * sig * sig;
      for (let i = 0; i < n; i++) {
        const ex = x[i] - V.dx * DEPTH * 0.5 - px, ez = z[i] - V.dz * DEPTH * 0.5 - pz, q = ex * ex + ez * ez;
        if (q > lim) continue;
        const w = k * Math.exp(-q / (2 * sig * sig));
        wet[i] = Math.min(1, wet[i] + w);
        if (s[i] > 0) { s[i] *= Math.exp(-w / KNOCK); if (s[i] < 0.08) s[i] = 0; }
      }
    },
    /** The rotor close over the flames fans them (the crews keep away: a slow, low pass makes the fire worse). */
    fan(px, pz, agl, gs, dt) {
      if (agl > 24 || gs > 14) return false;
      let hit = false;
      for (let i = 0; i < n; i++) if (s[i] > 0.05 && Math.abs(x[i] - px) < 16 && Math.abs(z[i] - pz) < 16) { s[i] = Math.min(1, s[i] + dt * 0.05); hit = true; }
      return hit;
    },
    /** The run line over the strongest `len` m that still burn: ends a (right, u large) and b, and the middle → out. */
    run(len, out) {
      const w = Math.max(1, Math.min(n, Math.round(len / CELL)));
      let sum = 0, best = -1, at = 0;
      for (let i = 0; i < n; i++) { sum += s[i]; if (i >= w) sum -= s[i - w]; if (i >= w - 1 && sum > best + 1e-6) { best = sum; at = i - w + 1; } }
      const i1 = at + w - 1, m = (at + i1) >> 1;
      let vm = 0, k = 0; for (let i = at; i <= i1; i++) if (s[i] > 0.02) { vm += v[i] * s[i]; k += s[i]; }
      vm = k > 0 ? vm / k : v[m];
      const put = (p, u) => { p.x = o.x + U.dx * u + V.dx * (vm - 3); p.z = o.z + U.dz * u + V.dz * (vm - 3); p.y = ground(p.x, p.z); return p; };
      put(out.a, uOf(i1) + CELL / 2); put(out.b, uOf(at) - CELL / 2); put(out.mid, (uOf(at) + uOf(i1)) / 2);
      out.share = best / total0;
      return out;
    },
    /** Is (px, pz) burnt ground, and how strongly 0..1 (behind the line where it burnt)? */
    burntAt(px, pz) {
      const dx = px - o.x, dz = pz - o.z, u = dx * U.dx + dz * U.dz, w = dx * V.dx + dz * V.dz, i = Math.floor((u + HALF) / CELL);
      if (i < 0 || i >= n) return 0;
      const past = v[i] - v0[i];
      if (past <= 0.05 && s[i] <= 0) return 0;
      const front = v[i] - w, back = w - (v0[i] - o.behind * (1 - (u / HALF) ** 2));
      return clamp(front / 5, 0, 1) * clamp(back / 9, 0, 1);
    },
  };
  o.behind = o.behind ?? 95;   // m already burnt down the slope when the run starts
  f.reset();
  return f;
}
