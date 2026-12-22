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
    lattices: [{ kind: 'tower', step: 15000, share: 0.5, r: [1500, 3000], base: [3900, 4200], high: [2000, 3500] }],
    decks: [{ base: 4100, thick: 1400, cover: 0.82, size: 1, wisp: 0 }], cirrus: { at: 9800, thick: 0.25, cover: 0.45 },
  },
  yagmur: {
    lattices: [{ kind: 'tower', step: 14000, share: 0.6, r: [1800, 3400], base: [1900, 2200], high: [3500, 5600] }],
    decks: [{ base: 2100, thick: 2600, cover: 0.95, size: 0.9, wisp: 0.05 }], cirrus: { at: 9800, thick: 0.4, cover: 0.7 },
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
      const f = (k + 0.5) / n, head = k === n - 1, q = w * (head ? 0.86 + 0.3 * rnd() : mix(1.12, 0.66, f) * (0.85 + 0.35 * rnd()));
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
      turret(x + a * off, z + b * off, Math.min(r * (k ? 0.3 + 0.2 * rnd() : 0.5), up * 0.8), base + up, high * 0.14);
    }
    for (let k = 0, m = 8 + Math.floor(rnd() * 6); k < m; k++) {   // the skirt around the feet
      const [a, b] = turn(), off = r * (0.5 + 0.65 * rnd()), q = r * (0.2 + 0.22 * rnd());
      add(x + a * off, base + q * 0.45, z + b * off, q, q * (0.75 + 0.5 * rnd()));
    }
  } else if (kind === 'storm') {
    // not one column: a crowd of turrets of all heights, the tallest in the middle, that lean with the wind
    const lean = high * 0.16, crown = top - 900;
    for (let k = 0; k < 17; k++) {
      const [a, b, s] = turn(), off = k ? r * (k < 5 ? 0.46 : 1.05) * s : 0, f = k ? k < 5 ? 0.84 + 0.2 * rnd() : Math.max(0.16, (1.04 - 0.86 * s) * (0.62 + 0.42 * rnd())) : 1.06;
      turret(x + a * off, z + b * off, r * (k ? k < 5 ? 0.24 + 0.1 * rnd() : 0.17 + 0.15 * rnd() : 0.34), base + (crown - base) * f, lean * f);
    }
    // the anvil: the crown widens into a thick sheet of ice, and long streaks of it blow out ahead, fanning a little
    const reach = r * (2.6 + 1.4 * rnd()), ice = (ax, up, az, long, thick, wide, c, d, wisp) => add(ax, crown + up, az, long, thick, wide, { c, s: d, base: -1e5, wisp, size: 1 });
    for (let k = 0; k < 6; k++) { const [a, b, s] = turn(), q = r * (0.34 + 0.16 * rnd()); ice(x + wind.x * lean + a * s * r * 0.55, -620 + 260 * rnd(), z + wind.z * lean + b * s * r * 0.55, q, 700, q, 1, 0, 0.12); }
    for (let k = 0; k < 11; k++) {
      const f = k / 10, w = r * mix(0.62, 0.44, f) * (0.7 + 0.6 * rnd()), side = (rnd() * 2 - 1) * r * (0.45 + 0.35 * f), at = lean - r * 0.35 + (reach * 0.7 + r * 0.35) * f;
      ice(x + wind.x * at - wind.z * side, 90 - 120 * rnd() - 60 * f, z + wind.z * at + wind.x * side, w * 1.4, mix(540, 300, f) * (0.7 + 0.5 * rnd()), w, wind.x, wind.z, mix(0.38, 0.78, f));
    }
    for (let k = 0; k < 22; k++) {
      const t = (rnd() * 2 - 1) * 0.8, q = 1 / Math.sqrt(1 + t * t), c = (wind.x - wind.z * t) * q, d = (wind.z + wind.x * t) * q, far = 0.35 + 0.75 * rnd(), long = r * (0.7 + 0.8 * rnd()), at = lean + reach * far * (1 - 0.25 * t * t);
      ice(x + c * at, 40 - 330 * far * rnd() + 120 * rnd(), z + d * at, long, mix(300, 170, far), r * (0.2 + 0.2 * rnd()), c, d, 0.7 + 0.3 * far);
    }
    for (let k = 0; k < 6; k++) { const [a, b, s] = turn(), long = r * (0.4 + 0.35 * rnd()); ice(x + wind.x * lean * 0.6 + a * r * (0.65 + 0.4 * s), -60 + 140 * rnd(), z + wind.z * lean * 0.6 + b * r * (0.65 + 0.4 * s), long, 260, long * 0.45, a, b, 0.7); }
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
      const top = Math.min(TOP - 300, base + mix(l.high[0], l.high[1], 0.55 * g + 0.45 * rnd()) * (l.kind === 'storm' ? 1 : 0.7 + 0.45 * live));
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
