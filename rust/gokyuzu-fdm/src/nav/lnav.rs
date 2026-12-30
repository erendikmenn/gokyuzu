//! src/nav/lnav.js: lateral guidance along a Route for the fixed-wing autopilot and the helicopter AFCS.
//!
//! `LnavOut` is the persistent `out` object: it is never cleared as a whole, the early returns leave the fields they do
//! not write as they were (the JS reuses one object). `out.route` is dropped (the model owns the route), `out.name` is
//! built by the host from `index` / `kind` (wpt → index + 1, base 'GİRİŞ', 'IF', 'FAF', thr / hov → the runway ident).
use super::route::{course_to, wrap_pi_nav, NavCat, Route, Wp, WpKind};
use super::speed::{clamp_heli, ias_of, leg_speed, SpdOut};
use crate::autopilot::RunwayEnd;
use crate::js::{is_finite, or};
use crate::jsmath as m;
use crate::util::{clamp, wrap360, PI};

const G: f64 = 9.81;
const DEG: f64 = PI / 180.0;

/// LNAV per category: intercept time constant τ (s), default bank limit (deg), max intercept (deg), helicopter
/// deceleration and hover capture range.
#[derive(Clone, Copy, Debug)]
pub struct LnavParams { pub tau: f64, pub bank: f64, pub max_intercept: f64, pub decel: f64, pub hover_range: f64 }

pub fn lnav_params(c: NavCat) -> LnavParams {
    match c {
        NavCat::Airliner => LnavParams { tau: 18.0, bank: 25.0, max_intercept: 45.0, decel: f64::NAN, hover_range: f64::NAN },
        NavCat::Fighter => LnavParams { tau: 12.0, bank: 45.0, max_intercept: 45.0, decel: f64::NAN, hover_range: f64::NAN },
        NavCat::Helicopter => LnavParams { tau: 10.0, bank: 20.0, max_intercept: 50.0, decel: 0.75, hover_range: 120.0 },
    }
}

/// out.phase.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum NavPhase { #[default] None = 0, Enroute, Approach, Final, Hover, Done }

/// `S` (the model's `_navIn`).
#[derive(Clone, Copy, Debug, Default)]
pub struct NavIn {
    pub x: f64, pub z: f64, pub vx: f64, pub vz: f64, pub alt: f64, pub hdg: f64,
    pub category: NavCat,
    /// rad; `S.bankMax || P.bank·DEG`
    pub bank_max: f64,
    /// s; `S.rollTime || 0`
    pub roll_time: f64,
    /// K of the host's heading law; NaN = undefined (helicopter)
    pub heading_gain: f64,
    pub on_ground: bool,
}

/// lnav.out.
#[derive(Clone, Copy, Debug)]
pub struct LnavOut {
    pub valid: bool, pub index: usize, pub count: usize,
    /// None = '' (nothing flown yet)
    pub kind: Option<WpKind>,
    pub dist: f64, pub brg: f64, pub course: f64, pub xtk: f64, pub along: f64, pub leg_length: f64,
    pub track_cmd: f64, pub alt: f64, pub speed: f64, pub phase: NavPhase, pub app_arm: bool,
    /// the selected runway end on the final legs (a copy; `id` is the identity the autopilot compares)
    pub rw: Option<RunwayEnd>,
    pub hover: bool, pub hx: f64, pub hz: f64, pub h_alt: f64,
    pub remaining: f64, pub seq: u32, pub finished: bool, pub turn_radius: f64,
    pub leg_speed: f64, pub spd_mach: f64, pub spd_auto: bool,
}

impl Default for LnavOut {
    fn default() -> Self {
        LnavOut {
            valid: false, index: 0, count: 0, kind: None, dist: 0.0, brg: 0.0, course: 0.0, xtk: 0.0, along: 0.0, leg_length: 0.0,
            track_cmd: 0.0, alt: f64::NAN, speed: f64::NAN, phase: NavPhase::None, app_arm: false, rw: None, hover: false,
            hx: 0.0, hz: 0.0, h_alt: f64::NAN, remaining: 0.0, seq: 0, finished: false, turn_radius: 0.0,
            leg_speed: f64::NAN, spd_mach: f64::NAN, spd_auto: true,
        }
    }
}

/// `createLnav()`: the guidance and its closure state.
#[derive(Clone, Copy, Debug)]
pub struct Lnav {
    pub out: LnavOut,
    pub spd: SpdOut,
    pub last_seq: i64, pub last_version: i64, pub leg_start_alt: f64,
}

impl Default for Lnav {
    fn default() -> Self { Lnav { out: LnavOut::default(), spd: SpdOut::default(), last_seq: -1, last_version: -1, leg_start_alt: f64::NAN } }
}

