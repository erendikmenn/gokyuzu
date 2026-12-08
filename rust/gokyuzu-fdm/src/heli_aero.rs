//! src/flight/helicopter-aero.js: ISA (the helicopter's own), rotor induced velocity (momentum theory + Glauert +
//! vortex-ring curve), ground effect, lifting-surface coefficients, small dense linear solver.
//! clamp / smoothstep / lerp / moveToward are the same functions as in util.rs; wrapPi is a different one (below).
use crate::jsmath as m;
use crate::util::{clamp, lerp, smoothstep, PI};

pub const G: f64 = 9.80665;
pub const RHO0: f64 = 1.225;
pub const DEG: f64 = PI / 180.0;
pub const KT: f64 = 0.514444;
pub const SHP: f64 = 745.7;

/// helicopter-aero.js wrapPi: `a %= 2π`, then one correction (differs from fixedwing-util wrapPi).
#[inline]
pub fn wrap_pi(a: f64) -> f64 {
    let mut a = m::fmod(a, 2.0 * PI);
    if a > PI { a -= 2.0 * PI; }
    if a < -PI { a += 2.0 * PI; }
    a
}

#[derive(Clone, Copy, Debug, Default)]
pub struct HIsa { pub rho: f64, pub t: f64, pub a: f64, pub sigma: f64, pub sigma_isa: f64 }

pub fn isa(h: f64, out: &mut HIsa) { isa_dt(h, out, 0.0) }

/// `isa` with a temperature deviation dT (K): same pressure, rho ~ 1/T; sigma_isa = the standard-day density ratio
/// (engine lapse). dT = 0 runs exactly the old arithmetic (helicopter-aero.js isa(h, out, dT) twin).
pub fn isa_dt(h: f64, out: &mut HIsa, dt: f64) {
    let hh = clamp(h, -500.0, 20000.0);
    let (mut t, mut rho);
    if hh <= 11000.0 {
        t = 288.15 - 0.0065 * hh;
        rho = RHO0 * m::pow(t / 288.15, 4.2559);
    } else {
        t = 216.65;
        rho = 0.36392 * m::exp(-(hh - 11000.0) / 6341.6);
    }
    if dt != 0.0 {
        out.sigma_isa = rho / RHO0;
        rho = (rho * t) / (t + dt);
        t += dt;
    }
    out.rho = rho;
    out.t = t;
    out.a = m::sqrt(1.4 * 287.053 * t);
    out.sigma = rho / RHO0;
    if dt == 0.0 { out.sigma_isa = out.sigma; }
}

pub const KAPPA: f64 = 1.15;
const VRS_K: [f64; 5] = [KAPPA, -1.125, -1.372, -1.718, -0.655];

/// Largest root of v * sqrt(m^2 + (x + v)^2) = 1.
pub fn glauert(x: f64, mm: f64) -> f64 {
    let mut v = m::max2(1.0, -x) + 1.0;
    for _ in 0..30 {
        let w = x + v;
        let s = m::sqrt(mm * mm + w * w);
        let g = v * s - 1.0;
        let dg = s + (v * w) / m::max2(s, 1e-9);
        let mut dv = g / (if m::abs(dg) > 1e-9 { dg } else { 1e-9 });
        if v - dv < 1e-5 { dv = v * 0.5; }
        v -= dv;
        if m::abs(dv) < 1e-9 { break; }
    }
    v
}

pub fn axial_induced(x: f64) -> f64 {
    if x >= 0.0 { return KAPPA * (-x / 2.0 + m::sqrt(x * x / 4.0 + 1.0)); }
    if x <= -2.0 { return KAPPA * (-x / 2.0 - m::sqrt(x * x / 4.0 - 1.0)); }
    let [k0, k1, k2, k3, k4] = VRS_K;
    k0 + x * (k1 + x * (k2 + x * (k3 + x * k4)))
}

pub fn induced_ratio(x: f64, mm: f64) -> f64 {
    let vg = KAPPA * glauert(x, mm);
    if x >= 0.0 { return vg; }
    let w = smoothstep(0.35, 1.3, mm);
    if w >= 1.0 { return vg; }
    let ve = axial_induced(x) * glauert(0.0, mm);
    ve + (vg - ve) * w
}

pub fn ground_effect(z: f64, r: f64, u: f64, vh: f64) -> f64 {
    let zz = m::max2(z, 0.35 * r);
    let k = m::min2(1.0, 1.0 / (0.9926 + 0.0379 * m::pow(2.0 * r / zz, 2.0)));
    if k >= 1.0 { return 1.0; }
    let s = u / m::max2(vh, 1.0);
    1.0 - (1.0 - k) * m::exp(-0.8 * s * s)
}

#[derive(Clone, Copy, Debug, Default)]
pub struct ClCd { pub cl: f64, pub cd: f64 }

#[inline]
fn wrap_pi_local(a: f64) -> f64 { if a > PI { a - 2.0 * PI } else if a < -PI { a + 2.0 * PI } else { a } }

pub fn surface_coefficients(alpha: f64, cl_alpha: f64, alpha_stall: f64, aspect: f64, out: &mut ClCd) {
    let a = wrap_pi_local(alpha);
    let aa = m::abs(a);
    let plate_cl = 1.1 * m::sin(2.0 * a);
    let plate_cd = 0.05 + 1.25 * m::pow(m::sin(a), 2.0);
    if aa <= alpha_stall {
        out.cl = cl_alpha * a;
        out.cd = 0.012 + (out.cl * out.cl) / (PI * aspect * 0.8);
    } else if aa >= PI - alpha_stall {
        let ar = if a > 0.0 { a - PI } else { a + PI };
        out.cl = 0.6 * cl_alpha * ar;
        out.cd = 0.03 + (out.cl * out.cl) / (PI * aspect * 0.6);
    } else {
        let edge = if aa < PI / 2.0 { alpha_stall } else { PI - alpha_stall };
        let t = smoothstep(0.0, 0.12, m::abs(aa - edge));
        let lin_cl = if aa < PI / 2.0 { cl_alpha * alpha_stall * m::sign(a) } else { 0.6 * cl_alpha * alpha_stall * -m::sign(a) };
        out.cl = lerp(lin_cl * 0.85, plate_cl, t);
        out.cd = lerp(0.05, plate_cd, t) + (if aa < PI / 2.0 { 0.0 } else { 0.02 });
    }
}

/// Gaussian elimination with partial pivoting, in place (row-major n×n). false if singular.
pub fn solve_linear(a: &mut [f64], b: &mut [f64], n: usize) -> bool {
    for c in 0..n {
        let mut piv = c; let mut best = m::abs(a[c * n + c]);
        for r in c + 1..n { let v = m::abs(a[r * n + c]); if v > best { best = v; piv = r; } }
        if best < 1e-12 { return false; }
        if piv != c {
            for k in 0..n { a.swap(c * n + k, piv * n + k); }
            b.swap(c, piv);
        }
        for r in c + 1..n {
            let f = a[r * n + c] / a[c * n + c];
            if f == 0.0 { continue; }
            for k in c..n { a[r * n + k] -= f * a[c * n + k]; }
            b[r] -= f * b[c];
        }
    }
    for r in (0..n).rev() {
        let mut s = b[r];
        for k in r + 1..n { s -= a[r * n + k] * b[k]; }
        b[r] = s / a[r * n + r];
    }
    true
}
