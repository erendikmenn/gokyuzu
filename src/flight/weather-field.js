// The air in and around the clouds of ?hava= (docs/visual/hava.md): up- and downdraughts, gusts, rain, snow, ice and the wet ground. It reads
// the same seeded list of clouds as the picture (src/world-sf/cloud-field.js), so an aircraft is shaken where one sees the cloud. The flight models
// ask it through weather.js. Twin: rust/gokyuzu-fdm/src/weather_field.rs, bit-exact: only + - * / sqrt, floor and an integer hash, in this order.
//
//   const field = createWeatherField({ kind: 'firtina', seed: 1, keepClear });
//   field.airAt(x, y, z, ground, out, t)  out: x y z   the air's own velocity (m/s; world: x east, y up, z south), gusts included
//                                              gx gz   how its rise changes to the east and to the south (1/s): one wing rises, the tail not yet
//                                              shake   how strong the gusts are (m/s, one standard deviation: 1.5 light, 3 moderate, 6 severe)
//                                              cloud   how deep in a cloud, 0 .. 1     rain, snow, ice   0 .. 1
//
// A function of the place and of the time in the air (t, s: the gusts drift with the wind, the clouds stand), without state: the same seed flies the
// same flight. Draughts end within tens to a few hundred metres, as real ones do: that is what throws an airliner about, not how strong they are.
import { bits, createCloudField, hash, patch, SLANT, TOP } from '../world-sf/cloud-field.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (t) => t * t * (3 - 2 * t), step = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
/** How far from a severe storm the air is still rough (20 NM, FAA AIM 7-1-26), how far the list of clouds is fetched ahead, and how far
 * any other cloud can be felt, that included (m). */
const ROUGH = 37000, AHEAD = 1000, SMALL = 10000;
/** Gusts: four sizes of eddies (m) and their shares, which together fall off as real turbulence does (its energy with size^(2/3), from 320 m down to 20 m);
 * UNIT brings value noise to a standard deviation of one. An eddy dissipation rate of 0.12 m^(2/3)/s comes with every m/s of `shake`. */
const EDDY = [420, 160, 60, 23], SHARE = [0.661, 0.531, 0.421, 0.331], UNIT = 2.75;
/** The gusts drift with the wind (m/s): a helicopter that stands still feels them too. */
const DRIFT = 8;
/** A microburst blows outwards most at LAYER / sqrt(3) = 60 m over the ground (FAA AIM 7-1-24: strongest within a few hundred feet of the ground). */
const LAYER = 104;

/** Smooth noise in space, three independent values -1 .. 1 at once in `G` (one hash per corner of the lattice, ten bits for each), and how the second
 * one (the rise of the air) changes to the east and to the south (1/m). */
const G = { x: 0, y: 0, z: 0, gx: 0, gz: 0 }, TEN = 2 / 1023;
function gust(x, y, z, size, k, seed) {
  const u = x / size, v = y / size, w = z / size, i = Math.floor(u), j = Math.floor(v), l = Math.floor(w), fu = u - i, fw = w - l, a = ease(fu), t = ease(v - j), b = ease(fw);
  let sx = 0, sy = 0, sz = 0, gx = 0, gz = 0;
  for (let n = 0; n < 2; n++) {
    const c = k + (j + n) * 7, s = n === 0 ? 1 - t : t, h0 = bits(i, l, c, seed), h1 = bits(i + 1, l, c, seed), h2 = bits(i, l + 1, c, seed), h3 = bits(i + 1, l + 1, c, seed);
    const w0 = s * (1 - a) * (1 - b), w1 = s * a * (1 - b), w2 = s * (1 - a) * b, w3 = s * a * b, y0 = (h0 >>> 10) & 1023, y1 = (h1 >>> 10) & 1023, y2 = (h2 >>> 10) & 1023, y3 = (h3 >>> 10) & 1023;
    sx += w0 * (h0 & 1023) + w1 * (h1 & 1023) + w2 * (h2 & 1023) + w3 * (h3 & 1023);
    sy += w0 * y0 + w1 * y1 + w2 * y2 + w3 * y3;
    sz += w0 * ((h0 >>> 20) & 1023) + w1 * ((h1 >>> 20) & 1023) + w2 * ((h2 >>> 20) & 1023) + w3 * ((h3 >>> 20) & 1023);
    gx += s * ((y1 - y0) * (1 - b) + (y3 - y2) * b); gz += s * ((y2 - y0) * (1 - a) + (y3 - y1) * a);
  }
  G.x = sx * TEN - 1; G.y = sy * TEN - 1; G.z = sz * TEN - 1;
  G.gx = gx * TEN * (6 * fu * (1 - fu) / size); G.gz = gz * TEN * (6 * fw * (1 - fw) / size);   // (6 f (1 - f): the slope of ease)
}

