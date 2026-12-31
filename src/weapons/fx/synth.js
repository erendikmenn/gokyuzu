// The weapon sounds, made here from noise and arithmetic instead of recordings: samples(name, rate) → Float32Array, one channel,
// its highest value 1 (sound.js sets the levels). No DOM, no Web Audio: Node runs this file.
//
// What they follow:
//   motor     broad noise with one hump: a rocket's power peaks near f = 0.025 · speed / nozzle (Lubert, Gee, Tsutsumi, "Supersonic
//             jet noise from launch vehicles", JASA 2022): some 500 Hz for 0.12 m at 2,400 m/s; falling slowly to both sides, with the
//             sudden steep fronts that make it crackle
//   near      a blast is one steep front and a longer hollow behind it (Friedlander), then the roar of the cloud and the ground
//   far       at 1 km the event lasts about 0.25 s, at 4 km 0.35 to 0.4 s, and most of it lies under 500 Hz, at 4 km all of it under
//             1 kHz (Teague & Blake, AAS 2002); what follows is the echo from the land round about
//   cannon    six barrels, 6,000 rounds a minute: a hum of 100 Hz made of cracks
//   clunk     two hooks let go: a cartridge's thump and the ring of a heavy steel beam, soon damped
import { seeded } from './random.js';

const TAU = Math.PI * 2;
/** One-pole low-pass as a small object: y += k (x − y). */
const pole = (hz, rate) => 1 - Math.exp(-TAU * hz / rate);

/** The work is cut here every so many samples: whoever drives it may let the page breathe (slices()). */
const CUT = 4096, cut = (i) => i % CUT === CUT - 1;

/** Noise, its hump near `lo`..`hi` Hz. */
function* noise(n, rate, seed, lo, hi) {
  const r = seeded(seed), x = new Float32Array(n), a = pole(lo, rate), b = pole(hi, rate); let l = 0, h = 0, h2 = 0, p = 0;
  for (let i = -2000; i < n; i++) { const w = r() * 2 - 1; h += b * (w - h); h2 += b * (h - h2); l += a * (h2 - l); if (i >= 0) { x[i] = h2 - l; p += x[i] * x[i]; if (cut(i)) yield; } }
  yield; p = 1 / Math.sqrt(p / n || 1); for (let i = 0; i < n; i++) x[i] *= p;
  return x;
}
/** The last `over` samples go over into what came before the first: a loop without a seam. */
function closed(x, over) {
  const n = x.length - over, y = x.slice(0, n);
  for (let i = 0; i < over; i++) { const t = i / over * Math.PI / 2; y[i] = x[i] * Math.sin(t) + x[n + i] * Math.cos(t); }
  return y;
}
/**
 * What a loud sound does to itself on its way: the high parts run faster than the low ones and pile up into steep fronts (Burgers'
 * equation, first-order Godunov; 1 step moves the highest value by most of a sample). The loop runs into its own beginning.
 */
function* steepen(x, steps) {
  const n = x.length, F = new Float32Array(n + 1); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i])); const k = 0.9 / m / 2;
  for (let s = 0; s < steps; s++) {
    // earlier is toward 0: high values move that way
    for (let i = 0; i <= n; i++) { const l = x[i === n ? 0 : i], e = x[i === 0 ? n - 1 : i - 1], p = l > 0 ? l * l : 0, q = e < 0 ? e * e : 0; F[i] = p > q ? p : q; }
    for (let i = 0; i < n; i++) x[i] += k * (F[i + 1] - F[i]);
    yield;
  }
  return x;
}
/** No offset (it would click where a loop begins), highest value 1. */
function peak(x, loop) { let m = 0; if (loop) { for (let i = 0; i < x.length; i++) m += x[i]; m /= x.length; for (let i = 0; i < x.length; i++) x[i] -= m; m = 0; } for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m) for (let i = 0; i < x.length; i++) x[i] /= m; return x; }

