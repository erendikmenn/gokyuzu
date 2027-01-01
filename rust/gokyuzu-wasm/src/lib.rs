//! WASM binding of gokyuzu-fdm: raw `extern "C"` exports over linear memory (no wasm-bindgen), see
//! docs/arch/rust-core.md. One handle = one boxed model. Per step nothing is allocated: inputs are arguments, the
//! state and event blocks are preallocated `f64` arrays inside the handle that JS reads through a Float64Array view.
//!
//! The JS side (rust/gokyuzu-wasm/js/fdm-wasm.mjs) provides two import modules:
//!   * `gokyuzu_math` (feature `host-math`): the browser's Math.* (see gokyuzu-fdm jsmath.rs),
//!   * `gokyuzu_world`: the world queries (getGroundHeight, isWater, isOnRunway, hitTest, getObstacleSpan,
//!     getObstacleHeight) of the world currently bound by `gk_fw_step` / `gk_fw_reset` (JS keeps one current world).
//! wasm32 builds use std (dlmalloc + panic=abort); native builds exist for tests only (no world imports: world = none).
use gokyuzu_fdm::autopilot::{runway_ends_from_json, RunwayEnd};
use gokyuzu_fdm::events::EVENT_CAP;
use gokyuzu_fdm::failures::{FailCause, FailInput, Kind, KINDS};
use gokyuzu_fdm::fixedwing::{Action, FixedWing, Input, ResetOpts, Start};
use gokyuzu_fdm::json::{self, Json};
#[cfg(target_arch = "wasm32")]
use gokyuzu_fdm::world::Span;
use gokyuzu_fdm::world::{World, WorldCaps};

pub mod route;

// ---------------------------------------------------------------------------------------------------------------------
// memory helpers for JS (spec / runway JSON and strings are copied in once, outside the step loop)

fn byte_layout(n: usize) -> std::alloc::Layout { std::alloc::Layout::from_size_align(n.max(1), 8).unwrap() }

#[no_mangle]
pub extern "C" fn gk_alloc(n: usize) -> *mut u8 {
    // SAFETY: non-zero size
    unsafe { std::alloc::alloc(byte_layout(n)) }
}

/// # Safety
/// `p` must come from `gk_alloc(n)` with the same `n`.
#[no_mangle]
pub unsafe extern "C" fn gk_free(p: *mut u8, n: usize) { if !p.is_null() { std::alloc::dealloc(p, byte_layout(n)); } }

unsafe fn str_arg<'a>(p: *const u8, n: usize) -> Option<&'a str> {
    if p.is_null() || n == 0 { return None; }
    core::str::from_utf8(core::slice::from_raw_parts(p, n)).ok()
}

// ---------------------------------------------------------------------------------------------------------------------
// world: imports on wasm32

#[cfg(target_arch = "wasm32")]
mod host {
    #[link(wasm_import_module = "gokyuzu_world")]
    extern "C" {
        pub fn gk_ground(x: f64, z: f64) -> f64;
        pub fn gk_water(x: f64, z: f64) -> i32;
        pub fn gk_on_runway(x: f64, z: f64) -> i32;
        /// hit handle ≥ 0 (host maps it to the obstacle), -1 = none
        pub fn gk_hit(x: f64, y: f64, z: f64, r: f64) -> i32;
        /// 1 = span written to `out` ([bottom, top]), 0 = none
        pub fn gk_span(x: f64, z: f64, out: *mut f64) -> i32;
        pub fn gk_obstacle_height(x: f64, z: f64) -> f64;
    }
}

/// Capability bits (`gk_fw_set_world`): which world methods the JS world has.
pub const CAP_GROUND: u32 = 1;
pub const CAP_WATER: u32 = 2;
pub const CAP_ON_RUNWAY: u32 = 4;
pub const CAP_HIT_TEST: u32 = 8;
pub const CAP_OBSTACLE_SPAN: u32 = 16;
pub const CAP_OBSTACLE_HEIGHT: u32 = 32;
pub const CAP_RUNWAYS: u32 = 64;

pub struct HostWorld {
    pub caps: WorldCaps,
    pub present: bool,
    pub ends: Vec<RunwayEnd>,
    /// span scratch the host writes through the pointer passed to `gk_span`: [bottom, top]
    pub span: [f64; 2],
}

impl HostWorld {
    fn bind(&mut self, present: i32, caps: u32) {
        self.present = present != 0;
        self.caps = WorldCaps {
            ground: caps & CAP_GROUND != 0, water: caps & CAP_WATER != 0, on_runway: caps & CAP_ON_RUNWAY != 0,
            hit_test: caps & CAP_HIT_TEST != 0, obstacle_span: caps & CAP_OBSTACLE_SPAN != 0,
            obstacle_height: caps & CAP_OBSTACLE_HEIGHT != 0, runways: caps & CAP_RUNWAYS != 0,
        };
    }
}

#[allow(unused_variables)]
impl World for HostWorld {
    fn caps(&self) -> WorldCaps { self.caps }
    #[cfg(target_arch = "wasm32")]
    fn ground_height(&mut self, x: f64, z: f64) -> f64 { unsafe { host::gk_ground(x, z) } }
    #[cfg(target_arch = "wasm32")]
    fn is_water(&mut self, x: f64, z: f64) -> bool { unsafe { host::gk_water(x, z) != 0 } }
    #[cfg(target_arch = "wasm32")]
    fn is_on_runway(&mut self, x: f64, z: f64) -> bool { unsafe { host::gk_on_runway(x, z) != 0 } }
    #[cfg(target_arch = "wasm32")]
    fn hit_test(&mut self, x: f64, y: f64, z: f64, r: f64) -> Option<u32> {
        let h = unsafe { host::gk_hit(x, y, z, r) };
        if h < 0 { None } else { Some(h as u32) }
    }
    #[cfg(target_arch = "wasm32")]
    fn obstacle_span(&mut self, x: f64, z: f64) -> Option<Span> {
        // the pointer goes with the call, so the write is visible to the compiler (no hidden write behind &mut self)
        if unsafe { host::gk_span(x, z, self.span.as_mut_ptr()) } == 0 { return None; }
        Some(Span { bottom: self.span[0], top: self.span[1] })
    }
    #[cfg(target_arch = "wasm32")]
    fn obstacle_height(&mut self, x: f64, z: f64) -> f64 { unsafe { host::gk_obstacle_height(x, z) } }
    fn runway_ends(&self) -> &[RunwayEnd] { &self.ends }
}

// ---------------------------------------------------------------------------------------------------------------------
// fixed wing

