//! src/flight/fixedwing.js: the fixed-wing 6-DOF model (240 Hz sub-steps). Functions keep the JS names and order;
//! the FCS, autopilot and failure effects are `impl FixedWing` blocks in fcs.rs, autopilot.rs and fw_failures.rs.
//!
//! Body axes (three.js): nose -Z, up +Y, right wing +X. p = -omega.z (roll right), q = omega.x, r = -omega.y.
use crate::aero::{detents_from, flap_config, Aero, AeroSt, Coeffs, Detent, DragOut, FlapCfg, LiftParams};
use crate::atmosphere::{cas_from_tas_dt, isa_dt, tas_from_cas_dt, Isa, RHO0};
use crate::weather::{oat_thrust_factor, CloudsCfg, Weather, WeatherCfg};
use crate::autopilot::{approach_geometry, find_approach, ApOut, ApState, Autopilot, Geo};
use crate::engine::{EngineAir, EngineCmd, Powerplant};
use crate::events::{b, Ev, Events, Warn};
use crate::fcs::FcsState;
use crate::failures::FailureManager;
use crate::fw_failures::{Fx, FwFailState};
use crate::js::{is_finite, nn};
use crate::jsmath as m;
use crate::json::Json;
use crate::three::{v3, EulerYXZ, Quat, Vec3};
use crate::util::{clamp, lerp, move_toward, smoothstep, wrap360, DEG, FT, G0, KT};
use crate::world::{ground_at, is_water, on_runway_or, Span, World};
use crate::nav::{Lnav, LnavOut, NavCat, NavIn, Route};
use alloc::vec::Vec;

pub const MAX_FRAME_DT: f64 = 0.25;
const FLOOR_LEAD: f64 = 3.5;
const LE_TREND: f64 = 10.0;
const RIME_CD: f64 = 0.004;

pub type W<'a, 'b> = &'a mut Option<&'b mut dyn World>;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Input { pub pitch: f64, pub roll: f64, pub yaw: f64, pub throttle: f64, pub brake: f64 }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Law { Fighter, Airbus, Conventional }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WheelKind { Main, Nose, Tail }

#[derive(Clone, Debug)]
pub struct Wheel {
    pub kind: WheelKind,
    pub r0: Vec3,
    pub r: Vec3,
    pub k: f64,
    pub c: f64,
    pub steer: bool,
    pub brake: bool,
    pub contact: bool,
    pub load: f64,
    pub comp: f64,
    pub share: f64,
    // failure state (fw_failures.rs): leg position, failed leg, alternate extension frees it, stuck position
    pub leg: f64,
    pub gear_fail: bool,
    pub alt_ok: bool,
    pub stuck: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StructKind { Tail, Nose, Belly, Nacelle, Wing, Top }

/// Crash reasons (the Turkish texts live in the JS adapter, same order).
#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    None = 0, Numeric, Water, Terrain, Slammed, HardGearBroke, GearBroke, BellyNoGear, TailHard, HardLanding, Bank,
    NoseWheelFirst, BellyHard, TailStruck, NoseStruck, BellyStruck, EngineStruck, WingtipStruck, Inverted, Obstacle,
    // helicopter
    HeliTerrain, HeliHard, HeliRotorStrike, HeliRollover, HeliTailStrike, HeliWater,
}

#[derive(Clone, Debug)]
pub struct StructPt { pub r: Vec3, pub kind: StructKind, pub reason: Reason, pub skid: bool }

