//! src/flight/weather-field.js: the air in and around the clouds of `?hava=`: draughts, gusts, rain, snow, ice and the wet ground, read from the
//! same seeded list of clouds as the picture ([`crate::cloud_field`]). Bit-exact twin; the flight models ask it through [`crate::weather`]. The
//! reasons are in the JS file.
use crate::cloud_field::{bits, hash, patch, Cloud, CloudField, Kind, Place, Shaft, SLANT};
use crate::jsmath as m;
use alloc::rc::Rc;
use alloc::vec::Vec;

fn clamp(v: f64, a: f64, b: f64) -> f64 { if v < a { a } else if v > b { b } else { v } }
fn ease(t: f64) -> f64 { t * t * (3.0 - 2.0 * t) }
fn step(a: f64, b: f64, v: f64) -> f64 { ease(clamp((v - a) / (b - a), 0.0, 1.0)) }

const ROUGH: f64 = 37000.0;
const AHEAD: f64 = 1000.0;
const SMALL: f64 = 10000.0;
const EDDY: [f64; 4] = [420.0, 160.0, 60.0, 23.0];
const SHARE: [f64; 4] = [0.661, 0.531, 0.421, 0.331];
const UNIT: f64 = 2.75;
const DRIFT: f64 = 8.0;
const LAYER: f64 = 104.0;

/// Three gusts at once and the slopes of the second (weather-field.js gust): x, y, z, gx, gz.
const TEN: f64 = 2.0 / 1023.0;
fn gust(x: f64, y: f64, z: f64, size: f64, k: i32, seed: i32) -> [f64; 5] {
    let (u, v, w) = (x / size, y / size, z / size);
    let (i, j, l) = (m::floor(u), m::floor(v), m::floor(w));
    let (fu, fw) = (u - i, w - l);
    let (a, t, b) = (ease(fu), ease(v - j), ease(fw));
    let (i, j, l) = (i as i32, j as i32, l as i32);
    let (mut sx, mut sy, mut sz, mut gx, mut gz) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for n in 0..2 {
        let c = k + (j + n) * 7;
        let s = if n == 0 { 1.0 - t } else { t };
        let (h0, h1, h2, h3) = (bits(i, l, c, seed), bits(i + 1, l, c, seed), bits(i, l + 1, c, seed), bits(i + 1, l + 1, c, seed));
        let (w0, w1, w2, w3) = (s * (1.0 - a) * (1.0 - b), s * a * (1.0 - b), s * (1.0 - a) * b, s * a * b);
        let ten = |h: u32, by: u32| ((h >> by) & 1023) as f64;
        let (y0, y1, y2, y3) = (ten(h0, 10), ten(h1, 10), ten(h2, 10), ten(h3, 10));
        sx += w0 * ten(h0, 0) + w1 * ten(h1, 0) + w2 * ten(h2, 0) + w3 * ten(h3, 0);
        sy += w0 * y0 + w1 * y1 + w2 * y2 + w3 * y3;
        sz += w0 * ten(h0, 20) + w1 * ten(h1, 20) + w2 * ten(h2, 20) + w3 * ten(h3, 20);
        gx += s * ((y1 - y0) * (1.0 - b) + (y3 - y2) * b);
        gz += s * ((y2 - y0) * (1.0 - a) + (y3 - y1) * a);
    }
    [sx * TEN - 1.0, sy * TEN - 1.0, sz * TEN - 1.0, gx * TEN * (6.0 * fu * (1.0 - fu) / size), gz * TEN * (6.0 * fw * (1.0 - fw) / size)]
}

fn column(d: f64, r: f64, edge: f64) -> f64 {
    if d >= r * 1.7 + edge { return 0.0; }
    1.0 - step(r - edge * 0.5, r + edge * 0.5, d) - 0.2 * step(r, r + edge, d) * (1.0 - step(r * 1.25, r * 1.7 + edge, d))
}

