//! src/flight/weather.js: steady wind with a boundary-layer profile, Dryden turbulence (MIL-F-8785C, first order on
//! all three axes) and an ISA temperature deviation. Bit-exact twin: the same operations in the same order; the PRNG is
//! a 32-bit xorshift, the Gaussian a sum of four 16-bit uniforms (no transcendental functions in the noise).
use crate::cloud_field::Place;
use crate::jsmath as m;
use crate::three::Vec3;
use crate::util::{clamp, DEG, KT};
use crate::weather_field::{grip_of, Air, WeatherField};
use alloc::boxed::Box;
use alloc::vec::Vec;

/// Normalized settings (weather.js normalizeWeather; the host normalizes, e.g. turbulence level names → 0..1).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct WeatherCfg {
    pub wind_from_deg: f64,
    pub wind_kt: f64,
    pub gust_kt: f64,
    pub turbulence: f64,
    pub oat_dev_c: f64,
    pub seed: u32,
}

impl WeatherCfg {
    /// weather.js normalizeWeather on already numeric fields (non-finite → 0).
    pub fn normalized(wind_from_deg: f64, wind_kt: f64, gust_kt: f64, turbulence: f64, oat_dev_c: f64, seed: f64) -> Self {
        let num = |x: f64| if m::is_finite(x) { x } else { 0.0 };
        WeatherCfg {
            wind_from_deg: num(wind_from_deg), wind_kt: m::max2(0.0, num(wind_kt)), gust_kt: m::max2(0.0, num(gust_kt)),
            turbulence: clamp(num(turbulence), 0.0, 1.0), oat_dev_c: clamp(num(oat_dev_c), -40.0, 40.0), seed: m::to_uint32(num(seed)),
        }
    }
}

/// The clouds whose air is flown in (weather.js `clouds`): kind = CLOUD_KINDS' number from 1.
#[derive(Clone)]
pub struct CloudsCfg { pub kind: i32, pub seed: i32, pub share: f64, pub keep_clear: Vec<Place> }
pub const CLOUD_KINDS: [&str; 4] = ["parcali", "kapali", "yagmur", "firtina"];
impl CloudsCfg {
    /// None for a number that is no kind (0 = no clouds).
    pub fn new(kind: i32, seed: i32, share: f64, keep_clear: Vec<Place>) -> Option<Self> { if (1..=CLOUD_KINDS.len() as i32).contains(&kind) { Some(CloudsCfg { kind, seed, share, keep_clear }) } else { None } }
    /// weather.js sameClouds
    fn same(&self, b: &Self) -> bool {
        self.kind == b.kind && self.seed == b.seed && self.keep_clear.len() == b.keep_clear.len()
            && self.keep_clear.iter().zip(&b.keep_clear).all(|(p, q)| p.x == q.x && p.z == q.z && p.r == q.r && p.y == q.y)
    }
    /// Places as they lie in the caller's memory: x, z, r, y each.
    pub fn places(d: &[f64]) -> Vec<Place> { d.chunks_exact(4).map(|p| Place { x: p[0], z: p[1], r: p[2], y: p[3] }).collect() }
}

/// The air of the clouds at the aircraft (weather.js makeAir): the comments are there. `from`, `to`: x, y, z, gx, gz as the whole aircraft feels them.
pub struct AirMass {
    of: CloudsCfg, field: WeatherField, size: f64, share: f64, ease: f64, from: [f64; 5], to: [f64; 5], k: i32, n: i32, t: f64, px: f64, py: f64, pz: f64,
    pub x: f64, pub y: f64, pub z: f64, pub gx: f64, pub gz: f64, pub grip: f64, pub rime: f64, pub shake: f64,
}
const EVERY: f64 = 1.0 / 20.0;
const FADE: f64 = 3.0;
const DRIFT_V: f64 = 8.0;
fn felt(a: &Air) -> [f64; 5] { [a.x, a.y, a.z, a.gx, a.gz] }

