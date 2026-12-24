//! src/flight/helicopter.js: the UH-60M model (6-DOF rigid body, 120 Hz fixed sub-step). Functions keep the JS names
//! and order; the failure hooks are an `impl HelicopterModel` block in heli_failures.rs.
//!
//! Body axes (three.js): nose -Z, up +Y, right +X. p = -omega.z (roll right), q = omega.x, r = -omega.y.
//!
//! Route following (src/nav): `set_route` attaches a Route, `_updateNav` copies the LNAV guidance into `afcs.nav`
//! (the AFCS flies it in 'nav' and hovers at the last point). Assisted flight (`set_assist`, src/flight/assist.js) is
//! in assist.rs.
use crate::events::{b, Ev, Events, Warn};
use crate::failures::{FailCause, FailureManager};
use crate::fixedwing::CrashKind;
use crate::weather::{CloudsCfg, Weather, WeatherCfg};
use crate::heli_aero::{ground_effect, induced_ratio, isa_dt, solve_linear, surface_coefficients, ClCd, HIsa, DEG, G, KT, SHP};
use crate::heli_afcs::{Afcs, HCtl, HMode, HNav, HPilot, HSens, HTrim};
use crate::nav::{Lnav, LnavOut, NavCat, NavIn, Route};
use crate::js::{is_finite, or};
use crate::jsmath as m;
use crate::json::Json;
use crate::three::{v3, EulerYXZ, Quat, Vec3};
use crate::util::{clamp, move_toward, smoothstep, wrap360, PI};
use crate::world::{ground_at, is_water, on_runway_or, World};
use alloc::vec::Vec;

/// internal fixed step (s)
pub const H: f64 = 1.0 / 120.0;
pub const MAX_FRAME_DT: f64 = 0.25;
/// Lever travel per second no held key or trigger exceeds (input.js: 0.35 and 1.05 together).
pub const LEVER_RATE: f64 = 1.5;
const B_TIP: f64 = 0.97;
const RIM_FRACTIONS: [f64; 2] = [0.45, 0.95];
const AXIS_Y: Vec3 = v3(0.0, 1.0, 0.0);

pub type W<'a, 'b> = &'a mut Option<&'b mut dyn World>;

/// Frame input. `throttle` is the collective lever; the model writes it back (`_backdriveLever`) when the AFCS
/// drives the collective or a reset asks the lever to follow (NaN = undefined).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct HInput { pub pitch: f64, pub roll: f64, pub yaw: f64, pub throttle: f64, pub brake: f64 }

/// `deriveParams(spec)`.
#[derive(Clone, Debug)]
pub struct HParams {
    pub r: f64, pub a: f64, pub nb: f64, pub c: f64, pub sigma: f64, pub a_lift: f64, pub twist: f64, pub om0: f64,
    pub ib: f64, pub sb: f64, pub blade_mass: f64, pub e: f64, pub kb0: f64, pub lock_base: f64, pub hub: [f64; 3],
    pub sy: f64, pub sz: f64, pub fy: f64, pub fz: f64, pub th_min: f64, pub th_max: f64, pub blon: f64, pub blat: f64,
    pub ir: f64, pub cd0: f64, pub cd2: f64, pub mdd: f64, pub k_comp: f64,
    pub stall_c0: f64, pub stall_c2: f64, pub stall_c4: f64, pub stall_w: f64,
    pub rt: f64, pub at: f64, pub sigma_t: f64, pub a_t: f64, pub twist_t: f64, pub gear_t: f64, pub tpos: [f64; 3],
    pub tdx: f64, pub tdy: f64, pub th_t0: f64, pub th_trange: f64, pub th_tmix: f64, pub th_tmin: f64, pub th_tmax: f64,
    pub cd0_t: f64,
    pub peng: f64, pub pxmsn: f64, pub pacc: f64, pub eta: f64, pub idle: f64, pub tau_e: f64, pub lapse: f64,
    pub ff_idle: f64, pub ff_max: f64,
    pub fdx: f64, pub fdy: f64, pub fdz: f64, pub download: f64, pub vol_p: f64, pub vol_y: f64,
    pub sh: f64, pub ar_h: f64, pub cla_h: f64, pub hpos: [f64; 3], pub stab_min: f64, pub stab_max: f64,
    pub stab_sched: Vec<(f64, f64)>, pub stab_col: f64, pub stab_q: f64,
    pub sv: f64, pub ar_v: f64, pub cla_v: f64, pub vpos: [f64; 3], pub fin_camber: f64,
    pub vne: f64,
}

/// Whether (x, z), its ground at `h`, is water one falls into: over a lake's bank, which its mask knows only coarsely, water on all four sides too
/// (twin: src/flight/open-water.js).
fn open_water(w: W, x: f64, z: f64, h: f64) -> bool {
    const SEA: f64 = 0.5;
    const BANK: f64 = 32.0;
    if !is_water(w, x, z) { return false; }
    h <= SEA || (is_water(w, x + BANK, z) && is_water(w, x - BANK, z) && is_water(w, x, z + BANK) && is_water(w, x, z - BANK))
}
/// Whether the flight assist lets nothing down at (x, z): such water, or a wet place of the mask within 16 m of it (twin: src/flight/open-water.js `besideOpenWater`).
pub(crate) fn beside_open_water(w: W, x: f64, z: f64) -> bool {
    const EARLY: f64 = 16.0;
    if !is_water(w, x, z) { return false; }
    let mut at = |x: f64, z: f64| { let h = ground_at(w, x, z); open_water(w, x, z, h) };
    at(x, z) || at(x + EARLY, z) || at(x - EARLY, z) || at(x, z + EARLY) || at(x, z - EARLY)
}

fn f(j: &Json, k: &str) -> f64 { j.f_or(k, f64::NAN) }
fn arr3(j: &Json) -> [f64; 3] { [j.at(0).num().unwrap_or(f64::NAN), j.at(1).num().unwrap_or(f64::NAN), j.at(2).num().unwrap_or(f64::NAN)] }

pub fn derive_params(spec: &Json) -> HParams {
    let (mr, tr, en, fu, st, fin) = (spec.get("mainRotor"), spec.get("tailRotor"), spec.get("engine"), spec.get("fuselage"), spec.get("stabilator"), spec.get("fin"));
    let r = f(mr, "radius");
    let nb = f(mr, "blades");
    let e = f(mr, "hingeOffset");
    let om0 = (f(mr, "rpm") * 2.0 * PI) / 60.0;
    let bm = f(mr, "bladeMass");
    let ib = (bm * m::pow(r - e, 2.0)) / 3.0;
    let sb = (bm * (r - e)) / 2.0;
    let is = f(mr, "shaftTiltDeg") * DEG;
    let cant = f(tr, "cantDeg") * DEG;
    let rt = f(tr, "radius");
    let chord = f(mr, "chord");
    let ls = f(mr, "liftSlope");
    let cd = mr.get("collectiveDeg");
    let tl = tr.get("pitchLimitsDeg");
    let range = st.get("rangeDeg");
    HParams {
        r, a: PI * r * r, nb, c: chord, sigma: (nb * chord) / (PI * r), a_lift: ls,
        twist: f(mr, "twistDeg") * DEG, om0, ib, sb, blade_mass: bm, e,
        kb0: (nb / 2.0) * e * sb * om0 * om0,
        lock_base: (ls * chord * m::pow(r, 4.0)) / ib,
        hub: arr3(mr.get("hub")),
        sy: m::cos(is), sz: -m::sin(is), fy: -m::sin(is), fz: -m::cos(is),
        th_min: cd.at(0).num().unwrap_or(f64::NAN) * DEG, th_max: cd.at(1).num().unwrap_or(f64::NAN) * DEG,
        blon: f(mr, "cyclicLonDeg") * DEG, blat: f(mr, "cyclicLatDeg") * DEG,
        ir: f(mr, "polarInertia"),
        cd0: f(mr, "cd0"), cd2: f(mr, "cd2"), mdd: f(mr, "mdd"), k_comp: f(mr, "compressibility"),
        stall_c0: f(mr, "stallCT"), stall_c2: f(mr, "stallMu"), stall_c4: or(mr.f_or("stallMu4", 0.0), 0.0), stall_w: f(mr, "stallWidth"),
        rt, at: PI * rt * rt, sigma_t: (f(tr, "blades") * f(tr, "chord")) / (PI * rt), a_t: f(tr, "liftSlope"),
        twist_t: f(tr, "twistDeg") * DEG, gear_t: f(tr, "rpm") / f(mr, "rpm"), tpos: arr3(tr.get("position")),
        tdx: m::cos(cant), tdy: m::sin(cant),
        th_t0: f(tr, "pitchCenterDeg") * DEG, th_trange: f(tr, "pitchRangeDeg") * DEG, th_tmix: f(tr, "collectiveMixDeg") * DEG,
        th_tmin: tl.at(0).num().unwrap_or(f64::NAN) * DEG, th_tmax: tl.at(1).num().unwrap_or(f64::NAN) * DEG, cd0_t: f(tr, "cd0"),
        peng: f(en, "powerShp") * SHP, pxmsn: f(en, "transmissionShp") * SHP, pacc: f(en, "accessoryKW") * 1000.0,
        eta: f(en, "efficiency"), idle: f(en, "idleFraction"), tau_e: f(en, "responseTime"), lapse: f(en, "lapseExponent"),
        ff_idle: f(en, "fuelFlowIdle"), ff_max: f(en, "fuelFlowMax"),
        fdx: fu.get("dragArea").at(0).num().unwrap_or(f64::NAN), fdy: fu.get("dragArea").at(1).num().unwrap_or(f64::NAN),
        fdz: fu.get("dragArea").at(2).num().unwrap_or(f64::NAN), download: f(fu, "download"), vol_p: f(fu, "pitchVolume"),
        vol_y: f(fu, "yawVolume"),
        sh: f(st, "area"), ar_h: f(st, "aspect"), cla_h: f(st, "liftSlope"), hpos: arr3(st.get("position")),
        stab_min: range.at(0).num().unwrap_or(f64::NAN) * DEG, stab_max: range.at(1).num().unwrap_or(f64::NAN) * DEG,
        stab_sched: st.get("schedule").as_arr().iter().map(|p| (p.at(0).num().unwrap_or(f64::NAN), p.at(1).num().unwrap_or(f64::NAN))).collect(),
        stab_col: f(st, "collectiveDeg") * DEG, stab_q: f(st, "pitchRateGain"),
        sv: f(fin, "area"), ar_v: f(fin, "aspect"), cla_v: f(fin, "liftSlope"), vpos: arr3(fin.get("position")),
        fin_camber: f(fin, "camberCL") / f(fin, "liftSlope"),
        vne: spec.f_or("vne", f64::NAN),
    }
}

fn stab_schedule_deg(sched: &[(f64, f64)], kt: f64) -> f64 {
    if kt <= sched[0].0 { return sched[0].1; }
    for i in 1..sched.len() {
        if kt <= sched[i].0 {
            let (x0, y0) = sched[i - 1];
            let (x1, y1) = sched[i];
            return y0 + (y1 - y0) * smoothstep(0.0, 1.0, (kt - x0) / (x1 - x0));
        }
    }
    sched[sched.len() - 1].1
}

/// `Math.hypot(...a)` for the trim residual (V8 MathHypot: max scaling + Kahan summation).
fn hypot6(v: &[f64; 6]) -> f64 {
    let mut abs = [0.0f64; 6];
    let mut nan = false;
    let mut max = 0.0f64;
    for i in 0..6 {
        if v[i] != v[i] { nan = true; } else { let a = m::abs(v[i]); abs[i] = a; if a > max { max = a; } }
    }
    if max == f64::INFINITY { return f64::INFINITY; }
    if nan { return f64::NAN; }
    if max == 0.0 { return 0.0; }
    let (mut sum, mut comp) = (0.0f64, 0.0f64);
    for a in abs {
        let n = a / max;
        let summand = n * n - comp;
        let pre = sum + summand;
        comp = (pre - sum) - summand;
        sum = pre;
    }
    m::sqrt(sum) * max
}

/// Rotor / flight-state scratch `this._s` (aero inputs + rotor states).
#[derive(Clone, Copy, Debug, Default)]
pub struct HState {
    pub vx: f64, pub vy: f64, pub vz: f64, pub wx: f64, pub wy: f64, pub wz: f64, pub om: f64, pub a_lon: f64, pub a_lat: f64,
    pub vi: f64, pub vi_t: f64, pub z_hub: f64, pub rho: f64, pub a_snd: f64, pub col: f64, pub c_lon: f64, pub c_lat: f64,
    pub c_ped: f64, pub stab: f64,
}

/// Aero outputs `this._o`.
#[derive(Clone, Copy, Debug, Default)]
pub struct HOut {
    pub fx: f64, pub fy: f64, pub fz: f64, pub mx: f64, pub my: f64, pub mz: f64, pub t: f64, pub ct: f64, pub mu: f64,
    pub lam: f64, pub vn: f64, pub u: f64, pub vh: f64, pub pmr: f64, pub qmr: f64, pub ttr: f64, pub ptr: f64, pub sev: f64,
    pub coning: f64, pub tgt_lon: f64, pub tgt_lat: f64, pub viss: f64, pub tau_i: f64, pub viss_t: f64, pub tau_it: f64,
    pub tau_f: f64, pub kb: f64, pub skew: f64, pub dtdcol: f64, pub dttrdped: f64, pub wake: f64, pub th_t: f64,
    pub stall: f64, pub nx: f64, pub ny: f64, pub nz: f64, pub vrs: f64,
    /// undefined until the first main-rotor evaluation (NaN)
    pub max_tilt: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct HWheel {
    pub main: bool, pub r_draw: Vec3, pub r: Vec3, pub share: f64, pub k: f64, pub c: f64, pub contact: bool, pub load: f64,
    pub comp: f64, pub brake: bool, pub castor: bool,
}

/// Crash reasons (texts in `HREASON_TEXTS`, same order).
#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HReason {
    None = 0, Numeric, NoseStruck, BodyStruck, TailConeStruck, TailRotorStruck, StabStruck, Inverted, Water, Rollover,
    RotorWater, RotorBuilding, RotorGround, Slope, GearCollapsed, HardLanding, RollTouchdown, TailTouchdown, NoseTouchdown,
    RotorHit, BodyHit, TailHit, TailRotorHit,
}

pub const HREASON_TEXTS: [&str; 23] = [
    "", "Sayısal hata", "Burun yere çarptı", "Gövde yere çarptı", "Kuyruk konisi yere çarptı", "Kuyruk rotoru yere çarptı",
    "Stabilatör yere çarptı", "Helikopter ters döndü", "Helikopter suya düştü", "Helikopter devrildi (dinamik devrilme)",
    "Ana rotor suya çarptı", "Ana rotor binaya çarptı", "Ana rotor yere çarptı", "Helikopter yamaca çarptı",
    "İniş takımı çöktü", "Çok sert iniş", "Yan yatarak yere çarptı (dinamik devrilme)", "Kuyruk yere çarptı",
    "Burun yere çarptı", "Ana rotor çarpması", "Gövde çarpması", "Kuyruk çarpması", "Kuyruk rotoru çarpması",
];

