// Sounds that take several steps (no DOM, no Web Audio): the warning receiver, the lock tones, an air base's siren, the sirens at 09.05,
// the pilot's breath. `p` is the player (player.js) or a list-keeper in the tests: p.shot(id, place, gain, rate), p.loop(id, k, place, key).
import { RWR } from './tones.js';
import { createBreath } from './breath.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const HERE = null;
const beside = (at) => ({ x: at.x - 45, y: at.y + 1, z: at.z + 30 });

/**
 * The warning receiver: what the loops 'rwr-track' and 'rwr-scan' (0 / 1) sound like. A radar that tracks: its sound without a break; after FRESH s
 * it sinks by 4 dB within FADE s, it is known now. One that only searches: a slice of it each time its beam passes, softer after a while (e).
 */
const FRESH = 3, FADE = 4, KNOWN = 0.63;
const SWEEP = 3, SLICE = 0.2, FAINT = 0.5;
export function createRwr(p) {
  let track = false, scan = false, seen = 0, quiet = 9, hum = 0, age = 0;
  const strength = () => 1 - (1 - KNOWN) * Math.round(20 * clamp((age - FRESH) / FADE)) / 20;
  const buzz = (k) => { if (k !== hum) { hum = k; p.loop('rwr-buzz', k, HERE); } };
  return {
    /** A new emitter: true when its bursts are to be played (not over those of another), and its lock a moment later does not repeat them. */
    announced() { const first = quiet > RWR.sec; if (first) { quiet = 0; if (track) age = -RWR.sec; } return first; },
    track(k) {
      const on = k > 0;
      if (on && !track && quiet > RWR.sec) { p.shot('rwr-new', HERE, 1, 1); quiet = 0; }
      if (on && !track) age = -RWR.sec;
      track = on; if (!on) buzz(0);
    },
    scan(k) { const on = k > 0; if (on && !scan) seen = 0; scan = on; if (!on && !track) buzz(0); },
    /** still: something more urgent speaks */
    step(dt, still = false) {
      quiet += dt; age += dt; seen += dt;
      const sweep = scan && seen % SWEEP >= SWEEP - SLICE ? (seen < 10 ? KNOWN : FAINT) : 0;
      buzz(still || quiet < RWR.sec ? 0 : track ? strength() : sweep);
    },
    reset() { track = scan = false; seen = 0; quiet = 9; hum = age = 0; },
  };
}

/** Beeps that come closer and closer: k 0 (just begun) .. 1 (there); from .. to: seconds between them at both ends. */
export function createTicks(p, id, from = 0.52, to = 0.075) {
  let k = 0, next = 0;
  return {
    set(v) { if (v > 0 && !(k > 0)) next = 0; k = v; },
    get on() { return k > 0; },
    step(dt, still = false) { if (k > 0 && (next -= dt) <= 0) { next = Math.max(next + from + (to - from) * Math.sqrt(clamp(k)), to); if (!still) p.shot(id, HERE, 0.75 + 0.25 * clamp(k), 1); } },
    reset() { k = 0; },
  };
}

/** A motor siren's speed (0 .. 1), t seconds after it was switched on; off at `held`: up in four seconds, down in half a minute. */
export function sirenSpeed(t, held) {
  if (t <= 0) return 0;
  const up = (x) => 1 - Math.exp(-x / 1.25);
  return t < held ? up(t) : up(held) / (1 + (t - held) / 5.5);
}

/**
 * Sirens and what sounds with them: `base` one on an airfield and the alert bell, on its own time; `alarm` the same siren as long as its caller
 * wants it (k: how loud), rising and falling; `city` several far off, held on one note, and the cars' horns.
 */