/// State block layout (f64 slots), refreshed by `gk_fw_step` / `gk_fw_reset` / `gk_fw_command` / `gk_fw_inject`.
/// Keep in sync with FW_STATE in js/fdm-wasm.mjs.
pub mod fw_slot {
    pub const POS: usize = 0;          // position x, y, z (rendered = interpolated)
    pub const QUAT: usize = 3;         // quaternion x, y, z, w (rendered)
    pub const VEL: usize = 7;          // velocity x, y, z
    pub const OMEGA: usize = 10;       // angular velocity x, y, z
    pub const AIRSPEED: usize = 13;
    pub const IAS: usize = 14;
    pub const MACH: usize = 15;
    pub const ALTITUDE: usize = 16;
    pub const AGL: usize = 17;
    pub const HEADING: usize = 18;
    pub const PITCH: usize = 19;
    pub const ROLL: usize = 20;
    pub const VS: usize = 21;
    pub const G: usize = 22;
    pub const AOA: usize = 23;
    pub const SIDESLIP: usize = 24;
    pub const THROTTLE: usize = 25;
    pub const GROUND_SPEED: usize = 26;
    pub const BUFFET: usize = 27;
    pub const FLAGS: usize = 28;       // bits: 1 onGround, 2 stalled, 4 crashed, 8 gearHandleDown, 16 parkingBrake, 32 ap.on, 64 athr, 128 lnav
    pub const CRASH_REASON: usize = 29;
    pub const CRASH_CAUSE: usize = 30;
    pub const CRASH_HIT: usize = 31;   // NaN = none
    pub const AILERON: usize = 32;
    pub const ELEVATOR: usize = 33;
    pub const RUDDER: usize = 34;
    pub const TRIM: usize = 35;
    pub const GEAR: usize = 36;
    pub const FLAPS: usize = 37;
    pub const FLAPS_INDEX: usize = 38;
    pub const FLAPS_LABEL: usize = 39;
    pub const SLATS: usize = 40;
    pub const SPOILERS: usize = 41;
    pub const SPEEDBRAKE: usize = 42;
    pub const REVERSER: usize = 43;
    pub const BRAKES: usize = 44;
    pub const FUEL: usize = 45;
    pub const MASS: usize = 46;
    pub const WARNINGS: usize = 47;    // bit i = events::Warn i
    pub const AP_ALTITUDE: usize = 48;
    pub const AP_HEADING: usize = 49;
    pub const AP_SPEED: usize = 50;
    pub const AP_MODE: usize = 51;     // autopilot.rs mode code
    pub const CANOPY: usize = 52;
    pub const TVC_PITCH: usize = 53;
    pub const ENG_COUNT: usize = 54;
    pub const ENG: usize = 55;         // per engine (max 4): n1, thrust
    /// assist layer (src/flight/assist.js readouts for the HUD guidance), NaN when the layer was never created:
    /// on, phase, cue, prot (assist.rs enums), then the approach (NaN when none): runway end id, via, stage, dist,
    /// lateral, vert, glide, cueRoll, cuePitch; then the auto thrust: on, tgt
    pub const ASSIST: usize = 63;
    pub const PENDING_THROTTLE: usize = 78; // NaN = null (input.js lever sync request)
    /// route guidance + route header (route::nav_slot, 33 slots), then the autopilot's approach runway end id (-1 = null)
    pub const NAV: usize = 79;
    pub const AP_APPROACH_RUNWAY: usize = NAV + crate::route::nav_slot::LEN;
    // ---- state v2 (src/flight/wasm-model.js): the rest of the published model keys
    /// bits: 1 ditched, 2 tailStrike, 4 rat, 8 epu (readout: S.epu && fuel > 0), 16 sys.reverserCmd
    pub const FLAGS2: usize = AP_APPROACH_RUNWAY + 1;
    /// autobrake code (fixedwing.rs `Autobrake`: 0 '', 1 'RTO', 2 + i spec.autobrake.decel key i, 1000 'MED', 1001 the
    /// spec's landing key when it is not a decel key)
    pub const AUTOBRAKE: usize = FLAGS2 + 1;
    pub const ATHR_MODE: usize = AUTOBRAKE + 1;     // Floor: 0 '', 1 'A.FLOOR', 2 'TOGA LK'
    pub const CONTROL_LAW: usize = ATHR_MODE + 1;   // FxLaw: normal alternate direct manual degraded
    pub const APU: usize = CONTROL_LAW + 1;         // Apu: off start on
    pub const HYD: usize = APU + 1;                 // bit i = hydraulics system i (hydSystems order)
    /// vSpeeds: vs1g vls vapp vr v2 vref vmo mmo vfe vfeNext vle greenDot
    pub const VSPEEDS: usize = HYD + 1;
    /// failInfo: fireUnhandled fireIndex restartable relighting gearAlt gearAltOk apuAvail glideKt
    pub const FAIL_INFO: usize = VSPEEDS + 12;
    /// per engine (max 4): afterburner, fuelFlow, nozzle, reverser, failed, fire, out
    pub const ENG2: usize = FAIL_INFO + 8;
    pub const ENG2_N: usize = 7;
    /// failures.random: mode (0 off / 1 rare / 2 realistic), suspended, source (0 auto / 1 manual), count, elapsed
    pub const RANDOM: usize = ENG2 + 4 * ENG2_N;
    /// failures.active per kind (failures::Kind order, FAIL_N values each; all NaN = not active): index, restartable,
    /// cause (FailCause), delay, systems (mask over hydSystems), which (Which), alternate, mode (tail rotor), random
    pub const FAIL_ACTIVE: usize = RANDOM + 5;
    pub const FAIL_N: usize = 9;
    /// assist readouts the ASSIST block lacks (NaN while the layer was never created; the app values NaN without an
    /// approach): climbout, landedApp, manualApp, app.gateDist, app.along, app.dir, app.trackCmd, app.t
    pub const ASSIST2: usize = FAIL_ACTIVE + 6 * FAIL_N;
    /// what a JS handler reads at the last touchdown event (FixedWing::emit_snap.td, 13 values), then the warnings bits
    /// at the crash event
    pub const TD_SNAP: usize = ASSIST2 + 8;
    pub const CRASH_WARN: usize = TD_SNAP + 13;
    /// the attached route's sequencing state (route::publish_dyn: present, version, seq, active, finished, origin x / z,
    /// px, pz, ptrack, pValid), which the host writes back to the page's Route
    pub const ROUTE_DYN: usize = CRASH_WARN + 1;
    pub const LEN: usize = ROUTE_DYN + crate::route::DYN_LEN;
}

/// Visual block slots (`gk_fw_visual`: FixedWing::get_visual_state, src/flight/fixedwing.js getVisualState).
pub mod fw_vis {
    pub const TIME: usize = 0;
    pub const AIRSPEED: usize = 1;
    pub const MACH: usize = 2;
    pub const ON_GROUND: usize = 3;
    pub const AOA: usize = 4;
    pub const AILERON: usize = 5;
    pub const ELEVATOR: usize = 6;
    pub const RUDDER: usize = 7;
    pub const FLAPS: usize = 8;
    pub const SLATS: usize = 9;
    pub const SPOILERS: usize = 10;
    pub const SPEEDBRAKE: usize = 11;
    pub const GEAR: usize = 12;
    pub const WHEEL_SPEED: usize = 13;
    pub const TVC_PITCH: usize = 14;
    pub const TVC_YAW: usize = 15;
    pub const CANOPY: usize = 16;
    pub const BUFFET: usize = 17;
    pub const STEER: usize = 18;
    pub const LIGHTS: usize = 19;          // bits: 1 nav, 2 strobe, 4 beacon, 8 landing, 16 taxi
    pub const GEAR_COUNT: usize = 20;
    pub const GEAR_COMP: usize = 21;       // max 16
    pub const ENG_COUNT: usize = GEAR_COMP + 16;
    pub const ENG: usize = ENG_COUNT + 1;  // per engine (max 4): n1 throttle afterburner nozzle reverser
    pub const LEN: usize = ENG + 4 * 5;
}

pub struct FwHandle {
    pub model: FixedWing,
    pub world: HostWorld,
    /// JS object identity of each slot in the last live runway table.
    end_keys: Vec<u32>,
    pub state: [f64; fw_slot::LEN],
    pub visual: [f64; fw_vis::LEN],
    /// events of the last call: [type, code, a0..a5] × count
    pub events: [f64; EVENT_CAP * 8],
    pub n_events: usize,
    /// the detached route (model.setRoute(null) keeps it here; the map still edits it)
    pub route_held: Option<Box<gokyuzu_fdm::nav::Route>>,
    pub route_mirror: [f64; route::mirror::LEN],
    /// runway ends for setApproach (gk_*_route_runways), empty = the bound world's
    pub route_ends: Vec<RunwayEnd>,
}

