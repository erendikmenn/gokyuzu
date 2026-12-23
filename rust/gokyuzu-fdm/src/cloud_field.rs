//! src/world-sf/cloud-field.js: the weather as a seeded list of clouds. Bit-exact twin: only + - * / sqrt, floor and an integer hash, the
//! same operations in the same order, every random number drawn in the same turn. The comments are in the JS file.
use crate::jsmath as m;
use alloc::collections::BTreeMap;
use alloc::rc::Rc;
use alloc::vec::Vec;

pub const TOP: f64 = 12600.0;
/// m from the highest airport to a sheet that rains.
pub const CEILING: f64 = 750.0;
/// Ground from this height on is high country (m).
pub const HIGHLAND: f64 = 1000.0;
pub const SLANT: f64 = 0.75;

fn mix(a: f64, b: f64, t: f64) -> f64 { a + (b - a) * t }
fn smooth(t: f64) -> f64 { t * t * (3.0 - 2.0 * t) }
fn clamp(v: f64, a: f64, b: f64) -> f64 { if v < a { a } else if v > b { b } else { v } }

/// Integer hash of a lattice place.
#[inline(always)]
pub fn bits(i: i32, j: i32, k: i32, seed: i32) -> u32 {
    let mut h = i.wrapping_mul(374761393) ^ j.wrapping_mul(668265263) ^ k.wrapping_mul(1274126177) ^ seed.wrapping_mul(1103515245);
    h = (h ^ ((h as u32) >> 13) as i32).wrapping_mul(1274126177);
    h = (h ^ ((h as u32) >> 16) as i32).wrapping_mul(2246822519u32 as i32);
    let h = h as u32;
    h ^ (h >> 15)
}
/// The same -> 0 .. 1.
pub fn hash(i: i32, j: i32, k: i32, seed: i32) -> f64 { bits(i, j, k, seed) as f64 / 4294967296.0 }

/// Smooth noise over the ground, 0 .. 1, one lattice step = `size` m.
pub fn patch(x: f64, z: f64, size: f64, k: i32, seed: i32) -> f64 {
    let (u, v) = (x / size, z / size);
    let (fi, fj) = (m::floor(u), m::floor(v));
    let (a, b, i, j) = (smooth(u - fi), smooth(v - fj), fi as i32, fj as i32);
    mix(mix(hash(i, j, k, seed), hash(i + 1, j, k, seed), a), mix(hash(i, j + 1, k, seed), hash(i + 1, j + 1, k, seed), a), b)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { Heap, Tower, Storm }

pub struct Lattice { pub kind: Kind, pub step: f64, pub share: f64, pub r: [f64; 2], pub base: [f64; 2], pub high: [f64; 2] }
pub struct Deck { pub base: f64, pub thick: f64, pub cover: f64 }
pub struct Falls { pub deck: f64, pub tower: f64 }
pub struct Recipe { pub lattices: &'static [Lattice], pub decks: &'static [Deck], pub rain: Option<Falls> }

static PARCALI: Recipe = Recipe {
    lattices: &[
        Lattice { kind: Kind::Tower, step: 11000.0, share: 0.42, r: [1500.0, 3200.0], base: [1700.0, 2500.0], high: [2200.0, 5200.0] },
        Lattice { kind: Kind::Heap, step: 3200.0, share: 0.55, r: [650.0, 2500.0], base: [1700.0, 2500.0], high: [420.0, 1700.0] },
    ],
    decks: &[Deck { base: 5200.0, thick: 420.0, cover: 0.34 }],
    rain: None,
};
static KAPALI: Recipe = Recipe {
    lattices: &[Lattice { kind: Kind::Tower, step: 15000.0, share: 0.5, r: [1500.0, 3000.0], base: [3900.0, 4200.0], high: [1900.0, 3200.0] }],
    decks: &[Deck { base: 4100.0, thick: 1400.0, cover: 0.82 }],
    rain: None,
};
static YAGMUR: Recipe = Recipe {
    lattices: &[Lattice { kind: Kind::Tower, step: 14000.0, share: 0.6, r: [1800.0, 3400.0], base: [1650.0, 1850.0], high: [3700.0, 5800.0] }],
    decks: &[Deck { base: 1750.0, thick: 2900.0, cover: 0.95 }],
    rain: Some(Falls { deck: 0.62, tower: 0.8 }),
};
static FIRTINA: Recipe = Recipe {
    lattices: &[
        Lattice { kind: Kind::Storm, step: 38000.0, share: 0.62, r: [4200.0, 6800.0], base: [1500.0, 1900.0], high: [8600.0, 10000.0] },
        Lattice { kind: Kind::Tower, step: 10000.0, share: 0.4, r: [1600.0, 3300.0], base: [1600.0, 2100.0], high: [2400.0, 5800.0] },
        Lattice { kind: Kind::Heap, step: 3400.0, share: 0.55, r: [650.0, 2300.0], base: [1600.0, 2100.0], high: [420.0, 1500.0] },
    ],
    decks: &[Deck { base: 4700.0, thick: 600.0, cover: 0.38 }],
    rain: Some(Falls { deck: 0.0, tower: 0.55 }),
};
pub fn recipe(kind: &str) -> &'static Recipe {
    match kind { "kapali" => &KAPALI, "yagmur" => &YAGMUR, "firtina" => &FIRTINA, _ => &PARCALI }
}

