//! src/flight/fixedwing-autopilot.js: autopilot + autothrust, ILS approach and autoland, and route following (NAV
//! lateral mode over src/nav LNAV: leg altitude / speed targets, HDG on a roll input, the route approach arming the ILS
//! of the selected runway, the pilot-monitoring `frame()` that configures gear / flaps on a route approach).
use crate::aero::LiftParams;
use crate::atmosphere::{cas_from_tas, tas_from_mach};
use crate::events::{b, Ev, NavEv};
use crate::fixedwing::{Action, FixedWing, Input, W};
use crate::json::Json;
use crate::jsmath as m;
use crate::nav::{clamp_fixed_wing, WpKind};
use crate::util::{clamp, move_toward, wrap180, wrap360, DEG, FT, G0, KT, PI};
use crate::world::World;
use alloc::vec::Vec;

const GS_DEFAULT: f64 = 3.0;     // glide slope (deg) of an end without its own `glideslope`
const AIM_DIST: f64 = 300.0;
const NM: f64 = 1852.0;
const NAV_KHDG_FIGHTER: f64 = 3.5;
const DECRAB_H: f64 = 5.0;   // m AGL: the airliner autoland decrab starts (flare)
const MAX_PATH: f64 = 0.3;           // sine of the steepest descent flown (17.5°; the autopilot disconnects at 25° nose down)
const SPD_TOL: f64 = 3.0;            // m/s above the target speed: a descent keeps its rate …
const SPD_BAND: f64 = 5.0;           // … and over the next 5 m/s goes over to the rate that holds the speed
const SPD_TAU: f64 = 12.0;           // s, correction of the gust-free airspeed by the measured one
const BRAKE_PLAY: f64 = 0.12;        // backlash of the automatic speedbrake: smaller changes of the demand do not move it
const HIGH_APP: f64 = 100.0;         // m above the glide path of the route's approach: configure early
const MISSED_H: f64 = 900.0;         // m above the runway: level-off of a broken-off approach
// Hills (m): height over them on the way to a circle and around it, over those ahead of a level go-around; how far ahead that looks
const HOLD_CLEAR: f64 = 150.0;
const HOLD_OVER: f64 = 300.0;
const STRAIGHT: f64 = 20000.0;
const STRAIGHT_ON: f64 = 12000.0;
const CLIMB_SPARE: f64 = 25.0 * KT;    // over VLS: a fighter's go-around
const HOLD_LEADS: [f64; 6] = [0.0, 1500.0, 3000.0, 5000.0, 8000.0, 12000.0];   // m flown on before the circle begins
const SETTLE_H: f64 = 200.0;         // m, height of the glide path where the approach speed should be reached (airliners)

/// Glide-slope deviation in dots (+ = above the path) of a point `h` m above the threshold elevation and `along` m
/// before the aim point, on a glide path of `gs_deg` degrees (3° when not finite): 1 dot = 0.35° × gp / 3, the ILS
/// needle's scale (fixedwing-autopilot.js glideslopeDots; there the end's gsDeg / gs / gsTan). No Rust consumer yet
/// (GPWS Mode 5 and the ILS needle are JS): RunwayEnd carries no gs_deg until one needs it (route_load RW 18).
pub fn glideslope_dots(gs_deg: f64, h: f64, along: f64) -> f64 {
    let theta = m::atan2(h, along) * 57.2958;
    let gp = if gs_deg.is_finite() { gs_deg } else { GS_DEFAULT };
    (theta - gp) / (0.35 * (gp / 3.0))
}

/// One runway end of `runwayEnds(world.runways)`. Strings (airport, ident, name) stay with the host: `id` is the
/// position in the list, which the host maps to `name`.
#[derive(Clone, Copy, Debug, Default)]
pub struct RunwayEnd {
    pub id: u32,
    pub x: f64, pub z: f64, pub course: f64, pub dx: f64, pub dz: f64, pub elevation: f64, pub length: f64, pub width: f64,
    pub aim_x: f64, pub aim_z: f64, pub landing: bool, pub px: f64, pub pz: f64, pub displaced: f64,
    /// one of assist.js BACKUP_RUNWAYS (by name: never an assisted approach target)
    pub backup: bool,
    /// tan of the end's glide slope (runwayEnds gsTan): the end's `glideslope` (deg) when a number in 2.5..4.5, else 3°
    pub gs_tan: f64,
    /// rise per metre of the landing run (runwayEnds slope); 0 where the ends have no elevation of their own
    pub slope: f64,
}

