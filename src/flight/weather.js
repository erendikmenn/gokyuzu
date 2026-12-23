// Weather for the flight models: steady wind with a boundary-layer profile, Dryden turbulence (MIL-F-8785C, first
// order on all three axes) and an ISA temperature deviation. Twin: rust/gokyuzu-fdm/src/weather.rs (bit-exact: the
// same operations in the same order; the PRNG is a 32-bit xorshift, the Gaussian a sum of four 16-bit uniforms).
//
//   model.setWeather({ windFromDeg, windKt, gustKt, turbulence, oatDevC, seed, clouds })   null / undefined: off (bit-identical
//   to the model without weather: no new arithmetic runs)
//
// clouds: { kind, seed, keepClear, share } = the air of the clouds in the picture (weather-field.js; docs/visual/hava.md "The air"): draughts, gusts,
// microbursts, rain on the runway. It is added to the wind; without it nothing below `the air of the clouds` runs.
//
// Wind is given at 10 m AGL (the METAR height) and grows with the 1/7 power law up to 300 m AGL, constant above.
// The air data use vel − (wind + gust); ground contact, ground speed, track and navigation stay inertial.
import { clamp } from './fixedwing-util.js';
import { createWeatherField, gripOf } from './weather-field.js';

const KT = 0.514444, DEG = Math.PI / 180;
const INV_SD4 = 1 / 37837.23;          // 1 / sd of a sum of four uniform 16-bit integers
export const TURB_LEVELS = { none: 0, light: 0.33, moderate: 0.67, severe: 1 };

const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** The kinds of cloudy weather, in the order of the WASM core's numbers (from 1). */
export const CLOUD_KINDS = ['parcali', 'kapali', 'yagmur', 'firtina'];
/** The clouds of a setting as plain numbers (they go to a worker and into the core), or null: a sheet for tests has no air of its own. */
function normalizeClouds(c) {
  if (!c || !CLOUD_KINDS.includes(c.kind)) return null;
  return { kind: c.kind, seed: num(c.seed) | 0, share: c.share === undefined ? 1 : clamp(num(c.share), 0, 1), keepClear: (c.keepClear || []).slice(0, 1000).map((p) => ({ x: num(p.x), z: num(p.z), r: num(p.r), y: num(p.y) })) };
}

/** Plain weather settings from user input (strings for the turbulence level allowed); null when `cfg` is empty. */
export function normalizeWeather(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  const t = typeof cfg.turbulence === 'string' ? (Object.hasOwn(TURB_LEVELS, cfg.turbulence) ? TURB_LEVELS[cfg.turbulence] : 0) : clamp(num(cfg.turbulence), 0, 1);
  const n = {
    windFromDeg: num(cfg.windFromDeg), windKt: Math.max(0, num(cfg.windKt)), gustKt: Math.max(0, num(cfg.gustKt)),
    turbulence: t, oatDevC: clamp(num(cfg.oatDevC), -40, 40), seed: num(cfg.seed) >>> 0,
  };
  const clouds = normalizeClouds(cfg.clouds);
  return clouds ? { ...n, clouds } : n;
}

// high-altitude σ (m/s) by intensity: light 1.5, moderate 3, severe 6 (5 / 10 / 20 ft/s)
function hiSigma(t) {
  if (t <= 0.33) return (t / 0.33) * 1.5;
  if (t <= 0.67) return 1.5 + ((t - 0.33) / 0.34) * 1.5;
  return 3 + ((t - 0.67) / 0.33) * 3;
}

/**
 * Weather state from normalized settings (see normalizeWeather). `size`: over how many metres of air the aircraft takes the mean (airAdvance). `was`: the
 * weather before it, in flight: the same clouds go on where they are and only their share changes; new ones begin with none of it and grow (airAdvance).
 */
export function makeWeather(n, size = 20, was = null) {
  const W = n.windKt * KT, d = n.windFromDeg * DEG;
  const w = {
    windFromDeg: n.windFromDeg, windKt: n.windKt, gustKt: n.gustKt, turbulence: n.turbulence, oatDevC: n.oatDevC, seed: n.seed,
    // wind FROM d blows toward d + 180°: world x east, z south (heading 0 = −z)
    wx: -Math.sin(d) * W, wz: Math.cos(d) * W,
    sigU0: n.gustKt > n.windKt ? ((n.gustKt - n.windKt) * KT) / 3 : 0,   // peak gust ≈ mean + 3σ
    w20: Math.max(45 * KT * n.turbulence, 0.93 * W),                      // low-altitude σw = 0.1·W20
    sigHi: hiSigma(n.turbulence),
    turbOn: false, windy: false, s: 0, gu: 0, gv: 0, gw: 0, gx: 0, gy: 0, gz: 0,
    air: null,
  };
  w.turbOn = n.turbulence > 0 || w.sigU0 > 0;
  w.windy = n.windKt > 0 || n.gustKt > 0 || n.turbulence > 0 || !!n.clouds;   // (moving air: the autopilot's wind laws; an OAT- / seed-only setting is still air)
  w.steady = n.windKt > 0 || w.turbOn;   // (a wind besides the clouds' air)
  weatherReset(w);
  if (n.clouds) {
    w.air = was && was.air && sameClouds(was.air.of, n.clouds) ? was.air : makeAir(n.clouds, size);
    w.air.share = n.clouds.share;
  }
  return w;
}

