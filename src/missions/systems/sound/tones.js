// The mission's electronic sounds, made here instead of downloaded: the threat warning receiver, the infrared missile's
// seeker, the lock tones. samples(name, rate) → Float32Array, one channel, about −20 dB rms while it sounds; TONES[name].loop:
// it closes on itself. No DOM.
//
// Threat warning receiver (ALR-56M / ALR-69 as the F-16's weapon manual describes them; the tone frequencies: published
// measurements used by flight simulators):
//   a new emitter, or one that goes from search to track   3 bursts in 1.5 s: 3 kHz an aircraft's radar, 500 Hz one on the ground
//   the emitter that matters most                          its own pulses made audible: a chirp each time its beam sweeps over (search),
//                                                          a steady thin buzz (track), a higher, harder one (it guides a missile)
//   a missile is guided                                    7 beeps in 1.5 s at 1 kHz; while it is guided again every 15 s, at 515 Hz
// Infrared missile (Sidewinder family): the seeker's mirror turns 70 times a second, its signal is chopped at 12 × 70 = 840 Hz:
//   a growl with a 70 Hz rattle that climbs to a clear, even singing when the target sits in the middle.
const TAU = Math.PI * 2;
export const RWR = { bursts: 3, beeps: 7, sec: 1.5, air: 3000, ground: 500, launch: 1000, guide: 515, every: 15 };

/** 0 .. 1 .. 0 with soft edges (no click): t in a tone of d seconds. */
const edge = (t, d, e = 0.004) => (t <= 0 || t >= d ? 0 : Math.min(1, t / e, (d - t) / e));
/** A repeatable noise for the sounds made here. */
function noise(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1; }; }
/** Pulses `hz` times a second in a receiver's audio band: the harmonics to `top` Hz, all alike. */
function pulses(t, hz, top) { let v = 0; const n = Math.max(1, Math.floor(top / hz)); for (let k = 1; k <= n; k++) v += Math.cos(TAU * hz * k * t); return v / Math.sqrt(n / 2); }
const sine = (t, hz) => Math.sin(TAU * hz * t) * Math.SQRT2;
/** An audio oscillator's square wave, rounded. */
const square = (t, hz) => (sine(t, hz) + sine(t, 3 * hz) / 3.4) * 0.96;

const repeat = (n, on, hz) => (t) => { const p = RWR.sec / n, u = t % p; return t < RWR.sec ? square(t, hz) * edge(u, p * on) : 0; };
const notes = (list) => (t) => { let v = 0; for (const [at, d, hz, a = 1, fall = 0] of list) { const u = t - at; if (u > 0 && u < d) v += a * (fall ? Math.exp(-u / fall) : 1) * edge(u, d, 0.008) * (sine(u, hz) + 0.18 * sine(u, 2 * hz)); } return v; };

