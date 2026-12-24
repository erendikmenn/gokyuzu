//! src/flight/helicopter-afcs.js: UH-60M-style AFCS (SAS/FPS attitude hold + auto trim, turn coordination, heading
//! hold, hover / cruise / nav coupled modes, altitude hold on the collective). Line-for-line port; the JS `nav`
//! object (LNAV guidance) is an `Option<HNav>` so the route mode can be wired once LNAV is ported.
use crate::heli_aero::{wrap_pi, DEG, G};
use crate::jsmath as m;
use crate::util::{clamp, lerp, move_toward, smoothstep};
use alloc::vec::Vec;

mod k {
    use super::DEG;
    pub const PITCH_RATE: f64 = 20.0 * DEG;
    pub const ROLL_RATE: f64 = 38.0 * DEG;
    pub const YAW_RATE: f64 = 45.0 * DEG;
    pub const KTH: f64 = 1.8;
    pub const KQ: f64 = 5.0;
    pub const KITH: f64 = 1.0;
    pub const KPH: f64 = 2.5;
    pub const KP: f64 = 8.0;
    pub const KIPH: f64 = 1.5;
    pub const KPSI: f64 = 1.3;
    pub const KR: f64 = 4.0;
    pub const KIR: f64 = 0.8;
    pub const KBETA: f64 = 1.6;
    pub const KIBETA: f64 = 0.25;
    pub const KBETA_RATE: f64 = 0.8;
    pub const HDG_BANK: f64 = 1.6;
    pub const MAX_HDG_BANK: f64 = 6.0 * DEG;
    pub const HDG_TRIM_I: f64 = 0.12;
    pub const PITCH_LIMIT: f64 = 35.0 * DEG;
    pub const ROLL_LIMIT: f64 = 60.0 * DEG;
    pub const REF_LEAD: f64 = 10.0 * DEG;
    pub const HOVER_SPEED: f64 = 10.0;
    pub const HOVER_SPEED_LAT: f64 = 8.0;
    pub const KU: f64 = 0.55;
    pub const KUI: f64 = 0.08;
    pub const KX: f64 = 0.22;
    pub const MAX_ACCEL: f64 = 3.0;
    pub const ATT_SLEW: f64 = 8.0 * DEG;
    pub const KUA: f64 = 0.12;
    pub const KUIA: f64 = 0.02;
    pub const AUG_SLEW: f64 = 6.0 * DEG;
    pub const AUG_LOW: f64 = 5.0;
    pub const AUG_HIGH: f64 = 10.0;
    pub const AUG_DELAY: f64 = 0.5;
    pub const AUG_MAX_DEV: f64 = 4.0 * DEG;
    pub const LOW_SPEED_RATE: f64 = 0.55;
    pub const KVL: f64 = 0.45;
    pub const KVIL: f64 = 0.03;
    pub const LAT_LOW: f64 = 16.0;
    pub const LAT_HIGH: f64 = 22.0;
    pub const LAT_MAX_DEV: f64 = 12.0 * DEG;
    pub const LAT_SLEW: f64 = 10.0 * DEG;
    pub const LAT_DELAY: f64 = 0.15;
    pub const HOVER_ENGAGE: f64 = 40.0 * 0.514444;
    pub const NAV_BANK: f64 = 1.6;
    pub const NAV_BANK_MAX: f64 = 20.0 * DEG;
    pub const NAV_HOVER_K: f64 = 0.35;
    pub const NAV_HOVER_ACC: f64 = 0.55;
    pub const KV: f64 = 0.25;
    pub const KA: f64 = 0.8;
    pub const KVI: f64 = 0.015;
    pub const SPEED_SLEW: f64 = 8.0 * DEG;
    pub const SPEED_LOW: f64 = 8.0;
    pub const SPEED_HIGH: f64 = 14.0;
    pub const SETTLE_RATE: f64 = 5.0 * DEG;
    pub const KH: f64 = 0.35;
    pub const KVZ: f64 = 1.4;
    pub const KVZI: f64 = 0.45;
    pub const VZ_MAX_HOVER: f64 = 3.0;
    pub const VZ_MAX_CRUISE: f64 = 6.0;
    pub const BEEPER: f64 = 30.0;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HMode { None, Hover, Cruise, Nav }

#[derive(Clone, Copy, Debug)]
pub struct HAp { pub on: bool, pub mode: HMode, pub altitude: f64, pub heading: f64, pub speed: f64, pub radar: bool }

/// Trim / hover-trim record (`hoverTrim`, or the trim solver's state passed to reset).
#[derive(Clone, Copy, Debug)]
pub struct HTrim { pub c_lon: f64, pub c_lat: f64, pub c_ped: f64, pub theta: f64, pub phi: f64, pub collective: f64, pub speed: f64 }

/// LNAV guidance subset the AFCS reads (src/nav/lnav.js out).
#[derive(Clone, Copy, Debug)]
pub struct HNav { pub valid: bool, pub hover: bool, pub speed: f64, pub alt: f64, pub h_alt: f64, pub hx: f64, pub hz: f64, pub track_cmd: f64 }

/// Sensor struct built by helicopter.js (`this._sens`).
/// The speed the cruise hold captures and holds (helicopter-afcs.js holdSpeed): over the ground near the hover, through
/// the air from ~30 to 50 kt; = max(0, gs_f) without wind. Capture and feedback use the same number.
fn hold_speed(s: &HSens, b: f64) -> f64 { m::max2(0.0, s.gs_f + (s.u_air_f - s.gs_f) * b) }
/// Ground -> air blend for the present airspeed (helicopter-afcs.js holdBlend); frozen in u_b while the hold holds.
fn hold_blend(s: &HSens) -> f64 { hold_blend_at(s.v) }
/// The blend for a speed (helicopter-afcs.js holdBlendAt; the assisted landing's braking follows its command with it).
pub fn hold_blend_at(v: f64) -> f64 { smoothstep(15.0, 25.0, v) }

#[derive(Clone, Copy, Debug, Default)]
pub struct HSens {
    pub wow: f64, pub on_ground: bool, pub collective: f64, pub gs_f: f64, pub gs_r: f64, pub agl: f64, pub alt: f64,
    pub psi: f64, pub theta: f64, pub phi: f64, pub v: f64, pub vg: f64, pub u_air_f: f64, pub x: f64, pub z: f64, pub p: f64, pub q: f64, pub r: f64,
    pub beta: f64, pub bq: f64, pub bp: f64, pub br: f64, pub vz: f64, pub acol: f64, pub torque: f64, pub nr: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct HPilot { pub pitch: f64, pub roll: f64, pub yaw: f64, pub lever_delta: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct HCtl { pub c_lon: f64, pub c_lat: f64, pub c_ped: f64, pub collective: f64 }

#[derive(Clone, Debug)]
pub struct Afcs {
    pub enabled: bool,
    pub ap: HAp,
    pub hover_trim: HTrim,
    pub trim_pitch: Vec<f64>,
    pub nav: Option<HNav>,
    pub nav_hover: bool,
    /// the route's hover altitude (nav.hAlt) the guided hover took its height reference from (helicopter-afcs.js navAlt)
    pub nav_alt: f64,
    pub trim_lon: f64, pub trim_lat: f64, pub trim_ped: f64,
    pub th_ref: f64, pub ph_ref: f64, pub psi_ref: f64,
    pub yaw_captured: bool, pub hdg_captured: bool, pub hdg_ref: f64,
    pub col_i: f64,
    pub iu: f64, pub iv: f64, pub i_v: f64, pub iu_a: f64, pub iv_a: f64, pub iv_l: f64, pub rel_p: f64, pub rel_r: f64,
    pub v_hold: f64, pub settling: bool, pub u_dot: f64, pub u_prev: Option<f64>, pub u_b: Option<f64>,
    /// weather, airborne reset: blend / held speed / history from the first sample (helicopter-afcs.js seedHold)
    pub seed_hold: bool,
    /// cruise hold -> hover hold now (assisted landing braking in a wind)
    pub to_hover: bool,
    pub hover_augment: bool,
    pub pos_captured: bool, pub x_ref: f64, pub z_ref: f64,
    pub th_base: f64, pub ph_base: f64, pub ph_trim_f: f64, pub bank_by_pilot: bool,
    pub frozen_lon: f64, pub frozen_lat: f64, pub frozen_ped: f64,
}

impl Afcs {
    pub fn new() -> Afcs {
        let ht = HTrim { c_lon: 0.0, c_lat: 0.0, c_ped: 0.0, theta: 3.0 * DEG, phi: 0.0, collective: 0.6, speed: 0.0 };
        let mut a = Afcs {
            enabled: true,
            ap: HAp { on: false, mode: HMode::None, altitude: 0.0, heading: 0.0, speed: 0.0, radar: false },
            hover_trim: ht, trim_pitch: Vec::new(), nav: None, nav_hover: false, nav_alt: f64::NAN,
            trim_lon: 0.0, trim_lat: 0.0, trim_ped: 0.0, th_ref: 0.0, ph_ref: 0.0, psi_ref: 0.0,
            yaw_captured: true, hdg_captured: false, hdg_ref: 0.0, col_i: 0.0,
            iu: 0.0, iv: 0.0, i_v: 0.0, iu_a: 0.0, iv_a: 0.0, iv_l: 0.0, rel_p: 9.0, rel_r: 9.0,
            v_hold: 0.0, settling: false, u_dot: 0.0, u_prev: None, u_b: None, seed_hold: false, to_hover: false,
            hover_augment: true,
            pos_captured: false, x_ref: 0.0, z_ref: 0.0, th_base: 0.0, ph_base: 0.0, ph_trim_f: 0.0, bank_by_pilot: false,
            frozen_lon: 0.0, frozen_lat: 0.0, frozen_ped: 0.0,
        };
        a.reset(None, 0.0, false);
        a
    }

    /// Initialise references and integrators from a trim state (or the hover trim when `t` is None).
    pub fn reset(&mut self, t: Option<&HTrim>, psi: f64, seed: bool) {
        let h = match t { Some(t) => *t, None => self.hover_trim };
        self.trim_lon = h.c_lon; self.trim_lat = h.c_lat; self.trim_ped = h.c_ped;
        self.th_ref = h.theta; self.ph_ref = h.phi; self.psi_ref = psi;
        self.yaw_captured = true; self.hdg_captured = t.is_some();
        self.hdg_ref = psi;
        self.col_i = match t { Some(t) => t.collective, None => 0.0 };
        self.iu = 0.0; self.iv = 0.0; self.i_v = 0.0; self.iu_a = 0.0; self.iv_a = 0.0; self.iv_l = 0.0;
        self.rel_p = 9.0; self.rel_r = 9.0;
        // `t && t.speed ? t.speed : 0`
        self.v_hold = match t { Some(t) if !(t.speed == 0.0 || t.speed != t.speed) => t.speed, _ => 0.0 };
        self.settling = false; self.u_dot = 0.0; self.u_prev = None; self.u_b = None;
        self.seed_hold = seed; self.to_hover = false;
        self.pos_captured = false; self.x_ref = 0.0; self.z_ref = 0.0;
        self.th_base = h.theta; self.ph_base = h.phi;
        self.ph_trim_f = h.phi;
        self.bank_by_pilot = false;
        self.ap.on = false; self.ap.mode = HMode::None;
        self.frozen_lon = h.c_lon; self.frozen_lat = h.c_lat; self.frozen_ped = h.c_ped;
        self.nav_hover = false;
        self.nav_alt = f64::NAN;
    }

    #[inline]
    fn nav_valid(&self) -> bool { matches!(self.nav, Some(n) if n.valid) }

    pub fn engage(&mut self, s: &HSens) -> bool {
        if !self.enabled || s.wow > 0.3 { return false; }   // (SAS off: no hold to couple)
        self.ap.on = true;
        self.nav_hover = false;
        self.col_i = s.collective;
        self.ap.mode = if self.nav_valid() { HMode::Nav }
            else if m::hypot2(s.gs_f, s.gs_r) < k::HOVER_ENGAGE { HMode::Hover } else { HMode::Cruise };
        if self.ap.mode == HMode::Nav && self.nav.map_or(false, |n| n.hover) { self.engage2_hover(s); return true; }
        let ap = &mut self.ap;
        ap.radar = ap.mode == HMode::Hover && s.agl < 120.0;
        ap.altitude = if ap.radar { s.agl } else { s.alt };
        ap.heading = s.psi;
        let ub = hold_blend(s); ap.speed = hold_speed(s, ub);
        self.u_b = Some(ub);
        self.v_hold = ap.speed; self.settling = false;
        self.col_i = s.collective;
        self.th_base = if ap.mode == HMode::Hover { self.hover_trim.theta } else { s.theta };
        self.ph_base = if ap.mode == HMode::Hover { self.hover_trim.phi } else { s.phi };
        self.iu = 0.0; self.iv = 0.0; self.i_v = 0.0;
        self.pos_captured = false;
        self.hdg_ref = s.psi; self.hdg_captured = true;
        self.psi_ref = s.psi; self.yaw_captured = true;
        true
    }

    pub fn disengage(&mut self) { if self.ap.on { self.seed_hold = true; } self.ap.on = false; self.ap.mode = HMode::None; self.nav_hover = false; }

    pub fn engage_nav(&mut self, s: &HSens) -> bool {
        if !self.nav_valid() { return false; }
        if !self.ap.on { return self.engage(s); }
        self.nav_hover = false;
        if self.nav.map_or(false, |n| n.hover) { self.engage2_hover(s); return true; }
        self.to_nav(s);
        true
    }

    /// The engaged hold becomes route following (helicopter-afcs.js toNav).
    fn to_nav(&mut self, s: &HSens) {
        self.ap.mode = HMode::Nav; self.ap.radar = false; self.ap.altitude = s.alt;
        self.th_base = s.theta; self.ph_base = s.phi; self.iu = 0.0; self.iv = 0.0; self.i_v = 0.0; self.pos_captured = false;
        self.settling = false; let ub = hold_blend(s); self.u_b = Some(ub); self.v_hold = hold_speed(s, ub);
    }

    /// Guided hover's height reference from the route's hover altitude (helicopter-afcs.js hoverAlt).
    fn hover_alt(&mut self, s: &HSens, nav: &HNav) {
        let ground = s.alt - s.agl;
        let target = if m::is_finite(nav.h_alt) { nav.h_alt } else { s.alt };
        self.ap.radar = target - ground < 100.0;
        self.ap.altitude = if self.ap.radar { m::max2(target - ground, 1.0) } else { target };
        self.nav_alt = nav.h_alt;
    }

    pub fn engage2_hover(&mut self, s: &HSens) {
        let nav = match self.nav { Some(n) => n, None => return };
        self.ap.mode = HMode::Hover;
        self.nav_hover = true;
        self.hover_alt(s, &nav);
        self.th_base = self.hover_trim.theta; self.ph_base = self.hover_trim.phi; self.iu = 0.0; self.iv = 0.0;
        self.pos_captured = true; self.x_ref = nav.hx; self.z_ref = nav.hz;
        self.hdg_ref = s.psi; self.hdg_captured = true; self.psi_ref = s.psi; self.yaw_captured = true;
    }

    pub fn is_landing(&self) -> bool {
        let ap = &self.ap;
        ap.on && ap.mode == HMode::Hover && ap.radar && ap.altitude < 0.5
    }

    pub fn theta_trim(&self, u: f64) -> f64 {
        let tp = &self.trim_pitch;
        if tp.is_empty() { return self.hover_trim.theta; }
        if tp.len() < 2 { return f64::NAN; }   // JS: tp[1] undefined → NaN (unreachable: the table has 19 entries)
        let x = clamp(u / 5.0, 0.0, tp.len() as f64 - 1.001);
        let i = m::floor(x);
        let f = x - i;
        let i = i as usize;
        tp[i] + (tp[i + 1] - tp[i]) * f
    }

    /// `ap.mode = s.V < 9 ? 'hover' : 'cruise'` + the matching radar/altitude/speed captures (nav exits).
    fn nav_exit(&mut self, s: &HSens) {
        let ap = &mut self.ap;
        ap.mode = if m::hypot2(s.gs_f, s.gs_r) < 9.0 { HMode::Hover } else { HMode::Cruise };   // (horizontal, over the ground)
        ap.radar = ap.mode == HMode::Hover && s.agl < 120.0;
        ap.altitude = if ap.radar { s.agl } else { s.alt };
        let ub = hold_blend(s); ap.speed = hold_speed(s, ub);
        self.u_b = Some(ub);
        self.v_hold = ap.speed; self.hdg_captured = false;
    }

    pub fn update(&mut self, h: f64, pilot: &HPilot, s: &HSens, out: &mut HCtl) {
        let db = 0.005;
        let sp = if m::abs(pilot.pitch) > db { pilot.pitch } else { 0.0 };
        let sr = if m::abs(pilot.roll) > db { pilot.roll } else { 0.0 };
        let sy = if m::abs(pilot.yaw) > db { pilot.yaw } else { 0.0 };
        // JS truthiness of the dead-banded axes (NaN never passes `> db`, so only 0 is falsy)
        let (bsp, bsr, bsy) = (sp != 0.0, sr != 0.0, sy != 0.0);
        out.collective = f64::NAN;

        if !self.enabled {
            out.c_lon = clamp(self.frozen_lon - 0.5 * pilot.pitch, -1.0, 1.0);
            out.c_lat = clamp(self.frozen_lat + 0.5 * pilot.roll, -1.0, 1.0);
            out.c_ped = clamp(self.frozen_ped + 0.6 * pilot.yaw, -1.0, 1.0);
            return;
        }

        if self.ap.on && s.wow > 0.5 && !(self.is_landing() && s.collective > 0.02) { self.disengage(); }
        // guided hover and the route edited meanwhile (helicopter-afcs.js): the moved point / its altitude, a point
        // beyond it → nav again below 11 m/s, the route gone → plain hover hold here
        if self.ap.on && self.ap.mode == HMode::Hover && self.nav_hover && !bsp && !bsr {
            match self.nav {
                Some(nav) if nav.valid => {
                    if nav.hover {
                        if nav.hx != self.x_ref || nav.hz != self.z_ref { self.x_ref = nav.hx; self.z_ref = nav.hz; self.pos_captured = true; }
                        let (a, b) = (nav.h_alt, self.nav_alt);
                        if !(a == b || (a.is_nan() && b.is_nan())) { self.hover_alt(s, &nav); }
                    } else if m::hypot2(s.gs_f, s.gs_r) < 11.0 { self.nav_hover = false; self.to_nav(s); }
                }
                _ => { self.nav_hover = false; self.pos_captured = false; }
            }
        }
        if self.ap.on && self.ap.mode == HMode::Hover && !self.ap.radar && s.agl < 100.0 {
            self.ap.altitude -= s.alt - s.agl; self.ap.radar = true;
        }
        if self.ap.on && self.ap.mode == HMode::Nav {
            if bsp || bsr {
                self.nav_exit(s);
                self.pos_captured = false;
                if self.ap.mode == HMode::Hover {
                    self.th_base = self.hover_trim.theta; self.ph_base = self.hover_trim.phi; self.iu = 0.0; self.iv = 0.0;
                }
            } else if !self.nav_valid() {
                self.nav_exit(s);
                if self.ap.mode == HMode::Hover {   // (as on a takeover)
                    self.th_base = self.hover_trim.theta; self.ph_base = self.hover_trim.phi; self.iu = 0.0; self.iv = 0.0;
                    self.pos_captured = false;
                }
            } else {
                let nav = self.nav.unwrap();
                if nav.hover { self.engage2_hover(s); }
                else {
                    self.ap.speed = nav.speed;
                    if m::is_finite(nav.alt) { self.ap.altitude = nav.alt; }
                }
            }
        }
        if self.nav_hover && (bsp || bsr || !self.ap.on || self.ap.mode != HMode::Hover) { self.nav_hover = false; }
        // slowed down through the air and over the ground (= v without wind)
        if self.ap.on && self.ap.mode == HMode::Cruise && (m::hypot2(s.gs_f, s.gs_r) < 9.0 || self.to_hover) {
            self.ap.mode = HMode::Hover; self.ap.radar = s.agl < 120.0;
            self.ap.altitude = if self.ap.radar { s.agl } else { s.alt };
            self.th_base = self.hover_trim.theta; self.ph_base = self.hover_trim.phi; self.iu = 0.0; self.iv = 0.0;
            self.pos_captured = false;
        }
        self.to_hover = false;

        // ---------------- ground (weight on wheels): loops frozen at the hover trim ----------------
        let wow = s.wow;
        if wow > 0.5 {
            let ht = self.hover_trim;
            self.trim_lon = ht.c_lon; self.trim_lat = ht.c_lat;
            self.trim_ped = ht.c_ped * clamp(s.collective / m::max2(ht.collective, 0.2), 0.0, 1.3);
            self.th_ref = ht.theta; self.ph_ref = ht.phi;
            self.psi_ref = s.psi; self.yaw_captured = true; self.hdg_ref = s.psi; self.hdg_captured = true;
            self.frozen_lon = self.trim_lon; self.frozen_lat = self.trim_lat; self.frozen_ped = self.trim_ped;
        }

        // weather: ground speed near the hover, airspeed from ≈ 30…50 kt (= gs_f without wind)
        if self.seed_hold {
            self.seed_hold = false;
            if !self.ap.on { let ub = hold_blend(s); self.u_b = Some(ub); self.v_hold = hold_speed(s, ub); self.u_prev = Some(self.v_hold); self.settling = false; }
        }
        // frozen while hands-off; route following: through the air from the hover on (= gs_f without wind)
        if self.ap.on && self.ap.mode == HMode::Nav { self.u_b = Some(1.0); }
        else if sp != 0.0 || self.settling || self.u_b.is_none() { self.u_b = Some(hold_blend(s)); }
        let uh = hold_speed(s, self.u_b.unwrap());
        let u_prev = match self.u_prev { Some(v) => v, None => uh };
        self.u_dot += ((uh - u_prev) / m::max2(h, 1e-4) - self.u_dot) * m::min2(1.0, h / 0.4);
        self.u_prev = Some(uh);
        let w_f = smoothstep(15.0, 28.0, s.v);
        let holds_hdg = w_f > 0.5 || (self.ap.on && self.ap.mode == HMode::Cruise);   // (see helicopter-afcs.js)
        let gs = m::hypot2(s.gs_f, s.gs_r);
        let w_aug = if self.hover_augment && wow < 0.5 { 1.0 - smoothstep(k::AUG_LOW, k::AUG_HIGH, gs) } else { 0.0 };
        let rate_scale = lerp(k::LOW_SPEED_RATE, 1.0, w_f);
        self.rel_p = if bsp { 0.0 } else { self.rel_p + h };
        self.rel_r = if bsr { 0.0 } else { self.rel_r + h };
        let aug_p = w_aug * smoothstep(0.0, k::AUG_DELAY, self.rel_p);
        let uh_l = m::max2(0.0, s.gs_f);
        let w_lat = if self.hover_augment && wow < 0.5 {
            (1.0 - smoothstep(k::LAT_LOW, k::LAT_HIGH, uh_l)) * smoothstep(0.0, k::LAT_DELAY, self.rel_r)
        } else { 0.0 };
        let sth = m::sin(s.theta);
        let cth = m::cos(s.theta);
        let sph = m::sin(s.phi);
        let cph = m::cos(s.phi);
        let mut th_dot_ff = 0.0;
        let mut ph_dot_ff = 0.0;

        // ---------------- pitch & roll references ----------------
        if self.ap.on && self.ap.mode == HMode::Hover {
            let mut uc = -sp * k::HOVER_SPEED;
            let mut vc = sr * k::HOVER_SPEED_LAT;
            if !bsp && !bsr {
                if !self.pos_captured && m::hypot2(s.gs_f, s.gs_r) < 1.0 { self.pos_captured = true; self.x_ref = s.x; self.z_ref = s.z; }
                if self.pos_captured && self.nav_hover {
                    let dx = self.x_ref - s.x;
                    let dz = self.z_ref - s.z;
                    let d = m::hypot2(dx, dz);
                    let v = m::min2(m::min2(k::HOVER_SPEED, m::sqrt(2.0 * k::NAV_HOVER_ACC * d)), k::NAV_HOVER_K * d);
                    let ex = if d > 0.01 { (dx / d) * v } else { 0.0 };
                    let ez = if d > 0.01 { (dz / d) * v } else { 0.0 };
                    let sps = m::sin(s.psi);
                    let cps = m::cos(s.psi);
                    uc += ex * sps - ez * cps;
                    vc += ex * cps + ez * sps;
                } else if self.pos_captured {
                    let dx = self.x_ref - s.x;
                    let dz = self.z_ref - s.z;
                    let sps = m::sin(s.psi);
                    let cps = m::cos(s.psi);
                    uc += clamp(k::KX * (dx * sps - dz * cps), -2.0, 2.0);
                    vc += clamp(k::KX * (dx * cps + dz * sps), -2.0, 2.0);
                }
            } else { self.pos_captured = false; }
            if self.nav_hover {
                uc = clamp(uc, -k::HOVER_SPEED, k::HOVER_SPEED);
                vc = clamp(vc, -k::HOVER_SPEED_LAT, k::HOVER_SPEED_LAT);
            }
            let eu = uc - s.gs_f;
            let ev = vc - s.gs_r;
            if m::abs(eu) < 2.0 { self.iu = clamp(self.iu + k::KUI * eu * h, -2.0, 2.0); }
            if m::abs(ev) < 2.0 { self.iv = clamp(self.iv + k::KUI * ev * h, -2.0, 2.0); }
            let a_f = clamp(k::KU * eu + self.iu, -k::MAX_ACCEL, k::MAX_ACCEL);
            let a_r = clamp(k::KU * ev + self.iv, -k::MAX_ACCEL, k::MAX_ACCEL);
            self.th_ref = move_toward(self.th_ref, clamp(self.th_base - a_f / G, -25.0 * DEG, 25.0 * DEG), k::ATT_SLEW * h);
            self.ph_ref = move_toward(self.ph_ref, clamp(self.ph_base + a_r / G, -25.0 * DEG, 25.0 * DEG), k::ATT_SLEW * h);
        } else {
            let w_s = smoothstep(k::SPEED_LOW, k::SPEED_HIGH, uh);
            if bsp {
                self.iu_a = 0.0; self.i_v = 0.0;
                th_dot_ff = sp * k::PITCH_RATE * rate_scale;
                self.th_ref += th_dot_ff * h;
                self.v_hold = uh; self.settling = true;
                if self.ap.on { self.ap.speed = uh; }
            } else if self.settling {
                let tt = self.theta_trim(uh);
                self.th_ref = move_toward(self.th_ref, tt, k::SETTLE_RATE * h);
                self.v_hold = uh;
                if self.ap.on { self.ap.speed = uh; }
                if m::abs(self.th_ref - tt) < 1.0 * DEG { self.settling = false; }
            } else {
                if aug_p > 0.0 && !self.ap.on && w_s < 1.0 {
                    let eu = -s.gs_f;
                    if m::abs(eu) < 1.0 { self.iu_a = clamp(self.iu_a + k::KUIA * eu * h, -1.0, 1.0); }
                    let a_f = clamp(k::KUA * eu + self.iu_a, -2.0, 2.0);
                    let ht = self.hover_trim.theta;
                    let target = clamp(ht - a_f / G, ht - k::AUG_MAX_DEV, ht + k::AUG_MAX_DEV);
                    let w = aug_p * (1.0 - w_s);
                    self.th_ref = move_toward(self.th_ref, lerp(self.th_ref, target, w), k::AUG_SLEW * w * h);
                }
                let w_sp = if self.ap.on && self.ap.mode == HMode::Nav { 1.0 } else { w_s };
                if w_sp > 0.0 && (!self.ap.on || self.ap.mode == HMode::Cruise || self.ap.mode == HMode::Nav) {
                    let v_ref = if self.ap.on { self.ap.speed } else { self.v_hold };
                    let e_v = uh - v_ref;
                    if m::abs(e_v) < 3.0 { self.i_v = clamp(self.i_v + k::KVI * e_v * h, -0.12, 0.12); }
                    let lim = if self.ap.mode == HMode::Nav { 1.5 } else { 2.5 };
                    let a_des = clamp(-k::KV * e_v - k::KA * self.u_dot, -lim, lim);
                    let target = clamp(self.theta_trim(uh) - a_des / G + self.i_v, -25.0 * DEG, 20.0 * DEG);
                    self.th_ref = move_toward(self.th_ref, lerp(self.th_ref, target, w_sp), k::SPEED_SLEW * w_sp * h);
                }
            }
            // roll
            if bsr {
                self.iv_a = 0.0; self.iv_l = 0.0; self.bank_by_pilot = true;
                ph_dot_ff = sr * k::ROLL_RATE * rate_scale;
                self.ph_ref += ph_dot_ff * h;
                self.hdg_captured = false;
            } else if w_lat > 0.0 && !self.ap.on {
                let ev = -s.gs_r;
                if m::abs(ev) < 1.0 { self.iv_l = clamp(self.iv_l + k::KVIL * ev * h, -1.0, 1.0); }
                let a_r = clamp(k::KVL * ev + self.iv_l, -3.0, 3.0);
                let hp = self.hover_trim.phi;
                let target = clamp(hp + a_r / G, hp - k::LAT_MAX_DEV, hp + k::LAT_MAX_DEV);
                self.ph_ref = move_toward(self.ph_ref, lerp(self.ph_ref, target, w_lat), k::LAT_SLEW * w_lat * h);
                if w_lat > 0.5 { self.bank_by_pilot = false; }
            } else if self.ap.on && self.ap.mode == HMode::Nav && self.nav_valid() {
                let nav = self.nav.unwrap();
                let gs_h = m::hypot2(s.gs_f, s.gs_r);
                let drift = if gs_h > 8.0 { m::atan2(s.gs_r, s.gs_f) } else { 0.0 };
                let eh = wrap_pi(nav.track_cmd - drift - s.psi);
                let target = self.ph_trim_f * w_f + clamp(k::NAV_BANK * eh, -k::NAV_BANK_MAX, k::NAV_BANK_MAX) * m::max2(w_f, 0.3);
                self.ph_ref = move_toward(self.ph_ref, target, 10.0 * DEG * h);
                self.hdg_ref = s.psi; self.hdg_captured = true; self.bank_by_pilot = false;
                self.ap.heading = nav.track_cmd;
            } else if holds_hdg && (m::abs(self.ph_ref - self.ph_trim_f) < 5.0 * DEG || !self.bank_by_pilot || self.ap.on) {
                let psi_dot = m::abs(s.r);
                if !self.hdg_captured && psi_dot < 2.0 * DEG && m::abs(s.phi - self.ph_trim_f) < 6.0 * DEG {
                    self.hdg_captured = true; self.hdg_ref = s.psi;
                    if self.ap.on { self.ap.heading = s.psi; }
                }
                let mut target = self.ph_trim_f;
                if self.hdg_captured {
                    self.bank_by_pilot = false;   // levelled: from here on the bank is the hold's own (see helicopter-afcs.js)
                    let eh = wrap_pi(self.hdg_ref - s.psi);
                    if m::abs(eh) < 6.0 * DEG { self.ph_trim_f = clamp(self.ph_trim_f + k::HDG_TRIM_I * eh * h * w_f, -12.0 * DEG, 12.0 * DEG); }   // (see helicopter-afcs.js)
                    target += clamp(k::HDG_BANK * eh, -k::MAX_HDG_BANK, k::MAX_HDG_BANK);
                }
                self.ph_ref = move_toward(self.ph_ref, target, 10.0 * DEG * h);
            }
        }
        self.th_ref = clamp(self.th_ref, m::max2(-k::PITCH_LIMIT, s.theta - k::REF_LEAD), m::min2(k::PITCH_LIMIT, s.theta + k::REF_LEAD));
        self.ph_ref = clamp(self.ph_ref, m::max2(-k::ROLL_LIMIT, s.phi - k::REF_LEAD), m::min2(k::ROLL_LIMIT, s.phi + k::REF_LEAD));

        // ---------------- yaw ----------------
        let w_b = if self.ap.on && self.ap.mode == HMode::Hover { 0.0 } else { smoothstep(8.0, 12.0, m::min2(s.v, s.vg)) };   // ground speed (= v without wind)
        let psi_dot_h;
        if bsy {
            psi_dot_h = sy * k::YAW_RATE; self.psi_ref = s.psi; self.yaw_captured = false;
            self.hdg_ref = s.psi; if w_f <= 0.5 { self.hdg_captured = false; }   // (see helicopter-afcs.js)
        }
        else if w_b > 0.05 || w_f > 0.95 { psi_dot_h = 0.0; self.psi_ref = s.psi; self.yaw_captured = true; }
        else if !self.yaw_captured {
            psi_dot_h = 0.0;
            if m::abs(s.r) < 3.0 * DEG { self.yaw_captured = true; self.psi_ref = s.psi; }
        } else { psi_dot_h = k::KPSI * wrap_pi(self.psi_ref - s.psi); }
        let psi_dot_turn = (G * m::tan(clamp(s.phi - self.ph_trim_f * w_f, -1.2, 1.2))) / m::max2(s.v, 15.0) + sy * 12.0 * DEG;
        let psi_dot = lerp(psi_dot_h, psi_dot_turn, w_f) + if bsy { 0.0 } else { w_b * k::KBETA_RATE * clamp(s.beta, -0.6, 0.6) };
        let w_y = w_b;

        // ---------------- Euler-rate → body-rate commands and rate loops ----------------
        let eth = self.th_ref - s.theta;
        let eph = self.ph_ref - s.phi;
        let th_dot = k::KTH * eth + th_dot_ff;
        let ph_dot = k::KPH * eph + ph_dot_ff;
        let pc = ph_dot - psi_dot * sth;
        let qc = th_dot * cph + psi_dot * sph * cth;
        let rc = -th_dot * sph + psi_dot * cph * cth;
        let qdd = k::KQ * (qc - s.q);
        let pdd = k::KP * (pc - s.p);
        let mut rdd = k::KR * (rc - s.r);
        let beta_fb = if bsy { 0.0 } else { w_y * k::KBETA * clamp(s.beta, -0.5, 0.5) };
        rdd += beta_fb;

        let bq = m::max2(s.bq, 0.3);
        let bp = m::max2(s.bp, 1.0);
        let br = m::max2(s.br, 0.3);
        let mut c_lon = self.trim_lon - qdd / bq;
        let mut c_lat = self.trim_lat + pdd / bp;
        let mut c_ped = self.trim_ped + rdd / br;

        let air = 1.0 - clamp(wow * 2.0, 0.0, 1.0);
        if air > 0.0 {
            let d_lon = (-k::KQ * k::KITH * eth / bq) * h * air;
            if !((c_lon >= 1.0 && d_lon > 0.0) || (c_lon <= -1.0 && d_lon < 0.0)) { self.trim_lon = clamp(self.trim_lon + d_lon, -1.0, 1.0); }
            let d_lat = (k::KP * k::KIPH * eph / bp) * h * air;
            if !((c_lat >= 1.0 && d_lat > 0.0) || (c_lat <= -1.0 && d_lat < 0.0)) { self.trim_lat = clamp(self.trim_lat + d_lat, -1.0, 1.0); }
            let d_ped = ((k::KR * k::KIR * (rc - s.r) + if bsy { 0.0 } else { w_y * k::KIBETA * s.beta * 4.0 }) / br) * h * air;
            if !((c_ped >= 1.0 && d_ped > 0.0) || (c_ped <= -1.0 && d_ped < 0.0)) { self.trim_ped = clamp(self.trim_ped + d_ped, -1.0, 1.0); }
        }

        if wow > 0.0 {
            let g_lon = self.trim_lon - pilot.pitch * 0.45;
            let g_lat = self.trim_lat + pilot.roll * 0.45;
            let g_ped = self.trim_ped + clamp((k::KR * (sy * 20.0 * DEG - s.r)) / br, -0.6, 0.6);
            c_lon = lerp(c_lon, g_lon, wow); c_lat = lerp(c_lat, g_lat, wow); c_ped = lerp(c_ped, g_ped, wow);
        }
        out.c_lon = clamp(c_lon, -1.0, 1.0);
        out.c_lat = clamp(c_lat, -1.0, 1.0);
        out.c_ped = clamp(c_ped, -1.0, 1.0);

        // ---------------- collective: altitude hold when coupled ----------------
        if self.ap.on {
            self.ap.altitude += pilot.lever_delta * k::BEEPER;
            if self.ap.radar { self.ap.altitude = m::max2(self.ap.altitude, -1.0); }
            let hm = if self.ap.radar { s.agl } else { s.alt };
            let vz_max = if self.ap.mode == HMode::Hover { k::VZ_MAX_HOVER } else { k::VZ_MAX_CRUISE };
            let mut vzc = clamp(k::KH * (self.ap.altitude - hm), -vz_max, vz_max);
            let landing = self.is_landing();
            if landing { vzc = -clamp(0.6 + 0.3 * m::max2(s.agl, 0.0), 0.6, vz_max); }
            vzc = m::max2(vzc, -(0.6 + 0.3 * m::max2(s.agl, 0.0)));
            let e = vzc - s.vz;
            let a = m::max2(s.acol, 3.0);
            let mut d_i = (k::KVZI * e / a) * h;
            let mut col = self.col_i + (k::KVZ * e) / a;
            if landing && (s.wow > 0.0 || s.on_ground) { d_i = -0.35 * h; col = m::min2(col, self.col_i + d_i); }
            if (s.torque > 1.0 || s.nr < 0.97) && col > s.collective { col = s.collective; if d_i > 0.0 { d_i = 0.0; } }
            self.col_i = clamp(self.col_i + d_i, 0.0, 1.0);
            out.collective = clamp(col, 0.0, 1.0);
            if self.ap.mode != HMode::Nav {
                self.ap.heading = if self.hdg_captured && holds_hdg { self.hdg_ref } else { self.psi_ref };
            }
        }
    }
}

impl Default for Afcs { fn default() -> Self { Afcs::new() } }
