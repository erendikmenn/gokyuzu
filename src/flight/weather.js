// Weather for the flight models: steady wind with a boundary-layer profile, Dryden turbulence (MIL-F-8785C, first
// order on all three axes) and an ISA temperature deviation. Twin: rust/gokyuzu-fdm/src/weather.rs (bit-exact: the
// same operations in the same order; the PRNG is a 32-bit xorshift, the Gaussian a sum of four 16-bit uniforms).
//
//   model.setWeather({ windFromDeg, windKt, gustKt, turbulence, oatDevC, seed })   null / undefined: off (bit-identical
//   to the model without weather: no new arithmetic runs)
//
// Wind is given at 10 m AGL (the METAR height) and grows with the 1/7 power law up to 300 m AGL, constant above.
// The air data use vel − (wind + gust); ground contact, ground speed, track and navigation stay inertial.
import { clamp } from './fixedwing-util.js';

const KT = 0.514444, DEG = Math.PI / 180;
const INV_SD4 = 1 / 37837.23;          // 1 / sd of a sum of four uniform 16-bit integers
export const TURB_LEVELS = { none: 0, light: 0.33, moderate: 0.67, severe: 1 };

const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** Plain weather settings from user input (strings for the turbulence level allowed); null when `cfg` is empty. */
export function normalizeWeather(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  const t = typeof cfg.turbulence === 'string' ? (Object.hasOwn(TURB_LEVELS, cfg.turbulence) ? TURB_LEVELS[cfg.turbulence] : 0) : clamp(num(cfg.turbulence), 0, 1);
  return {
    windFromDeg: num(cfg.windFromDeg), windKt: Math.max(0, num(cfg.windKt)), gustKt: Math.max(0, num(cfg.gustKt)),
    turbulence: t, oatDevC: clamp(num(cfg.oatDevC), -40, 40), seed: num(cfg.seed) >>> 0,
  };
}

// high-altitude σ (m/s) by intensity: light 1.5, moderate 3, severe 6 (5 / 10 / 20 ft/s)
function hiSigma(t) {
  if (t <= 0.33) return (t / 0.33) * 1.5;
  if (t <= 0.67) return 1.5 + ((t - 0.33) / 0.34) * 1.5;
  return 3 + ((t - 0.67) / 0.33) * 3;
}

/** Weather state from normalized settings (see normalizeWeather). */
export function makeWeather(n) {
  const W = n.windKt * KT, d = n.windFromDeg * DEG;
  const w = {
    windFromDeg: n.windFromDeg, windKt: n.windKt, gustKt: n.gustKt, turbulence: n.turbulence, oatDevC: n.oatDevC, seed: n.seed,
    // wind FROM d blows toward d + 180°: world x east, z south (heading 0 = −z)
    wx: -Math.sin(d) * W, wz: Math.cos(d) * W,
    sigU0: n.gustKt > n.windKt ? ((n.gustKt - n.windKt) * KT) / 3 : 0,   // peak gust ≈ mean + 3σ
    w20: Math.max(45 * KT * n.turbulence, 0.93 * W),                      // low-altitude σw = 0.1·W20
    sigHi: hiSigma(n.turbulence),
    turbOn: false, windy: false, s: 0, gu: 0, gv: 0, gw: 0, gx: 0, gy: 0, gz: 0,
  };
  w.turbOn = n.turbulence > 0 || w.sigU0 > 0;
  w.windy = n.windKt > 0 || n.gustKt > 0 || n.turbulence > 0;   // (moving air: the autopilot's wind laws; an OAT- / seed-only setting is still air)
  weatherReset(w);
  return w;
}

/** Re-seeds the PRNG and zeroes the gust filters (model reset: a replayed flight is the same flight). */
export function weatherReset(w) {
  w.s = w.seed || 0x9e3779b9;
  w.gu = 0; w.gv = 0; w.gw = 0; w.gx = 0; w.gy = 0; w.gz = 0;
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
  const f = Math.pow(clamp(agl, 2, 300) / 10, 1 / 7);
  out.x = w.wx * f + w.gx;
  out.y = w.gy;
  out.z = w.wz * f + w.gz;
  return out;
}

/** Max-thrust factor for the temperature deviation (K): airliners flat-rated to ISA+15, fighters not. */
export function oatThrustFactor(dT, fighter) {
  if (fighter) return clamp(1 - 0.006 * dT, 0.75, 1.08);
  return dT <= 15 ? 1 : Math.max(0.6, 1 - 0.008 * (dT - 15));
}
