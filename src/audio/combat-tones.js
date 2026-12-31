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
//             Its noise is not hiss: single pulses drop out and crackle.
//   launch    a square wave of 1040 Hz, 0.1 s on and 0.1 s off, seven times: a missile's guidance radar has come on. Nothing else sounds with it.
//   seeker    AIM-9L/M: the reticle chops the target's heat 125 times a second. On the target the tones lie exactly 125 Hz apart around
//             1500 Hz: a singing buzz. Without a target (no film of it: estimated) the same tones flare up and die in noise: a rough growl.
const TAU = Math.PI * 2, amp = (db) => Math.pow(10, db / 20);

/**
 * What the radars sound like. hz: every second pulse differs from its neighbour, so the lines lie at multiples of half the pulse rate;
 * db: their levels; ragged: strength of the noise that rides on them; gate: [on, off] seconds while its beam or its receiver is chopped,
 * gateNew: the same in the three bursts. The film does not name its radars: the names are the game's.
 */
export const EMITTERS = {
  'sam-track': { hz: 938, db: [-22, -1.3, -15.3, 0, -10.6, -5.6, -21.8, -27.2], ragged: 0.8 },                             // [S3] 206.6 s, 219.5 s
  'sam-search': { hz: 1785, db: [-25, 0, -20, -23.7], ragged: 0.2, gate: [0.0084, 0.0305], gateNew: [0.018, 0.0209] },     // [S3] 254.0 s, 255.6 s
  // (no film of a fighter's radar: the receiver's own sound at another rate, inside the 1600 … 5000 Hz of AD-A145469; estimated)
  fighter: { hz: 1340, db: [-22, 0, -15.3, -2, -22, -32], ragged: 0.8 },
};
/** Three bursts, a fourth begins the steady sound. */
export const NEW_GUY = { bursts: 3, sec: 1.578, on: 0.264 };
/** db: of its harmonics, mean of five launches. */
export const LAUNCH = { hz: 1040, on: 0.1, off: 0.1, beeps: 7, db: [0, -17.5, -8, -29, -11, -32.5, -34.5] };
/**
 * [GS] 131.9 s: the tones 125 × (5 … 43) Hz; level: mean of 27 slices, phase: the slice they explain best (97 % of its energy).
 * off: levels at 137 s, as the target breaks up.
 */
export const SEEKER = {
  hz: 125, first: 5,
  db: [-25.1, -20.8, -18.8, -15.7, -12.9, -9, -3.5, 0, -4.4, -11.5, -15.7, -16.2, -16.2, -18.7, -20.4, -23.1, -25, -25.8, -26.6,
    -29.7, -29, -29, -30.2, -30.8, -29.4, -27.7, -27.9, -28.3, -27.1, -26.8, -25.5, -25.2, -25.7, -27.9, -30.6, -33.2, -35.2, -36.2, -37.1],
  phase: [1.29, 2.98, -2.24, -1.24, -0.43, 0.52, -3.06, -2.9, -2.85, -2.32, -1.14, -0.11, -2.03, -1.28, -0.32, 0.85, 2.26, -2.58, -1.49, -1.48],
  off: [-20, -20.5, -17.7, -13.4, -11.2, -7.6, -3.4, 0, -1.1, -7, -13.1, -17.9, -20.8, -21.8, -27.3, -29, -30, -34.5, -35.5, -37],
};
const phaseOf = (k) => SEEKER.phase[k] ?? 0.7 * k * k;