// Generated arrival curves: match vectorCourse in src/nav/lnav.js.
fn is_vector(w: &Wp) -> bool { w.kind == WpKind::Wpt && w.fixed_alt && w.fixed_spd }

fn vector_course(route: &Route, s: &NavIn, o: &LnavOut, gs: f64) -> f64 {
    let mut d = m::max2(gs * 10.0, 2.0 * gs * gs / (G * or(s.heading_gain, 2.0))) + m::max2(0.0, o.along);
    let (mut x, mut z) = route.leg_from_xz();
    for i in route.active..route.len() {
        let b = route.wp(i);
        let len = m::hypot2(b.x - x, b.z - z);
        if len >= d || !is_vector(b) || i == route.len() - 1 {
            let t = if len > 0.0 { m::min2(1.0, d / len) } else { 1.0 };
            return course_to(s.x, s.z, x + (b.x - x) * t, z + (b.z - z) * t);
        }
        d -= len;
        x = b.x; z = b.z;
    }
    o.course
}

impl Lnav {
    pub fn new() -> Lnav { Lnav::default() }

    fn compute_leg(&mut self, route: &Route, s: &NavIn) {
        let b = route.wp(route.active);
        let (ax, az) = route.leg_from_xz();
        let l = m::hypot2(b.x - ax, b.z - az);
        let c = if l > 1.0 { course_to(ax, az, b.x, b.z) } else { course_to(s.x, s.z, b.x, b.z) };
        let (dx, dz) = (m::sin(c), -m::cos(c));
        let (rx, rz) = (s.x - ax, s.z - az);
        let o = &mut self.out;
        o.along = rx * dx + rz * dz;
        o.xtk = rx * -dz + rz * dx;
        o.leg_length = l;
        o.course = c;
    }