/// crashCause: '' | 'collective' (the text then reads "Kolektif çok düşük, <reason lower-cased>").
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum HCause { #[default] None, Collective }

#[derive(Clone, Copy, Debug)]
pub struct HStruct { pub r: Vec3, pub reason: HReason }

#[derive(Clone, Copy, Debug)]
pub struct HHitPart { pub r: Vec3, pub rad: f64, pub label: HReason }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SurfKind { Ground, Water, Obstacle }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LeverMode { Direct, Pickup }

/// `_trFail`: '' | 'drive' | 'fixed'.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum TrFail { #[default] None, Drive, Fixed }

#[derive(Clone, Copy, Debug, Default)]
pub struct HEngine {
    pub n1: f64, pub thrust: f64, pub afterburner: f64, pub fuel_flow: f64, pub power: f64, pub torque: f64, pub running: bool,
    pub cause: FailCause,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct HFire { pub on: bool, pub t: f64, pub delay: f64, pub handle: bool, pub ext: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct HFailInfo {
    pub fire_unhandled: bool, pub fire_index: i32, pub restartable: bool, pub relighting: bool, pub gear_alt: bool,
    pub gear_alt_ok: bool, pub apu_avail: bool, pub glide_kt: f64,
}

/// `this.autopilot` readout (mode None = null).
#[derive(Clone, Copy, Debug)]
pub struct HAutopilot { pub on: bool, pub altitude: f64, pub heading: f64, pub speed: f64, pub mode: HMode, pub radar: bool, pub lnav: bool }

#[derive(Clone, Copy, Debug, Default)]
pub struct HLights { pub nav: bool, pub strobe: bool, pub beacon: bool, pub landing: bool, pub taxi: bool }

#[derive(Clone, Copy, Debug, Default)]
pub struct HRotorVis {
    pub rpm: f64, pub collective: f64, pub cyclic_x: f64, pub cyclic_y: f64, pub pedal: f64, pub omega: f64, pub tail_omega: f64,
    pub coning: f64, pub tilt_lon: f64, pub tilt_lat: f64,
}

#[derive(Clone, Debug, Default)]
pub struct HVisual {
    pub time: f64, pub airspeed: f64, pub mach: f64, pub on_ground: bool, pub aoa: f64, pub aileron: f64, pub elevator: f64,
    pub rudder: f64, pub gear_compression: Vec<f64>, pub wheel_speed: f64, pub engine_n1: [f64; 2], pub engine_throttle: [f64; 2],
    pub rotor: HRotorVis, pub canopy: f64, pub lights: HLights, pub stabilator: f64, pub vibration: f64,
}

/// What a JS handler reads mid-step at an event (the host shows it while delivering the event after the call):
/// `td` position x y z, velocity x y z, heading, pitch, roll, verticalSpeed, ias, airspeed at the last touchdown;
/// `crash_warn` the warnings bits (HWARN order) at the crash. Written only, never read by the model.
#[derive(Clone, Copy, Debug, Default)]
pub struct HEmitSnap { pub td: [f64; 12], pub crash_warn: f64 }

/// Warning keys in `this.warnings` order (the reset emits 'off' in this order).
pub const HWARN: [Warn; 14] = [Warn::Stall, Warn::Overspeed, Warn::Gear, Warn::Bank, Warn::SinkRate, Warn::PullUp, Warn::LowRotor,
    Warn::HighRotor, Warn::Overtorque, Warn::Vrs, Warn::LowFuel, Warn::EngineFail, Warn::EngineFire, Warn::TailRotor];
pub mod hw {
    pub const STALL: usize = 0; pub const OVERSPEED: usize = 1; pub const BANK: usize = 3; pub const SINK_RATE: usize = 4;
    pub const PULL_UP: usize = 5; pub const LOW_ROTOR: usize = 6; pub const HIGH_ROTOR: usize = 7; pub const OVERTORQUE: usize = 8;
    pub const VRS: usize = 9; pub const LOW_FUEL: usize = 10; pub const ENGINE_FAIL: usize = 11; pub const ENGINE_FIRE: usize = 12;
    pub const TAIL_ROTOR: usize = 13;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HAction { Nav, Autopilot, Lights, Canopy, Sas, Afcs, Stabilator, Emergency, FireHandle, UnlimitedFuel, Other }

/// `trim(opts)`: { speed, climb, altitude (m MSL, default 0), zHub (default out of ground effect), guess }.
#[derive(Clone, Copy, Debug, Default)]
pub struct TrimOpts { pub speed: f64, pub climb: f64, pub altitude: Option<f64>, pub z_hub: Option<f64>, pub guess: Option<[f64; 6]> }

#[derive(Clone, Copy, Debug, Default)]
pub struct TrimOut {
    pub converged: bool, pub error: f64, pub speed: f64, pub collective: f64, pub c_lon: f64, pub c_lat: f64, pub c_ped: f64,
    pub pitch: f64, pub roll: f64, pub power: f64, pub torque: f64, pub power_available: f64, pub thrust: f64,
    pub ct_sigma: f64, pub mu: f64, pub tilt_lon: f64, pub tilt_lat: f64, pub vi: f64, pub vi_t: f64, pub tail_thrust: f64,
    pub main_rotor_power: f64, pub tail_rotor_power: f64, pub stabilator: f64, pub stall: f64, pub body_vel: [f64; 3],
    pub requested_speed: Option<f64>,
}
impl TrimOut { fn guess(&self) -> [f64; 6] { [self.collective, self.c_lon, self.c_lat, self.c_ped, self.pitch, self.roll] } }

/// `reset(start)`: { x, z, heading (rad), altitude? (m MSL: airborne trimmed at speed), speed? (m/s) }.
#[derive(Clone, Copy, Debug, Default)]
pub struct HStart { pub x: f64, pub z: f64, pub heading: f64, pub altitude: Option<f64>, pub speed: f64 }

#[derive(Clone, Copy, Debug)]
pub struct Inertia3 { pub x: f64, pub y: f64, pub z: f64 }

/// Spec numbers read outside deriveParams.
#[derive(Clone, Copy, Debug)]
pub struct HSpec {
    pub mass_empty: f64, pub mass_typical: f64, pub mass_max: f64, pub mass_fuel: f64,
    pub i_pitch: f64, pub i_yaw: f64, pub i_roll: f64,
    pub g_stroke: f64, pub g_rolling: f64, pub g_rough: f64, pub g_brake: f64, pub g_lateral: f64, pub g_hard: f64,
}

pub struct HelicopterModel {
    pub spec_json: Json,
    pub sp: HSpec,
    pub p: HParams,
    pub events: Events,
    // ---- public readable state ----
    pub position: Vec3, pub quaternion: Quat, pub velocity: Vec3, pub omega: Vec3,
    pub airspeed: f64, pub ias: f64, pub mach: f64, pub altitude: f64, pub agl: f64, pub heading: f64, pub pitch: f64,
    pub roll: f64, pub vertical_speed: f64, pub g_force: f64, pub aoa: f64, pub sideslip: f64, pub throttle: f64,
    pub on_ground: bool, pub stalled: bool, pub crashed: bool, pub crash_reason: HReason, pub crash_hit: Option<u32>,
    pub crash_cause: HCause, pub aileron: f64, pub elevator: f64, pub rudder: f64,
    pub engines: [HEngine; 2],
    pub brakes: f64, pub fuel: f64,
    /// the menu's "Sınırsız yakıt": no fuel burn until the next reset (`HAction::UnlimitedFuel`)
    pub fuel_unlimited: bool,
    pub warnings: [bool; 14],
    pub autopilot: HAutopilot,
    pub rotor_rpm: f64, pub collective: f64, pub torque: f64,
    /// input.js lever sync request (adopted and cleared by the input module)
    pub pending_throttle: Option<f64>,
    pub stabilator: f64, pub stabilator_auto: bool, pub vibration: f64, pub thrust: f64, pub power: f64,
    pub lights: HLights, pub doors: f64,
    pub afcs: Afcs,
    pub mass: f64, pub payload: f64,
    pub fail_info: HFailInfo,
    pub failures: FailureManager,
    pub emit_snap: HEmitSnap,
    // ---- internal state ----
    pub pos: Vec3, pub quat: Quat, pub prev_pos: Vec3, pub prev_quat: Quat,
    pub acc: f64,
    pub atm: HIsa,
    /// weather (src/flight/weather.js), None = still standard air (JS `_wx` null)
    pub wx: Option<Weather>,
    pub wx_agl: f64, pub wx_v: f64, pub oat_k: f64,
    pub s: HState,
    pub o: HOut,
    pub sens: HSens,
    pub pilot: HPilot,
    pub ctl: HCtl,
    pub eng_p: [f64; 2],
    pub gov_i: f64,
    pub wow: f64,
    pub visual: HVisual,
    pub vrs_n: [f64; 3],
    pub dyn_: bool,
    pub wheels: Vec<HWheel>,
    pub h_static: f64, pub s0: f64, pub bump: f64,
    pub structure: [HStruct; 7],
    pub hit_parts: [HHitPart; 4],
    pub reach: f64,
    pub fire: [HFire; 2],
    pub tr_fail: TrFail,
    pub tr_ped: f64,
    pub trim_mass: Option<f64>,
    pub trim_oat: f64,
    // _resetInternals fields
    pub low_col_at: f64,
    pub contact: bool, pub air_time: f64, pub no_contact_time: f64, pub ground_time: f64, pub takeoff_armed: bool,
    pub g_smooth: f64, pub load_acc: f64, pub load_n: f64,
    pub col: f64, pub lever_mode: LeverMode, pub lever_held: f64, pub lever_prev: Option<f64>, pub lever_written: Option<f64>,
    pub lever_before: Option<f64>, pub lever_restore: f64, pub lever_writable: bool, pub sync_lever: bool,
    pub lever_last: Option<f64>, pub lever_same: bool,
    pub hit_timer: f64, pub pull_up_timer: f64, pub step_count: u64,
    pub lever_pickup_prev: Option<f64>, pub surf_cg: f64,
    // undefined until first written in JS
    pub lever: f64, pub stuck: bool, pub agl_cg: f64, pub emerg_at: Option<u64>, pub surf_kind: SurfKind,
    // module scratch of helicopter.js that crosses function boundaries
    q_inv: Quat, vb: Vec3, fw: Vec3, tw: Vec3, ffric: Vec3, tfric: Vec3, fwd: Vec3, up: Vec3, n: Vec3, pw: Vec3, rw: Vec3,
    vc: Vec3, wf: Vec3, wl: Vec3, omega_w: Vec3, e1: Vec3, e2: Vec3, v1: Vec3, v2: Vec3, v3_: Vec3, hub_w: Vec3, coef: ClCd,
    /// assisted flight layer (src/flight/assist.js), created by set_assist(true); None = JS null
    pub assist: Option<crate::assist::HeliAssist>,
    // route following (src/nav): set_route() attaches a Route, `lnav.out` = the guidance (`nav`)
    pub route: Option<alloc::boxed::Box<Route>>,
    pub lnav: Lnav,
    /// `this.nav !== null`
    pub nav_present: bool,
    pub nav_in: NavIn,
}

struct C { main: bool, p: Vec3 }

fn load_shares(list: &[C]) -> Option<Vec<f64>> {
    let n = list.len();
    if n < 3 { return None; }
    if n == 3 {
        let mut a = [1.0, 1.0, 1.0, list[0].p.x, list[1].p.x, list[2].p.x, list[0].p.z, list[1].p.z, list[2].p.z];
        let mut bb = [1.0, 0.0, 0.0];
        if !solve_linear(&mut a, &mut bb, 3) { return None; }
        return Some(bb.to_vec());
    }
    let mm: [Vec<f64>; 3] = [list.iter().map(|_| 1.0).collect(), list.iter().map(|c| c.p.x).collect(), list.iter().map(|c| c.p.z).collect()];
    let mut mmt = [0.0f64; 9];
    for i in 0..3 { for j in 0..3 {
        let mut s = 0.0;
        for k in 0..n { s = s + mm[i][k] * mm[j][k]; }
        mmt[i * 3 + j] = s;
    } }
    let mut y = [1.0, 0.0, 0.0];
    if !solve_linear(&mut mmt, &mut y, 3) { return None; }
    Some((0..n).map(|k| y[0] * mm[0][k] + y[1] * mm[1][k] + y[2] * mm[2][k]).collect())
}

impl HelicopterModel {
    /// `createHelicopterModel(spec, { contacts })`. contacts: the rig contacts (JSON array of { name, kind?, position:
    /// {x,y,z} }) or Null.
    pub fn new(spec: Json, contacts: &Json) -> HelicopterModel { HelicopterModel::with_seed(spec, contacts, 0x9e3779b9) }

    /// `seed`: the random-failure scheduler's initial mulberry32 state (see FailureManager::new).
    pub fn with_seed(spec: Json, contacts: &Json, seed: u32) -> HelicopterModel {
        let p = derive_params(&spec);
        let mass = spec.get("mass");
        let inertia = spec.get("inertia");
        let g = spec.get("gear");
        let sp = HSpec {
            mass_empty: f(mass, "empty"), mass_typical: f(mass, "typical"), mass_max: f(mass, "max"), mass_fuel: f(mass, "fuel"),
            i_pitch: f(inertia, "pitch"), i_yaw: f(inertia, "yaw"), i_roll: f(inertia, "roll"),
            g_stroke: f(g, "stroke"), g_rolling: f(g, "rollingFriction"), g_rough: f(g, "rollingFrictionRough"),
            g_brake: f(g, "brakeFriction"), g_lateral: f(g, "lateralFriction"), g_hard: f(g, "hardLanding"),
        };
        let om0 = p.om0;
        let z = Vec3::ZERO;
        let mut md = HelicopterModel {
            sp, events: Events::default(), assist: None,
            route: None, lnav: Lnav::new(), nav_present: false,
            nav_in: NavIn { category: NavCat::Helicopter, bank_max: 20.0 * DEG, roll_time: 1.0, heading_gain: f64::NAN, on_ground: true, ..Default::default() },
            position: z, quaternion: Quat::IDENTITY, velocity: z, omega: z,
            airspeed: 0.0, ias: 0.0, mach: 0.0, altitude: 0.0, agl: 0.0, heading: 0.0, pitch: 0.0, roll: 0.0, vertical_speed: 0.0,
            g_force: 1.0, aoa: 0.0, sideslip: 0.0, throttle: 0.0, on_ground: true, stalled: false, crashed: false,
            crash_reason: HReason::None, crash_hit: None, crash_cause: HCause::None, aileron: 0.0, elevator: 0.0, rudder: 0.0,
            engines: [HEngine { running: true, ..Default::default() }; 2],
            brakes: 0.0, fuel: sp.mass_fuel, fuel_unlimited: false, warnings: [false; 14],
            autopilot: HAutopilot { on: false, altitude: 0.0, heading: 0.0, speed: 0.0, mode: HMode::None, radar: false, lnav: false },
            rotor_rpm: 1.0, collective: 0.0, torque: 0.0, pending_throttle: None,
            stabilator: 0.0, stabilator_auto: true, vibration: 0.0, thrust: 0.0, power: 0.0,
            lights: HLights { nav: true, strobe: true, beacon: true, landing: false, taxi: false }, doors: 0.0,
            afcs: Afcs::new(),
            mass: sp.mass_typical, payload: sp.mass_typical - sp.mass_empty - sp.mass_fuel,
            fail_info: HFailInfo { fire_index: -1, gear_alt_ok: true, glide_kt: 80.0, ..Default::default() },
            emit_snap: HEmitSnap::default(),
            failures: FailureManager::new(seed),
            pos: z, quat: Quat::IDENTITY, prev_pos: z, prev_quat: Quat::IDENTITY, acc: 0.0,
            atm: HIsa { rho: 1.225, t: 288.15, a: 340.3, sigma: 1.0, sigma_isa: 1.0 }, wx: None, wx_agl: 0.0, wx_v: 0.0, oat_k: 1.0,
            s: HState { om: om0, z_hub: 1e9, rho: 1.225, a_snd: 340.3, ..Default::default() },
            o: HOut { ny: 1.0, tau_i: 0.1, tau_it: 0.05, tau_f: 0.07, max_tilt: f64::NAN, ..Default::default() },
            sens: HSens { wow: 1.0, bq: 1.0, bp: 5.0, br: 1.0, acol: 15.0, nr: 1.0, on_ground: true, ..Default::default() },
            pilot: HPilot::default(),
            ctl: HCtl { c_lon: 0.0, c_lat: 0.0, c_ped: 0.0, collective: f64::NAN },
            eng_p: [0.0; 2], gov_i: 0.0, wow: 1.0, visual: HVisual::default(), vrs_n: [0.0; 3], dyn_: false,
            wheels: Vec::new(), h_static: 0.0, s0: 0.0, bump: 0.0,
            structure: [HStruct { r: z, reason: HReason::None }; 7],
            hit_parts: [HHitPart { r: z, rad: 0.0, label: HReason::None }; 4],
            reach: 11.0,
            fire: [HFire { delay: 30.0, ..Default::default() }; 2], tr_fail: TrFail::None, tr_ped: 0.0, trim_mass: None, trim_oat: 0.0,
            low_col_at: -1e9, contact: true, air_time: 0.0, no_contact_time: 0.0, ground_time: 0.0, takeoff_armed: true,
            g_smooth: 1.0, load_acc: 0.0, load_n: 0.0, col: 0.0, lever_mode: LeverMode::Direct, lever_held: 0.0, lever_prev: None,
            lever_written: None, lever_before: None, lever_restore: 0.0, lever_writable: true, sync_lever: false,
            lever_last: None, lever_same: false,
            hit_timer: 0.0, pull_up_timer: 0.0, step_count: 0, lever_pickup_prev: None, surf_cg: 0.0,
            lever: 0.0, stuck: false, agl_cg: 0.0, emerg_at: None, surf_kind: SurfKind::Ground,
            q_inv: Quat::IDENTITY, vb: z, fw: z, tw: z, ffric: z, tfric: z, fwd: z, up: z, n: z, pw: z, rw: z, vc: z, wf: z, wl: z,
            omega_w: z, e1: z, e2: z, v1: z, v2: z, v3_: z, hub_w: z, coef: ClCd::default(),
            p, spec_json: spec,
        };
        md.build_contacts(contacts);
        md.visual = HVisual {
            on_ground: true, gear_compression: alloc::vec![0.0; md.wheels.len()],
            rotor: HRotorVis { rpm: 1.0, omega: md.p.om0, tail_omega: md.p.om0 * md.p.gear_t, ..Default::default() },
            lights: md.lights, ..Default::default()
        };
        md.reset_internals();
        md
    }

    #[inline] pub fn emit(&mut self, ev: Ev, code: u16, a: &[f64]) { self.events.push(ev, code, a); }

    // -------------------------------------------------------------------------------------------- setup
    fn build_contacts(&mut self, rig: &Json) {
        let mut list: Vec<C> = rig.as_arr().iter().filter(|c| c.get("position").truthy()).map(|c| {
            let name = c.s("name").unwrap_or("");
            let kind = match c.s("kind") { Some(k) if !k.is_empty() => k, _ => if name.contains("tail") { "tail" } else if name.contains("nose") { "nose" } else { "main" } };
            let pp = c.get("position");
            C { main: kind == "main", p: v3(f(pp, "x"), f(pp, "y"), f(pp, "z")) }
        }).collect();
        let valid = |l: &[C]| -> bool {
            if l.len() < 3 { return false; }
            match load_shares(l) { Some(sh) => sh.iter().all(|&s| s > 0.03 && s < 0.9), None => false }
        };
        let g = self.spec_json.get("gear");
        if !valid(&list) {
            list = g.get("contacts").as_arr().iter().map(|c| { let p = arr3(c.get("position")); C { main: c.s("kind") == Some("main"), p: v3(p[0], p[1], p[2]) } }).collect();
        }
        let shares = load_shares(&list);
        let mut mn = f64::INFINITY;
        for c in &list { mn = m::min2(mn, c.p.y); }
        self.h_static = -mn;
        let s0 = f(g, "staticCompression");
        let bump = 0.3;
        self.s0 = s0; self.bump = bump;
        self.wheels = list.iter().enumerate().map(|(i, c)| HWheel {
            main: c.main, r_draw: c.p, r: v3(c.p.x, c.p.y - s0, c.p.z),
            share: shares.as_ref().map_or(f64::NAN, |s| s[i]), k: 0.0, c: 0.0, contact: false, load: 0.0, comp: 0.0,
            brake: c.main, castor: !c.main,
        }).collect();
        self.update_struts();
        let (hub, tp, rt) = (self.p.hub, self.p.tpos, self.p.rt);
        let st = |x: f64, y: f64, z: f64, reason: HReason| HStruct { r: v3(x, y, z), reason };
        self.structure = [
            st(0.0, -1.0, -5.3, HReason::NoseStruck),
            st(0.0, -1.3, -0.5, HReason::BodyStruck),
            st(0.0, -0.6, 5.0, HReason::TailConeStruck),
            st(tp[0] + rt * self.p.tdy, tp[1] - rt * self.p.tdx, tp[2], HReason::TailRotorStruck),
            st(-2.2, -0.2, 8.8, HReason::StabStruck),
            st(2.2, -0.2, 8.8, HReason::StabStruck),
            st(0.0, hub[1] + 0.4, hub[2], HReason::Inverted),
        ];
        self.reach = 11.0;
        self.hit_parts = [
            HHitPart { r: v3(0.0, 0.1, -0.5), rad: 1.3, label: HReason::BodyHit },
            HHitPart { r: v3(0.0, -0.2, -4.4), rad: 1.0, label: HReason::BodyHit },
            HHitPart { r: v3(0.0, 0.6, 4.5), rad: 0.8, label: HReason::TailHit },
            HHitPart { r: v3(tp[0], tp[1], tp[2]), rad: rt + 0.1, label: HReason::TailRotorHit },
        ];
    }

    pub(crate) fn update_struts(&mut self) {
        let w_ = self.mass * G;
        let (s0, bump, mass) = (self.s0, self.bump, self.mass);
        for w in self.wheels.iter_mut() {
            w.k = (w.share * w_) / (s0 * (1.0 + m::pow(s0 / bump, 2.0)));
            w.c = 2.0 * 0.7 * m::sqrt(w.k * w.share * mass);
        }
    }

    pub fn inertia(&self) -> Inertia3 {
        let f = self.mass / self.sp.mass_typical;
        Inertia3 { x: self.sp.i_pitch * f, y: self.sp.i_yaw * f, z: self.sp.i_roll * f }
    }

    /// Change the gross weight (kg, fuel kept); the payload absorbs the difference.
    pub fn set_mass(&mut self, kg: f64) {
        let mm = clamp(kg, self.sp.mass_empty + 100.0, self.sp.mass_max + 500.0);
        self.payload = mm - self.sp.mass_empty - self.fuel;
        self.mass = mm;
        self.update_struts();
        self.compute_hover_trim();
    }

    pub(crate) fn reset_internals(&mut self) {
        let om0 = self.p.om0;
        self.velocity.set(0.0, 0.0, 0.0);
        self.omega.set(0.0, 0.0, 0.0);
        self.acc = 0.0;
        self.crashed = false; self.crash_reason = HReason::None; self.crash_hit = None; self.crash_cause = HCause::None; self.low_col_at = -1e9;
        self.stalled = false; self.on_ground = true;
        self.contact = true; self.air_time = 0.0; self.no_contact_time = 0.0; self.ground_time = 0.0; self.takeoff_armed = true;
        self.g_smooth = 1.0; self.load_acc = 0.0; self.load_n = 0.0;
        self.s.om = om0; self.s.a_lon = 0.0; self.s.a_lat = 0.0; self.s.vi = 0.0; self.s.vi_t = 0.0;
        self.col = 0.0; self.lever_mode = LeverMode::Direct; self.lever_held = 0.0; self.lever_prev = None; self.lever_written = None;
        self.lever_before = None; self.lever_restore = 0.0; self.lever_writable = true; self.sync_lever = false;
        self.lever_last = None; self.lever_same = false; self.pilot.lever_delta = 0.0;
        self.wow = 1.0; self.hit_timer = 0.0; self.pull_up_timer = 0.0;
        self.step_count = 0;
        self.lever_pickup_prev = None; self.surf_cg = 0.0;
        for i in 0..HWARN.len() {
            if self.warnings[i] { self.warnings[i] = false; self.emit(Ev::Warning, HWARN[i] as u16, &[0.0]); }
        }
        for w in self.wheels.iter_mut() { w.contact = false; w.load = 0.0; w.comp = 0.0; }
        self.afcs.disengage();
        self.autopilot.on = false; self.autopilot.mode = HMode::None;
    }

    // -------------------------------------------------------------------------------------------- aerodynamics
    /// Main rotor with the given flapping/inflow states; writes forces/moments (body) and targets into o.
    pub(crate) fn main_rotor_eval(&mut self, a_lon: f64, a_lat: f64, vi: f64) {
        let pp = &self.p;
        let s = &self.s;
        let o = &mut self.o;
        let om = m::max2(s.om, 0.5);
        let or_ = om * pp.r;
        let rho = s.rho;
        let rho_a = rho * pp.a;
        let q0 = rho_a * or_ * or_;
        let [hx, hy, hz] = pp.hub;
        let vhx = s.vx + (s.wy * hz - s.wz * hy);
        let vhy = s.vy + (s.wz * hx - s.wx * hz);
        let vhz = s.vz + (s.wx * hy - s.wy * hx);
        let p = -s.wz;
        let q = s.wx;
        let tl = m::tan(a_lon);
        let tt = m::tan(a_lat);
        let (mut nx, mut ny, mut nz) = (tt, pp.sy + tl * pp.fy, pp.sz + tl * pp.fz);
        let nl = m::hypot3(nx, ny, nz);
        nx /= nl; ny /= nl; nz /= nl;
        let vn = vhx * nx + vhy * ny + vhz * nz;
        let (ipx, ipy, ipz) = (vhx - vn * nx, vhy - vn * ny, vhz - vn * nz);
        let u = m::hypot3(ipx, ipy, ipz);
        let mu = u / or_;
        let mu2 = mu * mu;
        let lam = (vn + vi) / or_;
        let th75 = pp.th_min + s.col * (pp.th_max - pp.th_min);
        let th0 = th75 - 0.75 * pp.twist;
        let bt = B_TIP;
        let b2 = bt * bt;
        let b3 = b2 * bt;
        let b4 = b2 * b2;
        let sa2 = 0.5 * pp.sigma * pp.a_lift;
        let mut ct = sa2 * (th0 * (b3 / 3.0 + (bt * mu2) / 2.0) + pp.twist * (b4 / 4.0 + (b2 * mu2) / 4.0) - (lam * b2) / 2.0);
        let onset = m::max2(0.0, pp.stall_c0 - pp.stall_c2 * mu2 - pp.stall_c4 * mu2 * mu2);   // (max2: a NaN stays one, as in JS)
        let cts = ct / pp.sigma;
        let mut sev = 0.0;
        if cts > onset {
            let x = (cts - onset) / pp.stall_w;
            sev = x;
            ct = pp.sigma * (onset + pp.stall_w * m::tanh(x));
        } else if cts < -0.08 {
            ct = pp.sigma * (-0.08 - 0.02 * m::tanh((-0.08 - cts) / 0.02));
        }
        let mut t = q0 * ct;
        let mut vrs = 0.0;
        if self.dyn_ && t > 0.0 {
            let vh0 = m::sqrt(t / (2.0 * rho_a));
            let xv = vn / vh0;
            let mv = u / vh0;
            vrs = m::max2(0.0, 1.0 - m::abs(xv + 1.1) / 0.8) * (1.0 - smoothstep(0.4, 1.0, mv));
            if vrs > 0.0 { t *= 1.0 + 0.15 * vrs * self.vrs_n[0]; }
        }
        o.vrs = vrs;
        let vh = m::sqrt(m::abs(t) / (2.0 * rho_a));
        let mut viss = 0.0;
        if vh > 0.05 {
            let ge = ground_effect(s.z_hub, pp.r, u, vh);
            viss = if t >= 0.0 { vh * induced_ratio(vn / vh, u / vh) * ge } else { -vh * induced_ratio(-vn / vh, u / vh) * ge };
        }
        let flapback = (2.0 * mu * ((4.0 / 3.0) * th0 + pp.twist - lam)) / (1.0 - 0.5 * mu2);
        let kb = pp.kb0 * m::pow(om / pp.om0, 2.0);
        let coning = clamp(((t / pp.nb) * 0.7 * pp.r - pp.blade_mass * G * (pp.r - pp.e) * 0.5) / (pp.ib * om * om + kb / pp.nb + 1.0), -0.04, 0.2);
        let lam_i = vi / or_;
        let chi = m::atan2(mu, m::max2(lam, 1e-3));
        let transverse = (4.0 / 3.0) * (1.0 - 1.8 * mu2) * m::tan(chi / 2.0) * m::max2(lam_i, 0.0);
        let sev_c = m::min2(sev, 3.0);
        let sev_m = 2.0 * m::tanh(sev / 2.0);
        let om_g = m::max2(om, 0.3 * pp.om0);
        o.tgt_lon = s.c_lon * pp.blon - flapback + p / om_g - 0.017 * sev_m;
        o.tgt_lat = s.c_lat * pp.blat + ((4.0 / 3.0) * mu * coning) / (1.0 + 0.5 * mu2) + m::max2(transverse, 0.0) + q / om_g - 0.014 * sev_m;
        o.tau_f = 16.0 / (pp.lock_base * rho * om_g);
        if vrs > 0.0 { o.tgt_lon += 0.03 * vrs * self.vrs_n[1]; o.tgt_lat += 0.03 * vrs * self.vrs_n[2]; }
        o.max_tilt = 0.03 + 0.42 * smoothstep(0.25, 0.7, om / pp.om0);
        let abar = (6.0 * ct) / (pp.sigma * pp.a_lift);
        let mat = ((1.0 + mu) * or_) / s.a_snd;
        let dm = m::max2(0.0, mat - pp.mdd);
        let cd = pp.cd0 + pp.cd2 * m::min2(abar * abar, 0.04) + pp.k_comp * dm * dm + 0.015 * m::tanh(sev / 1.5);
        let cq = ct * lam + ((pp.sigma * cd) / 8.0) * (1.0 + 4.65 * mu2);
        let qq = q0 * pp.r * cq;
        let hf = (q0 * pp.sigma * cd * mu) / 4.0;
        let (mut fx, mut fy, mut fz) = (t * nx, t * ny, t * nz);
        if u > 1e-4 { fx -= (hf * ipx) / u; fy -= (hf * ipy) / u; fz -= (hf * ipz) / u; }
        o.fx = fx; o.fy = fy; o.fz = fz;
        o.mx = hy * fz - hz * fy - kb * a_lon;
        o.my = hz * fx - hx * fz;
        o.mz = hx * fy - hy * fx - kb * a_lat;
        o.t = t; o.ct = t / q0; o.mu = mu; o.lam = lam; o.vn = vn; o.u = u; o.vh = vh; o.viss = viss;
        o.tau_i = clamp(0.849 / (4.0 * om * m::max2(m::sqrt(mu2 + lam * lam), 0.02)), 0.02, 0.3);
        o.pmr = qq * om; o.qmr = qq; o.sev = sev; o.coning = coning; o.kb = kb; o.nx = nx; o.ny = ny; o.nz = nz;
        o.skew = if vn + vi > 0.3 { u / (vn + vi) } else { 50.0 };
        let dctdth = sa2 * (b3 / 3.0 + (bt * mu2) / 2.0);
        let relief = 1.0 / (1.0 + (sa2 * b2 * 0.5) / m::max2(2.0 * m::sqrt(mu2 + lam * lam), 0.02));
        o.dtdcol = q0 * dctdth * (pp.th_max - pp.th_min) * relief;
        o.stall = sev_c;
    }

    /// Tail rotor with inflow state viT: adds force/moment into o (accumulate).
    pub(crate) fn tail_rotor_eval(&mut self, vi_t: f64) {
        let o = &mut self.o;
        if self.tr_fail == TrFail::Drive {
            o.ttr = 0.0; o.ptr = 0.0; o.viss_t = 0.0; o.th_t = 0.0; o.tau_it = 0.05; o.dttrdped = 1.0;
            return;
        }
        let pp = &self.p;
        let s = &self.s;
        let om = m::max2(s.om, 0.5) * pp.gear_t;
        let or_ = om * pp.rt;
        let rho = s.rho;
        let rho_a = rho * pp.at;
        let q0 = rho_a * or_ * or_;
        let [tx, ty, tz] = pp.tpos;
        let (dx, dy) = (pp.tdx, pp.tdy);
        let vtx = s.vx + (s.wy * tz - s.wz * ty);
        let vty = s.vy + (s.wz * tx - s.wx * tz);
        let vtz = s.vz + (s.wx * ty - s.wy * tx);
        let vn = vtx * dx + vty * dy;
        let u = m::hypot3(vtx - vn * dx, vty - vn * dy, vtz);
        let mu = u / or_;
        let mu2 = mu * mu;
        let lam = (vn + vi_t) / or_;
        let th_t = clamp(pp.th_t0 + pp.th_tmix * s.col - pp.th_trange * s.c_ped, pp.th_tmin, pp.th_tmax);
        let th0 = th_t - 0.75 * pp.twist_t;
        let bt = B_TIP;
        let b2 = bt * bt;
        let b3 = b2 * bt;
        let b4 = b2 * b2;
        let sa2 = 0.5 * pp.sigma_t * pp.a_t;
        let mut ct = sa2 * (th0 * (b3 / 3.0 + (bt * mu2) / 2.0) + pp.twist_t * (b4 / 4.0 + (b2 * mu2) / 4.0) - (lam * b2) / 2.0);
        let lim = 0.18 * pp.sigma_t;
        if m::abs(ct) > lim { ct = m::sign(ct) * (lim + 0.03 * pp.sigma_t * m::tanh((m::abs(ct) - lim) / (0.03 * pp.sigma_t))); }
        let t = q0 * ct;
        let vh = m::sqrt(m::abs(t) / (2.0 * rho_a));
        let mut viss = 0.0;
        if vh > 0.05 { viss = if t >= 0.0 { vh * induced_ratio(vn / vh, u / vh) } else { -vh * induced_ratio(-vn / vh, u / vh) }; }
        let abar = (6.0 * ct) / (pp.sigma_t * pp.a_t);
        let cd = pp.cd0_t + 0.3 * abar * abar;
        let cq = ct * lam + ((pp.sigma_t * cd) / 8.0) * (1.0 + 4.65 * mu2);
        let (fx, fy) = (t * dx, t * dy);
        o.fx += fx; o.fy += fy;
        o.mx += -tz * fy;
        o.my += tz * fx;
        o.mz += tx * fy - ty * fx;
        o.ttr = t; o.ptr = q0 * pp.rt * cq * om; o.viss_t = viss; o.th_t = th_t;
        o.tau_it = clamp(0.849 / (4.0 * om * m::max2(m::sqrt(mu2 + lam * lam), 0.02)), 0.01, 0.2);
        let dct = sa2 * (b3 / 3.0) / (1.0 + (sa2 * b2 * 0.5) / m::max2(2.0 * m::abs(lam), 0.03));
        o.dttrdped = q0 * dct * pp.th_trange;
    }

    /// Fuselage, stabilator and fin (accumulate into o).
    pub(crate) fn airframe_eval(&mut self) {
        let pp = &self.p;
        let s = &self.s;
        let o = &mut self.o;
        let coef = &mut self.coef;
        let rho = s.rho;
        let (vx, vy, vz) = (s.vx, s.vy, s.vz);
        let v = m::hypot3(vx, vy, vz);
        let hq = 0.5 * rho;
        o.fx -= hq * pp.fdx * v * vx;
        o.fy -= hq * pp.fdy * v * vy;
        o.fz -= hq * pp.fdz * v * vz;
        let dl = pp.download * m::max2(o.t, 0.0) * m::exp(-m::pow(o.u / m::max2(o.vh, 1.0), 2.0));
        o.fy -= dl;
        if v > 2.0 {
            let qbar = hq * v * v;
            let alpha = m::atan2(-vy, -vz);
            let beta = m::asin(clamp(vx / v, -1.0, 1.0));
            o.mx += qbar * pp.vol_p * 0.5 * m::sin(2.0 * alpha) * smoothstep(2.0, 12.0, v);
            o.my += qbar * pp.vol_y * 0.5 * m::sin(2.0 * beta) * smoothstep(2.0, 12.0, v);
        }
        // stabilator (in the main-rotor wake at transition speeds)
        {
            let [x, y, z] = pp.hpos;
            let tan_chi = o.skew;
            let wake = smoothstep(0.35, 1.0, tan_chi) * (1.0 - smoothstep(7.0, 14.0, tan_chi));
            let w = 1.6 * m::max2(s.vi, 0.0) * wake;
            o.wake = wake;
            let lvy = vy + (s.wz * x - s.wx * z) + w;
            let lvz = vz + (s.wx * y - s.wy * x);
            let v2 = lvy * lvy + lvz * lvz;
            if v2 > 0.01 {
                let vl = m::sqrt(v2);
                let alpha = m::atan2(-lvy, -lvz) + s.stab;
                surface_coefficients(alpha, pp.cla_h, 16.0 * DEG, pp.ar_h, coef);
                let qd = hq * v2 * 0.9 * pp.sh;
                let (l, d) = (qd * coef.cl, qd * coef.cd);
                let (dy, dz) = (lvy / vl, lvz / vl);
                let fy = -d * dy + l * -dz;
                let fz = -d * dz + l * dy;
                o.fy += fy; o.fz += fz;
                o.mx += y * fz - z * fy;
                o.my += -x * fz;
                o.mz += x * fy;
            }
        }
        // vertical fin (cambered: side force toward +X unloads the tail rotor in forward flight)
        {
            let [x, y, z] = pp.vpos;
            let lvx = vx + (s.wy * z - s.wz * y);
            let lvz = vz + (s.wx * y - s.wy * x);
            let v2 = lvx * lvx + lvz * lvz;
            if v2 > 0.01 {
                let vl = m::sqrt(v2);
                let fwd = smoothstep(0.0, 0.5, -lvz / vl);
                let alpha = m::atan2(lvx, -lvz) - pp.fin_camber * fwd;
                surface_coefficients(alpha, pp.cla_v, 18.0 * DEG, pp.ar_v, coef);
                let qd = hq * v2 * 0.9 * pp.sv;
                let (l, d) = (qd * coef.cl, qd * coef.cd);
                let (dx, dz) = (lvx / vl, lvz / vl);
                let fx = -d * dx + l * dz;
                let fz = -d * dz - l * dx;
                o.fx += fx; o.fz += fz;
                o.mx += y * fz;
                o.my += z * fx - x * fz;
                o.mz += -y * fx;
            }
        }
    }

    /// Full aerodynamic evaluation. h > 0: dynamic (advances flapping and inflow states by h); h = 0: steady state.
    pub(crate) fn aero(&mut self, h: f64) {
        let p = -self.s.wz;
        let q = self.s.wx;
        self.dyn_ = h > 0.0;
        if h > 0.0 {
            let (a, bb, c, d) = (self.s.a_lon, self.s.a_lat, self.s.vi, self.s.vi_t);
            self.main_rotor_eval(a, bb, c);
            self.tail_rotor_eval(d);
            self.airframe_eval();
            let (o, s) = (&self.o, &mut self.s);
            let k_f = m::exp(-h / o.tau_f);
            let mut t_lon = o.tgt_lon + o.tau_f * q;
            let mut t_lat = o.tgt_lat - o.tau_f * p;
            if let Some(a) = self.wx.as_ref().and_then(|w| w.air.as_ref()) {
                let (sp, cp) = (m::sin(self.sens.psi), m::cos(self.sens.psi));
                let om = m::max2(s.om, 0.3 * self.p.om0);
                t_lon -= (a.gx * cp + a.gz * sp) / om;
                t_lat += (a.gx * sp - a.gz * cp) / om;
            }
            s.a_lon = t_lon + (s.a_lon - t_lon) * k_f;
            s.a_lat = t_lat + (s.a_lat - t_lat) * k_f;
            s.a_lon = clamp(s.a_lon, -o.max_tilt, o.max_tilt); s.a_lat = clamp(s.a_lat, -o.max_tilt, o.max_tilt);
            s.vi = o.viss + (s.vi - o.viss) * m::exp(-h / o.tau_i);
            s.vi_t = o.viss_t + (s.vi_t - o.viss_t) * m::exp(-h / o.tau_it);
            return;
        }
        let (mut a_lon, mut a_lat, mut vi, mut vi_t) = (self.s.a_lon, self.s.a_lat, self.s.vi, self.s.vi_t);
        for it in 0..80 {
            self.main_rotor_eval(a_lon, a_lat, vi);
            let o = &self.o;
            let n_lon = clamp(o.tgt_lon + o.tau_f * q, -0.45, 0.45);
            let n_lat = clamp(o.tgt_lat - o.tau_f * p, -0.45, 0.45);
            let dv = o.viss - vi;
            a_lon = n_lon; a_lat = n_lat; vi += 0.6 * dv;
            if it > 5 && m::abs(dv) < 1e-7 { break; }
        }
        for it in 0..60 {
            self.tail_rotor_eval(vi_t);
            let dv = self.o.viss_t - vi_t;
            vi_t += 0.6 * dv;
            if it > 5 && m::abs(dv) < 1e-7 { break; }
        }
        self.s.a_lon = a_lon; self.s.a_lat = a_lat; self.s.vi = vi; self.s.vi_t = vi_t;
        self.main_rotor_eval(a_lon, a_lat, vi);
        self.tail_rotor_eval(vi_t);
        self.airframe_eval();
    }

    pub(crate) fn stabilator_angle(&self, ias_kt: f64, collective: f64, q_deg_s: f64) -> f64 {
        let pp = &self.p;
        if !self.stabilator_auto { return 0.0; }
        let mut a = stab_schedule_deg(&pp.stab_sched, ias_kt) * DEG;
        let hi = smoothstep(25.0, 45.0, ias_kt);
        a += hi * pp.stab_col * (collective - 0.5);
        a += hi * pp.stab_q * q_deg_s * DEG;
        clamp(a, pp.stab_min, pp.stab_max)
    }

    // -------------------------------------------------------------------------------------------- trim
    /// Steady trim (collective, cyclic, pedal, pitch, roll with all accelerations zero), continuation in airspeed above
    /// 20 m/s.
    pub fn trim(&mut self, opts: &TrimOpts) -> TrimOut {
        let v = or(opts.speed, 0.0);   // `opts.speed || 0`
        if opts.guess.is_none() && v > 20.0 {
            let mut t = self.trim_solve(&TrimOpts { speed: 0.0, ..*opts });
            let (mut vv, mut dv) = (0.0, 5.0);
            while vv < v && t.converged {
                let vn = m::min2(v, vv + dv);
                let tn = self.trim_solve(&TrimOpts { speed: vn, guess: Some(t.guess()), ..*opts });
                if tn.converged { t = tn; vv = vn; dv = m::min2(dv * 1.5, 10.0); }
                else if dv > 0.3 { dv *= 0.4; }
                else { break; }
            }
            if vv < v { t.converged = false; t.requested_speed = Some(v); }
            return t;
        }
        self.trim_solve(opts)
    }

    #[allow(clippy::too_many_arguments)]
    fn eval_res(&mut self, xx: &[f64; 6], out: &mut [f64; 6], v: f64, climb: f64, mass: f64, i: Inertia3, sq: f64) {
        self.s.col = xx[0]; self.s.c_lon = xx[1]; self.s.c_lat = xx[2]; self.s.c_ped = xx[3];
        let (th, ph) = (xx[4], xx[5]);
        let mut q_trim = Quat::IDENTITY;
        q_trim.set_from_euler_yxz(th, 0.0, -ph);
        let mut q_inv = q_trim;
        q_inv.invert();
        let mut v1 = v3(0.0, climb, -v);
        v1.apply_quaternion(&q_inv);
        self.s.vx = v1.x; self.s.vy = v1.y; self.s.vz = v1.z;
        self.s.stab = self.stabilator_angle((m::max2(0.0, -v1.z) * sq) / KT, xx[0], 0.0);
        self.aero(0.0);
        let mut v2 = v3(0.0, -mass * G, 0.0);
        v2.apply_quaternion(&q_inv);
        let o = &self.o;
        let pp = &self.p;
        let qsh = o.pmr / pp.om0;
        let my_s = -qsh * pp.sy;
        let mz_s = -qsh * pp.sz;
        out[0] = (o.fx + v2.x) / mass;
        out[1] = (o.fy + v2.y) / mass;
        out[2] = (o.fz + v2.z) / mass;
        out[3] = (o.mx / i.x) * 5.0;
        out[4] = ((o.my + my_s) / i.y) * 5.0;
        out[5] = ((o.mz + mz_s) / i.z) * 5.0;
    }

    pub fn trim_solve(&mut self, opts: &TrimOpts) -> TrimOut {
        let (v, climb) = (or(opts.speed, 0.0), or(opts.climb, 0.0));   // `|| 0`
        let dt_oat = self.oat_dev();
        isa_dt(opts.altitude.unwrap_or(0.0), &mut self.atm, dt_oat);
        let saved = self.s;
        self.s.rho = self.atm.rho; self.s.a_snd = self.atm.a; self.s.om = self.p.om0; self.s.z_hub = opts.z_hub.unwrap_or(1e9);
        self.s.wx = 0.0; self.s.wy = 0.0; self.s.wz = 0.0;
        let mass = self.mass;
        let i = self.inertia();
        let mut x = [0.6, 0.0, 0.0, 0.0, 3.0 * DEG, 0.0];
        if let Some(g) = opts.guess { x = g; } else if v > 20.0 { x[1] = 0.4; x[4] = -2.0 * DEG; }
        let sq = m::sqrt(self.atm.sigma);
        let mut res = [0.0f64; 6];
        let mut jm = [0.0f64; 36];
        let (mut r0, mut r1, mut xx) = ([0.0f64; 6], [0.0f64; 6], [0.0f64; 6]);
        let step = [0.08, 0.1, 0.1, 0.1, 0.05, 0.05];
        let mut converged = false;
        let mut err = 1e9;
        for _iter in 0..60 {
            self.eval_res(&x, &mut r0, v, climb, mass, i, sq);
            err = hypot6(&r0);
            if err < 1e-6 { converged = true; break; }
            for j in 0..6 {
                xx = x;
                let d = if j < 4 { 1e-4 } else { 1e-5 };
                xx[j] += d;
                self.eval_res(&xx, &mut r1, v, climb, mass, i, sq);
                for k in 0..6 { jm[k * 6 + j] = (r1[k] - r0[k]) / d; }
            }
            let mut bb = [0.0f64; 6];
            for k in 0..6 { bb[k] = -r0[k]; }
            let mut a = jm;
            if !solve_linear(&mut a, &mut bb, 6) { break; }
            let mut scale = 1.0;
            for k in 0..6 { scale = m::min2(scale, step[k] / m::max2(m::abs(bb[k]), 1e-12)); }
            let mut accepted = false;
            for _k in 0..8 {
                for k in 0..6 { xx[k] = x[k] + bb[k] * scale; }
                xx[0] = clamp(xx[0], -0.1, 1.2);
                self.eval_res(&xx, &mut r1, v, climb, mass, i, sq);
                if hypot6(&r1) < err { accepted = true; break; }
                scale *= 0.5;
            }
            x = xx;
            if !accepted && scale < 1e-3 { break; }
        }
        self.eval_res(&x, &mut res, v, climb, mass, i, sq);
        let (o, s, pp) = (&self.o, &self.s, &self.p);
        let pshaft = (o.pmr + o.ptr + pp.pacc) / pp.eta;
        let out = TrimOut {
            converged, error: err, speed: v, collective: x[0], c_lon: x[1], c_lat: x[2], c_ped: x[3], pitch: x[4], roll: x[5],
            power: pshaft, torque: pshaft / pp.pxmsn, power_available: 2.0 * pp.peng * m::pow(self.atm.sigma_isa, pp.lapse) * self.oat_k,
            thrust: o.t, ct_sigma: o.ct / pp.sigma, mu: o.mu, tilt_lon: s.a_lon, tilt_lat: s.a_lat, vi: s.vi, vi_t: s.vi_t,
            tail_thrust: o.ttr, main_rotor_power: o.pmr, tail_rotor_power: o.ptr, stabilator: s.stab / DEG, stall: o.sev,
            body_vel: [s.vx, s.vy, s.vz], requested_speed: None,
        };
        self.s = saved;
        out
    }

    pub(crate) fn compute_hover_trim(&mut self) -> TrimOut {
        let t = self.trim(&TrimOpts { speed: 0.0, altitude: Some(0.0), ..Default::default() });
        if t.converged {
            let ht = &mut self.afcs.hover_trim;
            ht.c_lon = t.c_lon; ht.c_lat = t.c_lat; ht.c_ped = t.c_ped; ht.theta = t.pitch; ht.phi = t.roll; ht.collective = t.collective;
        }
        let oat = self.oat_dev();   // (the table is at sea level: a hot / cold day changes it)
        if self.trim_mass != Some(self.mass) || self.trim_oat != oat {
            let mut tp = [0.0f64; 19];
            let mut g = if t.converged { Some(t.guess()) } else { None };
            let mut last = t.pitch;
            for i in 0..tp.len() {
                let ti = if i == 0 { t } else { self.trim_solve(&TrimOpts { speed: i as f64 * 5.0, altitude: Some(0.0), guess: g, ..Default::default() }) };
                if ti.converged { g = Some(ti.guess()); last = ti.pitch; }
                tp[i] = last;
            }
            self.afcs.trim_pitch = tp.to_vec();
            self.trim_mass = Some(self.mass); self.trim_oat = oat;
        }
        t
    }

    // -------------------------------------------------------------------------------------------- reset
    /// Weather (helicopter.js setWeather): None = off. Kept across resets (a reset re-seeds the turbulence).
    pub fn set_weather(&mut self, cfg: Option<WeatherCfg>, clouds: Option<CloudsCfg>) {
        let was_windy = self.wx.as_ref().map_or(false, |w| w.windy);
        let size = 2.0 * self.p.r;
        let was = self.wx.take();
        self.wx = cfg.map(|c| Weather::new(c, clouds, size, was));
        self.oat_k = match cfg { Some(c) => clamp(1.0 - 0.008 * c.oat_dev_c, 0.7, 1.05), None => 1.0 };   // turboshaft power vs OAT
        // moving air on / off only (a calm setting changes no sensor)
        if was_windy || self.wx.as_ref().map_or(false, |w| w.windy) { self.sample_sens(); }
    }

    /// AFCS sensors from the present state between steps (helicopter.js _sampleSens): an AP engaged after a reset /
    /// weather change in the same frame captures the new state.
    pub(crate) fn sample_sens(&mut self) {
        let e = EulerYXZ::from_quaternion(&self.quat);
        let (theta, phi, psi) = (e.x, -e.z, -e.y);
        let agl = self.agl_cg;   // (the readouts': the surface under the present position)
        let vel = self.velocity;
        let mut vb = vel;
        let mut wv = Vec3::default();
        if let Some(wx) = self.wx.as_ref() { wv = wx.wind_at(agl); vb.sub(&wv); }
        let mut qi = self.quat; qi.invert();
        vb.apply_quaternion(&qi);
        let v = vb.length();
        let (sps, cps) = (m::sin(psi), m::cos(psi));
        let gs_f = vel.x * sps - vel.z * cps;
        let gs_r = vel.x * cps + vel.z * sps;
        let wxon = self.wx.as_ref().map_or(false, |w| w.windy);
        let sn = &mut self.sens;
        sn.theta = theta; sn.phi = phi; sn.psi = psi; sn.p = -self.omega.z; sn.q = self.omega.x; sn.r = -self.omega.y;
        sn.v = v; sn.gs_f = gs_f; sn.gs_r = gs_r;
        sn.vg = if wxon { m::hypot2(vel.x, vel.z) } else { v };
        sn.u_air_f = if wxon { (vel.x - wv.x) * sps - (vel.z - wv.z) * cps } else { gs_f };
        sn.vz = vel.y; sn.alt = self.pos.y; sn.agl = agl; sn.x = self.pos.x; sn.z = self.pos.z;
        sn.beta = if v > 5.0 { m::asin(clamp(vb.x / v, -1.0, 1.0)) } else { 0.0 };
        sn.wow = self.wow; sn.collective = self.col; sn.on_ground = self.contact;
    }

    /// Current wind at the helicopter (world m/s, gust included); zero without weather.
    pub fn wind_at(&self) -> Vec3 {
        match self.wx.as_ref() { Some(wx) => wx.wind_at(self.wx_agl), None => Vec3::default() }
    }

    #[inline]
    pub(crate) fn oat_dev(&self) -> f64 { match self.wx.as_ref() { Some(wx) => wx.cfg.oat_dev_c, None => 0.0 } }

    pub fn reset(&mut self, start: &HStart, mut world: Option<&mut dyn World>) {
        let w = &mut world;
        self.events.clear();
        self.failures_reset();
        self.reset_internals();
        if let Some(wx) = self.wx.as_mut() { wx.reset(); }
        self.wx_agl = 0.0; self.wx_v = 0.0;
        self.fuel = self.sp.mass_fuel;
        self.fuel_unlimited = false;
        self.mass = self.sp.mass_empty + self.payload + self.fuel;
        for en in self.engines.iter_mut() { en.running = true; }
        self.update_struts();
        self.compute_hover_trim();
        let heading = or(start.heading, 0.0);
        let (x, z) = (or(start.x, 0.0), or(start.z, 0.0));
        let ground = ground_at(w, x, z);
        let om0 = self.p.om0;
        match start.altitude {
            None => {
                self.quat.set_from_axis_angle(&AXIS_Y, -heading);
                let mut g = ground;
                for i in 0..self.wheels.len() {
                    let mut v1 = self.wheels[i].r_draw;
                    v1.apply_quaternion(&self.quat);
                    g = m::max2(g, self.surface_at(w, x + v1.x, z + v1.z, 1e9));
                }
                self.pos.set(x, g + self.h_static, z);
                if let Some(wx) = self.wx.as_mut() { wx.air_start(&self.pos, 0.0); }
                self.col = 0.0;
                self.lever_mode = LeverMode::Pickup; self.lever_held = 0.0; self.sync_lever = true; self.pending_throttle = Some(0.0);
                let ht = self.afcs.hover_trim;
                let s = &mut self.s;
                s.om = om0; s.a_lon = 0.0; s.a_lat = 0.0; s.vi = 0.0; s.vi_t = 0.0; s.col = 0.0; s.c_lon = ht.c_lon; s.c_lat = ht.c_lat; s.c_ped = 0.0;
                self.init_env_at(w);
                self.afcs.reset(None, heading, false);
                let s = &mut self.s;
                s.vx = 0.0; s.vy = 0.0; s.vz = 0.0; s.wx = 0.0; s.wy = 0.0; s.wz = 0.0;
                self.s.stab = self.stabilator_angle(0.0, 0.0, 0.0);
                self.aero(0.0);
                self.contact = true; self.on_ground = true; self.wow = 1.0;
                self.air_time = 0.0; self.ground_time = 5.0; self.takeoff_armed = true;
            }
            Some(altitude) => {
                let speed = m::max2(0.0, or(start.speed, 0.0));
                let agl0 = altitude - ground;
                let alt = ground + m::max2(agl0, 20.0);
                let z_hub = alt - ground + self.p.hub[1];
                // weather: the start speed stays over the ground (speed 0 = a hover over the point); the trim takes the
                // airspeed along the nose (head wind adds to it; the cross part is left to the AFCS)
                let mut hw = 0.0;
                let mut wv = Vec3::default();
                if self.wx.is_some() {
                    self.wx_agl = alt - self.h_static - ground;
                    let agl = self.wx_agl;
                    let wx = self.wx.as_mut().unwrap();
                    wx.air_start(&Vec3 { x, y: alt, z }, agl);
                    wv = wx.wind_at(agl);
                    hw = wv.x * -m::sin(heading) + wv.z * m::cos(heading);
                }
                let sa = m::max2(0.0, speed + hw);
                let mut t = self.trim(&TrimOpts { speed: sa, altitude: Some(alt), z_hub: Some(z_hub), ..Default::default() });
                // `!t.converged && !(t.speed >= 0)`: t.speed is always a number ≥ 0 here
                if !t.converged && !(t.speed >= 0.0) { t = self.trim(&TrimOpts { speed: 0.0, altitude: Some(alt), z_hub: Some(z_hub), ..Default::default() }); }
                // over the ground: the requested speed (a tail wind clamps the trim at 0 airspeed), clipped to the trimmable speed
                let v0 = if self.wx.is_some() { m::max2(0.0, m::min2(speed, t.speed - hw)) } else { t.speed };
                self.quat.set_from_euler_yxz(t.pitch, -heading, -t.roll);
                self.pos.set(x, alt, z);
                self.velocity.set(m::sin(heading), 0.0, -m::cos(heading));
                self.velocity.multiply_scalar(v0);
                let s = &mut self.s;
                s.om = om0; s.col = t.collective; s.c_lon = t.c_lon; s.c_lat = t.c_lat; s.c_ped = t.c_ped;
                self.init_env_at(w);
                self.q_inv = self.quat; self.q_inv.invert();
                let mut v1 = self.velocity;
                if self.wx.is_some() { v1.sub(&wv); }
                v1.apply_quaternion(&self.q_inv);
                let s = &mut self.s;
                s.vx = v1.x; s.vy = v1.y; s.vz = v1.z; s.wx = 0.0; s.wy = 0.0; s.wz = 0.0;
                self.s.stab = self.stabilator_angle((m::max2(0.0, -v1.z) * m::sqrt(self.atm.sigma)) / KT, t.collective, 0.0);
                self.aero(0.0);
                self.col = t.collective;
                self.afcs.reset(Some(&HTrim { c_lon: t.c_lon, c_lat: t.c_lat, c_ped: t.c_ped, theta: t.pitch, phi: t.roll,
                    collective: t.collective, speed: m::max2(0.0, -v1.z) }), heading, self.wx.as_ref().map_or(false, |w| w.windy));
                self.lever_mode = LeverMode::Pickup; self.lever_held = t.collective; self.sync_lever = true; self.pending_throttle = Some(t.collective);
                self.contact = false; self.on_ground = false; self.wow = 0.0;
                self.air_time = 5.0; self.no_contact_time = 5.0; self.ground_time = 0.0; self.takeoff_armed = false;
                for wh in self.wheels.iter_mut() { wh.contact = false; wh.load = 0.0; wh.comp = 0.0; }
            }
        }
        let (o, pp) = (&self.o, &self.p);
        let need = m::max2(0.0, (o.pmr + o.ptr + pp.pacc) / pp.eta);
        self.eng_p[0] = need / 2.0; self.eng_p[1] = need / 2.0;
        self.gov_i = 0.0;
        self.power = need; self.torque = need / pp.pxmsn;
        self.prev_pos = self.pos; self.prev_quat = self.quat;
        self.update_readouts(w, 1.0, 0.0);
        self.sample_sens();
        // an attached route is flown again from the new position
        if let Some(r) = self.route.as_mut() { r.restart(self.pos.x, self.pos.z, heading); self.lnav.reset(); self.update_nav(0.0); }
        self.assist_reset();
    }

    pub(crate) fn init_env_at(&mut self, w: W) {
        let dt_oat = self.oat_dev();
        isa_dt(self.pos.y, &mut self.atm, dt_oat);
        self.s.rho = self.atm.rho; self.s.a_snd = self.atm.a;
        let hub_y = self.pos.y + self.p.hub[1];
        let (x, z, y) = (self.pos.x, self.pos.z, self.pos.y - self.h_static);
        self.surf_cg = self.surface_at(w, x, z, y);
        self.s.z_hub = hub_y - self.surf_cg;
    }

    // -------------------------------------------------------------------------------------------- world queries
    /// Supporting surface under (x, z) for a point at height y: terrain/water, or an obstacle roof the point is on or above.
    pub(crate) fn surface_at(&mut self, w: W, x: f64, z: f64, y: f64) -> f64 {
        let mut h = ground_at(w, x, z);
        self.surf_kind = if open_water(w, x, z, h) { SurfKind::Water } else { SurfKind::Ground };
        if let Some(o) = obstacle_height(w, x, z) {
            if is_finite(o) && o > h && y >= o - 1.2 { h = o; self.surf_kind = SurfKind::Obstacle; }
        }
        h
    }

    fn ground_normal(&self, w: W, x: f64, z: f64, h0: f64) -> Vec3 {
        let hx = ground_at(w, x + 0.5, z) - h0;
        let hz = ground_at(w, x, z + 0.5) - h0;
        let mut n = v3(-hx / 0.5, 1.0, -hz / 0.5);
        n.normalize();
        n
    }

    // -------------------------------------------------------------------------------------------- commands
    /// `command(action)`: -1 = undefined, 0 = false, 1 = true (the JS return value).
    pub fn command(&mut self, action: HAction) -> i8 {
        if self.crashed { return -1; }
        match action {
            HAction::Nav => { self.engage_nav(); }
            HAction::Autopilot => {
                if self.afcs.ap.on {
                    self.afcs.disengage(); self.lever_mode = LeverMode::Pickup; self.lever_held = self.col; self.pending_throttle = Some(self.col);
                } else if !self.engage_afcs() {
                    self.emit(Ev::Autopilot, 0, &[0.0, -1.0, 1.0]);
                    return -1;
                }
                self.sync_autopilot();
                let (on, md) = (self.autopilot.on, mode_code(self.autopilot.mode));
                self.emit(Ev::Autopilot, 0, &[b(on), md]);
            }
            HAction::Lights => { self.lights.landing = !self.lights.landing; self.lights.taxi = self.lights.landing; }
            HAction::Canopy => { self.doors = if self.doors > 0.5 { 0.0 } else { 1.0 }; }
            HAction::Sas | HAction::Afcs => {
                self.afcs.enabled = !self.afcs.enabled;
                if !self.afcs.enabled {
                    self.afcs.frozen_lon = self.s.c_lon; self.afcs.frozen_lat = self.s.c_lat; self.afcs.frozen_ped = self.s.c_ped; self.afcs.disengage();
                } else {
                    self.afcs.trim_lon = self.s.c_lon; self.afcs.trim_lat = self.s.c_lat; self.afcs.trim_ped = self.s.c_ped;
                    self.afcs.th_ref = self.sens.theta; self.afcs.ph_ref = self.sens.phi; self.afcs.seed_hold = true;
                }
                self.sync_autopilot();
                let on = self.afcs.enabled;
                self.emit(Ev::Afcs, 0, &[b(on)]);
            }
            HAction::Stabilator => { self.stabilator_auto = !self.stabilator_auto; }
            HAction::Emergency | HAction::FireHandle => {
                if action == HAction::Emergency && self.emerg_at == Some(self.step_count) { return 0; }
                if action == HAction::Emergency { self.emerg_at = Some(self.step_count); }
                return if self.fail_command() { 1 } else { 0 };
            }
            HAction::UnlimitedFuel => { self.fuel_unlimited = true; return 1; }
            HAction::Other => {}
        }
        -1
    }

    // -------------------------------------------------------------------------------------------- route (LNAV)
    /// `setRoute(route)`: attach a Route (or None); the AFCS flies it in 'nav' mode and hovers at its last point.
    pub fn set_route(&mut self, route: Option<alloc::boxed::Box<Route>>) {
        self.route = route;
        self.lnav.reset();
        self.nav_present = false;
        self.afcs.nav = None;
        if self.route.is_some() { self.update_nav(0.0); }
    }

    /// Moves the route out of the model (see FixedWing::take_route).
    pub fn take_route(&mut self) -> Option<alloc::boxed::Box<Route>> { self.route.take() }

    /// The attached route, for the host's edits (outside step()).
    pub fn route_mut(&mut self) -> Option<&mut Route> { self.route.as_deref_mut() }

    /// `this.nav`: the LNAV guidance, None while no route is attached.
    pub fn nav(&self) -> Option<&LnavOut> { if self.nav_present { Some(&self.lnav.out) } else { None } }

    /// Fly the route ("Rotayı uç" on the map): engage the AFCS in nav, or switch the engaged hold to nav.
    /// O: the hold engaged from the present state (helicopter.js _engageAfcs: route guidance first, fresh height).
    fn engage_afcs(&mut self) -> bool {
        if self.route.is_some() { self.update_nav(0.0); }
        self.sens.agl = self.agl_cg;
        let s = self.sens;
        self.afcs.engage(&s)
    }

    pub fn engage_nav(&mut self) -> bool {
        if self.crashed || self.route.is_none() { return false; }
        self.update_nav(0.0);
        let was = self.afcs.ap.on;
        let r = self.route.as_mut().unwrap();
        if r.active == 0 { r.restart_leg(); }
        self.sens.agl = self.agl_cg;
        let s = self.sens;
        if !self.afcs.engage_nav(&s) { return false; }
        self.sync_autopilot();
        if !was { let (on, md) = (self.autopilot.on, mode_code(self.autopilot.mode)); self.emit(Ev::Autopilot, 0, &[b(on), md]); }
        true
    }

    /// `afcs.nav = this.nav` (the JS shares the object; the AFCS reads this subset of it).
    #[inline]
    fn nav_to_afcs(&mut self) {
        let o = &self.lnav.out;
        self.afcs.nav = Some(HNav { valid: o.valid, hover: o.hover, speed: o.speed, alt: o.alt, h_alt: o.h_alt, hx: o.hx, hz: o.hz, track_cmd: o.track_cmd });
    }

    pub(crate) fn update_nav(&mut self, dt: f64) {
        let Some(route) = self.route.as_deref_mut() else { return; };
        let s = &mut self.nav_in;
        s.x = self.pos.x; s.z = self.pos.z; s.vx = self.velocity.x; s.vz = self.velocity.z; s.alt = self.pos.y;
        s.hdg = self.heading * DEG; s.on_ground = self.on_ground;
        self.lnav.update(Some(&mut *route), &self.nav_in, dt);
        self.nav_present = true;
        self.nav_to_afcs();
        // guided hover reached the route's last point: the route is complete, the hover hold stays
        let o = self.lnav.out;
        // (on the point the AFCS flies to: an edit that moved it next to the aircraft is taken up by the AFCS first)
        if self.afcs.nav_hover && o.valid && o.hover && o.dist < 3.0 && m::hypot2(self.nav_in.vx, self.nav_in.vz) < 1.0
            && self.afcs.x_ref == o.hx && self.afcs.z_ref == o.hz {
            self.afcs.nav_hover = false;   // plain hover hold on the point from here (xRef / zRef stay on it)
            let route = self.route.as_deref_mut().unwrap();
            route.sequence();
            self.lnav.update(Some(route), &self.nav_in, 0.0);
            self.nav_to_afcs();
        }
    }

    pub(crate) fn sync_autopilot(&mut self) {
        let ap = self.afcs.ap;
        let a = &mut self.autopilot;
        a.on = ap.on; a.mode = ap.mode; a.altitude = ap.altitude; a.speed = ap.speed; a.radar = ap.on && ap.radar;
        a.lnav = ap.on && (ap.mode == HMode::Nav || self.afcs.nav_hover);
        a.heading = wrap360(ap.heading / DEG);
    }

    // -------------------------------------------------------------------------------------------- simulation
    pub fn step(&mut self, dt: f64, input: &mut HInput, mut world: Option<&mut dyn World>) {
        let w = &mut world;
        if self.crashed { return; }
        let dtz = or(dt, 0.0);
        self.acc += clamp(dtz, 0.0, MAX_FRAME_DT);
        self.load_acc = 0.0; self.load_n = 0.0;
        // assisted flight: the input filter (may move the lever in `input`; Some = the model flies the layer's output)
        let assisted = if self.assist.as_ref().is_some_and(|a| a.on) { self.assist_input(clamp(dtz, 0.0, MAX_FRAME_DT), input, w) } else { None };
        let mut inp_o = assisted.unwrap_or_default();
        let use_o = assisted.is_some();
        self.handle_lever(if use_o { &inp_o } else { &*input }, clamp(dtz, 0.0, MAX_FRAME_DT));
        self.update_nav(dt);
        let ap_was_on = self.afcs.ap.on;
        let inp = if use_o { inp_o } else { *input };
        while self.acc >= H {
            self.prev_pos = self.pos; self.prev_quat = self.quat;
            self.substep(H, &inp, w);
            self.acc -= H;
            if self.crashed { self.acc = 0.0; break; }
        }
        if ap_was_on && !self.afcs.ap.on && !self.crashed {
            self.lever_mode = LeverMode::Pickup; self.lever_held = self.col; self.pending_throttle = Some(self.col); self.sync_lever = true;
            self.sync_autopilot();
            self.emit(Ev::Autopilot, 0, &[0.0, -1.0]);
        }
        if self.load_n > 0.0 {
            let g = self.load_acc / self.load_n;
            self.g_smooth += (g - self.g_smooth) * clamp(dt / 0.12, 0.0, 1.0);
        }
        if use_o {
            // the JS back-drives the layer's own `out` object (the input the model flew), then copies the lever back
            self.backdrive_lever(&mut inp_o);
            if let Some(a) = self.assist.as_mut() { a.out.throttle = inp_o.throttle; }
            input.throttle = inp_o.throttle;   // assisted flight: the lever the model flew (and back-drove)
        } else { self.backdrive_lever(input); }
        if !self.crashed { self.fail_frame(dt); self.failures_frame(dt); }
        let alpha = if self.crashed { 1.0 } else { self.acc / H };
        self.update_readouts(w, alpha, dt);
    }

    /// Collective lever: direct, pickup (after a reset / AP disengage) or coupled (altitude hold back-drives the lever).
    pub(crate) fn handle_lever(&mut self, inp: &HInput, t: f64) {
        let raw = if is_finite(inp.throttle) { clamp(inp.throttle, 0.0, 1.0) } else { 0.0 };
        let mut delta = 0.0;
        if let Some(lw) = self.lever_written {
            delta = raw - lw;
            if m::abs(delta) > 1e-9 && matches!(self.lever_before, Some(lb) if m::abs(raw - lb) < 1e-9) {
                // (the same value written twice, without a substep or at a limit, and the lever's own ends give a held key
                // the same lever again: there only a lever further off than a key moves it tells, after half a second)
                if !self.lever_same && raw > 0.0 && raw < 1.0 { self.lever_restore += 1.0; }
                else if m::abs(delta) > LEVER_RATE * m::max2(t, 1.0 / 30.0) { self.lever_restore += 6.0 * t; }
                if self.lever_restore >= 3.0 { self.lever_writable = false; }
            } else { self.lever_restore = 0.0; }   // (frames in a row only)
        } else if let Some(lp) = self.lever_prev { delta = raw - lp; }
        self.lever_prev = Some(raw);
        self.lever_last = self.lever_written;
        self.lever_written = None;
        self.lever = raw;
        if self.afcs.ap.on {
            if m::abs(delta) > 0.12 {
                self.afcs.disengage(); self.sync_autopilot(); self.lever_mode = LeverMode::Direct;
                self.emit(Ev::Autopilot, 0, &[0.0, -1.0]);
            } else { self.pilot.lever_delta += delta; }   // (the next substep takes it: a frame may have none)
        } else if self.lever_mode == LeverMode::Pickup {
            let prev = self.lever_pickup_prev.unwrap_or(raw);
            let crossed = (prev - self.lever_held) * (raw - self.lever_held) <= 0.0;
            if crossed || m::abs(raw - self.lever_held) < 0.015 { self.lever_mode = LeverMode::Direct; }
        }
        if !self.afcs.ap.on { self.pilot.lever_delta = 0.0; }
        self.lever_pickup_prev = Some(raw);
    }

    pub(crate) fn backdrive_lever(&mut self, inp: &mut HInput) {
        let coupled = self.afcs.ap.on;
        if !(coupled || self.sync_lever) || !self.lever_writable { self.sync_lever = false; return; }
        let v = if self.sync_lever && !coupled { self.lever_held } else { self.col };
        self.lever_before = Some(self.lever);
        self.lever_same = matches!(self.lever_last, Some(l) if m::abs(v - l) < 1e-9);
        inp.throttle = v;
        // `inp.throttle === v` holds for a plain input object (v is never NaN)
        self.lever_written = Some(v);
        self.lever_pickup_prev = Some(v);
        self.sync_lever = false;
    }

    pub(crate) fn substep(&mut self, h: f64, inp: &HInput, w: W) {
        let mass = self.mass;
        self.step_count += 1;

        // ---- atmosphere & air data ----
        let dt_oat = self.oat_dev();
        isa_dt(self.pos.y, &mut self.atm, dt_oat);
        self.s.rho = self.atm.rho; self.s.a_snd = self.atm.a;
        self.q_inv = self.quat; self.q_inv.invert();
        let e = EulerYXZ::from_quaternion(&self.quat);
        let (theta, phi, psi) = (e.x, -e.z, -e.y);
        // air-relative velocity: less the wind at the height of the last substep's surface
        self.vb = self.velocity;
        let mut wv_s = Vec3::default();
        if self.wx.is_some() {
            self.wx_agl = self.pos.y - self.h_static - self.surf_cg;
            let (agl_w, v_w) = (self.wx_agl, self.wx_v);
            let wx = self.wx.as_mut().unwrap();
            wx.advance(h, agl_w, v_w, psi);
            wx.air_advance(h, &self.pos, &self.velocity, agl_w, v_w);
            wv_s = wx.wind_at(agl_w);
            self.vb.sub(&wv_s);
        }
        self.vb.apply_quaternion(&self.q_inv);
        let vb = self.vb;
        let v = vb.length();
        self.wx_v = v;
        let (p, q, r) = (-self.omega.z, self.omega.x, -self.omega.y);
        let (sps, cps) = (m::sin(psi), m::cos(psi));
        let vel = self.velocity;
        let gs_f = vel.x * sps - vel.z * cps;
        let gs_r = vel.x * cps + vel.z * sps;
        let ias_kt = (m::max2(0.0, -vb.z) * m::sqrt(self.atm.sigma)) / KT;

        let hub_y = self.pos.y + self.p.hub[1];
        let (px, pz, py) = (self.pos.x, self.pos.z, self.pos.y - self.h_static);
        let surf = self.surface_at(w, px, pz, py);
        self.surf_cg = surf;
        self.s.z_hub = hub_y - surf;
        let agl = self.pos.y - self.h_static - surf;

        // ---- AFCS ----
        let i3 = self.inertia();
        {
            let (o, pp) = (&self.o, &self.p);
            let sn = &mut self.sens;
            sn.theta = theta; sn.phi = phi; sn.psi = psi; sn.p = p; sn.q = q; sn.r = r; sn.v = v; sn.gs_f = gs_f; sn.gs_r = gs_r;
            sn.vg = if self.wx.as_ref().map_or(false, |w| w.windy) { m::hypot2(vel.x, vel.z) } else { v };   // horizontal speed over the ground
            sn.u_air_f = if self.wx.as_ref().map_or(false, |w| w.windy) { (vel.x - wv_s.x) * sps - (vel.z - wv_s.z) * cps } else { gs_f };
            sn.vz = vel.y; sn.alt = self.pos.y; sn.agl = agl; sn.x = self.pos.x; sn.z = self.pos.z;
            sn.beta = if v > 5.0 { m::asin(clamp(vb.x / v, -1.0, 1.0)) } else { 0.0 };
            sn.wow = self.wow;
            let mflap = o.kb + m::max2(o.t, 0.0) * pp.hub[1];
            sn.bq = (mflap * pp.blon) / i3.x;
            sn.bp = (mflap * pp.blat) / i3.z;
            sn.br = (m::max2(o.dttrdped, 1.0) * pp.tdx * pp.tpos[2]) / i3.y;
            sn.acol = o.dtdcol / mass;
            sn.nr = self.s.om / pp.om0;
            sn.torque = self.torque;
            sn.collective = self.col;
            sn.on_ground = self.contact;
        }
        self.pilot.pitch = clamp(or(inp.pitch, 0.0), -1.0, 1.0);
        self.pilot.roll = clamp(or(inp.roll, 0.0), -1.0, 1.0);
        self.pilot.yaw = clamp(or(inp.yaw, 0.0), -1.0, 1.0);
        self.afcs.update(h, &self.pilot, &self.sens, &mut self.ctl);
        self.pilot.lever_delta = 0.0;
        let ctl = self.ctl;
        let col_target = if ctl.collective == ctl.collective { ctl.collective } else if self.lever_mode == LeverMode::Pickup { self.lever_held } else { self.lever };
        self.col = move_toward(self.col, col_target, h * 1.0);
        let ks = 1.0 - m::exp(-h / 0.04);
        {
            let s = &mut self.s;
            s.c_lon += (ctl.c_lon - s.c_lon) * ks;
            s.c_lat += (ctl.c_lat - s.c_lat) * ks;
            s.c_ped += (ctl.c_ped - s.c_ped) * ks;
        }
        if self.tr_fail == TrFail::Fixed { self.s.c_ped = self.tr_ped; }
        self.s.col = self.col;
        let sa = self.stabilator_angle(ias_kt, self.col, q / DEG);
        self.s.stab = move_toward(self.s.stab, sa, h * 12.0 * DEG);

        // ---- aerodynamics ----
        {
            let s = &mut self.s;
            s.vx = vb.x; s.vy = vb.y; s.vz = vb.z; s.wx = self.omega.x; s.wy = self.omega.y; s.wz = self.omega.z;
        }
        let tn = self.step_count as f64 * H;
        let tau = 2.0 * PI;
        self.vrs_n[0] = (m::sin(tau * 1.3 * tn) + 0.7 * m::sin(tau * 2.9 * tn + 1.0) + 0.5 * m::sin(tau * 0.7 * tn + 2.0)) / 2.2;
        self.vrs_n[1] = (m::sin(tau * 0.9 * tn + 0.5) + 0.6 * m::sin(tau * 2.3 * tn + 2.5)) / 1.6;
        self.vrs_n[2] = (m::sin(tau * 1.1 * tn + 4.0) + 0.6 * m::sin(tau * 1.9 * tn + 1.2)) / 1.6;
        self.aero(h);

        // ---- engines, governor and rotor speed ----
        {
            let pp = &self.p;
            let o = &mut self.o;
            let s = &mut self.s;
            let preq = o.pmr + o.ptr;
            let nr = s.om / pp.om0;
            let mut avail = pp.peng * m::pow(self.atm.sigma_isa, pp.lapse);
            if self.oat_k != 1.0 { avail *= self.oat_k; }   // hot day: turboshaft power available falls
            let ff = m::max2(0.0, (preq + pp.pacc) / pp.eta) / 2.0;
            let err = 1.0 - nr;
            let dem = ff + (8.0 * err) * pp.peng + self.gov_i;
            let k_e = 1.0 - m::exp(-h / pp.tau_e);
            let mut psh = 0.0;
            for i in 0..2 {
                let running = self.engines[i].running && self.fuel > 0.0;
                let tgt = if running { clamp(dem, pp.idle * pp.peng, avail) } else { 0.0 };
                self.eng_p[i] += (tgt - self.eng_p[i]) * (if running { k_e } else { 1.0 - m::exp(-h / 2.0) });
                psh += self.eng_p[i];
            }
            let sat_high = dem > avail && err > 0.0;
            let sat_low = dem < pp.idle * pp.peng && err < 0.0;
            if !sat_high && !sat_low { self.gov_i = clamp(self.gov_i + 4.0 * err * pp.peng * h, -pp.peng, pp.peng); }
            let pnet = pp.eta * psh - pp.pacc - preq;
            let om_prev = m::max2(s.om, 2.0);
            s.om = m::max2(0.0, s.om + (pnet / (pp.ir * om_prev)) * h);
            let qsh = (pp.eta * psh - pp.pacc - o.ptr) / om_prev;
            o.my -= qsh * pp.sy;
            o.mz -= qsh * pp.sz;
            self.power = psh;
            self.torque = (psh * pp.om0) / (om_prev * pp.pxmsn);
            let mut ff_tot = 0.0;
            for i in 0..2 {
                let fl = if self.eng_p[i] > 1.0 { pp.ff_idle + (pp.ff_max - pp.ff_idle) * (self.eng_p[i] / pp.peng) } else { 0.0 };
                self.engines[i].fuel_flow = fl;
                ff_tot += fl;
            }
            if self.fuel > 0.0 && !self.fuel_unlimited {
                self.fuel = m::max2(0.0, self.fuel - (ff_tot / 3600.0) * h);
                self.mass = self.sp.mass_empty + self.payload + self.fuel;
            }
        }

        // ---- forces to world ----
        let quat = self.quat;
        self.fw.set(self.o.fx, self.o.fy, self.o.fz); self.fw.apply_quaternion(&quat);
        self.tw.set(0.0, 0.0, 0.0);
        self.up.set(0.0, 1.0, 0.0); self.up.apply_quaternion(&quat);
        self.fwd.set(0.0, 0.0, -1.0); self.fwd.apply_quaternion(&quat);

        // ---- ground contact & collisions ----
        if self.ground(h, inp, w, v) { return; }
        if self.collisions(h, w) { return; }

        // ---- load factor ----
        self.load_acc += self.fw.dot(&self.up) / (mass * G);
        self.load_n += 1.0;

        // ---- integrate translation ----
        let fw = self.fw;
        self.velocity.add_scaled_vector(&fw, h / mass);
        self.velocity.y -= G * h;
        if self.stuck {
            self.velocity.x = 0.0; self.velocity.z = 0.0;
            self.omega_w = self.omega; self.omega_w.apply_quaternion(&quat); self.omega_w.y = 0.0;
            self.omega_w.apply_quaternion(&self.q_inv);
            self.omega = self.omega_w;
        }
        let vel = self.velocity;
        self.pos.add_scaled_vector(&vel, h);

        // ---- rotation (body frame, Euler's equations, diagonal inertia) ----
        self.tw.apply_quaternion(&self.q_inv);
        let o = &self.o;
        let (mx, my, mz) = (o.mx + self.tw.x, o.my + self.tw.y, o.mz + self.tw.z);
        let (ix, iy, iz) = (i3.x, i3.y, i3.z);
        let (wx, wy, wz) = (self.omega.x, self.omega.y, self.omega.z);
        let gx = wy * (iz * wz) - wz * (iy * wy);
        let gy = wz * (ix * wx) - wx * (iz * wz);
        let gz = wx * (iy * wy) - wy * (ix * wx);
        let damp = if self.contact { 0.3 } else { 0.02 };
        self.omega.x += ((mx - gx) / ix - damp * wx) * h;
        self.omega.y += ((my - gy) / iy - damp * wy) * h;
        self.omega.z += ((mz - gz) / iz - damp * wz) * h;
        if self.stuck {
            self.omega_w = self.omega; self.omega_w.apply_quaternion(&quat); self.omega_w.y = 0.0;
            self.omega_w.apply_quaternion(&self.q_inv);
            self.omega = self.omega_w;
        }
        if self.omega.length_sq() > 36.0 { self.omega.set_length(6.0); }
        let ang = self.omega.length() * h;
        if ang > 1e-12 {
            self.v1 = self.omega; self.v1.normalize();
            let mut dq = Quat::IDENTITY;
            dq.set_from_axis_angle(&self.v1, ang);
            self.quat.multiply(&dq);
            self.quat.normalize();
        }
        let (pos, vel, om) = (self.pos, self.velocity, self.omega);
        if !is_finite(pos.x + pos.y + pos.z + vel.x + vel.y + vel.z + om.x + om.y + om.z + self.s.om + self.s.vi) {
            self.crash(HReason::Numeric, None, CrashKind::Num);
        }
    }

    /// Wheels, stiction, touchdown/takeoff events. Returns true if crashed.
    pub(crate) fn ground(&mut self, h: f64, inp: &HInput, w: W, v: f64) -> bool {
        let mass = self.mass;
        let (pos, quat, vel, omega) = (self.pos, self.quat, self.velocity, self.omega);
        let near_ground = pos.y - self.surf_cg < self.reach + 4.0 || self.contact;
        self.stuck = false;
        let (mut any_contact, mut wheels_down) = (false, 0usize);
        let (mut cap_long, mut cap_lat, mut cap_yaw, mut total_load) = (0.0, 0.0, 0.0, 0.0);
        self.omega_w = omega; self.omega_w.apply_quaternion(&quat);
        self.ffric.set(0.0, 0.0, 0.0); self.tfric.set(0.0, 0.0, 0.0);
        if near_ground {
            if self.check_structure(w) { return true; }
            let brake = clamp(or(inp.brake, 0.0), 0.0, 1.0);
            self.brakes = brake;
            let ground_speed = m::hypot2(vel.x, vel.z);
            let tail_free = m::abs(or(inp.yaw, 0.0)) > 0.2 && ground_speed < 8.0;
            for i in 0..self.wheels.len() {
                { let wh = &mut self.wheels[i]; wh.contact = false; wh.load = 0.0; wh.comp = 0.0; }
                let wh = self.wheels[i];
                self.rw = wh.r; self.rw.apply_quaternion(&quat);
                self.pw = pos; self.pw.add(&self.rw);
                let (pwx, pwz, pwy) = (self.pw.x, self.pw.z, self.pw.y);
                let gh = self.surface_at(w, pwx, pwz, pwy + 0.3);
                let pen = gh - pwy;
                if pen <= 0.0 { continue; }
                if self.surf_kind == SurfKind::Water { self.crash(HReason::Water, None, CrashKind::Ground); return true; }
                if self.surf_kind == SurfKind::Obstacle { self.n.set(0.0, 1.0, 0.0); }
                else { self.n = self.ground_normal(w, pwx, pwz, gh); }
                let n = self.n;
                if n.y < 0.5 { self.crash(HReason::Slope, None, CrashKind::Ground); return true; }
                let d = pen * n.y;
                if d > self.s0 + self.sp.g_stroke { self.crash(HReason::GearCollapsed, None, CrashKind::Ground); return true; }
                self.vc.cross_vectors(&self.omega_w, &self.rw); self.vc.add(&vel);
                let vn = self.vc.dot(&n);
                let mut nn = wh.k * d * (1.0 + m::pow(d / self.bump, 2.0)) - wh.c * vn;
                nn = clamp(nn, 0.0, 20.0 * mass * G);
                {
                    let wm = &mut self.wheels[i];
                    wm.contact = true; wm.load = nn; wm.comp = clamp(d / (self.s0 + self.sp.g_stroke), 0.0, 1.0);
                }
                any_contact = true; wheels_down += 1; total_load += nn;
                let fwd = self.fwd;
                self.wf = fwd; self.wf.add_scaled_vector(&n, -fwd.dot(&n)); self.wf.normalize();
                let wf = self.wf;
                self.wl.cross_vectors(&wf, &n);
                let wl = self.wl;
                let v_long = self.vc.dot(&wf);
                let v_lat = self.vc.dot(&wl);
                let on_runway = on_runway_or(w, pwx, pwz, true);
                let mut mu = if self.surf_kind == SurfKind::Obstacle || on_runway { self.sp.g_rolling } else { self.sp.g_rough };
                if wh.brake { mu += self.sp.g_brake * brake; }
                let mu_lat = if wh.castor { if tail_free { 0.04 } else { 0.45 } } else { self.sp.g_lateral };
                let f_long = -clamp(v_long * 30000.0, -mu * nn, mu * nn);
                let f_lat = -clamp(v_lat * 30000.0, -mu_lat * nn, mu_lat * nn);
                cap_long += mu * nn; cap_lat += mu_lat * nn; cap_yaw += mu_lat * nn * m::hypot2(wh.r.x, wh.r.z);
                self.v1 = n; self.v1.multiply_scalar(nn);
                let v1 = self.v1;
                self.fw.add(&v1);
                self.v2.cross_vectors(&self.rw, &v1);
                let v2 = self.v2;
                self.tw.add(&v2);
                self.v1 = wf; self.v1.multiply_scalar(f_long); self.v1.add_scaled_vector(&wl, f_lat);
                let v1 = self.v1;
                self.ffric.add(&v1);
                self.v2.cross_vectors(&self.rw, &v1);
                let v2 = self.v2;
                self.tfric.add(&v2);
            }
        } else {
            for wh in self.wheels.iter_mut() { wh.contact = false; wh.load = 0.0; wh.comp = 0.0; }
        }

        // weight on wheels (AFCS ground mode)
        let wow_target = if any_contact && total_load > 0.25 * mass * G { 1.0 } else { 0.0 };
        self.wow = move_toward(self.wow, wow_target, h * 3.0);

        // ---- events on first contact ----
        let e = EulerYXZ::from_quaternion(&quat);
        let pitch_deg = e.x / DEG;
        let roll_deg = -e.z / DEG;
        if any_contact && !self.contact {
            let vs = vel.y;
            if vs < -self.sp.g_hard { self.crash(HReason::HardLanding, None, CrashKind::Ground); return true; }
            if m::abs(roll_deg) > 20.0 { self.crash(HReason::RollTouchdown, None, CrashKind::Ground); return true; }
            if pitch_deg > 25.0 { self.crash(HReason::TailTouchdown, None, CrashKind::Ground); return true; }
            if pitch_deg < -15.0 { self.crash(HReason::NoseTouchdown, None, CrashKind::Ground); return true; }
            if self.air_time > 1.0 {
                let on_rwy = on_runway_or(w, pos.x, pos.z, false);
                let (p, v) = (self.position, self.velocity);
                self.emit_snap.td = [p.x, p.y, p.z, v.x, v.y, v.z, self.heading, self.pitch, self.roll, self.vertical_speed, self.ias, self.airspeed];
                // a5: autopilot.on (the readout) at the emit (the AFCS lets go just below)
                self.emit(Ev::Touchdown, 0, &[vs, b(on_rwy), pitch_deg, roll_deg, m::hypot2(vel.x, vel.z), b(self.autopilot.on)]);
                if self.afcs.ap.on && !self.afcs.is_landing() { self.afcs.disengage(); }
            }
            self.air_time = 0.0;
        }
        if any_contact && (m::abs(roll_deg) > 32.0 || pitch_deg > 30.0 || pitch_deg < -25.0) { self.crash(HReason::Rollover, None, CrashKind::Ground); return true; }
        let agl_now = self.agl_cg;
        if any_contact {
            self.no_contact_time = 0.0;
            self.ground_time += h;
            if self.ground_time > 1.0 && self.wow > 0.9 { self.takeoff_armed = true; }
        } else {
            self.no_contact_time += h;
            self.ground_time = 0.0;
            if agl_now > 0.5 { self.air_time += h; }
            if self.takeoff_armed && self.no_contact_time > 0.5 && agl_now > 0.5 {
                self.takeoff_armed = false;
                self.emit(Ev::Takeoff, 0, &[pos.x, pos.z, v]);
            }
        }
        self.contact = any_contact;

        // ---- static friction: at rest the tyres hold the aircraft (forces and yaw moment) ----
        if wheels_down == self.wheels.len() && m::hypot2(vel.x, vel.z) < 0.05 && m::abs(vel.y) < 0.3 && omega.length_sq() < 0.0025 {
            self.v1 = self.fw; self.v1.y -= mass * G;
            self.wf = self.fwd; self.wf.y = 0.0; self.wf.normalize();
            self.wl.set(-self.wf.z, 0.0, self.wf.x);
            let o = &self.o;
            self.v3_.set(o.mx, o.my, o.mz); self.v3_.apply_quaternion(&quat);
            let yaw_m = self.v3_.y + self.tw.y;
            self.stuck = m::abs(self.v1.dot(&self.wf)) < cap_long && m::abs(self.v1.dot(&self.wl)) < cap_lat && m::abs(yaw_m) < cap_yaw;
        }
        if !self.stuck { let (ff, tf) = (self.ffric, self.tfric); self.fw.add(&ff); self.tw.add(&tf); }
        false
    }

    /// Airframe structure and main-rotor tip path vs terrain / roofs.
    pub(crate) fn check_structure(&mut self, w: W) -> bool {
        let quat = self.quat;
        self.v3_.set(0.0, 1.0, 0.0); self.v3_.apply_quaternion(&quat);
        let tipped = self.contact && self.v3_.y < m::cos(25.0 * DEG);
        for k in 0..self.structure.len() {
            let st = self.structure[k];
            self.pw = st.r; self.pw.apply_quaternion(&quat); self.pw.add(&self.pos);
            let (x, z, y) = (self.pw.x, self.pw.z, self.pw.y);
            let gh = self.surface_at(w, x, z, y + 0.5);
            if y < gh {
                let reason = if self.surf_kind == SurfKind::Water { HReason::Water } else if tipped { HReason::Rollover } else { st.reason };
                let kind = if self.surf_kind == SurfKind::Obstacle { CrashKind::Obstacle } else { CrashKind::Ground };
                self.crash(reason, None, kind);
                return true;
            }
        }
        let hub_y = self.pos.y + self.p.hub[1];
        if hub_y - self.surf_cg < self.p.r + 25.0 && (self.step_count & 1) == 0 {
            self.disc_frame();
            let lift = m::sin(self.o.coning) * self.p.r;
            let rr = self.p.r;
            for i in 0..12 {
                let a = (i as f64 / 12.0) * PI * 2.0;
                self.pw = self.hub_w;
                self.pw.add_scaled_vector(&self.e1, m::cos(a) * rr * 0.98);
                self.pw.add_scaled_vector(&self.e2, m::sin(a) * rr * 0.98);
                self.pw.add_scaled_vector(&self.n, lift);
                let (x, z, y) = (self.pw.x, self.pw.z, self.pw.y);
                let gh = self.surface_at(w, x, z, y + 0.3);
                if y < gh {
                    let reason = match self.surf_kind {
                        SurfKind::Water => HReason::RotorWater,
                        SurfKind::Obstacle => HReason::RotorBuilding,
                        SurfKind::Ground => if tipped { HReason::Rollover } else { HReason::RotorGround },
                    };
                    let kind = if self.surf_kind == SurfKind::Obstacle { CrashKind::Obstacle } else { CrashKind::Ground };
                    self.crash(reason, None, kind);
                    return true;
                }
            }
        }
        false
    }

    pub(crate) fn disc_frame(&mut self) {
        let (pp, s, quat) = (&self.p, &self.s, self.quat);
        self.hub_w.set(pp.hub[0], pp.hub[1], pp.hub[2]); self.hub_w.apply_quaternion(&quat); self.hub_w.add(&self.pos);
        let tl = m::tan(s.a_lon);
        let tt = m::tan(s.a_lat);
        self.n.set(tt, pp.sy + tl * pp.fy, pp.sz + tl * pp.fz); self.n.normalize(); self.n.apply_quaternion(&quat);
        self.e1.set(1.0, 0.0, 0.0); self.e1.apply_quaternion(&quat);
        let d = -self.e1.dot(&self.n);
        let n = self.n;
        self.e1.add_scaled_vector(&n, d); self.e1.normalize();
        let e1 = self.e1;
        self.e2.cross_vectors(&n, &e1);
    }

    /// Obstacles (buildings, bridges, towers): rotor disc and airframe spheres via world.hitTest (≈ 60 Hz).
    pub(crate) fn collisions(&mut self, h: f64, w: W) -> bool {
        let has = matches!(w, Some(ww) if ww.caps().hit_test);
        if !has { return false; }
        self.hit_timer -= h;
        if self.hit_timer > 0.0 { return false; }
        self.hit_timer = 1.0 / 60.0;
        self.disc_frame();
        let hub = self.hub_w;
        let rr = self.p.r;
        if hit_test(w, hub.x, hub.y - 0.8, hub.z, rr + 1.2).is_none() { return false; }
        let lift = m::sin(self.o.coning) * rr;
        for i in 0..16 {
            let a = (i as f64 / 16.0) * PI * 2.0;
            for fr in RIM_FRACTIONS {
                if fr < 0.5 && i % 2 != 0 { continue; }
                self.pw = hub;
                self.pw.add_scaled_vector(&self.e1, m::cos(a) * rr * fr);
                self.pw.add_scaled_vector(&self.e2, m::sin(a) * rr * fr);
                self.pw.add_scaled_vector(&self.n, lift * fr);
                if let Some(hit) = hit_test(w, self.pw.x, self.pw.y, self.pw.z, 0.6) {
                    self.crash(HReason::RotorHit, Some(hit), CrashKind::Obstacle); return true;
                }
            }
        }
        for k in 0..self.hit_parts.len() {
            let part = self.hit_parts[k];
            self.pw = part.r; self.pw.apply_quaternion(&self.quat); self.pw.add(&self.pos);
            if let Some(hit) = hit_test(w, self.pw.x, self.pw.y, self.pw.z, part.rad) {
                self.crash(part.label, Some(hit), CrashKind::Obstacle); return true;
            }
        }
        false
    }

    /// kind: Ground (terrain / water / roof contact), Obstacle (world.hitTest, roofs), Num.
    pub fn crash(&mut self, reason: HReason, hit: Option<u32>, kind: CrashKind) {
        if self.crashed { return; }
        let mut cause = HCause::None;
        if kind != CrashKind::Num && self.step_count as f64 * H - self.low_col_at < 6.0 && self.velocity.y < -2.5 && self.fuel > 0.0
            && self.engines.iter().all(|e| e.running) {
            cause = HCause::Collective;
        }
        self.crashed = true;
        self.crash_reason = reason;
        self.crash_hit = hit;
        self.crash_cause = cause;
        self.velocity.set(0.0, 0.0, 0.0);
        self.omega.set(0.0, 0.0, 0.0);
        self.afcs.disengage();
        self.sync_autopilot();
        self.emit_snap.crash_warn = (0..HWARN.len()).fold(0.0, |acc, i| if self.warnings[i] { acc + (1u32 << i) as f64 } else { acc });
        let p = self.pos;
        self.emit(Ev::Crash, reason as u16, &[cause as u8 as f64, p.x, p.y, p.z, hit.map_or(f64::NAN, |h| h as f64), kind as u8 as f64]);
    }

    // -------------------------------------------------------------------------------------------- readouts
    pub fn update_readouts(&mut self, w: W, alpha: f64, dt: f64) {
        let (pp_, qq, pn, qn) = (self.prev_pos, self.prev_quat, self.pos, self.quat);
        self.position.lerp_vectors(&pp_, &pn, alpha);
        self.quaternion.slerp_quaternions(&qq, &qn, alpha);
        let mut v = self.velocity.length();
        let mut wv = Vec3::default();
        if let Some(wx) = self.wx.as_ref() { wv = wx.wind_at(self.wx_agl); let mut a = self.velocity; a.sub(&wv); v = a.length(); }   // through the air
        self.airspeed = v;
        self.q_inv = self.quat; self.q_inv.invert();
        self.vb = self.velocity;
        if self.wx.is_some() { self.vb.sub(&wv); }
        self.vb.apply_quaternion(&self.q_inv);
        let vb = self.vb;
        self.ias = m::max2(0.0, -vb.z) * m::sqrt(self.atm.sigma);
        self.mach = v / self.atm.a;
        self.altitude = self.position.y;
        let (x, z, y) = (self.pos.x, self.pos.z, self.pos.y - self.h_static);
        let surf = self.surface_at(w, x, z, y);
        self.agl_cg = self.pos.y - self.h_static - surf;
        self.agl = m::max2(0.0, self.agl_cg);
        let e = EulerYXZ::from_quaternion(&self.quat);
        self.heading = wrap360(-e.y / DEG);
        self.pitch = e.x / DEG;
        self.roll = -e.z / DEG;
        self.vertical_speed = self.velocity.y;
        self.g_force = self.g_smooth;
        self.collective = self.col;
        self.throttle = self.col;
        let (pp, s, o) = (&self.p, &self.s, &self.o);
        self.rotor_rpm = s.om / pp.om0;
        self.aileron = s.c_lat; self.elevator = -s.c_lon; self.rudder = s.c_ped;
        self.on_ground = self.contact;
        self.thrust = o.t;
        self.stabilator = s.stab / DEG;
        self.aoa = if v > 10.0 { m::atan2(-vb.y, -vb.z) / DEG } else { 0.0 };
        self.sideslip = if v > 5.0 { m::asin(clamp(vb.x / v, -1.0, 1.0)) / DEG } else { 0.0 };
        self.stalled = !self.contact && o.sev > 0.3;
        for i in 0..2 {
            let en = &mut self.engines[i];
            let fr = self.eng_p[i] / pp.peng;
            en.power = self.eng_p[i];
            en.torque = (self.eng_p[i] * pp.om0) / (m::max2(s.om, 2.0) * (pp.pxmsn / 2.0));
            en.n1 = if en.running && self.fuel > 0.0 { clamp(0.63 + 0.37 * m::pow(clamp(fr, 0.0, 1.2), 0.6), 0.0, 1.05) } else { m::max2(0.0, en.n1 - dt * 0.2) };
            en.thrust = 0.0;
        }
        let kt = self.ias / KT;
        let etl = m::exp(-m::pow((kt - 16.0) / 7.0, 2.0)) * 0.35 * (if self.contact { 0.0 } else { 1.0 });
        self.vibration = clamp(etl + 0.35 * o.stall + 0.6 * o.vrs + 0.5 * smoothstep(pp.vne * 0.95, pp.vne * 1.08, self.ias), 0.0, 1.0);
        self.sync_autopilot();
        if dt > 0.0 { self.update_warnings(w, dt); }
    }

    fn set_w(&mut self, k: usize, v: bool) {
        if self.warnings[k] != v { self.warnings[k] = v; self.emit(Ev::Warning, HWARN[k] as u16, &[b(v)]); }
    }

    pub(crate) fn update_warnings(&mut self, w: W, dt: f64) {
        let air = !self.contact;
        let nr = self.rotor_rpm;
        let lr = nr < (if self.warnings[hw::LOW_ROTOR] { 0.97 } else { 0.96 }) && (air || self.col > 0.2);
        self.set_w(hw::LOW_ROTOR, lr);
        let nr_max = if self.torque < 0.15 { 1.10 } else { 1.07 };
        let hr = nr > (if self.warnings[hw::HIGH_ROTOR] { nr_max - 0.01 } else { nr_max });
        self.set_w(hw::HIGH_ROTOR, hr);
        if air && self.agl > 2.0 && self.col < 0.2 { self.low_col_at = self.step_count as f64 * H; }
        let ot = self.torque > (if self.warnings[hw::OVERTORQUE] { 0.99 } else { 1.0 });
        self.set_w(hw::OVERTORQUE, ot);
        let st = self.stalled;
        self.set_w(hw::STALL, st);
        let os = self.ias > self.p.vne;
        self.set_w(hw::OVERSPEED, os);
        let bk = air && m::abs(self.roll) > 60.0;
        self.set_w(hw::BANK, bk);
        let vs = self.vertical_speed;
        let gs = m::hypot2(self.velocity.x, self.velocity.z);
        let sr = air && ((self.agl < 30.0 && vs < -4.0 && gs < 25.0) || (self.agl < 300.0 && vs < -12.0));
        self.set_w(hw::SINK_RATE, sr);
        let o = self.o;
        let x = if o.vh > 1.0 { o.vn / o.vh } else { 0.0 };
        let vr = air && x < -0.5 && x > -1.7 && o.u / m::max2(o.vh, 1.0) < 1.0 && vs < -3.0;
        self.set_w(hw::VRS, vr);
        let lf = self.fuel < 0.1 * self.sp.mass_fuel;
        self.set_w(hw::LOW_FUEL, lf);
        let ef = !self.engines[0].running || !self.engines[1].running;
        self.set_w(hw::ENGINE_FAIL, ef);
        let fi = self.fire[0].on || self.fire[1].on;
        self.set_w(hw::ENGINE_FIRE, fi);
        let tr = self.tr_fail != TrFail::None;
        self.set_w(hw::TAIL_ROTOR, tr);
        self.pull_up_timer -= dt;
        if self.pull_up_timer <= 0.0 {
            self.pull_up_timer = 0.25;
            let mut danger = false;
            if air && (gs > 20.0 || vs < -8.0) && w.is_some() {
                for t in [2.0, 4.0, 6.0, 9.0] {
                    let px = self.pos.x + self.velocity.x * t;
                    let pz = self.pos.z + self.velocity.z * t;
                    let py = self.pos.y + self.velocity.y * t - self.h_static;
                    let mut hgt = ground_at(w, px, pz);
                    if matches!(w, Some(ww) if ww.caps().obstacle_span) {   // passing well below a bridge deck is not a threat
                        if let Some(sp) = w.as_mut().unwrap().obstacle_span(px, pz) { if is_finite(sp.top) && !(py < sp.bottom - 10.0) { hgt = m::max2(hgt, sp.top); } }
                    } else if let Some(ob) = obstacle_height(w, px, pz) { if is_finite(ob) { hgt = m::max2(hgt, ob); } }
                    if py < hgt + 8.0 { danger = true; break; }
                }
            }
            self.set_w(hw::PULL_UP, danger);
        }
    }

    pub fn get_visual_state(&mut self) -> &HVisual {
        let (pp, s) = (&self.p, &self.s);
        let v = &mut self.visual;
        v.time = self.step_count as f64 * H;
        v.airspeed = self.airspeed; v.mach = self.mach; v.on_ground = self.on_ground; v.aoa = self.aoa;
        v.aileron = self.aileron; v.elevator = self.elevator; v.rudder = self.rudder;
        for i in 0..self.wheels.len() { v.gear_compression[i] = self.wheels[i].comp; }
        v.wheel_speed = if self.contact { m::hypot2(self.velocity.x, self.velocity.z) } else { 0.0 };
        for i in 0..2 { v.engine_n1[i] = self.engines[i].n1; v.engine_throttle[i] = self.col; }
        let rt = &mut v.rotor;
        rt.rpm = self.rotor_rpm; rt.collective = self.col; rt.cyclic_x = s.c_lat; rt.cyclic_y = -s.c_lon; rt.pedal = s.c_ped;
        rt.omega = s.om; rt.tail_omega = s.om * pp.gear_t; rt.coning = self.o.coning; rt.tilt_lon = s.a_lon; rt.tilt_lat = s.a_lat;
        v.canopy = self.doors;
        v.lights = self.lights;
        v.stabilator = s.stab;
        v.vibration = self.vibration;
        &self.visual
    }
}

/// Autopilot event mode code: -1 null, 0 hover, 1 cruise, 2 nav.
pub fn mode_code(md: HMode) -> f64 {
    match md { HMode::None => -1.0, HMode::Hover => 0.0, HMode::Cruise => 1.0, HMode::Nav => 2.0 }
}

/// `world.getObstacleHeight(x, z)` when the world has it.
#[inline]
pub(crate) fn obstacle_height(w: W, x: f64, z: f64) -> Option<f64> {
    match w { Some(ww) if ww.caps().obstacle_height => Some(ww.obstacle_height(x, z)), _ => None }
}

#[inline]
fn hit_test(w: W, x: f64, y: f64, z: f64, r: f64) -> Option<u32> {
    match w { Some(ww) if ww.caps().hit_test => ww.hit_test(x, y, z, r), _ => None }
}
