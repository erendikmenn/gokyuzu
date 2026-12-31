// The fighter's own electronic warning sounds, made here instead of downloaded: the radar warning receiver and the heat seeker's voice.
// combatSamples(name, rate) → Float32Array, one channel, about −20 dB rms while it sounds. COMBAT_TONES[name].loop: it closes on itself. No DOM.
//
// Every number below was measured on two films whose sound comes straight from the pilot's intercom, both works of the US government and in the
// public domain (tools/audio/research/combat_tones.md has the times, the method and the comparison):
//   [S3]  F-16C, "Stroke 3", 19 January 1991: the ALR-69 receiver over Baghdad
//   [GS]  F-14A, Gulf of Sidra, 4 January 1989: an AIM-9M that has its target
//
//   radar     A receiver has no beep of its own for a radar: it makes the radar's pulses audible, so each radar has its own pitch and buzz.
//             A new one, or one that begins to track, is announced by three bursts of that sound in 1.6 s, then goes on for as long as it tracks.
//   launch    a square wave of 1040 Hz, 0.1 s on and 0.1 s off, seven times: a missile's guidance radar has come on. Nothing else sounds with it.
//   seeker    AIM-9L/M: the reticle chops the target's heat 125 times a second. On the target the tones lie exactly 125 Hz apart around
//             1500 Hz: a clean, singing buzz. Off it the same sound loses its order: a rough growl.
const TAU = Math.PI * 2, amp = (db) => Math.pow(10, db / 20);

/**
 * What the radars sound like. hz: every second pulse differs from its neighbour, so the lines lie at multiples of half the pulse rate;
 * db: their levels; ragged: strength of the noise that rides on them; gate: [on, off] seconds while its beam or its receiver is chopped,
 * gateNew: the same in the three bursts. The film does not name its radars: the names are the game's.
 */
export const EMITTERS = {
  'sam-track': { hz: 938, db: [-14.6, -0.8, -13.2, 0, -10, -5.8, -21, -27.4], ragged: 0.6 },                             // [S3] 206.6 s, 219.5 s
  'sam-search': { hz: 1785, db: [-25, 0, -20, -23.7], ragged: 0.4, gate: [0.0098, 0.0292], gateNew: [0.0193, 0.0197] },  // [S3] 254.0 s, 255.6 s
  // (no film of a fighter's radar: the receiver's own sound at another rate, inside the 1600 … 5000 Hz of AD-A145469; estimated)
  fighter: { hz: 1340, db: [-14.6, 0, -13.2, -2, -14, -12], ragged: 0.5 },
};
/** Three bursts, a fourth begins the steady sound. */
export const NEW_GUY = { bursts: 3, sec: 1.578, on: 0.268 };
export const LAUNCH = { hz: 1040, on: 0.1, off: 0.1, beeps: 7 };
/** [GS] 131.9 s: the tones 125 × (5 … 24) Hz; level: mean of 27 slices, phase: the slice they explain best (97 % of its energy). */
export const SEEKER = {
  hz: 125, first: 5,
  db: [-25.1, -20.8, -18.8, -15.7, -12.9, -9, -3.5, 0, -4.4, -11.5, -15.7, -16.2, -16.2, -18.7, -20.4, -23.1, -25, -25.8, -26.6, -30.1],
  phase: [1.29, 2.98, -2.24, -1.24, -0.43, 0.52, -3.06, -2.9, -2.85, -2.32, -1.14, -0.11, -2.03, -1.28, -0.32, 0.85, 2.26, -2.58, -1.49, -1.48],
};

/** Repeatable noise, −1 … 1. */
const noise = (seed) => () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
/** Slow wandering that closes on itself after `sec`: a few sines of whole periods, about −1 … 1. */
const wander = (sec, list) => (t) => { let v = 0; for (const [n, a, p] of list) v += a * Math.sin(TAU * n * t / sec + p); return v; };
/** 0 … 1 … 0 with soft edges (no click). */
const edge = (t, d, e) => (t <= 0 || t >= d ? 0 : Math.min(1, t / e, (d - t) / e));
/** The intercom carries about 300 … 6000 Hz: noise as it lets it through. */
function hissing(n, rate, seed) {
  const r = noise(seed), x = new Float32Array(n), a = Math.exp(-TAU * 5200 / rate), b = Math.exp(-TAU * 500 / rate);
  let lo = 0, hp = 0;
  for (let i = -2000; i < n; i++) { const v = r(); lo += (1 - a) * (v - lo); hp += (1 - b) * (lo - hp); if (i >= 0) x[i] = (lo - hp) * 2.2; }
  return x;
}
function level(x, rms = 0.1, sounding = () => true) {
  let e = 0, n = 0;
  for (let i = 0; i < x.length; i++) if (sounding(i)) { e += x[i] * x[i]; n++; }
  const k = rms / Math.sqrt(e / Math.max(1, n));
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}
/** The last `fade` samples lead into the first ones: x is that much longer than the loop. */
function closed(x, n) {
  const fade = x.length - n, y = x.slice(0, n);
  for (let i = 0; i < fade; i++) { const k = i / fade; y[i] = x[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k); }
  return y;
}

