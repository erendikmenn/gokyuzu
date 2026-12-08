//! src/flight/weather.js: steady wind with a boundary-layer profile, Dryden turbulence (MIL-F-8785C, first order on
//! all three axes) and an ISA temperature deviation. Bit-exact twin: the same operations in the same order; the PRNG is
//! a 32-bit xorshift, the Gaussian a sum of four 16-bit uniforms (no transcendental functions in the noise).
use crate::jsmath as m;
use crate::three::Vec3;
use crate::util::{clamp, DEG, KT};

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

#[derive(Clone, Debug, Default)]
pub struct Weather {
    pub cfg: WeatherCfg,
    pub wx: f64,
    pub wz: f64,
    pub sig_u0: f64,
    pub w20: f64,
    pub sig_hi: f64,
    pub turb_on: bool,
    pub windy: bool,
    pub s: u32,
    pub gu: f64,
    pub gv: f64,
    pub gw: f64,
    pub gx: f64,
    pub gy: f64,
    pub gz: f64,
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
    pub fn new(n: WeatherCfg) -> Self {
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
        w.windy = n.wind_kt > 0.0 || n.gust_kt > 0.0 || n.turbulence > 0.0;   // moving air (autopilot wind laws)
        w.reset();
        w
    }

    /// Re-seeds the PRNG and zeroes the gust filters (model reset).
    pub fn reset(&mut self) {
        self.s = if self.cfg.seed != 0 { self.cfg.seed } else { 0x9e37_79b9 };
        self.gu = 0.0; self.gv = 0.0; self.gw = 0.0; self.gx = 0.0; self.gy = 0.0; self.gz = 0.0;
    }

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
        let f = m::pow(clamp(agl, 2.0, 300.0) / 10.0, 1.0 / 7.0);
        Vec3 { x: self.wx * f + self.gx, y: self.gy, z: self.wz * f + self.gz }
    }
}

/// Max-thrust factor for the temperature deviation (K): airliners flat-rated to ISA+15, fighters not.
pub fn oat_thrust_factor(dt: f64, fighter: bool) -> f64 {
    if fighter { return clamp(1.0 - 0.006 * dt, 0.75, 1.08); }
    if dt <= 15.0 { 1.0 } else { m::max2(0.6, 1.0 - 0.008 * (dt - 15.0)) }
}
