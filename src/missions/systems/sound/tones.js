// The mission's electronic sounds, made here instead of downloaded: the threat warning receiver, the
// lock tones, the small signs. samples(name, rate) → Float32Array, one channel, about −20 dB rms while it sounds; TONES[name].loop:
// it closes on itself. No DOM.
//
// Threat warning receiver: src/audio/combat-tones.js, measured on cockpit films. A new emitter, or one that begins to track: three bursts
// of its own sound; the emitter that matters most: that sound without a break.
import { COMBAT_TONES, NEW_GUY, combatSamples } from '../../../audio/combat-tones.js';

const TAU = Math.PI * 2;
export const RWR = { bursts: NEW_GUY.bursts, sec: NEW_GUY.sec };

/** 0 .. 1 .. 0 with soft edges (no click): t in a tone of d seconds. */
const edge = (t, d, e = 0.004) => (t <= 0 || t >= d ? 0 : Math.min(1, t / e, (d - t) / e));
const sine = (t, hz) => Math.sin(TAU * hz * t) * Math.SQRT2;
/** An audio oscillator's square wave, rounded. */
const square = (t, hz) => (sine(t, hz) + sine(t, 3 * hz) / 3.4) * 0.96;

const notes = (list) => (t) => { let v = 0; for (const [at, d, hz, a = 1, fall = 0] of list) { const u = t - at; if (u > 0 && u < d) v += a * (fall ? Math.exp(-u / fall) : 1) * edge(u, d, 0.008) * (sine(u, hz) + 0.18 * sine(u, 2 * hz)); } return v; };

export const TONES = {
  ...Object.fromEntries(['rwr-new-fighter', 'rwr-new-sam-track', 'rwr-fighter', 'rwr-sam-search'].map((name) => [name, COMBAT_TONES[name]])),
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
  if (T.make) return combatSamples(name, rate);
  const x = new Float32Array(Math.round(T.sec * rate));
  for (let i = 0; i < x.length; i++) x[i] = 0.1 * T.at(i / rate);
  return x;
}