/// Direction the high wind blows to.
pub fn wind_of(seed: i32) -> (f64, f64) {
    let a = hash(3, 1, 4, seed) * 2.0 - 1.0;
    let b = hash(1, 5, 9, seed) * 0.9 + 0.1;
    let n = m::sqrt(a * a + b * b);
    (b / n, a / n)
}

#[derive(Clone, Debug)]
pub struct Puff { pub x: f64, pub y: f64, pub z: f64, pub rx: f64, pub ry: f64, pub rz: f64, pub c: f64, pub s: f64, pub base: f64, pub wisp: f64 }

#[derive(Clone, Debug)]
pub struct Cloud { pub kind: Kind, pub x: f64, pub z: f64, pub r: f64, pub base: f64, pub top: f64, pub reach: f64, pub puffs: Vec<Puff> }

#[derive(Clone, Copy, Debug)]
pub struct Shaft { pub x: f64, pub z: f64, pub r: f64, pub rate: f64, pub base: f64, pub top: f64 }

#[derive(Clone, Copy, Debug)]
pub struct Place { pub x: f64, pub z: f64, pub r: f64, /// how high the ground lies there (m; 0 for a town)
    pub y: f64 }

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rain { pub rate: f64, pub base: f64, pub top: f64 }

struct Rnd { i: i32, j: i32, k: i32, seed: i32 }
impl Rnd {
    fn next(&mut self) -> f64 { let v = hash(self.i, self.j, self.k, self.seed); self.k += 1; v }
    /// A direction without sin / cos: a random point in the ring 0.2 .. 1.
    fn turn(&mut self) -> (f64, f64, f64) {
        loop {
            let a = self.next() * 2.0 - 1.0;
            let b = self.next() * 2.0 - 1.0;
            let n = a * a + b * b;
            if n > 0.04 && n <= 1.0 { let s = m::sqrt(n); return (a / s, b / s, s); }
        }
    }
}

struct Maker { out: Vec<Puff>, wx: f64, wz: f64, base: f64 }
impl Maker {
    #[allow(clippy::too_many_arguments)]
    fn add(&mut self, x: f64, y: f64, z: f64, rx: f64, ry: f64, rz: f64, c: f64, s: f64, base: f64, wisp: f64) { self.out.push(Puff { x, y, z, rx, ry, rz, c, s, base, wisp }); }
    fn turret(&mut self, g: &mut Rnd, tx: f64, tz: f64, w: f64, up: f64, lean: f64) {
        let base = self.base;
        let n = m::max2(2.0, m::round((up - base) / (w * 0.75))) as i32;
        for k in 0..n {
            let f = (k as f64 + 0.5) / n as f64;
            let head = k == n - 1;
            let q = w * (if head { 0.8 + 0.28 * g.next() } else { mix(1.2, 0.84, f) * (0.85 + 0.35 * g.next()) });
            let (a, b, s) = g.turn();
            let off = w * 0.34 * s;
            let y = base + (up - base) * f - (if head { q * 0.3 } else { 0.0 });
            let ry = q * (0.78 + 0.25 * g.next());
            self.add(tx + a * off + self.wx * lean * f * f, m::min2(y, up - q * 0.75), tz + b * off + self.wz * lean * f * f, q, ry, q, 1.0, 0.0, base, 0.0);
        }
    }
}