    /// `update(route, S, dt)` (dt unused, as in the JS).
    pub fn update(&mut self, route: Option<&mut Route>, s: &NavIn, _dt: f64) -> &LnavOut {
        let cat = s.category;
        let p = lnav_params(cat);
        let heli = cat == NavCat::Helicopter;
        let gs = m::hypot2(s.vx, s.vz);
        let track = if gs > 3.0 { m::atan2(s.vx, -s.vz) } else { s.hdg };
        let Some(route) = route else { self.out.valid = false; self.out.phase = NavPhase::None; return &self.out; };
        route.set_position(s.x, s.z, track);
        self.out.finished = route.finished;
        if !route.has_active() {
            let o = &mut self.out;
            o.valid = false; o.app_arm = false; o.hover = false; o.count = route.len();
            o.phase = if route.finished && route.len() > 0 { NavPhase::Done } else { NavPhase::None };
            return &self.out;
        }
        let bank_max = or(s.bank_max, p.bank * DEG);
        let r = m::pow(m::max2(gs, if heli { 20.0 } else { 50.0 }), 2.0) / (G * m::tan(bank_max));
        self.out.turn_radius = r;
        self.compute_leg(route, s);
        // ---- sequencing (fly-by with turn anticipation; abeam passage; the helicopter's last point is a hover)
        let mut guard = 0;
        while guard < 4 && route.has_active() {
            let i = route.active;
            let b = *route.wp(i);
            let next = if i + 1 < route.len() { Some(*route.wp(i + 1)) } else { None };
            let to_go = self.out.leg_length - self.out.along;
            let mut d_ta = 0.0;
            if let Some(nx) = next.filter(|_| !is_vector(&b)) {
                let c2 = course_to(b.x, b.z, nx.x, nx.z);
                let d = m::abs(wrap_pi_nav(c2 - self.out.course));
                let mut lead = if d > 8.0 * DEG { gs * or(s.roll_time, 0.0) * 0.5 } else { 0.0 };
                if s.heading_gain > 0.0 {
                    let eb = m::min2(bank_max / s.heading_gain, d);
                    lead += m::max2(0.0, (gs * gs * eb) / (G * s.heading_gain) - r * (1.0 - m::cos(eb))) * m::sin(m::min2(d, PI / 2.0));
                }
                d_ta = m::min2(r * m::tan(m::min2(d, 120.0 * DEG) / 2.0) + lead, 0.9 * m::hypot2(nx.x - b.x, nx.z - b.z));
            }
            let last_hover = heli && next.is_none();
            if last_hover { break; }
            let near = m::abs(self.out.xtk) < 2.5 * r + 1500.0;
            // (leg_length: two points on the same spot leave a leg without a direction, passed as soon as the aircraft is about there)
            if (to_go <= d_ta && near) || to_go <= 0.0 || (self.out.leg_length <= 1.0 && to_go <= r) {
                route.sequence();
                if !route.has_active() { break; }
                self.compute_leg(route, s);
            } else { break; }
            guard += 1;
        }
        if !route.has_active() {
            let o = &mut self.out;
            o.valid = false; o.app_arm = false; o.hover = false; o.finished = true; o.phase = NavPhase::Done; o.seq = route.seq;
            return &self.out;
        }
        let (seq, version) = (route.seq as i64, route.version as i64);
        if seq != self.last_seq || version != self.last_version {
            if seq != self.last_seq { self.leg_start_alt = s.alt; }
            if !is_finite(self.leg_start_alt) { self.leg_start_alt = s.alt; }
            self.last_seq = seq; self.last_version = version;
        }
        let b = *route.wp(route.active);
        let o = &mut self.out;
        o.seq = route.seq;
        o.valid = true;
        o.index = route.active; o.count = route.len();
        o.kind = Some(b.kind);
        o.dist = m::hypot2(b.x - s.x, b.z - s.z);
        o.brg = wrap360(course_to(s.x, s.z, b.x, b.z) / DEG);
        o.remaining = route.remaining();
        // ---- lateral: closure speed −xtk/τ, at most maxIntercept to the leg
        let gs_ref = m::max2(gs, 20.0);
        let v_max = gs_ref * m::sin(p.max_intercept * DEG);
        let v_lat = clamp(-o.xtk / p.tau, -v_max, v_max);
        o.track_cmd = o.course + m::asin(clamp(v_lat / gs_ref, -0.95, 0.95));
        if is_vector(&b) { o.track_cmd = vector_course(route, s, o, gs_ref); }
        // ---- vertical / speed targets and phase
        o.alt = if b.kind == WpKind::Thr { f64::NAN } else { route.alt_for(Some(&b)).unwrap_or(f64::NAN) };
        let alt_m = if is_finite(o.alt) { o.alt } else { s.alt };
        leg_speed(route, Some(&b), cat, alt_m, &mut self.spd);
        let o = &mut self.out;
        o.leg_speed = if heli { clamp_heli(None, None, ias_of(&self.spd, s.alt)) } else { ias_of(&self.spd, s.alt) };
        o.spd_mach = self.spd.mach; o.spd_auto = self.spd.auto;
        o.speed = o.leg_speed;
        o.app_arm = false; o.rw = None; o.hover = false;
        let on_app = route.on_approach();
        o.phase = if on_app { NavPhase::Approach } else { NavPhase::Enroute };
        if heli {
            let last = route.active + 1 >= route.len();
            let d_end = o.remaining;
            // the route speed, braking toward the last point (hover)
            o.speed = m::min2(o.leg_speed, m::max2(2.5, m::sqrt(2.0 * p.decel * m::max2(d_end - 15.0, 0.0))));
            if last {
                // final leg: descend on a straight path toward the hover point, then hover there
                let af = route.alt_for(route.leg_from());
                let a0 = match af { Some(a) if is_finite(a) => a, _ => self.leg_start_alt };
                let past = o.along > o.leg_length;   // flown past the point
                if b.kind == WpKind::Hov && is_finite(a0) {
                    let f = if o.leg_length > 1.0 { clamp((if past { o.dist } else { o.leg_length - o.along }) / o.leg_length, 0.0, 1.0) } else { 0.0 };
                    let balt = b.alt.unwrap_or(0.0);
                    o.alt = balt + (a0 - balt) * f;
                }
                o.hover = o.dist < p.hover_range || (o.dist < 400.0 && gs < 12.0);
                o.hx = b.x; o.hz = b.z; o.h_alt = route.alt_for(Some(&b)).unwrap_or(f64::NAN);   // NaN: hover at the present altitude
                if o.hover { o.phase = NavPhase::Hover; }
                else if past {
                    // the leg's course leads away from the point: straight back to it, slow when near (at route speed the turn can circle it)
                    o.track_cmd = course_to(s.x, s.z, b.x, b.z);
                    if o.dist < 400.0 { o.speed = m::min2(o.speed, 10.0); }
                }
            }
        } else if on_app && (b.kind == WpKind::Faf || b.kind == WpKind::Thr) {
            // final: the ILS logic of the selected runway may capture now (its deceleration has priority)
            o.app_arm = true; o.rw = Some(route.approach.as_ref().unwrap().rw); o.phase = NavPhase::Final;
        }
        &self.out
    }

    pub fn reset(&mut self) {
        self.last_seq = -1; self.last_version = -1; self.leg_start_alt = f64::NAN;
        self.out.valid = false; self.out.phase = NavPhase::None;
    }
}
