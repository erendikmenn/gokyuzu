// The mission's electronic sounds, made here instead of downloaded: the threat warning receiver, the
// lock tones, the small signs. samples(name, rate) → Float32Array, one channel, about −20 dB rms while it sounds; TONES[name].loop:
// it closes on itself. No DOM.
//
// Threat warning receiver (ALR-56M / ALR-69 as the F-16's weapon manual describes them; the tone frequencies: published
// measurements used by flight simulators):
//   a new emitter, or one that goes from search to track   3 bursts in 1.5 s: 3 kHz an aircraft's radar, 500 Hz one on the ground
//   the emitter that matters most                          its own pulses made audible: a chirp each time its beam sweeps over (search),
//                                                          a steady thin buzz (track)
const TAU = Math.PI * 2;
export const RWR = { bursts: 3, sec: 1.5, air: 3000, ground: 500 };

/** 0 .. 1 .. 0 with soft edges (no click): t in a tone of d seconds. */
const edge = (t, d, e = 0.004) => (t <= 0 || t >= d ? 0 : Math.min(1, t / e, (d - t) / e));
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
  'rwr-search': { sec: 2.4, loop: true, at: (t) => pulses(t, 750, 4500) * (edge(t, 0.09, 0.03) + 0.7 * edge(t - 1.2, 0.09, 0.03)) },   // (the beam comes over twice in a sweep)
  'rwr-track': { sec: 1, loop: true, at: (t) => pulses(t, 1200, 5000) * (0.9 + 0.1 * Math.sin(TAU * 6 * t)) },
  // the game's own small signs
  clear: { sec: 0.42, at: notes([[0, 0.4, 392, 0.9, 0.16]]) },
  lock: { sec: 0.16, at: notes([[0, 0.15, 1320, 0.9]]) },
  lost: { sec: 0.36, at: notes([[0, 0.12, 990, 0.8], [0.18, 0.15, 660, 0.8]]) },
  beep: { sec: 0.07, at: notes([[0, 0.065, 1180, 0.8]]) },
  rasp: { sec: 0.07, at: (t) => square(t, 740) * edge(t, 0.065, 0.005) * 0.85 },
  won: { sec: 0.62, at: notes([[0, 0.2, 784, 0.75, 0.2], [0.15, 0.45, 1175, 0.85, 0.2]]) },
  hit: { sec: 0.62, at: notes([[0, 0.16, 494, 0.9, 0.2], [0.18, 0.42, 330, 1, 0.24]]) },             // he counts us as hit: down
  score: { sec: 0.62, at: notes([[0, 0.1, 988, 0.7, 0.1], [0.11, 0.1, 988, 0.7, 0.1], [0.22, 0.38, 1319, 0.8, 0.18]]) },      // … we count him
  regen: { sec: 0.62, at: notes([[0, 0.16, 523, 0.6, 0.2], [0.12, 0.18, 659, 0.7, 0.2], [0.25, 0.36, 784, 0.8, 0.2]]) },
  step: { sec: 0.4, at: notes([[0, 0.12, 587, 0.55, 0.12], [0.07, 0.32, 880, 0.75, 0.14]]) },
  nod: { sec: 0.42, at: notes([[0, 0.2, 659, 0.6, 0.12], [0.15, 0.26, 659, 0.6, 0.12]]) },
  answer: { sec: 0.85, at: notes([[0, 0.3, 523, 0.6, 0.18], [0.16, 0.3, 659, 0.65, 0.18], [0.32, 0.5, 784, 0.75, 0.22]]) },
  off: { sec: 0.62, at: notes([[0, 0.28, 659, 0.65, 0.16], [0.2, 0.4, 494, 0.7, 0.2]]) },
  tick: { sec: 0.03, at: (t) => sine(t, 2100) * Math.exp(-t / 0.006) * edge(t, 0.03, 0.001) * 0.7 },
  low: { sec: 0.2, at: notes([[0, 0.19, 370, 1.1]]) },
  done: { sec: 0.85, at: notes([[0, 0.55, 523, 0.7, 0.22], [0.17, 0.66, 698, 0.8, 0.26]]) },
};

/** One tone's samples. */
export function samples(name, rate = 48000) {
  const T = TONES[name];
  const x = new Float32Array(Math.round(T.sec * rate));
  for (let i = 0; i < x.length; i++) x[i] = 0.1 * T.at(i / rate);
  return x;
}