fn puffs_of(kind: Kind, x: f64, z: f64, r: f64, base: f64, top: f64, g: &mut Rnd, wind: (f64, f64)) -> Vec<Puff> {
    let (wx, wz) = wind;
    let high = top - base;
    let mut o = Maker { out: Vec::new(), wx, wz, base };
    match kind {
        Kind::Heap => {
            let (c, d, _) = g.turn();
            let n = (9.0 + m::floor(g.next() * 5.0 + r / 260.0)) as i32;
            let long = r * (0.8 + 0.5 * g.next());
            let wide = r * (0.4 + 0.35 * g.next());
            let hump = (g.next() * 2.0 - 1.0) * 0.4;
            for k in 0..n {
                let (a, b, s) = g.turn();
                let f = if k < 2 { 0.25 * s } else { s };
                let u = a * f * long + hump * long * (1.0 - f);
                let v = b * f * wide;
                let up = high * (1.0 - 0.72 * f * f) * (0.5 + 0.6 * g.next());
                let q = m::max2(150.0, r * mix(0.36, 0.17, f) * (0.75 + 0.5 * g.next()));
                let rz = q * (0.75 + 0.35 * g.next());
                o.add(x + c * u - d * v, base + up * 0.16, z + d * u + c * v, q, m::max2(up * 0.86, q * 0.55), rz, c, d, base, 0.0);
            }
            for _ in 0..4 {
                let (a, b, s) = g.turn();
                let q = 90.0 + r * 0.09 * g.next();
                let y = base + high * 0.3 * g.next() + q * 0.3;
                o.add(x + (c * a * long - d * b * wide) * (0.9 + 0.7 * s), y, z + (d * a * long + c * b * wide) * (0.9 + 0.7 * s), q * 1.6, q * 0.7, q, c, d, base, 0.35);
            }
        }
        Kind::Tower => {
            let n = (5.0 + m::floor(g.next() * 5.0)) as i32;
            for k in 0..n {
                let (a, b, s) = g.turn();
                let off = if k > 0 { r * 0.85 * s } else { 0.0 };
                let up = if k > 0 { high * (0.98 - 0.72 * s) * (0.75 + 0.4 * g.next()) } else { high };
                let w = m::min2(m::max2(r * (if k > 0 { 0.3 + 0.2 * g.next() } else { 0.5 }), up * (if k > 0 { 0.2 } else { 0.26 })), up * 0.8);
                o.turret(g, x + a * off, z + b * off, w, base + up, high * 0.14);
            }
            let n = (8.0 + m::floor(g.next() * 6.0)) as i32;
            for _ in 0..n {
                let (a, b, _) = g.turn();
                let off = r * (0.5 + 0.65 * g.next());
                let q = r * (0.2 + 0.22 * g.next());
                let ry = q * (0.75 + 0.5 * g.next());
                o.add(x + a * off, base + q * 0.45, z + b * off, q, ry, q, 1.0, 0.0, base, 0.0);
            }
        }
        Kind::Storm => {
            let lean = high * 0.16;
            let crown = top - 1000.0;
            for k in 0..9 {
                let f = (k as f64 + 0.5) / 9.0;
                let (a, b, s) = g.turn();
                let q = r * mix(0.66, 0.5, f) * (0.85 + 0.3 * g.next());
                let off = r * 0.2 * s;
                let rz = q * (0.85 + 0.3 * g.next());
                o.add(x + a * off + wx * lean * f * f, base + (crown - 1800.0 - base) * f, z + b * off + wz * lean * f * f, q, m::max2(q * 0.7, 1000.0), rz, 1.0, 0.0, base, 0.0);
            }
            for k in 0..17 {
                let (a, b, s) = g.turn();
                let off = if k > 0 { r * (if k < 5 { 0.5 } else { 1.05 }) * s } else { 0.0 };
                let f = if k == 0 { 1.03 } else if k < 5 { 0.8 + 0.2 * g.next() } else { m::max2(0.16, (1.02 - 0.84 * s) * (0.6 + 0.45 * g.next())) };
                let w = r * (if k == 0 { 0.36 } else if k < 5 { 0.26 + 0.1 * g.next() } else { 0.18 + 0.15 * g.next() });
                o.turret(g, x + a * off, z + b * off, w, base + (crown - base) * f, lean * f);
            }
            let reach = r * (2.3 + 1.6 * g.next());
            let (xx, zz) = (x + wx * lean, z + wz * lean);
            let skew = (g.next() - 0.5) * 0.7;
            #[allow(clippy::too_many_arguments)]
            fn ice(o: &mut Maker, xx: f64, zz: f64, crown: f64, skew: f64, on: f64, side: f64, half: f64, long: f64, wide: f64, up: f64, wisp: f64, c: f64, d: f64) {
                let (wx, wz) = (o.wx, o.wz);
                let a = side + skew * m::max2(0.0, on) * 0.5;
                o.add(xx + wx * on - wz * a, crown + up - half, zz + wz * on + wx * a, long, half, wide, c, d, -1e5, wisp);
            }
            for k in 0..8 {
                let f = k as f64 / 7.0;
                let on = mix(-0.35 * r, reach, f);
                let side = (g.next() - 0.5) * r * mix(0.5, 1.3, f);
                let half = mix(980.0, 560.0, f) * (0.85 + 0.3 * g.next());
                let long = r * mix(1.15, 1.1, f);
                let wide = r * mix(1.1, 0.75, f) * (0.8 + 0.45 * g.next());
                let up = 140.0 * g.next();
                ice(&mut o, xx, zz, crown, skew, on, side, half, long, wide, up, mix(0.42, 0.84, f), wx, wz);
            }
            for _ in 0..16 {
                let (a, b, s) = g.turn();
                let f = 0.2 + 0.8 * s;
                let q = r * 0.44 * (0.8 + 0.4 * g.next());
                let ahead = a * f * r * 0.9;
                let half = (2350.0 - 1650.0 * f) * (0.85 + 0.3 * g.next());
                let up = 40.0 * g.next();
                ice(&mut o, xx, zz, crown, skew, if ahead > 0.0 { ahead * 1.6 } else { ahead }, b * f * r * 0.85, half, q * 1.3, q, up, 0.08 + 0.55 * f * f, wx, wz);
            }
            for _ in 0..22 {
                let (a0, b0, _) = g.turn();
                let a1 = a0 + 0.55;
                let n = m::max2(0.35, m::sqrt(a1 * a1 + b0 * b0));
                let (a, b) = (a1 / n, b0 / n);
                let far = r * 1.0 + (reach - r * 0.1) * m::max2(0.0, a) * m::max2(0.0, a);
                let long = r * (0.5 + 0.65 * g.next());
                let half = 190.0 + 170.0 * g.next();
                let wide = r * (0.18 + 0.26 * g.next());
                let up = 60.0 - 180.0 * g.next();
                let wisp = 0.7 + 0.28 * g.next();
                ice(&mut o, xx, zz, crown, skew, a * (far - long * 0.15), b * (far - long * 0.15), half, long, wide, up, wisp, wx * a - wz * b, wz * a + wx * b);
            }
            for k in 0..4 {
                let on = reach * (0.85 + 0.12 * k as f64 * g.next()) + r * 0.4;
                let side = (g.next() - 0.5) * r * 1.3;
                let half = 90.0 + 70.0 * g.next();
                let long = r * (1.1 + 0.5 * g.next());
                let wide = r * (0.4 + 0.3 * g.next());
                let up = -120.0 * g.next();
                ice(&mut o, xx, zz, crown, skew, on, side, half, long, wide, up, 0.97, wx, wz);
            }
            for k in 0..6 {
                let f = (k as f64 + 1.0) / 6.0;
                let side = (g.next() * 2.0 - 1.0) * r * 0.9;
                let up = base + high * (0.62 - 0.4 * f) * (0.8 + 0.4 * g.next());
                o.turret(g, x - wx * r * (0.6 + 0.9 * f) - wz * side, z - wz * r * (0.6 + 0.9 * f) + wx * side, r * (0.24 - 0.08 * f), up, 0.0);
            }
            for _ in 0..9 {
                let (a, b, _) = g.turn();
                let off = r * (0.55 + 0.5 * g.next());
                let q = r * (0.16 + 0.14 * g.next());
                o.add(x + a * off, base + q * 0.4, z + b * off, q, q * 0.75, q, 1.0, 0.0, base, 0.0);
            }
        }
    }
    o.out
}

