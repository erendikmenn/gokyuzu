//! src/flight/weather-field.js: the air in and around the clouds of `?hava=`: draughts, gusts, rain, snow, ice and the wet ground, read from the
//! same seeded list of clouds as the picture ([`crate::cloud_field`]). Bit-exact twin; not wired into the flight models yet. The reasons are in
//! the JS file.
use crate::cloud_field::{hash, patch, Cloud, CloudField, Kind, Place, Shaft};
use crate::jsmath as m;
use alloc::rc::Rc;
use alloc::vec::Vec;

fn clamp(v: f64, a: f64, b: f64) -> f64 { if v < a { a } else if v > b { b } else { v } }
fn ease(t: f64) -> f64 { t * t * (3.0 - 2.0 * t) }
fn step(a: f64, b: f64, v: f64) -> f64 { ease(clamp((v - a) / (b - a), 0.0, 1.0)) }

const ROUGH: f64 = 37000.0;
const AHEAD: f64 = 1000.0;
const EDDY: [f64; 3] = [420.0, 150.0, 55.0];
const SHARE: [f64; 3] = [0.72, 0.55, 0.32];
const UNIT: f64 = 2.75;

fn eddy(x: f64, y: f64, z: f64, size: f64, k: i32, seed: i32) -> f64 {
    let v = y / size;
    let fj = m::floor(v);
    let (j, t) = (fj as i32, ease(v - fj));
    let a = patch(x, z, size, k + j * 7, seed);
    let b = patch(x, z, size, k + (j + 1) * 7, seed);
    (a + (b - a) * t) * 2.0 - 1.0
}

fn column(d: f64, r: f64, edge: f64) -> f64 {
    if d >= r * 1.7 + edge { return 0.0; }
    1.0 - step(r - edge * 0.5, r + edge * 0.5, d) - 0.2 * step(r, r + edge, d) * (1.0 - step(r * 1.25, r * 1.7 + edge, d))
}

/// What a cloud does to the air.
#[derive(Clone, Copy, Debug)]
struct Draughts { up: f64, up_r: f64, up_x: f64, up_z: f64, down: f64, down_r: f64, down_x: f64, down_z: f64, rough: f64 }

fn draughts(c: &Cloud, wind: (f64, f64), seed: i32) -> Draughts {
    let (i, j) = (m::floor(c.x / 50.0) as i32, m::floor(c.z / 50.0) as i32);
    let (u, v, high) = (hash(i, j, 1300, seed), hash(i, j, 1301, seed), c.top - c.base);
    let (wx, wz) = wind;
    match c.kind {
        Kind::Storm => Draughts {
            up: 14.0 + 8.0 * u, up_r: c.r * 0.42, up_x: c.x - wx * c.r * 0.3, up_z: c.z - wz * c.r * 0.3,
            down: 7.0 + 6.0 * v, down_r: c.r * 0.45, down_x: c.x + wx * c.r * 0.35, down_z: c.z + wz * c.r * 0.35, rough: 4.6 + 1.4 * u,
        },
        Kind::Tower => {
            let g = clamp((high - 2200.0) / 3600.0, 0.0, 1.0);
            Draughts {
                up: 5.0 + 6.0 * g + 2.0 * u, up_r: c.r * 0.5, up_x: c.x, up_z: c.z,
                down: g * (2.0 + 3.0 * v), down_r: c.r * 0.35, down_x: c.x + wx * c.r * 0.75, down_z: c.z + wz * c.r * 0.75, rough: 1.7 + 1.5 * g,
            }
        }
        Kind::Heap => {
            let g = clamp((c.r - 650.0) / 1850.0, 0.0, 1.0);
            Draughts { up: 2.0 + 3.5 * g + 1.5 * u, up_r: c.r * 0.6, up_x: c.x, up_z: c.z, down: 0.0, down_r: 0.0, down_x: 0.0, down_z: 0.0, rough: 0.9 + 0.7 * g }
        }
    }
}

fn inside(c: &Cloud, x: f64, y: f64, z: f64) -> f64 {
    let mut most = 0.0;
    for p in &c.puffs {
        if y < p.base { continue; }
        let (dx, dy, dz) = (x - p.x, y - p.y, z - p.z);
        let u = (dx * p.c + dz * p.s) / p.rx;
        let v = dy / p.ry;
        let w = (dz * p.c - dx * p.s) / p.rz;
        let q = u * u + v * v + w * w;
        if q >= 1.0 { continue; }
        let least = m::min2(m::min2(p.rx, p.ry), p.rz);
        let d = clamp((1.0 - m::sqrt(q)) * least / 150.0, 0.0, 1.0) * (1.0 - 0.7 * p.wisp);
        if d > most { most = d; }
    }
    most
}

/// The air at a place: its velocity (m/s, gusts included), how strong the gusts are, how deep in a cloud, rain, snow and ice.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Air { pub x: f64, pub y: f64, pub z: f64, pub shake: f64, pub cloud: f64, pub rain: f64, pub snow: f64, pub ice: f64 }

pub struct WeatherField { pub field: CloudField, near: Vec<(Rc<Cloud>, Draughts)>, shafts: Vec<Shaft>, nx: f64, nz: f64 }