fn column_slope(d: f64, r: f64, edge: f64) -> f64 {
    let t = (d - r + edge * 0.5) / edge;
    if t > 0.0 && t < 1.0 { -6.0 * t * (1.0 - t) / edge } else { 0.0 }
}

/// What a cloud does to the air.
#[derive(Clone, Copy, Debug)]
struct Draughts { up: f64, up_r: f64, up_x: f64, up_z: f64, down: f64, down_r: f64, down_x: f64, down_z: f64, rough: f64, burst: f64, burst_r: f64, burst_x: f64, burst_z: f64 }

fn draughts(c: &Cloud, wind: (f64, f64), seed: i32, rains: bool) -> Draughts {
    let (i, j) = (m::floor(c.x / 50.0) as i32, m::floor(c.z / 50.0) as i32);
    let (u, v, high) = (hash(i, j, 1300, seed), hash(i, j, 1301, seed), c.top - c.base);
    let (wx, wz) = wind;
    let (p, q, on) = (hash(i, j, 1302, seed), hash(i, j, 1303, seed), c.r * 0.1 + SLANT * 0.8 * c.base);
    let (burst_x, burst_z) = (c.x + wx * on, c.z + wz * on);
    match c.kind {
        Kind::Storm => Draughts {
            burst: 10.0 + 6.0 * p, burst_r: 700.0 + 400.0 * q, burst_x, burst_z,
            up: 14.0 + 8.0 * u, up_r: c.r * 0.33, up_x: c.x - wx * c.r * 0.1, up_z: c.z - wz * c.r * 0.1,
            down: 7.0 + 6.0 * v, down_r: c.r * 0.3, down_x: c.x + wx * c.r * 0.66, down_z: c.z + wz * c.r * 0.66, rough: 4.4 + 1.2 * u,
        },
        Kind::Tower => {
            let g = clamp((high - 2200.0) / 3600.0, 0.0, 1.0);
            Draughts {
                burst: if rains && g > 0.5 { 5.0 + 3.0 * p } else { 0.0 }, burst_r: 600.0 + 300.0 * q, burst_x, burst_z,
                up: 5.0 + 6.0 * g + 2.0 * u, up_r: c.r * 0.4, up_x: c.x + wx * c.r * 0.06, up_z: c.z + wz * c.r * 0.06,
                down: g * (2.0 + 3.0 * v), down_r: c.r * 0.35, down_x: c.x + wx * c.r * 0.75, down_z: c.z + wz * c.r * 0.75, rough: 2.3 + 1.2 * g,
            }
        }
        Kind::Heap => {
            let g = clamp((c.r - 650.0) / 1850.0, 0.0, 1.0);
            Draughts { burst: 0.0, burst_r: 1.0, burst_x: 0.0, burst_z: 0.0, up: 2.0 + 3.5 * g + 1.5 * u, up_r: c.r * 0.4, up_x: c.x, up_z: c.z, down: 0.0, down_r: 0.0, down_x: 0.0, down_z: 0.0, rough: 1.3 + g }
        }
    }
}

/// The puffs of a cloud that can matter within CLOSE metres of a place (weather-field.js close): changes no result.
const CLOSE: f64 = 200.0;
struct Near { cloud: Rc<Cloud>, air: Draughts, own: f64, far: f64, x: f64, y: f64, z: f64, close: Vec<u32> }

impl Near {
    fn gather(&mut self, x: f64, y: f64, z: f64) {
        let (dx, dy, dz) = (x - self.x, y - self.y, z - self.z);
        if dx * dx + dy * dy + dz * dz <= CLOSE * CLOSE { return; }
        self.x = x; self.y = y; self.z = z;
        self.close.clear();
        for (i, p) in self.cloud.puffs.iter().enumerate() {
            let (u, v, w) = (x - p.x, y - p.y, z - p.z);
            let r = m::max2(m::max2(p.rx, p.ry), p.rz) + CLOSE;
            if u * u + v * v + w * w < r * r { self.close.push(i as u32); }
        }
    }
}