impl FwHandle {
    fn publish(&mut self) {
        use fw_slot::*;
        let f = &self.model;
        let s = &mut self.state;
        s[POS] = f.position.x; s[POS + 1] = f.position.y; s[POS + 2] = f.position.z;
        s[QUAT] = f.quaternion.x; s[QUAT + 1] = f.quaternion.y; s[QUAT + 2] = f.quaternion.z; s[QUAT + 3] = f.quaternion.w;
        s[VEL] = f.velocity.x; s[VEL + 1] = f.velocity.y; s[VEL + 2] = f.velocity.z;
        s[OMEGA] = f.omega.x; s[OMEGA + 1] = f.omega.y; s[OMEGA + 2] = f.omega.z;
        s[AIRSPEED] = f.airspeed; s[IAS] = f.ias; s[MACH] = f.mach; s[ALTITUDE] = f.altitude; s[AGL] = f.agl;
        s[HEADING] = f.heading; s[PITCH] = f.pitch; s[ROLL] = f.roll; s[VS] = f.vertical_speed; s[G] = f.g_force;
        s[AOA] = f.aoa; s[SIDESLIP] = f.sideslip; s[THROTTLE] = f.throttle; s[GROUND_SPEED] = f.ground_speed; s[BUFFET] = f.buffet;
        let ap = &f.autopilot;
        let bits = [f.on_ground, f.stalled, f.crashed, f.gear_handle_down, f.parking_brake, ap.on, ap.athr, ap.lnav];
        s[FLAGS] = bits.iter().enumerate().fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        s[CRASH_REASON] = f.crash_reason as u8 as f64;
        s[CRASH_CAUSE] = f.crash_cause as u8 as f64;
        s[CRASH_HIT] = f.crash_hit.map_or(f64::NAN, |h| h as f64);
        s[AILERON] = f.aileron; s[ELEVATOR] = f.elevator; s[RUDDER] = f.rudder; s[TRIM] = f.trim;
        s[GEAR] = f.gear; s[FLAPS] = f.flaps; s[FLAPS_INDEX] = f.flaps_index; s[FLAPS_LABEL] = f.flaps_label as f64;
        s[SLATS] = f.slats; s[SPOILERS] = f.spoilers; s[SPEEDBRAKE] = f.speedbrake; s[REVERSER] = f.reverser;
        s[BRAKES] = f.brakes; s[FUEL] = f.fuel; s[MASS] = f.mass;
        s[WARNINGS] = f.warnings.iter().enumerate().fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        s[AP_ALTITUDE] = ap.altitude; s[AP_HEADING] = ap.heading; s[AP_SPEED] = ap.speed; s[AP_MODE] = ap.mode as f64;
        s[CANOPY] = f.canopy; s[TVC_PITCH] = f.tvc_pitch;
        let e = &f.pp.engines;
        let n = e.len().min(4);
        s[ENG_COUNT] = n as f64;
        for i in 0..n { s[ENG + 2 * i] = e[i].n1; s[ENG + 2 * i + 1] = e[i].thrust; }
        let a = &mut s[ASSIST..ASSIST + 15];
        a.fill(f64::NAN);
        if let Some(x) = &f.assist {
            a[0] = x.on as u8 as f64; a[1] = x.phase as u8 as f64; a[2] = x.cue as u8 as f64; a[3] = x.prot as u8 as f64;
            if let Some(p) = &x.app {
                a[4] = p.rw.id as f64; a[5] = p.via as u8 as f64; a[6] = p.stage as u8 as f64; a[7] = p.dist; a[8] = p.lateral;
                a[9] = p.vert; a[10] = p.glide; a[11] = p.cue_roll; a[12] = p.cue_pitch;
            }
            a[13] = x.at.on as u8 as f64; a[14] = x.at.tgt;
        }
        s[PENDING_THROTTLE] = f.pending_throttle.unwrap_or(f64::NAN);
        route::publish_nav(&mut s[NAV..NAV + route::nav_slot::LEN], f.nav(), route::current(&self.route_held, &f.route));
        s[AP_APPROACH_RUNWAY] = ap.approach_runway.map_or(-1.0, |i| i as f64);
        let fl = &f.fl;
        let b2 = [f.ditched, f.tail_strike, fl.rat, f.epu_readout(), f.sys.reverser_cmd];
        s[FLAGS2] = b2.iter().enumerate().fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        s[AUTOBRAKE] = f.autobrake as f64;
        s[ATHR_MODE] = f.athr_mode as u8 as f64;
        s[CONTROL_LAW] = fl.control_law as u8 as f64;
        s[APU] = fl.apu as u8 as f64;
        s[HYD] = fl.h.iter().enumerate().fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        let v = &f.v_speeds;
        s[VSPEEDS..VSPEEDS + 12].copy_from_slice(&[v.vs1g, v.vls, v.vapp, v.vr, v.v2, v.vref, v.vmo, v.mmo, v.vfe, v.vfe_next, v.vle, v.green_dot]);
        let fi = &fl.info;
        s[FAIL_INFO..FAIL_INFO + 8].copy_from_slice(&[fi.fire_unhandled as u8 as f64, fi.fire_index as f64, fi.restartable as u8 as f64,
            fi.relighting as u8 as f64, fi.gear_alt as u8 as f64, fi.gear_alt_ok as u8 as f64, fi.apu_avail as u8 as f64, fi.glide_kt]);
        for i in 0..n {
            let x = &e[i];
            s[ENG2 + ENG2_N * i..ENG2 + ENG2_N * (i + 1)].copy_from_slice(&[x.afterburner, x.fuel_flow, x.nozzle, x.reverser,
                x.failed as u8 as f64, x.fire as u8 as f64, x.out as u8 as f64]);
        }
        let a2 = &mut s[ASSIST2..ASSIST2 + 8];
        a2.fill(f64::NAN);
        if let Some(x) = &f.assist {
            a2[0] = x.climbout as u8 as f64; a2[1] = x.landed_app as u8 as f64; a2[2] = x.manual_app as u8 as f64;
            if let Some(p) = &x.app { a2[3] = p.gate_dist; a2[4] = p.along; a2[5] = p.dir; a2[6] = p.track_cmd; a2[7] = p.t; }
        }
        s[TD_SNAP..TD_SNAP + 13].copy_from_slice(&f.emit_snap.td);
        s[CRASH_WARN] = f.emit_snap.crash_warn;
        route::publish_dyn(&mut s[ROUTE_DYN..ROUTE_DYN + route::DYN_LEN], f.route.as_deref());
        let fm = &f.failures;
        let r = &fm.random;
        s[RANDOM..RANDOM + 5].copy_from_slice(&[r.mode as u8 as f64, r.suspended as u8 as f64, r.source as u8 as f64, r.count as f64, r.elapsed]);
        for k in 0..6 {
            let o = &mut s[FAIL_ACTIVE + FAIL_N * k..FAIL_ACTIVE + FAIL_N * (k + 1)];
            match &fm.active[k] {
                None => o.fill(f64::NAN),
                Some(a) => o.copy_from_slice(&[a.index as f64, a.restartable as u8 as f64, a.cause as u8 as f64, a.delay, a.systems as f64,
                    a.which as u8 as f64, a.alternate as u8 as f64, a.mode as f64, a.random as u8 as f64]),
            }
        }
        // events
        let ev = f.events.as_slice();
        self.n_events = ev.len();
        for (i, e) in ev.iter().enumerate() {
            let o = &mut self.events[i * 8..i * 8 + 8];
            o[0] = e.ev as u8 as f64;
            o[1] = e.code as f64;
            o[2..8].copy_from_slice(&e.a);
        }
    }
}

impl FwHandle {
    /// getVisualState() into the visual block (it has side effects: wheelSpeed decays per call, as in JS).
    fn publish_visual(&mut self) {
        use fw_vis::*;
        let v = self.model.get_visual_state();
        let o = &mut self.visual;
        o[TIME] = v.time; o[AIRSPEED] = v.airspeed; o[MACH] = v.mach; o[ON_GROUND] = v.on_ground as u8 as f64; o[AOA] = v.aoa;
        o[AILERON] = v.aileron; o[ELEVATOR] = v.elevator; o[RUDDER] = v.rudder; o[FLAPS] = v.flaps; o[SLATS] = v.slats;
        o[SPOILERS] = v.spoilers; o[SPEEDBRAKE] = v.speedbrake; o[GEAR] = v.gear; o[WHEEL_SPEED] = v.wheel_speed;
        o[TVC_PITCH] = v.tvc_pitch; o[TVC_YAW] = v.tvc_yaw; o[CANOPY] = v.canopy; o[BUFFET] = v.buffet; o[STEER] = v.steer;
        let l = v.lights;
        let bits = [l.nav, l.strobe, l.beacon, l.landing, l.taxi];
        o[LIGHTS] = bits.iter().enumerate().fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        let ng = v.gear_compression.len().min(16);
        o[GEAR_COUNT] = ng as f64;
        o[GEAR_COMP..GEAR_COMP + ng].copy_from_slice(&v.gear_compression[..ng]);
        let ne = v.engines.len().min(4);
        o[ENG_COUNT] = ne as f64;
        for i in 0..ne {
            let x = &v.engines[i];
            o[ENG + 5 * i..ENG + 5 * (i + 1)].copy_from_slice(&[x.n1, x.throttle, x.afterburner, x.nozzle, x.reverser]);
        }
    }
}

unsafe fn fw<'a>(h: *mut FwHandle) -> &'a mut FwHandle { &mut *h }

/// Create a fixed-wing model from its spec JSON (UTF-8 at `p`, `n` bytes), the rig contacts JSON (`cp`, `cn`; null/0 or
/// fewer than 2 = spec.contacts) and the random-failure RNG seed (JS: `(Date.now() ^ 0x9e3779b9) >>> 0`). Returns null
/// when the spec JSON is invalid.
/// # Safety
/// `p`/`n` and `cp`/`cn` must describe readable memory (or null/0).
#[no_mangle]
pub unsafe extern "C" fn gk_fw_new(p: *const u8, n: usize, cp: *const u8, cn: usize, seed: u32) -> *mut FwHandle {
    let spec = match str_arg(p, n).and_then(|s| json::parse(s).ok()) { Some(j) => j, None => return core::ptr::null_mut() };
    // the rig contacts (JSON array of { name, kind, position }); absent / invalid = spec.contacts, as in JS
    let contacts = str_arg(cp, cn).and_then(|s| json::parse(s).ok()).unwrap_or(Json::Null);
    let model = FixedWing::with_seed(spec, &contacts, seed);
    let h = Box::new(FwHandle {
        model,
        world: HostWorld { caps: WorldCaps::default(), present: false, ends: Vec::new(), span: [0.0; 2] },
        end_keys: Vec::new(),
        state: [0.0; fw_slot::LEN],
        visual: [0.0; fw_vis::LEN],
        events: [0.0; EVENT_CAP * 8],
        n_events: 0,
        route_held: None,
        route_mirror: [f64::NAN; route::mirror::LEN],
        route_ends: Vec::new(),
    });
    let raw = Box::into_raw(h);
    fw(raw).publish();
    raw
}

/// # Safety
/// `h` from `gk_fw_new`, not used afterwards.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_free(h: *mut FwHandle) { if !h.is_null() { drop(Box::from_raw(h)); } }

