//! src/flight/fixedwing-util.js: constants, clamp / lerp / smoothstep / moveToward / angle wraps, table lookups.
use crate::json::Json;
use crate::jsmath as m;
use alloc::vec::Vec;

pub const PI: f64 = core::f64::consts::PI;
pub const DEG: f64 = PI / 180.0;
pub const KT: f64 = 0.514444;
pub const FT: f64 = 0.3048;
pub const FPM: f64 = FT / 60.0;
pub const G0: f64 = 9.80665;

#[inline] pub fn clamp(v: f64, a: f64, b: f64) -> f64 { if v < a { a } else if v > b { b } else { v } }
#[inline] pub fn lerp(a: f64, b: f64, t: f64) -> f64 { a + (b - a) * t }
#[inline] pub fn smoothstep(a: f64, b: f64, x: f64) -> f64 { let t = clamp((x - a) / (b - a), 0.0, 1.0); t * t * (3.0 - 2.0 * t) }
#[inline] pub fn move_toward(v: f64, target: f64, max_delta: f64) -> f64 {
    if m::abs(target - v) <= max_delta { target } else { v + m::sign(target - v) * max_delta }
}
#[inline] pub fn wrap_pi(a: f64) -> f64 {
    let mut a = m::fmod(a + PI, 2.0 * PI);
    if a < 0.0 { a += 2.0 * PI; }
    a - PI
}
#[inline] pub fn wrap360(d: f64) -> f64 { m::fmod(m::fmod(d, 360.0) + 360.0, 360.0) }
#[inline] pub fn wrap180(d: f64) -> f64 { let d = wrap360(d); if d > 180.0 { d - 360.0 } else { d } }
#[inline] pub fn exp_k(dt: f64, tau: f64) -> f64 { if tau <= 0.0 { 1.0 } else { 1.0 - m::exp(-dt / tau) } }

/// A `{x:[], y:[]}` table or a plain number (interp1's `typeof tab === 'number'`).
#[derive(Clone, Debug)]
pub enum Table {
    Num(f64),
    Tab { x: Vec<f64>, y: Vec<f64> },
}

impl Table {
    pub fn from_json(j: &Json) -> Option<Table> {
        match j {
            Json::Num(n) => Some(Table::Num(*n)),
            Json::Obj(_) => Some(Table::Tab { x: nums(j.get("x")), y: nums(j.get("y")) }),
            _ => None,
        }
    }
    /// `a ?? b` between a table key and a fallback key / number.
    pub fn or(a: &Json, b: &Json, d: f64) -> Table {
        Table::from_json(a).or_else(|| Table::from_json(b)).unwrap_or(Table::Num(d))
    }
    pub fn interp(&self, x: f64) -> f64 {
        match self {
            Table::Num(n) => *n,
            Table::Tab { x: xs, y: ys } => {
                let n = xs.len();
                if x <= xs[0] { return ys[0]; }
                if x >= xs[n - 1] { return ys[n - 1]; }
                let mut i = 1;
                while xs[i] < x { i += 1; }
                let t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
                ys[i - 1] + (ys[i] - ys[i - 1]) * t
            }
        }
    }
}

pub fn nums(j: &Json) -> Vec<f64> { j.as_arr().iter().map(|v| v.num().unwrap_or(f64::NAN)).collect() }

/// `{ alt: [], mach: [], v: [[...per mach] per alt] }` (bilinear, clamped).
#[derive(Clone, Debug, Default)]
pub struct Table2 {
    pub alt: Vec<f64>,
    pub mach: Vec<f64>,
    pub v: Vec<Vec<f64>>,
}

impl Table2 {
    pub fn from_json(j: &Json) -> Option<Table2> {
        if j.is_null() { return None; }
        Some(Table2 { alt: nums(j.get("alt")), mach: nums(j.get("mach")), v: j.get("v").as_arr().iter().map(nums).collect() })
    }
    pub fn interp(&self, alt: f64, mach: f64) -> f64 {
        let (a, mm, v) = (&self.alt, &self.mach, &self.v);
        let (mut i, ta);
        if alt <= a[0] { i = 0; ta = 0.0; }
        else if alt >= a[a.len() - 1] { i = a.len().saturating_sub(2); ta = 1.0; }
        else { i = 0; while a[i + 1] < alt { i += 1; } ta = (alt - a[i]) / (a[i + 1] - a[i]); }
        let (mut j, tm);
        if mach <= mm[0] { j = 0; tm = 0.0; }
        else if mach >= mm[mm.len() - 1] { j = mm.len() - 2; tm = 1.0; }
        else { j = 0; while mm[j + 1] < mach { j += 1; } tm = (mach - mm[j]) / (mm[j + 1] - mm[j]); }
        if a.len() == 1 { let r = &v[0]; return r[j] + (r[j + 1] - r[j]) * tm; }
        let (r0, r1) = (&v[i], &v[i + 1]);
        let aa = r0[j] + (r0[j + 1] - r0[j]) * tm;
        let b = r1[j] + (r1[j + 1] - r1[j]) * tm;
        aa + (b - aa) * ta
    }
}