/** A column of air: 1 inside, 0 outside, over an edge of `edge` m; just outside a weaker flow the other way, which feeds or drains it. */
function column(d, r, edge) {
  if (d >= r * 1.7 + edge) return 0;
  return 1 - step(r - edge * 0.5, r + edge * 0.5, d) - 0.2 * step(r, r + edge, d) * (1 - step(r * 1.25, r * 1.7 + edge, d));
}

/** How steep that edge is at d (1/m). */
function columnSlope(d, r, edge) { const t = (d - r + edge * 0.5) / edge; return t > 0 && t < 1 ? -6 * t * (1 - t) / edge : 0; }

/** What a cloud does to the air, worked out once: { up, upR, upX, upZ, down, downR, downX, downZ, rough, burst, burstR, burstX, burstZ, own: how far these reach, far: nothing of it is felt further away }. A cloud that rains hard has one microburst (`burst`, m/s: how
 * fast it blows outwards) where its densest rain meets the ground. */
function draughts(c, wind, seed, rains) {
  if (c.air) return c.air;
  const a = c.air = airOf(c, wind, seed, rains); a.all = a.close = a.low = a.bases = null; a.n = 0; a.cx = a.cy = a.cz = 1e12;
  a.own = Math.max(c.r * 1.7, a.burst > 0 ? c.r * 0.1 + SLANT * 0.8 * c.base + 5 * a.burstR : 0);
  a.far = Math.max(c.reach, c.kind === 'storm' ? ROUGH + c.r : 0, a.own);
  return a;
}
/** Its rising air stands where the picture has its trunk (measured over the puffs of many clouds: next to none of it outside), its falling air downwind, in the rain, with half a
 * kilometre and more between the two: side by side they were a wall of 40 m/s. */
function airOf(c, wind, seed, rains) {
  const i = Math.floor(c.x / 50), j = Math.floor(c.z / 50), u = hash(i, j, 1300, seed), v = hash(i, j, 1301, seed), high = c.top - c.base;
  const p = hash(i, j, 1302, seed), q = hash(i, j, 1303, seed), on = c.r * 0.1 + SLANT * 0.8 * c.base, burstX = c.x + wind.x * on, burstZ = c.z + wind.z * on;
  if (c.kind === 'storm') return { burst: 10 + 6 * p, burstR: 700 + 400 * q, burstX, burstZ, up: 14 + 8 * u, upR: c.r * 0.33, upX: c.x - wind.x * c.r * 0.1, upZ: c.z - wind.z * c.r * 0.1, down: 7 + 6 * v, downR: c.r * 0.3, downX: c.x + wind.x * c.r * 0.66, downZ: c.z + wind.z * c.r * 0.66, rough: 4.4 + 1.2 * u };
  if (c.kind === 'tower') { const g = clamp((high - 2200) / 3600, 0, 1); return { burst: rains && g > 0.5 ? 5 + 3 * p : 0, burstR: 600 + 300 * q, burstX, burstZ, up: 5 + 6 * g + 2 * u, upR: c.r * 0.4, upX: c.x + wind.x * c.r * 0.06, upZ: c.z + wind.z * c.r * 0.06, down: g * (2 + 3 * v), downR: c.r * 0.35, downX: c.x + wind.x * c.r * 0.75, downZ: c.z + wind.z * c.r * 0.75, rough: 2.3 + 1.2 * g }; }
  const g = clamp((c.r - 650) / 1850, 0, 1); return { burst: 0, burstR: 1, burstX: 0, burstZ: 0, up: 2 + 3.5 * g + 1.5 * u, upR: c.r * 0.4, upX: c.x, upZ: c.z, down: 0, downR: 0, downX: 0, downZ: 0, rough: 1.3 + g };
}

/**
 * The puffs of a cloud that can matter within CLOSE metres: a storm has hundreds, and one flies through a few. Changes no result. They are kept as plain
 * numbers in a row (nine a puff): read once in a while from the far end of the memory, objects of boxed numbers cost more than all the rest here.
 */
