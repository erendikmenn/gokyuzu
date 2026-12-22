// The air in and around the clouds of ?hava= (docs/visual/hava.md): up- and downdraughts, gusts, rain, snow, ice and the wet ground. It reads
// the same seeded list of clouds as the picture (src/world-sf/cloud-field.js), so an aircraft is shaken where one sees the cloud. Not wired
// into the flight models yet. Twin: rust/gokyuzu-fdm/src/weather_field.rs, bit-exact: only + - * / sqrt, floor and an integer hash, in this order.
//
//   const field = createWeatherField({ kind: 'firtina', seed: 1, keepClear });
//   field.airAt(x, y, z, ground, out)   out: x y z   the air's own velocity (m/s; world: x east, y up, z south), gusts included
//                                            shake   how strong the gusts are (m/s, one standard deviation: 1.5 light, 3 moderate, 6 severe)
//                                            cloud   how deep in a cloud, 0 .. 1     rain, snow, ice   0 .. 1
//
// Everything is a function of the place alone, no state and no time: the same seed flies the same flight, two aircraft side by side feel the same
// gust, and a wing feels another one than the tail when each is asked for its own place. Draughts end within tens to a few hundred metres,
// as real ones do: that is what throws an airliner about, not how strong they are.
import { createCloudField, hash, patch, TOP } from '../world-sf/cloud-field.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (t) => t * t * (3 - 2 * t), step = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
/** How far from a severe storm the air is still rough (20 NM, FAA AIM 7-1-27), and how far the list of clouds is fetched ahead (m). */
const ROUGH = 37000, AHEAD = 1000;
/** Gusts: three sizes of eddies (m) and their shares; the last number brings value noise to a standard deviation of one. */
const EDDY = [420, 150, 55], SHARE = [0.72, 0.55, 0.32], UNIT = 2.75;

/** Smooth noise in space, -1 .. 1: patch() on two levels. */
function eddy(x, y, z, size, k, seed) {
  const v = y / size, j = Math.floor(v), t = ease(v - j), a = patch(x, z, size, k + j * 7, seed), b = patch(x, z, size, k + (j + 1) * 7, seed);
  return (a + (b - a) * t) * 2 - 1;
}

/** A column of air: 1 inside, 0 outside, over an edge of `edge` m; just outside a weaker flow the other way, which feeds or drains it. */
function column(d, r, edge) {
  if (d >= r * 1.7 + edge) return 0;
  return 1 - step(r - edge * 0.5, r + edge * 0.5, d) - 0.2 * step(r, r + edge, d) * (1 - step(r * 1.25, r * 1.7 + edge, d));
}

/** What a cloud does to the air, worked out once: { up, upR, upX, upZ, down, downR, downX, downZ, rough }. */
function draughts(c, wind, seed) {
  if (c.air) return c.air;
  const i = Math.floor(c.x / 50), j = Math.floor(c.z / 50), u = hash(i, j, 1300, seed), v = hash(i, j, 1301, seed), high = c.top - c.base;
  if (c.kind === 'storm') return (c.air = { up: 14 + 8 * u, upR: c.r * 0.42, upX: c.x - wind.x * c.r * 0.3, upZ: c.z - wind.z * c.r * 0.3, down: 7 + 6 * v, downR: c.r * 0.45, downX: c.x + wind.x * c.r * 0.35, downZ: c.z + wind.z * c.r * 0.35, rough: 4.6 + 1.4 * u });
  if (c.kind === 'tower') { const g = clamp((high - 2200) / 3600, 0, 1); return (c.air = { up: 5 + 6 * g + 2 * u, upR: c.r * 0.5, upX: c.x, upZ: c.z, down: g * (2 + 3 * v), downR: c.r * 0.35, downX: c.x + wind.x * c.r * 0.75, downZ: c.z + wind.z * c.r * 0.75, rough: 1.7 + 1.5 * g }); }
  const g = clamp((c.r - 650) / 1850, 0, 1); return (c.air = { up: 2 + 3.5 * g + 1.5 * u, upR: c.r * 0.6, upX: c.x, upZ: c.z, down: 0, downR: 0, downX: 0, downZ: 0, rough: 0.9 + 0.7 * g });
}

/** How deep a place lies in the puffs of a cloud, 0 .. 1 (150 m from the skin it is full); torn ice counts for less. */
function inside(c, x, y, z) {
  let most = 0;
  for (const p of c.puffs) {
    if (y < p.base) continue;
    const dx = x - p.x, dy = y - p.y, dz = z - p.z, u = (dx * p.c + dz * p.s) / p.rx, v = dy / p.ry, w = (dz * p.c - dx * p.s) / p.rz, q = u * u + v * v + w * w; if (q >= 1) continue;
    const least = Math.min(p.rx, p.ry, p.rz), d = clamp((1 - Math.sqrt(q)) * least / 150, 0, 1) * (1 - 0.7 * p.wisp); if (d > most) most = d;
  }
  return most;
}