/** Re-seeds the PRNG and zeroes the gust filters (model reset: a replayed flight is the same flight). */
export function weatherReset(w) {
  w.s = w.seed || 0x9e3779b9;
  w.gu = 0; w.gv = 0; w.gw = 0; w.gx = 0; w.gy = 0; w.gz = 0;
  if (w.air) airReset(w.air);
}

function next(w) {
  let s = w.s;
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
  w.s = s >>> 0;
  return w.s;
}
function gauss(w) {
  const a = next(w), b = next(w);
  return ((a & 0xffff) + (a >>> 16) + (b & 0xffff) + (b >>> 16) - 131070) * INV_SD4;
}
// implicit first-order low-pass: a = 1/(1 + V·dt/L), variance kept at σ²
function filt(g, x, sig, n) {
  const a = 1 / (1 + x);
  return a * g + sig * Math.sqrt(1 - a * a) * n;
}

/** Advances the gust filters by one substep dt at height agl (m), airspeed V (m/s) and heading psi (rad). */
export function weatherAdvance(w, dt, agl, V, psi) {
  if (!w.turbOn) return;
  const h = Math.max(agl, 3);
  let Lu, Lw, su, sw;
  if (h >= 610) { Lu = 533; Lw = 533; su = w.sigHi; sw = w.sigHi; }
  else {
    const hl = Math.min(h, 305);
    const k = 0.177 + 0.0027 * hl;
    const swl = w.turbulence > 0 ? 0.1 * w.w20 : 0;
    const Lul = hl / Math.pow(k, 1.2), sul = swl / Math.pow(k, 0.4);
    if (h <= 305) { Lu = Lul; Lw = hl; su = sul; sw = swl; }
    else {
      const f = (h - 305) / 305;
      Lu = Lul + (533 - Lul) * f; Lw = hl + (533 - hl) * f;
      su = sul + (w.sigHi - sul) * f; sw = swl + (w.sigHi - swl) * f;
    }
  }
  if (su < w.sigU0) su = w.sigU0;
  const Vf = Math.max(V, 5);
  w.gu = filt(w.gu, (Vf * dt) / Lu, su, gauss(w));
  w.gv = filt(w.gv, (Vf * dt) / (0.5 * Lu), su, gauss(w));
  w.gw = filt(w.gw, (Vf * dt) / (0.5 * Lw), sw, gauss(w));
  // u along the horizontal heading, v to the right, w up
  const s = Math.sin(psi), c = Math.cos(psi);
  w.gx = w.gu * s + w.gv * c;
  w.gz = -w.gu * c + w.gv * s;
  w.gy = w.gw;
}

/** World wind vector (m/s, the velocity of the air) at height agl: steady profile + current gust. */
export function windAt(w, agl, out) {
  const A = w.air;
  if (A && !w.steady) { out.x = A.x; out.y = A.y; out.z = A.z; return out; }   // the clouds' air alone
  const f = Math.pow(clamp(agl, 2, 300) / 10, 1 / 7);
  out.x = w.wx * f + w.gx;
  out.y = w.gy;
  out.z = w.wz * f + w.gz;
  if (A) { out.x += A.x; out.y += A.y; out.z += A.z; }
  return out;
}

// ---- the air of the clouds ----
/** The field is read this often (s): 8 m of flight at 250 m/s, where its smallest eddy measures 23 m (46 m from crest to crest); in between lies a straight line. */
const EVERY = 1 / 20;
/** The whole of that air comes or goes within this time (s): when the picture loses its clouds in flight, and near a tanker (clouds.js). */
const FADE = 3;
/** The gusts pass a standing aircraft at that speed (weather-field.js DRIFT, m/s). */
const DRIFT_V = 8;
const place = () => ({ x: 0, y: 0, z: 0, gx: 0, gz: 0, shake: 0, cloud: 0, rain: 0, snow: 0, ice: 0 });

