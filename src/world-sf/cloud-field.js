// The weather as a list: which cloud stands where (docs/visual/hava.md). Pure and seeded: the same weather, seed and place give the same
// clouds on every machine. The picture (cloud-volume.js) is made from this list and the flight model is meant to read the same one, so it
// uses only + - * / sqrt and an integer hash (a Rust twin can follow bit by bit) and knows nothing of three.js.
//
// A cell is one cloud: { kind, x, z, r, base, top, puffs }. Its body is a handful of puffs, ellipsoids { x, y, z, rx, ry, rz, c, s, base,
// wisp, size }: (c, s) the direction of rx on the ground, base the flat underside (m), wisp 0 = hard lobes .. 1 = torn ice, size 0.2 .. 1
// how large the lobes on it are. Sheets (decks) have no cells: a base, a thickness and how much of the sky they cover.

/** Integer hash of a lattice place -> 0 .. 1. */
export function hash(i, j, k, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177) ^ Math.imul(seed, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const mix = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Smooth noise over the ground, 0 .. 1, one lattice step = `size` m. */
export function patch(x, z, size, k, seed) {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j);
  return mix(mix(hash(i, j, k, seed), hash(i + 1, j, k, seed), a), mix(hash(i, j + 1, k, seed), hash(i + 1, j + 1, k, seed), a), b);
}

/** What each weather is made of. Lattices: step (m) between cells, share of the places taken, kind, and ranges for r, base and height. */
export const RECIPES = {
  parcali: {
    lattices: [
      { kind: 'tower', step: 11000, share: 0.42, r: [1500, 3200], base: [1700, 2500], high: [2200, 5200] },
      { kind: 'heap', step: 3200, share: 0.55, r: [650, 2500], base: [1700, 2500], high: [420, 1700] },
    ],
    decks: [{ base: 5200, thick: 420, cover: 0.34, size: 0.4, wisp: 0.15 }], cirrus: { at: 9600, thick: 0.32, cover: 0.6 },
  },
  kapali: {
    lattices: [{ kind: 'tower', step: 15000, share: 0.5, r: [1500, 3000], base: [3900, 4200], high: [1900, 3200] }],
    decks: [{ base: 4100, thick: 1400, cover: 0.82, size: 1, wisp: 0 }], cirrus: { at: 9800, thick: 0.25, cover: 0.45 },
  },
  yagmur: {
    lattices: [{ kind: 'tower', step: 14000, share: 0.6, r: [1800, 3400], base: [1650, 1850], high: [3700, 5800] }],
    decks: [{ base: 1750, thick: 2900, cover: 0.95, size: 0.9, wisp: 0.05 }], cirrus: { at: 9800, thick: 0.4, cover: 0.7 },
  },
  firtina: {
    lattices: [
      { kind: 'storm', step: 38000, share: 0.62, r: [4200, 6800], base: [1500, 1900], high: [8600, 10000] },
      { kind: 'tower', step: 10000, share: 0.4, r: [1600, 3300], base: [1600, 2100], high: [2400, 5800] },
      { kind: 'heap', step: 3400, share: 0.55, r: [650, 2300], base: [1600, 2100], high: [420, 1500] },
    ],
    decks: [{ base: 4700, thick: 600, cover: 0.38, size: 0.5, wisp: 0.1 }], cirrus: { at: 10300, thick: 0.26, cover: 0.5 },
  },
};
/** No cloud reaches higher (m). */
export const TOP = 12600;

/** Direction the high wind blows to (storm anvils, leaning towers): one for the whole weather. */
export const windOf = (seed) => { const a = hash(3, 1, 4, seed) * 2 - 1, b = hash(1, 5, 9, seed) * 0.9 + 0.1, n = Math.sqrt(a * a + b * b); return { x: b / n, z: a / n }; };