export function createSirens(p, { phone = false } = {}) {
  const set = [];           // { id, key, place, from, held, rate }
  let bell = null, horns = null, t = 0, on = false, ring = 0, wave = 0, vol = 1;
  const stop = () => { for (const s of set) p.loop(s.id, 0, s.place, s.key); if (bell) p.loop('bell', 0, bell); if (horns) p.loop('horns-far', 0, horns); set.length = 0; bell = horns = null; on = false; ring = wave = 0; vol = 1; };
  return {
    get on() { return on; },
    base(at, sec = 24) { stop(); on = true; t = 0; ring = 10; bell = beside(at); set.push({ id: 'siren', key: 'siren', place: at, from: 0.6, held: sec, rate: 1 }); },
    bell(at, sec = 1.1) { if (bell) p.loop('bell', 0, bell); bell = at; ring = Math.max(ring, sec + (on ? t : 0)); if (!on) { on = true; t = 0; } },
    alarm(k, at) {
      if (k > 0 && !wave) { set.push({ id: 'siren', key: 'siren', place: at, from: t, held: 1e9, rate: 1 }); wave = 1; if (!on) { on = true; t = 0; set[set.length - 1].from = 0; } }
      // (wanted again while it runs down: up again from the speed it still has)
      if (k > 0 && wave) for (const s of set) if (s.id === 'siren' && s.held < 1e9) { const v = Math.min(0.99, sirenSpeed(t - s.from, s.held)); s.from = t + 1.25 * Math.log(1 - v); s.held = 1e9; }
      if (k > 0) vol = k; else if (wave) for (const s of set) if (s.held === 1e9) s.held = t - s.from;
    },
    city(at, sec = 60) {
      stop(); on = true; t = 0; horns = at;
      for (const [i, dx, dz, rate] of [[0, 0, 0, 1], [1, -640, 420, 0.955], [2, 510, 760, 1.03], [3, 220, -880, 0.985]]) {
        if (phone && i > 1) break;
        set.push({ id: 'siren-far', key: `siren-far-${i}`, place: { x: at.x + dx, y: at.y, z: at.z + dz }, from: 0.35 * i, held: sec - 0.2 * i, rate });
      }
    },
    stop,
    step(dt) {
      if (!on) return;
      t += dt;
      let any = 0;
      for (const s of set) {
        let v = sirenSpeed(t - s.from, s.held);
        if (wave) v *= 0.84 + 0.16 * Math.cos((t - s.from - 4) * Math.PI * 2 / 7);          // (the motor switched off and on again every few seconds)
        const over = v < 0.14 && t - s.from > s.held;
        if (!over) any = Math.max(any, v, t < s.from + 1 ? 1 : 0);
        p.loop(s.id, over ? 0 : v, s.place, s.key, s.rate, vol);
      }
      if (bell) p.loop('bell', t < ring ? 1 : 0, bell);
      if (horns) p.loop('horns-far', t > 1.5 && t < 58 ? 1 : 0, horns);
      if (!any && t > ring + 0.5 && t > 1.5) stop();
    },
  };
}

/** The mask: breaths by load, stick and threat. */
export function createMask(p, random, takes = 3) {
  const b = createBreath(random, takes);
  let given = 0, stress = 0, roll0 = 0, rate = 0;
  const names = {};
  for (const kind of ['calm_in', 'calm_out', 'work_in', 'work_out', 'hard_in', 'hard_out']) names[kind] = [1, 2, 3].map((n) => `${kind}_${n}`);
  return {
    breath: b,
    set(k) { given = k; },
    /** g load, roll (deg), danger 0..1 (a radar's lock, somebody behind us), loud: 0 outside the cockpit or in the quiet near a monument */
    step(dt, g, roll, danger, loud) {
      if (!(dt > 0)) return;
      let d = roll - roll0; roll0 = roll; if (d > 180) d -= 360; else if (d < -180) d += 360;
      rate += (Math.min(Math.abs(d) / dt, 240) - rate) * (1 - Math.exp(-dt / 0.6));
      stress += (Math.max(given, danger) - stress) * (1 - Math.exp(-dt / 0.8));
      const e = b.step(dt, g, stress, clamp(rate / 150));
      if (e && loud > 0.01) p.shot(names[e.kind][e.take - 1], HERE, e.gain * loud, e.rate);
    },
    reset() { b.reset(); given = stress = rate = 0; },
  };
}