impl AirMass {
    fn new(c: CloudsCfg, size: f64) -> Self {
        let field = WeatherField::new(CLOUD_KINDS[(c.kind - 1) as usize], c.seed, c.keep_clear.clone());
        AirMass { of: c, field, size, share: 1.0, ease: 0.0, from: [0.0; 5], to: [0.0; 5], k: 0, n: 0, t: 0.0, px: 0.0, py: 0.0, pz: 0.0,
            x: 0.0, y: 0.0, z: 0.0, gx: 0.0, gz: 0.0, grip: 1.0, rime: 0.0, shake: 0.0 }
    }
    fn reset(&mut self) {
        self.ease = self.share; self.k = 0; self.n = 0; self.t = 0.0;
        self.set([0.0; 5]); self.grip = 1.0; self.rime = 0.0; self.shake = 0.0;
    }
    fn set(&mut self, a: [f64; 5]) { self.x = a[0]; self.y = a[1]; self.z = a[2]; self.gx = a[3]; self.gz = a[4]; }
    fn start(&mut self, p: &Vec3, agl: f64) {
        self.from = felt(&self.field.air_at(p.x, p.y, p.z, p.y - agl, self.t));
        self.n = 0; self.k = 0;
        let (a, e) = (self.from, self.ease);
        self.set([a[0] * e, a[1] * e, a[2] * e, a[3] * e, a[4] * e]);
    }
    fn advance(&mut self, dt: f64, p: &Vec3, v: &Vec3, agl: f64, va: f64) {
        if self.ease != self.share { let d = dt / FADE; self.ease = if self.ease < self.share { m::min2(self.share, self.ease + d) } else { m::max2(self.share, self.ease - d) }; }
        let e = self.ease;
        if e == 0.0 { self.set([0.0; 5]); self.grip = 1.0; self.shake = 0.0; self.rime = m::max2(0.0, self.rime - dt / 60.0); self.k = 0; self.n = 0; self.t += dt; return; }
        if self.k >= self.n {
            let (dx, dy, dz) = (p.x - self.px, p.y - self.py, p.z - self.pz);
            if self.n == 0 || dx * dx + dy * dy + dz * dz > 900.0 { self.start(p, agl); } else { self.from = self.to; }
            self.n = m::max2(1.0, m::round(EVERY / dt)) as i32;
            let t = self.n as f64 * dt;
            self.k = 0;
            self.px = p.x + v.x * t; self.py = p.y + v.y * t; self.pz = p.z + v.z * t;
            let raw = self.field.air_at(self.px, self.py, self.pz, p.y - agl, self.t + t);
            let r = felt(&raw);
            let s = m::max2(va, DRIFT_V) * t;
            let c = s / (self.size + s);
            for i in 0..5 { self.to[i] = self.from[i] + (r[i] - self.from[i]) * c; }
            self.shake = raw.shake * e;
            self.grip = if agl < 15.0 { grip_of(self.field.wet_at(p.x, p.z, p.y - agl) * e) } else { 1.0 };
            self.rime = clamp(self.rime + (if raw.ice > 0.0 { raw.ice * e / 240.0 } else if p.y < 2300.0 { -1.0 / 60.0 } else { -1.0 / 600.0 }) * t, 0.0, 1.0);
        }
        self.k += 1; self.t += dt;
        let f = self.k as f64 / self.n as f64;
        let mut now = [0.0; 5];
        for i in 0..5 { now[i] = (self.from[i] + (self.to[i] - self.from[i]) * f) * e; }
        self.set(now);
    }
}

#[derive(Default)]
pub struct Weather {
    pub cfg: WeatherCfg,
    pub wx: f64,
    pub wz: f64,
    pub sig_u0: f64,
    pub w20: f64,
    pub sig_hi: f64,
    pub turb_on: bool,
    pub windy: bool,
    /// a wind besides the clouds' air
    pub steady: bool,
    pub s: u32,
    pub gu: f64,
    pub gv: f64,
    pub gw: f64,
    pub gx: f64,
    pub gy: f64,
    pub gz: f64,
    /// the air of the clouds, None = none (JS `air` null)
    pub air: Option<Box<AirMass>>,
}

fn hi_sigma(t: f64) -> f64 {
    if t <= 0.33 { return (t / 0.33) * 1.5; }
    if t <= 0.67 { return 1.5 + ((t - 0.33) / 0.34) * 1.5; }
    3.0 + ((t - 0.67) / 0.33) * 3.0
}

#[inline]
fn filt(g: f64, x: f64, sig: f64, n: f64) -> f64 {
    let a = 1.0 / (1.0 + x);
    a * g + sig * m::sqrt(1.0 - a * a) * n
}

impl Weather {
    /// weather.js makeWeather. `size`: over how many metres of air the aircraft takes the mean; `was`: the weather before it, in flight.
    pub fn new(n: WeatherCfg, clouds: Option<CloudsCfg>, size: f64, was: Option<Weather>) -> Self {
        let w_ = n.wind_kt * KT;
        let d = n.wind_from_deg * DEG;
        let mut w = Weather {
            cfg: n,
            wx: -m::sin(d) * w_, wz: m::cos(d) * w_,
            sig_u0: if n.gust_kt > n.wind_kt { ((n.gust_kt - n.wind_kt) * KT) / 3.0 } else { 0.0 },
            w20: m::max2(45.0 * KT * n.turbulence, 0.93 * w_),
            sig_hi: hi_sigma(n.turbulence),
            ..Default::default()
        };
        w.turb_on = n.turbulence > 0.0 || w.sig_u0 > 0.0;
        w.windy = n.wind_kt > 0.0 || n.gust_kt > 0.0 || n.turbulence > 0.0 || clouds.is_some();   // moving air (autopilot wind laws)
        w.steady = n.wind_kt > 0.0 || w.turb_on;
        w.reset();
        if let Some(c) = clouds {
            let share = c.share;
            let mut a = match was.and_then(|w| w.air) { Some(a) if a.of.same(&c) => a, _ => Box::new(AirMass::new(c, size)) };
            a.share = share;
            w.air = Some(a);
        }
        w
    }

