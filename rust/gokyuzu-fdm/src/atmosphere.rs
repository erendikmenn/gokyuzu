//! src/flight/fixedwing-atmosphere.js: ISA (troposphere + lower stratosphere) and airspeed conversions. SI units.
use crate::jsmath as m;
use crate::util::{clamp, G0};

pub const R_AIR: f64 = 287.053;
pub const GAMMA: f64 = 1.4;
pub const P0: f64 = 101325.0;
pub const T0: f64 = 288.15;
pub const RHO0: f64 = 1.225;

/// `Math.sqrt(GAMMA * R_AIR * T0)` (computed once, like the JS module constant).
#[inline]
pub fn a0() -> f64 { m::sqrt(GAMMA * R_AIR * T0) }

#[derive(Clone, Copy, Debug, Default)]
pub struct Isa {
    pub t: f64,
    pub p: f64,
    pub rho: f64,
    pub a: f64,
    pub sigma: f64,
    pub theta: f64,
    pub delta: f64,
}

pub fn isa(h: f64, out: &mut Isa) {
    let h = clamp(h, -1000.0, 32000.0);
    let (t, p);
    if h < 11000.0 {
        t = T0 - 0.0065 * h;
        p = P0 * m::pow(t / T0, 5.255877);
    } else if h < 20000.0 {
        t = 216.65;
        p = 22632.06 * m::exp((-G0 * (h - 11000.0)) / (R_AIR * t));
    } else {
        t = 216.65 + 0.001 * (h - 20000.0);
        p = 5474.889 * m::pow(t / 216.65, -34.1632);
    }
    out.t = t;
    out.p = p;
    out.rho = p / (R_AIR * t);
    out.a = m::sqrt(GAMMA * R_AIR * t);
    out.sigma = out.rho / RHO0;
    out.theta = t / T0;
    out.delta = p / P0;
}

pub fn impact_pressure(mach: f64, p: f64) -> f64 {
    if mach <= 1.0 { return p * (m::pow(1.0 + 0.2 * mach * mach, 3.5) - 1.0); }
    p * ((166.92158 * m::pow(mach, 7.0)) / m::pow(7.0 * mach * mach - 1.0, 2.5) - 1.0)
}

pub fn mach_from_impact(qc: f64, p: f64) -> f64 {
    let r = qc / p;
    if r <= m::pow(1.2, 3.5) - 1.0 { return m::sqrt(5.0 * (m::pow(r + 1.0, 2.0 / 7.0) - 1.0)); }
    let mut mm = 1.2;
    for _ in 0..12 { mm = 0.881285 * m::sqrt((r + 1.0) * m::pow(1.0 - 1.0 / (7.0 * mm * mm), 2.5)); }
    mm
}

pub fn cas_from_tas(tas: f64, h: f64) -> f64 {
    let mut s = Isa::default();
    isa(h, &mut s);
    let mach = m::max2(0.0, tas) / s.a;
    let qc = impact_pressure(mach, s.p);
    a0() * mach_from_impact(qc, P0)
}

pub fn tas_from_cas(cas: f64, h: f64) -> f64 {
    let mut s = Isa::default();
    isa(h, &mut s);
    let qc = impact_pressure(m::max2(0.0, cas) / a0(), P0);
    mach_from_impact(qc, s.p) * s.a
}

pub fn tas_from_mach(mach: f64, h: f64) -> f64 { let mut s = Isa::default(); isa(h, &mut s); mach * s.a }