/** A radar's pulses as the receiver plays them, `sec` long; pitch and strength waver a little, as they do on the film. */
function radar(name, sec, rate, gate) {
  const E = EMITTERS[name], n = Math.round(sec * rate), x = new Float32Array(n), over = Math.round(0.05 * rate), h = closed(hissing(n + over, rate, 71 + E.hz), n), a = E.db.map(amp);
  let e = 0; for (const v of a) e += v * v / 2;
  let q = 0; for (const v of h) q += v * v;
  const dirt = E.ragged * Math.sqrt(e / (q / n));
  const pitch = wander(sec, [[1, 0.4, 0.3], [5, 0.4, 1.9], [Math.round(13 * sec), 0.5, 4], [Math.round(29 * sec), 0.4, 2]]), force = wander(sec, [[2, 0.5, 1], [5, 0.4, 2.6], [11, 0.3, 5]]);
  const turns = Math.round(E.hz * sec) / sec, cyc = gate ? sec / Math.round(sec / (gate[0] + gate[1])) : 0;       // (whole periods: the loop closes)
  for (let i = 0, p = 0; i < n; i++) {
    const t = i / rate;
    p += TAU * turns * (1 + 0.003 * pitch(t)) / rate;
    let v = 0; for (let k = 0; k < a.length; k++) v += a[k] * Math.sin((k + 1) * p + 0.7 * k * k);
    x[i] = v * (1 + 0.1 * force(t)) + dirt * h[i];
    if (gate) x[i] *= edge(t % cyc, gate[0], 0.0015);
  }
  return x;
}

const TONES = {
  launch: { sec: LAUNCH.beeps * (LAUNCH.on + LAUNCH.off), make(rate, n) {
    const x = new Float32Array(n), cyc = LAUNCH.on + LAUNCH.off, h = [[1, 0], [2, -18], [3, -10], [4, -31], [5, -15], [6, -37], [7, -19]].map(([k, d]) => [k, amp(d)]);
    for (let i = 0; i < n; i++) {
      const t = i / rate, u = t % cyc, g = edge(u, LAUNCH.on, 0.003); if (!g) continue;
      for (const [k, a] of h) x[i] += g * a * Math.sin(TAU * LAUNCH.hz * k * t + (k % 2 ? 0 : 1));
    }
    return level(x, 0.1, (i) => (i / rate) % cyc < LAUNCH.on);
  } },
  // the seeker on its target: the measured tones, a little unsteady in pitch (0.6 %) and strength (12 %)
  'seeker-lock': { sec: 2, loop: true, make(rate, n) {
    const x = new Float32Array(n), a = SEEKER.db.map(amp), h = hissing(n, rate, 9), pitch = wander(2, [[1, 0.5, 2], [3, 0.4, 0.4], [8, 0.3, 3]]), force = wander(2, [[2, 0.6, 0], [5, 0.35, 2], [9, 0.3, 4]]);
    let p = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate; p += TAU * SEEKER.hz * (1 + 0.006 * pitch(t)) / rate;
      let v = 0; for (let k = 0; k < a.length; k++) v += a[k] * Math.cos((SEEKER.first + k) * p + SEEKER.phase[k]);
      x[i] = v * (1 + 0.14 * force(t)) + 0.16 * h[i];
    }
    return level(x);
  } },
  // … and off it: the reticle still beats 125 times a second, but the tone inside jumps from turn to turn and noise fills the gaps
  'seeker-search': { sec: 3, loop: true, make(rate, n) {
    const over = Math.round(0.08 * rate), x = new Float32Array(n + over), h = hissing(n + over, rate, 5), r = noise(20260);
    let p = 0, q = 0, hz = 1500, f = 1, g = 1, dep = 0.7, low = 0;
    for (let i = 0; i < x.length; i++) {
      q += (125 * f) / rate; p += TAU * hz / rate;
      if (q >= 1) { q -= 1; p = 0.6 * r(); hz = 1500 + 130 * r(); f = 1 + 0.025 * r(); dep = 0.95 + 0.3 * r(); }
      low += (r() - low) * 0.09; const beat = Math.pow(Math.max(0, 1 - dep * Math.cos(TAU * q)), 1.5);
      g += ((0.75 + 0.45 * r()) - g) * 22 / rate;
      x[i] = g * (beat * Math.sin(p + 1.3 * Math.sin(TAU * q)) + 1.5 * low * beat + 0.04 * h[i]);
    }
    return level(closed(x, n));
  } },
};
for (const name of Object.keys(EMITTERS)) {
  TONES[`rwr-${name}`] = { sec: 2, loop: true, make: (rate) => level(radar(name, 2, rate, EMITTERS[name].gate), EMITTERS[name].gate ? 0.06 : 0.1) };
  TONES[`rwr-new-${name}`] = { sec: NEW_GUY.sec, make(rate, n) {
    const E = EMITTERS[name], x = radar(name, NEW_GUY.sec, rate, E.gateNew), p = NEW_GUY.sec / NEW_GUY.bursts;
    for (let i = 0; i < n; i++) x[i] *= edge((i / rate) % p, NEW_GUY.on, 0.004);
    return level(x, E.gate ? 0.075 : 0.1, (i) => (i / rate) % p < NEW_GUY.on);
  } };
}
export const COMBAT_TONES = TONES;

/** One sound's samples. */
export function combatSamples(name, rate = 48000) { const T = TONES[name]; return T.make(rate, Math.round(T.sec * rate)); }