export const TONES = {
  'rwr-air': { sec: 1.5, at: repeat(RWR.bursts, 0.5, RWR.air) },
  'rwr-ground': { sec: 1.5, at: repeat(RWR.bursts, 0.5, RWR.ground) },
  'rwr-launch': { sec: 1.5, at: repeat(RWR.beeps, 0.55, RWR.launch) },
  'rwr-guide': { sec: 1.5, at: repeat(RWR.beeps, 0.55, RWR.guide) },
  'rwr-search': { sec: 2.4, loop: true, at: (t) => pulses(t, 750, 4500) * (edge(t, 0.09, 0.03) + 0.7 * edge(t - 1.2, 0.09, 0.03)) },   // (the beam comes over twice in a sweep)
  'rwr-track': { sec: 1, loop: true, at: (t) => pulses(t, 1200, 5000) * (0.9 + 0.1 * Math.sin(TAU * 6 * t)) },
  'rwr-missile': { sec: 1, loop: true, at: (t) => pulses(t, 1900, 7000) * (0.72 + 0.28 * Math.sign(Math.sin(TAU * 8 * t))) },
  // the seeker (loops, two seconds): t runs over whole turns of the mirror
  growl: { sec: 2, loop: true, make: (rate) => seeker(rate, 0) },
  sing: { sec: 2, loop: true, make: (rate) => seeker(rate, 1) },
  // the game's own small signs
  clear: { sec: 0.42, at: notes([[0, 0.4, 392, 0.9, 0.16]]) },
  lock: { sec: 0.16, at: notes([[0, 0.15, 1320, 0.9]]) },
  lost: { sec: 0.36, at: notes([[0, 0.12, 990, 0.8], [0.18, 0.15, 660, 0.8]]) },
  beep: { sec: 0.07, at: notes([[0, 0.065, 1180, 0.8]]) },
  rasp: { sec: 0.07, at: (t) => square(t, 740) * edge(t, 0.065, 0.005) * 0.85 },
  won: { sec: 0.62, at: notes([[0, 0.2, 784, 0.75, 0.2], [0.15, 0.45, 1175, 0.85, 0.2]]) },
  regen: { sec: 0.62, at: notes([[0, 0.16, 523, 0.6, 0.2], [0.12, 0.18, 659, 0.7, 0.2], [0.25, 0.36, 784, 0.8, 0.2]]) },
  step: { sec: 0.4, at: notes([[0, 0.12, 587, 0.55, 0.12], [0.07, 0.32, 880, 0.75, 0.14]]) },
  nod: { sec: 0.42, at: notes([[0, 0.2, 659, 0.6, 0.12], [0.15, 0.26, 659, 0.6, 0.12]]) },
  answer: { sec: 0.85, at: notes([[0, 0.3, 523, 0.6, 0.18], [0.16, 0.3, 659, 0.65, 0.18], [0.32, 0.5, 784, 0.75, 0.22]]) },
  off: { sec: 0.62, at: notes([[0, 0.28, 659, 0.65, 0.16], [0.2, 0.4, 494, 0.7, 0.2]]) },
  tick: { sec: 0.03, at: (t) => sine(t, 2100) * Math.exp(-t / 0.006) * edge(t, 0.03, 0.001) * 0.7 },
  low: { sec: 0.2, at: notes([[0, 0.19, 370, 1.1]]) },
  done: { sec: 0.85, at: notes([[0, 0.55, 523, 0.7, 0.22], [0.17, 0.66, 698, 0.8, 0.26]]) },
};

/** The seeker's audio: noise of the background and the target's own signal through the same turning mirror. on: 0 background .. 1 locked. */
function seeker(rate, on) {
  const n = 2 * rate, x = new Float32Array(n), rnd = noise(840 + on);
  const f0 = on ? 1190 : 840, q = on ? 0.9985 : 0.988;                 // the narrow band the electronics leave
  const c = 2 * q * Math.cos(TAU * f0 / rate), d = -q * q;
  let y1 = 0, y2 = 0, e = 0;
  // (twice round: the second turn starts from the filter's state at the end of the first, so the loop closes)
  const src = Float32Array.from({ length: n }, () => rnd());
  for (let i = 0; i < 2 * n; i++) {
    const y = src[i % n] + c * y1 + d * y2; y2 = y1; y1 = y;
    if (i >= n) x[i - n] = y;
  }
  for (let i = 0; i < n; i++) e += x[i] * x[i];
  const k = 1 / Math.sqrt(e / n + 1e-12);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, m = Math.sin(TAU * 70 * t), wow = Math.sin(TAU * 1.5 * t);
    const chop = on ? 1 + 0.18 * m : Math.max(0.08, 0.55 + 0.75 * m + 0.25 * Math.sin(TAU * 140 * t));      // the rattle; almost gone when it is centred
    // (whole periods in two seconds: 1190 Hz and 7 Hz close on themselves)
    x[i] = on ? 0.62 * k * x[i] * chop + Math.sin(TAU * 1190 * t + 0.9 * Math.sin(TAU * 7 * t)) * chop + 0.35 * Math.sin(TAU * 2380 * t + 1.8 * Math.sin(TAU * 7 * t))
      : (k * x[i] + 0.35 * Math.sin(TAU * 840 * t) + 0.3 * Math.sin(TAU * 420 * t)) * chop * (1 + 0.12 * wow);
    p += x[i] * x[i];
  }
  const g = 0.1 / Math.sqrt(p / n);
  for (let i = 0; i < n; i++) x[i] *= g;
  return x;
}

/** One tone's samples. */
export function samples(name, rate = 48000) {
  const T = TONES[name];
  if (T.make) return T.make(rate);
  const x = new Float32Array(Math.round(T.sec * rate));
  for (let i = 0; i < x.length; i++) x[i] = 0.1 * T.at(i / rate);
  return x;
}