/// Bind the world's capabilities (CAP_* bits; 0 with `present` = 0 → JS `world == null`) and its runways JSON
/// (`world.runways`, may be empty). Call again when the world changes (not per step).
/// # Safety
/// Valid handle; `p`/`n` readable or null/0.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_set_world(h: *mut FwHandle, present: i32, caps: u32, p: *const u8, n: usize) {
    let hd = fw(h);
    hd.end_keys.clear();
    let w = &mut hd.world;
    w.bind(present, caps);
    w.ends = match str_arg(p, n).and_then(|s| json::parse(s).ok()) { Some(j) => runway_ends_from_json(&j).0, None => Vec::new() };
}

// JS holds references even after capture. Move the corresponding copies
// without re-arming the approach or restarting the active leg.
fn refresh_guidance(m: &mut FixedWing, refresh: impl Fn(&mut RunwayEnd)) {
    if m.ap.app.is_some() {
        refresh(&mut m.ap.app_rw);
        m.ap.app = Some(m.ap.app_rw.id as usize);
    }
    if let Some(rw) = &mut m.lnav.out.rw { refresh(rw); }
    if let Some(a) = &mut m.assist {
        if let Some(app) = &mut a.app { refresh(&mut app.rw); }
        if let Some(rw) = &mut a.rw { refresh(rw); }
    }
}

impl FwHandle {
    // A diversion outside the streamed area moves with the grid too. Only
    // route_load has its new measurement; it stays out of the HDG search.
    fn refresh_diversion(&mut self) {
        let Some(rw) = self.model.route.as_ref().and_then(|r| r.approach.as_ref()).map(|a| a.rw) else { return; };
        if rw.id >= 0x8000_0000 && rw.id != u32::MAX {
            refresh_guidance(&mut self.model, |r| { if r.id == rw.id { *r = rw; } });
        }
    }
}

/// The page's live runwayEnds, in search order. Each row has the route_load
/// layout but starts with a stable JS object key (also its id while absent).
/// # Safety
/// Valid handle; `p` points to `n` readable f64s, or null/0.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_set_world_ends(h: *mut FwHandle, present: i32, caps: u32, p: *const f64, n: usize) {
    let hd = fw(h);
    let data = if p.is_null() || n == 0 { &[][..] } else { core::slice::from_raw_parts(p, n) };
    let rows = data.chunks_exact(route::END_LEN);
    let w = &mut hd.world;
    w.bind(present, caps);
    w.ends.clear();
    w.ends.extend(rows.clone().enumerate().map(|(i, row)| route::read_end(row, i as u32)));

    // Match by object, never by a slot reused by another runway. An end
    // that left the search area keeps its geometry and its out-of-world id.
    let remap = |id: u32| {
        let key = hd.end_keys.get(id as usize).copied().unwrap_or(id);
        rows.clone().position(|e| e[0] == key as f64).map_or(key, |i| i as u32)
    };
    let m = &mut hd.model;
    m.autopilot.approach_runway = m.autopilot.approach_runway.map(remap);
    let refresh = |r: &mut RunwayEnd| {
        r.id = remap(r.id);
        if let Some(end) = w.ends.get(r.id as usize) { *r = *end; }
    };
    refresh_guidance(m, refresh);
    // Both the page and the standalone host can have a loaded approach.
    // A new survey does not edit the plan, its version or its sequencing.
    for route in [&mut m.route, &mut hd.route_held].into_iter().flatten() {
        if let Some(a) = &mut route.approach {
            refresh(&mut a.rw);
            a.search_id = a.search_id.map(remap);
        }
    }
    hd.end_keys.clear();
    hd.end_keys.extend(rows.map(|e| e[0] as u32));
}

/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_state_ptr(h: *mut FwHandle) -> *const f64 { fw(h).state.as_ptr() }
/// getVisualState() → the visual block (`fw_vis`); returns its address. Call once per frame, as the JS model's.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_visual(h: *mut FwHandle) -> *const f64 { let x = fw(h); x.publish_visual(); x.visual.as_ptr() }
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_events_ptr(h: *mut FwHandle) -> *const f64 { fw(h).events.as_ptr() }
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_events_len(h: *mut FwHandle) -> usize { fw(h).n_events }
/// Events of the last call that did not fit the buffer (EVENT_CAP); 0 normally.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_events_dropped(h: *mut FwHandle) -> usize { fw(h).model.events.dropped }

/// Active failures: bit k = failures::Kind k (`failures.active` keys).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_failures_active(h: *mut FwHandle) -> u32 {
    let fm = &fw(h).model.failures;
    (0..6).fold(0, |m, k| if fm.active[k].is_some() { m | (1 << k) } else { m })
}

/// `failures.random` → `out` (5 f64): mode (0 off / 1 rare / 2 realistic), suspended, source (0 auto / 1 manual),
/// count, elapsed.
/// # Safety
/// Valid handle; `out` writable for 5 f64.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_random_get(h: *mut FwHandle, out: *mut f64) {
    let r = &fw(h).model.failures.random;
    let v = [r.mode as u8 as f64, r.suspended as u8 as f64, r.source as u8 as f64, r.count as f64, r.elapsed];
    core::ptr::copy_nonoverlapping(v.as_ptr(), out, 5);
}

/// `failures.random` writes (src/sim/commands.js, missions): mode, suspended, source as in `gk_fw_random_get`;
/// a negative value leaves that field alone.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_random_set(h: *mut FwHandle, mode: i32, suspended: i32, source: i32) {
    use gokyuzu_fdm::failures::{Mode, Source};
    let r = &mut fw(h).model.failures.random;
    match mode { 0 => r.mode = Mode::Off, 1 => r.mode = Mode::Rare, 2 => r.mode = Mode::Realistic, _ => {} }
    if suspended >= 0 { r.suspended = suspended != 0; }
    match source { 0 => r.source = Source::Auto, 1 => r.source = Source::Manual, _ => {} }
    fw(h).publish();
}

/// Autopilot target writes (src/sim/commands.js apTargets: `autopilot.altitude = …`); NaN leaves a target alone.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_ap_set(h: *mut FwHandle, altitude: f64, heading: f64, speed: f64) {
    let x = fw(h);
    let a = &mut x.model.autopilot;
    if !altitude.is_nan() { a.altitude = altitude; }
    if !heading.is_nan() { a.heading = heading; }
    if !speed.is_nan() { a.speed = speed; }
    x.publish();
}

/// Last plan and IAS before limits. In NAV, NaN leaves speed with the route.
/// In HDG keep the held request even when it came from the route rather than the lever.
/// Read only when saving. The page may already have edited its route since the last step.
/// # Safety
/// Valid handle; `out` writable for 8 f64.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_nav_target_state(h: *mut FwHandle, out: *mut f64) {
    let model = &fw(h).model;
    let st = &model.ap;
    let request = if st.speed_selected || !model.autopilot.lnav { st.speed_request.unwrap_or(f64::NAN) } else { f64::NAN };
    let v = [st.nav_id.map_or(-1.0, f64::from), st.nav_seq, st.nav_ver, st.nav_alt,
        st.nav_speed, st.nav_mach, if st.hold != 0.0 { 2.0 } else { st.nav_auto as u8 as f64 }, request];
    core::ptr::copy_nonoverlapping(v.as_ptr(), out, v.len());
}

/// Restore checked NAV or HDG targets. NaN means no separate speed request.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_restore_nav_targets(h: *mut FwHandle, altitude: f64, speed: f64, request: f64, lever: f64) -> u32 {
    let x = fw(h);
    let ok = x.model.restore_nav_targets(altitude, speed, opt(request), lever);
    x.publish();
    ok as u32
}

/// `failures.random.seed(n)` (an 'auto' source becomes 'manual', like the JS).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_random_seed(h: *mut FwHandle, seed: u32) { fw(h).model.failures.random.seed(seed); fw(h).publish(); }

/// What the game host says (failures.js `_readHost`: `globalThis.__game` drives this model): present 0 = no game host
/// (Node); mode = normMode(settings.failures) code; hold = onboarding.tutorialActive.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_random_host(h: *mut FwHandle, present: i32, mode: i32, hold: i32) {
    use gokyuzu_fdm::failures::Mode;
    let m = match mode { 1 => Mode::Rare, 2 => Mode::Realistic, _ => Mode::Off };
    fw(h).model.failures.random.host = if present != 0 { Some((m, hold != 0)) } else { None };
}

fn opt(x: f64) -> Option<f64> { if x.is_nan() { None } else { Some(x) } }
fn opt_b(x: f64) -> Option<bool> { if x.is_nan() { None } else { Some(x != 0.0) } }

/// reset(start, opts). NaN = absent for every optional value; booleans as 0/1.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_reset(
    h: *mut FwHandle, x: f64, z: f64, heading: f64, altitude: f64, speed: f64,
    mass: f64, fuel: f64, flap_index: f64, gear_down: f64, throttle: f64, vertical_speed: f64, approach: f64, bank: f64,
    parking_brake: f64, at_stand: f64,
) {
    let hd = fw(h);
    hd.model.events.clear();
    let start = Start { x, z, heading: opt(heading), altitude: opt(altitude), speed: opt(speed) };
    let opts = ResetOpts {
        mass: opt(mass), fuel: opt(fuel), flap_index: opt(flap_index), gear_down: opt_b(gear_down), throttle: opt(throttle),
        vertical_speed: opt(vertical_speed), approach: opt_b(approach), bank: opt(bank), parking_brake: opt_b(parking_brake), at_stand: opt_b(at_stand),
    };
    let present = hd.world.present;
    let w: Option<&mut dyn World> = if present { Some(&mut hd.world) } else { None };
    hd.model.reset(&start, w, &opts);
    hd.publish();
}

