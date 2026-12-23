// The weather as a list: which cloud stands where (docs/visual/hava.md). Pure and seeded: the same weather, seed and place give the same
// clouds on every machine. The picture (cloud-volume.js) is made from this list and the flight model is meant to read the same one, so it
// uses only + - * / sqrt and an integer hash (a Rust twin can follow bit by bit) and knows nothing of three.js.
//
// A cell is one cloud: { kind, x, z, r, base, top, puffs }. Its body is a handful of puffs, ellipsoids { x, y, z, rx, ry, rz, c, s, base,
// wisp, size }: (c, s) the direction of rx on the ground, base the flat underside (m), wisp 0 = hard lobes .. 1 = torn ice, size 0.2 .. 1
// how large the lobes on it are. Sheets (decks) have no cells: a base, a thickness and how much of the sky they cover.
// Rain is part of the same list: shafts { x, z, r, rate, base, top } under the clouds that rain, and the wide rain of a sheet (rainAt).

/** Integer hash of a lattice place: 32 bits (signed), and the same as a number 0 .. 1. */
export function bits(i, j, k, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177) ^ Math.imul(seed, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519);
  return h ^ (h >>> 15);
}
export const hash = (i, j, k, seed) => (bits(i, j, k, seed) >>> 0) / 4294967296;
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
    rain: { deck: 0.62, tower: 0.8 },   // the most a sheet and a tower let fall, 0 .. 1 (1 = a storm's core)
  },
  firtina: {
    lattices: [
      { kind: 'storm', step: 38000, share: 0.62, r: [4200, 6800], base: [1500, 1900], high: [8600, 10000] },
      { kind: 'tower', step: 10000, share: 0.4, r: [1600, 3300], base: [1600, 2100], high: [2400, 5800] },
      { kind: 'heap', step: 3400, share: 0.55, r: [650, 2300], base: [1600, 2100], high: [420, 1500] },
    ],
    decks: [{ base: 4700, thick: 600, cover: 0.38, size: 0.5, wisp: 0.1 }], cirrus: { at: 10300, thick: 0.26, cover: 0.5 },
    rain: { deck: 0, tower: 0.55 },
  },
};
/** m from the highest airport to a sheet that rains. */
export const CEILING = 750;
/** Ground from this height on is high country (m): what would lie at 1,700 m over a plain would lie on the grass of Erzurum, Kars or Van. */
export const HIGHLAND = 1000;
/** No cloud reaches higher (m). */
export const TOP = 12600;