/** Repeatable noise, −1 … 1. */
const noise = (seed) => () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
/** Slow wandering that closes on itself after `sec`: a few sines of whole periods, about −1 … 1. */
const wander = (sec, list) => (t) => { let v = 0; for (const [n, a, p] of list) v += a * Math.sin(TAU * n * t / sec + p); return v; };
/** 0 … 1 … 0 with soft edges (no click). */
const edge = (t, d, e) => (t <= 0 || t >= d ? 0 : Math.min(1, t / e, (d - t) / e));
/** 8th-order Butterworth low pass: the intercom lets nothing through above 5.6 kHz. */
function low8(x, rate, fc = 5600) {
  for (const Q of [0.5098, 0.6013, 0.9, 2.5629]) {
    const w = TAU * fc / rate, c = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al, b0 = (1 - c) / 2 / a0, b1 = (1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * (v + x2) + b1 * x1 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  }
  return x;
}
/** Noise in the intercom's band; pulses a second: single clicks in it, four of five downwards, that come in waves (0: plain hiss). */
function crackle(n, rate, seed, sec, pulses = 1500) {
  const r = noise(seed), pre = 2000, x = new Float32Array(n + pre), swing = wander(sec, [[3, 0.5, 1], [7, 0.4, 2.2], [13, 0.4, 4], [23, 0.3, 0.5]]), b = 1 - Math.exp(-TAU * 250 / rate);
  let hp = 0;
  for (let i = 0; i < x.length; i++) {
    let v = 0.42 * r();
    if (pulses && (r() + 1) / 2 < pulses * Math.max(0.15, 1 + 0.8 * swing((i - pre) / rate)) / rate) v += (r() < -0.6 ? 1 : -1) * (0.75 + 0.35 * r()) * Math.sqrt(rate / pulses);
    hp += b * (v - hp); x[i] = v - hp;
  }
  return low8(x, rate).slice(pre);
}
/** The crackle weighs more below 1.5 kHz than hiss does: on the film a fifth of all energy lies between the first two lines. */
function darker(x, rate) {
  const k = 1 - Math.exp(-TAU * 900 / rate); let y = 0;
  for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); x[i] = 0.35 * x[i] + 1.9 * y; }
  return x;
}
const power = (x) => { let e = 0; for (const v of x) e += v * v; return e / x.length; };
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

/** Noise that closes on itself; under: Hz, darker above it, a seventh of the rest stays. */
function around(n, rate, seed, under = 0) {
  const x = crackle(n + Math.round(0.05 * rate), rate, seed, LOOP, 0);
  if (under) { const low = low8(x.slice(), rate, under); for (let i = 0; i < x.length; i++) x[i] = low[i] + 0.14 * x[i]; }
  return closed(x, n);
}

/** Uneven strength: a factor for every `step` seconds, `db` wide at most, that closes on itself after `sec`. */
function flicker(rnd, sec, step, db) {
  const n = Math.max(1, Math.round(sec / step)), g = Array.from({ length: n }, () => amp(db / 2 * (rnd() + rnd())));
  return (t) => { const s = t / sec * n, k = Math.floor(s) % n, m = s % 1; return g[k] * (1 - m) + g[(k + 1) % n] * m; };
}

/**
 * A radar's pulses as the receiver plays them, `sec` long. Pitch and strength waver, each line flares by itself and the slices
 * differ a little: the lines by 3 to 4 dB from one 2 ms to the next, as on the film (tools/audio/research/combat_tones.md).
 */
function radar(name, sec, rate, gate) {
  const E = EMITTERS[name], n = Math.round(sec * rate), x = new Float32Array(n), over = Math.round(0.05 * rate), h = closed(darker(crackle(n + over, rate, 71 + E.hz, sec), rate), n), a = E.db.map(amp);
  let e = 0; for (const v of a) e += v * v / 2;
  const dirt = E.ragged * Math.sqrt(e / power(h));
  const pitch = wander(sec, [[1, 0.4, 0.3], [5, 0.4, 1.9], [Math.round(13 * sec), 0.5, 4], [Math.round(29 * sec), 0.4, 2]]), force = wander(sec, [[2, 0.5, 1], [5, 0.4, 2.6], [11, 0.3, 5]]), r = noise(E.hz * 7 + 3);
  const each = a.map(() => flicker(r, sec, 0.011, 9)), slow = flicker(r, sec, 0.09, 4);
  const turns = Math.round(E.hz * sec) / sec, slices = gate ? Math.round(sec / (gate[0] + gate[1])) : 0, cyc = sec / slices;       // (whole periods: the loop closes)
  const slice = gate && Array.from({ length: slices + 1 }, () => [gate[0] * (1 + 0.06 * r()), amp(1.2 * r())]);
  for (let i = 0, p = 0; i < n; i++) {
    const t = i / rate;
    p += TAU * turns * (1 + 0.003 * pitch(t)) / rate;
    let v = 0; for (let k = 0; k < a.length; k++) v += a[k] * each[k](t) * Math.sin((k + 1) * p + 0.7 * k * k);
    x[i] = (v * (1 + 0.1 * force(t)) + dirt * h[i]) * slow(t);
    if (gate) { const s = slice[Math.floor(t / cyc)]; x[i] *= s[1] * edge(t % cyc, s[0], 0.0016); }
  }
  return x;
}