/// Long-haul restore, immediately after an airborne reset. Keep the trim, replace both interpolation
/// endpoints, then publish the readouts without taking a step. The ordinary reset ABI stays unchanged.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_motion(
    h: *mut FwHandle, qx: f64, qy: f64, qz: f64, qw: f64,
    vx: f64, vy: f64, vz: f64, wx: f64, wy: f64, wz: f64,
) {
    let hd = fw(h);
    let m = &mut hd.model;
    m.quat.set(qx, qy, qz, qw);
    m.prev_quat = m.quat;
    m.velocity.set(vx, vy, vz);
    m.omega.set(wx, wy, wz);
    let mut w: Option<&mut dyn World> = if hd.world.present { Some(&mut hd.world) } else { None };
    m.air_data(&mut w);
    m.update_vspeeds();
    m.update_readouts(&mut w, 1.0);
    hd.publish();
}

/// One frame (the model sub-steps at 240 Hz internally). Events of this call: `gk_fw_events_*`.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_step(h: *mut FwHandle, dt: f64, pitch: f64, roll: f64, yaw: f64, throttle: f64, brake: f64) {
    let hd = fw(h);
    hd.model.events.clear();
    let input = Input { pitch, roll, yaw, throttle, brake };
    let present = hd.world.present;
    let w: Option<&mut dyn World> = if present { Some(&mut hd.world) } else { None };
    hd.model.step(dt, &input, w);
    hd.publish();
}

/// handleAction(action) for fixedwing::Action codes; returns the model's result code.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_command(h: *mut FwHandle, action: u32) -> i32 {
    const A: [Action; 18] = [Action::Emergency, Action::FireHandle, Action::EngineRestart, Action::ApuStart, Action::GearAlternate,
        Action::Gear, Action::FlapsDown, Action::FlapsUp, Action::Speedbrake, Action::Reverser, Action::Canopy, Action::Lights,
        Action::Autopilot, Action::Nav, Action::UnlimitedFuel, Action::Refill, Action::SpeedbrakeHold, Action::SpeedbrakeRelease];
    let hd = fw(h);
    hd.model.events.clear();
    let r = match A.get(action as usize) { Some(&a) => hd.model.command(a) as i32, None => -128 };
    hd.publish();
    r
}

/// Update the weight and drag after a release.
/// # Safety
/// Valid handle and n readable, aligned doubles at p.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_stores(h: *mut FwHandle, delta: f64, p: *const f64, n: usize, tanks: f64) -> i32 {
    let hd = fw(h);
    hd.model.events.clear();
    let curve = if p.is_null() || n == 0 { &[][..] } else { core::slice::from_raw_parts(p, n) };
    let ok = hd.model.set_stores(delta, curve, tanks);
    hd.publish();
    ok as i32
}

/// Stationary airliner service commands. No change to the flight action codes.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_ground(h: *mut FwHandle, op: u32, value: f64, bend: f64) -> i32 {
    let hd = fw(h);
    hd.model.events.clear();
    let ok = hd.model.ground_service(op, value, bend);
    hd.publish();
    ok as i32
}

/// Apply a partial transfer without changing the action ABI.
/// # Safety
/// `h` must be a valid, live fixed-wing model.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_refill(h: *mut FwHandle, fraction: f64) -> i32 {
    let hd = fw(h);
    hd.model.events.clear();
    let r = hd.model.refill(fraction);
    hd.publish();
    r as i32
}

/// failures.inject(kind, o). Numbers NaN = absent; `cause` = FailCause code (0 = absent); strings as ptr/len (0 = absent).
/// Returns 1 when injected.
/// # Safety
/// Valid handle; string args readable or null/0.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_inject(
    h: *mut FwHandle, kind: u32, index: f64, restartable: f64, cause: u32, delay: f64, alternate: f64, random: i32,
    systems_p: *const u8, systems_n: usize, which_p: *const u8, which_n: usize, mode_p: *const u8, mode_n: usize,
) -> i32 {
    let k: Kind = match KINDS.get(kind as usize) { Some(&k) => k, None => return 0 };
    const C: [FailCause; 6] = [FailCause::None, FailCause::Failure, FailCause::Flameout, FailCause::Fire, FailCause::Shutdown, FailCause::Other];
    let input = FailInput {
        index: opt(index).filter(|x| x.fract() == 0.0 && x.is_finite()),
        restartable: opt_b(restartable),
        cause: match C.get(cause as usize) { Some(FailCause::None) | None => None, Some(&c) => Some(c) },
        delay: opt(delay),
        systems: str_arg(systems_p, systems_n),
        which: str_arg(which_p, which_n),
        alternate: opt_b(alternate),
        mode: str_arg(mode_p, mode_n),
        random: random != 0,
    };
    let hd = fw(h);
    hd.model.events.clear();
    let r = hd.model.failures_inject(k, &input) as i32;
    hd.publish();
    r
}

/// failures.clear(kind) (kind ≥ 6 → all).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_clear(h: *mut FwHandle, kind: u32) {
    let hd = fw(h);
    hd.model.events.clear();
    hd.model.failures_clear(KINDS.get(kind as usize).copied());
    hd.publish();
}

// ---------------------------------------------------------------------------------------------------------------------
// helicopter (src/flight/helicopter.js)

use gokyuzu_fdm::helicopter::{HAction, HInput, HStart, HelicopterModel, HWARN};

/// Helicopter state block layout (f64 slots). Keep in sync with HE_STATE in js/fdm-wasm.mjs.
pub mod he_slot {
    pub const POS: usize = 0;          // position x, y, z (rendered)
    pub const QUAT: usize = 3;         // quaternion x, y, z, w (rendered)
    pub const VEL: usize = 7;
    pub const OMEGA: usize = 10;
    pub const AIRSPEED: usize = 13;
    pub const IAS: usize = 14;
    pub const MACH: usize = 15;
    pub const ALTITUDE: usize = 16;
    pub const AGL: usize = 17;
    pub const HEADING: usize = 18;
    pub const PITCH: usize = 19;
    pub const ROLL: usize = 20;
    pub const VS: usize = 21;
    pub const G: usize = 22;
    pub const AOA: usize = 23;
    pub const SIDESLIP: usize = 24;
    pub const THROTTLE: usize = 25;
    pub const FLAGS: usize = 26;       // bits: 1 onGround, 2 stalled, 4 crashed, 8 ap.on, 16 ap.radar, 32 ap.lnav, 64 afcs.enabled, 128 stabilatorAuto
    pub const CRASH_REASON: usize = 27; // helicopter.rs HReason
    pub const CRASH_CAUSE: usize = 28;  // HCause (1 = collective)
    pub const CRASH_HIT: usize = 29;    // NaN = none
    pub const AILERON: usize = 30;
    pub const ELEVATOR: usize = 31;
    pub const RUDDER: usize = 32;
    pub const BRAKES: usize = 33;
    pub const FUEL: usize = 34;
    pub const MASS: usize = 35;
    pub const WARNINGS: usize = 36;     // bit i = helicopter::HWARN[i] (JS HE_WARN_NAMES; fits 32 bits)
    pub const AP_ALTITUDE: usize = 37;
    pub const AP_HEADING: usize = 38;
    pub const AP_SPEED: usize = 39;
    pub const AP_MODE: usize = 40;      // heli_afcs HMode: 0 none, 1 hover, 2 cruise, 3 nav
    pub const ROTOR_RPM: usize = 41;
    pub const COLLECTIVE: usize = 42;
    pub const TORQUE: usize = 43;
    pub const STABILATOR: usize = 44;
    pub const VIBRATION: usize = 45;
    pub const THRUST: usize = 46;
    pub const POWER: usize = 47;
    pub const DOORS: usize = 48;
    pub const PENDING_THROTTLE: usize = 49; // NaN = null (input.js lever sync request)
    pub const LEVER_OUT: usize = 50;    // input.throttle after the last step (the model writes the lever back)
    pub const ENG: usize = 51;          // per engine (2): n1, power, torque, fuelFlow, running
    /// assist layer, NaN when never created: on, phase, cue, prot, then the approach (NaN when none): stage, dist,
    /// vert, lateral, glide, water
    pub const ASSIST: usize = 61;
    /// route guidance + route header (route::nav_slot, 33 slots), then afcs.navHover
    pub const NAV: usize = ASSIST + 10;
    pub const NAV_HOVER: usize = NAV + crate::route::nav_slot::LEN;
    // ---- state v2 (the adapter, src/flight/wasm-model.js)
    /// lights bits: 1 nav, 2 strobe, 4 beacon, 8 landing, 16 taxi
    pub const LIGHTS: usize = NAV_HOVER + 1;
    /// per engine (2): FailCause code (engines[i].cause)
    pub const ENG_CAUSE: usize = LIGHTS + 1;
    /// failInfo: fireUnhandled, fireIndex, restartable, relighting, gearAlt, gearAltOk, apuAvail, glideKt
    pub const FAIL_INFO: usize = ENG_CAUSE + 2;
    /// failures.random: mode, suspended, source, count, elapsed (as fw_slot::RANDOM)
    pub const RANDOM: usize = FAIL_INFO + 8;
    /// failures.active per kind, FAIL_N slots each, NaN = inactive (as fw_slot::FAIL_ACTIVE)
    pub const FAIL_ACTIVE: usize = RANDOM + 5;
    pub const FAIL_N: usize = 9;
    /// assist app readouts the ASSIST block lacks: t, blocked (NaN = the key is not there yet); NaN without an app
    pub const ASSIST2: usize = FAIL_ACTIVE + 6 * FAIL_N;
    /// what a JS handler reads at the last touchdown (HEmitSnap::td, 12), then the warnings bits at the crash
    pub const TD_SNAP: usize = ASSIST2 + 2;
    pub const CRASH_WARN: usize = TD_SNAP + 12;
    /// the attached route's sequencing state (route::publish_dyn)
    pub const ROUTE_DYN: usize = CRASH_WARN + 1;
    pub const LEN: usize = ROUTE_DYN + crate::route::DYN_LEN;
}