/** Rain drifts with the wind as it falls: metres sideways per metre of fall. */
export const SLANT = 0.75;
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
      add(x + c * u - d * v, base + up * 0.16, z + d * u + c * v, q, Math.max(up * 0.86, q * 0.55), q * (0.75 + 0.35 * rnd()), { c, s: d });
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
      const [a, b, s] = turn(), off = k ? r * (k < 5 ? 0.5 : 1.05) * s : 0, f = k ? k < 5 ? 0.8 + 0.2 * rnd() : Math.max(0.16, (1.02 - 0.84 * s) * (0.6 + 0.45 * rnd())) : 1.03;
      turret(x + a * off, z + b * off, r * (k ? k < 5 ? 0.26 + 0.1 * rnd() : 0.18 + 0.15 * rnd() : 0.36), base + (crown - base) * f, lean * f);
    }
    // the anvil: ice that spreads from the trunk like an upturned cone, deep there and thinning out to nothing, far ahead of the storm and only a
    // little behind it. Its top is level, its underside climbs outwards; its outline is ragged, and a veil hangs far out ahead of it.
    const reach = r * (2.3 + 1.6 * rnd()), X = x + wind.x * lean, Z = z + wind.z * lean, skew = (rnd() - 0.5) * 0.7;
    const ice = (on, side, half, long, wide, up, wisp, c = wind.x, d = wind.z) => { const a = side + skew * Math.max(0, on) * 0.5; add(X + wind.x * on - wind.z * a, crown + up - half, Z + wind.z * on + wind.x * a, long, half, wide, { c, s: d, base: -1e5, wisp, size: 1 }); };
    for (let k = 0; k < 8; k++) {   // the sheet itself: broad leaves that lie well over each other, thinner and more torn the further out
      const f = k / 7; ice(mix(-0.35 * r, reach, f), (rnd() - 0.5) * r * mix(0.5, 1.3, f), mix(980, 560, f) * (0.85 + 0.3 * rnd()), r * mix(1.15, 1.1, f), r * mix(1.1, 0.75, f) * (0.8 + 0.45 * rnd()), 140 * rnd(), mix(0.42, 0.84, f));
    }
    for (let k = 0; k < 16; k++) {   // the cone under it
      const [a, b, s] = turn(), f = 0.2 + 0.8 * s, q = r * 0.44 * (0.8 + 0.4 * rnd()), ahead = a * f * r * 0.9;
      ice(ahead > 0 ? ahead * 1.6 : ahead, b * f * r * 0.85, (2350 - 1650 * f) * (0.85 + 0.3 * rnd()), q * 1.3, q, 40 * rnd(), 0.08 + 0.55 * f * f);
    }
    for (let k = 0; k < 22; k++) {   // the rim: tongues that begin on the sheet and reach out over it, most of them ahead
      const [a0, b0] = turn(), a1 = a0 + 0.55, n = Math.max(0.35, Math.sqrt(a1 * a1 + b0 * b0)), a = a1 / n, b = b0 / n, far = r * 1.0 + (reach - r * 0.1) * Math.max(0, a) * Math.max(0, a), long = r * (0.5 + 0.65 * rnd());
      ice(a * (far - long * 0.15), b * (far - long * 0.15), 190 + 170 * rnd(), long, r * (0.18 + 0.26 * rnd()), 60 - 180 * rnd(), 0.7 + 0.28 * rnd(), wind.x * a - wind.z * b, wind.z * a + wind.x * b);
    }
    for (let k = 0; k < 4; k++) ice(reach * (0.85 + 0.12 * k * rnd()) + r * 0.4, (rnd() - 0.5) * r * 1.3, 90 + 70 * rnd(), r * (1.1 + 0.5 * rnd()), r * (0.4 + 0.3 * rnd()), -120 * rnd(), 0.97);   // the veil
    // the growing towers on the side the storm feeds from, lower the further out
    for (let k = 0; k < 6; k++) { const f = (k + 1) / 6, side = (rnd() * 2 - 1) * r * 0.9; turret(x - wind.x * r * (0.6 + 0.9 * f) - wind.z * side, z - wind.z * r * (0.6 + 0.9 * f) + wind.x * side, r * (0.24 - 0.08 * f), base + high * (0.62 - 0.4 * f) * (0.8 + 0.4 * rnd()), 0); }
    for (let k = 0; k < 9; k++) { const [a, b] = turn(), off = r * (0.55 + 0.5 * rnd()), q = r * (0.16 + 0.14 * rnd()); add(x + a * off, base + q * 0.4, z + b * off, q, q * 0.75); }
  }
  return out;
}

/** Where low air stays clear: { x, z, r, y } round the airports of a map (its runways.json, or { x, z }; y: how high the field lies, m) and over its large cities ([x, z, weight], night_sky.js). */
export function clearPlaces(airports = [], cities = []) {
  const out = [];
  for (const a of airports) { const c = a.center || a; if (Number.isFinite(c.x) && Number.isFinite(c.z)) out.push({ x: c.x, z: c.z, r: 14000, y: Number.isFinite(a.elevation) ? a.elevation : 0 }); }
  for (const [x, z, w] of cities) out.push({ x, z, r: 5000 + 7000 * Math.min(1, w) });
  return out;
}