const CLOSE = 200, NINE = 9;
function close(c, x, y, z) {
  const a = c.air, dx = x - a.cx, dy = y - a.cy, dz = z - a.cz; if (dx * dx + dy * dy + dz * dz <= CLOSE * CLOSE) return a;
  if (!a.all) { a.all = new Float64Array(c.puffs.length * NINE); a.close = new Float64Array(c.puffs.length * NINE); c.puffs.forEach((p, i) => a.all.set([p.x, p.y, p.z, p.rx, p.ry, p.rz, p.c, p.s, p.wisp], i * NINE)); a.bases = Float64Array.from(c.puffs, (p) => p.base); a.low = new Float64Array(c.puffs.length); }
  a.cx = x; a.cy = y; a.cz = z; a.n = 0; const { all } = a;
  for (let i = 0, k = 0; k < all.length; i++, k += NINE) {
    const u = x - all[k], v = y - all[k + 1], w = z - all[k + 2], r = Math.max(all[k + 3], all[k + 4], all[k + 5]) + CLOSE; if (u * u + v * v + w * w >= r * r) continue;
    for (let q = 0; q < NINE; q++) a.close[a.n * NINE + q] = all[k + q];
    a.low[a.n++] = a.bases[i];
  }
  return a;
}

/** How deep a place lies in the puffs of a cloud, 0 .. 1 (150 m from the skin it is full); torn ice counts for less. */
function inside(c, x, y, z) {
  const { close: p, low, n } = close(c, x, y, z); let most = 0;
  for (let i = 0, k = 0; i < n; i++, k += NINE) {
    if (y < low[i]) continue;
    const dx = x - p[k], dy = y - p[k + 1], dz = z - p[k + 2], rx = p[k + 3], ry = p[k + 4], rz = p[k + 5], cos = p[k + 6], sin = p[k + 7];
    const u = (dx * cos + dz * sin) / rx, v = dy / ry, w = (dz * cos - dx * sin) / rz, q = u * u + v * v + w * w; if (q >= 1) continue;
    const least = Math.min(rx, ry, rz), d = clamp((1 - Math.sqrt(q)) * least / 150, 0, 1) * (1 - 0.7 * p[k + 8]); if (d > most) most = d;
  }
  return most;
}