/// Helicopter visual block (`gk_he_visual`: HelicopterModel::get_visual_state). Keep in sync with HE_VIS in fdm-wasm.mjs.
pub mod he_vis {
    pub const TIME: usize = 0;
    pub const AIRSPEED: usize = 1;
    pub const MACH: usize = 2;
    pub const ON_GROUND: usize = 3;
    pub const AOA: usize = 4;
    pub const AILERON: usize = 5;
    pub const ELEVATOR: usize = 6;
    pub const RUDDER: usize = 7;
    pub const WHEEL_SPEED: usize = 8;
    pub const CANOPY: usize = 9;
    pub const STABILATOR: usize = 10;
    pub const VIBRATION: usize = 11;
    pub const LIGHTS: usize = 12;          // bits: 1 nav, 2 strobe, 4 beacon, 8 landing, 16 taxi
    pub const GEAR_COUNT: usize = 13;
    pub const GEAR_COMP: usize = 14;       // max 16
    pub const ENG: usize = GEAR_COMP + 16; // per engine (2): n1, throttle
    /// rpm, collective, cyclicX, cyclicY, pedal, omega, tailOmega, coning, tiltLon, tiltLat
    pub const ROTOR: usize = ENG + 4;
    pub const LEN: usize = ROTOR + 10;
}

pub struct HeHandle {
    pub model: HelicopterModel,
    pub world: HostWorld,
    pub state: [f64; he_slot::LEN],
    pub visual: [f64; he_vis::LEN],
    pub events: [f64; EVENT_CAP * 8],
    pub n_events: usize,
    pub lever_out: f64,
    pub route_held: Option<Box<gokyuzu_fdm::nav::Route>>,
    pub route_mirror: [f64; route::mirror::LEN],
    /// runway ends for setApproach (gk_*_route_runways), empty = the bound world's
    pub route_ends: Vec<RunwayEnd>,
}

impl HeHandle {
    fn publish(&mut self) {
        use he_slot::*;
        let f = &self.model;
        let s = &mut self.state;
        s[POS] = f.position.x; s[POS + 1] = f.position.y; s[POS + 2] = f.position.z;
        s[QUAT] = f.quaternion.x; s[QUAT + 1] = f.quaternion.y; s[QUAT + 2] = f.quaternion.z; s[QUAT + 3] = f.quaternion.w;
        s[VEL] = f.velocity.x; s[VEL + 1] = f.velocity.y; s[VEL + 2] = f.velocity.z;
        s[OMEGA] = f.omega.x; s[OMEGA + 1] = f.omega.y; s[OMEGA + 2] = f.omega.z;
        s[AIRSPEED] = f.airspeed; s[IAS] = f.ias; s[MACH] = f.mach; s[ALTITUDE] = f.altitude; s[AGL] = f.agl;
        s[HEADING] = f.heading; s[PITCH] = f.pitch; s[ROLL] = f.roll; s[VS] = f.vertical_speed; s[G] = f.g_force;
        s[AOA] = f.aoa; s[SIDESLIP] = f.sideslip; s[THROTTLE] = f.throttle;
        let ap = &f.autopilot;
        let bits = [f.on_ground, f.stalled, f.crashed, ap.on, ap.radar, ap.lnav, f.afcs.enabled, f.stabilator_auto];
        s[FLAGS] = bits.iter().enumerate().fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        s[CRASH_REASON] = f.crash_reason as u8 as f64;
        s[CRASH_CAUSE] = f.crash_cause as u8 as f64;
        s[CRASH_HIT] = f.crash_hit.map_or(f64::NAN, |h| h as f64);
        s[AILERON] = f.aileron; s[ELEVATOR] = f.elevator; s[RUDDER] = f.rudder; s[BRAKES] = f.brakes;
        s[FUEL] = f.fuel; s[MASS] = f.mass;
        s[WARNINGS] = (0..HWARN.len()).fold(0.0, |acc, i| if f.warnings[i] { acc + (1u32 << i) as f64 } else { acc });
        s[AP_ALTITUDE] = ap.altitude; s[AP_HEADING] = ap.heading; s[AP_SPEED] = ap.speed; s[AP_MODE] = ap.mode as u8 as f64;
        s[ROTOR_RPM] = f.rotor_rpm; s[COLLECTIVE] = f.collective; s[TORQUE] = f.torque; s[STABILATOR] = f.stabilator;
        s[VIBRATION] = f.vibration; s[THRUST] = f.thrust; s[POWER] = f.power; s[DOORS] = f.doors;
        s[PENDING_THROTTLE] = f.pending_throttle.unwrap_or(f64::NAN);
        s[LEVER_OUT] = self.lever_out;
        route::publish_nav(&mut s[NAV..NAV + route::nav_slot::LEN], f.nav(), route::current(&self.route_held, &f.route));
        s[NAV_HOVER] = f.afcs.nav_hover as u8 as f64;
        for (i, e) in f.engines.iter().enumerate() {
            let o = ENG + 5 * i;
            s[o] = e.n1; s[o + 1] = e.power; s[o + 2] = e.torque; s[o + 3] = e.fuel_flow; s[o + 4] = e.running as u8 as f64;
        }
        let (a, rest) = s[ASSIST..].split_at_mut(10);
        let s2 = &mut rest[ASSIST2 - ASSIST - 10..ASSIST2 - ASSIST - 8];
        a.fill(f64::NAN);
        s2.fill(f64::NAN);
        if let Some(x) = &f.assist {
            a[0] = x.on as u8 as f64; a[1] = x.phase as u8 as f64; a[2] = x.cue as u8 as f64; a[3] = x.prot as u8 as f64;
            if let Some(p) = &x.app {
                a[4] = p.stage as u8 as f64; a[5] = p.dist; a[6] = p.vert; a[7] = p.lateral; a[8] = p.glide; a[9] = p.water as u8 as f64;
                // (blocked: a key of the app object once the clearance check ran, assist.js `app.clearT`)
                s2[0] = p.t; s2[1] = if p.clear_t > 0.0 { p.blocked as u8 as f64 } else { f64::NAN };
            }
        }
        // ---- state v2
        let l = f.lights;
        s[LIGHTS] = [l.nav, l.strobe, l.beacon, l.landing, l.taxi].iter().enumerate()
            .fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        for (i, e) in f.engines.iter().enumerate() { s[ENG_CAUSE + i] = e.cause as u8 as f64; }
        let fi = &f.fail_info;
        s[FAIL_INFO..FAIL_INFO + 8].copy_from_slice(&[fi.fire_unhandled as u8 as f64, fi.fire_index as f64, fi.restartable as u8 as f64,
            fi.relighting as u8 as f64, fi.gear_alt as u8 as f64, fi.gear_alt_ok as u8 as f64, fi.apu_avail as u8 as f64, fi.glide_kt]);
        let fm = &f.failures;
        let r = &fm.random;
        s[RANDOM..RANDOM + 5].copy_from_slice(&[r.mode as u8 as f64, r.suspended as u8 as f64, r.source as u8 as f64, r.count as f64, r.elapsed]);
        for k in 0..6 {
            let o = &mut s[FAIL_ACTIVE + FAIL_N * k..FAIL_ACTIVE + FAIL_N * (k + 1)];
            match &fm.active[k] {
                None => o.fill(f64::NAN),
                Some(a) => o.copy_from_slice(&[a.index as f64, a.restartable as u8 as f64, a.cause as u8 as f64, a.delay, a.systems as f64,
                    a.which as u8 as f64, a.alternate as u8 as f64, a.mode as f64, a.random as u8 as f64]),
            }
        }
        s[TD_SNAP..TD_SNAP + 12].copy_from_slice(&f.emit_snap.td);
        s[CRASH_WARN] = f.emit_snap.crash_warn;
        route::publish_dyn(&mut s[ROUTE_DYN..ROUTE_DYN + route::DYN_LEN], f.route.as_deref());
        let ev = f.events.as_slice();
        self.n_events = ev.len();
        for (i, e) in ev.iter().enumerate() {
            let o = &mut self.events[i * 8..i * 8 + 8];
            o[0] = e.ev as u8 as f64;
            o[1] = e.code as f64;
            o[2..8].copy_from_slice(&e.a);
        }
    }
}