/**
 * The weather of a seed. `keepClear`: circles { x, z, r } over airports and towns where nothing starts below `clearBelow` (m). A low sheet lies over
 * them too (a day of rain has no holes in it), but at least CEILING over the highest of the airports (their `y`): there is room for a circuit under it.
 * Single low clouds rise with the country instead: by 1.5 of what its airports lie above HIGHLAND (they lie in the valleys), the same 70 km around them,
 * less and less out to 220 km.
 * cells(x0, z0, x1, z1, storms): every cell that can reach into that rectangle, in a fixed order; `storms` true: only storms, false: all but storms.
 */
export function createCloudField({ kind, seed = 1, keepClear = [], clearBelow = 3000 }) {
  let recipe = RECIPES[kind] || RECIPES.parcali;
  const lift = recipe.rain && recipe.rain.deck ? keepClear.reduce((h, c) => Math.max(h, (c.y || 0) + CEILING - recipe.decks[0].base), 0) : 0;
  if (lift) { const up = (b) => b + lift; recipe = { ...recipe, lattices: recipe.lattices.map((l) => ({ ...l, base: l.base.map(up) })), decks: recipe.decks.map((d) => ({ ...d, base: up(d.base) })) }; }
  const wind = windOf(seed), known = new Map();
  /** How lively the sky is around a place, 0 .. 1: groups of clouds with open sky between them. */
  const lively = (x, z) => clamp((0.65 * patch(x, z, 46000, 7, seed) + 0.35 * patch(x, z, 17000, 8, seed) - 0.28) * 2.2, 0, 1);
  const highs = recipe.rain && recipe.rain.deck ? [] : keepClear.filter((c) => c.y > HIGHLAND);
  const rise = (x, z) => { let h = 0; for (const c of highs) { const dx = x - c.x, dz = z - c.z; h = Math.max(h, 1.5 * (c.y - HIGHLAND) * smooth(clamp((220000 - Math.sqrt(dx * dx + dz * dz)) / 150000, 0, 1))); } return h; };
  const cellAt = (l, n, i, j) => {
    const key = ((i + 40000) * 80000 + j + 40000) * 4 + n;   // (a number: this is asked thousands of times a second)
    let cell = known.get(key);
    if (cell !== undefined) return cell;
    let k = 0; const rnd = () => hash(i, j, 100 + n * 97 + k++, seed);
    const taken = rnd(), x = (i + 0.12 + 0.76 * rnd()) * l.step, z = (j + 0.12 + 0.76 * rnd()) * l.step, live = lively(x, z);
    cell = null;
    if (taken < l.share * (l.kind === 'storm' ? 1 : 2 * live)) {
      const g0 = rnd(), g = l.kind === 'heap' ? g0 * g0 : g0, r = mix(l.r[0], l.r[1], g), low = mix(l.base[0], l.base[1], patch(x, z, 60000, 9, seed)) + 90 * (rnd() - 0.5), base = low < clearBelow ? low + rise(x, z) : low;
      const top = Math.min(TOP - 300, base + mix(l.high[0], l.high[1], l.kind === 'heap' ? 0.85 * g + 0.15 * rnd() : 0.55 * g + 0.45 * rnd()) * (l.kind === 'storm' ? 1 : 0.7 + 0.45 * live));
      let clear = false;
      if (low < clearBelow) for (const c of keepClear) { const dx = x - c.x, dz = z - c.z, d = c.r + r * 1.4; if (dx * dx + dz * dz < d * d) { clear = true; break; } }
      if (!clear) { cell = { kind: l.kind, x, z, r, base, top, reach: 0, puffs: null }; cell.puffs = puffsOf(cell, rnd, wind);
        for (const p of cell.puffs) cell.reach = Math.max(cell.reach, Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)) + Math.max(p.rx, p.rz)); }
    }
    known.set(key, cell);
    if (known.size > 60000) known.clear();
    return cell;
  };
  const REACH = { heap: 4200, tower: 6500, storm: 50000 }, falls = recipe.rain || { deck: 0, tower: 0 }, sheet = falls.deck ? recipe.decks[0] : null;
  /** The shafts of rain under one cloud: a storm has a dense core and lighter ones ahead of it, a high tower sometimes one. */
  const shaftsOf = (c) => {
    if (c.shafts) return c.shafts;
    const i = Math.floor(c.x / 50), j = Math.floor(c.z / 50); let k = 0; const rnd = () => hash(i, j, 900 + k++, seed), out = [];
    if (c.kind === 'storm') {
      out.push({ x: c.x + wind.x * c.r * 0.1, z: c.z + wind.z * c.r * 0.1, r: c.r * (0.62 + 0.2 * rnd()), rate: 0.85 + 0.15 * rnd(), base: c.base, top: c.top - 1500 });
      for (let n = 0; n < 4; n++) { const on = c.r * (0.45 + 0.75 * rnd()), side = (rnd() * 2 - 1) * c.r * 0.8; out.push({ x: c.x + wind.x * on - wind.z * side, z: c.z + wind.z * on + wind.x * side, r: c.r * (0.22 + 0.26 * rnd()), rate: 0.3 + 0.45 * rnd(), base: c.base, top: c.base + (c.top - c.base) * 0.6 }); }
    } else if (c.kind === 'tower' && falls.tower && c.top - c.base > 3000 && rnd() < 0.75) {
      out.push({ x: c.x + (rnd() - 0.5) * c.r * 0.5, z: c.z + (rnd() - 0.5) * c.r * 0.5, r: c.r * (0.5 + 0.25 * rnd()), rate: falls.tower * (0.45 + 0.55 * rnd()), base: c.base, top: c.base + (c.top - c.base) * 0.7 });
    }
    return (c.shafts = out);
  };
  const sheetRain = (x, z) => falls.deck * clamp(0.2 + 1.5 * (0.6 * patch(x, z, 13000, 21, seed) + 0.4 * patch(x, z, 4700, 22, seed) - 0.24), 0, 1);
  return {
    kind, seed, recipe, wind, rains: !!recipe.rain,
    /** Every shaft that can reach into the rectangle. */
    shafts(x0, z0, x1, z1) {
      const out = [];
      if (recipe.rain) for (const c of this.cells(x0, z0, x1, z1)) for (const s of shaftsOf(c)) if (s.x + s.r > x0 && s.x - s.r < x1 && s.z + s.r > z0 && s.z - s.r < z1) out.push(s);
      return out;
    },
    /** How hard it rains out of the cloud over a place, 0 .. 1, that cloud's base, and up to where in it rain or snow is in the air (m): { rate, base, top }. `shafts`: those of the area, when many places are asked for. */
    rainAt(x, z, shafts = this.shafts(x, z, x, z)) {
      let rate = sheet ? sheetRain(x, z) : 0, base = sheet ? sheet.base : 0, top = sheet ? sheet.base + sheet.thick * 0.8 : 0;
      for (const s of shafts) {
        const dx = x - s.x, dz = z - s.z, d = (dx * dx + dz * dz) / (s.r * s.r); if (d >= 1) continue;
        const f = 1 - d, v = s.rate * f * f * (3 - 2 * f) * (0.7 + 0.6 * patch(x, z, 900, 23, seed));   // (dense in the middle, ragged at the rim)
        if (v > rate) { rate = v; base = s.base; top = s.top; }
      }
      return { rate: rate > 1 ? 1 : rate, base, top };
    },
    /** The same in the air at a height, where the rain has drifted since it left the cloud. */
    fallAt(x, y, z, shafts) {
      const r = this.rainAt(x, z, shafts); if (!recipe.rain) return r;
      const h = Math.max(0, (r.base || 1700) - y) * SLANT; return h > 0 ? this.rainAt(x - wind.x * h, z - wind.z * h, shafts) : r;
    },
    cells(x0, z0, x1, z1, storms) {
      const out = [];
      recipe.lattices.forEach((l, n) => {
        if (storms !== undefined && (l.kind === 'storm') !== storms) return;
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
