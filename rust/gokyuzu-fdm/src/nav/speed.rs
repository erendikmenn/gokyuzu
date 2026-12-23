//! src/nav/speed.js: route speeds (what the autopilot flies along each leg, the automatic defaults per category and
//! leg, Mach legs up high) and the aircraft limits the autothrottle respects. `speedLabel` (UI text) stays in JS.
use super::route::{NavCat, Route, Wp, WpKind};
use crate::atmosphere::{cas_from_tas, tas_from_mach};
use crate::fixedwing::FixedWing;
use crate::js::{is_finite, or, truthy};
use crate::jsmath as m;
use crate::util::{clamp, FT, KT};

/// ROUTE_SPEED per category (knots unless noted). `app[kind]`: procedure speed of an approach leg (None = JS undefined).
#[derive(Clone, Copy, Debug)]
pub struct RouteSpeed {
    pub min: f64, pub max: f64, pub low: f64, pub high: f64, pub limit_alt: f64, pub mach_above: f64, pub mach: f64,
    /// indexed by WpKind as usize (Wpt, Base, If, Faf, Thr, Hov)
    pub app: [Option<f64>; 6],
}

pub const AIRLINER: RouteSpeed = RouteSpeed { min: 160.0, max: 340.0, low: 250.0, high: 290.0, limit_alt: 10000.0, mach_above: 28000.0, mach: 0.78,
    app: [None, Some(210.0), Some(210.0), Some(180.0), Some(180.0), None] };
pub const FIGHTER: RouteSpeed = RouteSpeed { min: 180.0, max: 550.0, low: 350.0, high: 350.0, limit_alt: 0.0, mach_above: 25000.0, mach: 0.85,
    app: [None, Some(250.0), Some(250.0), Some(200.0), Some(200.0), None] };
/// (no `mach` key in the JS table: never read, since machAbove is 0)
pub const HELICOPTER: RouteSpeed = RouteSpeed { min: 40.0, max: 150.0, low: 110.0, high: 110.0, limit_alt: 0.0, mach_above: 0.0, mach: f64::NAN,
    app: [None, Some(100.0), Some(80.0), None, None, Some(60.0)] };

#[inline]
pub fn route_speed(c: NavCat) -> &'static RouteSpeed {
    match c { NavCat::Airliner => &AIRLINER, NavCat::Fighter => &FIGHTER, NavCat::Helicopter => &HELICOPTER }
}

/// `out.src`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum SpdSrc { #[default] Wpt, Default, Auto }

/// legSpeed's `out` { ias (m/s CAS) | mach, auto, src }.
#[derive(Clone, Copy, Debug)]
pub struct SpdOut { pub ias: f64, pub mach: f64, pub auto: bool, pub src: SpdSrc }

impl Default for SpdOut {
    fn default() -> Self { SpdOut { ias: f64::NAN, mach: f64::NAN, auto: true, src: SpdSrc::Auto } }
}

/// FIXED_SPEED_KINDS: the final approach legs keep their procedure speeds.
#[inline]
pub fn fixed_speed_kind(k: WpKind) -> bool { matches!(k, WpKind::Faf | WpKind::Thr | WpKind::Hov) }

/// Speed flown on the leg into waypoint w (alt_m: the leg's target altitude, for the automatic choice).
pub fn leg_speed(route: &Route, w: Option<&Wp>, category: NavCat, alt_m: f64, out: &mut SpdOut) {
    let p = route_speed(category);
    out.ias = f64::NAN; out.mach = f64::NAN; out.auto = false; out.src = SpdSrc::Wpt;
    let Some(w) = w else { out.auto = true; out.src = SpdSrc::Auto; out.ias = p.low * KT; return; };
    let fixed = fixed_speed_kind(w.kind);
    if !fixed {
        if let Some(mach) = w.mach { out.mach = mach; return; }
        if let Some(spd) = w.spd { out.ias = spd; return; }
        if w.kind == WpKind::Wpt {
            out.src = SpdSrc::Default;
            if let Some(mach) = route.default_mach { out.mach = mach; return; }
            if let Some(spd) = route.default_spd { out.ias = spd; return; }
        }
    }
    out.auto = true; out.src = SpdSrc::Auto;
    if w.kind != WpKind::Wpt { if let Some(a) = p.app[w.kind as usize] { out.ias = a * KT; return; } }
    auto_cruise(category, alt_m, out);
}

/// The automatic cruise speed of a category at a target altitude (250 kt below 10,000 ft for airliners).
pub fn auto_cruise(category: NavCat, alt_m: f64, out: &mut SpdOut) {
    let p = route_speed(category);
    let ft = (if is_finite(alt_m) { alt_m } else { 0.0 }) / FT;
    out.ias = f64::NAN; out.mach = f64::NAN;
    if truthy(p.mach_above) && ft >= p.mach_above { out.mach = p.mach; }
    else { out.ias = (if truthy(p.limit_alt) && ft < p.limit_alt { p.low } else { p.high }) * KT; }
}

/// CAS (m/s) of a legSpeed result at altitude h (m).
pub fn ias_of(s: &SpdOut, h: f64) -> f64 {
    if is_finite(s.mach) { return cas_from_tas(tas_from_mach(s.mach, m::max2(h, 0.0)), m::max2(h, 0.0)); }
    s.ias
}

/// clampFixedWing(m, ias): at least VLS + 5 kt, at most VMO / MMO (as IAS at the present Mach) − 5 kt and VFE of the
/// extended flaps / VLE with the gear out − 10 kt. Reads the public readouts (`m.ias`, `m.mach`, `m.gear`).
pub fn clamp_fixed_wing(f: &FixedWing, ias: f64) -> f64 {
    let v = &f.v_speeds;
    // V.vmo || L.vmo || 180  (a missing limit is NaN here: falsy like undefined)
    let mut hi = or(or(v.vmo, f.s.vmo), 180.0) - 5.0 * KT;
    if truthy(f.s.mmo) && f.mach > 0.2 && f.ias > 10.0 { hi = m::min2(hi, (f.s.mmo * f.ias) / f.mach - 5.0 * KT); }
    let flap_out = f.sys.flap_pos > 0.05;
    if flap_out && v.vfe > 0.0 { hi = m::min2(hi, v.vfe - 10.0 * KT); }
    // (V.vle || L.vle): L.vle undefined → NaN (falsy)
    let vle = or(v.vle, f.s.vle.unwrap_or(f64::NAN));
    if f.gear > 0.02 && truthy(vle) { hi = m::min2(hi, vle - 10.0 * KT); }
    let lo = or(v.vls, 0.0) + 5.0 * KT;
    clamp(ias, lo, m::max2(lo, hi))
}

/// clampHeli(spec, ias): 40 kt … the cruise speed. `cruise` / `vne`: spec.cruiseSpeed / spec.vne (None = undefined;
/// the helicopter model passes no spec, so both are None there).
pub fn clamp_heli(cruise: Option<f64>, vne: Option<f64>, ias: f64) -> f64 {
    let p = &HELICOPTER;
    let c = match cruise { Some(c) if truthy(c) => c, _ => p.max * KT };
    let v = match vne { Some(v) if truthy(v) => v * 0.8, _ => f64::INFINITY };
    let hi = m::min2(m::min2(p.max * KT, c), v);
    clamp(ias, p.min * KT, hi)
}