/// `runwayEnds(runways)` from the JSON data (airports → runways → ends). Also returns the names (for tests / tools).
pub fn runway_ends_from_json(runways: &Json) -> (Vec<RunwayEnd>, Vec<alloc::string::String>) {
    let mut list = Vec::new();
    let mut names = Vec::new();
    for apt in runways.get("airports").as_arr() {
        for r in apt.get("runways").as_arr() {
            let ends = r.get("ends");
            let (a, bb) = (ends.at(0), ends.at(1));
            if !a.truthy() || !bb.truthy() { continue; }
            let top = |e: &Json| e.f("endElevation").or(e.f("elevation")).or(r.f("elevation")).unwrap_or(f64::NAN);   // of the pavement's end
            for (e, o) in [(a, bb), (bb, a)] {
                let crs = e.f_or("headingTrue", 0.0) * DEG;
                let (dx, dz) = (m::sin(crs), -m::cos(crs));
                let disp = match e.f("displaced") { Some(d) if d > 0.0 => d, _ => 0.0 };
                let (ex, ez) = (e.f_or("x", f64::NAN), e.f_or("z", f64::NAN));
                let (x, z) = if disp != 0.0 { (ex + dx * disp, ez + dz * disp) } else { (ex, ez) };
                let elevation = e.f("elevation").or(r.f("elevation")).or(apt.f("elevation")).unwrap_or(0.0);
                let landing = !matches!(e.get("landing"), Json::Bool(false)) && !r.get("departureOnly").truthy();
                let gs = (match e.f("glideslope") { Some(g) if g >= 2.5 && g <= 4.5 => g, _ => GS_DEFAULT }) * DEG;
                list.push(RunwayEnd {
                    id: list.len() as u32, x, z, course: crs, dx, dz, elevation,
                    length: m::hypot2(o.f_or("x", f64::NAN) - ex, o.f_or("z", f64::NAN) - ez), width: r.f_or("width", 45.0),
                    aim_x: x + dx * AIM_DIST, aim_z: z + dz * AIM_DIST, landing, px: ex, pz: ez, displaced: disp, backup: false,
                    gs_tan: m::tan(gs), slope: (top(o) - top(e)) / m::hypot2(o.f_or("x", f64::NAN) - ex, o.f_or("z", f64::NAN) - ez),
                });
                if !list.last().unwrap().slope.is_finite() { list.last_mut().unwrap().slope = 0.0; }
                let name = alloc::format!("{} {}", apt.s("icao").unwrap_or("undefined"), e.s("ident").unwrap_or("undefined"));
                list.last_mut().unwrap().backup = crate::assist::BACKUP_RUNWAYS.contains(&name.as_str());
                names.push(name);
            }
        }
    }
    (list, names)
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Geo { pub along: f64, pub lateral: f64, pub dist_threshold: f64, pub gs_alt: f64 }

pub fn approach_geometry(rw: &RunwayEnd, x: f64, z: f64, out: &mut Geo) {
    let (vx, vz) = (x - rw.aim_x, z - rw.aim_z);
    out.along = -(vx * rw.dx + vz * rw.dz);
    out.lateral = vx * -rw.dz + vz * rw.dx;
    out.dist_threshold = out.along - AIM_DIST;
    out.gs_alt = rw.elevation + m::max2(out.along, 0.0) * rw.gs_tan;
}

/// Index of the best runway end for an approach, or None. `only`: the end id the approach is restricted to
/// (an id no world end has, e.g. a route approach's end outside the world: none).
pub fn find_approach(ends: &[RunwayEnd], x: f64, z: f64, heading: f64, max_dist: f64, only: Option<u32>) -> Option<usize> {
    let mut best = None; let mut best_score = f64::INFINITY;
    for (i, rw) in ends.iter().enumerate() {
        if let Some(o) = only { if rw.id != o { continue; } }
        let Some((score, _)) = approach_score(rw, x, z, heading, max_dist) else { continue; };
        if score < best_score { best_score = score; best = Some(i); }
    }
    best
}

/// The score of one end in `findApproach` (lower is better) and the distance before its aim point; None = not a candidate.
fn approach_score(rw: &RunwayEnd, x: f64, z: f64, heading: f64, max_dist: f64) -> Option<(f64, f64)> {
    if !rw.landing { return None; }
    let mut g = Geo::default();
    approach_geometry(rw, x, z, &mut g);
    if g.along < 1500.0 || g.along > max_dist { return None; }
    let ang = m::atan2(m::abs(g.lateral), g.along);
    if ang > 35.0 * DEG { return None; }
    let dh = m::abs(wrap180((heading - rw.course) / DEG)) * DEG;
    if dh > 75.0 * DEG { return None; }
    Some((ang * 2.0 + dh + g.along / 60000.0, g.along))
}

/// `pathClear(world, e, along)`: no hill in the end's own glide path between the aircraft and 1 km before the threshold (last 10 km).
fn path_clear(w: W, e: &RunwayEnd, along: f64) -> bool {
    let Some(ww) = w.as_mut() else { return true; };
    if !ww.caps().ground { return true; }
    let far = m::min2(10000.0, along - AIM_DIST);
    let mut d = 1000.0;
    while d <= far {
        if e.elevation + (d + AIM_DIST) * e.gs_tan - ww.ground_height(e.x - e.dx * d, e.z - e.dz * d) < 15.0 { return false; }
        d += 250.0;
    }
    true
}

/// `findApproach(runways, x, z, heading, maxDist, null, world)`: the same choice among the ends whose path is clear.
pub fn find_clear_approach(w: W, x: f64, z: f64, heading: f64, max_dist: f64) -> Option<usize> {
    let n = w.as_ref()?.runway_ends().len();
    let mut best = None; let mut best_score = f64::INFINITY;
    for i in 0..n {
        let rw = w.as_ref()?.runway_ends()[i];
        let Some((score, along)) = approach_score(&rw, x, z, heading, max_dist) else { continue; };
        if score < best_score && path_clear(w, &rw, along) { best_score = score; best = Some(i); }
    }
    best
}

/// `m.apOut`: demands for the FCS / engines (None = null).
#[derive(Clone, Copy, Debug, Default)]
pub struct ApOut { pub active: bool, pub n_cmd: Option<f64>, pub p_cmd: Option<f64>, pub power: Option<f64>, pub pedal: Option<f64>, pub ground_pitch: Option<f64> }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum ApPhase { #[default] None, Gs, Land, Flare, Rollout }

/// `A.mode` as a code: 0 = '', 100 LAND, 101 FLARE, 102 ROLLOUT, otherwise 1 + lateral * 8 + vertical * 2 + app with
/// lateral 0 HDG / 1 NAV / 2 LOC and vertical 0 ALT / 1 CLB / 2 DES / 3 G/S (the host formats the string).
pub type ApMode = u16;

#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ApReason { None = 0, Pilot, Limit, Ground, Stick, Touchdown, Rollout, Failure, Ditch, Assist }

/// `m.autopilot` (public).
#[derive(Clone, Copy, Debug, Default)]
pub struct Autopilot {
    pub on: bool, pub altitude: f64, pub heading: f64, pub speed: f64, pub mode: ApMode, pub athr: bool, pub lnav: bool,
    /// approachRunway: None = null; Some(id) restricts the approach arming to that end (an id >= len, e.g. an off-world
    /// end's from the host or u32::MAX: a name no end has)
    pub approach_runway: Option<u32>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct ApState {
    pub athr_i: f64, pub ias_prev: f64, pub ias_rate: f64, pub last_lever: Option<f64>,
    /// st.app: the armed end's id (an index into world.runway_ends() when searched; a route approach's end id, which a
    /// host may set >= the world's ends for an end outside it: compared with rw.id, never used as an index; a world end's id is its index, so the two agree)
    pub app: Option<usize>, pub app_rw: RunwayEnd,
    pub phase: ApPhase, pub geo: Geo, pub search_t: f64, pub vs_cmd: f64, pub gust: f64, pub stall_t: f64, pub retard: bool, pub rollout_t: f64,
    pub decrab: bool, pub dc_i: f64, pub bank_t: f64,
    pub route_app: bool, pub inhibit_search: bool, pub nav_seq: f64, pub nav_ver: f64, pub nav_id: Option<u32>, pub nav_alt: f64,
    pub nav_speed: f64, pub nav_mach: f64, pub nav_auto: bool, pub speed_selected: bool, pub speed_request: Option<f64>,
    pub lift_t: f64, pub lift_speed: f64,
    pub departure_flaps: f64, pub drag: f64, pub manual_drag: bool, pub cfg_t: f64,
    /// automatic speedbrake: in use, time not needed (s), position after the backlash
    pub brake: bool, pub brake_t: f64, pub brake_set: f64,
    /// gust-free airspeed (TAS, IAS and its trend; ap_track_speed)
    pub tas: f64, pub v: f64, pub v_rate: f64,
    /// approach gates passed (ap_stabilised)
    pub gate: u8,
    /// broken off, and the circle flown since (hold: side, 0 = none) or down to the glide path (down)
    pub missed: bool, pub again: bool, pub look_t: f64, pub up: f64, pub up_v: f64, pub hold: f64, pub hold_x: f64, pub hold_z: f64, pub hold_r: f64, pub hold_lead: f64, pub hold_hdg: f64,
    pub down: bool, pub down_alt: f64, pub down_x: f64, pub down_z: f64,
}

/// groundTop(): the ground's height, 0 where it is not known.
fn ground_top(ww: &mut dyn World, x: f64, z: f64) -> f64 { let g = ww.ground_height(x, z); if g.is_finite() { g } else { 0.0 } }

/// ringTop(): highest ground (m) under a circle and a little beside it.
fn ring_top(ww: &mut dyn World, cx: f64, cz: f64, r: f64) -> f64 {
    let mut top = f64::NEG_INFINITY;
    for i in 0..72 {
        let a = (i as f64 / 72.0) * 2.0 * PI;
        let (e, n) = (m::sin(a) * r, m::cos(a) * r);
        let mut k = 0.8;
        while k < 1.3 { top = m::max2(top, ground_top(ww, cx + e * k, cz + n * k)); k += 0.2; }
    }
    top
}

/// The world, when it has a ground to look at.
fn relief<'a, 'b>(w: &'a mut Option<&'b mut dyn World>) -> Option<&'a mut (dyn World + 'b)> {
    match w { Some(ww) if ww.caps().ground => Some(&mut **ww), _ => None }
}

/// spec.autopilot numbers.
#[derive(Clone, Copy, Debug, Default)]
pub struct ApSpec {
    pub app_flap_arm: f64, pub app_flap_speed: f64, pub flare_height: f64, pub flare_sink: f64, pub flare_tau: f64,
    pub retard_height: f64, pub vs_max: f64, pub bank_max: f64, pub khdg: f64, pub roll_rate: f64, pub kgamma: f64,
    pub athr_max: f64, pub athr_ki: f64, pub athr_kp: f64, pub athr_kd: f64, pub service_ceiling: f64, pub vmo: f64,
    pub brake_flap: f64, pub brake_play: Option<f64>, pub vlo: Option<f64>,
}

impl FixedWing {
    pub(crate) fn ap_init(&mut self) {
        let p = self.spec_json.get("autopilot");
        let f = self.fighter;
        self.aps = ApSpec {
            app_flap_arm: p.f_or("appFlap", 99.0), app_flap_speed: p.f_or("appFlap", 0.0),
            flare_height: p.f_or("flareHeight", 15.0), flare_sink: p.f_or("flareSink", 0.45), flare_tau: p.f_or("flareTau", 3.2),
            retard_height: p.f_or("retardHeight", 6.0), vs_max: p.f_or("vsMax", if f { 60.0 } else { 12.0 }),
            bank_max: p.f_or("bankMax", if f { 45.0 } else { 25.0 }), khdg: p.f_or("Khdg", 2.0),
            roll_rate: p.f_or("rollRate", if f { 30.0 } else { 5.0 }), kgamma: p.f_or("Kgamma", if f { 1.2 } else { 0.8 }),
            athr_max: p.f_or("athrMax", 1.0), athr_ki: p.f_or("athrKi", 0.012), athr_kp: p.f_or("athrKp", 0.05), athr_kd: p.f_or("athrKd", 0.25),
            service_ceiling: self.spec_json.f_or("serviceCeiling", 12500.0),
            vmo: self.spec_json.get("limits").f_or("vmo", 180.0),
            brake_flap: p.f_or("brakeFlap", 0.0), brake_play: p.f("brakePlay").filter(|v| *v > 0.0), vlo: self.spec_json.get("limits").f("vlo"),
        };
        self.autopilot.lnav = false;
        self.ap = ApState { nav_seq: -1.0, nav_ver: -1.0, nav_speed: f64::NAN, hold_hdg: f64::NAN, ..Default::default() };
    }

    fn ap_lateral(&self) -> u16 {
        if self.ap.phase != ApPhase::None || (self.ap.app.is_some() && self.ap.route_app) { 2 } else if self.autopilot.lnav { 1 } else { 0 }
    }

    fn ap_set_mode(&mut self) {
        let a = &self.autopilot;
        if !a.on { self.autopilot.mode = 0; return; }
        match self.ap.phase {
            ApPhase::Land => { self.autopilot.mode = 100; return; }
            ApPhase::Flare => { self.autopilot.mode = 101; return; }
            ApPhase::Rollout => { self.autopilot.mode = 102; return; }
            _ => {}
        }
        let vert = if self.ap.phase == ApPhase::Gs { 3 } else {
            let err = a.altitude - self.altitude;
            let holding = if self.s.airliner { m::abs(err) < 25.0 * FT && m::abs(self.velocity.y) < 1.5 } else { m::abs(err) < 60.0 };
            if holding { 0 } else if err > 0.0 { 1 } else { 2 }
        };
        let app = if self.ap.app.is_some() && self.ap.phase == ApPhase::None { 1 } else { 0 };
        self.autopilot.mode = 1 + self.ap_lateral() * 8 + vert * 2 + app;
    }

    fn ap_reset_nav(&mut self) {
        let s = &mut self.ap;
        s.route_app = false; s.inhibit_search = false; s.nav_seq = -1.0; s.nav_ver = -1.0; s.nav_id = None; s.nav_alt = f64::NAN;
        s.nav_speed = f64::NAN; s.nav_mach = 0.0; s.nav_auto = false; s.speed_selected = false; s.speed_request = None; s.cfg_t = 0.0;
        s.missed = false; s.hold = 0.0; s.down = false; s.look_t = 0.0;
        s.lift_t = 0.0; s.manual_drag = self.sys.speedbrake_cmd;
        s.departure_flaps = if !self.fighter && self.liftoff.is_some() && self.air_time < 120.0 { self.sys.flap_index } else { 0.0 };
    }

    /// Long-haul restore after HDG or NAV engagement. Only NAV tracks the rebuilt leg's plan.
    pub fn restore_nav_targets(&mut self, altitude: f64, speed: f64, request: Option<f64>, lever: f64) -> bool {
        if !self.autopilot.on { return false; }
        let st = &mut self.ap;
        if self.autopilot.lnav {
            let Some(route) = self.route.as_ref() else { return false; };
            let nav = &self.lnav.out;
            if !self.nav_present || !nav.valid || !route.has_active() || nav.index != route.active { return false; }
            st.nav_seq = nav.seq as f64; st.nav_ver = route.version as f64;
            st.nav_id = Some(route.wp(nav.index).id); st.nav_alt = nav.alt;
            st.nav_speed = if self.fighter { f64::NAN } else { nav.speed };
            st.nav_mach = if crate::js::is_finite(nav.spd_mach) { nav.spd_mach } else { 0.0 };
            st.nav_auto = nav.spd_auto;
        }
        st.speed_selected = request.is_some(); st.speed_request = request; st.last_lever = Some(lever);
        self.autopilot.altitude = altitude; self.autopilot.speed = speed;
        self.ap_set_mode();
        true
    }

    // Match limitCruiseTurn: solve on the Mach-dependent lift curve at
    // 2 Hz, then restrict bank while the new speed is being acquired.
    fn ap_limit_cruise_turn(&mut self, h: f64, bank: f64) -> f64 {
        let ad = self.ad;
        let cp = self.fs.cl_alpha_prot;
        if self.ap.app.is_some() || self.ap.phase != ApPhase::None || self.sys.gear >= 0.02 ||
            self.sys.flap_pos >= 0.02 || ad.qbar <= 1.0 {
            self.ap.lift_t = 0.0;
            return bank;
        }
        self.ap.lift_t -= h;
        if self.ap.lift_t <= 0.0 {
            self.ap.lift_t = 0.5;
            let load = m::max2(1.04, self.n_level(0.0, bank, true) + 0.03);
            let need = (2.0 * self.mass * G0 * load) / (ad.rho * ad.a * ad.a * self.s.wing_area * cp);
            let (mut lo, mut hi) = (0.0, self.s.mmo);
            let mut lift = LiftParams::default();
            for _ in 0..13 {
                let mid = 0.5 * (lo + hi);
                self.aero.lift_params(mid, &self.cfg, &mut lift);
                if mid * mid * lift.clmax < need { lo = mid; } else { hi = mid; }
            }
            self.ap.lift_speed = cas_from_tas(tas_from_mach(hi, ad.h), ad.h);
        }
        if self.autopilot.speed < self.ap.lift_speed {
            self.autopilot.speed = clamp_fixed_wing(self, self.ap.lift_speed);
        }
        if m::abs(bank) <= 4.0 * DEG { return bank; }
        let available = self.n_for_alpha(self.fcs.alpha_prot_a);
        if available >= 1.20 { return bank; }
        let limit = if available > 1.01 { m::max2(4.0 * DEG, m::acos(1.01 / available)) } else { 4.0 * DEG };
        clamp(bank, -limit, limit)
    }

    fn ap_disarm_approach(&mut self) {
        self.ap.route_app = false;
        self.ap.app = None;
        if self.ap.down { self.ap.down = false; self.ap.hold = 0.0; }
        self.ap.inhibit_search = self.s.airliner;
    }

    /// breakOff(): the approach cannot be stabilised, or (hill) there is one in the way down. Level flight ahead on the
    /// final course up to a missed-approach height, or a climbing circle where hills are in the way of that; the host tells
    /// the pilot ('nav' event). The search stays off until the aircraft is cleaned up.
    fn ap_break_off(&mut self, w: W, hill: bool) {
        // (no runway: a route that ends over a field without one for the aircraft)
        let (rw, has) = match (self.ap.app, self.route.as_ref().and_then(|r| r.approach.as_ref())) { (None, Some(a)) => (a.rw, true), (None, None) => (self.ap.app_rw, false), _ => (self.ap.app_rw, true) };
        let course = if hill { m::atan2(self.velocity.x, -self.velocity.z) } else { rw.course };
        self.ap.phase = ApPhase::None; self.ap.gate = 0;
        self.autopilot.lnav = false; self.autopilot.heading = wrap360(course / DEG);
        self.autopilot.altitude = m::ceil(m::max2(self.altitude, if has { rw.elevation + MISSED_H } else { 0.0 }) / (100.0 * FT)) * 100.0 * FT;
        // (a fighter climbs with the speed it has to spare, and nose-high near its slowest the autopilot would let go)
        // (… At a hill no thrust goes into more speed)
        let speed = if hill { m::max2(m::min2(self.autopilot.speed, self.ias), crate::js::or(self.v_speeds.vls, 0.0) + if self.fighter { CLIMB_SPARE } else { 10.0 * KT }) } else if self.fighter { m::max2(self.autopilot.speed, crate::js::or(self.v_speeds.vls, 0.0) + CLIMB_SPARE) } else { self.autopilot.speed };
        self.autopilot.speed = clamp_fixed_wing(self, speed); self.ap.speed_request = Some(self.autopilot.speed);
        self.ap_disarm_approach();
        self.ap.inhibit_search = true;
        self.ap.missed = true; self.ap.look_t = 5.0; self.ap.hold = 0.0; self.ap.down = false;
        if !hill { self.emit(Ev::Nav, NavEv::Unstable as u16, &[]); }
        if hill || !self.ap_straight_clear(w, course, STRAIGHT) {
            // (a turn just begun over the field: also on along the valley)
            let both = [course, rw.course];
            let n = if has && hill && m::abs(wrap180((course - rw.course) / DEG)) < 60.0 { 2 } else { 1 };
            self.ap_go_round(w, &both[..n], hill);
        }
    }

    /// climbTable(): slope of a climb as measured, less the higher it is; a fighter's with the gear up is far steeper.
    fn ap_climb_table(&self) -> f64 {
        if self.ap_engine_failed() { return 0.02; }
        if self.fighter && self.sys.gear < 0.02 { clamp(0.17 - 0.00001 * self.altitude, 0.05, 0.16) }
        else { clamp(0.11 - (if self.fighter { 0.00001 } else { 0.000018 }) * self.altitude, if self.fighter { 0.05 } else { 0.03 }, 0.11) }
    }

    fn ap_engine_failed(&self) -> bool { self.pp.engines.iter().any(|e| e.failed) }

    /// watchClimb(): the slope this climb really has, over some 15 s: of what goes into speed on the way a third counts as height
    /// to come, as measured; levelling off at the selected altitude does not count.
    fn ap_watch_climb(&mut self, h: f64) {
        let gain = (self.velocity.y + (0.3 * self.ad.v * (self.ad.v - self.ap.up_v)) / (G0 * h)) / m::max2(self.ad.v, 50.0);
        let fresh = self.ap.up == 0.0;
        self.ap.up_v = self.ad.v;
        if fresh || self.velocity.y < -2.0 { self.ap.up = self.ap_climb_table(); return; }
        let out = self.ap_engine_failed();
        if out { self.ap.up = m::min2(self.ap.up, 0.05); }
        if self.autopilot.altitude > self.altitude + 150.0 {
            // (the mean is held within limits, not each gust: that would read high in turbulence)
            self.ap.up = clamp(self.ap.up + (gain - self.ap.up) * m::min2(1.0, h / 15.0), if out { 0.015 } else { 0.03 }, if self.fighter { 0.2 } else { 0.11 });
        }
    }

    /// climbSlope(): that slope, less over the ground with the wind behind.
    fn ap_climb_slope(&self, v: f64) -> f64 {
        (if self.ap.up != 0.0 { self.ap.up } else { self.ap_climb_table() }) * (v / (v + self.ap_wind()))
    }

    /// climbed(): height (m) of a go-around `s` m after its start: 10 s level, then up.
    fn ap_climbed(&self, s: f64, v: f64) -> f64 { self.altitude + m::max2(0.0, s - 10.0 * v) * self.ap_climb_slope(v) }

    /// straightClear(): no hill within `far` m of the straight way ahead, climbing to the selected altitude.
    fn ap_straight_clear(&self, w: W, course: f64, far: f64) -> bool {
        let Some(ww) = relief(w) else { return true; };
        let (dx, dz) = (m::sin(course), -m::cos(course));
        let v = m::max2(self.ground_speed, 50.0);
        let (x, z) = (self.pos.x, self.pos.z);
        let low = m::max2(20.0, 0.5 * (self.autopilot.altitude - ground_top(ww, x, z)));   // (a low altitude selected over flat land is meant)
        let mut s = 400.0;
        while s <= far {
            let h = m::min2(self.autopilot.altitude, self.ap_climbed(s, v)) - m::min2(m::min2(HOLD_CLEAR, 60.0 + 0.03 * s), low);   // (broken off 150 m over the runway: not every rise of the ground is a hill)
            for k in [-1.0, 0.0, 1.0] { if ground_top(ww, x + dx * s - dz * k * 400.0, z + dz * s + dx * k * 400.0) > h { return false; } }
            s += 400.0;
        }
        true
    }

    /// The wind's speed (m/s).
    fn ap_wind(&self) -> f64 { self.wx.as_ref().map_or(0.0, |w| m::hypot2(crate::js::or(w.wx, 0.0), crate::js::or(w.wz, 0.0))) }

    /// goRound(): a climb in circles. Of the circles on both sides of the way ahead, now or some km later, the first whose
    /// way clears the ground by HOLD_CLEAR, else the one that clears it best; of the ways ahead in `courses` likewise.
    fn ap_go_round(&mut self, w: W, courses: &[f64], hill: bool) {
        let v = m::max2(self.ad.v, 50.0);
        let fast = 1.15 * v + self.ap_wind();
        let r = (fast * fast) / (G0 * m::tan((if self.fighter { 35.0 } else { 22.0 }) * DEG));
        let (x, z) = (self.pos.x, self.pos.z);
        let (mut best, mut best_top) = (f64::NEG_INFINITY, 0.0);
        let Some(ww) = relief(w) else { return; };
        for &course in courses {
            if best >= HOLD_CLEAR { break; }
            let (dx, dz) = (m::sin(course), -m::cos(course));
            for lead in HOLD_LEADS {
                let (mut way, mut way_top) = (f64::INFINITY, f64::NEG_INFINITY);   // least clearance and highest ground on the way to the circle
                let mut s = 300.0;
                while s <= lead + 300.0 {
                    for k in [-1.0, 0.0, 1.0] {
                        let g = ground_top(ww, x + dx * s - dz * k * 200.0, z + dz * s + dx * k * 200.0);
                        way = m::min2(way, self.ap_climbed(s, v) - g); way_top = m::max2(way_top, g);
                    }
                    s += 300.0;
                }
                if way <= best { break; }   // (further on it only gets worse)
                for side in [-1.0, 1.0] {
                    let (cx, cz) = (x + dx * lead - dz * side * r, z + dz * lead + dx * side * r);
                    let (mut clear, mut top) = (way, way_top);
                    for i in 1..=72 {
                        let a = (i as f64 / 72.0) * 2.0 * PI;
                        let (along, out) = (m::sin(a), -side * m::cos(a));   // (from the centre: ahead, to the right)
                        let mut g = f64::NEG_INFINITY;
                        let mut k = 0.8;
                        while k < 1.3 { g = m::max2(g, ground_top(ww, cx + (dx * along - dz * out) * r * k, cz + (dz * along + dx * out) * r * k)); k += 0.2; }
                        clear = m::min2(clear, self.ap_climbed(lead + a * r, v) - g);
                        top = m::max2(top, g);
                    }
                    // (further into a valley that the way there does not clear either: only for much)
                    if clear > best + (if lead > 0.0 && way < 0.0 { 100.0 } else { 0.0 }) {
                        best = clear; best_top = top;
                        let st = &mut self.ap;
                        st.hold = side; st.hold_x = cx; st.hold_z = cz; st.hold_r = r; st.hold_lead = lead; st.hold_hdg = wrap360(course / DEG);
                    }
                }
                if best >= HOLD_CLEAR { break; }
            }
        }
        self.autopilot.altitude = m::min2(m::max2(self.autopilot.altitude, m::ceil((best_top + HOLD_OVER) / (100.0 * FT)) * 100.0 * FT), self.aps.service_ceiling);
        self.autopilot.heading = self.ap.hold_hdg;
        if !self.autopilot.athr { self.autopilot.athr = true; self.ap.athr_i = self.lever_power(); self.ap.last_lever = None; }   // (the climb needs thrust)
        self.emit(Ev::Nav, NavEv::Hold as u16, &[b(hill)]);
    }

    /// holdAbove(): in the circle, the next 90 s of it as it is flown (the wind widens it), HOLD_OVER over the ground.
    /// On the way to it: that way and all of the circle.
    fn ap_hold_above(&mut self, w: W) {
        let Some(ww) = relief(w) else { return; };
        let (dx, dz) = (self.pos.x - self.ap.hold_x, self.pos.z - self.ap.hold_z);
        let d = m::max2(m::hypot2(dx, dz), 0.5 * self.ap.hold_r);
        let from = m::atan2(dx, -dz);
        let mut top = f64::NEG_INFINITY;
        if self.ap.hold_lead > 0.0 {
            let c = self.ap.hold_hdg * DEG;
            let (sx, sz) = (m::sin(c), -m::cos(c));
            let left = -(dx * sx + dz * sz);
            let mut s = 0.0;
            while s <= left + 300.0 {
                for k in [-1.0, 0.0, 1.0] { top = m::max2(top, ground_top(ww, self.pos.x + sx * s - sz * k * 200.0, self.pos.z + sz * s + sx * k * 200.0)); }
                s += 300.0;
            }
            top = m::max2(top, ring_top(ww, self.ap.hold_x, self.ap.hold_z, self.ap.hold_r));
        } else {
            let far = 90.0 * m::max2(self.ground_speed, 50.0);
            let mut s = 0.0;
            while s <= far {
                let a = from + (self.ap.hold * s) / d;
                let mut k = 0.9;
                while k < 1.15 { top = m::max2(top, ground_top(ww, self.ap.hold_x + m::sin(a) * d * k, self.ap.hold_z - m::cos(a) * d * k)); k += 0.1; }
                s += 300.0;
            }
        }
        let alt = m::ceil((top + HOLD_OVER) / (100.0 * FT)) * 100.0 * FT;
        if alt > self.autopilot.altitude { self.autopilot.altitude = m::min2(alt, self.aps.service_ceiling); }
    }

    /// circleDown(): on the final and too high to come down to the glide path on what is left of it: lose the height in a
    /// circle that comes back to this very place, where the ground leaves room for one.
    fn ap_circle_down(&mut self, w: W) {
        let (rw, g, tan) = (self.ap.app_rw, self.ap.geo, self.ap.app_rw.gs_tan);
        let dev = self.altitude - g.gs_alt;
        if g.along < 6000.0 || dev < 150.0 || m::abs(g.lateral) > 250.0 || m::abs(wrap180((m::atan2(self.velocity.x, -self.velocity.z) - rw.course) / DEG)) > 10.0 { return; }
        let left = m::max2(0.0, g.along - 300.0 / tan);
        let spare = left * (if self.fighter { 0.064 } else { 0.024 });
        if dev < left * (if self.fighter { 0.125 } else { 0.05 }) { return; }
        let fast = m::max2(self.ad.v, 50.0) + self.ap_wind();
        let r = (fast * fast) / (G0 * m::tan((if self.fighter { 41.0 } else { 23.0 }) * DEG));
        let (x, z) = (self.pos.x, self.pos.z);
        let Some(ww) = relief(w) else { return; };
        let mut s = 1000.0 + AIM_DIST;
        while s <= g.along {
            if rw.elevation + s * tan - ground_top(ww, rw.aim_x - rw.dx * s, rw.aim_z - rw.dz * s) < 20.0 { return; }
            s += 200.0;
        }
        let (mut side, mut low) = (0.0, g.gs_alt + spare - HOLD_CLEAR);
        for k in [-1.0, 1.0] {
            let top = ring_top(ww, x - rw.dz * k * r, z + rw.dx * k * r, r);
            if top < low { low = top; side = k; }
        }
        if side == 0.0 { return; }
        let st = &mut self.ap;
        st.phase = ApPhase::None; st.down = true; st.down_alt = m::round((g.gs_alt + spare) / (100.0 * FT)) * 100.0 * FT; st.down_x = x; st.down_z = z;
        st.hold = side; st.hold_x = x - rw.dz * side * r; st.hold_z = z + rw.dx * side * r; st.hold_r = r; st.hold_lead = 0.0;
        self.emit(Ev::Nav, NavEv::Down as u16, &[]);
    }

    /// circleBlocked(): on the way down in the circle, ground less than 60 m under its next 60 s (terrain data that came later).
    fn ap_circle_blocked(&self, w: W) -> bool {
        let Some(ww) = relief(w) else { return false; };
        let (dx, dz) = (self.pos.x - self.ap.hold_x, self.pos.z - self.ap.hold_z);
        let d = m::max2(m::hypot2(dx, dz), 0.5 * self.ap.hold_r);
        let from = m::atan2(dx, -dz);
        let gs = m::max2(self.ground_speed, 50.0);
        let sink = m::min2(self.velocity.y, 0.0);
        let mut t = 2.0;
        while t <= 60.0 {
            let a = from + (self.ap.hold * gs * t) / d;
            let h = m::max2(m::min2(self.altitude, self.ap.down_alt), self.altitude + sink * t);
            let mut k = 0.9;
            while k < 1.15 { if h - ground_top(ww, self.ap.hold_x + m::sin(a) * d * k, self.ap.hold_z - m::cos(a) * d * k) < 60.0 { return true; } k += 0.1; }
            t += 2.0;
        }
        false
    }

    /// holdHeading(): heading (rad) on the circle, straight on until it begins.
    fn ap_hold_heading(&mut self) -> f64 {
        let (vx, vz) = (self.velocity.x, self.velocity.z);
        let (dx, dz) = (self.pos.x - self.ap.hold_x, self.pos.z - self.ap.hold_z);
        let d = m::hypot2(dx, dz);
        if self.ap.hold_lead > 0.0 {
            // (abeam of the centre, a little early for the roll)
            let c = self.ap.hold_hdg * DEG;
            if -(dx * m::sin(c) - dz * m::cos(c)) > 2.0 * self.ground_speed { return c; }
            self.ap.hold_lead = 0.0;
        }
        let track = m::atan2(dx, -dz) + self.ap.hold * (0.5 * PI + clamp((1.5 * (d - self.ap.hold_r)) / self.ap.hold_r, -1.0, 1.0));
        let drift = wrap180((self.ad.psi - m::atan2(vx, -vz)) / DEG) * DEG;
        track + clamp(drift, -0.3, 0.3)
    }

    /// hillAhead(): a hill in the way within the next 35 s and 1.5 km, on the approach, along the legs or in a climb (fixedwing-autopilot.js).
    fn ap_hill_ahead(&mut self, w: W, nav_ok: bool) -> bool {
        const STEP: f64 = 200.0;
        let Some(ww) = relief(w) else { return false; };
        let gs = m::max2(self.ground_speed, 50.0);
        let far = 35.0 * gs + 1500.0;
        let dive = m::max2(0.1, -self.velocity.y / gs);   // (down to the selected altitude as steep as now)
        let (mut x, mut z, mut h) = (self.pos.x, self.pos.z, self.altitude);
        // the turn as it is flown, onto the final too: a fast aircraft swings wide of the legs
        let (vx, vz) = (self.velocity.x, self.velocity.z);
        let climb = self.autopilot.altitude >= self.altitude + 60.0;
        let sink = if climb { self.velocity.y } else { m::min2(self.velocity.y, 0.0) };
        let rate = (G0 * m::tan(m::min2(m::abs(self.ad.phi), 60.0 * DEG))) / gs;
        let mut track = m::atan2(vx, -vz);
        let mut left = wrap180((self.lnav.out.track_cmd - track) / DEG) * DEG;
        let (mut px, mut pz) = (x, z);
        let turning = m::abs(left) > 10.0 * DEG && (self.ap.app.is_none() || m::abs(self.ad.phi) > 10.0 * DEG);   // (onto the final: round once it is banked, until then straight on)
        const DT: f64 = 0.25;   // (a narrow ridge lies between two points a second apart)
        let mut t = DT;
        let mut low = h;
        while nav_ok && self.ap.phase == ApPhase::None && t <= 14.0 {
            let turn = if turning || self.ap.app.is_none() { clamp(left, -rate * DT, rate * DT) } else { 0.0 };
            track += turn; left -= turn;
            px += m::sin(track) * gs * DT; pz -= m::cos(track) * gs * DT;
            // (a climb selected in a descent: that ends in some 4 s; the faster it sinks the less sure the height. Down to the selected altitude the descent eases over the last 7 s)
            low = if climb { h + sink * (if sink < 0.0 { m::min2(t, 4.0) } else { t }) } else { low + DT * m::max2(sink, m::min2(0.0, (self.autopilot.altitude - low) / 7.0)) };
            if low - ground_top(ww, px, pz) < 20.0 + 0.5 * m::max2(0.0, -self.velocity.y - 10.0) { return true; }
            t += DT;
        }
        if self.ap.app.is_some() {
            let rw = self.ap.app_rw;
            let mut g = Geo::default();
            approach_geometry(&rw, x, z, &mut g);
            self.ap.geo = g;
            let tan = rw.gs_tan;
            if self.ap.phase == ApPhase::None && g.along < 1000.0 + AIM_DIST { return !self.ap_straight_clear(w, rw.course, STRAIGHT_ON); }   // (past the runway without the glide path: straight on)
            let below = self.ap.phase == ApPhase::None && h < g.gs_alt;   // (not on the glide path yet: down to the selected altitude before it)
            let steep = tan + if self.ap.phase != ApPhase::None { (if self.fighter { 17.0 } else { 8.0 }) / gs } else { 0.0 };
            let mut s = STEP;
            while s <= far {
                let along = g.along - s;
                let side = g.lateral * m::max2(0.0, 1.0 - s / 3000.0);
                if along < 1000.0 + AIM_DIST { break; }
                let mut path = m::min2(h, m::max2(rw.elevation + along * tan, h - steep * s));
                if below { path = m::min2(path, m::max2(self.autopilot.altitude, h - dive * s)); }
                if path - ground_top(ww, rw.aim_x - rw.dx * along - rw.dz * side, rw.aim_z - rw.dz * along + rw.dx * side) < 8.0 { return true; }
                s += STEP;
            }
            return false;
        }
        if !nav_ok { return false; }
        let Some(route) = self.route.as_ref() else { return false; };
        if climb && self.lnav.out.index < 1 && !self.ap.again { return false; }   // (the first leg of the way out is the plan's: only what is right ahead. Not of a route chosen after a go-around or a circle)
        let up = ((if self.ap.up != 0.0 { self.ap.up } else { self.ap_climb_table() }) * m::max2(self.ad.v, 50.0)) / gs;
        // (a route without an approach is looked at all the way, and as far as a circle is wide: nobody plans its end. A climb further still: a valley that it does not get out of is wider here than there)
        let all = route.approach.is_none();
        let reach = if climb { STRAIGHT } else if all { m::max2(STRAIGHT_ON, (2.0 * gs * gs) / (G0 * m::tan((if self.fighter { 35.0 } else { 22.0 }) * DEG))) } else { far };
        let mut s = 0.0;
        let (mut ux, mut uz) = (m::sin(m::atan2(vx, -vz)), -m::cos(m::atan2(vx, -vz)));
        let mut i = self.lnav.out.index;
        while i < route.len() && s < reach {
            let wp = route.wp(i);
            if !(wp.fixed_alt || all) || wp.kind == WpKind::Thr { return false; }
            // (far beside the present leg and already on the way back to it: first across to it, as LNAV flies, then along it)
            let (mut cx, mut cz, mut d1) = (x, z, 0.0);
            let o = &self.lnav.out;
            if i == o.index && m::abs(o.xtk) > 500.0 && m::abs(wrap180((o.track_cmd - m::atan2(vx, -vz)) / DEG)) < 30.0 && !(wp.kind == WpKind::Wpt && wp.fixed_alt && wp.fixed_spd) {
                let turn = o.track_cmd - o.course;
                let to_go = o.leg_length - o.along;
                if m::sin(turn) * o.xtk < 0.0 && to_go > 0.0 {
                    d1 = m::min2(-o.xtk / m::sin(turn), to_go / m::max2(m::cos(turn), 0.1));
                    cx += d1 * m::sin(o.track_cmd); cz -= d1 * m::cos(o.track_cmd);
                }
            }
            let d2 = m::hypot2(wp.x - cx, wp.z - cz);
            let len = d1 + d2;
            let from = h;
            let alt = if wp.kind == WpKind::Thr { h } else if i == self.lnav.out.index { self.autopilot.altitude } else { route.alt_for(Some(wp)).unwrap_or(h) };
            let n = m::max2(1.0, m::ceil(len / 100.0));
            let step = len / n;
            let mut k = 1.0;
            while k <= n && s < reach {
                s += step;
                if alt >= from { h = m::min2(alt, h + up * step); }
                else { h = if !self.fighter && !all && len >= 3000.0 { from + ((alt - from) * k) / n } else { m::max2(alt, h - 0.1 * step) }; }
                let u = (len * k) / n;
                let on = if u < d1 { u / d1 } else if d2 > 0.0 { (u - d1) / d2 } else { 1.0 };
                let (gx, gz) = if u < d1 { (x + (cx - x) * on, z + (cz - z) * on) } else { (cx + (wp.x - cx) * on, cz + (wp.z - cz) * on) };
                if h - ground_top(ww, gx, gz) < 30.0 { return true; }
                k += 1.0;
            }
            if d2 > 1.0 { ux = (wp.x - cx) / d2; uz = (wp.z - cz) / d2; }
            x = wp.x; z = wp.z; i += 1;
        }
        // (such a route ends here: straight on from its last point, where only a circle begun before it may have room)
        let mut d = STEP;
        while all && s < reach && s + d <= reach {
            if h - ground_top(ww, x + ux * d, z + uz * d) < 30.0 { return true; }
            d += STEP;
        }
        false
    }

    /// The once-a-second look at the hills (update() of fixedwing-autopilot.js). True: the approach was broken off.
    fn ap_look(&mut self, h: f64, w: W, nav_ok: bool) -> bool {
        self.ap_watch_climb(h);
        self.ap.look_t -= h;
        if self.ap.look_t > 0.0 || relief(w).is_none() { return false; }
        self.ap.look_t = 1.0;
        if !matches!(self.ap.phase, ApPhase::None | ApPhase::Gs | ApPhase::Land) { return false; }
        if self.ap.down {
            if self.ap_circle_blocked(w) { self.ap_break_off(w, true); return true; }
            // (down, and back where it began: on along the final)
            if self.altitude < self.ap.down_alt + 60.0 && m::hypot2(self.pos.x - self.ap.down_x, self.pos.z - self.ap.down_z) < 2.0 * self.ground_speed
                && m::abs(wrap180((self.ad.psi - self.ap.app_rw.course) / DEG)) < 25.0 { self.ap.down = false; self.ap.hold = 0.0; }
        } else if self.ap.app.is_some() || nav_ok {
            if self.ap_hill_ahead(w, nav_ok) { self.ap_break_off(w, true); return true; }
            if self.ap.app.is_some() { self.ap_circle_down(w); }
        } else if self.ap.hold != 0.0 {
            self.ap_hold_above(w);
        } else if self.ap.missed {
            self.ap.look_t = 5.0;
            let course = self.autopilot.heading * DEG;
            if !self.ap_straight_clear(w, course, STRAIGHT_ON) { self.ap_go_round(w, &[course], false); }
        }
        false
    }

    /// stabilised(): the approach gates, placed on the glide path (300 m: recoverable, 150 m: stabilised), once each.
    fn ap_stabilised(&mut self) -> bool {
        let g = self.ap.geo;
        let h_path = g.gs_alt - self.ap.app_rw.elevation;
        let dev = self.altitude - g.gs_alt;
        let fast = self.ias - crate::js::or(self.v_speeds.vapp, 0.0);
        if self.ap.gate < 1 && h_path < 300.0 { self.ap.gate = 1; if dev > 120.0 || fast > 80.0 * KT { return false; } }
        if self.ap.gate < 2 && h_path < 150.0 { self.ap.gate = 2; if dev > 20.0 || fast > 25.0 * KT || self.sys.gear < 0.98 { return false; } }
        true
    }

    /// idleSink(): rate of descent (m/s) that the drag sustains at a constant airspeed with idle thrust.
    fn ap_idle_sink(&self) -> f64 {
        (self.ad.qbar * self.s.wing_area * self.cd.cd * self.ad.v) / (self.mass * G0)
    }

    /// trackSpeed(): airspeed without the gusts (force balance along the path, corrected slowly by the measurement).
    fn ap_track_speed(&mut self, h: f64) {
        let ad = self.ad;
        let v = m::max2(ad.v, 30.0);
        // in the clouds' draughts: the climb through the air
        let vs = match self.wx.as_ref().and_then(|w| w.air.as_ref()) { Some(a) => ad.vs - a.y, None => ad.vs };
        let acc = (self.pp.st.thrust - ad.qbar * self.s.wing_area * self.cd.cd) / self.mass - (G0 * vs) / v;
        let st = &mut self.ap;
        st.tas += acc * h + (ad.v - st.tas) * m::min2(1.0, h / SPD_TAU);
        let ias = st.tas * (ad.ias / v);
        st.v_rate += ((ias - st.v) / m::max2(h, 1e-4) - st.v_rate) * m::min2(1.0, h / 1.0);
        st.v = ias;
    }

    /// descentRate(): the wanted rate without the part the drag cannot absorb when too fast; never zero.
    fn ap_descent_rate(&self, want: f64, excess: f64) -> f64 {
        if excess <= SPD_TOL { return want; }
        let over = excess - SPD_TOL;
        let keep = self.ap_idle_sink() * (1.0 - 0.5 * clamp((over - SPD_BAND) / 15.0, 0.0, 1.0));
        if keep >= want { want } else { want + (keep - want) * clamp(over / SPD_BAND, 0.0, 1.0) }
    }

    pub fn ap_engage(&mut self) -> bool {
        if self.crashed || self.wow || self.agl < 30.0 { return false; }
        let lp = self.lever_power();
        let a = &mut self.autopilot;
        a.on = true; a.athr = true;
        a.altitude = m::round(self.altitude / (100.0 * FT)) * 100.0 * FT;
        a.heading = wrap360(self.heading);
        a.speed = m::max2(self.ias, crate::js::or(self.v_speeds.vls, 0.0) + if self.fighter { 5.0 * KT } else { 0.0 });
        let st = &mut self.ap;
        st.athr_i = lp;
        st.ias_prev = self.ias; st.ias_rate = 0.0;
        st.tas = self.ad.v; st.v = self.ad.ias; st.v_rate = 0.0;
        st.last_lever = None;
        st.app = None; st.phase = ApPhase::None; st.retard = false; st.search_t = 0.0; st.gust = 0.0; st.stall_t = 0.0;
        self.ap_reset_nav();
        if self.liftoff.is_some() && self.air_time < 120.0 { self.ap.again = false; }   // (a new flight)
        self.ap.up = 0.0;
        // a route with a leg to fly: NAV, the first leg from the present position
        self.autopilot.lnav = self.route.as_ref().is_some_and(|r| r.has_active());
        if self.autopilot.lnav { self.route.as_mut().unwrap().restart_leg(); }
        self.fcs.holding = false;
        self.ap_set_mode();
        let mode = self.autopilot.mode as f64;
        self.emit(Ev::Autopilot, 0, &[1.0, mode]);
        true
    }

    /// engageNav() (map "Rotayı uç"): engage in NAV, or switch an engaged autopilot from HDG to NAV.
    pub(crate) fn ap_engage_nav(&mut self) -> bool {
        if !self.route.as_ref().is_some_and(|r| r.has_active()) { return false; }
        if !self.autopilot.on { return self.ap_engage(); }
        if self.ap.phase != ApPhase::None { return false; }   // LOC / G/S captured: the approach stays
        self.autopilot.lnav = true;
        if !self.autopilot.athr {   // re-arms a fighter's route A/THR
            self.autopilot.athr = true; self.ap.athr_i = self.lever_power(); self.ap.last_lever = None;
        }
        self.ap.again = self.ap.again || self.ap.missed;
        self.ap_reset_nav();
        if self.ap.app.is_some() { self.ap.app = None; }
        self.route.as_mut().unwrap().restart_leg();
        self.ap_set_mode();
        true
    }

    /// Autothrottle off, autopilot on (fighter route + throttle input): the lever takes the present thrust.
    fn ap_athr_off(&mut self) {
        self.autopilot.athr = false;
        let el = self.effective_lever();
        self.pending_throttle = Some(el);
        self.lever_target = el;
        self.lever_latched = true; self.lever_ref = None;
        self.lever = Some(self.lever_target);
        self.emit(Ev::Nav, NavEv::Athr as u16, &[0.0]);
    }

    pub fn ap_disengage(&mut self, reason: ApReason) {
        if !self.autopilot.on { return; }
        let a = &mut self.autopilot;
        a.on = false; a.athr = false; a.lnav = false;
        self.ap_out.active = false; self.ap.drag = 0.0; self.ap.brake = false; self.ap.brake_set = 0.0;
        self.ap.phase = ApPhase::None; self.ap.app = None; self.ap.route_app = false; self.ap.again = !self.wow && (self.ap.again || self.ap.missed); self.ap.missed = false; self.ap.hold = 0.0; self.ap.down = false;
        let el = self.effective_lever();
        self.pending_throttle = Some(el);
        self.lever_target = el;
        self.lever_latched = true; self.lever_ref = None;
        self.lever = Some(self.lever_target);
        self.fcs.holding = false;
        self.autopilot.mode = 0;
        self.emit(Ev::Autopilot, reason as u16, &[0.0]);
    }

    pub(crate) fn ap_toggle(&mut self) { if self.autopilot.on { self.ap_disengage(ApReason::Pilot); } else { self.ap_engage(); } }

    pub(crate) fn ap_reset(&mut self) {
        let a = &mut self.autopilot;
        a.on = false; a.athr = false; a.mode = 0; a.lnav = false; self.ap_out.active = false;
        self.ap.phase = ApPhase::None; self.ap.app = None; self.ap.retard = false;
        self.ap.drag = 0.0; self.ap.brake = false; self.ap.brake_set = 0.0; self.ap.again = false;
        self.ap_reset_nav();
    }

    pub(crate) fn ap_update(&mut self, h: f64, inp: &Input, w: W) {
        let out = &mut self.ap_out;
        out.active = self.autopilot.on;
        out.n_cmd = None; out.p_cmd = None; out.power = None; out.pedal = None; out.ground_pitch = None;
        if !self.autopilot.on {
            // assisted flight (src/flight/assist.js)
            if self.assist.as_ref().is_some_and(|a| a.on) { self.assist_law(h, inp); }
            return;
        }
        let ad = self.ad;
        let fighter = self.fighter;
        let p = self.aps;
        // the clouds' air: up to 3 s of a stall are a gust
        let mut stalled = self.stalled;
        if stalled && self.wx.as_ref().is_some_and(|w| w.air.is_some()) { self.ap.stall_t += h; stalled = self.ap.stall_t > 3.0; } else { self.ap.stall_t = 0.0; }
        if self.crashed || (!self.wow && (m::abs(ad.phi) > 50.0 * DEG || ad.theta > 30.0 * DEG || ad.theta < -25.0 * DEG || stalled)) { self.ap_disengage(ApReason::Limit); return; }
        let phase = self.ap.phase;
        if self.wow && phase != ApPhase::Rollout && phase != ApPhase::Flare { self.ap_disengage(ApReason::Ground); return; }
        self.ap_track_speed(h);
        let captured = matches!(phase, ApPhase::Gs | ApPhase::Land | ApPhase::Flare | ApPhase::Rollout);
        let stick = m::max2(m::abs(inp.pitch), m::abs(inp.roll));
        if (captured || (self.ap.missed && self.ap.hold != 0.0)) && stick > 0.3 { self.ap_disengage(ApReason::Stick); return; }

        if self.ap.missed && (m::abs(inp.roll) > 0.3 || (self.ap.hold != 0.0 && self.autopilot.heading != self.ap.hold_hdg)) {
            // the pilot turns, or selects a heading: the go-around ends
            self.ap.missed = false; self.ap.hold = 0.0;
        }
        if !captured {
            let a = &mut self.autopilot;
            a.altitude = clamp(a.altitude + inp.pitch * (if fighter { 40.0 } else { 10.0 }) * h, 0.0, p.service_ceiling);
            a.heading = wrap360(a.heading + inp.roll * (if fighter { 15.0 } else { 6.0 }) * h);
        }
        let lever = inp.throttle;
        if let Some(last) = self.ap.last_lever { if !self.ap.retard {
            let d = lever - last;
            // route: a fighter's throttle movement takes the thrust back (A/THR off, AP stays); otherwise it moves the target
            if d != 0.0 && fighter && self.autopilot.lnav && self.autopilot.athr { self.ap_athr_off(); }
            else if d != 0.0 {
                self.autopilot.speed = clamp(self.autopilot.speed + d * (if fighter { 120.0 } else { 60.0 }), crate::js::or(self.v_speeds.vls, 50.0), p.vmo - 3.0);
                self.ap.speed_selected = true;
                self.ap.speed_request = Some(self.autopilot.speed);
            }
        } }
        self.ap.last_lever = Some(lever);

        // ---- LNAV (route): altitude / speed targets per leg, approach arming for the selected runway
        // (route present: JS cannot have `nav` without `route`; here a host may have taken the route without set_route(None))
        let mut nav_ok = self.autopilot.lnav && self.nav_present && self.lnav.out.valid && self.route.is_some();
        // A sequenced threshold still has the runway. A chart removal does not.
        if self.ap.route_app && !nav_ok {
            let app_id = self.route.as_ref().and_then(|r| r.approach.as_ref()).map(|a| a.rw.id as usize);
            if !self.autopilot.lnav || app_id.is_none() || app_id != self.ap.app {
                if self.s.airliner && self.ap.phase == ApPhase::Gs {
                    self.ap.phase = ApPhase::None;
                    self.autopilot.altitude = self.altitude;
                    self.autopilot.heading = wrap360(ad.psi / DEG);
                    self.ap.speed_request = Some(self.autopilot.speed);
                }
                if self.ap.phase == ApPhase::None { self.ap_disarm_approach(); }
            }
        }
        if self.autopilot.lnav && !nav_ok && self.ap.phase == ApPhase::None && !self.ap.route_app {
            // route flown to its end (or cleared): hold the present heading
            self.autopilot.lnav = false; self.autopilot.heading = wrap360(ad.psi / DEG);
            self.autopilot.speed = clamp_fixed_wing(self, self.autopilot.speed);   // keep a safe speed
            self.ap.missed = true; self.ap.look_t = 5.0;   // (no way planned from here on: it looks for hills as after a go-around)
            self.emit(Ev::Nav, NavEv::End as u16, &[]);
        }
        if (self.autopilot.lnav || self.ap.app.is_some()) && !captured && m::abs(inp.roll) > 0.3 {
            // the pilot turns: heading select (HDG); the route stays for later ("Rotayı uç" on the map)
            self.autopilot.lnav = false; nav_ok = false; self.autopilot.heading = wrap360(ad.psi / DEG);
            self.autopilot.speed = clamp_fixed_wing(self, self.autopilot.speed);
            let armed = self.ap.app.is_some();
            if armed || self.ap.route_app || self.s.airliner { self.ap_disarm_approach(); }
            if armed { self.ap.inhibit_search = true; }   // (a fighter's too: with the gear down the search would find the same runway again)
            self.emit(Ev::Nav, NavEv::Hdg as u16, &[]);
        }
        if nav_ok {
            let nav = self.lnav.out;
            // Reprojection, a future edit or a speed edit can bump the version on the same leg.
            let route = self.route.as_ref().unwrap();
            let id = Some(route.wp(nav.index).id);
            let new_leg = nav.seq as f64 != self.ap.nav_seq || id != self.ap.nav_id;
            if new_leg || route.version as f64 != self.ap.nav_ver {
                let changed = new_leg || nav.alt != self.ap.nav_alt;
                self.ap.nav_seq = nav.seq as f64; self.ap.nav_ver = route.version as f64;
                self.ap.nav_id = id; self.ap.nav_alt = nav.alt;
                if changed && crate::js::is_finite(nav.alt) && self.ap.phase == ApPhase::None { self.autopilot.altitude = clamp(nav.alt, 0.0, p.service_ceiling); }
            }
            if crate::js::is_finite(nav.speed) {
                // A changing IAS on the same Mach leg is not a new selection.
                let mach = if crate::js::is_finite(nav.spd_mach) { nav.spd_mach } else { 0.0 };
                let changed = if fighter { nav.speed != self.ap.nav_speed } else {
                    new_leg || nav.spd_auto != self.ap.nav_auto ||
                    (!nav.spd_auto && (mach != self.ap.nav_mach || (mach == 0.0 && nav.speed != self.ap.nav_speed)))
                };
                self.ap.nav_speed = nav.speed; self.ap.nav_mach = mach; self.ap.nav_auto = nav.spd_auto;
                if changed { self.ap.speed_selected = false; }
                if self.ap.phase == ApPhase::None && (changed || !fighter) {
                    if !self.ap.speed_selected { self.ap.speed_request = Some(nav.speed); }
                    self.autopilot.speed = clamp_fixed_wing(self, self.ap.speed_request.unwrap_or(nav.speed));
                }
            }
            if self.ap.phase == ApPhase::None {
                if let (true, Some(rw)) = (nav.app_arm, nav.rw) {
                    if self.s.airliner || self.ap.app != Some(rw.id as usize) { self.ap.app = Some(rw.id as usize); self.ap.app_rw = rw; self.ap.route_app = true; }
                } else if self.ap.route_app { self.ap_disarm_approach(); }
            }
        }

        // ---- approach arming / guidance
        if self.ap.phase == ApPhase::Gs && !self.ap_stabilised() { self.ap_break_off(w, false); nav_ok = false; }
        if self.ap_look(h, w, nav_ok) { nav_ok = false; }
        let configured = self.sys.gear_handle_down || self.flap_index_target >= p.app_flap_arm;
        if !configured { self.ap.inhibit_search = false; }
        // Match fixedwing-autopilot.js: do not auto-arm while flying a planned reversal.
        let vector = nav_ok && self.route.as_ref().is_some_and(|r| {
            let w = r.wp(self.lnav.out.index);
            w.kind == crate::nav::WpKind::Wpt && w.fixed_alt && w.fixed_spd
        });
        let want_app = self.ap.route_app || (configured && !self.ap.inhibit_search && !vector);
        let has_rw = matches!(w, Some(ww) if ww.caps().runways);
        if want_app && self.ap.app.is_none() && has_rw {
            self.ap.search_t -= h;
            if self.ap.search_t <= 0.0 {
                self.ap.search_t = 0.5;
                // (a runway selected on the chart stays the pilot's; the autopilot's own choice has no hill in its path)
                let (x, z) = (self.pos.x, self.pos.z);
                let found = match self.autopilot.approach_runway {
                    Some(o) => find_approach(w.as_ref().unwrap().runway_ends(), x, z, ad.psi, 35000.0, Some(o)),
                    None => find_clear_approach(w, x, z, ad.psi, 35000.0),
                };
                if let Some(i) = found { self.ap.app_rw = w.as_ref().unwrap().runway_ends()[i]; }
                self.ap.app = found;
                // (on the way to an approach of the route: not from a leg beside the field that is too close to come down from here)
                if found.is_some() && nav_ok && self.route.as_ref().is_some_and(|r| r.approach.is_some()) {
                    let rw = self.ap.app_rw;
                    let mut g = Geo::default();
                    approach_geometry(&rw, x, z, &mut g);
                    self.ap.geo = g;
                    if self.altitude - g.gs_alt > m::max2(0.0, g.along - 300.0 / rw.gs_tan) * (if fighter { 0.125 } else { 0.05 }) { self.ap.app = None; }
                }
            }
        }
        if !want_app && self.ap.app.is_some() && self.ap.phase == ApPhase::None { self.ap.app = None; if self.ap.down { self.ap.down = false; self.ap.hold = 0.0; } }
        if self.ap.app.is_some() || nav_ok { self.ap.missed = false; if !self.ap.down { self.ap.hold = 0.0; } }
        let mut hdg_cmd = self.autopilot.heading * DEG;
        if self.ap.hold != 0.0 && !self.ap.down { hdg_cmd = self.ap_hold_heading(); self.ap.hold_hdg = wrap360(hdg_cmd / DEG); self.autopilot.heading = self.ap.hold_hdg; }
        if nav_ok && self.ap.app.is_none() {
            // commanded track → heading (drift correction: heading − track)
            let (vx, vz) = (self.velocity.x, self.velocity.z);
            let drift = if m::hypot2(vx, vz) > 20.0 { wrap180((ad.psi - m::atan2(vx, -vz)) / DEG) * DEG } else { 0.0 };
            hdg_cmd = self.lnav.out.track_cmd + clamp(drift, -0.3, 0.3);
            self.autopilot.heading = wrap360(hdg_cmd / DEG);
        }
        let mut vs_cmd: Option<f64> = None;
        let mut flare_ff = 0.0;
        let v = m::max2(ad.v, 30.0);
        if self.ap.app.is_some() {
            let rw = self.ap.app_rw;
            let mut g = Geo::default();
            approach_geometry(&rw, self.pos.x, self.pos.z, &mut g);
            self.ap.geo = g;
            let gs_speed = m::hypot2(self.velocity.x, self.velocity.z);
            let v_lat_des = clamp(-g.lateral / 18.0, -gs_speed * 0.5, gs_speed * 0.5);
            let track_cmd = rw.course + m::asin(clamp(v_lat_des / m::max2(gs_speed, 30.0), -0.5, 0.5));
            // drift correction (heading − track), as NAV: a cross wind holds the centerline crabbed, one engine out slips
            // (weather or that failure only: else the old law, bit for bit)
            if self.wx.as_ref().map_or(false, |w| w.windy) || self.fx.pedal_direct || self.fx.thrust_yaw_comp {
                let drift_l = if gs_speed > 20.0 { wrap180((ad.psi - m::atan2(self.velocity.x, -self.velocity.z)) / DEG) * DEG } else { 0.0 };
                hdg_cmd = track_cmd + clamp(drift_l, -0.3, 0.3);
            } else { hdg_cmd = track_cmd; }
            if self.ap.down { hdg_cmd = self.ap_hold_heading(); self.autopilot.altitude = self.ap.down_alt; }
            self.autopilot.heading = wrap360(hdg_cmd / DEG);
            let st = &mut self.ap;
            if st.phase == ApPhase::None && !st.down && m::abs(g.lateral) < 250.0 && self.altitude > g.gs_alt - 40.0 && g.along > 800.0 { st.phase = ApPhase::Gs; st.gate = 0; }
            // (a hill under the final is not the runway: LAND after the last gate, the flare near the runway's height)
            if st.phase == ApPhase::Gs && self.agl < 120.0 && st.gate > 1 { st.phase = ApPhase::Land; }
            if (st.phase == ApPhase::Land || st.phase == ApPhase::Gs) && self.altitude - rw.elevation < 60.0 && self.agl < p.flare_height { st.phase = ApPhase::Flare; }
            if st.phase == ApPhase::Flare && self.wow {
                // a light wheel brake runs the aircraft to a stop until the pilot brakes or adds thrust (systems())
                if fighter { self.sys.autobrake = self.s.ab_landing; self.ap_disengage(ApReason::Touchdown); return; }
                st.phase = ApPhase::Rollout; st.rollout_t = 0.0;
            }
            if self.ap.phase != ApPhase::None {
                let vapp = self.v_speeds.vapp;
                if crate::js::truthy(vapp) && self.flap_index_target >= p.app_flap_speed { self.autopilot.speed = move_toward(self.autopilot.speed, vapp, 1.0 * h); }
            }
            match self.ap.phase {
                ApPhase::Gs | ApPhase::Land => {
                    // ±3 m/s around the path's rate; captured from above: steeper down to 300 m above the ground, as far
                    // as the drag allows when it is also fast
                    let path = gs_speed * rw.gs_tan;
                    let dev = self.altitude - g.gs_alt;
                    let extra = (if fighter { 14.0 } else { 5.0 }) * clamp((self.agl - 300.0) / 150.0, 0.0, 1.0) * clamp((dev - 20.0) / 40.0, 0.0, 1.0);
                    let mut dn = 3.0 + extra;
                    if dev > 20.0 { dn = m::min2(dn, m::max2(1.0, self.ap_descent_rate(path + dn, self.ap.v - self.autopilot.speed) - path)); }
                    vs_cmd = Some(-path + clamp(-dev * 0.15, -dn, 3.0));
                }
                ApPhase::Flare => {
                    // exponential flare, never steeper than the glide path; airliners: its rate fed forward
                    // (fixedwing-autopilot.js; an airliner holds the path rate down to ~10 m, the round-out starts there)
                    let hw = m::max2(self.agl, 0.0);
                    let vs_path = -gs_speed * rw.gs_tan;
                    let rise = gs_speed * rw.slope;   // the sink is measured against the runway's surface
                    let c = m::max2(rise - (p.flare_sink + hw / p.flare_tau), vs_path);
                    vs_cmd = Some(c);
                    flare_ff = if !fighter && c > vs_path { (rise - ad.vs) / p.flare_tau } else { 0.0 };
                    if hw < p.retard_height { self.ap.retard = true; }
                }
                _ => {}
            }
        }
        // HDG carries the selected speed across changing limits without
        // losing the request as the aircraft changes its configuration.
        if self.s.airliner && !self.autopilot.lnav && self.ap.app.is_none() && self.ap.phase == ApPhase::None {
            let request = *self.ap.speed_request.get_or_insert(self.autopilot.speed);
            self.autopilot.speed = clamp_fixed_wing(self, request);
        }

        // (a fighter that has lost an engine, below its approach speed and near the ground: see fixedwing-autopilot.js)
        let mut bank_max = p.bank_max * DEG;
        if fighter && self.fx.thrust_yaw_comp {
            let q_s = self.ias / crate::js::or(self.v_speeds.vs1g, 1.0);
            let q_a = self.ias / crate::js::or(self.v_speeds.vapp, 1.0);
            let n_hold = 0.85 * q_s * q_s;
            let n_turn = m::max2(n_hold, 1.6 * q_a * q_a);
            bank_max = m::min2(bank_max, m::acos(1.0 / clamp(n_turn + (n_hold - n_turn) * clamp((420.0 - self.agl) / 150.0, 0.0, 1.0), 1.06, 2.0)));
        }
        let hdg_err = wrap180((hdg_cmd - ad.psi) / DEG) * DEG;
        // NAV: fighters (30°/s roll rate) tighten the heading law so turns roll out on the new leg
        let nav_hdg = (nav_ok && self.ap.app.is_none()) || (self.ap.route_app && self.ap.phase == ApPhase::None);
        let khdg = if fighter && nav_hdg { NAV_KHDG_FIGHTER } else { p.khdg };
        let mut bank_cmd = clamp(hdg_err * khdg, -bank_max, bank_max);
        if self.ap.hold != 0.0 && self.ap.hold_lead <= 0.0 { bank_cmd = clamp(hdg_err * khdg + self.ap.hold * m::atan((self.ground_speed * self.ground_speed) / (G0 * self.ap.hold_r)), -bank_max, bank_max); }
        if self.s.airliner { bank_cmd = self.ap_limit_cruise_turn(h, bank_cmd); }
        // a fighter on one engine: the steady bank that holds its rudder is trimmed on the approach
        if self.fx.thrust_yaw_comp && self.ap.app.is_some() {
            if m::abs(bank_cmd) < 5.0 * DEG { self.ap.bank_t = clamp(self.ap.bank_t + (ad.phi - self.ap.bank_t) * m::min2(1.0, h / 8.0), -4.0 * DEG, 4.0 * DEG); }
            bank_cmd += self.ap.bank_t;
        } else { self.ap.bank_t = 0.0; }
        // The vertical controller and A/THR share the current speed limits.
        let mut spd = if self.autopilot.lnav { clamp_fixed_wing(self, self.autopilot.speed) } else { self.autopilot.speed };
        // (in a circle no faster than its radius allows)
        if self.ap.hold != 0.0 {
            let most = m::sqrt(self.ap.hold_r * G0 * m::tan((if fighter { 41.0 } else { 23.0 }) * DEG)) - self.ap_wind();
            spd = m::min2(spd, m::max2(crate::js::or(self.v_speeds.vls, 0.0), most * (self.ias / v)));
        }
        // the clouds' air: a fighter near its slowest speed adds half of the wind and the gusts, 20 kt at most
        let rough = self.wx.as_ref().and_then(|w| w.air.as_ref()).map(|a| (a.x, a.z, a.shake));
        match rough {
            Some((x, z, shake)) if fighter => {
                let want = m::min2(20.0 * KT, 0.5 * m::hypot2(x, z) + 1.5 * shake);
                let g = self.ap.gust;
                self.ap.gust = move_toward(g, if self.ap.phase == ApPhase::Flare { 0.0 } else { want }, (if want > g { 2.0 } else { 0.3 }) * h);
                spd += self.ap.gust * clamp((1.5 * crate::js::or(self.v_speeds.vls, 0.0) - spd) / 10.0, 0.0, 1.0);
            }
            _ => self.ap.gust = 0.0,
        }
        let vs_cmd = match vs_cmd {
            Some(v) => v,
            None => {
                let err = self.autopilot.altitude - self.altitude;
                let mut vs = clamp(err * 0.12, -m::min2(p.vs_max, v * MAX_PATH), p.vs_max);
                // a climb waits for the target speed, a descent gives up rate but never stops; with A/THR off only the
                // aircraft's limits count
                let athr = self.autopilot.athr;
                let s_ref = if fighter { self.autopilot.speed } else { spd };
                let s_low = if athr { s_ref } else { m::min2(s_ref, crate::js::or(self.v_speeds.vls, 0.0) * 1.3) };
                let s_high = if athr { s_ref } else { clamp_fixed_wing(self, 999.0) };
                if vs > 0.0 && s_low - self.ias > 3.0 { vs = m::max2(0.0, vs - (s_low - self.ias - 3.0) * 1.2); }
                // (a fighter climbs with the speed it has to spare, see fixedwing-autopilot.js)
                if vs > 0.0 && fighter { vs = m::min2(vs, m::max2(0.0, (self.ias - crate::js::or(self.v_speeds.vls, 0.0) + 1.0) * 4.0)); }
                if vs > 0.0 && fighter { vs = m::min2(vs, v * m::sin(m::max2(2.0 * DEG, (if self.sys.gear > 0.5 || self.ap.missed { 20.0 } else { 24.0 }) * DEG - ad.alpha))); }   // (the nose under 24°, under 20° with the gear down)
                // Time to reach generated crossing altitudes, as in fixedwing-autopilot.js.
                let nav = &self.lnav.out;
                if vector && self.ap.app.is_none() && self.s.airliner && athr &&
                    self.autopilot.altitude == nav.alt && vs < 0.0 && nav.leg_length >= 3000.0 && nav.dist > 1.0 {
                    vs = m::max2(vs, err * self.ground_speed / nav.dist);
                }
                if vs < 0.0 { vs = -self.ap_descent_rate(-vs, self.ap.v - s_high); }
                // Waypoint climb transition, as in fixedwing-autopilot.js.
                if nav_ok && self.ap.app.is_none() && nav.kind == Some(WpKind::Wpt) && self.autopilot.altitude == nav.alt {
                    vs = m::min2(vs, v * 0.25);
                }
                vs
            }
        };
        self.ap.vs_cmd = vs_cmd;

        if self.ap.phase == ApPhase::Flare || self.ap.phase == ApPhase::Land { bank_cmd = clamp(bank_cmd, -8.0 * DEG, 8.0 * DEG); }
        // decrab (airliners, below DECRAB_H in the flare): the rudder (sideslip command) yaws the nose onto the runway
        // course, a wing-low bank (<= 5°) holds the centerline track against the sideslip
        // (weather only: without it the old flare, bit for bit)
        if self.wx.as_ref().map_or(false, |w| w.windy) && self.ap.phase == ApPhase::Flare && !fighter && self.agl < DECRAB_H {
            let c = self.ap.app_rw.course;
            let crab = wrap180((ad.psi - c) / DEG) * DEG;
            self.ap_out.pedal = Some(clamp(-(ad.beta + 1.5 * crab) / (self.fs.beta_max * DEG), -1.0, 1.0));   // (right pedal: negative beta)
            let v_right = self.velocity.x * m::cos(c) + self.velocity.z * m::sin(c);
            let e_v = clamp(-self.ap.geo.lateral / 18.0, -3.0, 3.0) - v_right;
            if !self.ap.decrab { self.ap.decrab = true; self.ap.dc_i = ad.phi; }
            self.ap.dc_i = clamp(self.ap.dc_i + 0.04 * e_v * h, -5.0 * DEG, 5.0 * DEG);
            bank_cmd = clamp(self.ap.dc_i + 0.06 * e_v, -5.0 * DEG, 5.0 * DEG);
        } else { self.ap.decrab = false; }
        let p_max = p.roll_rate * DEG;
        self.ap_out.p_cmd = Some(clamp((bank_cmd - ad.phi) * 0.8, -p_max, p_max));

        let g_cmd = m::asin(clamp(vs_cmd / v, -0.6, 0.6));
        let n_level = self.n_level(ad.gamma, ad.phi, true);
        let n = n_level + (v * p.kgamma * (g_cmd - ad.gamma) + flare_ff) / G0;
        // (near its slowest speeds a fighter's wing has no 2.5 g, see fixedwing-autopilot.js)
        let n_top = if !fighter { 1.6 } else if self.ap.phase != ApPhase::None { 2.5 } else { let q = self.ias / crate::js::or(self.v_speeds.vs1g, 1.0); clamp(0.85 * q * q, n_level + (if self.ap.hold != 0.0 { clamp(-self.velocity.y / 40.0, 0.05, 0.25) } else { 0.05 }), 2.5) };
        self.ap_out.n_cmd = Some(clamp(n, if fighter { 0.2 } else if self.ap.phase != ApPhase::None { 0.5 } else { 0.8 }, n_top));

        if self.ap.phase == ApPhase::Rollout {
            self.ap_out.n_cmd = None; self.ap_out.p_cmd = None;
            self.ap.rollout_t += h;
            self.ap_out.ground_pitch = Some(-0.25);
            let g = self.ap.geo;
            let hdg_e = wrap180((ad.psi - self.ap.app_rw.course) / DEG);
            self.ap_out.pedal = Some(clamp(-(g.lateral * 0.04 + hdg_e * 0.12), -1.0, 1.0));
            self.ap.retard = true;
            if self.ground_speed < 10.0 { self.ap_disengage(ApReason::Rollout); return; }
        }

        let ias = self.ias;
        let rate = (ias - self.ap.ias_prev) / m::max2(h, 1e-4);
        self.ap.ias_prev = ias;
        self.ap.ias_rate += (rate - self.ap.ias_rate) * m::min2(1.0, h / 0.6);
        // (a fighter on one engine at the slow end of its speeds: the live one's afterburner too, 1..2)
        let one = self.fx.thrust_yaw_comp && self.pp.has_ab && !self.all_out();
        let p_max_t = p.athr_max + if one { clamp((crate::js::or(self.v_speeds.vapp, 0.0) + 12.0 - m::min2(spd, ias)) / 4.0, 0.0, 1.0) } else { 0.0 };
        if self.ap.retard { self.ap_out.power = Some(0.0); self.ap.athr_i = 0.0; }
        else if !self.autopilot.athr { self.ap_out.power = None; self.ap.athr_i = self.lever_power(); }
        else {
            let e = spd - ias;
            self.ap.athr_i = clamp(self.ap.athr_i + p.athr_ki * e * h, 0.0, p_max_t);
            self.ap_out.power = Some(clamp(self.ap.athr_i + p.athr_kp * e - p.athr_kd * self.ap.ias_rate, 0.0, p_max_t));
        }
        // ---- automatic speedbrake (fixedwing-autopilot.js): proportional to the excess speed with a trend lead, latched
        // while needed, the autothrust idle meanwhile; never against the pilot, near VLS, low or with too much flap; on the
        // glide slope of an airliner's route approach also for the deceleration needed to be at VAPP + 10 kt by SETTLE_H;
        // with spec.autopilot.brakePlay the lever rests in a descent instead of following the gusts
        let can_brake = !self.ap.manual_drag && !self.sys.speedbrake_cmd && !self.wow &&
            (self.ap.phase == ApPhase::None || self.ap.phase == ApPhase::Gs) && self.agl > (if fighter { 150.0 } else { 320.0 }) &&
            (fighter || (self.sys.flap_index <= p.brake_flap && self.sys.flap_pos < p.brake_flap + 0.02));
        let (mut demand, mut high, mut rest) = (0.0, false, 0.0);
        if can_brake {
            let gs = self.ap.phase == ApPhase::Gs;
            let excess = self.ap.v - spd;
            let lead = excess + clamp(self.ap.v_rate, -5.0, 1.5) * 3.0;
            high = self.altitude - (if gs { self.ap.geo.gs_alt } else { self.autopilot.altitude }) > (if gs { 30.0 } else { 60.0 });
            let athr = self.autopilot.athr;
            let idle = athr || self.lever_power() < (if self.ap.brake { 0.15 } else { 0.05 });
            let mut need = 0.0;
            if gs && !fighter && self.autopilot.lnav && self.route.as_ref().is_some_and(|r| r.approach.is_some()) {
                let vt = crate::js::or(self.v_speeds.vapp, f64::INFINITY) + 10.0 * KT;
                if self.ap.v > vt {
                    need = ((self.ap.v * self.ap.v - vt * vt) / 2.0 + G0 * m::max2(self.altitude - self.ap.geo.gs_alt, 0.0)) /
                        m::max2(self.ap.geo.along - SETTLE_H / self.ap.app_rw.gs_tan, SETTLE_H);
                }
            }
            let room = clamp((ias - crate::js::or(self.v_speeds.vls, 0.0) - 6.0 * KT) / (5.0 * KT), 0.0, 1.0);
            if idle { demand = m::max2(clamp((lead - 0.75) / 5.0, 0.0, 1.0), clamp((need - 0.14) / 0.08, 0.0, 1.0)) * room; }
            if let Some(play) = p.brake_play {
                if self.ap.brake && high && idle && room > 0.0 && excess > -1.0 { rest = m::max2(BRAKE_PLAY / 2.0, play + (lead - 0.75) / 5.0); }
            }
            if self.ap.brake {
                self.ap.brake_t = if demand > 0.0 || rest > 0.0 { 0.0 } else { self.ap.brake_t + h };
                if self.ap.brake_t > 2.0 || !idle { self.ap.brake = false; }
            } else if demand > 0.0 && (need > 0.22 || (if high { lead > 4.0 } else { excess > (if gs || !fighter { 12.0 } else { 8.0 }) })) {
                self.ap.brake = true; self.ap.brake_t = 0.0;
            }
            if !self.ap.brake { demand = 0.0; }
            else if (excess > 0.0 || rest > 0.0 || need > 0.14) && athr && !self.ap.retard { self.ap_out.power = Some(0.0); }
        } else { self.ap.brake = false; }
        let play = p.brake_play.unwrap_or(BRAKE_PLAY);
        if demand == 0.0 { self.ap.brake_set = m::min2(self.ap.brake_set, rest); }
        else { self.ap.brake_set = if demand == 1.0 { 1.0 } else { clamp(self.ap.brake_set, demand - play, demand + play) }; }
        self.ap.drag = if can_brake { move_toward(self.ap.drag, self.ap.brake_set, h * (if fighter || high { 0.65 } else { 0.2 })) } else { 0.0 };
        self.ap_set_mode();
        let _ = b;
    }

    /// `ap.frame(dt)`, once per frame when a route is attached: on a route approach flown by the autopilot the
    /// pilot-monitoring assist configures the aircraft when the pilot has not (gear at the glide-slope capture or inside
    /// 7.5 NM on the final legs; airliners also extend the flaps one detent at a time).
    pub(crate) fn ap_frame(&mut self, dt: f64) {
        if !self.autopilot.on || !self.autopilot.lnav || self.wow { return; }
        let Some(route) = self.route.as_ref() else { return; };
        if route.approach.is_none() || !(route.on_approach() || self.ap.phase != ApPhase::None) {
            let k = self.sys.flap_index;
            if self.ap.departure_flaps == 0.0 { return; }
            if k == 0.0 || k > self.ap.departure_flaps || k > self.s.takeoff_flap_index.unwrap_or(0.0) || self.air_time >= 180.0 {
                self.ap.departure_flaps = 0.0;
                return;
            }
            let min_speed = m::max2((if k == 1.0 { 205.0 } else { 190.0 }) * KT, crate::js::or(self.v_speeds.vls, 0.0) + 15.0 * KT);
            if !self.sys.gear_handle_down && self.agl > 150.0 && self.velocity.y > 0.0 &&
               self.sys.flap_pos == k && self.ias >= min_speed && self.autopilot.altitude > self.altitude && self.autopilot.speed >= min_speed {
                self.command(Action::FlapsUp);
                self.ap.departure_flaps = k - 1.0;
            }
            return;
        }
        self.ap.departure_flaps = 0.0;
        let (v, ias) = (self.v_speeds, self.ias);
        let on_gs = self.ap.phase == ApPhase::Gs || self.ap.phase == ApPhase::Land;
        let d_thr = if self.ap.app.is_some() {
            let mut g = Geo::default();
            approach_geometry(&self.ap.app_rw, self.pos.x, self.pos.z, &mut g);
            g.dist_threshold
        } else { f64::INFINITY };
        // high on the way in: the drag of the gear and the flaps early, as soon as the speed allows them
        let rw_a = self.route.as_ref().unwrap().approach.as_ref().unwrap().rw;
        let mut g_a = Geo::default();
        approach_geometry(&rw_a, self.pos.x, self.pos.z, &mut g_a);
        let d_a = g_a.dist_threshold;
        let high = d_a > 0.0 && d_a < 15.0 * NM && m::abs(g_a.lateral) < d_a * 0.5 && self.altitude - g_a.gs_alt > HIGH_APP &&
            m::abs(wrap180((self.ad.psi - rw_a.course) / DEG)) < 60.0;
        let v_gear = m::min2(crate::js::or(v.vle, f64::INFINITY), self.aps.vlo.unwrap_or(f64::INFINITY));
        if !self.sys.gear_handle_down && (on_gs || high || (self.ap.route_app && d_thr < 7.5 * NM)) && ias < v_gear - 5.0 * KT {
            self.command(Action::Gear);
        }
        self.ap.cfg_t -= dt;
        if self.fighter || self.ap.cfg_t > 0.0 || self.ap.phase == ApPhase::Flare { return; }
        let n = self.det.len();
        let k = self.sys.flap_index;
        let k_l = self.s.landing_flap_index.unwrap_or((n - 1) as f64);
        if k >= k_l { return; }
        let vfe_next = match self.det[(k + 1.0) as usize].vfe { Some(x) if crate::js::truthy(x) => x, _ => f64::INFINITY };
        let vls = crate::js::or(self.v_speeds.vls, 0.0);
        let want;
        if on_gs {
            want = true;
            if self.autopilot.speed > vfe_next - 8.0 * KT { self.autopilot.speed = m::max2(vfe_next - 8.0 * KT, vls + 5.0 * KT); }
        } else { want = high || self.autopilot.speed < vls + 12.0 * KT; }
        if want && self.ias < vfe_next - 4.0 * KT { self.command(Action::FlapsDown); self.ap.cfg_t = 4.0; }
    }
}
