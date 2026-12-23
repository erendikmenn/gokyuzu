// The belly tank of the firefighting T-70 and what falls from it (no picture: view.js, fx.js). Numbers:
//   2,500 l a drop: the forest service's own figure for its T-70 (ogm.gov.tr, tarimorman.gov.tr)
//   the snorkel's pump: 3,785 l in 40-45 s (Kawak, Lockheed Martin Firehawk) → 2,500 l in about 28 s
//   the snorkel hangs 3.7-6 m below the tank (12 ft Kawak, 20 ft the first Firehawk): a hover of a few metres
//   the drop: metered doors keep the coverage even; the makers rate it at 70 kt and 70 ft. Its length here is about 110 m
//   whatever the speed (the computer opens the doors less when you fly slower), its width grows with the height (estimate)
import { clamp } from '../../util.js';

export const TANK = { litres: 2500, rate: 3785 / 42.5, spin: 1.5, swath: 110, minT: 2.4, maxT: 6 };

export function createTank() {
  const k = {
    litres: 0, pump: 0, dropping: 0, rate: 0,
    reset(l) { k.litres = l; k.pump = 0; k.dropping = 0; k.rate = 0; },
    get full() { return k.litres >= TANK.litres - 0.5; },
    /** wet: the hose is in the water. The pump takes a moment to start. */
    fill(dt, wet) {
      k.pump = clamp(k.pump + (wet && !k.full ? dt : -dt * 2) / TANK.spin, 0, 1);
      if (wet && k.pump > 0) k.litres = Math.min(TANK.litres, k.litres + TANK.rate * k.pump * dt);
    },
    /** Open the doors at ground speed gs: emptied over about swath metres. */
    open(gs) {
      if (k.dropping > 0 || k.litres < 50) return 0;
      k.dropping = clamp(TANK.swath / Math.max(1, gs), TANK.minT, TANK.maxT);
      k.rate = k.litres / k.dropping;
      return k.dropping;
    },
    update(dt) {
      if (k.dropping <= 0 || !(dt > 0)) return 0;
      const out = Math.min(k.litres, k.rate * dt);
      k.litres -= out; k.dropping -= dt;
      if (k.dropping <= 0) { k.dropping = 0; k.litres = 0; }
      return out;
    },
  };
  return k;
}

const TAU = 1.15;   // s: the falling water loses the aircraft's speed (an estimate: a mass of drops, not a stone)
/** Fall time from h metres: free fall, slowed as the sheet breaks up. */
export const fallTime = (h) => Math.sqrt(2 * Math.max(0, h) / 9.81) * (1 + Math.max(0, h) * 0.004);

/** Half width of the falling sheet when it lands (one sigma, m) and what of it lands at all, from h metres. */
const spread = (h) => 7 + 0.15 * Math.max(0, h);                          // from 40 m: most of it in a strip some 26-30 m wide
const lands = (h) => clamp(1 - Math.max(0, h - 42) * 0.012, 0.25, 1);     // from high up much of it drifts off as mist
/** Where water let go at (x, z), h over the ground, with velocity (vx, vz) in wind (wx, wz) comes down → out { x, z, t, sig, part }. */
export function landing(x, z, h, vx, vz, wx, wz, out) {
  const t = fallTime(h), carry = TAU * (1 - Math.exp(-t / TAU)), blown = (t - carry) * 0.8;
  out.x = x + vx * carry + wx * blown; out.z = z + vz * carry + wz * blown;
  out.t = t; out.sig = spread(h); out.part = lands(h);
  return out;
}

/**
 * Where a whole drop let go now would land: a strip along the flight path. set(...) then depth(x, z) → l/m2, no allocation.
 * (The drop itself falls in packets along the way really flown: index.js; the two agree on a straight run.)
 */
export function createFootprint() {
  let dx = 1, dz = 0, len = 1, peak = 0; const p = { x: 0, z: 0, t: 0, sig: 5, part: 1 };
  return {
    set(x, z, h, vx, vz, wx, wz, litres, T) {
      const gs = Math.hypot(vx, vz);
      if (gs > 1) { dx = vx / gs; dz = vz / gs; }
      landing(x, z, h, vx, vz, wx, wz, p);
      len = Math.max(2, gs * T);
      peak = (litres * p.part) / ((len + 2.5 * p.sig) * 2.507 * p.sig);
      return this;
    },
    depth(px, pz) {
      const ex = px - p.x, ez = pz - p.z, a = ex * dx + ez * dz, b = ez * dx - ex * dz;
      const over = a < 0 ? -a : a > len ? a - len : 0, q = (b * b + over * over) / (2 * p.sig * p.sig);
      return q > 6 ? 0 : peak * Math.exp(-q);
    },
    get length() { return len; }, get sig() { return p.sig; }, get peak() { return peak; },
  };
}