unsafe fn he<'a>(h: *mut HeHandle) -> &'a mut HeHandle { &mut *h }

/// Create a helicopter model (spec JSON UTF-8, rig contacts JSON or null/0, random-failure seed). Null when the spec
/// JSON is invalid.
/// # Safety
/// `p`/`n` and `cp`/`cn` readable (or null/0).
#[no_mangle]
pub unsafe extern "C" fn gk_he_new(p: *const u8, n: usize, cp: *const u8, cn: usize, seed: u32) -> *mut HeHandle {
    let spec = match str_arg(p, n).and_then(|s| json::parse(s).ok()) { Some(j) => j, None => return core::ptr::null_mut() };
    let contacts = str_arg(cp, cn).and_then(|s| json::parse(s).ok()).unwrap_or(Json::Null);
    let raw = Box::into_raw(Box::new(HeHandle {
        model: HelicopterModel::with_seed(spec, &contacts, seed),
        world: HostWorld { caps: WorldCaps::default(), present: false, ends: Vec::new(), span: [0.0; 2] },
        state: [0.0; he_slot::LEN],
        visual: [0.0; he_vis::LEN],
        events: [0.0; EVENT_CAP * 8],
        n_events: 0,
        lever_out: f64::NAN,
        route_held: None,
        route_mirror: [f64::NAN; route::mirror::LEN],
        route_ends: Vec::new(),
    }));
    he(raw).publish();
    raw
}

impl HeHandle {
    /// getVisualState() into the visual block (no side effects on the helicopter).
    fn publish_visual(&mut self) {
        use he_vis::*;
        let v = self.model.get_visual_state();
        let o = &mut self.visual;
        o[TIME] = v.time; o[AIRSPEED] = v.airspeed; o[MACH] = v.mach; o[ON_GROUND] = v.on_ground as u8 as f64; o[AOA] = v.aoa;
        o[AILERON] = v.aileron; o[ELEVATOR] = v.elevator; o[RUDDER] = v.rudder; o[WHEEL_SPEED] = v.wheel_speed;
        o[CANOPY] = v.canopy; o[STABILATOR] = v.stabilator; o[VIBRATION] = v.vibration;
        let l = v.lights;
        o[LIGHTS] = [l.nav, l.strobe, l.beacon, l.landing, l.taxi].iter().enumerate()
            .fold(0.0, |acc, (i, &b)| if b { acc + (1u32 << i) as f64 } else { acc });
        let ng = v.gear_compression.len().min(16);
        o[GEAR_COUNT] = ng as f64;
        o[GEAR_COMP..GEAR_COMP + ng].copy_from_slice(&v.gear_compression[..ng]);
        for i in 0..2 { o[ENG + 2 * i] = v.engine_n1[i]; o[ENG + 2 * i + 1] = v.engine_throttle[i]; }
        let r = &v.rotor;
        o[ROTOR..ROTOR + 10].copy_from_slice(&[r.rpm, r.collective, r.cyclic_x, r.cyclic_y, r.pedal, r.omega, r.tail_omega, r.coning,
            r.tilt_lon, r.tilt_lat]);
    }
}

/// getVisualState() into the visual block; returns its pointer (`he_vis` slots). Not a model call: no events.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_visual(h: *mut HeHandle) -> *const f64 { let x = he(h); x.publish_visual(); x.visual.as_ptr() }

/// failEngine(i, failed): `index` NaN = 'both' (engineAll), else the engine (the loader maps a non-integer to 0, as
/// JS; an out-of-range integer fails normalize: no failure, only the 'engine' warning event).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_fail_engine(h: *mut HeHandle, index: f64, failed: i32) {
    let hd = he(h);
    hd.model.events.clear();
    let i = if index.is_nan() { None } else if index >= 0.0 && index.fract() == 0.0 && index < 1e9 { Some(index as usize) } else { Some(usize::MAX) };
    hd.model.fail_engine(i, failed != 0);
    hd.publish();
}

/// # Safety
/// `h` from `gk_he_new`, not used afterwards.
#[no_mangle]
pub unsafe extern "C" fn gk_he_free(h: *mut HeHandle) { if !h.is_null() { drop(Box::from_raw(h)); } }

/// Same as `gk_fw_set_world`.
/// # Safety
/// Valid handle; `p`/`n` readable or null/0.
#[no_mangle]
pub unsafe extern "C" fn gk_he_set_world(h: *mut HeHandle, present: i32, caps: u32, p: *const u8, n: usize) {
    let w = &mut he(h).world;
    w.bind(present, caps);
    w.ends = match str_arg(p, n).and_then(|s| json::parse(s).ok()) { Some(j) => runway_ends_from_json(&j).0, None => Vec::new() };
}

/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_state_ptr(h: *mut HeHandle) -> *const f64 { he(h).state.as_ptr() }
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_events_ptr(h: *mut HeHandle) -> *const f64 { he(h).events.as_ptr() }
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_events_len(h: *mut HeHandle) -> usize { he(h).n_events }
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_events_dropped(h: *mut HeHandle) -> usize { he(h).model.events.dropped }

/// reset({ x, z, heading, altitude?, speed }): NaN = absent for each; x / z / heading / speed fall back to 0 in the
/// core (helicopter.js `|| 0`), altitude absent = on the ground.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_reset(h: *mut HeHandle, x: f64, z: f64, heading: f64, altitude: f64, speed: f64) {
    let hd = he(h);
    hd.model.events.clear();
    let start = HStart { x, z, heading, altitude: opt(altitude), speed };
    let present = hd.world.present;
    let w: Option<&mut dyn World> = if present { Some(&mut hd.world) } else { None };
    hd.model.reset(&start, w);
    hd.lever_out = f64::NAN;
    hd.publish();
}

/// model.setWeather(n) (helicopter.js): on = 0 → off; else the normalizeWeather() settings.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_set_weather(h: *mut HeHandle, on: i32, wind_from_deg: f64, wind_kt: f64, gust_kt: f64, turbulence: f64,
    oat_dev_c: f64, seed: f64, clouds: i32, clouds_seed: i32, clouds_share: f64, places: *const f64, n: usize) {
    let hd = he(h);
    hd.model.events.clear();
    hd.model.set_weather(if on != 0 {
        Some(gokyuzu_fdm::weather::WeatherCfg::normalized(wind_from_deg, wind_kt, gust_kt, turbulence, oat_dev_c, seed))
    } else { None }, clouds_from(clouds, clouds_seed, clouds_share, places, n));
    hd.publish();
}

/// One frame (120 Hz sub-steps inside). The lever the model writes back (`input.throttle`) is published in LEVER_OUT
/// and returned.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_step(h: *mut HeHandle, dt: f64, pitch: f64, roll: f64, yaw: f64, throttle: f64, brake: f64) -> f64 {
    let hd = he(h);
    hd.model.events.clear();
    let mut input = HInput { pitch, roll, yaw, throttle, brake };
    let present = hd.world.present;
    let w: Option<&mut dyn World> = if present { Some(&mut hd.world) } else { None };
    hd.model.step(dt, &mut input, w);
    hd.lever_out = input.throttle;
    hd.publish();
    input.throttle
}

/// command(action) for HE actions ['nav', 'autopilot', 'lights', 'canopy', 'sas', 'afcs', 'stabilator', 'emergency',
/// 'fireHandle']; other codes = an unknown action. Returns -1 / 0 / 1 (undefined / false / true).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_command(h: *mut HeHandle, action: u32) -> i32 {
    const A: [HAction; 10] = [HAction::Nav, HAction::Autopilot, HAction::Lights, HAction::Canopy, HAction::Sas, HAction::Afcs,
        HAction::Stabilator, HAction::Emergency, HAction::FireHandle, HAction::UnlimitedFuel];
    let hd = he(h);
    hd.model.events.clear();
    let r = hd.model.command(A.get(action as usize).copied().unwrap_or(HAction::Other)) as i32;
    hd.publish();
    r
}