const LOOP = 4;       // s: long enough that its noise is not heard coming round again
const TONES = {
  launch: { sec: LAUNCH.beeps * (LAUNCH.on + LAUNCH.off), make(rate, n) {
    const x = new Float32Array(n), cyc = LAUNCH.on + LAUNCH.off, a = LAUNCH.db.map(amp);
    for (let i = 0; i < n; i++) {
      const t = i / rate, g = edge(t % cyc, LAUNCH.on, 0.0005);
      if (g) for (let k = 1; k <= a.length; k++) x[i] += g * a[k - 1] * Math.sin(TAU * LAUNCH.hz * k * t + (k % 2 ? 0 : 1));
    }
    return level(x, 0.1, (i) => (i / rate) % cyc < LAUNCH.on);
  } },
  // the seeker on its target: the measured tones, a little unsteady in pitch (0.6 %) and strength (12 %), each flaring a little
  // by itself (the middle one least), with the noise that lies close around them
  'seeker-lock': { sec: LOOP, loop: true, make(rate, n) {
    const x = new Float32Array(n), a = SEEKER.db.map(amp), h = around(n, rate, 9), r = noise(77), rr = noise(4711), steps = Math.round(LOOP / 0.06), pitch = wander(LOOP, [[2, 0.5, 2], [5, 0.4, 0.4], [17, 0.3, 3]]), force = wander(LOOP, [[3, 0.6, 0], [10, 0.35, 2], [19, 0.3, 4]]);
    const each = a.map((_, k) => Array.from({ length: steps }, () => amp((k === 7 ? 1.2 : 4) * (rr() + rr()))));
    let p = 0, u = 0, w = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, slow = TAU * 1500 * t; p += TAU * SEEKER.hz * (1 + 0.006 * pitch(t)) / rate;
      const s = t / LOOP * steps, k0 = Math.floor(s) % steps, k1 = (k0 + 1) % steps, m = s % 1;
      let v = 0; for (let k = 0; k < a.length; k++) v += a[k] * (each[k][k0] * (1 - m) + each[k][k1] * m) * Math.cos((SEEKER.first + k) * p + phaseOf(k));
      u += 0.06 * (r() - u); w += 0.06 * (r() - w);
      x[i] = v * (1 + 0.14 * force(t)) + 0.1 * h[i] + 2.5 * (u * Math.cos(slow) + w * Math.sin(slow));
    }
    return level(x);
  } },
  // … and looking for one (estimated): the reticle still beats, each tone flares up and fades by itself 13 times a second, noise beats with them
  'seeker-search': { sec: LOOP, loop: true, make(rate, n) {
    const x = new Float32Array(n), h = around(n, rate, 5, 2500), r = noise(20260), a = SEEKER.off.map(amp), pitch = wander(LOOP, [[2, 0.4, 0], [7, 0.4, 2], [31, 0.3, 4]]), steps = Math.round(LOOP / 0.075);
    const row = (db) => Array.from({ length: steps }, () => amp(db * (r() + r()))), each = a.map(() => row(6)), all = row(1.2), from = 0.45 * Math.sqrt(a.reduce((e, v) => e + v * v / 2, 0) / power(h));
    let p = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, s = t / LOOP * steps, k0 = Math.floor(s) % steps, k1 = (k0 + 1) % steps, m = Math.min(1, (s % 1) / 0.2), at = (g) => g[k0] * (1 - m) + g[k1] * m;
      p += TAU * SEEKER.hz * (1 + 0.005 * pitch(t)) / rate;
      let v = 0; for (let k = 0; k < a.length; k++) v += a[k] * at(each[k]) * Math.cos((SEEKER.first + k) * p + phaseOf(k));
      x[i] = at(all) * (v + 2 * from * h[i] * (0.6 + 0.4 * Math.cos(p)));
    }
    return level(x);
  } },
};
for (const name of Object.keys(EMITTERS)) {
  TONES[`rwr-${name}`] = { sec: LOOP, loop: true, make: (rate) => level(radar(name, LOOP, rate, EMITTERS[name].gate), EMITTERS[name].gate ? 0.06 : 0.1) };
  TONES[`rwr-new-${name}`] = { sec: NEW_GUY.sec, make(rate, n) {
    const E = EMITTERS[name], x = radar(name, NEW_GUY.sec, rate, E.gateNew), p = NEW_GUY.sec / NEW_GUY.bursts;
    for (let i = 0; i < n; i++) x[i] *= edge((i / rate) % p, NEW_GUY.on, 0.003);
    return level(x, E.gate ? 0.075 : 0.1, (i) => (i / rate) % p < NEW_GUY.on);
  } };
}
export const COMBAT_TONES = TONES;

/** One sound's samples. */
export function combatSamples(name, rate = 48000) { const T = TONES[name]; return T.make(rate, Math.round(T.sec * rate)); }