/** @param {{kind: string, seed?: number, keepClear?: {x: number, z: number, r: number}[]}} o  the same three as for the picture */
export function createWeatherField({ kind, seed = 1, keepClear = [] }) {
  const field = createCloudField({ kind, seed, keepClear }), { wind, recipe, rains } = field; let near = [], shafts = [], nx = NaN, nz = NaN;
  /** The clouds that matter around a place. Which place it was asked for does not show in any result: a cloud too far away adds nothing. */
  function around(x, z) {
    const dx = x - nx, dz = z - nz; if (dx * dx + dz * dz <= AHEAD * AHEAD) return near;
    nx = x; nz = z;
    const get = (m, storms) => field.cells(x - m, z - m, x + m, z + m, storms).filter((c) => { const a = c.x - x, b = c.z - z, far = draughts(c, wind, seed, rains).far + AHEAD; return a * a + b * b < far * far; });
    near = get(ROUGH + AHEAD, true).concat(get(SMALL, false));
    const k = AHEAD + 2500; shafts = field.shafts(x - k, z - k, x + k, z + k);   // (rain drifts at most 0.75 x 3,000 m)
    return near;
  }
  return {
    field,
    airAt(x, y, z, ground, out, t = 0) {
      let vx = 0, vy = 0, vz = 0, gx = 0, gz = 0, shake = 0, cloud = 0; const agl = y - ground > 0 ? y - ground : 0, floor = step(0, 450, agl);   // (air cannot blow through the ground)
      for (const c of around(x, z)) {
        const a = c.air, dx = x - c.x, dz = z - c.z, dd = dx * dx + dz * dz; if (dd >= a.far * a.far) continue;
        const d = Math.sqrt(dd), storm = c.kind === 'storm';
        let up = 0;
        if (dd < a.own * a.own) {
          // the rising air: from the ground to a little under the top
          const ux = x - a.upX, uz = z - a.upZ, ud = Math.sqrt(ux * ux + uz * uz); up = column(ud, a.upR, 60 + a.upR * 0.07);
          if (up !== 0) { const h = floor * (0.35 + 0.65 * step(c.base * 0.35, c.base, y)) * (1 - step(c.top - (storm ? 2600 : 500), c.top - (storm ? 900 : 0), y)), s = a.up * h * (0.8 + 0.35 * patch(x, z, 700, 31, seed)), e = columnSlope(ud, a.upR, 60 + a.upR * 0.07); vy += s * up; if (e !== 0) { gx += s * e * ux / ud; gz += s * e * uz / ud; } }
          // the falling air: in the rain, from the middle of the cloud down; it spreads out over the ground
          if (a.down > 0) {
            const sx = x - a.downX, sz = z - a.downZ, sd = Math.sqrt(sx * sx + sz * sz), down = column(sd, a.downR, 60 + a.downR * 0.07), h = 1 - step(c.base + 2500, c.base + 4500, y);
            if (down !== 0) { const s = a.down * h * floor * (0.8 + 0.35 * patch(x, z, 700, 32, seed)), e = columnSlope(sd, a.downR, 60 + a.downR * 0.07); vy -= s * down; if (e !== 0) { gx -= s * e * sx / sd; gz -= s * e * sz / sd; } }
            const out0 = a.down * 0.9 * (1 - step(120, 700, agl)) * step(0, a.downR, sd) * (1 - step(a.downR, a.downR * 2.4, sd)); if (out0 > 0 && sd > 1) { vx += out0 * sx / sd; vz += out0 * sz / sd; }
          }
          // the microburst: air falls into a layer near the ground and leaves it sideways. The two are one flow (nothing is lost between them), so an aircraft
          // that crosses it meets a head wind, a sink and a tail wind. It comes out of the cloud: nothing of it above, to the last bit, or the flight up
          // there would hang on how finely the ground below is drawn
          if (a.burst > 0 && y < c.base + 1500) {
            const bx = x - a.burstX, bz = z - a.burstZ, q = (bx * bx + bz * bz) / (a.burstR * a.burstR);
            if (q < 25) {
              const s = a.burst * (1 - step(9, 25, q)) * (1 - step(c.base, c.base + 1500, y)) / a.burstR, w = 1 / (1 + q), t = agl / LAYER, n = 1 / (1 + t * t), o = s * 6.1584 * w * t * n * n;
              vx += o * bx; vz += o * bz; vy -= s * 6.1584 * w * w * LAYER * t * t * n;
            }
          }
        }
        // rough air: in the cloud, in its draughts, and around a storm for 20 NM, more under and behind its anvil
        const deep = d < c.reach && y > c.base - 200 && y < c.top + 200 ? inside(c, x, y, z) : 0; if (deep > cloud) cloud = deep;
        let s = a.rough * Math.max(deep, up > 0 ? 0.6 * up * floor * (1 - step(c.top, c.top + 600, y)) : 0);
        if (storm) { const t = clamp(1 - (d - c.r) / ROUGH, 0, 1), ahead = d > 1 ? (dx * wind.x + dz * wind.z) / d : 0, e = 1.2 * t * t * t * (1 + 0.35 * ahead) * step(0, 1200, agl) * (1 - step(c.top + 500, c.top + 2500, y)); if (e > s) s = e; }
        if (s > shake) shake = s;
      }
      for (const s of recipe.decks) if (y > s.base && y < s.base + s.thick) { const e = 0.45 * s.cover; if (e > shake) shake = e; }
      // what falls takes air down with it and cools it: 2 m/s in the heaviest rain, and it is never quite smooth there
      const r = field.fallAt(x, y, z, shafts), rate = y < r.top ? r.rate : 0, snow = clamp((y - 2100) / 700, 0, 1);
      if (rate > 0) { vy -= 2 * rate * rate * floor; if (1.1 * rate > shake) shake = 1.1 * rate; }
      if (shake > 0) {
        const ex = x - wind.x * DRIFT * t, ez = z - wind.z * DRIFT * t;
        for (let n = 0; n < EDDY.length; n++) {
          const g = shake * SHARE[n] * UNIT, f = g * floor; gust(ex, y, ez, EDDY[n], 2000 + n * 100000, seed);
          vx += g * G.x; vz += g * G.z; vy += f * G.y; gx += f * G.gx; gz += f * G.gz;
        }
      }
      out.x = vx; out.y = vy; out.z = vz; out.gx = gx; out.gz = gz; out.shake = shake; out.cloud = cloud; out.rain = rate * (1 - snow); out.snow = rate * snow;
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