function puffsOf(cell, rnd, wind) {
  const { kind, x, z, r, base, top } = cell, out = [], high = top - base;
  // (a direction without sin / cos: a random point in the ring 0.2 .. 1)
  const turn = () => { for (;;) { const a = rnd() * 2 - 1, b = rnd() * 2 - 1, n = a * a + b * b; if (n > 0.04 && n <= 1) { const s = Math.sqrt(n); return [a / s, b / s, s]; } } };
  const add = (px, py, pz, rx, ry, rz = rx, o = {}) => out.push({ x: px, y: py, z: pz, rx, ry, rz, c: o.c ?? 1, s: o.s ?? 0, base: o.base ?? base, wisp: o.wisp ?? 0, size: o.size ?? clamp(rx / 1100, 0.22, 1) });
  /** One turret: a column of puffs from the base to `up`, wide at the foot, waisted, with a bulging head. */
  const turret = (tx, tz, w, up, lean) => {
    const n = Math.max(2, Math.round((up - base) / (w * 0.75)));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, head = k === n - 1, q = w * (head ? 0.8 + 0.28 * rnd() : mix(1.2, 0.84, f) * (0.85 + 0.35 * rnd()));
      const [a, b, s] = turn(), off = w * 0.34 * s, y = base + (up - base) * f - (head ? q * 0.3 : 0);
      add(tx + a * off + wind.x * lean * f * f, Math.min(y, up - q * 0.75), tz + b * off + wind.z * lean * f * f, q, q * (0.78 + 0.25 * rnd()));
    }
  };
  if (kind === 'heap') {
    // a fair-weather cloud: wider than high, one flat underside, many small domes on it, the highest near the middle, scraps around
    const [c, d] = turn(), n = 9 + Math.floor(rnd() * 5 + r / 260), long = r * (0.8 + 0.5 * rnd()), wide = r * (0.4 + 0.35 * rnd()), hump = (rnd() * 2 - 1) * 0.4;
    for (let k = 0; k < n; k++) {
      const [a, b, s] = turn(), f = k < 2 ? 0.25 * s : s, u = a * f * long + hump * long * (1 - f), v = b * f * wide;
      const up = high * (1 - 0.72 * f * f) * (0.5 + 0.6 * rnd()), q = Math.max(150, r * mix(0.36, 0.17, f) * (0.75 + 0.5 * rnd()));
      add(x + c * u - d * v, base + up * 0.32, z + d * u + c * v, q, Math.max(up * 0.7, q * 0.55), q * (0.75 + 0.35 * rnd()), { c, s: d });
    }
    for (let k = 0; k < 4; k++) { const [a, b, s] = turn(), q = 90 + r * 0.09 * rnd(); add(x + (c * a * long - d * b * wide) * (0.9 + 0.7 * s), base + high * 0.3 * rnd() + q * 0.3, z + (d * a * long + c * b * wide) * (0.9 + 0.7 * s), q * 1.6, q * 0.7, q, { c, s: d, wisp: 0.35 }); }
  } else if (kind === 'tower') {
    // a massif: the turrets stand close and grow together, the highest near the middle, each with a head of its own
    const n = 5 + Math.floor(rnd() * 5);
    for (let k = 0; k < n; k++) {
      const [a, b, s] = turn(), off = k ? r * 0.85 * s : 0, up = k ? high * (0.98 - 0.72 * s) * (0.75 + 0.4 * rnd()) : high;
      turret(x + a * off, z + b * off, Math.min(Math.max(r * (k ? 0.3 + 0.2 * rnd() : 0.5), up * (k ? 0.2 : 0.26)), up * 0.8), base + up, high * 0.14);
    }
    for (let k = 0, m = 8 + Math.floor(rnd() * 6); k < m; k++) {   // the skirt around the feet
      const [a, b] = turn(), off = r * (0.5 + 0.65 * rnd()), q = r * (0.2 + 0.22 * rnd());
      add(x + a * off, base + q * 0.45, z + b * off, q, q * (0.75 + 0.5 * rnd()));
    }
  } else if (kind === 'storm') {
    // a thick trunk with a crowd of turrets of all heights on it, the tallest in the middle, that lean with the wind
    const lean = high * 0.16, crown = top - 1000;
    for (let k = 0; k < 9; k++) {
      const f = (k + 0.5) / 9, [a, b, s] = turn(), q = r * mix(0.66, 0.5, f) * (0.85 + 0.3 * rnd()), off = r * 0.2 * s;
      add(x + a * off + wind.x * lean * f * f, base + (crown - 1800 - base) * f, z + b * off + wind.z * lean * f * f, q, Math.max(q * 0.7, 1000), q * (0.85 + 0.3 * rnd()));
    }
    for (let k = 0; k < 17; k++) {
      const [a, b, s] = turn(), off = k ? r * (k < 5 ? 0.5 : 1.05) * s : 0, f = k ? k < 5 ? 0.8 + 0.2 * rnd() : Math.max(0.16, (1.02 - 0.84 * s) * (0.6 + 0.45 * rnd())) : 1.07;
      turret(x + a * off, z + b * off, r * (k ? k < 5 ? 0.26 + 0.1 * rnd() : 0.18 + 0.15 * rnd() : 0.36), base + (crown - base) * f, lean * f);
    }
    // the anvil: from the trunk outwards the ice spreads like an upturned cone, thick at the trunk and thin at the rim, far ahead of the
    // storm and only a little behind it; its top is level, its underside climbs outwards, its rim is frayed by streaks
    const reach = 1.1 + 1.3 * rnd(), rim = (a, b) => { const u = Math.max(0, a * wind.x + b * wind.z); return r * (1.25 + reach * u * u); };
    const ice = (a, b, f, half, long, wide, up, wisp) => { const at = f * rim(a, b); add(x + wind.x * lean + a * at, crown + up - half, z + wind.z * lean + b * at, long, half, wide, { c: a, s: b, base: -1e5, wisp, size: 1 }); };
    for (let k = 0; k < 34; k++) {
      const [a, b, s] = turn(), f = k < 8 ? 0.3 * s : 0.25 + 0.7 * s, g = 1 - f, at = f * rim(a, b), half = (1750 * g * (0.45 + 0.55 * g) + 260) * (0.8 + 0.4 * rnd());
      ice(a, b, f, half, rim(a, b) * 0.26 * (0.8 + 0.5 * rnd()), (r * 0.34 + at * 0.24) * (0.75 + 0.5 * rnd()), 260 * rnd(), 0.06 + 0.5 * f * f);
    }
    for (let k = 0; k < 22; k++) {
      const [a0, b0] = turn(), a1 = a0 + wind.x * 0.7, b1 = b0 + wind.z * 0.7, n = Math.max(0.3, Math.sqrt(a1 * a1 + b1 * b1)), a = a1 / n, b = b1 / n;
      ice(a, b, 0.82 + 0.4 * rnd(), 150 + 130 * rnd(), r * (0.4 + 0.65 * rnd()), r * (0.1 + 0.14 * rnd()), 60 - 260 * rnd(), 0.6 + 0.35 * rnd());
    }
    // the growing towers on the side the storm feeds from, lower the further out
    for (let k = 0; k < 6; k++) { const f = (k + 1) / 6, side = (rnd() * 2 - 1) * r * 0.9; turret(x - wind.x * r * (0.6 + 0.9 * f) - wind.z * side, z - wind.z * r * (0.6 + 0.9 * f) + wind.x * side, r * (0.24 - 0.08 * f), base + high * (0.62 - 0.4 * f) * (0.8 + 0.4 * rnd()), 0); }
    for (let k = 0; k < 9; k++) { const [a, b] = turn(), off = r * (0.55 + 0.5 * rnd()), q = r * (0.16 + 0.14 * rnd()); add(x + a * off, base + q * 0.4, z + b * off, q, q * 0.75); }
  }
  return out;
}