impl WeatherField {
    pub fn new(kind: &str, seed: i32, keep_clear: Vec<Place>) -> Self {
        WeatherField { field: CloudField::new(kind, seed, keep_clear), near: Vec::new(), shafts: Vec::new(), nx: f64::NAN, nz: f64::NAN }
    }
    fn around(&mut self, x: f64, z: f64) {
        let (dx, dz) = (x - self.nx, z - self.nz);
        if dx * dx + dz * dz <= AHEAD * AHEAD { return; }
        self.nx = x;
        self.nz = z;
        let r = ROUGH + AHEAD;
        let (wind, seed) = (self.field.wind, self.field.seed);
        let all = self.field.cells(x - r, z - r, x + r, z + r);
        self.near.clear();
        for c in all {
            let (a, b) = (c.x - x, c.z - z);
            let far = (if c.kind == Kind::Storm { m::max2(ROUGH + c.r, c.reach) } else { m::max2(c.reach, c.r * 2.6) }) + AHEAD;
            if a * a + b * b < far * far { let d = draughts(&c, wind, seed); self.near.push((c, d)); }
        }
        let k = AHEAD + 2500.0;
        self.shafts = self.field.shafts(x - k, z - k, x + k, z + k);
    }
    pub fn air_at(&mut self, x: f64, y: f64, z: f64, ground: f64) -> Air {
        self.around(x, z);
        let (wind, seed) = (self.field.wind, self.field.seed);
        let (mut vx, mut vy, mut vz, mut shake, mut cloud) = (0.0, 0.0, 0.0, 0.0, 0.0);
        let agl = if y - ground > 0.0 { y - ground } else { 0.0 };
        let floor = step(0.0, 450.0, agl);
        for (c, a) in &self.near {
            let (dx, dz) = (x - c.x, z - c.z);
            let d = m::sqrt(dx * dx + dz * dz);
            let storm = c.kind == Kind::Storm;
            let (ux, uz) = (x - a.up_x, z - a.up_z);
            let ud = m::sqrt(ux * ux + uz * uz);
            let up = column(ud, a.up_r, 60.0 + a.up_r * 0.07);
            if up != 0.0 {
                let (t0, t1) = if storm { (2600.0, 900.0) } else { (500.0, 0.0) };
                let h = floor * (0.35 + 0.65 * step(c.base * 0.35, c.base, y)) * (1.0 - step(c.top - t0, c.top - t1, y));
                vy += a.up * up * h * (0.8 + 0.35 * patch(x, z, 700.0, 31, seed));
            }
            if a.down > 0.0 {
                let (sx, sz) = (x - a.down_x, z - a.down_z);
                let sd = m::sqrt(sx * sx + sz * sz);
                let down = column(sd, a.down_r, 60.0 + a.down_r * 0.07);
                let h = 1.0 - step(c.base + 2500.0, c.base + 4500.0, y);
                if down != 0.0 { vy -= a.down * down * h * floor * (0.8 + 0.35 * patch(x, z, 700.0, 32, seed)); }
                let out = a.down * 0.9 * (1.0 - step(120.0, 700.0, agl)) * step(0.0, a.down_r, sd) * (1.0 - step(a.down_r, a.down_r * 2.4, sd));
                if out > 0.0 && sd > 1.0 { vx += out * sx / sd; vz += out * sz / sd; }
            }
            let deep = if d < c.reach && y > c.base - 200.0 && y < c.top + 200.0 { inside(c, x, y, z) } else { 0.0 };
            if deep > cloud { cloud = deep; }
            let mut s = a.rough * m::max2(deep, if up > 0.0 { 0.6 * up * floor * (1.0 - step(c.top, c.top + 600.0, y)) } else { 0.0 });
            if storm {
                let t = clamp(1.0 - (d - c.r) / ROUGH, 0.0, 1.0);
                let ahead = if d > 1.0 { (dx * wind.0 + dz * wind.1) / d } else { 0.0 };
                let e = 2.3 * t * t * t * (1.0 + 0.35 * ahead) * step(0.0, 1200.0, agl) * (1.0 - step(c.top + 500.0, c.top + 2500.0, y));
                if e > s { s = e; }
            }
            if s > shake { shake = s; }
        }
        for s in self.field.recipe.decks { let base = s.base + self.field.lift; if y > base && y < base + s.thick { let e = 0.45 * s.cover; if e > shake { shake = e; } } }
        if shake > 0.0 {
            for n in 0..3 {
                let g = shake * SHARE[n] * UNIT;
                let k = 2000 + n as i32 * 100000;
                vx += g * eddy(x, y, z, EDDY[n], k, seed);
                vy += g * floor * eddy(x, y, z, EDDY[n], k + 30000, seed);
                vz += g * eddy(x, y, z, EDDY[n], k + 60000, seed);
            }
        }
        let r = self.field.fall_at(x, y, z, &self.shafts);
        let rate = if y < r.top { r.rate } else { 0.0 };
        let snow = clamp((y - 2100.0) / 700.0, 0.0, 1.0);
        Air { x: vx, y: vy, z: vz, shake, cloud, rain: rate * (1.0 - snow), snow: rate * snow, ice: cloud * step(2300.0, 3000.0, y) * (1.0 - step(5200.0, 7000.0, y)) }
    }
    /// How wet the ground is: 0 dry .. 1 wet, 1 .. 2 water stands on it.
    pub fn wet_at(&mut self, x: f64, z: f64, ground: f64) -> f64 {
        self.around(x, z);
        let rate = self.field.fall_at(x, ground, z, &self.shafts).rate;
        step(0.02, 0.22, rate) + step(0.55, 0.95, rate)
    }
}

/// What is left of a tyre's grip on ground that wet.
pub fn grip_of(wet: f64) -> f64 { 1.0 / (1.0 + 0.32 * clamp(wet, 0.0, 1.0) + 0.42 * clamp(wet - 1.0, 0.0, 1.0)) }