    /// Re-seeds the PRNG and zeroes the gust filters (model reset).
    pub fn reset(&mut self) {
        self.s = if self.cfg.seed != 0 { self.cfg.seed } else { 0x9e37_79b9 };
        self.gu = 0.0; self.gv = 0.0; self.gw = 0.0; self.gx = 0.0; self.gy = 0.0; self.gz = 0.0;
        if let Some(a) = self.air.as_mut() { a.reset(); }
    }

    /// weather.js airStart (nothing without clouds): a start at p, agl m over the ground.
    pub fn air_start(&mut self, p: &Vec3, agl: f64) { if let Some(a) = self.air.as_mut() { a.start(p, agl); } }

    /// weather.js airAdvance (nothing without clouds): one substep; p, v place and velocity, va the airspeed.
    #[inline]
    pub fn air_advance(&mut self, dt: f64, p: &Vec3, v: &Vec3, agl: f64, va: f64) { if let Some(a) = self.air.as_mut() { a.advance(dt, p, v, agl, va); } }

    #[inline]
    fn next(&mut self) -> u32 {
        let mut s = self.s;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        self.s = s;
        s
    }

    #[inline]
    fn gauss(&mut self) -> f64 {
        let a = self.next();
        let b = self.next();
        let sum = (a & 0xffff) as f64 + (a >> 16) as f64 + (b & 0xffff) as f64 + (b >> 16) as f64;
        (sum - 131070.0) * (1.0 / 37837.23)
    }

    /// One substep dt at height agl (m), airspeed v (m/s), heading psi (rad).
    pub fn advance(&mut self, dt: f64, agl: f64, v: f64, psi: f64) {
        if !self.turb_on { return; }
        let h = m::max2(agl, 3.0);
        let (lu, lw, mut su, sw);
        if h >= 610.0 { lu = 533.0; lw = 533.0; su = self.sig_hi; sw = self.sig_hi; }
        else {
            let hl = m::min2(h, 305.0);
            let k = 0.177 + 0.0027 * hl;
            let swl = if self.cfg.turbulence > 0.0 { 0.1 * self.w20 } else { 0.0 };
            let lul = hl / m::pow(k, 1.2);
            let sul = swl / m::pow(k, 0.4);
            if h <= 305.0 { lu = lul; lw = hl; su = sul; sw = swl; }
            else {
                let f = (h - 305.0) / 305.0;
                lu = lul + (533.0 - lul) * f; lw = hl + (533.0 - hl) * f;
                su = sul + (self.sig_hi - sul) * f; sw = swl + (self.sig_hi - swl) * f;
            }
        }
        if su < self.sig_u0 { su = self.sig_u0; }
        let vf = m::max2(v, 5.0);
        let n = self.gauss(); self.gu = filt(self.gu, (vf * dt) / lu, su, n);
        let n = self.gauss(); self.gv = filt(self.gv, (vf * dt) / (0.5 * lu), su, n);
        let n = self.gauss(); self.gw = filt(self.gw, (vf * dt) / (0.5 * lw), sw, n);
        let s = m::sin(psi);
        let c = m::cos(psi);
        self.gx = self.gu * s + self.gv * c;
        self.gz = -self.gu * c + self.gv * s;
        self.gy = self.gw;
    }

    /// World wind vector (m/s, the velocity of the air) at height agl: steady profile + current gust.
    pub fn wind_at(&self, agl: f64) -> Vec3 {
        if let Some(a) = self.air.as_ref() { if !self.steady { return Vec3 { x: a.x, y: a.y, z: a.z }; } }
        let f = m::pow(clamp(agl, 2.0, 300.0) / 10.0, 1.0 / 7.0);
        let mut out = Vec3 { x: self.wx * f + self.gx, y: self.gy, z: self.wz * f + self.gz };
        if let Some(a) = self.air.as_ref() { out.x += a.x; out.y += a.y; out.z += a.z; }
        out
    }
}

/// Max-thrust factor for the temperature deviation (K): airliners flat-rated to ISA+15, fighters not.
pub fn oat_thrust_factor(dt: f64, fighter: bool) -> f64 {
    if fighter { return clamp(1.0 - 0.006 * dt, 0.75, 1.08); }
    if dt <= 15.0 { 1.0 } else { m::max2(0.6, 1.0 - 0.008 * (dt - 15.0)) }
}