const MADE = {
  *motor(rate) {
    const n = Math.round(rate * 2.4), over = Math.round(rate * 0.3), body = yield* noise(n, rate, 11, 160, 900), low = yield* noise(n, rate, 12, 40, 160), air = yield* noise(n, rate, 13, 1200, 5200), slow = yield* noise(n, rate, 14, 1, 7), x = new Float32Array(n);
    // the flow's own noise, uneven in strength, steepened: most of the time it sinks slowly and now and then it jumps, which is the crackle
    for (let i = 0; i < n; i++) { x[i] = body[i] * (1 + 0.22 * slow[i]) + low[i] * 0.6; if (cut(i)) yield; }
    const y = yield* steepen(closed(x, over), 12), hiss = closed(air, over);
    for (let i = 0; i < y.length; i++) { y[i] += hiss[i] * 0.05; y[i] = Math.tanh(y[i] * 0.3); if (cut(i)) yield; }
    return y;
  },
  *near(rate) {
    const n = Math.round(rate * 3.2), roar = yield* noise(n, rate, 21, 45, 620), rumble = yield* noise(n, rate, 22, 18, 95), grit = yield* noise(n, rate, 23, 900, 6500), x = new Float32Array(n);
    let d = 0; const k0 = 0.012;
    for (let i = 0; i < n; i++) {
      const t = i / rate, front = t < 0.09 ? (1 - t / k0) * Math.exp(-t / k0 * 0.75) : 0, bounce = t > 0.021 && t < 0.11 ? 0.55 * (1 - (t - 0.021) / 0.016) * Math.exp(-(t - 0.021) / 0.016) : 0;
      d += (0.6 * rumble[i] - d) * 0.5;
      x[i] = 3.4 * (front + bounce) + roar[i] * (1.0 * Math.exp(-t / 0.16) + 0.42 * Math.exp(-t / 0.75)) * Math.min(1, t / 0.004) + d * 1.5 * Math.exp(-t / 0.8) * Math.min(1, t / 0.02) + grit[i] * (0.8 * Math.exp(-t / 0.045) + 0.10 * Math.exp(-t / 0.5));
      x[i] = Math.tanh(x[i] * 0.8) * Math.min(1, (3.2 - t) / 0.4); if (cut(i)) yield;
    }
    return x;
  },
  *far(rate) {
    const n = Math.round(rate * 5), roar = yield* noise(n, rate, 31, 30, 240), rumble = yield* noise(n, rate, 32, 14, 70), x = new Float32Array(n), r = seeded(33);
    const back = Array.from({ length: 9 }, (_, i) => ({ at: 0.25 + i * 0.36 + r() * 0.3, a: 0.2 * Math.exp(-i * 0.62) * (0.6 + 0.7 * r()), w: 0.12 + 0.05 * i }));
    for (let i = 0; i < n; i++) {
      const t = i / rate; let e = t < 0.012 ? t / 0.012 : Math.exp(-(t - 0.012) / 0.13);
      for (const b of back) { const u = (t - b.at) / b.w; if (u > -3 && u < 6) e += b.a * (u < 0 ? Math.exp(-u * u) : Math.exp(-u * 0.6)); }
      x[i] = Math.tanh((1.5 * Math.sin(TAU * 34 * t) * Math.exp(-t / 0.07) + roar[i] * e * 1.1 + rumble[i] * e * 1.1) * 0.8) * Math.min(1, (5 - t) / 0.8); if (cut(i)) yield;
    }
    return x;
  },
  *cannon(rate) {
    // 320 rounds, 3.2 s, close the loop; no two alike, and the noise under them never the same: what comes back every 0.4 s is heard as a wheel
    const shots = 320, gap = rate / 100, n = Math.round(shots * gap), x = new Float32Array(n), hiss = yield* noise(n, rate, 41, 500, 4200), low = yield* noise(n, rate, 42, 70, 300), r = seeded(43);
    for (let s = 0; s < shots; s++) {
      const at = Math.round((s + (r() - 0.5) * 0.05) * gap), a = 0.8 + 0.4 * r(), T = 0.0011 * (0.9 + 0.2 * r()), len = Math.round(rate * 0.028);
      for (let i = 0; i < len; i++) { const t = i / rate, k = (((at + i) % n) + n) % n; x[k] += a * (2.2 * (1 - t / T) * Math.exp(-t / T * 0.7) + hiss[k] * 0.55 * Math.exp(-t / 0.0035) + low[k] * 1.2 * Math.exp(-t / 0.008) - 0.9 * Math.sin(TAU * 100 * t) * Math.exp(-t / 0.006)); }
      if (s % 4 === 3) yield;
    }
    for (let i = 0; i < n; i++) { x[i] = Math.tanh(x[i] * 0.7); if (cut(i)) yield; } return x;
  },
  *clunk(rate) {
    const n = Math.round(rate * 0.9), thump = yield* noise(n, rate, 51, 40, 260), hit = yield* noise(n, rate, 52, 700, 4200), x = new Float32Array(n);
    const rings = [[71, 1.0, 0.16], [118, 0.7, 0.13], [214, 0.5, 0.10], [387, 0.34, 0.075], [623, 0.22, 0.05], [1040, 0.14, 0.035], [1710, 0.09, 0.022]];
    for (let i = 0; i < n; i++) {
      const t = i / rate; let v = 0;
      for (const [at, a] of [[0, 1], [0.034, 0.62], [0.115, 0.28]]) {      // cartridge and first hook, second hook, the beam comes to rest
        const u = t - at; if (u <= 0) continue; const on = Math.min(1, u / 0.0012);
        for (const [hz, g, fall] of rings) v += a * g * Math.sin(TAU * hz * u) * Math.exp(-u / fall) * on;
        v += a * on * (thump[i] * 0.8 * Math.exp(-u / 0.05) + hit[i] * 0.5 * Math.exp(-u / 0.008));
      }
      x[i] = Math.tanh(v * 0.7) * Math.min(1, (0.9 - t) / 0.1); if (i % 256 === 255) yield;
    }
    return x;
  },
};
export const PIECES = Object.keys(MADE);
export const LOOPS = new Set(['motor', 'cannon']);
/** All at once (tools, tests). */
export function samples(name, rate = 48000) { const g = MADE[name](rate); let r; while (!(r = g.next()).done); return peak(r.value, LOOPS.has(name)); }
/** The same a few ms at a time, so that no frame waits for it. stop(): true ends it. */
export async function slices(name, rate, stop, ms = 2) {
  const g = MADE[name](rate); let r, t = performance.now();
  while (!(r = g.next()).done) if (performance.now() - t > ms) { await new Promise((f) => setTimeout(f, 0)); if (stop?.()) return new Float32Array(0); t = performance.now(); }
  await new Promise((f) => setTimeout(f, 0)); return peak(r.value, LOOPS.has(name));
}