#[derive(Clone, Copy, Debug)]
pub struct HitSphere { pub r: Vec3, pub rad: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct AirData {
    pub v: f64, pub alpha: f64, pub beta: f64, pub mach: f64, pub qbar: f64, pub ias: f64,
    pub p: f64, pub q: f64, pub r: f64, pub phi: f64, pub theta: f64, pub psi: f64, pub gamma: f64, pub vs: f64,
    pub nz: f64, pub h: f64, pub rho: f64, pub a: f64, pub sigma: f64, pub theta0: f64, pub delta: f64,
    /// standard-day density ratio (engine lapse tables); == sigma without an ISA deviation
    pub sigma_isa: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Moments { pub mbase: f64, pub mde: f64, pub malpha_dim: f64, pub lbase: f64, pub lda: f64, pub nbase: f64, pub ndr: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct Act { pub elevator: f64, pub aileron: f64, pub rudder: f64, pub trim: f64, pub tvc: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct Inertia { pub pitch: f64, pub yaw: f64, pub roll: f64 }

/// Autobrake setting ('' | 'RTO' | a spec key such as 'MED', '1', 'MAX'): 0 = '', 1 = 'RTO', 2 + i = spec key i.
pub type Autobrake = u16;
pub const AB_OFF: Autobrake = 0;
pub const AB_RTO: Autobrake = 1;

#[derive(Clone, Copy, Debug, Default)]
pub struct Sys {
    pub gear_handle_down: bool, pub gear: f64, pub flap_index: f64, pub flap_pos: f64, pub speedbrake_cmd: bool,
    pub speedbrake: f64, pub spoilers: f64, pub ground_spoilers: bool, pub gs_armed: bool, pub reverser_cmd: bool,
    pub canopy_cmd: bool, pub canopy: f64, pub alt_flaps: bool, pub autobrake: Autobrake, pub autobrake_active: bool,
    pub rto_armed: bool, pub lights_on: bool, pub brake: f64, pub parking_brake: bool,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct VSpeeds {
    pub vs1g: f64, pub vls: f64, pub vapp: f64, pub vr: f64, pub v2: f64, pub vref: f64, pub vmo: f64, pub mmo: f64,
    pub vfe: f64, pub vfe_next: f64, pub vle: f64, pub green_dot: f64,
}

/// A320 thrust mode forced by alpha floor ('' | 'A.FLOOR' | 'TOGA LK').
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Floor { #[default] Off, AFloor, TogaLk }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Cause { #[default] None, Stall, LowSpeed }

#[derive(Clone, Copy, Debug, Default)]
pub struct Liftoff { pub x: f64, pub z: f64, pub airspeed: f64, pub ias: f64 }

#[derive(Clone, Debug, Default)]
pub struct VisEngine { pub n1: f64, pub throttle: f64, pub afterburner: f64, pub nozzle: f64, pub reverser: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct Lights { pub nav: bool, pub strobe: bool, pub beacon: bool, pub landing: bool, pub taxi: bool }

/// What a JS handler reads of the model at an emit inside the physics step (the readouts are the previous step's then,
/// the velocity is live): kept for the adapter, which delivers events after the call (no effect on the flight).
/// `td`: position x y z, velocity x y z, heading, pitch, roll, verticalSpeed, ias, airspeed, groundSpeed at the last
/// touchdown event; `crash_warn`: the warnings bits at the crash event.
#[derive(Clone, Copy, Debug, Default)]
pub struct EmitSnap { pub td: [f64; 13], pub crash_warn: f64 }

#[derive(Clone, Debug, Default)]
pub struct Visual {
    pub time: f64, pub airspeed: f64, pub mach: f64, pub on_ground: bool, pub aoa: f64, pub aileron: f64, pub elevator: f64,
    pub rudder: f64, pub flaps: f64, pub slats: f64, pub spoilers: f64, pub speedbrake: f64, pub gear: f64,
    pub gear_compression: Vec<f64>, pub wheel_speed: f64, pub engines: Vec<VisEngine>, pub tvc_pitch: f64, pub tvc_yaw: f64,
    pub canopy: f64, pub buffet: f64, pub steer: f64, pub lights: Lights,
}

/// Spec numbers the hot paths read (JS `??` defaults applied).
#[derive(Clone, Debug)]
pub struct FwSpec {
    pub wing_area: f64, pub span: f64, pub chord: f64, pub engines: usize,
    pub ab_detent: Option<f64>, pub mass_typical: f64, pub fuel_typical: f64, pub fuel_capacity: f64,
    pub inertia_mass: f64, pub inertia_pitch: f64, pub inertia_yaw: f64, pub inertia_roll: f64,
    pub vmo: f64, pub mmo: f64, pub vle: Option<f64>, pub vfe_auto: f64,
    pub takeoff_flap_index: Option<f64>, pub landing_flap_index: Option<f64>, pub flap_time: f64,
    pub speedbrake_max: f64, pub speedbrake_time: f64, pub vls_factor: Option<f64>, pub v_speed_mass: Option<f64>,
    pub v_rotate: f64, pub v2: Option<f64>, pub v_ref: f64, pub spawn_speed: f64, pub service_ceiling: f64,
    pub airliner: bool,
    // gear
    pub g_extend: f64, pub g_retract: f64, pub g_damping: f64, pub g_steer_max: f64, pub g_steer_pedal: f64,
    pub g_max_sink: f64, pub g_stroke: f64, pub g_rolling: f64, pub g_rolling_grass: f64, pub g_brake: f64,
    pub g_lateral: f64, pub g_peak_slip_tan: f64, pub g_breakaway: f64, pub g_tips_over: bool, pub g_slides_over: bool, pub max_touchdown_bank: f64,
    // fcs bits the model reads
    pub takeoff_trim: f64, pub trim_range: Option<(f64, f64)>, pub tvc: Option<(f64, f64)>, pub shaker_cl: f64, pub stall_warner: bool,
    pub cl_alpha_prot: f64, pub pitch_max_low_floor: f64, pub alpha_limit: f64, pub alpha_hold_margin: f64,
    pub thrust_exp: f64, pub thrust_line_y: f64,
    // autobrake
    pub ab_landing: Autobrake, pub ab_decel: Vec<Option<f64>>,
    pub fuselage_radius: f64,
}

pub struct FixedWing {
    pub spec_json: Json,
    pub s: FwSpec,
    pub det: Vec<Detent>,
    pub fighter: bool,
    pub law: Law,
    pub h: f64,
    pub aero: Aero,
    pub pp: Powerplant,
    // public readouts
    pub position: Vec3, pub quaternion: Quat, pub velocity: Vec3, pub omega: Vec3,
    pub airspeed: f64, pub ias: f64, pub mach: f64, pub altitude: f64, pub agl: f64, pub heading: f64, pub pitch: f64,
    pub roll: f64, pub vertical_speed: f64, pub g_force: f64, pub aoa: f64, pub sideslip: f64, pub throttle: f64,
    pub on_ground: bool, pub stalled: bool, pub crashed: bool, pub crash_reason: Reason, pub crash_hit: Option<u32>,
    pub crash_cause: Cause, pub aileron: f64, pub elevator: f64, pub rudder: f64, pub trim: f64,
    pub gear: f64, pub gear_handle_down: bool, pub flaps: f64, pub flaps_index: f64, pub flaps_label: usize,
    pub slats: f64, pub spoilers: f64, pub speedbrake: f64, pub reverser: f64, pub brakes: f64, pub fuel: f64,
    /// the menu's "Sınırsız yakıt": no fuel burn until the next reset (`Action::UnlimitedFuel`)
    pub fuel_unlimited: bool,
    pub parking_brake: bool, pub autobrake: Autobrake, pub ground_speed: f64, pub mass: f64,
    /// warnings by Warn code (only the ones this aircraft has: see `warn_keys`)
    pub warnings: [bool; 14],
    pub warn_keys: Vec<Warn>,
    pub athr_mode: Floor,
    pub autopilot: Autopilot,
    pub canopy: f64, pub tvc_pitch: f64, pub buffet: f64,
    pub v_speeds: VSpeeds,
    pub pending_throttle: Option<f64>,
    pub tail_strike: bool,
    pub ditched: bool,
    pub fx: Fx,
    // internal
    pub pos: Vec3, pub quat: Quat, pub prev_pos: Vec3, pub prev_quat: Quat,
    pub acc: f64,
    pub inertia: Inertia,
    pub ad: AirData,
    pub cfg: FlapCfg, pub lp: LiftParams, pub co: Coeffs, pub cd: DragOut,
    pub mom: Moments,
    pub act: Act,
    pub ap_out: ApOut,
    pub sys: Sys,
    pub wow: bool,
    pub flap_index_target: f64, pub flap_index_actual: f64,
    pub wheels: Vec<Wheel>,
    pub s0: f64, pub bump: f64, pub z_main: f64, pub y_ground: f64, pub gear_height: f64, pub tip_g: f64, pub on_wheels: f64,
    pub structure: Vec<StructPt>,
    pub tail_strike_deg: f64,
    pub reach: f64,
    pub hit_spheres: [HitSphere; 5],
    pub hit_radius: f64,
    pub fcs: FcsState,
    pub fs: crate::fcs::FcsSpec,
    pub aps: crate::autopilot::ApSpec,
    pub ap: ApState,
    pub failures: FailureManager,
    pub fl: FwFailState,
    pub visual: Visual,
    pub emit_snap: EmitSnap,
    pub time: f64,
    pub events: Events,
    // _resetInternals fields
    pub air_time: f64, pub no_contact_time: f64, pub ground_time: f64, pub fast_roll: bool, pub takeoff_armed: bool,
    pub liftoff: Option<Liftoff>, pub contact: bool, pub g_smooth: f64, pub load_acc: f64, pub load_n: f64, pub agl_cg: f64,
    pub wheel_was: bool, pub tail_was: bool, pub hit_timer: f64, pub warn_timer: f64, pub runway_timer: f64, pub on_runway: bool,
    pub lever_ref: Option<f64>, pub lever_target: f64, pub lever_latched: bool, pub last_brake_in: f64, pub ab_latched: bool,
    pub floor: Floor, pub floor_lever0: f64, pub floor_lever_max: f64,
    pub ias_prev: Option<f64>, pub ias_rate: f64, pub low_speed_at: f64, pub stall_at: f64,
    pub climbout: bool, pub takeoff_mode: bool,
    // fields undefined until first written in JS
    pub lever: Option<f64>, pub eff_lever: Option<f64>, pub decel: Option<f64>, pub ab_i: Option<f64>,
    pub ab_was: bool, pub stall_was: bool, pub low_speed_t: f64, pub emerg_at: Option<f64>, pub steer: f64,
    pub stuck: bool, pub phi_ge: f64, pub ge_lift: f64, pub aero_st: AeroSt, pub float_y: f64, pub zfw: f64,
    // module scratch of fixedwing.js that crosses function boundaries
    pub vb: Vec3, pub fw: Vec3, pub tw: Vec3, pub fwd: Vec3, pub right: Vec3, pub up: Vec3, pub omega_w: Vec3,
    /// assisted flight layer (src/flight/assist.js), created by set_assist(true); None = JS null
    pub assist: Option<crate::assist::FwAssist>,
    /// weather (src/flight/weather.js), None = still standard air (JS `_wx` null)
    pub wx: Option<Weather>,
    // route following (src/nav): the host attaches a Route with set_route(); `lnav.out` = the guidance (`nav`)
    pub route: Option<alloc::boxed::Box<Route>>,
    pub lnav: Lnav,
    /// `this.nav !== null` (the guidance is `lnav.out`; null until the first update after set_route)
    pub nav_present: bool,
    pub nav_in: NavIn,
}

fn guess_kind(name: &str) -> WheelKind {
    let l = name.to_ascii_lowercase();
    if l.contains("nose") { WheelKind::Nose } else if l.contains("tail") { WheelKind::Tail } else { WheelKind::Main }
}

fn kind_of(s: &str) -> Option<WheelKind> {
    match s { "main" => Some(WheelKind::Main), "nose" => Some(WheelKind::Nose), "tail" => Some(WheelKind::Tail), "" => None, _ => Some(WheelKind::Tail) }
}

impl FixedWing {
    /// `createFixedWingModel(spec, { contacts })`. spec: the spec object as JSON; contacts: the rig contacts (JSON
    /// array, or Null for spec.contacts).
    /// `FixedWing::with_seed` with the seed JS gets at `Date.now() == 0`.
    pub fn new(spec: Json, contacts: &Json) -> FixedWing { FixedWing::with_seed(spec, contacts, 0x9e3779b9) }

    /// `createFixedWingModel(spec, { contacts })`; `seed` = the random-failure RNG state (JS: `(Date.now() ^ 0x9e3779b9) >>> 0`).
    pub fn with_seed(spec: Json, contacts: &Json, seed: u32) -> FixedWing {
        let fighter = spec.s("category") == Some("fighter");
        let law = match spec.get("fcs").s("law") { Some("fighter") => Law::Fighter, Some("airbus") => Law::Airbus, _ => Law::Conventional };
        let aero = Aero::new(&spec);
        let pp = Powerplant::new(&spec);
        let det = detents_from(&spec);
        let s = Self::read_spec(&spec, fighter);
        let ne = pp.engines.len();
        let mut warn_keys = alloc::vec![Warn::Stall, Warn::Overspeed, Warn::Gear, Warn::Bank, Warn::SinkRate, Warn::PullUp,
            Warn::EngineFail, Warn::EngineFire, Warn::Hydraulic, Warn::GearUnsafe];
        if law == Law::Airbus { warn_keys.extend_from_slice(&[Warn::LowEnergy, Warn::AlphaFloor, Warn::TogaLock]); }
        if fighter { warn_keys.push(Warn::LowSpeed); }
        let mut fwm = FixedWing {
            h: spec.f("substep").unwrap_or(1.0 / 240.0),
            fighter, law, aero, pp, det, s,
            position: Vec3::ZERO, quaternion: Quat::IDENTITY, velocity: Vec3::ZERO, omega: Vec3::ZERO,
            airspeed: 0.0, ias: 0.0, mach: 0.0, altitude: 0.0, agl: 0.0, heading: 0.0, pitch: 0.0, roll: 0.0,
            vertical_speed: 0.0, g_force: 1.0, aoa: 0.0, sideslip: 0.0, throttle: 0.0, on_ground: true, stalled: false,
            crashed: false, crash_reason: Reason::None, crash_hit: None, crash_cause: Cause::None,
            aileron: 0.0, elevator: 0.0, rudder: 0.0, trim: 0.0, gear: 1.0, gear_handle_down: true, flaps: 0.0,
            flaps_index: 0.0, flaps_label: 0, slats: 0.0, spoilers: 0.0, speedbrake: 0.0, reverser: 0.0, brakes: 0.0,
            fuel: 0.0, fuel_unlimited: false, parking_brake: false, autobrake: AB_OFF, ground_speed: 0.0, mass: 0.0,
            warnings: [false; 14], warn_keys,
            athr_mode: Floor::Off,
            autopilot: Autopilot::default(),
            canopy: 0.0, tvc_pitch: 0.0, buffet: 0.0,
            v_speeds: VSpeeds::default(),
            pending_throttle: None, tail_strike: false, ditched: false, fx: Fx::neutral(),
            pos: Vec3::ZERO, quat: Quat::IDENTITY, prev_pos: Vec3::ZERO, prev_quat: Quat::IDENTITY, acc: 0.0,
            inertia: Inertia { pitch: 1.0, yaw: 1.0, roll: 1.0 },
            ad: AirData { nz: 1.0, rho: RHO0, a: 340.0, sigma: 1.0, theta0: 1.0, delta: 1.0, sigma_isa: 1.0, ..Default::default() },
            cfg: FlapCfg::default(), lp: LiftParams::default(), co: Coeffs::default(), cd: DragOut::default(),
            mom: Moments { mbase: 0.0, mde: 1.0, malpha_dim: -1.0, lbase: 0.0, lda: 1.0, nbase: 0.0, ndr: 1.0 },
            act: Act::default(), ap_out: ApOut::default(),
            sys: Sys { gear_handle_down: true, gear: 1.0, lights_on: true, ..Default::default() },
            wow: true, flap_index_target: 0.0, flap_index_actual: 0.0,
            wheels: Vec::new(), s0: 0.0, bump: 0.0, z_main: 0.0, y_ground: 0.0, gear_height: 0.0, tip_g: 9.0, on_wheels: 1.0, structure: Vec::new(),
            tail_strike_deg: 15.0, reach: 0.0, hit_spheres: [HitSphere { r: Vec3::ZERO, rad: 0.0 }; 5], hit_radius: 0.0,
            fcs: FcsState::default(), fs: Default::default(), aps: Default::default(), ap: ApState::default(), failures: FailureManager::new(seed), fl: FwFailState::default(),
            visual: Visual::default(), emit_snap: EmitSnap::default(), time: 0.0, events: Events::default(), assist: None, wx: None,
            route: None, lnav: Lnav::new(), nav_present: false, nav_in: NavIn::default(),
            air_time: 0.0, no_contact_time: 0.0, ground_time: 0.0, fast_roll: false, takeoff_armed: true, liftoff: None,
            contact: true, g_smooth: 1.0, load_acc: 0.0, load_n: 0.0, agl_cg: 0.0, wheel_was: true, tail_was: false, hit_timer: 0.0,
            warn_timer: 0.0, runway_timer: 0.0, on_runway: true, lever_ref: None, lever_target: 0.0, lever_latched: false,
            last_brake_in: 0.0, ab_latched: false, floor: Floor::Off, floor_lever0: 0.0, floor_lever_max: 0.0,
            ias_prev: None, ias_rate: 0.0, low_speed_at: -1e9, stall_at: -1e9, climbout: false, takeoff_mode: false,
            lever: None, eff_lever: None, decel: None, ab_i: None, ab_was: false, stall_was: false, low_speed_t: 0.0,
            emerg_at: None, steer: 0.0, stuck: false, phi_ge: 1.0, ge_lift: 1.0, aero_st: AeroSt::default(), float_y: 0.0,
            zfw: f64::NAN,
            vb: Vec3::ZERO, fw: Vec3::ZERO, tw: Vec3::ZERO, fwd: Vec3::ZERO, right: Vec3::ZERO, up: Vec3::ZERO, omega_w: Vec3::ZERO,
            spec_json: spec,
        };
        fwm.mass = fwm.s.mass_typical;
        fwm.v_speeds.vmo = fwm.s.vmo; fwm.v_speeds.mmo = fwm.s.mmo; fwm.v_speeds.vle = fwm.s.vle.unwrap_or(0.0);
        fwm.build_geometry(contacts);
        fwm.fcs_init();
        fwm.ap_init();
        // _navIn: bankMax / rollTime / headingGain from spec.autopilot (same defaults as the autopilot)
        let (bm, rr, kh) = (fwm.aps.bank_max, fwm.aps.roll_rate, fwm.aps.khdg);
        fwm.nav_in = NavIn { category: NavCat::from_str(fwm.spec_json.s("category")), bank_max: bm * DEG, roll_time: bm / rr,
            heading_gain: if fighter { 3.5 } else { kh }, on_ground: true, ..Default::default() };
        fwm.fl_init();
        let nw = fwm.wheels.len();
        fwm.visual = Visual {
            on_ground: true, gear: 1.0, gear_compression: alloc::vec![0.0; nw],
            engines: (0..ne).map(|_| VisEngine::default()).collect(),
            lights: Lights { nav: true, strobe: false, beacon: true, landing: false, taxi: false }, ..Default::default()
        };
        fwm.reset_internals();
        fwm.flaps_label = 0;
        fwm
    }

    pub(crate) fn read_spec(spec: &Json, fighter: bool) -> FwSpec {
        let mass = spec.get("mass");
        let inertia = spec.get("inertia");
        let limits = spec.get("limits");
        let g = spec.get("gear");
        let peak_slip = g.f_or("peakSlipDeg", 0.0);
        let fcs = spec.get("fcs");
        let tr = fcs.get("trimRange");
        let tvc = fcs.get("tvc");
        let ab = spec.get("autobrake");
        let decel = ab.get("decel");
        let mut ab_decel = Vec::new();
        if let Json::Obj(v) = decel { for (_, val) in v { ab_decel.push(val.num()); } }
        let ab_landing = match ab.s("landing") { Some(k) => Self::ab_code(spec, k), None => Self::ab_code(spec, "MED") };
        FwSpec {
            wing_area: spec.f_or("wingArea", f64::NAN), span: spec.f_or("span", f64::NAN), chord: spec.f_or("chord", f64::NAN),
            engines: match spec.f("engines") { Some(n) if crate::js::truthy(n) => n as usize, _ => 1 },
            ab_detent: spec.f("abDetent"),
            mass_typical: mass.f_or("typical", f64::NAN), fuel_typical: mass.f_or("fuelTypical", f64::NAN),
            fuel_capacity: mass.f_or("fuelCapacity", f64::NAN),
            inertia_mass: inertia.f("mass").unwrap_or(mass.f_or("typical", f64::NAN)),
            inertia_pitch: inertia.f_or("pitch", f64::NAN), inertia_yaw: inertia.f_or("yaw", f64::NAN), inertia_roll: inertia.f_or("roll", f64::NAN),
            vmo: limits.f_or("vmo", f64::NAN), mmo: limits.f_or("mmo", f64::NAN), vle: limits.f("vle"),
            vfe_auto: limits.f_or("vfeAuto", 190.0),
            takeoff_flap_index: spec.f("takeoffFlapIndex"), landing_flap_index: spec.f("landingFlapIndex"),
            flap_time: spec.f_or("flapTime", 5.0), speedbrake_max: spec.f_or("speedbrakeMax", 0.5),
            speedbrake_time: spec.f_or("speedbrakeTime", 1.5), vls_factor: spec.f("vlsFactor"), v_speed_mass: spec.f("vSpeedMass"),
            v_rotate: spec.f_or("vRotate", f64::NAN), v2: spec.f("v2"), v_ref: spec.f_or("vRef", f64::NAN),
            spawn_speed: spec.f_or("spawnSpeed", f64::NAN), service_ceiling: spec.f_or("serviceCeiling", 12500.0),
            airliner: spec.s("category") == Some("airliner"),
            g_extend: g.f_or("extendTime", 8.0), g_retract: g.f_or("retractTime", 8.0), g_damping: g.f_or("damping", 0.7),
            g_steer_max: g.f_or("steerMax", 70.0), g_steer_pedal: g.f_or("steerPedal", 7.0), g_max_sink: g.f_or("maxSink", 4.5),
            g_stroke: g.f_or("stroke", 0.35), g_rolling: g.f_or("rollingFriction", 0.015), g_rolling_grass: g.f_or("rollingFrictionGrass", 0.05),
            g_brake: g.f_or("brakeFriction", 0.45), g_lateral: g.f_or("lateralFriction", 0.7), g_breakaway: g.f_or("breakaway", 0.012),
            g_peak_slip_tan: if peak_slip > 0.0 && peak_slip < 90.0 { m::tan(peak_slip * DEG) } else { 0.0 },
            g_tips_over: g.get("tipsOver").truthy(), g_slides_over: g.get("slidesOver").truthy(),
            max_touchdown_bank: spec.get("structure").f_or("maxTouchdownBank", 20.0),
            takeoff_trim: fcs.f_or("takeoffTrim", 0.0),
            trim_range: if tr.truthy() { Some((tr.at(0).num().unwrap_or(f64::NAN), tr.at(1).num().unwrap_or(f64::NAN))) } else { None },
            tvc: if tvc.truthy() { Some((tvc.f_or("max", f64::NAN), tvc.f_or("arm", f64::NAN))) } else { None },
            shaker_cl: fcs.f_or("shakerCL", 0.9), stall_warner: fcs.get("stallWarner").truthy(),
            cl_alpha_prot: fcs.f_or("clAlphaProt", 0.8),
            pitch_max_low_floor: fcs.f("pitchMaxLow").or(fcs.f("pitchMax")).unwrap_or(25.0),
            alpha_limit: fcs.f_or("alphaLimit", 25.0), alpha_hold_margin: fcs.f_or("alphaHoldMargin", 5.0),
            thrust_exp: spec.get("engine").f_or("thrustExp", 1.5), thrust_line_y: spec.get("engine").f_or("thrustLineY", 0.0),
            ab_landing, ab_decel,
            fuselage_radius: crate::js::or(spec.f_or("fuselageRadius", 0.0), 2.0),
        }
        .with_fighter(fighter)
    }

    /// Autobrake code of a spec key ('' = 0, 'RTO' = 1, spec.autobrake.decel keys = 2 + i, else 'MED' = 1000, any other key 1001).
    pub fn ab_code(spec: &Json, k: &str) -> Autobrake {
        if k.is_empty() { return AB_OFF; }
        if k == "RTO" { return AB_RTO; }
        if let Json::Obj(v) = spec.get("autobrake").get("decel") {
            for (i, (kk, _)) in v.iter().enumerate() { if kk == k { return 2 + i as u16; } }
        }
        if k == "MED" { 1000 } else { 1001 }
    }
    pub(crate) fn ab_decel_of(&self, ab: Autobrake) -> Option<f64> {
        if ab >= 2 && ((ab - 2) as usize) < self.s.ab_decel.len() { self.s.ab_decel[(ab - 2) as usize] } else { None }
    }

    #[inline] pub fn warn(&self, k: Warn) -> bool { self.warnings[k as usize] }
    #[inline] pub fn emit(&mut self, ev: Ev, code: u16, a: &[f64]) { self.events.push(ev, code, a); }

    // -------------------------------------------------------------------------------------------- geometry
    pub(crate) fn build_geometry(&mut self, contacts: &Json) {
        let spec = &self.spec_json;
        let src = if contacts.len() >= 2 { contacts } else { spec.get("contacts") };
        struct C { kind: WheelKind, x: f64, y: f64, z: f64 }
        let list: Vec<C> = src.as_arr().iter().map(|c| {
            let p = if c.get("position").truthy() { c.get("position") } else { c };
            let name = c.s("name").unwrap_or("");
            let kind = c.s("kind").and_then(kind_of).unwrap_or_else(|| guess_kind(name));
            C { kind, x: p.f_or("x", f64::NAN), y: p.f_or("y", f64::NAN), z: p.f_or("z", f64::NAN) }
        }).collect();
        let g = spec.get("gear");
        let s0 = g.f_or("staticCompression", 0.2);
        self.s0 = s0;
        self.bump = g.f_or("bumpStop", 0.3);
        self.wheels = list.iter().map(|c| Wheel {
            kind: c.kind, r0: v3(c.x, c.y, c.z), r: v3(c.x, c.y - s0, c.z), k: 1.0, c: 1.0, steer: c.kind != WheelKind::Main,
            brake: c.kind == WheelKind::Main, contact: false, load: 0.0, comp: 0.0, share: 0.0,
            leg: f64::NAN, gear_fail: false, alt_ok: false, stuck: f64::NAN,
        }).collect();
        let n_main = self.wheels.iter().filter(|w| w.kind == WheelKind::Main).count();
        let n_oth = self.wheels.len() - n_main;
        // reduce((a, w) => a + w.r0.z, 0) / n
        let zm = if n_main > 0 { let mut a = 0.0; for w in self.wheels.iter().filter(|w| w.kind == WheelKind::Main) { a += w.r0.z; } a / n_main as f64 } else { 1.0 };
        let zn = if n_oth > 0 { let mut a = 0.0; for w in self.wheels.iter().filter(|w| w.kind != WheelKind::Main) { a += w.r0.z; } a / n_oth as f64 } else { -5.0 };
        let nose_share = if n_oth > 0 { clamp(zm / (zm - zn), 0.04, 0.4) } else { 0.0 };
        for w in self.wheels.iter_mut() {
            if w.kind == WheelKind::Main { w.share = (1.0 - nose_share) / m::max2(n_main as f64, 1.0); } else { w.share = nose_share / n_oth as f64; }
        }
        self.z_main = zm;
        let mut y_g = f64::INFINITY;
        for c in &list { y_g = m::min2(y_g, c.y); }
        self.y_ground = y_g;
        // sideways g that rolls it over its outer main wheel
        let main_x = self.wheels.iter().find(|w| w.kind == WheelKind::Main).map(|w| w.r0.x);
        self.tip_g = match main_x { Some(x) if n_oth > 0 => m::abs(x) * (-zn) / (zm - zn) / m::max2(0.1, -y_g), _ => 9.0 };
        self.gear_height = -y_g;
        let t = spec.get("structure");
        let mut pts = Vec::new();
        let mut add = |x: f64, y: f64, z: f64, kind: StructKind, reason: Reason| pts.push(StructPt { r: v3(x, y, z), kind, reason, skid: false });
        let tl = t.get("tail");
        if tl.truthy() { add(0.0, y_g + (tl.f_or("z", f64::NAN) - zm) * m::tan(tl.f_or("strikeDeg", f64::NAN) * DEG), tl.f_or("z", f64::NAN), StructKind::Tail, Reason::TailStruck); }
        // tail surfaces off the centerline (NF-5 stabilator tips): tail-strike points at their own static angle
        let tt = t.get("tailTips");
        if tt.truthy() { for sgn in [-1.0, 1.0] { add(sgn * tt.f_or("x", f64::NAN), y_g + (tt.f_or("z", f64::NAN) - zm) * m::tan(tt.f_or("strikeDeg", f64::NAN) * DEG), tt.f_or("z", f64::NAN), StructKind::Tail, Reason::TailStruck); } }
        let nose = t.get("nose");
        if nose.truthy() { add(0.0, y_g + nose.f_or("height", f64::NAN), nose.f_or("z", f64::NAN), StructKind::Nose, Reason::NoseStruck); }
        let belly = t.get("belly");
        if belly.truthy() {
            add(0.0, y_g + belly.f_or("height", f64::NAN), belly.f_or("z", f64::NAN), StructKind::Belly, Reason::BellyStruck);
            add(0.0, y_g + belly.f_or("height", f64::NAN) + 0.2, (if nose.truthy() { nose.f_or("z", f64::NAN) } else { -5.0 }) * 0.5, StructKind::Belly, Reason::BellyStruck);
        }
        let nac = t.get("nacelle");
        if nac.truthy() { for sgn in [-1.0, 1.0] { add(sgn * nac.f_or("x", f64::NAN), y_g + nac.f_or("clearance", f64::NAN), nac.f_or("z", f64::NAN), StructKind::Nacelle, Reason::EngineStruck); } }
        let wt = t.get("wingtip");
        if wt.truthy() { for sgn in [-1.0, 1.0] { add(sgn * wt.f_or("x", f64::NAN), y_g + wt.f_or("height", f64::NAN), wt.f_or("z", f64::NAN), StructKind::Wing, Reason::WingtipStruck); } }
        let top = t.get("top");
        if top.truthy() { add(0.0, y_g + top.f_or("height", f64::NAN), top.f_or("z", 0.0), StructKind::Top, Reason::Inverted); }
        self.structure = pts;
        self.tail_strike_deg = if tl.truthy() { tl.f_or("strikeDeg", f64::NAN) } else { 15.0 };
        let len = crate::js::or(spec.f_or("length", 0.0), 20.0);
        self.reach = m::max2(spec.f_or("span", f64::NAN) / 2.0, len / 2.0) + 2.0;
        let (l, bb, r) = (len, spec.f_or("span", f64::NAN), crate::js::or(spec.f_or("fuselageRadius", 0.0), 2.0));
        self.hit_spheres = [
            HitSphere { r: v3(0.0, 0.0, -l * 0.33), rad: r * 1.1 }, HitSphere { r: v3(0.0, 0.0, 0.0), rad: r * 1.2 },
            HitSphere { r: v3(0.0, r * 0.8, l * 0.36), rad: r * 1.2 },
            HitSphere { r: v3(-bb * 0.3, 0.0, l * 0.05), rad: bb * 0.14 }, HitSphere { r: v3(bb * 0.3, 0.0, l * 0.05), rad: bb * 0.14 },
        ];
        self.hit_radius = m::max2(l, bb) * 0.55;
    }

    pub(crate) fn setup_struts(&mut self) {
        let w_ = self.mass * G0;
        let (s0, bump) = (self.s0, self.bump);
        let damping = self.s.g_damping;
        let mass = self.mass;
        for w in self.wheels.iter_mut() {
            w.k = (w.share * w_) / (s0 * (1.0 + m::pow(s0 / bump, 2.0)));
            w.c = 2.0 * damping * m::sqrt(w.k * w.share * mass);
        }
    }

    pub(crate) fn update_inertia(&mut self) {
        let mr = self.mass / self.s.inertia_mass;
        let f = 0.35 + 0.65 * mr;
        self.inertia.pitch = self.s.inertia_pitch * f; self.inertia.yaw = self.s.inertia_yaw * f; self.inertia.roll = self.s.inertia_roll * f;
    }

    // -------------------------------------------------------------------------------------------- reset
    pub fn reset_internals(&mut self) {
        self.velocity.set(0.0, 0.0, 0.0); self.omega.set(0.0, 0.0, 0.0); self.acc = 0.0;
        self.crashed = false; self.crash_reason = Reason::None; self.crash_hit = None; self.stalled = false; self.tail_strike = false;
        self.air_time = 0.0; self.no_contact_time = 0.0; self.ground_time = 0.0; self.fast_roll = false; self.takeoff_armed = true;
        self.liftoff = None; self.contact = true; self.wheel_was = true; self.g_smooth = 1.0; self.load_acc = 0.0; self.load_n = 0.0; self.agl_cg = 0.0; self.on_wheels = 1.0;
        self.tail_was = false; self.hit_timer = 0.0; self.warn_timer = 0.0; self.runway_timer = 0.0; self.on_runway = true;
        self.lever_ref = None; self.lever_target = 0.0; self.lever_latched = false; self.last_brake_in = 0.0; self.ab_latched = false;
        self.floor = Floor::Off; self.floor_lever0 = 0.0; self.floor_lever_max = 0.0; self.athr_mode = Floor::Off; self.crash_cause = Cause::None;
        self.ias_prev = None; self.ias_rate = 0.0; self.low_speed_at = -1e9; self.stall_at = -1e9;
        self.climbout = false; self.takeoff_mode = false;
        for w in self.wheels.iter_mut() { w.contact = false; w.load = 0.0; w.comp = 0.0; }
        for k in 0..self.warn_keys.len() { let kk = self.warn_keys[k]; self.warnings[kk as usize] = false; }
        self.act = Act::default();
        self.ap_reset();
        self.autopilot.on = false; self.autopilot.mode = Default::default();
        self.lnav.reset();
    }

    /// `reset(start, world, opts)`. start.altitude None = on the ground.
    /// Weather (fixedwing.js setWeather): None = off. Kept across resets (a reset re-seeds the turbulence).
    pub fn set_weather(&mut self, cfg: Option<WeatherCfg>, clouds: Option<CloudsCfg>) {
        let size = 0.5 * self.s.span + 3.0 * self.s.chord;
        let was = self.wx.take();
        self.wx = cfg.map(|c| Weather::new(c, clouds, size, was));
        self.pp.oat_k = match cfg { Some(c) => oat_thrust_factor(c.oat_dev_c, self.fighter), None => 1.0 };
    }

    /// Current wind at the aircraft (world m/s, gust included); zero without weather.
    pub fn wind_at(&self) -> Vec3 {
        match self.wx.as_ref() { Some(wx) => wx.wind_at(self.agl_cg), None => Vec3::default() }
    }

    #[inline]
    pub(crate) fn oat_dev(&self) -> f64 { match self.wx.as_ref() { Some(wx) => wx.cfg.oat_dev_c, None => 0.0 } }

    pub fn reset(&mut self, start: &Start, mut world: Option<&mut dyn World>, opts: &ResetOpts) {
        let w = &mut world;
        self.events.clear();
        self.failures_reset();
        self.ditched = false;
        self.reset_internals();
        self.fuel = clamp(opts.fuel.unwrap_or(self.s.fuel_typical), 0.0, self.s.fuel_capacity);
        self.fuel_unlimited = false;
        self.mass = opts.mass.unwrap_or(self.s.mass_typical);
        self.zfw = self.mass - self.fuel;
        self.update_inertia();
        self.setup_struts();
        let heading = start.heading.unwrap_or(0.0);
        let sys = &mut self.sys;
        sys.speedbrake_cmd = false; sys.speedbrake = 0.0; sys.spoilers = 0.0; sys.ground_spoilers = false; sys.gs_armed = false;
        sys.reverser_cmd = false; sys.canopy_cmd = false; sys.canopy = 0.0; sys.alt_flaps = false; sys.autobrake = AB_OFF; sys.autobrake_active = false;
        sys.rto_armed = false; sys.brake = 0.0;
        for e in &mut self.pp.engines { e.out = false; } // includes apron shutdown
        self.pp.set_spool(0.0, 0.0);
        if let Some(wx) = self.wx.as_mut() { wx.reset(); if wx.air.is_some() { self.low_speed_t = 0.0; } }
        let airborne = matches!(start.altitude, Some(a) if is_finite(a));
        if !airborne { self.reset_ground(start, w, heading, opts); } else { self.reset_air(start, w, heading, opts); }
        self.prev_pos = self.pos; self.prev_quat = self.quat;
        if !airborne { let (p, agl) = (self.pos, self.agl_cg); if let Some(wx) = self.wx.as_mut() { wx.air_start(&p, agl); } }
        self.air_data(w);
        self.update_vspeeds();
        self.update_readouts(w, 1.0);
        self.pending_throttle = Some(self.lever_target);
        self.lever_latched = airborne; self.lever_ref = None;
        // an attached route is flown again from the new position
        if let Some(r) = self.route.as_mut() { r.restart(self.pos.x, self.pos.z, heading); self.update_nav(0.0); }
        self.assist_reset();
    }

    // Same loaded-tyre plane as FixedWingModel._fitStand. Only used for a
    // dispatch at a stand with the brake set, never a touchdown or taxi.
    fn fit_stand(&mut self, start: &Start, w: W, heading: f64) {
        let (mut y, mut pitch, mut roll) = (self.pos.y, 0.0, 0.0);
        let mut q = Quat::IDENTITY;
        for pass in 0..5 {
            q.set_from_euler_yxz(pitch, -heading, roll);
            let (mut dy, mut dp, mut dr, mut pp, mut rr) = (0.0, 0.0, 0.0, 0.0, 0.0);
            for wh in &self.wheels {
                let mut v = wh.r0;
                let (p, b) = (-v.z, v.x);
                v.apply_quaternion(&q);
                let e = ground_at(w, start.x + v.x, start.z + v.z) - y - v.y;
                if pass == 4 && m::abs(e) >= self.s0 { return; }
                dy += wh.share * e;
                dp += wh.share * e * p; pp += wh.share * p * p;
                dr += wh.share * e * b; rr += wh.share * b * b;
            }
            if !(pp > 0.0 && rr > 0.0) { return; }
            y += dy; pitch += dp / pp; roll += dr / rr;
            if !(pitch * pitch + roll * roll < 0.16 * 0.16) { return; }
        }
        self.quat.set_from_euler_yxz(pitch, -heading, roll);
        self.pos.y = y;
    }

    pub(crate) fn reset_ground(&mut self, start: &Start, w: W, heading: f64, opts: &ResetOpts) {
        self.sys.gear_handle_down = true; self.sys.gear = 1.0;
        let to = opts.flap_index.or(self.s.takeoff_flap_index).unwrap_or(0.0);
        self.sys.flap_index = to; self.sys.flap_pos = to;
        self.sys.parking_brake = opts.parking_brake.unwrap_or(true);
        let nose = self.wheels.iter().find(|w| w.kind != WheelKind::Main).map(|w| w.r0);
        let main = self.wheels.iter().find(|w| w.kind == WheelKind::Main).map(|w| w.r0);
        let pitch = match (nose, main) {
            (Some(n), Some(mm)) if m::abs(n.z - mm.z) > 0.1 => m::atan((n.y - mm.y) / (n.z - mm.z)),
            _ => 0.0,
        };
        self.quat.set_from_euler_yxz(pitch, -heading, 0.0);
        let mut g = ground_at(w, start.x, start.z);
        let mut low = f64::INFINITY;
        for i in 0..self.wheels.len() {
            let mut v = self.wheels[i].r0; v.apply_quaternion(&self.quat);
            g = m::max2(g, ground_at(w, start.x + v.x, start.z + v.z));
            low = m::min2(low, v.y);
        }
        self.pos.set(start.x, g - low, start.z);
        if opts.at_stand == Some(true) && self.sys.parking_brake { self.fit_stand(start, w, heading); }
        self.velocity.set(0.0, 0.0, 0.0);
        self.contact = true; self.wheel_was = true; self.wow = true;
        self.act.trim = self.s.takeoff_trim;
        self.lever_target = 0.0; self.eff_lever = Some(0.0);
        self.fcs_reset(false, 0.0, 0.0);
        let mass = self.mass;
        for wh in self.wheels.iter_mut() { wh.contact = true; wh.load = wh.share * mass * G0; wh.comp = 0.35; }
    }

    pub(crate) fn reset_air(&mut self, start: &Start, w: W, heading: f64, opts: &ResetOpts) {
        let alt0 = start.altitude.unwrap();
        let rw = match w { Some(ww) if ww.caps().runways => find_approach(ww.runway_ends(), start.x, start.z, heading, 25000.0, None), _ => None };
        let (mut on_final, mut gs_tan) = (false, 0.0);
        if let Some(ri) = rw {
            let ends = w.as_ref().unwrap().runway_ends();
            let r = &ends[ri];
            gs_tan = r.gs_tan;
            let mut g = Geo::default();
            approach_geometry(r, start.x, start.z, &mut g);
            let d_alt = alt0 - g.gs_alt;
            on_final = m::abs(g.lateral) < 300.0 && m::abs(d_alt) < 150.0 && m::abs(wrap360((heading - r.course) / DEG + 180.0) - 180.0) < 20.0;
        }
        self.mass = self.zfw + self.fuel;
        let vs_clean = self.vs1g(0.0, 0.3);
        let mut speed = start.speed.unwrap_or(self.s.spawn_speed);
        let too_slow = speed < vs_clean * (if self.fighter { 1.25 } else { 1.3 });
        let approach = opts.approach.unwrap_or(on_final || too_slow);
        let (mut flap_index, mut gear_down) = (0.0, false);
        if approach {
            flap_index = self.s.landing_flap_index.unwrap_or((self.det.len() - 1) as f64);
            gear_down = true;
            let vapp = self.vs1g(flap_index, 0.2) * self.s.vls_factor.unwrap_or(if self.fighter { 1.2 } else { 1.23 }) + 5.0 * KT;
            if on_final || !matches!(start.speed, Some(sp) if sp > vapp) { speed = tas_from_cas_dt(vapp, alt0, self.oat_dev()); }
        }
        if let Some(fi) = opts.flap_index { flap_index = fi; }
        if let Some(gd) = opts.gear_down { gear_down = gd; }
        self.sys.flap_index = flap_index; self.sys.flap_pos = flap_index;
        self.sys.gear_handle_down = gear_down; self.sys.gear = if gear_down { 1.0 } else { 0.0 };
        self.sys.parking_brake = false;
        if gear_down && self.s.airliner { self.sys.gs_armed = true; self.sys.autobrake = self.s.ab_landing; }
        let vs = opts.vertical_speed.unwrap_or(if on_final { -speed * gs_tan } else { 0.0 });
        let gamma = m::asin(clamp(vs / speed, -0.5, 0.5));
        self.pos.set(start.x, alt0, start.z);
        self.agl_cg = alt0 - ground_at(w, start.x, start.z) - self.gear_height;
        let bank = opts.bank.unwrap_or(0.0) * DEG;
        self.velocity.set(m::sin(heading) * m::cos(gamma), m::sin(gamma), -m::cos(heading) * m::cos(gamma)).multiply_scalar(speed);
        if let Some(wx) = self.wx.as_mut() { wx.air_start(&self.pos, self.agl_cg); }
        if let Some(wx) = self.wx.as_ref() { let wv = wx.wind_at(self.agl_cg); self.velocity.add(&wv); }   // speed is through the air
        let mut alpha = 3.0 * DEG;
        let mut t = 0.0;
        self.quat.set_from_euler_yxz(alpha + gamma, -heading, -bank);
        self.contact = false; self.wheel_was = false; self.wow = false; self.on_wheels = 0.0;
        for _ in 0..8 {
            self.air_data(w);
            let n = m::cos(gamma) / m::cos(bank);
            self.pp.st.thrust = t;
            alpha = self.alpha_for_n(n);
            self.quat.set_from_euler_yxz(alpha + gamma, -heading, -bank);
            self.air_data(w);
            let d = self.ad.qbar * self.s.wing_area * self.cd.cd;
            t = (d + self.mass * G0 * m::sin(gamma)) / m::max2(m::cos(alpha), 0.5);
        }
        self.pp.limits(self.ad.h, self.ad.mach, self.ad.sigma_isa);
        let count = self.s.engines as f64;
        let te = t / count;
        let power = self.pp.power_for(te);
        let mut ab = 0.0;
        if power >= 1.0 && self.pp.has_ab {
            let st = &self.pp.st;
            ab = clamp((te - st.tmil) / m::max2(st.twet - st.tmil, 1.0), 0.0, 1.0);
        }
        let x = self.pp.spool_for(power);
        self.pp.set_spool(x, ab);
        self.pp.st.thrust = self.pp.thrust_at(self.pp.st.x, ab, 0.0) * count;
        self.lever_target = opts.throttle.unwrap_or_else(|| self.lever_from_power(power, ab));
        self.eff_lever = Some(self.lever_target);
        self.air_data(w);
        self.air_moments(self.pp.st.thrust);
        let u = clamp(-self.mom.mbase / m::max2(self.mom.mde, 1.0), -2.0, 2.0);
        if let Some((lo, hi)) = self.s.trim_range { self.act.trim = clamp(u, lo, hi); self.act.elevator = clamp(u - self.act.trim, -1.0, 1.0); }
        else { self.act.trim = 0.0; self.act.elevator = clamp(u, -1.0, 1.0); }
        self.omega.set(0.0, 0.0, 0.0);
        self.fcs_reset(true, gamma, bank);
        self.air_time = 10.0; self.no_contact_time = 10.0; self.fast_roll = false; self.takeoff_armed = false;
        for wh in self.wheels.iter_mut() { wh.contact = false; wh.load = 0.0; wh.comp = 0.0; }
    }

    // -------------------------------------------------------------------------------------------- helpers
    pub fn vs1g(&self, flap_index: f64, mach: f64) -> f64 {
        let mut cfg = FlapCfg::default();
        flap_config(&self.det, flap_index, &mut cfg);
        let mut lp = LiftParams::default();
        self.aero.lift_params(mach, &cfg, &mut lp);
        m::sqrt((2.0 * self.mass * G0) / (RHO0 * self.s.wing_area * lp.clmax))
    }

    pub fn lever_from_power(&self, power: f64, ab: f64) -> f64 {
        if self.pp.has_ab { if let Some(det) = self.s.ab_detent.filter(|d| crate::js::truthy(*d)) { return if ab > 0.0 { det + ab * (1.0 - det) } else { power * det }; } }
        power
    }
    pub fn lever_power(&self) -> f64 { clamp(m::pow(self.pp.st.x, self.s.thrust_exp), 0.0, 1.0) }
    pub fn effective_lever(&self) -> f64 { self.eff_lever.unwrap_or(self.throttle) }

    pub fn cl_total(&self, alpha: f64) -> f64 {
        let cl = self.aero.cl(alpha, &self.lp);
        let sp = self.sys.spoilers;
        cl * self.ge_lift - (if cl > 0.0 { self.aero.spoiler_cl * sp * sp } else { 0.0 })
    }
    pub fn n_for_alpha(&self, alpha: f64) -> f64 {
        let t = self.pp.st.thrust;
        (self.ad.qbar * self.s.wing_area * self.cl_total(alpha) + t * m::sin(alpha)) / (self.mass * G0)
    }
    pub fn alpha_for_n(&self, n: f64) -> f64 {
        let (mut lo, mut hi) = (self.lp.alpha_stall_neg, self.lp.alpha_stall);
        if self.ad.qbar < 1.0 { return if n >= 0.0 { hi } else { lo }; }
        if self.n_for_alpha(hi) <= n { return hi; }
        if self.n_for_alpha(lo) >= n { return lo; }
        for _ in 0..18 {
            let mid = 0.5 * (lo + hi);
            if self.n_for_alpha(mid) < n { lo = mid; } else { hi = mid; }
        }
        0.5 * (lo + hi)
    }

    // -------------------------------------------------------------------------------------------- commands
    /// fixedwing.js _groundService. Op order in fdm-wasm.mjs: brake, engines, tow, fuel, zfw, curved tow, starter.
    pub fn ground_service(&mut self, op: u32, value: f64, bend: f64) -> bool {
        if self.crashed || self.fighter || !value.is_finite() { return false; }
        if op == 1 && value == 1.0 {
            for e in &mut self.pp.engines { if !e.failed && !e.fire { e.out = false; e.start_n1 = -1.0; } }
            self.pp.refresh();
            return true;
        }
        if !self.on_ground || self.ditched || self.ground_speed > 0.35 || self.throttle > 0.08 { return false; }
        if op == 0 {
            if value != 0.0 && value != 1.0 { return false; }
            self.last_brake_in = 0.0;
            self.parking_brake = value == 1.0;
            self.sys.parking_brake = self.parking_brake;
            return true;
        }
        if self.pp.engines.iter().any(|e| e.fire || e.failed) { return false; }
        if op == 1 && value == 0.0 && self.sys.parking_brake {
            for e in &mut self.pp.engines { e.out = true; e.start_n1 = -1.0; }
            self.pp.refresh();
            return true;
        }
        if op == 6 && self.sys.parking_brake && (0.0..=0.35).contains(&value) && self.pp.engines.iter().all(|e| e.out) {
            for e in &mut self.pp.engines { e.start_n1 = value; }
            return true;
        }
        if self.pp.engines.iter().any(|e| !e.out || e.n1 > 0.05) { return false; }
        if op == 2 || op == 5 {
            let k = if op == 5 { bend } else { 0.0 };
            if self.sys.parking_brake || value <= 0.0 || value > 0.75 || !k.is_finite() || k.abs() > 0.06 { return false; }
            let h = self.heading * DEG;
            let yaw = k * value;
            let chord = if yaw != 0.0 { 2.0 * m::sin(yaw / 2.0) / k } else { value };
            let dx = -m::sin(h + yaw / 2.0) * chord + self.z_main * (m::sin(h + yaw) - m::sin(h));
            let dz = m::cos(h + yaw / 2.0) * chord - self.z_main * (m::cos(h + yaw) - m::cos(h));
            for p in [&mut self.pos, &mut self.prev_pos, &mut self.position] { p.x += dx; p.z += dz; }
            if yaw != 0.0 {
                let mut dq = Quat::IDENTITY;
                dq.set_from_axis_angle(&Vec3 { x: 0.0, y: 1.0, z: 0.0 }, -yaw);
                for q in [&mut self.quat, &mut self.prev_quat, &mut self.quaternion] { q.premultiply(&dq).normalize(); }
                self.heading = wrap360(self.heading + yaw / DEG);
            }
            return true;
        }
        if !self.sys.parking_brake { return false; }
        let limits = self.spec_json.get("mass");
        let mtow = limits.f_or("mtow", f64::NAN);
        if op == 3 && !self.fuel_unlimited && value >= self.fuel && value <= self.s.fuel_capacity && self.zfw + value <= mtow {
            self.fuel = value;
        } else if op == 4 && value >= limits.f_or("empty", f64::NAN) && value <= limits.f_or("mzfw", f64::NAN) && value + self.fuel <= mtow {
            self.zfw = value;
        } else { return false; }
        self.mass = self.zfw + self.fuel;
        self.update_inertia();
        self.setup_struts();
        self.update_vspeeds();
        true
    }

    /// Replacing tanks preserves existing fuel up to the new capacity, without adding any.
    pub fn set_stores(&mut self, delta: f64, curve: &[f64], tanks: f64) -> bool {
        if !tanks.is_finite() || self.s.fuel_capacity + tanks < 0.0 { return false; }
        if !self.fighter || !delta.is_finite() || self.zfw + delta <= 0.0 || !self.aero.set_drag_curve(curve) { return false; }
        self.s.mass_typical += delta + tanks;
        self.s.fuel_capacity += tanks;
        self.s.fuel_typical += tanks;
        self.fuel = self.fuel.min(self.s.fuel_capacity);
        self.zfw += delta;
        self.mass = self.zfw + self.fuel;
        self.update_inertia();
        self.setup_struts();
        self.update_vspeeds();
        true
    }

    /// A fraction of the currently unused capacity. The model owns both
    /// readouts, including the fuel consumed between consecutive ticks.
    pub fn refill(&mut self, fraction: f64) -> i8 {
        if self.crashed { return -1; }
        if !self.fighter || self.on_ground || self.fuel_unlimited ||
            !fraction.is_finite() || fraction <= 0.0 || fraction > 1.0 { return 0; }
        self.fuel = if fraction == 1.0 { self.s.fuel_capacity }
            else { self.fuel + (self.s.fuel_capacity - self.fuel) * fraction };
        self.mass = self.zfw + self.fuel;
        1
    }

    /// `command(action)`: -1 = undefined, 0 = false, 1 = true (the JS return value).
    pub fn command(&mut self, action: Action) -> i8 {
        if self.crashed && action != Action::Lights { return -1; }
        let mut ret: i8 = -1;
        match action {
            Action::Emergency | Action::FireHandle | Action::EngineRestart | Action::ApuStart | Action::GearAlternate => {
                if action == Action::Emergency && self.emerg_at == Some(self.time) { return 0; }
                if action == Action::Emergency { self.emerg_at = Some(self.time); }
                return if self.fl_command(action) { 1 } else { 0 };
            }
            Action::Gear => {
                if self.sys.gear_handle_down && (self.wow || self.on_ground) { self.emit(Ev::Warning, Warn::GearLocked as u16, &[1.0]); return -1; }
                if self.sys.gear_handle_down && self.fx.gear_no_retract { self.emit(Ev::Warning, Warn::GearAltDown as u16, &[1.0]); return -1; }
                self.sys.gear_handle_down = !self.sys.gear_handle_down;
                let d = self.sys.gear_handle_down;
                self.emit(Ev::Gear, 0, &[b(d)]);
            }
            Action::FlapsDown | Action::FlapsUp => {
                self.ap.departure_flaps = 0.0;
                let n = self.det.len();
                if self.fighter { self.sys.alt_flaps = action == Action::FlapsDown; }
                else {
                    let i = clamp(self.sys.flap_index + (if action == Action::FlapsDown { 1.0 } else { -1.0 }), 0.0, (n - 1) as f64);
                    if i == self.sys.flap_index { return -1; }
                    self.sys.flap_index = i;
                }
                let idx = if self.fighter { if self.sys.alt_flaps { 1.0 } else { 0.0 } } else { self.sys.flap_index };
                let li = m::min2(idx, (n - 1) as f64);
                self.emit(Ev::Flaps, 0, &[idx, li]);
            }
            Action::Speedbrake | Action::SpeedbrakeHold | Action::SpeedbrakeRelease => {
                self.sys.speedbrake_cmd = if action == Action::Speedbrake {
                    !self.sys.speedbrake_cmd && self.ap.drag == 0.0
                } else { action == Action::SpeedbrakeHold };
                self.ap.manual_drag = true; self.ap.drag = 0.0;
            }
            Action::Reverser => {
                if !self.pp.has_rev { return -1; }
                if !self.fx.reverser && !self.sys.reverser_cmd { self.emit(Ev::Warning, Warn::ReverserInhibit as u16, &[1.0]); return -1; }
                if !self.sys.reverser_cmd {
                    if !self.wow || matches!(self.lever, Some(l) if l > 0.06) { self.emit(Ev::Warning, Warn::ReverserInhibit as u16, &[1.0]); return -1; }
                    self.sys.reverser_cmd = true;
                } else { self.sys.reverser_cmd = false; self.lever_to_idle(); }
                let on = self.sys.reverser_cmd;
                self.emit(Ev::Reverser, 0, &[b(on)]);
            }
            Action::Canopy => {
                if !self.fighter { return -1; }
                if !self.on_ground || self.ground_speed > 5.0 { return -1; }
                self.sys.canopy_cmd = !self.sys.canopy_cmd;
            }
            Action::Lights => { self.sys.lights_on = !self.sys.lights_on; }
            Action::Autopilot => {
                if !self.fx.ap_avail && !self.autopilot.on {
                    self.emit(Ev::Warning, Warn::ApUnavailable as u16, &[1.0]);
                    self.emit(Ev::Autopilot, 0, &[0.0, -1.0, 1.0]);
                    return -1;
                }
                self.ap_toggle();
            }
            Action::Nav => { self.engage_nav(); }
            Action::UnlimitedFuel => { self.fuel_unlimited = true; return 1; }
            Action::Refill => return self.refill(1.0),
        }
        ret = ret.min(-1);
        self.gear_handle_down = self.sys.gear_handle_down;
        let n = self.det.len();
        self.flaps_index = if self.fighter { if self.sys.alt_flaps || self.sys.gear_handle_down { 1.0 } else { 0.0 } } else { self.sys.flap_index };
        self.flaps_label = m::min2(self.flaps_index, (n - 1) as f64) as usize;
        ret
    }

    // -------------------------------------------------------------------------------------------- route (LNAV)
    /// `setRoute(route)`: attach a Route (or None). The autopilot flies it in NAV; `lnav.out` carries the guidance.
    pub fn set_route(&mut self, route: Option<alloc::boxed::Box<Route>>) {
        self.route = route;
        self.lnav.reset();
        self.nav_present = false;
        if self.route.is_none() { self.autopilot.approach_runway = None; if self.autopilot.lnav { self.autopilot.lnav = false; } }
        else { self.update_nav(0.0); }
    }

    /// Moves the route out of the model (to hand it to another model with set_route). Nothing else changes: the host
    /// calls set_route(None) first when the JS would detach it.
    pub fn take_route(&mut self) -> Option<alloc::boxed::Box<Route>> { self.route.take() }

    /// The attached route, for the host's edits (outside step()).
    pub fn route_mut(&mut self) -> Option<&mut Route> { self.route.as_deref_mut() }

    /// `this.nav`: the LNAV guidance, None while no route is attached.
    pub fn nav(&self) -> Option<&LnavOut> { if self.nav_present { Some(&self.lnav.out) } else { None } }

    /// engageNav(): fly the route (engage the autopilot in NAV, or switch HDG → NAV).
    pub fn engage_nav(&mut self) -> bool { if self.crashed { false } else { self.ap_engage_nav() } }

    pub(crate) fn update_nav(&mut self, dt: f64) {
        let Some(route) = self.route.as_deref_mut() else { return; };
        let s = &mut self.nav_in;
        s.x = self.pos.x; s.z = self.pos.z; s.vx = self.velocity.x; s.vz = self.velocity.z; s.alt = self.pos.y;
        s.hdg = self.ad.psi; s.on_ground = self.wow;
        self.lnav.update(Some(&mut *route), &self.nav_in, dt);
        self.nav_present = true;
        self.autopilot.approach_runway = route.approach.as_ref().map(|a| a.search_id.unwrap_or(a.rw.id));
    }

    // -------------------------------------------------------------------------------------------- step
    pub fn step(&mut self, dt: f64, input: &Input, mut world: Option<&mut dyn World>) {
        let w = &mut world;
        if self.crashed { return; }
        if self.ditched { self.float_step(dt, w); return; }
        let dtc = clamp(if is_finite(dt) { dt } else { 0.0 }, 0.0, MAX_FRAME_DT);
        // assisted flight: the input filter (src/flight/assist.js)
        let inp = if self.assist.as_ref().is_some_and(|a| a.on) { self.assist_input(dtc, input, w) } else { *input };
        self.acc += dtc;
        self.load_acc = 0.0; self.load_n = 0.0;
        self.frame_input(&inp);
        self.update_nav(dt);
        let h = self.h;
        while self.acc >= h {
            self.prev_pos = self.pos; self.prev_quat = self.quat;
            self.substep(h, &inp, w);
            self.acc -= h;
            self.time += h;
            if self.crashed || self.ditched { self.acc = 0.0; break; }
        }
        if self.load_n > 0.0 {
            let g = self.load_acc / self.load_n;
            self.g_smooth += (g - self.g_smooth) * clamp(dt / 0.1, 0.0, 1.0);
        }
        self.frame_systems(dt, &inp, w);
        if !self.crashed { self.fl_frame(dt); self.failures_frame(dt); }
        if self.route.is_some() { self.ap_frame(dt); }
        let t = if self.crashed { 1.0 } else { self.acc / h };
        self.update_readouts(w, t);
    }

    pub(crate) fn frame_input(&mut self, inp: &Input) {
        let x = clamp(if is_finite(inp.throttle) { inp.throttle } else { 0.0 }, 0.0, 1.0);
        if self.lever_latched {
            if self.lever_ref.is_none() { self.lever_ref = Some(x); }
            if m::abs(x - self.lever_ref.unwrap()) > 1e-4 || m::abs(x - self.lever_target) < 0.02 { self.lever_latched = false; }
        }
        self.lever = Some(if self.lever_latched { self.lever_target } else { x });
    }

    /// Reversers stowed: the lever goes back to idle (the input module follows), wherever it stood for reverse thrust.
    fn lever_to_idle(&mut self) {
        self.pending_throttle = Some(0.0);
        self.lever_target = 0.0; self.lever_latched = true; self.lever_ref = None; self.lever = Some(0.0);
    }

    pub(crate) fn substep(&mut self, h: f64, inp: &Input, w: W) {
        self.systems(h, inp);
        if let Some(wx) = self.wx.as_mut() { wx.advance(h, self.agl_cg, self.ad.v, self.ad.psi); wx.air_advance(h, &self.pos, &self.velocity, self.agl_cg, self.ad.v); }
        // the air of the clouds: its slopes and the ice
        let air = self.wx.as_ref().and_then(|w| w.air.as_ref()).map(|a| (a.gx, a.gz, a.rime));
        self.air_data(w);
        if let Some(p) = self.ias_prev { self.ias_rate += ((self.ad.ias - p) / h - self.ias_rate) * (h / 1.0); }
        self.ias_prev = Some(self.ad.ias);
        self.ap_update(h, inp, w);
        let thrust = self.engines_update(h, inp);
        self.air_moments(thrust);
        self.fcs_update(h, inp);
        let act = self.act;
        let (s, bspan, c) = (self.s.wing_area, self.s.span, self.s.chord);
        let ad = self.ad;
        let qs = ad.qbar * s;
        let mut fb = v3(0.0, 0.0, 0.0);
        let mut tb = v3(0.0, 0.0, 0.0);
        let v = ad.v;
        if v > 0.5 {
            let cl = self.cl_total(ad.alpha);
            let cd = self.cd.cd;
            let co = self.co;
            let cy = co.cy + co.cydr * act.rudder;
            let (dx, dy, dz) = (self.vb.x / v, self.vb.y / v, self.vb.z / v);
            let ln = crate::js::or1(m::hypot2(dy, dz));
            let d = match air { Some((_, _, rime)) => qs * (cd + RIME_CD * rime), None => qs * cd };
            let (l, y) = (qs * cl, qs * cy);
            fb.x += -dx * d + y;
            fb.y += -dy * d + l * (-dz / ln);
            fb.z += -dz * d + l * (dy / ln);
            let cm = co.cm + co.cmde * (act.elevator + act.trim);
            let cll = co.cl + co.clda * act.aileron + co.cldr * act.rudder;
            let cn = co.cn + co.cndr * act.rudder + co.cnda * act.aileron;
            tb.x += qs * c * cm;
            tb.z += -qs * bspan * cll;
            tb.y += -qs * bspan * cn;
            if let Some((gx, gz, _)) = air {
                let vs = 2.0 * m::max2(v, 20.0);
                tb.z += -qs * bspan * self.aero.clp * ((gx * self.right.x + gz * self.right.z) * bspan) / vs;
                tb.x += -qs * c * self.aero.cmq * ((gx * self.fwd.x + gz * self.fwd.z) * c) / vs;
            }
        }
        let dtv = match self.s.tvc { Some((max, _)) => act.tvc * max * DEG, None => 0.0 };
        let tc = thrust * m::cos(dtv);
        let ts = thrust * m::sin(dtv);
        fb.z -= tc; fb.y -= ts;
        tb.x += -self.s.thrust_line_y * tc + (match self.s.tvc { Some((_, arm)) => arm, None => 0.0 }) * ts;
        if self.pp.degraded { tb.y += self.pp.st.yaw; }

        let quat = self.quat;
        self.fw = fb; self.fw.apply_quaternion(&quat);
        self.tw.set(0.0, 0.0, 0.0);
        self.up.set(0.0, 1.0, 0.0).apply_quaternion(&quat);
        if self.ground(h, inp, w) { return; }
        let mm = self.mass;
        self.load_acc += self.fw.dot(&self.up) / (mm * G0); self.load_n += 1.0;
        self.ad.nz = self.fw.dot(&self.up) / (mm * G0);

        let fw = self.fw;
        self.velocity.add_scaled_vector(&fw, h / mm);
        self.velocity.y -= G0 * h;
        if self.stuck {
            self.velocity.x = 0.0; self.velocity.z = 0.0;
            self.omega_w = self.omega; self.omega_w.apply_quaternion(&self.quat); self.omega_w.y = 0.0;
            let mut qi = self.quat; qi.invert();
            self.omega_w.apply_quaternion(&qi);
            self.omega = self.omega_w;
        }
        let vel = self.velocity;
        self.pos.add_scaled_vector(&vel, h);
        let mut qi = self.quat; qi.invert();
        self.tw.apply_quaternion(&qi);
        tb.add(&self.tw);
        let i = self.inertia;
        let (ix, iy, iz) = (i.pitch, i.yaw, i.roll);
        let (wx, wy, wz) = (self.omega.x, self.omega.y, self.omega.z);
        let (gx, gy, gz) = (wy * wz * (iz - iy), wz * wx * (ix - iz), wx * wy * (iy - ix));
        let damp_k = 0.02;
        self.omega.x += ((tb.x - gx) / ix - damp_k * wx) * h;
        self.omega.y += ((tb.y - gy) / iy - damp_k * wy) * h;
        self.omega.z += ((tb.z - gz) / iz - damp_k * wz) * h;
        if self.omega.length_sq() > 144.0 { self.omega.set_length(12.0); }
        if self.stuck && self.wx.is_some() {   // held by the tires: the wind's weathervane moment does not turn it
            self.omega_w = self.omega; self.omega_w.apply_quaternion(&self.quat); self.omega_w.y = 0.0;
            self.omega_w.apply_quaternion(&qi);
            self.omega = self.omega_w;
        }
        let ang = self.omega.length() * h;
        if ang > 1e-12 {
            let mut axis = self.omega; axis.normalize();
            let mut dq = Quat::IDENTITY; dq.set_from_axis_angle(&axis, ang);
            self.quat.multiply(&dq).normalize();
        }
        if self.fuel > 0.0 && !self.fuel_unlimited {
            self.fuel = m::max2(0.0, self.fuel - self.pp.st.fuel_flow * h);
            self.mass = self.zfw + self.fuel;
        }
        self.hit_timer -= h;
        let has_hit = matches!(w, Some(ww) if ww.caps().hit_test);
        if self.hit_timer <= 0.0 && has_hit {
            self.hit_timer = 1.0 / 60.0;
            if self.obstacle_hit(w) { return; }
        }
        let (p, vv, q) = (self.pos, self.velocity, self.quat);
        if !is_finite(p.x + p.y + p.z + vv.x + vv.y + vv.z + q.w) { self.crash(Reason::Numeric, None, CrashKind::Num); }
    }

    // -------------------------------------------------------------------------------------------- air data
    pub fn air_data(&mut self, _w: W) {
        let quat = self.quat;
        let mut qi = quat; qi.invert();
        // air-relative velocity: the inertial velocity less the wind (weather.rs), in body axes
        self.vb = self.velocity;
        if let Some(wx) = self.wx.as_ref() { let wv = wx.wind_at(self.agl_cg); self.vb.sub(&wv); }
        self.vb.apply_quaternion(&qi);
        let v = self.vb.length();
        let h = self.pos.y;
        let dt = self.oat_dev();
        let mut air = Isa::default();
        isa_dt(h, dt, &mut air);
        let ad = &mut self.ad;
        ad.h = h; ad.rho = air.rho; ad.a = air.a; ad.sigma = air.sigma; ad.theta0 = air.theta; ad.delta = air.delta;
        ad.sigma_isa = air.sigma_isa;
        ad.v = v; ad.mach = v / air.a; ad.qbar = 0.5 * air.rho * v * v;
        ad.ias = cas_from_tas_dt(v, h, dt);
        if v > 0.5 { ad.alpha = m::atan2(-self.vb.y, -self.vb.z); ad.beta = m::asin(clamp(self.vb.x / v, -1.0, 1.0)); }
        else { ad.alpha = 0.0; ad.beta = 0.0; }
        ad.p = -self.omega.z; ad.q = self.omega.x; ad.r = -self.omega.y;
        self.fwd.set(0.0, 0.0, -1.0).apply_quaternion(&quat);
        self.right.set(1.0, 0.0, 0.0).apply_quaternion(&quat);
        self.up.set(0.0, 1.0, 0.0).apply_quaternion(&quat);
        let ad = &mut self.ad;
        ad.theta = m::asin(clamp(self.fwd.y, -1.0, 1.0));
        ad.phi = m::atan2(-self.right.y, self.up.y);
        ad.psi = m::atan2(self.fwd.x, -self.fwd.z);
        ad.vs = self.velocity.y;
        ad.gamma = if v > 1.0 { m::asin(clamp(self.velocity.y / v, -1.0, 1.0)) } else { 0.0 };
        flap_config(&self.det, self.sys.flap_pos, &mut self.cfg);
        let mach = self.ad.mach;
        self.aero.lift_params(mach, &self.cfg, &mut self.lp);
        let wing_h = m::max2(self.agl_cg + self.gear_height * 0.6, 0.3);
        let phi_ge = self.aero.ground_effect(wing_h);
        self.phi_ge = phi_ge;
        self.ge_lift = 1.0 + self.aero.ground_effect_lift * (1.0 - phi_ge);
        let vs = m::max2(v, 1.0);
        let ad = self.ad;
        let mut st = self.aero_st;
        st.alpha = ad.alpha; st.beta = ad.beta; st.mach = ad.mach; st.qbar = ad.qbar;
        st.phat = (ad.p * self.s.span) / (2.0 * vs); st.qhat = (ad.q * self.s.chord) / (2.0 * vs); st.rhat = (ad.r * self.s.span) / (2.0 * vs);
        st.cl = self.cl_total(ad.alpha); st.phi_ge = phi_ge;
        st.gear = self.sys.gear; st.spoilers = self.sys.spoilers; st.speedbrake = self.sys.speedbrake;
        self.aero_st = st;
        self.aero.drag(&st, &self.cfg, &self.lp, &mut self.cd);
        self.aero.moments(&st, &self.cfg, &self.lp, &mut self.co);
    }

    pub fn air_moments(&mut self, thrust: f64) {
        let ad = self.ad; let co = self.co; let act = self.act;
        let qs = ad.qbar * self.s.wing_area;
        let mom = &mut self.mom;
        mom.mbase = qs * self.s.chord * co.cm - self.s.thrust_line_y * thrust;
        mom.mde = qs * self.s.chord * co.cmde;
        mom.malpha_dim = qs * self.s.chord * (match self.aero.cmalpha_num { Some(v) => v, None => -0.5 });
        mom.lbase = qs * self.s.span * (co.cl + co.cldr * act.rudder);
        mom.lda = qs * self.s.span * co.clda;
        mom.nbase = qs * self.s.span * (co.cn + co.cnda * act.aileron);
        if self.pp.degraded && self.fx.thrust_yaw_comp { mom.nbase -= self.pp.st.yaw; }
        mom.ndr = qs * self.s.span * co.cndr;
    }

    // -------------------------------------------------------------------------------------------- engines
    pub(crate) fn engines_update(&mut self, h: f64, inp: &Input) -> f64 {
        let lever = self.lever.unwrap_or(f64::NAN);
        let det = if self.pp.has_ab { self.s.ab_detent.unwrap_or(0.9) } else { 1.0 };
        let mut power = m::min2(lever / det, 1.0);
        let mut ab = if self.pp.has_ab && lever > det + 0.004 { (lever - det) / (1.0 - det) } else { 0.0 };
        if self.ap_out.active { if let Some(p) = self.ap_out.power { power = m::min2(p, 1.0); ab = clamp(p - 1.0, 0.0, 1.0); } }   // (1..2: afterburner)
        if self.law == Law::Airbus {
            if self.fx.law == crate::fw_failures::FxLaw::Normal { self.alpha_floor(lever, inp); } else { self.floor = Floor::Off; }
        }
        if self.floor != Floor::Off { power = 1.0; ab = 0.0; }
        self.fcs.alpha_floor = self.floor != Floor::Off;
        self.eff_lever = Some(self.lever_from_power(power, ab));
        let reverse = self.sys.reverser_cmd;
        let ad = self.ad;
        self.pp.update(h, EngineCmd { power: if reverse { lever } else { power }, ab, reverse, fuel: self.fuel },
            EngineAir { h: ad.h, mach: ad.mach, sigma: ad.sigma_isa, theta: ad.theta0, delta: ad.delta })
    }

    pub(crate) fn alpha_floor(&mut self, lever: f64, inp: &Input) {
        if self.wow { self.floor = Floor::Off; return; }
        let ad = self.ad;
        let a_f = self.fcs.alpha_floor_a;
        let avail = (self.agl_cg > 30.5 || self.climbout) && self.fcs.blend > 0.99 && a_f > 0.0 && a_f < 1.0;
        let decel = m::max2(0.0, -self.ias_rate);
        let cl = m::max2(self.aero.cl(ad.alpha, &self.lp), 0.0);
        let lead = m::min2(FLOOR_LEAD * (2.0 * cl * decel) / (m::max2(ad.ias, 20.0) * m::max2(self.lp.cla, 1.0)), 3.0 * DEG);
        let s = if is_finite(inp.pitch) { inp.pitch } else { 0.0 };
        let prot = self.fcs.alpha_prot || ad.theta > (self.s.pitch_max_low_floor - 3.0) * DEG;
        if avail && (ad.alpha + lead > a_f || (s > 14.0 / 16.0 && prot)) {
            if self.floor != Floor::AFloor { self.floor = Floor::AFloor; self.floor_lever0 = lever; self.floor_lever_max = lever; }
            self.floor_lever_max = m::max2(self.floor_lever_max, lever);
            return;
        }
        if self.floor == Floor::Off { return; }
        self.floor_lever_max = m::max2(self.floor_lever_max, lever);
        if self.floor == Floor::AFloor && (!avail || ad.alpha + lead < a_f - 0.5 * DEG) { self.floor = Floor::TogaLk; }
        if self.floor == Floor::TogaLk {
            let moved = m::abs(lever - self.floor_lever0) > 0.02;
            if (moved && lever >= 0.85) || lever < self.floor_lever_max - 0.02 || (self.ap_out.active && self.ap_out.power.is_some()) { self.floor = Floor::Off; }
        }
    }

    // -------------------------------------------------------------------------------------------- systems
    pub(crate) fn systems(&mut self, h: f64, inp: &Input) {
        if self.fx.gear_path { self.fl_gear(h); }
        else { let d = self.sys.gear_handle_down; self.sys.gear = move_toward(self.sys.gear, if d { 1.0 } else { 0.0 }, h / (if d { self.s.g_extend } else { self.s.g_retract })); }
        let mut target;
        if self.fighter { target = if (self.sys.gear_handle_down || self.sys.alt_flaps) && self.ad.ias < self.s.vfe_auto { 1.0 } else { 0.0 }; }
        else {
            let ias = self.ad.ias;
            target = self.sys.flap_index;
            loop {
                if !(target > 0.0) { break; }
                let d = &self.det[target as usize];
                let vfe = match d.vfe { Some(v) if crate::js::truthy(v) => v, _ => break };
                let relief = vfe + (if self.law == Law::Airbus && Some(target) == self.s.takeoff_flap_index { -5.0 } else { 3.0 }) * KT;
                if ias > relief { target -= 1.0; } else { break; }
            }
            if target != self.sys.flap_index {
                self.sys.flap_index = target;
                self.flaps_index = target; self.flaps_label = target as usize;
                self.emit(Ev::Flaps, 0, &[target, target, 1.0]);
            }
        }
        if target > self.fx.flap_max { target = self.fx.flap_max; }
        let from = self.sys.flap_pos;
        if from != target {
            let seg = if target > from { m::floor(from) + 1.0 } else { m::ceil(from) };
            let d = &self.det[clamp(seg, 0.0, (self.det.len() - 1) as f64) as usize];
            let time = d.time.unwrap_or(self.s.flap_time);
            self.sys.flap_pos = move_toward(from, target, (h / time) * self.fx.flap_rate);
        }
        self.flap_index_target = target; self.flap_index_actual = self.sys.flap_pos;
        let on_ground = self.wow;
        let lever = if self.ap_out.active && self.ap_out.power.is_some() { self.eff_lever.unwrap_or(0.0) } else { self.lever.unwrap_or(0.0) };
        let idle = lever < 0.06 || self.sys.reverser_cmd;
        let gs = self.ground_speed;
        if self.s.airliner {
            let sys = &mut self.sys;
            if !on_ground && sys.gear_handle_down { sys.gs_armed = true; }
            if on_ground && gs > 25.0 && sys.gs_armed && idle { sys.ground_spoilers = true; }
            if sys.rto_armed && on_ground && idle && gs > 36.0 { sys.ground_spoilers = true; }
            if sys.ground_spoilers && ((lever > 0.2 && !sys.reverser_cmd) || !on_ground && self.air_time > 1.0) { sys.ground_spoilers = false; if lever > 0.2 { sys.gs_armed = false; } }
            if sys.ground_spoilers && gs < 0.3 && on_ground { sys.ground_spoilers = false; sys.gs_armed = false; }
            let lever_sb = if sys.speedbrake_cmd { 1.0 } else if self.ap_out.active { self.ap.drag } else { 0.0 };
            let flight = lever_sb * self.s.speedbrake_max * self.fx.speedbrake_scale;
            let tgt = if sys.ground_spoilers { self.fx.ground_spoiler_scale } else if on_ground { 0.0 } else { flight };
            sys.spoilers = move_toward(sys.spoilers, tgt, h / (if sys.ground_spoilers { 0.8 } else { 2.0 }));
            sys.speedbrake = lever_sb;
            if !on_ground && sys.gear_handle_down && sys.autobrake == AB_OFF { sys.autobrake = self.s.ab_landing; }
            if on_ground && lever > 0.7 && !sys.reverser_cmd && gs < 30.0 { sys.rto_armed = true; sys.autobrake = AB_RTO; }
            if !on_ground && self.air_time > 5.0 { sys.rto_armed = false; if sys.autobrake == AB_RTO { sys.autobrake = AB_OFF; } }
        } else {
            let sys = &mut self.sys;
            let sb = if sys.speedbrake_cmd { 1.0 } else if self.ap_out.active { self.ap.drag } else { 0.0 };   // the autopilot's, unless the pilot's is out
            sys.speedbrake = move_toward(sys.speedbrake, sb * self.fx.speedbrake_scale, h / self.s.speedbrake_time);
            sys.spoilers = 0.0;
            if !on_ground && self.air_time > 5.0 { sys.autobrake = AB_OFF; }   // (set by the autopilot at its touchdown)
        }
        if self.fighter {
            let sys = &mut self.sys;
            if sys.canopy_cmd && (gs > 15.0 || !on_ground) { sys.canopy_cmd = false; }
            sys.canopy = move_toward(sys.canopy, if sys.canopy_cmd { 1.0 } else { 0.0 }, h / 4.0);
        }
        let pedal = clamp(crate::js::or(inp.brake, 0.0), 0.0, 1.0);
        if self.sys.parking_brake && (lever > 0.08 || (self.last_brake_in > 0.3 && pedal < 0.05)) { self.sys.parking_brake = false; }
        self.last_brake_in = pedal;
        let mut brake = pedal;
        if self.sys.parking_brake { brake = 1.0; }
        self.sys.autobrake_active = false;
        if on_ground && self.sys.autobrake != AB_OFF && !self.sys.parking_brake && self.fx.autobrake {
            let rto = self.sys.autobrake == AB_RTO;
            if pedal > 0.6 || (!rto && lever > 0.2 && !self.sys.reverser_cmd) { self.sys.autobrake = AB_OFF; self.ab_latched = false; }
            else {
                if !self.ab_latched { self.ab_latched = if rto { idle && gs > 36.0 } else { self.sys.ground_spoilers || self.fighter }; }
                if rto && lever > 0.2 && !self.sys.reverser_cmd { self.ab_latched = false; }
                if self.ab_latched {
                    self.sys.autobrake_active = true;
                    let decel = if rto { 20.0 } else { self.ab_decel_of(self.sys.autobrake).unwrap_or(3.0) };
                    let a = self.decel.unwrap_or(0.0);
                    self.ab_i = Some(clamp(self.ab_i.unwrap_or(0.3) + (decel - a) * 0.4 * h, 0.0, 1.0));
                    brake = m::max2(brake, if rto || gs < 8.0 { 1.0 } else { clamp(self.ab_i.unwrap() + (decel - a) * 0.05, 0.0, 1.0) });
                }
            }
        }
        if !self.sys.autobrake_active { self.ab_i = Some(0.25); }
        if !on_ground || self.sys.autobrake == AB_OFF { self.ab_latched = false; }
        self.sys.brake = brake;
    }

    pub(crate) fn frame_systems(&mut self, dt: f64, _inp: &Input, w: W) {
        self.update_vspeeds();
        self.runway_timer -= dt;
        if self.runway_timer <= 0.0 { self.runway_timer = 0.1; self.on_runway = on_runway_or(w, self.pos.x, self.pos.z, true); }
        let ab_on = self.pp.st.ab > 0.02;
        if ab_on != self.ab_was { self.ab_was = ab_on; self.emit(Ev::Afterburner, 0, &[b(ab_on)]); }
        if self.stalled != self.stall_was { self.stall_was = self.stalled; let s = self.stalled; self.emit(Ev::Stall, 0, &[b(s)]); }
        self.warn_timer -= dt;
        if self.warn_timer <= 0.0 { self.warn_timer = 0.2; self.update_warnings(w); }
        if self.climbout && self.agl_cg > 30.5 { self.climbout = false; }
        if self.takeoff_mode && self.agl / FT > clamp(-1083.0 + 8.333 * (self.ad.ias / KT), 500.0, 1000.0) { self.takeoff_mode = false; }
        if !self.wow && self.agl > 3.0 {
            let wn = |k: Warn| self.warnings[k as usize];
            if (wn(Warn::Stall) && !self.s.stall_warner) || wn(Warn::LowEnergy) || wn(Warn::LowSpeed) || wn(Warn::AlphaFloor) || self.stalled || (self.law == Law::Airbus && self.fcs.alpha_prot) { self.low_speed_at = self.time; }
            if self.stalled || (wn(Warn::Stall) && self.law == Law::Conventional) { self.stall_at = self.time; }
        }
    }

    pub fn update_vspeeds(&mut self) {
        let idx = m::round(self.sys.flap_pos);
        let vs1g = self.vs1g(self.sys.flap_pos, 0.2);
        let v = &mut self.v_speeds;
        v.vs1g = vs1g;
        v.vls = v.vs1g * self.s.vls_factor.unwrap_or(if self.fighter { 1.2 } else { 1.23 });
        v.vapp = v.vls + 5.0 * KT;
        let r = m::sqrt(self.mass / self.s.v_speed_mass.unwrap_or(self.s.mass_typical));
        v.vr = self.s.v_rotate * r; v.v2 = self.s.v2.unwrap_or(self.s.v_rotate * 1.05) * r; v.vref = self.s.v_ref * r;
        let n = (self.det.len() - 1) as f64;
        v.vfe = self.det[clamp(idx, 0.0, n) as usize].vfe.unwrap_or(0.0);
        v.vfe_next = self.det[clamp(idx + 1.0, 0.0, n) as usize].vfe.unwrap_or(0.0);
        let gd = self.vs1g(0.0, 0.3) * 1.28;
        self.v_speeds.green_dot = gd;
    }

    pub(crate) fn set_warn(&mut self, k: Warn, on: bool) {
        if self.warnings[k as usize] != on { self.warnings[k as usize] = on; self.emit(Ev::Warning, k as u16, &[b(on)]); }
    }

    pub(crate) fn update_warnings(&mut self, w: W) {
        let ad = self.ad;
        let air = !self.wow && self.agl > 3.0;
        let mut stall = self.stalled;
        if (self.law == Law::Conventional || self.s.stall_warner || self.fx.stall_warn) && air {
            let mut a_warn = self.alpha_for_cl(self.s.shaker_cl * self.lp.clmax);
            let mut a = ad.alpha;
            if self.s.stall_warner {
                if self.warnings[Warn::Stall as usize] { a_warn -= 1.0 * DEG; }
                let ac = self.fcs.a_cmd;
                if ac > ad.alpha { a += 0.5 * (ac - ad.alpha); }
            }
            stall = stall || a > a_warn;
        }
        self.set_warn(Warn::Stall, air && stall);
        let vfe = self.v_speeds.vfe;
        let sys = self.sys;
        let vle_t = matches!(self.s.vle, Some(v) if crate::js::truthy(v));
        let over = ad.ias > self.s.vmo + 1.0 || ad.mach > self.s.mmo + 0.004 || (vfe > 0.0 && sys.flap_pos > 0.05 && ad.ias > vfe + 2.0)
            || (sys.gear > 0.02 && vle_t && ad.ias > self.s.vle.unwrap() + 2.0);
        self.set_warn(Warn::Overspeed, over && !self.wow);
        let landing_flaps = !self.fighter && sys.flap_index >= self.s.landing_flap_index.unwrap_or(99.0) - 1.0;
        let lever_lt = matches!(self.lever, Some(l) if l < 0.15);
        let low_idle = self.agl < 230.0 && lever_lt && ad.vs < -1.0 && ad.ias < (if self.fighter { 110.0 } else { 95.0 });
        self.set_warn(Warn::Gear, air && !self.takeoff_mode && sys.gear < 0.98 && (landing_flaps || low_idle));
        self.set_warn(Warn::Bank, air && !self.fighter && m::abs(ad.phi) > 35.0 * DEG);
        let sink_lim = 5.0 + self.agl * 0.035;
        let sink = air && self.agl < 750.0 && -ad.vs > sink_lim && (!self.fighter || sys.gear_handle_down);
        self.set_warn(Warn::SinkRate, sink);
        let pu = air && (self.look_ahead(w) || (self.agl < 600.0 && -ad.vs > sink_lim * 1.6 + 3.0));
        self.set_warn(Warn::PullUp, pu);
        if self.law == Law::Airbus {
            self.set_warn(Warn::AlphaFloor, self.floor == Floor::AFloor);
            self.set_warn(Warn::TogaLock, self.floor == Floor::TogaLk);
            let le = self.low_energy();
            self.low_speed_t = if le { self.low_speed_t + 0.2 } else { 0.0 };
            let v = le && (self.warn(Warn::LowEnergy) || self.wx.as_ref().is_none_or(|w| w.air.is_none()) || self.low_speed_t >= 2.0);
            self.set_warn(Warn::LowEnergy, v);
        }
        self.fl_warnings();
        if self.fighter {
            let ls = self.fighter_low_speed(air);
            self.low_speed_t = if ls { self.low_speed_t + 0.2 } else { 0.0 };
            let v = ls && (self.warnings[Warn::LowSpeed as usize] || self.low_speed_t >= 1.0);
            self.set_warn(Warn::LowSpeed, v);
        }
    }

    pub(crate) fn low_energy(&self) -> bool {
        let ad = self.ad; let sys = self.sys;
        let ft = self.agl / FT;
        if self.wow || sys.flap_index < 1.0 || ft < 100.0 || ft > 2000.0 { return false; }
        if self.floor != Floor::Off || self.effective_lever() >= 0.97 || self.warn(Warn::PullUp) || self.warn(Warn::SinkRate) || self.warn(Warn::Gear) { return false; }
        let vs1g = self.v_speeds.vs1g;
        let vls = vs1g * (if Some(sys.flap_index) == self.s.takeoff_flap_index { 1.13 } else { self.s.vls_factor.unwrap_or(1.23) });
        let v_prot = vs1g / m::sqrt(self.s.cl_alpha_prot);
        let base = m::max2(v_prot, 0.5 * (v_prot + vls));
        let thr = base - clamp(ad.gamma / DEG, -10.0, 10.0) * KT + LE_TREND * clamp(-self.ias_rate, 0.0, 3.0 * KT);
        ad.ias < thr + (if self.warn(Warn::LowEnergy) { 3.0 * KT } else { 0.0 })
    }

    pub(crate) fn fighter_low_speed(&self, air: bool) -> bool {
        let ad = self.ad;
        if !air || self.agl < 15.0 { return false; }
        let aoa = ad.alpha / DEG;
        let hys = if self.warn(Warn::LowSpeed) { 2.0 } else { 0.0 };
        if self.sys.gear_handle_down {
            let v = self.v_speeds;
            let a_app = if v.vs1g > 0.0 && v.vapp > v.vs1g { self.alpha_for_cl(self.lp.clmax / m::pow(v.vapp / v.vs1g, 2.0)) / DEG } else { 13.0 };
            return aoa > m::max2(15.0, a_app + 1.5) - hys;
        }
        let a_hold = m::min2(self.s.alpha_limit, self.lp.alpha_stall / DEG) - self.s.alpha_hold_margin;
        let slow = ad.ias < 1.5 * self.vs1g(0.0, 0.2);
        let limiter = slow && aoa > a_hold - 3.0 - hys && self.g_force < 1.6;
        let pitch = ad.theta / DEG; let kt = ad.ias / KT;
        limiter || (pitch >= 45.0 - hys && kt < 2.22 * m::min2(pitch, 90.0) + (if hys != 0.0 { 10.0 } else { 0.0 }))
    }

    pub(crate) fn look_ahead(&mut self, w: W) -> bool {
        let Some(ww) = w.as_deref_mut() else { return false };
        let ad = self.ad;
        if self.agl > 2500.0 || ad.v < 20.0 { return false; }
        let t_max = if self.fighter { 8.0 } else { 14.0 };
        let (vel, p) = (self.velocity, self.pos);
        let landing = self.sys.gear > 0.9;
        let caps = ww.caps();
        let mut t = 1.0;
        while t <= t_max {
            let x = p.x + vel.x * t; let z = p.z + vel.z * t; let y = p.y + vel.y * t - self.gear_height;
            let g = if caps.ground { let g = ww.ground_height(x, z); if is_finite(g) { g } else { 0.0 } } else { 0.0 };
            let terrain_hit = y < g;
            let obstacle_hit;
            if caps.obstacle_span {
                let sp: Option<Span> = ww.obstacle_span(x, z);
                obstacle_hit = match sp { Some(s) => is_finite(s.top) && y < s.top + 10.0 && !(y < s.bottom - 10.0), None => false };
            } else {
                let obs = if caps.obstacle_height { ww.obstacle_height(x, z) } else { f64::NEG_INFINITY };
                obstacle_hit = is_finite(obs) && y < obs + 10.0;
            }
            if !terrain_hit && !obstacle_hit { t += 1.0; continue; }
            if terrain_hit && !obstacle_hit && landing {
                if caps.on_runway && ww.is_on_runway(x, z) { return false; }
                if caps.runways {
                    let mut g2 = Geo::default();
                    for r in ww.runway_ends() {
                        approach_geometry(r, x, z, &mut g2);
                        if m::abs(g2.lateral) < 150.0 && g2.dist_threshold > -3000.0 && g2.dist_threshold < 1500.0 { return false; }
                    }
                }
            }
            return true;
        }
        false
    }

    // -------------------------------------------------------------------------------------------- ground contact
    /// Share of the player's pedal that the nose wheel and the rudder follow on the ground, see _pedalShare in fixedwing.js.
    pub(crate) fn pedal_share(&self, pedal: f64, v: f64) -> f64 {
        if !self.s.g_tips_over || self.assist.as_ref().is_some_and(|a| a.on) || (self.ap_out.active && self.ap_out.pedal.is_some()) { return 1.0; }
        let kt = v / KT; let tip = self.tip_g * clamp(self.on_wheels, 0.2, 1.0); let side = m::sign(pedal); let psi = self.ad.psi; let vel = &self.velocity;
        let thrust = self.sys.gs_armed && !self.sys.ground_spoilers;
        let over = (vel.x * m::cos(psi) + vel.z * m::sin(psi)) * side; let slip = if thrust || self.s.g_slides_over { m::abs(over) } else { m::max2(0.0, over) };
        let g = m::max2(0.0, v * self.ad.r * side - 2.0 * slip) / G0;
        let top = tip * (0.6 - 0.15 * smoothstep(25.0, 60.0, kt));
        let free = if thrust { smoothstep(3.0, 6.0, m::abs(self.ad.beta) / DEG) } else { 0.0 };
        1.0 + (clamp((top - g) / (0.21 * tip), 0.0, 1.0) - 1.0) * smoothstep(15.0, 25.0, kt) * (1.0 - free)
    }

    pub(crate) fn ground(&mut self, h: f64, inp: &Input, w: W) -> bool {
        let pos = self.pos; let quat = self.quat; let vel = self.velocity; let omega = self.omega;
        let mm = self.mass;
        let g_cg = ground_at(w, pos.x, pos.z);
        self.agl_cg = pos.y - g_cg - self.gear_height;
        self.stuck = false;
        let near = pos.y - g_cg < self.reach + 8.0 || self.contact;
        let mut carried = 0.0; for wh in &self.wheels { carried += wh.load; }
        self.on_wheels += (carried / (mm * G0) - self.on_wheels) * m::min2(1.0, h * 8.0);
        let (mut any_contact, mut wheel_contact, mut wheels_down, mut main_load, mut cap_long, mut cap_lat) = (false, false, 0, 0.0, 0.0, 0.0);
        self.omega_w = omega; self.omega_w.apply_quaternion(&quat);
        let omega_w = self.omega_w;
        let mut ffric = Vec3::ZERO; let mut tfric = Vec3::ZERO;
        self.fwd.set(0.0, 0.0, -1.0).apply_quaternion(&quat);
        let fwd = self.fwd;
        if !near {
            for wh in self.wheels.iter_mut() { wh.contact = false; wh.load = 0.0; wh.comp = 0.0; }
            self.tail_was = false;
        } else {
            if self.check_structure(w, h) { return true; }
            let gs = m::hypot2(vel.x, vel.z);
            let on_runway = self.on_runway;
            let tiller = self.s.g_steer_max * DEG / (1.0 + m::pow(gs / 6.0, 2.0));
            let steer_max = m::max2(tiller, self.s.g_steer_pedal * DEG);
            let pedal = if self.ap_out.active && self.ap_out.pedal.is_some() { self.ap_out.pedal.unwrap() } else { clamp(inp.yaw, -1.0, 1.0) };
            let pedal_in = pedal * self.pedal_share(pedal, gs);
            let legs = self.fx.gear_path;
            let locked = self.sys.gear > 0.98;
            let steer = if (if legs { self.nose_leg_down() } else { locked }) && self.fx.steer { pedal_in * steer_max } else { 0.0 };
            self.steer = steer;
            let brake_sys = self.sys.brake; let brake_scale = self.fx.brake_scale;
            for i in 0..self.wheels.len() {
                { let wh = &mut self.wheels[i]; wh.contact = false; wh.load = 0.0; wh.comp = 0.0; }
                let wh = self.wheels[i].clone();
                if if legs { !(wh.leg > 0.98) } else { !locked } { continue; }
                let mut rw = wh.r; rw.apply_quaternion(&quat);
                let mut pw = pos; pw.add(&rw);
                let gh = ground_at(w, pw.x, pw.z);
                let pen = gh - pw.y;
                if pen <= 0.0 { continue; }
                if is_water(w, pw.x, pw.z) { if !self.try_ditch(w) { self.crash(Reason::Water, None, CrashKind::Ground); } return true; }
                let n = self.ground_normal(w, pw.x, pw.z, gh);
                if n.y < 0.6 { self.crash(Reason::Terrain, None, CrashKind::Ground); return true; }
                let d = pen * n.y;
                let mut vc = Vec3::ZERO; vc.cross_vectors(&omega_w, &rw).add(&vel);
                let vn = vc.dot(&n);
                if !self.wheel_was && vn < -self.s.g_max_sink { self.crash(if vn < -8.0 { Reason::Slammed } else { Reason::HardGearBroke }, None, CrashKind::Ground); return true; }
                if d > self.s0 + self.s.g_stroke + 0.15 { self.crash(Reason::GearBroke, None, CrashKind::Ground); return true; }
                let mut nn_ = wh.k * d * (1.0 + m::pow(d / self.bump, 2.0)) - wh.c * vn;
                nn_ = clamp(nn_, 0.0, 20.0 * mm * G0);
                {
                    let whm = &mut self.wheels[i];
                    whm.contact = true; whm.load = nn_; whm.comp = clamp((0.35 * d) / self.s0, 0.0, 1.0);
                }
                any_contact = true; wheel_contact = true; wheels_down += 1;
                if wh.kind == WheelKind::Main { main_load += nn_; }
                let mut wf = fwd; wf.add_scaled_vector(&n, -fwd.dot(&n)).normalize();
                if wh.steer && steer != 0.0 { wf.apply_axis_angle(&n, -steer); }
                let mut wl = Vec3::ZERO; wl.cross_vectors(&wf, &n);
                let v_long = vc.dot(&wf); let v_lat = vc.dot(&wl);
                let mut mu = if on_runway { self.s.g_rolling } else { self.s.g_rolling_grass };
                if wh.brake { mu += self.s.g_brake * (if on_runway { 1.0 } else { 0.6 }) * brake_sys * brake_scale; }
                let mut mu_lat = if on_runway { self.s.g_lateral } else { 0.5 };
                if let Some(a) = self.wx.as_ref().and_then(|w| w.air.as_ref()) { mu_lat *= a.grip; if wh.brake { mu -= self.s.g_brake * (if on_runway { 1.0 } else { 0.6 }) * brake_sys * brake_scale * (1.0 - a.grip); } }   // rain on it
                let k_long = nn_ / 0.08; let k_lat = nn_ / 0.06;
                let f_long = -clamp(v_long * k_long, -mu * nn_, mu * nn_);
                let mut f_lat = -clamp(v_lat * k_lat, -mu_lat * nn_, mu_lat * nn_);
                if self.s.g_peak_slip_tan > 0.0 && m::abs(v_long) > 15.0 * KT {
                    // Optional slip-angle curve and taxi transition, as in fixedwing.js.
                    let speed = m::abs(v_long);
                    let s = clamp(v_lat / (speed * self.s.g_peak_slip_tan), -1.0, 1.0);
                    let side = -mu_lat * nn_ * s * (2.0 - m::abs(s));
                    f_lat = if speed >= 30.0 * KT { side } else { lerp(f_lat, side, smoothstep(15.0 * KT, 30.0 * KT, speed)) };
                }
                let mu_s = mu + 0.0 + (if m::abs(v_long) < 0.3 { self.s.g_breakaway } else { 0.0 });
                cap_long += mu_s * nn_; cap_lat += mu_lat * nn_;
                let mut v1 = n; v1.multiply_scalar(nn_);
                self.fw.add(&v1); let mut v2 = Vec3::ZERO; v2.cross_vectors(&rw, &v1); self.tw.add(&v2);
                let mut v1 = wf; v1.multiply_scalar(f_long).add_scaled_vector(&wl, f_lat);
                ffric.add(&v1); let mut v2 = Vec3::ZERO; v2.cross_vectors(&rw, &v1); tfric.add(&v2);
            }
            // tail skids: the center point, then the tail tips where the spec has them
            self.tail_strike = false;
            let mut has_tail = false;
            for ti in 0..self.structure.len() {
                if self.structure[ti].kind != StructKind::Tail { continue; }
                has_tail = true;
                let mut rw = self.structure[ti].r; rw.apply_quaternion(&quat);
                let mut pw = pos; pw.add(&rw);
                let ght = ground_at(w, pw.x, pw.z);
                let pent = ght - pw.y;
                if pent > 0.0 {
                    let mut vc = Vec3::ZERO; vc.cross_vectors(&omega_w, &rw).add(&vel);
                    if is_water(w, pw.x, pw.z) { if !self.try_ditch(w) { self.crash(Reason::Water, None, CrashKind::Ground); } return true; }
                    if (!self.tail_was && vc.y < -2.5) || pent > 0.6 { self.crash(if self.sys.gear < 0.98 { Reason::BellyNoGear } else { Reason::TailHard }, None, CrashKind::Ground); return true; }
                    let mut nn_ = 8.0 * mm * G0 * pent - 0.5 * mm * vc.y;
                    if nn_ < 0.0 { nn_ = 0.0; }
                    let mut v1 = v3(0.0, nn_, 0.0);
                    let v3_ = v3(vc.x, 0.0, vc.z);
                    let sp = v3_.length();
                    if sp > 1e-4 { v1.add_scaled_vector(&v3_, -m::min2(0.5 * nn_, sp * mm) / sp); }
                    self.fw.add(&v1); let mut v2 = Vec3::ZERO; v2.cross_vectors(&rw, &v1); self.tw.add(&v2);
                    any_contact = true; self.tail_strike = true;
                }
            }
            if has_tail {
                if self.tail_strike && !self.tail_was { self.emit(Ev::Warning, Warn::TailStrike as u16, &[1.0]); }
                self.tail_was = self.tail_strike;
            }
            if self.fx.skid {
                let r = self.skids(w, h, on_runway);
                if r < 0 { return true; }
                if r > 0 { any_contact = true; }
            }
        }
        self.wow = main_load > 0.05 * mm * G0 || (wheel_contact && self.contact && self.ground_speed < 1.0);

        let v = self.ad.v;
        if wheel_contact && !self.wheel_was {   // wheel edge, not any contact (fixedwing.js twin)
            let vs = vel.y;
            let e = EulerYXZ::from_quaternion(&quat);
            let pitch_deg = e.x / DEG; let roll_deg = -e.z / DEG;
            if vs < -self.s.g_max_sink { self.crash(Reason::HardLanding, None, CrashKind::Ground); return true; }
            if m::abs(roll_deg) > self.s.max_touchdown_bank { self.crash(Reason::Bank, None, CrashKind::Ground); return true; }
            if pitch_deg < -8.0 { self.crash(Reason::NoseWheelFirst, None, CrashKind::Ground); return true; }
            if self.air_time > 1.0 {
                self.takeoff_armed = true;
                let onr = on_runway_or(w, pos.x, pos.z, false);
                let at = [b(self.autopilot.on), b(self.crashed)];
                self.snap_touchdown();
                self.emit(Ev::Touchdown, 0, &[vs, b(onr), pitch_deg, roll_deg, at[0], at[1]]);
            }
            self.air_time = 0.0;
        }
        if any_contact {
            self.no_contact_time = 0.0; self.ground_time += h;
            if self.ground_time > 2.0 { self.takeoff_armed = true; }
            self.liftoff = None;
            if v > 25.0 && wheel_contact { self.fast_roll = true; }
        } else {
            if self.no_contact_time == 0.0 && self.fast_roll { self.liftoff = Some(Liftoff { x: pos.x, z: pos.z, airspeed: v, ias: self.ad.ias }); }
            self.no_contact_time += h; self.ground_time = 0.0;
            if self.agl_cg > 1.0 { self.air_time += h; }
            if self.fast_roll && self.no_contact_time > 0.5 && self.liftoff.is_some() {
                self.fast_roll = false;
                if self.takeoff_armed {
                    self.takeoff_armed = false; self.climbout = true; self.takeoff_mode = true;
                    let l = self.liftoff.unwrap();
                    self.emit(Ev::Takeoff, 0, &[l.x, l.z, l.airspeed, l.ias]);
                }
            }
        }
        self.contact = any_contact; self.wheel_was = wheel_contact;
        // (over the ground: in wind the airspeed never falls to 0; = v without weather)
        let v_st = if self.wx.is_some() { vel.length() } else { v };
        if wheels_down >= 2 && v_st < 0.05 && self.omega.length_sq() < 0.0025 {
            let mut v1 = self.fw; v1.y -= mm * G0;
            let mut wf = fwd; wf.y = 0.0; wf.normalize();
            let wl = v3(-wf.z, 0.0, wf.x);
            self.stuck = m::abs(v1.dot(&wf)) < cap_long && m::abs(v1.dot(&wl)) < cap_lat;
        }
        if !self.stuck { self.fw.add(&ffric); self.tw.add(&tfric); }
        let gs_now = m::hypot2(vel.x, vel.z);
        if gs_now > 0.5 { self.decel = Some(lerp(self.decel.unwrap_or(0.0), -(self.fw.x * vel.x + self.fw.z * vel.z) / (gs_now * mm), 0.05)); }
        self.ground_speed = gs_now;
        false
    }

    pub(crate) fn nose_leg_down(&self) -> bool {
        for w in &self.wheels { if w.kind != WheelKind::Main { return w.leg > 0.98; } }
        true
    }

    pub(crate) fn skids(&mut self, w: W, _h: f64, on_runway: bool) -> i32 {
        let pos = self.pos; let quat = self.quat; let vel = self.velocity; let mm = self.mass;
        let omega_w = self.omega_w;
        let mut hit = 0;
        for i in 0..self.structure.len() {
            if !self.structure[i].skid { continue; }
            let mut rw = self.structure[i].r; rw.apply_quaternion(&quat);
            let mut pw = pos; pw.add(&rw);
            let pen = ground_at(w, pw.x, pw.z) - pw.y;
            if pen <= 0.0 { continue; }
            if is_water(w, pw.x, pw.z) { if !self.try_ditch(w) { self.crash(Reason::Water, None, CrashKind::Ground); } return -1; }
            let mut vc = Vec3::ZERO; vc.cross_vectors(&omega_w, &rw).add(&vel);
            if (!self.contact && vc.y < -3.5) || pen > 0.8 { self.crash(Reason::BellyHard, None, CrashKind::Ground); return -1; }
            let mut nn_ = 10.0 * mm * G0 * pen - 4.0 * mm * vc.y;
            if nn_ < 0.0 { nn_ = 0.0; }
            let mut v1 = v3(0.0, nn_, 0.0);
            let v3_ = v3(vc.x, 0.0, vc.z);
            let sp = v3_.length();
            if sp > 1e-4 { v1.add_scaled_vector(&v3_, -m::min2((if on_runway { 0.3 } else { 0.45 }) * nn_, sp * mm * 2.0) / sp); }
            self.fw.add(&v1); let mut v2 = Vec3::ZERO; v2.cross_vectors(&rw, &v1); self.tw.add(&v2);
            hit = 1;
        }
        if hit != 0 && !self.contact && self.air_time > 1.0 {
            let e = EulerYXZ::from_quaternion(&quat);
            self.takeoff_armed = true;
            let onr = on_runway_or(w, pos.x, pos.z, false);
            let at = [b(self.autopilot.on), b(self.crashed)];
            self.snap_touchdown();
            self.emit(Ev::Touchdown, 1, &[vel.y, b(onr), e.x / DEG, -e.z / DEG, at[0], at[1]]);
            self.air_time = 0.0;
        }
        hit
    }

    pub(crate) fn try_ditch(&mut self, _w: W) -> bool {
        if !self.s.airliner || self.sys.gear > 0.05 || self.ditched || self.crashed { return false; }
        let vel = self.velocity; let e = EulerYXZ::from_quaternion(&self.quat);
        let pitch = e.x / DEG; let roll = -e.z / DEG; let vs = vel.y;
        let ias = self.ad.ias;
        if !(vs > -4.6 && pitch > 2.0 && pitch < 16.0 && m::abs(roll) <= 10.0 && ias < 190.0 * KT) { return false; }
        self.ditched = true;
        self.float_y = self.s.fuselage_radius * 0.35;
        self.contact = true; self.wheel_was = true; self.on_ground = true; self.stalled = false; self.wow = false;
        for en in self.pp.engines.iter_mut() { en.n1 = 0.0; en.thrust = 0.0; en.fuel_flow = 0.0; en.afterburner = 0.0; }
        self.pp.st.thrust = 0.0;
        for k in 0..self.warn_keys.len() {
            let kk = self.warn_keys[k];
            if self.warnings[kk as usize] { self.warnings[kk as usize] = false; self.emit(Ev::Warning, kk as u16, &[0.0]); }
        }
        if self.autopilot.on { self.ap_disengage(crate::autopilot::ApReason::Ditch); }
        self.emit(Ev::Ditch, 0, &[vs, pitch, roll, ias]);
        self.snap_touchdown();
        self.emit(Ev::Touchdown, 2 | 4, &[vs, 0.0, pitch, roll, b(self.autopilot.on), b(self.crashed)]);
        true
    }

    pub(crate) fn float_step(&mut self, dt: f64, w: W) {
        let dt = clamp(if is_finite(dt) { dt } else { 0.0 }, 0.0, MAX_FRAME_DT);
        if dt <= 0.0 { return; }
        self.prev_pos = self.pos; self.prev_quat = self.quat;
        let gs = m::hypot2(self.velocity.x, self.velocity.z);
        let k = if gs > 1e-6 { m::max2(0.0, gs - (0.0025 * gs * gs + 0.8) * dt) / gs } else { 0.0 };
        self.velocity.x *= k; self.velocity.z *= k; self.velocity.y = 0.0;
        self.pos.x += self.velocity.x * dt; self.pos.z += self.velocity.z * dt;
        self.pos.y += (ground_at(w, self.pos.x, self.pos.z) + self.float_y - self.pos.y) * m::min2(1.0, dt / 1.5);
        let e = EulerYXZ::from_quaternion(&self.quat);
        let kk = m::min2(1.0, dt / 2.5);
        self.quat.set_from_euler_yxz(e.x + (2.0 * DEG - e.x) * kk, e.y, e.z * (1.0 - kk));
        self.omega.set(0.0, 0.0, 0.0);
        self.time += dt;
        self.contact = true; self.wheel_was = true;
        self.update_readouts(w, 1.0);
    }

    pub(crate) fn ground_normal(&self, w: W, x: f64, z: f64, h0: f64) -> Vec3 {
        let hx = ground_at(w, x + 0.5, z) - h0;
        let hz = ground_at(w, x, z + 0.5) - h0;
        let mut n = v3(-hx / 0.5, 1.0, -hz / 0.5); n.normalize(); n
    }

    pub(crate) fn check_structure(&mut self, w: W, _h: f64) -> bool {
        let skid = self.fx.skid;
        for i in 0..self.structure.len() {
            let s = self.structure[i].clone();
            if s.kind == StructKind::Tail || (skid && s.skid) { continue; }
            let mut pw = s.r; pw.apply_quaternion(&self.quat).add(&self.pos);
            let g = ground_at(w, pw.x, pw.z);
            if pw.y < g {
                let water = is_water(w, pw.x, pw.z);
                if water && self.try_ditch(w) { return true; }
                let mut reason = s.reason;
                if water { reason = Reason::Water; }
                else if s.kind == StructKind::Belly && self.sys.gear < 0.98 { reason = Reason::BellyNoGear; }
                else if self.ad.v > 40.0 && self.air_time > 2.0 && (s.kind == StructKind::Nose || s.kind == StructKind::Top) { reason = Reason::Slammed; }
                self.crash(reason, None, CrashKind::Ground);
                return true;
            }
        }
        false
    }

    pub(crate) fn obstacle_hit(&mut self, w: W) -> bool {
        let p = self.pos;
        let ww = w.as_deref_mut().unwrap();
        if ww.hit_test(p.x, p.y, p.z, self.hit_radius).is_none() { return false; }
        for s in self.hit_spheres {
            let mut pw = s.r; pw.apply_quaternion(&self.quat).add(&p);
            if let Some(hit) = ww.hit_test(pw.x, pw.y, pw.z, s.rad) { self.crash(Reason::Obstacle, Some(hit), CrashKind::Obstacle); return true; }
        }
        false
    }

    pub fn crash(&mut self, reason: Reason, hit: Option<u32>, kind: CrashKind) {
        if self.crashed { return; }
        let mut cause = Cause::None;
        let t = self.time;
        if kind != CrashKind::Num && t - self.low_speed_at < 20.0 && (self.velocity.y < -3.0 || t - self.stall_at < 3.0) {
            cause = if t - self.stall_at < 15.0 { Cause::Stall } else { Cause::LowSpeed };
        }
        self.crashed = true;
        self.crash_reason = reason;
        self.crash_hit = hit;
        self.crash_cause = cause;
        self.velocity.set(0.0, 0.0, 0.0);
        self.omega.set(0.0, 0.0, 0.0);
        if self.autopilot.on { self.autopilot.on = false; self.autopilot.mode = Default::default(); self.ap_out.active = false; }
        self.emit_snap.crash_warn = self.warnings.iter().enumerate().fold(0.0, |acc, (i, &w)| if w { acc + (1u32 << i) as f64 } else { acc });
        let p = self.pos;
        self.emit(Ev::Crash, reason as u16, &[cause as u8 as f64, p.x, p.y, p.z, hit.map_or(f64::NAN, |h| h as f64), kind as u8 as f64]);
    }

    // -------------------------------------------------------------------------------------------- readouts
    pub fn update_readouts(&mut self, w: W, t: f64) {
        let (pp_, qq) = (self.prev_pos, self.prev_quat);
        let (pn, qn) = (self.pos, self.quat);
        self.position.lerp_vectors(&pp_, &pn, t);
        self.quaternion.slerp_quaternions(&qq, &qn, t);
        self.air_data(w);
        let ad = self.ad;
        self.airspeed = ad.v; self.ias = ad.ias; self.mach = ad.mach;
        self.altitude = self.position.y;
        let g = ground_at(w, self.position.x, self.position.z);
        self.agl = m::max2(0.0, self.position.y - self.gear_height - g);
        let e = EulerYXZ::from_quaternion(&self.quat);
        self.heading = wrap360(-e.y / DEG);
        self.pitch = e.x / DEG;
        self.roll = -e.z / DEG;
        self.vertical_speed = self.velocity.y;
        self.g_force = self.g_smooth;
        self.aoa = ad.alpha / DEG;
        self.sideslip = ad.beta / DEG;
        self.ground_speed = m::hypot2(self.velocity.x, self.velocity.z);
        self.throttle = self.effective_lever();
        self.athr_mode = self.floor;
        self.on_ground = self.contact;
        self.aileron = self.act.aileron; self.elevator = self.act.elevator; self.rudder = self.act.rudder; self.trim = self.act.trim;
        self.gear = self.sys.gear; self.gear_handle_down = self.sys.gear_handle_down;
        self.flaps = self.cfg.flap; self.slats = self.cfg.slats;
        let n = (self.det.len() - 1) as f64;
        self.flaps_index = if self.fighter { if self.sys.alt_flaps || self.sys.gear_handle_down { 1.0 } else { 0.0 } } else { self.sys.flap_index };
        self.flaps_label = m::min2(self.flaps_index, n) as usize;
        self.spoilers = self.sys.spoilers; self.speedbrake = self.sys.speedbrake;
        self.reverser = self.pp.st.rev; self.brakes = self.sys.brake; self.parking_brake = self.sys.parking_brake;
        self.autobrake = self.sys.autobrake;
        self.canopy = self.sys.canopy;
        self.tvc_pitch = self.act.tvc;
        let stall_buf = smoothstep(self.lp.alpha_stall - 4.0 * DEG, self.lp.alpha_stall + 2.0 * DEG, ad.alpha);
        let mach_buf = if self.fighter { 0.25 * smoothstep(0.93, 1.0, ad.mach) * (1.0 - smoothstep(1.05, 1.15, ad.mach)) } else { smoothstep(self.s.mmo, self.s.mmo + 0.05, ad.mach) };
        let sb_buf = (self.sys.speedbrake * 0.25 + self.sys.spoilers * 0.15) * smoothstep(60.0, 160.0, ad.v);
        self.buffet = if self.contact { 0.0 } else { clamp(m::max2(m::max2(stall_buf, mach_buf), sb_buf), 0.0, 1.0) };
        let a_s = self.lp.alpha_stall;
        if self.contact || ad.v < 5.0 { self.stalled = false; }
        else if !self.stalled && ad.alpha > a_s + 0.5 * DEG { self.stalled = true; }
        else if self.stalled && ad.alpha < a_s - 1.0 * DEG { self.stalled = false; }
    }

    fn snap_touchdown(&mut self) {
        let (p, v) = (self.position, self.velocity);
        self.emit_snap.td = [p.x, p.y, p.z, v.x, v.y, v.z, self.heading, self.pitch, self.roll, self.vertical_speed, self.ias,
            self.airspeed, self.ground_speed];
    }

    pub fn get_visual_state(&mut self) -> &Visual {
        let ad = self.ad;
        let lever = self.effective_lever();
        let lever_gt = |x: f64| matches!(self.lever, Some(l) if l > x);
        let strobe_lever = lever_gt(0.5);
        let v = &mut self.visual;
        v.time = self.time; v.airspeed = self.airspeed; v.mach = self.mach; v.on_ground = self.on_ground; v.aoa = ad.alpha;
        v.aileron = self.act.aileron; v.elevator = clamp(self.act.elevator + 0.0, -1.0, 1.0); v.rudder = self.act.rudder;
        v.flaps = self.cfg.flap; v.slats = self.cfg.slats;
        if self.fighter {
            let lef = clamp(1.38 * (ad.alpha / DEG) - 9.05 * (ad.qbar / m::max2(ad.delta * 101325.0, 1.0)) + 1.45, 0.0, 25.0) / 25.0;
            v.slats = if self.wow && ad.v < 30.0 { 0.0 } else { lef };
        }
        v.spoilers = self.sys.spoilers; v.speedbrake = self.sys.speedbrake; v.gear = self.sys.gear;
        for i in 0..self.wheels.len() { v.gear_compression[i] = self.wheels[i].comp; }
        v.wheel_speed = if self.on_ground { self.ground_speed } else { v.wheel_speed * 0.995 };
        for i in 0..self.pp.engines.len() {
            let e = &self.pp.engines[i]; let o = &mut v.engines[i];
            o.n1 = e.n1; o.throttle = lever; o.afterburner = e.afterburner; o.nozzle = e.nozzle; o.reverser = e.reverser;
        }
        v.tvc_pitch = self.act.tvc; v.tvc_yaw = 0.0;
        v.canopy = self.sys.canopy;
        v.buffet = self.buffet;
        v.steer = if self.on_ground && self.sys.gear > 0.98 { self.steer } else { 0.0 };
        let on = self.sys.lights_on;
        v.lights.nav = on; v.lights.beacon = on;
        v.lights.strobe = on && (!self.on_ground || self.ground_speed > 15.0 || strobe_lever);
        v.lights.landing = on && self.sys.gear > 0.5 && (self.altitude < 3050.0 || self.on_ground) && (!self.on_ground || self.ground_speed > 10.0 || strobe_lever);
        v.lights.taxi = on && self.on_ground && self.sys.gear > 0.9;
        &self.visual
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CrashKind { Ground = 0, Obstacle = 1, Num = 2 }

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action { Emergency = 0, FireHandle, EngineRestart, ApuStart, GearAlternate, Gear, FlapsDown, FlapsUp, Speedbrake, Reverser, Canopy, Lights, Autopilot, Nav, UnlimitedFuel, Refill, SpeedbrakeHold, SpeedbrakeRelease }

/// `reset(start)`: { x, z, heading (rad), altitude? (m MSL → airborne), speed? }.
#[derive(Clone, Copy, Debug, Default)]
pub struct Start { pub x: f64, pub z: f64, pub heading: Option<f64>, pub altitude: Option<f64>, pub speed: Option<f64> }

/// `reset` opts: { mass, fuel, flapIndex, gearDown, throttle, verticalSpeed, approach, bank, parkingBrake, atStand }.
#[derive(Clone, Copy, Debug, Default)]
pub struct ResetOpts {
    pub mass: Option<f64>, pub fuel: Option<f64>, pub flap_index: Option<f64>, pub gear_down: Option<bool>,
    pub throttle: Option<f64>, pub vertical_speed: Option<f64>, pub approach: Option<bool>, pub bank: Option<f64>,
    pub parking_brake: Option<bool>, pub at_stand: Option<bool>,
}

impl FwSpec {
    pub(crate) fn with_fighter(self, _fighter: bool) -> FwSpec { self }
}

#[allow(unused)]
fn _unused(_: bool) -> bool { nn(None, 0.0) == 0.0 }