/**
 * The weather of a seed. `keepClear`: circles { x, z, r } over airports and towns where nothing starts below `clearBelow` (m).
 * cells(x0, z0, x1, z1): every cell that can reach into that rectangle, in a fixed order.
 */
export function createCloudField({ kind, seed = 1, keepClear = [], clearBelow = 3000 }) {
  const recipe = RECIPES[kind] || RECIPES.parcali, wind = windOf(seed), known = new Map();
  /** How lively the sky is around a place, 0 .. 1: groups of clouds with open sky between them. */
  const lively = (x, z) => clamp((0.65 * patch(x, z, 46000, 7, seed) + 0.35 * patch(x, z, 17000, 8, seed) - 0.28) * 2.2, 0, 1);
  const cellAt = (l, n, i, j) => {
    const key = `${n}|${i}|${j}`;
    let cell = known.get(key);
    if (cell !== undefined) return cell;
    let k = 0; const rnd = () => hash(i, j, 100 + n * 97 + k++, seed);
    const taken = rnd(), x = (i + 0.12 + 0.76 * rnd()) * l.step, z = (j + 0.12 + 0.76 * rnd()) * l.step, live = lively(x, z);
    cell = null;
    if (taken < l.share * (l.kind === 'storm' ? 1 : 2 * live)) {
      const g0 = rnd(), g = l.kind === 'heap' ? g0 * g0 : g0, r = mix(l.r[0], l.r[1], g), base = mix(l.base[0], l.base[1], patch(x, z, 60000, 9, seed)) + 90 * (rnd() - 0.5);
      const top = Math.min(TOP - 300, base + mix(l.high[0], l.high[1], l.kind === 'heap' ? 0.85 * g + 0.15 * rnd() : 0.55 * g + 0.45 * rnd()) * (l.kind === 'storm' ? 1 : 0.7 + 0.45 * live));
      let clear = false;
      if (base < clearBelow) for (const c of keepClear) { const dx = x - c.x, dz = z - c.z, d = c.r + r * 1.4; if (dx * dx + dz * dz < d * d) { clear = true; break; } }
      if (!clear) { cell = { kind: l.kind, x, z, r, base, top, reach: 0, puffs: null }; cell.puffs = puffsOf(cell, rnd, wind);
        for (const p of cell.puffs) cell.reach = Math.max(cell.reach, Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)) + Math.max(p.rx, p.rz)); }
    }
    known.set(key, cell);
    if (known.size > 60000) known.clear();
    return cell;
  };
  const REACH = { heap: 4200, tower: 6500, storm: 40000 };
  return {
    kind, seed, recipe, wind,
    cells(x0, z0, x1, z1) {
      const out = [];
      recipe.lattices.forEach((l, n) => {
        const m = REACH[l.kind];
        for (let i = Math.floor((x0 - m) / l.step); i <= Math.floor((x1 + m) / l.step); i++) for (let j = Math.floor((z0 - m) / l.step); j <= Math.floor((z1 + m) / l.step); j++) {
          const c = cellAt(l, n, i, j);
          if (c && c.x + c.reach > x0 && c.x - c.reach < x1 && c.z + c.reach > z0 && c.z - c.reach < z1) out.push(c);
        }
      });
      return out;
    },
  };
}
