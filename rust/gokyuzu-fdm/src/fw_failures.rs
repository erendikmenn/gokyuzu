//! src/flight/fixedwing-failures.js: what each failure does on each fixed-wing type (effects in `FixedWing::fx`), plus
//! the failures.js model hooks for the fixed wing.
use crate::events::{Ev, Warn};
use crate::failures::{self as fl, FailCause, FailInfo, FailInput, FailModel, FailOpts, FailureManager, Kind, Phase, Rng, Which};
use crate::fixedwing::{Action, FixedWing, StructKind, WheelKind};
use crate::jsmath as m;
use crate::util::{clamp, move_toward, FT, KT};
use alloc::vec::Vec;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum FxLaw { #[default] Normal, Alternate, Direct, Manual, Degraded }

/// `m.fx` (createFx). `gear_path_prev` is the JS `fx.gearPathPrev` (undefined at first = false).
#[derive(Clone, Copy, Debug)]
pub struct Fx {
    pub any: bool, pub law: FxLaw, pub pitch_auth: f64, pub roll_auth: f64, pub rate_scale: f64, pub assist_scale: f64,
    pub pedal_direct: bool, pub yaw_auth: f64, pub thrust_yaw_comp: bool, pub trim_frozen: bool, pub trim_rate: f64,
    pub flap_rate: f64, pub flap_max: f64, pub gear_path: bool, pub gear_normal: bool, pub gear_no_retract: bool,
    pub skid: bool, pub speedbrake_scale: f64, pub ground_spoiler_scale: f64, pub brake_scale: f64, pub steer: bool,
    pub reverser: bool, pub autobrake: bool, pub ap_avail: bool, pub tvc: bool, pub stall_warn: bool,
    pub gear_path_prev: bool,
}
impl Fx {
    pub fn neutral() -> Fx {
        Fx { any: false, law: FxLaw::Normal, pitch_auth: 1.0, roll_auth: 1.0, rate_scale: 1.0, assist_scale: 1.0,
            pedal_direct: false, yaw_auth: 0.35, thrust_yaw_comp: false, trim_frozen: false, trim_rate: 1.0, flap_rate: 1.0,
            flap_max: 99.0, gear_path: false, gear_normal: true, gear_no_retract: false, skid: false, speedbrake_scale: 1.0,
            ground_spoiler_scale: 1.0, brake_scale: 1.0, steer: true, reverser: true, autobrake: true, ap_avail: true,
            tvc: true, stall_warn: false, gear_path_prev: false }
    }
    /// Object.assign(fx, neutral): everything but gear_path_prev.
    pub(crate) fn assign_neutral(&mut self) { let p = self.gear_path_prev; *self = Fx::neutral(); self.gear_path_prev = p; }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hyd { Airbus, Boeing, Fighter, Fighter2 }

#[derive(Clone, Copy, Debug)]
pub enum Relight { Windmill { windmill_kt: f64, max_alt: f64, starter_alt: f64, starter_kt: f64 }, Bands(&'static [(f64, f64, f64)]) }

#[derive(Clone, Copy, Debug)]
pub struct TypeData {
    pub arm: f64, pub inlet: f64, pub wm_cd: f64, pub wm_n1: (f64, f64), pub hyd: Hyd, pub yaw_damper: f64,
    pub relight: Relight, pub relight_time: f64, pub apu: Option<(f64, f64)>, pub rat: Option<(f64, f64)>,
    pub epu_fuel: Option<f64>, pub gear_alt: f64, pub extinguisher: bool, pub fire_out: f64, pub alt_flaps_max: Option<&'static str>,
    pub glide_kt: f64,
}

const F16_BANDS: [(f64, f64, f64); 2] = [(20000.0 * FT, 170.0, 400.0), (30000.0 * FT, 250.0, 400.0)];
const F22_BANDS: [(f64, f64, f64); 1] = [(30000.0 * FT, 200.0, 450.0)];

pub const A320: TypeData = TypeData { arm: 5.75, inlet: 3.08, wm_cd: 0.26, wm_n1: (0.35, 0.3), hyd: Hyd::Airbus, yaw_damper: 0.25,
    relight: Relight::Windmill { windmill_kt: 260.0, max_alt: 27000.0 * FT, starter_alt: 20000.0 * FT, starter_kt: 150.0 }, relight_time: 45.0,
    apu: Some((25000.0 * FT, 50.0)), rat: Some((100.0, 6.0)), epu_fuel: None, gear_alt: 30.0, extinguisher: true, fire_out: 4.0,
    alt_flaps_max: None, glide_kt: 0.0 };
pub const B737: TypeData = TypeData { arm: 4.9, inlet: 1.89, wm_cd: 0.26, wm_n1: (0.35, 0.3), hyd: Hyd::Boeing, yaw_damper: 0.1,
    relight: Relight::Windmill { windmill_kt: 250.0, max_alt: 27000.0 * FT, starter_alt: 17000.0 * FT, starter_kt: 150.0 }, relight_time: 45.0,
    apu: Some((25000.0 * FT, 50.0)), rat: None, epu_fuel: None, gear_alt: 20.0, extinguisher: true, fire_out: 4.0,
    alt_flaps_max: Some("15"), glide_kt: 0.0 };
pub const F16: TypeData = TypeData { arm: 0.0, inlet: 0.55, wm_cd: 0.3, wm_n1: (0.5, 0.4), hyd: Hyd::Fighter, yaw_damper: 0.0,
    relight: Relight::Bands(&F16_BANDS), relight_time: 25.0, apu: None, rat: None, epu_fuel: Some(600.0), gear_alt: 10.0,
    extinguisher: false, fire_out: 10.0, alt_flaps_max: None, glide_kt: 200.0 };
pub const F22: TypeData = TypeData { arm: 0.7, inlet: 0.8, wm_cd: 0.3, wm_n1: (0.5, 0.4), hyd: Hyd::Fighter2, yaw_damper: 0.0,
    relight: Relight::Bands(&F22_BANDS), relight_time: 25.0, apu: None, rat: None, epu_fuel: Some(f64::INFINITY), gear_alt: 12.0,
    extinguisher: true, fire_out: 5.0, alt_flaps_max: None, glide_kt: 220.0 };

impl Hyd {
    /// T.hydSystems, T.hydDefault (as a mask over hydSystems)
    pub fn systems(self) -> &'static [u8] { match self { Hyd::Airbus => b"GYB", _ => b"AB" } }
    pub(crate) fn default_mask(self) -> u8 { match self { Hyd::Airbus => 0b011, Hyd::Boeing => 0b11, _ => 0b10 } }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Src { #[default] None, Engine, EngineAll }

#[derive(Clone, Copy, Debug, Default)]
pub struct EngFail {
    pub out: bool, pub src: Src, pub cause: FailCause, pub restartable: bool, pub relight: f64, pub fire: bool,
    pub fire_t: f64, pub delay: f64, pub handle: bool, pub ext_t: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Apu { #[default] Off, Start, On }

/// failInfo readout
#[derive(Clone, Copy, Debug, Default)]
pub struct FailInfoOut {
    pub fire_unhandled: bool, pub fire_index: i32, pub restartable: bool, pub relighting: bool, pub gear_alt: bool,
    pub gear_alt_ok: bool, pub apu_avail: bool, pub glide_kt: f64,
}

/// The closure state of createFixedWingFailures (E, S, info) and the public readouts it owns.
#[derive(Clone, Debug)]
pub struct FwFailState {
    pub t: TypeData,
    pub n: usize,
    pub e: Vec<EngFail>,
    /// S.leak as a mask over hydSystems
    pub leak: u8,
    pub apu: Apu, pub apu_t: f64, pub rat: bool, pub rat_t: f64, pub rat_on: bool, pub epu: bool, pub epu_fuel: f64,
    pub gear: Option<FailOpts>, pub gear_alt: bool, pub gear_alt_pos: f64, pub gear_n: f64, pub unsafe_t: f64,
    /// hydraulics readout: G Y B (airbus) or A B (others) in hydSystems order
    pub h: [bool; 3],
    /// the last engine running down on the ground: s left of its pumps, its index (fixedwing-failures.js S.down)
    pub down: f64, pub down_i: usize,
    pub busy: bool,
    pub info: FailInfoOut,
    pub control_law: FxLaw,
    pub flap_alt_max: f64,
    pub airliner: bool,
    pub fighter_cat: bool,
    pub n1_idle: f64,
}

/// s: hydraulics and generator of the last engine, stopped on the ground
const RUN_DOWN: f64 = 2.0;

impl Default for FwFailState {
    fn default() -> Self {
        FwFailState { t: B737, n: 1, e: Vec::new(), leak: 0, apu: Apu::Off, apu_t: 0.0, rat: false, rat_t: 0.0, rat_on: false,
            epu: false, epu_fuel: 0.0, gear: None, gear_alt: false, gear_alt_pos: 0.0, gear_n: 1.0, unsafe_t: 0.0, h: [true; 3],
            down: 0.0, down_i: 0, busy: false, info: FailInfoOut::default(), control_law: FxLaw::Normal, flap_alt_max: 99.0, airliner: false,
            fighter_cat: false, n1_idle: 0.2 }
    }
}

fn type_data(spec: &crate::json::Json) -> TypeData {
    match spec.s("id") {
        Some("a320neo") => A320, Some("b737") => B737, Some("f16") => F16, Some("f22") => F22,
        _ => {
            if spec.s("category") == Some("fighter") {
                let n = spec.f("engines").filter(|x| crate::js::truthy(*x)).unwrap_or(1.0);
                TypeData { arm: if n > 1.0 { 0.7 } else { 0.0 }, ..F16 }
            } else {
                TypeData { arm: spec.get("structure").get("nacelle").f_or("x", 5.0), ..B737 }
            }
        }
    }
}

/// Parse a hydraulic systems string like the JS: upper case, split on /[+,\s]+/, every name in hydSystems.
fn parse_systems(s: &str, sys: &[u8]) -> Option<u8> {
    let mut mask = 0u8; let mut any = false;
    for part in s.split(|c: char| c == '+' || c == ',' || c.is_whitespace()) {
        if part.is_empty() { continue; }
        any = true;
        let up: Vec<u8> = part.bytes().map(|c| c.to_ascii_uppercase()).collect();
        if up.len() != 1 { return None; }
        let i = sys.iter().position(|&c| c == up[0])?;
        mask |= 1 << i;
    }
    if any { Some(mask) } else { None }
}

impl FixedWing {
    pub(crate) fn run(&self, i: usize) -> bool { i < self.fl.n && (!self.fl.e[i].out || self.fl.down > 0.0 && i == self.fl.down_i) }
    pub(crate) fn all_out(&self) -> bool { self.fl.e.iter().all(|e| e.out) }
    pub(crate) fn any_out(&self) -> bool { self.fl.e.iter().any(|e| e.out) }
    pub(crate) fn nose_failed(&self) -> bool { self.wheels.iter().any(|w| w.gear_fail && w.kind != WheelKind::Main) }
    pub(crate) fn main_failed(&self) -> bool { self.wheels.iter().any(|w| w.gear_fail && w.kind == WheelKind::Main) }

    pub fn fl_init(&mut self) {
        let spec = &self.spec_json;
        let t = type_data(spec);
        let n = match spec.f("engines") { Some(x) if crate::js::truthy(x) => x as usize, _ => 1 };
        for i in 0..n { self.pp.engines[i].arm = if n > 1 { if i == 0 { -t.arm } else { t.arm } } else { 0.0 }; }
        self.pp.windmill.area = t.inlet; self.pp.windmill.cd = t.wm_cd; self.pp.windmill.n1k = t.wm_n1.0; self.pp.windmill.n1max = t.wm_n1.1;
        let flap_alt_max = match t.alt_flaps_max {
            Some(lbl) => spec.get("flapDetents").as_arr().iter().position(|d| d.s("label") == Some(lbl)).map_or(99.0, |i| i as f64),
            None => 99.0,
        };
        self.fl = FwFailState {
            t, n, e: (0..n).map(|_| EngFail { delay: 30.0, ..Default::default() }).collect(),
            epu_fuel: t.epu_fuel.unwrap_or(0.0), flap_alt_max,
            airliner: spec.s("category") == Some("airliner"), fighter_cat: spec.s("category") == Some("fighter"),
            n1_idle: spec.get("engine").f_or("n1Idle", 0.2),
            info: FailInfoOut { fire_index: -1, gear_alt_ok: true, apu_avail: t.apu.is_some(), glide_kt: t.glide_kt, ..Default::default() },
            ..Default::default()
        };
        self.fx = Fx::neutral();
        self.recompute();
    }

    pub(crate) fn engine_out(&mut self, i: usize, src: Src, cause: FailCause, restartable: bool) {
        let e = &mut self.fl.e[i];
        let ran = !e.out;
        e.out = true; e.src = src; e.cause = cause; e.restartable = restartable; e.relight = 0.0;
        let p = &mut self.pp.engines[i];
        p.out = true; p.failed = true; p.start_n1 = -1.0; p.xs = -1.0;
        self.pp.refresh();
        if ran && self.all_out() && (self.wow || self.on_ground) { self.fl.down = RUN_DOWN; self.fl.down_i = i; }
    }
    pub(crate) fn engine_in(&mut self, i: usize, spool_from_idle: bool) {
        let e = &mut self.fl.e[i];
        e.out = false; e.src = Src::None; e.cause = FailCause::None; e.restartable = false; e.relight = 0.0;
        let p = &mut self.pp.engines[i];
        p.out = false; p.failed = false; p.start_n1 = -1.0; p.xs = if spool_from_idle { 0.0 } else { -1.0 };
        self.pp.refresh();
    }

    pub fn recompute(&mut self) {
        let apu_on = self.fl.apu == Apu::On;
        self.fx.assign_neutral();
        let t = self.fl.t;
        let leak = self.fl.leak;
        let mut law = FxLaw::Normal;
        match t.hyd {
            Hyd::Airbus => {
                let ac = self.run(0) || self.run(1) || apu_on;
                let (lg, ly, lb) = (leak & 1 != 0, leak & 2 != 0, leak & 4 != 0);
                let mut g = !lg && self.run(0);
                let mut y = !ly && (self.run(1) || apu_on);
                if !lg && !g && y { g = true; }
                if !ly && !y && g { y = true; }
                let bb = !lb && (ac || self.fl.rat_on);
                self.fl.h = [g, y, bb];
                if (!g && !y) || (!bb && !g) || !ac { law = FxLaw::Alternate; }
                if !g && !y && !bb { law = FxLaw::Direct; }
                let fx = &mut self.fx;
                fx.trim_frozen = !g && !y;
                fx.flap_rate = (if g { 0.5 } else { 0.0 }) + (if y { 0.5 } else { 0.0 });
                fx.gear_normal = g;
                fx.speedbrake_scale = ((if y { 2.0 } else { 0.0 }) + (if bb { 1.0 } else { 0.0 })) / 3.0;
                fx.ground_spoiler_scale = ((if g { 2.0 } else { 0.0 }) + (if y { 2.0 } else { 0.0 }) + (if bb { 1.0 } else { 0.0 })) / 5.0;
                fx.brake_scale = if g { 1.0 } else if y { 0.8 } else { 0.5 };
                fx.autobrake = g; fx.steer = y; fx.reverser = g && y;
                fx.ap_avail = law == FxLaw::Normal && ac;
                if law != FxLaw::Normal { fx.stall_warn = true; }
                fx.yaw_auth = if law == FxLaw::Direct { 0.0 } else { t.yaw_damper };
                if law == FxLaw::Direct { fx.roll_auth = 0.3; fx.pitch_auth = 0.5; }
            }
            Hyd::Boeing => {
                let ac = self.run(0) || self.run(1) || apu_on;
                let a = leak & 1 == 0 && (self.run(0) || ac);
                let bb = leak & 2 == 0 && (self.run(1) || ac);
                self.fl.h = [a, bb, true];
                let fx = &mut self.fx;
                if !a && !bb {
                    law = FxLaw::Manual;
                    fx.pitch_auth = 0.45; fx.roll_auth = 0.4; fx.rate_scale = 0.4; fx.assist_scale = 0.5; fx.trim_rate = 0.35;
                }
                fx.flap_rate = if bb { 1.0 } else { 0.15 };
                fx.flap_max = if bb { 99.0 } else { self.fl.flap_alt_max };
                fx.gear_normal = a;
                fx.speedbrake_scale = ((if a { 1.0 } else { 0.0 }) + (if bb { 1.0 } else { 0.0 })) / 2.0;
                fx.ground_spoiler_scale = if a { 1.0 } else { 0.0 };
                fx.brake_scale = if bb { 1.0 } else if a { 0.9 } else { 0.5 };
                fx.autobrake = bb; fx.steer = a || bb;
                fx.ap_avail = a || bb;
                fx.yaw_auth = if bb { t.yaw_damper } else { 0.0 };
            }
            Hyd::Fighter | Hyd::Fighter2 => {
                let any_run = !self.all_out() || self.fl.down > 0.0;
                let epu_ok = self.fl.epu && self.fl.epu_fuel > 0.0;
                let a = leak & 1 == 0 && (any_run || epu_ok);
                let bb = leak & 2 == 0 && (any_run || (t.hyd == Hyd::Fighter2 && epu_ok));
                self.fl.h = [a, bb, true];
                if !(a && bb) { law = FxLaw::Degraded; }
                let fx = &mut self.fx;
                fx.rate_scale = if a && bb { 1.0 } else if a || bb { 0.6 } else { 0.12 };
                if !a && !bb { fx.pitch_auth = 0.3; fx.roll_auth = 0.3; }
                fx.gear_normal = bb; fx.brake_scale = if bb { 1.0 } else { 0.5 }; fx.steer = bb;
                fx.speedbrake_scale = if a { 1.0 } else { 0.0 }; fx.tvc = a || bb;
            }
        }
        self.fx.law = law;
        self.fl.control_law = law;
        let asym = self.fl.n > 1 && self.any_out() && !self.all_out();
        if self.fl.airliner { self.fx.pedal_direct = asym || law != FxLaw::Normal; } else { self.fx.thrust_yaw_comp = self.any_out(); }
        let gear_fail = self.fl.gear.is_some();
        let was_path = self.fx.gear_path_prev;
        self.fx.gear_path = gear_fail || !self.fx.gear_normal || self.fl.gear_alt;
        self.fx.gear_no_retract = self.fl.gear_alt;
        self.fx.skid = gear_fail;
        if self.fx.gear_path && !was_path {
            self.fl.gear_n = self.sys.gear;
            let g = self.sys.gear;
            for w in self.wheels.iter_mut() { w.leg = g; if !w.gear_fail { w.stuck = g; } }
        } else if !self.fx.gear_path && was_path {
            self.sys.gear = self.fl.gear_n;
            let g = self.fl.gear_n;
            for w in self.wheels.iter_mut() { w.leg = g; }
        }
        self.fx.gear_path_prev = self.fx.gear_path;
        let (nose_up, main_up) = (self.nose_failed(), self.main_failed());
        for s in self.structure.iter_mut() {
            s.skid = gear_fail && (s.kind == StructKind::Belly || s.kind == StructKind::Nacelle || (s.kind == StructKind::Nose && nose_up) || (s.kind == StructKind::Wing && main_up));
        }
        let any_out = self.any_out();
        let fx = &mut self.fx;
        fx.any = law != FxLaw::Normal || any_out || fx.gear_path || fx.pedal_direct || fx.thrust_yaw_comp || leak != 0 || fx.flap_rate != 1.0
            || fx.brake_scale != 1.0 || !fx.steer || !fx.reverser || !fx.autobrake || fx.speedbrake_scale != 1.0 || fx.trim_frozen;
        if !self.fx.ap_avail && self.autopilot.on { self.ap_disengage(crate::autopilot::ApReason::Failure); }
        let fs = &mut self.fl;
        fs.busy = fs.e.iter().any(|e| e.fire || e.relight > 0.0) || fs.apu == Apu::Start || any_out || fs.epu || fs.gear_alt;
        fs.info.fire_index = fs.e.iter().position(|e| e.fire && !e.handle).map_or(-1, |i| i as i32);
        fs.info.fire_unhandled = fs.info.fire_index >= 0;
        fs.info.restartable = fs.e.iter().any(|e| e.out && e.restartable && !e.fire);
        fs.info.relighting = fs.e.iter().any(|e| e.relight > 0.0);
        fs.info.gear_alt = fs.gear_alt;
        fs.info.gear_alt_ok = fs.gear.is_none() || self.wheels.iter().any(|w| w.gear_fail && w.alt_ok);
        for i in 0..fs.n { self.pp.engines[i].fire = fs.e[i].fire; }
    }

    /// Readout `epu` (S.epu && S.epuFuel > 0).
    pub fn epu_readout(&self) -> bool { self.fl.epu && self.fl.epu_fuel > 0.0 }

    pub(crate) fn fl_normalize(&self, kind: Kind, o: &FailInput) -> Option<FailOpts> {
        let n = self.fl.n as i32;
        let index = o.index.map_or(0, |x| x as i32);
        let fighter = self.fl.fighter_cat;
        match kind {
            Kind::Engine => {
                if index < 0 || index >= n { return None; }
                let r = o.restartable.unwrap_or(match o.cause { Some(c) => c == FailCause::Flameout, None => n == 1 && fighter });
                Some(FailOpts { index, restartable: r, cause: o.cause.unwrap_or(if r { FailCause::Flameout } else { FailCause::Failure }), ..Default::default() })
            }
            Kind::EngineAll => {
                let r = o.restartable.unwrap_or(match o.cause { Some(c) => c == FailCause::Flameout, None => fighter });
                Some(FailOpts { restartable: r, cause: o.cause.unwrap_or(if r { FailCause::Flameout } else { FailCause::Failure }), ..Default::default() })
            }
            Kind::Fire => {
                if index < 0 || index >= n { return None; }
                let delay = match o.delay { Some(d) if crate::js::is_finite(d) => m::max2(0.0, d), _ => 30.0 };
                Some(FailOpts { index, delay, ..Default::default() })
            }
            Kind::Hydraulic => {
                let sys = self.fl.t.hyd.systems();
                let mask = match o.systems { Some(s) => parse_systems(s, sys)?, None => self.fl.t.hyd.default_mask() };
                Some(FailOpts { systems: mask, ..Default::default() })
            }
            Kind::Gear => {
                let which = match o.which { None => Which::All, Some("all") => Which::All, Some("nose") => Which::Nose,
                    Some("left") => Which::Left, Some("right") => Which::Right, Some(_) => return None };
                Some(FailOpts { which, alternate: o.alternate != Some(false), ..Default::default() })
            }
            Kind::TailRotor => None,
        }
    }

    pub(crate) fn fl_apply(&mut self, kind: Kind, o: &FailOpts, on: bool) {
        let n = self.fl.n;
        match kind {
            Kind::Engine => {
                if on { self.engine_out(o.index as usize, Src::Engine, o.cause, o.restartable); }
                else { for i in 0..n { if self.fl.e[i].out && self.fl.e[i].src == Src::Engine { self.engine_in(i, false); } } }
            }
            Kind::EngineAll => {
                if on { for i in 0..n { if !self.fl.e[i].out { self.engine_out(i, Src::EngineAll, o.cause, o.restartable); } } }
                else { for i in 0..n { if self.fl.e[i].out && self.fl.e[i].src == Src::EngineAll { self.engine_in(i, false); } } }
            }
            Kind::Fire => {
                if on { let e = &mut self.fl.e[o.index as usize]; e.fire = true; e.fire_t = 0.0; e.delay = o.delay; e.handle = false; e.ext_t = 0.0; }
                else { for x in self.fl.e.iter_mut() { x.fire = false; x.handle = false; x.ext_t = 0.0; } }
            }
            Kind::Hydraulic => { self.fl.leak = if on { o.systems } else { 0 }; }
            Kind::Gear => {
                if on {
                    self.fl.gear = Some(*o);
                    let (path, sg) = (self.fx.gear_path, self.sys.gear);
                    for w in self.wheels.iter_mut() {
                        let hit = o.which == Which::All || (o.which == Which::Nose && w.kind != WheelKind::Main)
                            || (w.kind == WheelKind::Main && ((o.which == Which::Left && w.r0.x < 0.0) || (o.which == Which::Right && w.r0.x > 0.0)));
                        w.gear_fail = hit; w.alt_ok = o.alternate;
                        if hit { w.stuck = if path && crate::js::is_finite(w.leg) { w.leg } else { sg }; }
                    }
                } else {
                    self.fl.gear = None;
                    for w in self.wheels.iter_mut() { w.gear_fail = false; }
                }
            }
            Kind::TailRotor => {}
        }
        if !on && self.failures.size() == 0 { self.reset_aux(); }
        self.recompute();
    }

    pub(crate) fn reset_aux(&mut self) {
        for i in 0..self.fl.n {
            let e = &mut self.fl.e[i]; e.fire = false; e.handle = false; e.ext_t = 0.0;
            if e.out { self.engine_in(i, false); }
        }
        let fs = &mut self.fl;
        fs.leak = 0; fs.down = 0.0;
        fs.apu = Apu::Off; fs.apu_t = 0.0; fs.rat = false; fs.rat_t = 0.0; fs.rat_on = false;
        fs.epu = false; fs.epu_fuel = fs.t.epu_fuel.unwrap_or(0.0);
        fs.gear = None; fs.gear_alt = false; fs.gear_alt_pos = 0.0; fs.unsafe_t = 0.0;
        for w in self.wheels.iter_mut() { w.gear_fail = false; }
    }

    /// Per frame (after the physics): fire timers, relight, APU, RAT, EPU.
    pub fn fl_frame(&mut self, dt: f64) {
        if !self.fl.busy { return; }
        let mut change = false;
        let ias = self.ad.ias; let air = !self.wow;
        let t = self.fl.t;
        for i in 0..self.fl.n {
            if !self.fl.e[i].fire { continue; }
            self.fl.e[i].fire_t += dt;
            let e = self.fl.e[i];
            if !e.handle && !e.out && e.fire_t >= e.delay {
                self.engine_out(i, Src::Engine, FailCause::Fire, false);
                fl::set(self, Kind::Engine, FailOpts { index: i as i32, restartable: false, cause: FailCause::Fire, ..Default::default() });
                change = true;
            }
            if self.fl.e[i].handle {
                self.fl.e[i].ext_t += dt;
                if self.fl.e[i].ext_t >= t.fire_out {
                    self.fl.e[i].fire = false; self.fl.e[i].handle = false;
                    fl::drop(self, Kind::Fire, FailInfo::Extinguished);
                    change = true;
                }
            }
        }
        for i in 0..self.fl.n {
            if !(self.fl.e[i].relight > 0.0) { continue; }
            self.fl.e[i].relight -= dt;
            let n1i = self.fl.n1_idle;
            self.pp.engines[i].start_n1 = n1i * clamp(1.0 - self.fl.e[i].relight / t.relight_time, 0.0, 1.0);
            if self.fl.e[i].relight <= 0.0 {
                let src = self.fl.e[i].src;
                self.engine_in(i, true);
                let left = self.fl.e.iter().any(|x| x.out && x.src == src);
                if !left {
                    let k = match src { Src::EngineAll => Kind::EngineAll, _ => Kind::Engine };
                    // src '' (never set while out) cannot reach here
                    fl::drop(self, k, FailInfo::Restarted);
                }
                change = true;
            }
        }
        if self.fl.down > 0.0 { self.fl.down -= dt; if self.fl.down <= 0.0 { self.fl.down = 0.0; change = true; } }
        if let Some((_, apu_time)) = t.apu {
            if self.fl.apu == Apu::Start { self.fl.apu_t += dt; if self.fl.apu_t >= apu_time { self.fl.apu = Apu::On; change = true; self.emit(Ev::Warning, Warn::Apu as u16, &[1.0]); } }
        }
        if let Some((min_kt, delay)) = t.rat {
            if self.all_out() && air && !self.fl.rat && ias > min_kt * KT { self.fl.rat = true; self.fl.rat_t = 0.0; change = true; self.emit(Ev::Warning, Warn::Rat as u16, &[1.0]); }
            if self.fl.rat && !self.fl.rat_on { self.fl.rat_t += dt; if self.fl.rat_t >= delay { self.fl.rat_on = true; change = true; } }
        } else if self.fl.rat && !self.fl.rat_on {
            // T.rat undefined: `(S.ratT += dt) >= undefined` is false
            self.fl.rat_t += dt;
        }
        if t.epu_fuel.is_some() {
            let need = self.all_out() && air;
            if need && !self.fl.epu { self.fl.epu = true; change = true; self.emit(Ev::Warning, Warn::Epu as u16, &[1.0]); }
            else if !self.all_out() && self.fl.epu { self.fl.epu = false; change = true; }
            if self.fl.epu && self.fl.epu_fuel > 0.0 { self.fl.epu_fuel -= dt; if self.fl.epu_fuel <= 0.0 { change = true; } }
        }
        if change { self.recompute(); }
    }

    /// Gear legs while the failure path is active (from `systems` each sub-step).
    pub fn fl_gear(&mut self, h: f64) {
        let d = self.sys.gear_handle_down;
        if self.fx.gear_normal && !self.fl.gear_alt {
            self.fl.gear_n = move_toward(self.fl.gear_n, if d { 1.0 } else { 0.0 }, h / (if d { self.s.g_extend } else { self.s.g_retract }));
        }
        if self.fl.gear_alt { self.fl.gear_alt_pos = move_toward(self.fl.gear_alt_pos, 1.0, h / self.fl.t.gear_alt); }
        let mut mn = 1.0;
        let (gn, ga, gap) = (self.fl.gear_n, self.fl.gear_alt, self.fl.gear_alt_pos);
        for w in self.wheels.iter_mut() {
            let mut p = if w.gear_fail { w.stuck } else { gn };
            if ga && (!w.gear_fail || w.alt_ok) { p = m::max2(p, gap); }
            w.leg = p;
            if p < mn { mn = p; }
        }
        self.sys.gear = mn;
        self.fl.unsafe_t = if d || ga { self.fl.unsafe_t + h } else { 0.0 };
    }

    pub(crate) fn in_relight_envelope(&self) -> bool {
        let ias = self.ad.ias / KT; let alt = self.pos.y;
        match self.fl.t.relight {
            Relight::Bands(bands) => { for &(max_alt, lo, hi) in bands { if alt <= max_alt && ias >= lo && ias <= hi { return true; } } false }
            Relight::Windmill { windmill_kt, max_alt, starter_alt, starter_kt } => {
                if alt > max_alt { return false; }
                if ias >= windmill_kt { return true; }
                self.fl.apu == Apu::On && alt <= starter_alt && ias >= starter_kt
            }
        }
    }

    pub fn fl_command(&mut self, action: Action) -> bool {
        let air = !self.wow;
        match action {
            Action::FireHandle => {
                let Some(i) = self.fl.e.iter().position(|e| e.fire && !e.handle) else { return false };
                self.fl.e[i].handle = true; self.fl.e[i].ext_t = 0.0;
                if !self.fl.e[i].out {
                    self.engine_out(i, Src::Engine, FailCause::Shutdown, false);
                    fl::set(self, Kind::Engine, FailOpts { index: i as i32, restartable: false, cause: FailCause::Shutdown, ..Default::default() });
                } else { self.fl.e[i].restartable = false; }
                self.emit(Ev::Warning, Warn::FireHandle as u16, &[1.0, i as f64]);
                self.recompute();
                true
            }
            Action::EngineRestart => {
                let ok = |e: &EngFail| e.out && e.restartable && !e.fire && !(e.relight > 0.0);
                if !self.fl.e.iter().any(ok) { self.emit(Ev::Warning, Warn::RestartUnavailable as u16, &[1.0]); return false; }
                if !air || !self.in_relight_envelope() { self.emit(Ev::Warning, Warn::RestartEnvelope as u16, &[1.0]); return false; }
                let rt = self.fl.t.relight_time;
                for e in self.fl.e.iter_mut() { if ok(e) { e.relight = rt; } }
                self.emit(Ev::Warning, Warn::Relight as u16, &[1.0]);
                self.recompute();
                true
            }
            Action::ApuStart => {
                let Some((max_alt, _)) = self.fl.t.apu else { return false };
                if self.fl.apu != Apu::Off { return false; }
                if self.pos.y > max_alt { self.emit(Ev::Warning, Warn::ApuEnvelope as u16, &[1.0]); return false; }
                self.fl.apu = Apu::Start; self.fl.apu_t = 0.0;
                self.recompute();
                true
            }
            Action::GearAlternate => {
                if self.fl.gear_alt || !self.fx.gear_path { return false; }
                self.fl.gear_alt = true; self.fl.gear_alt_pos = 0.0;
                self.sys.gear_handle_down = true; self.gear_handle_down = true;
                self.emit(Ev::Gear, 0, &[1.0, 1.0]);
                self.recompute();
                true
            }
            Action::Emergency => {
                if self.fl.e.iter().any(|e| e.fire && !e.handle) { return self.fl_command(Action::FireHandle); }
                if self.fx.gear_path && !self.fl.gear_alt && self.sys.gear < 0.98 && self.sys.gear_handle_down { return self.fl_command(Action::GearAlternate); }
                if self.fl.t.apu.is_some() && self.all_out() && self.fl.apu == Apu::Off && air { return self.fl_command(Action::ApuStart); }
                if self.fl.e.iter().any(|e| e.out && e.restartable && !e.fire && !(e.relight > 0.0)) { return self.fl_command(Action::EngineRestart); }
                self.emit(Ev::Warning, Warn::NoEmergency as u16, &[1.0]);
                false
            }
            _ => false,
        }
    }

    /// The failure warnings (engineFire, engineFail, hydraulic, gearUnsafe), in that order.
    pub fn fl_warnings(&mut self) {
        let fire = self.fl.e.iter().any(|e| e.fire);
        self.set_warn(Warn::EngineFire, fire);
        let ao = self.any_out();
        self.set_warn(Warn::EngineFail, ao);
        let h = self.fl.h;
        let hyd_low = if self.fl.t.hyd == Hyd::Airbus { !(h[0] && h[1] && h[2]) } else { !(h[0] && h[1]) };
        self.set_warn(Warn::Hydraulic, hyd_low);
        let unsafe_ = self.fx.gear_path && (self.sys.gear_handle_down || self.fl.gear_alt) && self.sys.gear < 0.98 && self.fl.unsafe_t > self.s.g_extend + 1.0;
        self.set_warn(Warn::GearUnsafe, unsafe_);
    }

    pub(crate) fn fl_phase(&self) -> Phase {
        if self.crashed || self.ditched { return Phase::Parked; }
        if self.wow || self.on_ground { return if self.ground_speed > 20.0 && self.lever.unwrap_or(0.0) > 0.5 { Phase::Takeoff } else { Phase::Parked }; }
        if self.takeoff_mode || self.climbout { return Phase::Takeoff; }
        let ft = self.agl / FT;
        if self.sys.gear_handle_down || (ft < 3000.0 && self.vertical_speed < -1.0) { return Phase::Approach; }
        if self.vertical_speed > 2.5 { return Phase::Climb; }
        if self.vertical_speed < -2.5 { return Phase::Descent; }
        Phase::Cruise
    }

    pub(crate) fn fl_random_opts(&mut self, kind: Kind, rng: Option<&mut Rng>, _ph: Phase) -> Option<FailOpts> {
        let air = !self.wow;
        let n = self.fl.n;
        let feasible = FailOpts::default();
        match kind {
            Kind::Engine => {
                if self.any_out() { return None; }
                let Some(r) = rng else { return Some(feasible) };
                let index = if n > 1 && r.next() < 0.5 { 1 } else { 0 };
                let restartable = r.next() < (if n == 1 { 0.6 } else { 0.3 });
                Some(FailOpts { index, restartable, ..Default::default() })
            }
            Kind::EngineAll => {
                if n < 2 || self.any_out() || !air { return None; }
                if self.agl > 900.0 { return None; }   // ph !== 'rare' always holds (phase is never 'rare')
                let Some(r) = rng else { return Some(feasible) };
                Some(FailOpts { restartable: r.next() < 0.3, ..Default::default() })
            }
            Kind::Fire => {
                if self.all_out() { return None; }
                let Some(r) = rng else { return Some(feasible) };
                let mut i = if n > 1 && r.next() < 0.5 { 1 } else { 0 };
                if self.fl.e[i].out { i = 1 - i; }
                Some(FailOpts { index: i as i32, ..Default::default() })
            }
            Kind::Hydraulic => {
                if self.fl.leak != 0 { return None; }
                let Some(r) = rng else { return Some(feasible) };
                // masks over hydSystems: airbus G=1 Y=2 B=4, boeing / fighters A=1 B=2
                let opts: &[u8] = match self.fl.t.hyd { Hyd::Airbus => &[3, 3, 5, 1, 2, 4], Hyd::Boeing => &[3, 3, 1, 2], _ => &[1, 2, 2] };
                let k = (m::floor(r.next() * opts.len() as f64) as usize) % opts.len();
                Some(FailOpts { systems: opts[k], ..Default::default() })
            }
            Kind::Gear => {
                if !air || self.fl.gear.is_some() || self.sys.gear > 0.02 || self.sys.gear_handle_down { return None; }
                let Some(r) = rng else { return Some(feasible) };
                let x = r.next();
                let which = if x < 0.35 { Which::All } else if x < 0.7 { Which::Nose } else if x < 0.85 { Which::Left } else { Which::Right };
                Some(FailOpts { which, alternate: r.next() < 0.7, ..Default::default() })
            }
            Kind::TailRotor => None,
        }
    }

    pub fn failures_frame(&mut self, dt: f64) { fl::frame(self, dt); }
    pub fn failures_reset(&mut self) { fl::reset(self); }
    pub fn failures_inject(&mut self, kind: Kind, o: &FailInput) -> bool { fl::inject(self, kind, o) }
    pub fn failures_clear(&mut self, kind: Option<Kind>) { fl::clear(self, kind); }
}

impl FailModel for FixedWing {
    fn fm(&mut self) -> &mut FailureManager { &mut self.failures }
    fn fm_ref(&self) -> &FailureManager { &self.failures }
    fn fail_normalize(&self, kind: Kind, o: &FailInput) -> Option<FailOpts> { self.fl_normalize(kind, o) }
    fn fail_apply(&mut self, kind: Kind, o: &FailOpts, on: bool) { self.fl_apply(kind, o, on); }
    fn fail_phase(&self) -> Phase { self.fl_phase() }
    fn fail_random_opts(&mut self, kind: Kind, rng: Option<&mut Rng>, phase: Phase) -> Option<FailOpts> { self.fl_random_opts(kind, rng, phase) }
    fn emit_failure(&mut self, kind: Kind, on: bool, o: &FailOpts, info: FailInfo) {
        let a = fl::failure_payload(kind, on, o, info);
        self.emit(Ev::Failure, kind as u16, &a);
    }
    fn crashed_or_ditched(&self) -> bool { self.crashed || self.ditched }
}