function makeAir(clouds, size) {
  return {
    of: clouds, field: createWeatherField(clouds), size,
    share: 1, ease: 0,       // how much of this air is wanted, and how much there is: a change takes a few seconds (FADE), a reset none
    raw: place(), from: place(), to: place(), k: 0, n: 0, t: 0, px: 0, py: 0, pz: 0,
    x: 0, y: 0, z: 0,        // the air's velocity as the whole aircraft feels it (m/s)
    gx: 0, gz: 0,            // and how its rise changes to the east and to the south (1/s)
    grip: 1,                 // what the wet ground leaves of the tyres' grip
    rime: 0,                 // ice on the airframe, 0 .. 1
    shake: 0,                // how rough it is (weather-field.js), for the autopilot's speed
  };
}
/** The same clouds, whatever their share. */
function sameClouds(a, b) {
  return a.kind === b.kind && a.seed === b.seed && a.keepClear.length === b.keepClear.length
    && a.keepClear.every((p, i) => { const q = b.keepClear[i]; return p.x === q.x && p.z === q.z && p.r === q.r && p.y === q.y; });
}
function airReset(A) { A.ease = A.share; A.k = 0; A.n = 0; A.t = 0; A.x = 0; A.y = 0; A.z = 0; A.gx = 0; A.gz = 0; A.grip = 1; A.rime = 0; A.shake = 0; }

/** A start at place p, agl m over the ground: the aircraft is in that air already (its first speed is the speed through it). */
export function airStart(w, p, agl) {
  const A = w.air, a = A.field.airAt(p.x, p.y, p.z, p.y - agl, A.from, A.t), e = A.ease; A.n = 0; A.k = 0;
  A.x = a.x * e; A.y = a.y * e; A.z = a.z * e; A.gx = a.gx * e; A.gz = a.gz * e;
}

/**
 * One substep: p, v place and velocity of the aircraft, V its airspeed. The air is read ahead, where the aircraft will be; a wing is as slow to feel it
 * as it is long: the lift follows a gust within some three chords (Küssner) and the span takes the mean of what lies across it, so a small fighter gets
 * hard short knocks and an airliner long soft ones from the same air.
 */
export function airAdvance(w, dt, p, v, agl, V) {
  const A = w.air;
  if (A.ease !== A.share) { const d = dt / FADE; A.ease = A.ease < A.share ? Math.min(A.share, A.ease + d) : Math.max(A.share, A.ease - d); }
  const e = A.ease;
  if (e === 0) {   // (nothing of it: still air, a dry runway, and what ice there is melts)
    A.x = 0; A.y = 0; A.z = 0; A.gx = 0; A.gz = 0; A.grip = 1; A.shake = 0; A.rime = Math.max(0, A.rime - dt / 60); A.k = 0; A.n = 0; A.t += dt;
    return;
  }
  if (A.k >= A.n) {
    const dx = p.x - A.px, dy = p.y - A.py, dz = p.z - A.pz;
    if (A.n === 0 || dx * dx + dy * dy + dz * dz > 900) airStart(w, p, agl);   // (the first step, or set down somewhere else)
    else { const t = A.from; A.from = A.to; A.to = t; }
    const n = A.n = Math.max(1, Math.round(EVERY / dt)), T = n * dt; A.k = 0;
    A.px = p.x + v.x * T; A.py = p.y + v.y * T; A.pz = p.z + v.z * T;
    const r = A.field.airAt(A.px, A.py, A.pz, p.y - agl, A.raw, A.t + T), a = A.from, b = A.to, s = Math.max(V, DRIFT_V) * T, c = s / (A.size + s);
    b.x = a.x + (r.x - a.x) * c; b.y = a.y + (r.y - a.y) * c; b.z = a.z + (r.z - a.z) * c; b.gx = a.gx + (r.gx - a.gx) * c; b.gz = a.gz + (r.gz - a.gz) * c;
    A.shake = r.shake * e;
    A.grip = agl < 15 ? gripOf(A.field.wetAt(p.x, p.z, p.y - agl) * e) : 1;
    // ice: four minutes in the wettest cloud for the full load, gone in one below the freezing level
    A.rime = clamp(A.rime + (r.ice > 0 ? r.ice * e / 240 : p.y < 2300 ? -1 / 60 : -1 / 600) * T, 0, 1);
  }
  A.k++; A.t += dt;
  const a = A.from, b = A.to, f = A.k / A.n;
  A.x = (a.x + (b.x - a.x) * f) * e; A.y = (a.y + (b.y - a.y) * f) * e; A.z = (a.z + (b.z - a.z) * f) * e; A.gx = (a.gx + (b.gx - a.gx) * f) * e; A.gz = (a.gz + (b.gz - a.gz) * f) * e;
}

/** Max-thrust factor for the temperature deviation (K): airliners flat-rated to ISA+15, fighters not. */
export function oatThrustFactor(dT, fighter) {
  if (fighter) return clamp(1 - 0.006 * dT, 0.75, 1.08);
  return dT <= 15 ? 1 : Math.max(0.6, 1 - 0.008 * (dT - 15));
}