/// The weather of a seed (createCloudField).
pub struct CloudField { pub recipe: &'static Recipe, /// How much higher a sheet that rains (and what stands in it) lies here than in the recipe (m).
    pub lift: f64, pub seed: i32, pub wind: (f64, f64), keep_clear: Vec<Place>, clear_below: f64, known: BTreeMap<(u8, i32, i32), Option<Rc<Cloud>>> }

impl CloudField {
    pub fn new(kind: &str, seed: i32, keep_clear: Vec<Place>) -> Self {
        let recipe = recipe(kind);
        let lift = match &recipe.rain { Some(f) if f.deck > 0.0 => keep_clear.iter().fold(0.0, |h, c| m::max2(h, c.y + CEILING - recipe.decks[0].base)), _ => 0.0 };
        CloudField { recipe, lift, seed, wind: wind_of(seed), keep_clear, clear_below: 3000.0, known: BTreeMap::new() }
    }
    fn lively(&self, x: f64, z: f64) -> f64 { clamp((0.65 * patch(x, z, 46000.0, 7, self.seed) + 0.35 * patch(x, z, 17000.0, 8, self.seed) - 0.28) * 2.2, 0.0, 1.0) }
    fn rise(&self, x: f64, z: f64) -> f64 {
        let mut h = 0.0;
        if matches!(&self.recipe.rain, Some(f) if f.deck > 0.0) { return h; }
        for c in self.keep_clear.iter().filter(|c| c.y > HIGHLAND) {
            let (dx, dz) = (x - c.x, z - c.z);
            h = m::max2(h, 1.5 * (c.y - HIGHLAND) * smooth(clamp((220000.0 - m::sqrt(dx * dx + dz * dz)) / 150000.0, 0.0, 1.0)));
        }
        h
    }
    fn cell_at(&mut self, n: usize, i: i32, j: i32) -> Option<Rc<Cloud>> {
        if let Some(c) = self.known.get(&(n as u8, i, j)) { return c.clone(); }
        let l = &self.recipe.lattices[n];
        let mut g = Rnd { i, j, k: 100 + n as i32 * 97, seed: self.seed };
        let taken = g.next();
        let x = (i as f64 + 0.12 + 0.76 * g.next()) * l.step;
        let z = (j as f64 + 0.12 + 0.76 * g.next()) * l.step;
        let live = self.lively(x, z);
        let mut cell = None;
        if taken < l.share * (if l.kind == Kind::Storm { 1.0 } else { 2.0 * live }) {
            let g0 = g.next();
            let q = if l.kind == Kind::Heap { g0 * g0 } else { g0 };
            let r = mix(l.r[0], l.r[1], q);
            let low = mix(l.base[0] + self.lift, l.base[1] + self.lift, patch(x, z, 60000.0, 9, self.seed)) + 90.0 * (g.next() - 0.5);
            let base = if low < self.clear_below { low + self.rise(x, z) } else { low };
            let t = if l.kind == Kind::Heap { 0.85 * q + 0.15 * g.next() } else { 0.55 * q + 0.45 * g.next() };
            let top = m::min2(TOP - 300.0, base + mix(l.high[0], l.high[1], t) * (if l.kind == Kind::Storm { 1.0 } else { 0.7 + 0.45 * live }));
            let clear = low < self.clear_below && self.keep_clear.iter().any(|c| { let (dx, dz, d) = (x - c.x, z - c.z, c.r + r * 1.4); dx * dx + dz * dz < d * d });
            if !clear {
                let puffs = puffs_of(l.kind, x, z, r, base, top, &mut g, self.wind);
                let mut reach = 0.0;
                for p in &puffs { reach = m::max2(reach, m::sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)) + m::max2(p.rx, p.rz)); }
                cell = Some(Rc::new(Cloud { kind: l.kind, x, z, r, base, top, reach, puffs }));
            }
        }
        if self.known.len() > 20000 { self.known.clear(); }
        self.known.insert((n as u8, i, j), cell.clone());
        cell
    }
    /// Every cell that can reach into the rectangle, in a fixed order; `storms`: only storms, or all but storms.
    pub fn cells(&mut self, x0: f64, z0: f64, x1: f64, z1: f64, storms: Option<bool>) -> Vec<Rc<Cloud>> {
        let mut out = Vec::new();
        for n in 0..self.recipe.lattices.len() {
            let l = &self.recipe.lattices[n];
            if storms.is_some_and(|s| s != (l.kind == Kind::Storm)) { continue; }
            let r = match l.kind { Kind::Heap => 4200.0, Kind::Tower => 6500.0, Kind::Storm => 50000.0 };
            for i in m::floor((x0 - r) / l.step) as i32..=m::floor((x1 + r) / l.step) as i32 {
                for j in m::floor((z0 - r) / l.step) as i32..=m::floor((z1 + r) / l.step) as i32 {
                    if let Some(c) = self.cell_at(n, i, j) { if c.x + c.reach > x0 && c.x - c.reach < x1 && c.z + c.reach > z0 && c.z - c.reach < z1 { out.push(c); } }
                }
            }
        }
        out
    }
    fn shafts_of(&self, c: &Cloud, out: &mut Vec<Shaft>) {
        let falls = match &self.recipe.rain { Some(f) => f, None => return };
        let mut g = Rnd { i: m::floor(c.x / 50.0) as i32, j: m::floor(c.z / 50.0) as i32, k: 900, seed: self.seed };
        let (wx, wz) = self.wind;
        if c.kind == Kind::Storm {
            let r = c.r * (0.62 + 0.2 * g.next());
            out.push(Shaft { x: c.x + wx * c.r * 0.1, z: c.z + wz * c.r * 0.1, r, rate: 0.85 + 0.15 * g.next(), base: c.base, top: c.top - 1500.0 });
            for _ in 0..4 {
                let on = c.r * (0.45 + 0.75 * g.next());
                let side = (g.next() * 2.0 - 1.0) * c.r * 0.8;
                let r = c.r * (0.22 + 0.26 * g.next());
                out.push(Shaft { x: c.x + wx * on - wz * side, z: c.z + wz * on + wx * side, r, rate: 0.3 + 0.45 * g.next(), base: c.base, top: c.base + (c.top - c.base) * 0.6 });
            }
        } else if c.kind == Kind::Tower && falls.tower != 0.0 && c.top - c.base > 3000.0 && g.next() < 0.75 {
            let x = c.x + (g.next() - 0.5) * c.r * 0.5;
            let z = c.z + (g.next() - 0.5) * c.r * 0.5;
            let r = c.r * (0.5 + 0.25 * g.next());
            out.push(Shaft { x, z, r, rate: falls.tower * (0.45 + 0.55 * g.next()), base: c.base, top: c.base + (c.top - c.base) * 0.7 });
        }
    }
    /// Every shaft of rain that can reach into the rectangle.
    pub fn shafts(&mut self, x0: f64, z0: f64, x1: f64, z1: f64) -> Vec<Shaft> {
        let mut all = Vec::new();
        if self.recipe.rain.is_some() { for c in self.cells(x0, z0, x1, z1, None) { self.shafts_of(&c, &mut all); } }
        all.retain(|s| s.x + s.r > x0 && s.x - s.r < x1 && s.z + s.r > z0 && s.z - s.r < z1);
        all
    }
    /// How hard it rains out of the cloud over a place. `shafts`: those of the area.
    pub fn rain_at(&self, x: f64, z: f64, shafts: &[Shaft]) -> Rain {
        let mut o = Rain::default();
        if let Some(f) = &self.recipe.rain {
            if f.deck != 0.0 {
                let d = &self.recipe.decks[0];
                o.rate = f.deck * clamp(0.2 + 1.5 * (0.6 * patch(x, z, 13000.0, 21, self.seed) + 0.4 * patch(x, z, 4700.0, 22, self.seed) - 0.24), 0.0, 1.0);
                let base = d.base + self.lift;
                o.base = base;
                o.top = base + d.thick * 0.8;
            }
        }
        for s in shafts {
            let (dx, dz) = (x - s.x, z - s.z);
            let d = (dx * dx + dz * dz) / (s.r * s.r);
            if d >= 1.0 { continue; }
            let f = 1.0 - d;
            let v = s.rate * f * f * (3.0 - 2.0 * f) * (0.7 + 0.6 * patch(x, z, 900.0, 23, self.seed));
            if v > o.rate { o.rate = v; o.base = s.base; o.top = s.top; }
        }
        if o.rate > 1.0 { o.rate = 1.0; }
        o
    }
    /// The same in the air at a height, where the rain has drifted since it left the cloud.
    pub fn fall_at(&self, x: f64, y: f64, z: f64, shafts: &[Shaft]) -> Rain {
        let r = self.rain_at(x, z, shafts);
        if self.recipe.rain.is_none() { return r; }
        let h = m::max2(0.0, (if r.base != 0.0 { r.base } else { 1700.0 }) - y) * SLANT;
        if h > 0.0 { self.rain_at(x - self.wind.0 * h, z - self.wind.1 * h, shafts) } else { r }
    }
}