fn inside(near: &mut Near, x: f64, y: f64, z: f64) -> f64 {
    near.gather(x, y, z);
    let mut most = 0.0;
    for i in &near.close {
        let p = &near.cloud.puffs[*i as usize];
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
pub struct Air { pub x: f64, pub y: f64, pub z: f64, /// how its rise changes to the east and to the south (1/s)
    pub gx: f64, pub gz: f64, pub shake: f64, pub cloud: f64, pub rain: f64, pub snow: f64, pub ice: f64 }

pub struct WeatherField { pub field: CloudField, near: Vec<Near>, shafts: Vec<Shaft>, nx: f64, nz: f64 }

impl WeatherField {
    pub fn new(kind: &str, seed: i32, keep_clear: Vec<Place>) -> Self {
        WeatherField { field: CloudField::new(kind, seed, keep_clear), near: Vec::new(), shafts: Vec::new(), nx: f64::NAN, nz: f64::NAN }
    }
    fn around(&mut self, x: f64, z: f64) {
        let (dx, dz) = (x - self.nx, z - self.nz);
        if dx * dx + dz * dz <= AHEAD * AHEAD { return; }
        self.nx = x;
        self.nz = z;
        let (wind, seed, rains) = (self.field.wind, self.field.seed, self.field.recipe.rain.is_some());
        self.near.clear();
        for (r, storms) in [(ROUGH + AHEAD, true), (SMALL, false)] {
            for c in self.field.cells(x - r, z - r, x + r, z + r, Some(storms)) {
                let (a, b) = (c.x - x, c.z - z);
                let air = draughts(&c, wind, seed, rains);
                let own = m::max2(c.r * 1.7, if air.burst > 0.0 { c.r * 0.1 + SLANT * 0.8 * c.base + 5.0 * air.burst_r } else { 0.0 });
                let reach = m::max2(m::max2(c.reach, if storms { ROUGH + c.r } else { 0.0 }), own);
                let far = reach + AHEAD;
                if a * a + b * b < far * far { self.near.push(Near { cloud: c, air, own, far: reach, x: 1e12, y: 1e12, z: 1e12, close: Vec::new() }); }
            }
        }
        let k = AHEAD + 2500.0;
        self.shafts = self.field.shafts(x - k, z - k, x + k, z + k);
    }
    pub fn air_at(&mut self, x: f64, y: f64, z: f64, ground: f64, t: f64) -> Air {
        self.around(x, z);
        let (wind, seed) = (self.field.wind, self.field.seed);
        let (mut vx, mut vy, mut vz, mut gx, mut gz, mut shake, mut cloud) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        let agl = if y - ground > 0.0 { y - ground } else { 0.0 };
        let floor = step(0.0, 450.0, agl);
        for near in &mut self.near {
            let (c, a) = (near.cloud.clone(), near.air);
            let (dx, dz) = (x - c.x, z - c.z);
            let dd = dx * dx + dz * dz;
            if dd >= near.far * near.far { continue; }
            let d = m::sqrt(dd);
            let storm = c.kind == Kind::Storm;
            let mut up = 0.0;
            if dd < near.own * near.own {
                let (ux, uz) = (x - a.up_x, z - a.up_z);
                let ud = m::sqrt(ux * ux + uz * uz);
                up = column(ud, a.up_r, 60.0 + a.up_r * 0.07);
                if up != 0.0 {
                    let (t0, t1) = if storm { (2600.0, 900.0) } else { (500.0, 0.0) };
                    let h = floor * (0.35 + 0.65 * step(c.base * 0.35, c.base, y)) * (1.0 - step(c.top - t0, c.top - t1, y));
                    let s = a.up * h * (0.8 + 0.35 * patch(x, z, 700.0, 31, seed));
                    let e = column_slope(ud, a.up_r, 60.0 + a.up_r * 0.07);
                    vy += s * up;
                    if e != 0.0 { gx += s * e * ux / ud; gz += s * e * uz / ud; }
                }
                if a.down > 0.0 {
                    let (sx, sz) = (x - a.down_x, z - a.down_z);
                    let sd = m::sqrt(sx * sx + sz * sz);
                    let down = column(sd, a.down_r, 60.0 + a.down_r * 0.07);
                    let h = 1.0 - step(c.base + 2500.0, c.base + 4500.0, y);
                    if down != 0.0 {
                        let s = a.down * h * floor * (0.8 + 0.35 * patch(x, z, 700.0, 32, seed));
                        let e = column_slope(sd, a.down_r, 60.0 + a.down_r * 0.07);
                        vy -= s * down;
                        if e != 0.0 { gx -= s * e * sx / sd; gz -= s * e * sz / sd; }
                    }
                    let out = a.down * 0.9 * (1.0 - step(120.0, 700.0, agl)) * step(0.0, a.down_r, sd) * (1.0 - step(a.down_r, a.down_r * 2.4, sd));
                    if out > 0.0 && sd > 1.0 { vx += out * sx / sd; vz += out * sz / sd; }
                }
                if a.burst > 0.0 && y < c.base + 1500.0 {
                    let (bx, bz) = (x - a.burst_x, z - a.burst_z);
                    let q = (bx * bx + bz * bz) / (a.burst_r * a.burst_r);
                    if q < 25.0 {
                        let s = a.burst * (1.0 - step(9.0, 25.0, q)) * (1.0 - step(c.base, c.base + 1500.0, y)) / a.burst_r;
                        let w = 1.0 / (1.0 + q);
                        let t = agl / LAYER;
                        let n = 1.0 / (1.0 + t * t);
                        let o = s * 6.1584 * w * t * n * n;
                        vx += o * bx;
                        vz += o * bz;
                        vy -= s * 6.1584 * w * w * LAYER * t * t * n;
                    }
                }
            }
            let deep = if d < c.reach && y > c.base - 200.0 && y < c.top + 200.0 { inside(near, x, y, z) } else { 0.0 };
            if deep > cloud { cloud = deep; }
            let mut s = a.rough * m::max2(deep, if up > 0.0 { 0.6 * up * floor * (1.0 - step(c.top, c.top + 600.0, y)) } else { 0.0 });
            if storm {
                let t = clamp(1.0 - (d - c.r) / ROUGH, 0.0, 1.0);
                let ahead = if d > 1.0 { (dx * wind.0 + dz * wind.1) / d } else { 0.0 };
                let e = 1.2 * t * t * t * (1.0 + 0.35 * ahead) * step(0.0, 1200.0, agl) * (1.0 - step(c.top + 500.0, c.top + 2500.0, y));
                if e > s { s = e; }
            }
            if s > shake { shake = s; }
        }
        for s in self.field.recipe.decks { let base = s.base + self.field.lift; if y > base && y < base + s.thick { let e = 0.45 * s.cover; if e > shake { shake = e; } } }
        let r = self.field.fall_at(x, y, z, &self.shafts);
        let rate = if y < r.top { r.rate } else { 0.0 };
        let snow = clamp((y - 2100.0) / 700.0, 0.0, 1.0);
        if rate > 0.0 { vy -= 2.0 * rate * rate * floor; if 1.1 * rate > shake { shake = 1.1 * rate; } }
        if shake > 0.0 {
            let (ex, ez) = (x - wind.0 * DRIFT * t, z - wind.1 * DRIFT * t);
            for n in 0..EDDY.len() {
                let g = shake * SHARE[n] * UNIT;
                let f = g * floor;
                let e = gust(ex, y, ez, EDDY[n], 2000 + n as i32 * 100000, seed);
                vx += g * e[0]; vz += g * e[2]; vy += f * e[1]; gx += f * e[3]; gz += f * e[4];
            }
        }
        Air { x: vx, y: vy, z: vz, gx, gz, shake, cloud, rain: rate * (1.0 - snow), snow: rate * snow, ice: cloud * step(2300.0, 3000.0, y) * (1.0 - step(5200.0, 7000.0, y)) }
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