/// failures.inject (same arguments as `gk_fw_inject`).
/// # Safety
/// Valid handle; string args readable or null/0.
#[no_mangle]
pub unsafe extern "C" fn gk_he_inject(
    h: *mut HeHandle, kind: u32, index: f64, restartable: f64, cause: u32, delay: f64, alternate: f64, random: i32,
    systems_p: *const u8, systems_n: usize, which_p: *const u8, which_n: usize, mode_p: *const u8, mode_n: usize,
) -> i32 {
    let k: Kind = match KINDS.get(kind as usize) { Some(&k) => k, None => return 0 };
    const C: [FailCause; 6] = [FailCause::None, FailCause::Failure, FailCause::Flameout, FailCause::Fire, FailCause::Shutdown, FailCause::Other];
    let input = FailInput {
        index: opt(index).filter(|x| x.fract() == 0.0 && x.is_finite()),
        restartable: opt_b(restartable),
        cause: match C.get(cause as usize) { Some(FailCause::None) | None => None, Some(&c) => Some(c) },
        delay: opt(delay),
        systems: str_arg(systems_p, systems_n),
        which: str_arg(which_p, which_n),
        alternate: opt_b(alternate),
        mode: str_arg(mode_p, mode_n),
        random: random != 0,
    };
    let hd = he(h);
    hd.model.events.clear();
    let r = hd.model.failures_inject(k, &input) as i32;
    hd.publish();
    r
}

/// failures.clear(kind) (kind ≥ 6 → all).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_clear(h: *mut HeHandle, kind: u32) {
    let hd = he(h);
    hd.model.events.clear();
    hd.model.failures_clear(KINDS.get(kind as usize).copied());
    hd.publish();
}

/// setMass(kg).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_set_mass(h: *mut HeHandle, kg: f64) {
    let hd = he(h);
    hd.model.events.clear();
    hd.model.set_mass(kg);
    hd.publish();
}

/// `pendingThrottle = null` (input.js adopted the lever sync request).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_clear_pending_throttle(h: *mut HeHandle) { let hd = he(h); hd.model.events.clear(); hd.model.pending_throttle = None; hd.publish(); }

/// Active failures bit mask (bit k = Kind k).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_failures_active(h: *mut HeHandle) -> u32 {
    let fm = &he(h).model.failures;
    (0..6).fold(0, |m, k| if fm.active[k].is_some() { m | (1 << k) } else { m })
}

/// `failures.random` of a helicopter: same as `gk_fw_random_get` / `_set` / `_seed` / `_host`.
/// # Safety
/// Valid handle; `out` writable for 5 f64.
#[no_mangle]
pub unsafe extern "C" fn gk_he_random_get(h: *mut HeHandle, out: *mut f64) {
    let r = &he(h).model.failures.random;
    let v = [r.mode as u8 as f64, r.suspended as u8 as f64, r.source as u8 as f64, r.count as f64, r.elapsed];
    core::ptr::copy_nonoverlapping(v.as_ptr(), out, 5);
}
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_random_set(h: *mut HeHandle, mode: i32, suspended: i32, source: i32) {
    use gokyuzu_fdm::failures::{Mode, Source};
    let r = &mut he(h).model.failures.random;
    match mode { 0 => r.mode = Mode::Off, 1 => r.mode = Mode::Rare, 2 => r.mode = Mode::Realistic, _ => {} }
    if suspended >= 0 { r.suspended = suspended != 0; }
    match source { 0 => r.source = Source::Auto, 1 => r.source = Source::Manual, _ => {} }
    he(h).publish();
}
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_random_seed(h: *mut HeHandle, seed: u32) { he(h).model.failures.random.seed(seed); he(h).publish(); }
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_random_host(h: *mut HeHandle, present: i32, mode: i32, hold: i32) {
    use gokyuzu_fdm::failures::Mode;
    let m = match mode { 1 => Mode::Rare, 2 => Mode::Realistic, _ => Mode::Off };
    he(h).model.failures.random.host = if present != 0 { Some((m, hold != 0)) } else { None };
}

// ---------------------------------------------------------------------------------------------------------------------
// assist layer (src/flight/assist.js: model.setAssist / assist.requestApproach / assist.cancelApproach)

/// setAssist(on): creates the layer on first use; returns 1 when the layer exists (also after setAssist(false)).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_set_assist(h: *mut FwHandle, on: i32) -> i32 {
    let hd = fw(h);
    hd.model.events.clear();
    let r = hd.model.set_assist(on != 0) as i32;
    hd.publish();
    r
}
/// model.setWeather(cfg) (src/flight/weather.js): on = 0 → off (None); the fields are normalizeWeather's (the host
/// normalizes; the core repeats the clamps so a raw call cannot break it).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_set_weather(h: *mut FwHandle, on: i32, wind_from_deg: f64, wind_kt: f64, gust_kt: f64, turbulence: f64,
    oat_dev_c: f64, seed: f64, clouds: i32, clouds_seed: i32, clouds_share: f64, places: *const f64, n: usize) {
    let hd = fw(h);
    hd.model.events.clear();
    hd.model.set_weather(if on != 0 {
        Some(gokyuzu_fdm::weather::WeatherCfg::normalized(wind_from_deg, wind_kt, gust_kt, turbulence, oat_dev_c, seed))
    } else { None }, clouds_from(clouds, clouds_seed, clouds_share, places, n));
    hd.publish();
}
/// The clouds of a weather (weather.js `clouds`): kind 0 = none, else CLOUD_KINDS' number from 1; `places` = n numbers, x z r y of each place kept clear.
/// # Safety
/// `places` holds n numbers (null for none).
unsafe fn clouds_from(kind: i32, seed: i32, share: f64, places: *const f64, n: usize) -> Option<gokyuzu_fdm::weather::CloudsCfg> {
    let d = if places.is_null() || n == 0 { &[][..] } else { core::slice::from_raw_parts(places, n) };
    gokyuzu_fdm::weather::CloudsCfg::new(kind, seed, share, gokyuzu_fdm::weather::CloudsCfg::places(d))
}
/// assist.requestApproach(world, want) (world = the bound world; want: n runway end ids at p, none = 0, 0). 1 = an approach started.
/// # Safety
/// Valid handle; p: n values, or n = 0.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_assist_request_approach(h: *mut FwHandle, p: *const f64, n: usize) -> i32 {
    let want = if p.is_null() || n == 0 { &[][..] } else { core::slice::from_raw_parts(p, n) };
    let hd = fw(h);
    hd.model.events.clear();
    let present = hd.world.present;
    let w: Option<&mut dyn World> = if present { Some(&mut hd.world) } else { None };
    let r = hd.model.assist_request_approach(w, want) as i32;
    hd.publish();
    r
}
/// assist.cancelApproach(silent).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_assist_cancel_approach(h: *mut FwHandle, silent: i32) {
    let hd = fw(h);
    hd.model.events.clear();
    hd.model.assist_cancel_approach(silent != 0);
    hd.publish();
}
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_set_assist(h: *mut HeHandle, on: i32) -> i32 {
    let hd = he(h);
    hd.model.events.clear();
    let r = hd.model.set_assist(on != 0) as i32;
    hd.publish();
    r
}
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_assist_request_approach(h: *mut HeHandle) -> i32 {
    let hd = he(h);
    hd.model.events.clear();
    let r = hd.model.assist_request_approach() as i32;
    hd.publish();
    r
}
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_he_assist_cancel_approach(h: *mut HeHandle, silent: i32) {
    let hd = he(h);
    hd.model.events.clear();
    hd.model.assist_cancel_approach(silent != 0);
    hd.publish();
}

/// `pendingThrottle = null` (input.js adopted the lever sync request).
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_clear_pending_throttle(h: *mut FwHandle) { let hd = fw(h); hd.model.events.clear(); hd.model.pending_throttle = None; hd.publish(); }

// ---------------------------------------------------------------------------------------------------------------------
// route / LNAV (src/nav: route.js edits, model.setRoute / engageNav), see route.rs

/// Restrict the gear-down search by name even if a separately surveyed object
/// was loaded for NAV. Return whether either route still uses this object key.
/// # Safety
/// Valid handle.
#[no_mangle]
pub unsafe extern "C" fn gk_fw_route_search(h: *mut FwHandle, key: u32, slot: i32) -> i32 {
    let hd = fw(h);
    let mut found = false;
    for route in [&mut hd.model.route, &mut hd.route_held].into_iter().flatten() {
        if let Some(a) = &mut route.approach {
            if hd.end_keys.get(a.rw.id as usize).copied().unwrap_or(a.rw.id) == key {
                a.search_id = (slot >= 0 && slot as u32 != a.rw.id).then_some(slot as u32);
                found = true;
            }
        }
    }
    found as i32
}

route_exports!(gk_fw_route_new, gk_fw_set_route, gk_fw_route_call, gk_fw_route_mirror_ptr, gk_fw_route_mirror, gk_fw_engage_nav, gk_fw_route_runways, gk_fw_route_load, FwHandle, fw, refresh_diversion);
route_exports!(gk_he_route_new, gk_he_set_route, gk_he_route_call, gk_he_route_mirror_ptr, gk_he_route_mirror, gk_he_engage_nav, gk_he_route_runways, gk_he_route_load, HeHandle, he);