/** @param {{kind: string, seed?: number, keepClear?: {x: number, z: number, r: number}[]}} o  the same three as for the picture */
export function createWeatherField({ kind, seed = 1, keepClear = [] }) {
  const field = createCloudField({ kind, seed, keepClear }), { wind, recipe } = field; let near = [], shafts = [], nx = NaN, nz = NaN;
  /** The clouds that matter around a place. Which place it was asked for does not show in any result: a cloud too far away adds nothing. */
  function around(x, z) {
    const dx = x - nx, dz = z - nz; if (dx * dx + dz * dz <= AHEAD * AHEAD) return near;
    nx = x; nz = z; const m = ROUGH + AHEAD;
    near = field.cells(x - m, z - m, x + m, z + m).filter((c) => { const a = c.x - x, b = c.z - z, far = (c.kind === 'storm' ? Math.max(ROUGH + c.r, c.reach) : Math.max(c.reach, c.r * 2.6)) + AHEAD; return a * a + b * b < far * far; });
    const k = AHEAD + 2500; shafts = field.shafts(x - k, z - k, x + k, z + k);   // (rain drifts at most 0.75 x 3,000 m)
    return near;
  }
  return {
    field,
    airAt(x, y, z, ground, out) {
      let vx = 0, vy = 0, vz = 0, shake = 0, cloud = 0; const agl = y - ground > 0 ? y - ground : 0, floor = step(0, 450, agl);   // (air cannot blow through the ground)
      for (const c of around(x, z)) {
        const a = draughts(c, wind, seed), dx = x - c.x, dz = z - c.z, d = Math.sqrt(dx * dx + dz * dz), storm = c.kind === 'storm';
        // the rising air: from the ground to a little under the top
        const ux = x - a.upX, uz = z - a.upZ, ud = Math.sqrt(ux * ux + uz * uz), up = column(ud, a.upR, 60 + a.upR * 0.07);
        if (up !== 0) { const h = floor * (0.35 + 0.65 * step(c.base * 0.35, c.base, y)) * (1 - step(c.top - (storm ? 2600 : 500), c.top - (storm ? 900 : 0), y)); vy += a.up * up * h * (0.8 + 0.35 * patch(x, z, 700, 31, seed)); }
        // the falling air: in the rain, from the middle of the cloud down; it spreads out over the ground
        if (a.down > 0) {
          const sx = x - a.downX, sz = z - a.downZ, sd = Math.sqrt(sx * sx + sz * sz), down = column(sd, a.downR, 60 + a.downR * 0.07), h = 1 - step(c.base + 2500, c.base + 4500, y);
          if (down !== 0) vy -= a.down * down * h * floor * (0.8 + 0.35 * patch(x, z, 700, 32, seed));
          const out0 = a.down * 0.9 * (1 - step(120, 700, agl)) * step(0, a.downR, sd) * (1 - step(a.downR, a.downR * 2.4, sd)); if (out0 > 0 && sd > 1) { vx += out0 * sx / sd; vz += out0 * sz / sd; }
        }
        // rough air: in the cloud, in its draughts, and around a storm for 20 NM, more under and behind its anvil
        const deep = d < c.reach && y > c.base - 200 && y < c.top + 200 ? inside(c, x, y, z) : 0; if (deep > cloud) cloud = deep;
        let s = a.rough * Math.max(deep, up > 0 ? 0.6 * up * floor * (1 - step(c.top, c.top + 600, y)) : 0);
        if (storm) { const t = clamp(1 - (d - c.r) / ROUGH, 0, 1), ahead = d > 1 ? (dx * wind.x + dz * wind.z) / d : 0, e = 2.3 * t * t * t * (1 + 0.35 * ahead) * step(0, 1200, agl) * (1 - step(c.top + 500, c.top + 2500, y)); if (e > s) s = e; }
        if (s > shake) shake = s;
      }
      for (const s of recipe.decks) if (y > s.base && y < s.base + s.thick) { const e = 0.45 * s.cover; if (e > shake) shake = e; }
      if (shake > 0) for (let n = 0; n < 3; n++) {
        const g = shake * SHARE[n] * UNIT, k = 2000 + n * 100000;
        vx += g * eddy(x, y, z, EDDY[n], k, seed); vy += g * floor * eddy(x, y, z, EDDY[n], k + 30000, seed); vz += g * eddy(x, y, z, EDDY[n], k + 60000, seed);
      }
      const r = field.fallAt(x, y, z, shafts), rate = y < r.top ? r.rate : 0, snow = clamp((y - 2100) / 700, 0, 1);
      out.x = vx; out.y = vy; out.z = vz; out.shake = shake; out.cloud = cloud; out.rain = rate * (1 - snow); out.snow = rate * snow;
      out.ice = cloud * step(2300, 3000, y) * (1 - step(5200, 7000, y));   // (water below freezing: 0 to -20 °C and a little colder; higher up it is ice already and does not stick)
      return out;
    },
    /** How wet the ground is, 0 dry .. 1 wet, 1 .. 2 water stands on it: the same place and measure as in the picture. */
    wetAt(x, z, ground) { around(x, z); const { rate } = field.fallAt(x, ground, z, shafts); return step(0.02, 0.22, rate) + step(0.55, 0.95, rate); },
  };
}

/** What is left of a tyre's grip on ground that wet: landing distance x 1.32 on a wet runway, x 1.74 with standing water (FAA AC 91-79B table 3-1). */
export const gripOf = (wet) => 1 / (1 + 0.32 * clamp(wet, 0, 1) + 0.42 * clamp(wet - 1, 0, 1));
export { TOP };
