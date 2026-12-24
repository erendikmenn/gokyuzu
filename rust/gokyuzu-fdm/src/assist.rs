//! src/flight/assist.js: assisted flight ("Destekli uçuş"), the beginner layer on top of the flight models.
//!
//! The layer lives in the model (`FixedWing::assist`, `HelicopterModel::assist`: `None` until `set_assist(true)`, like
//! the JS `this.assist = null`). Hooks, as in the JS: FixedWing::step (input filter), the autopilot update (the assisted
//! law when the autopilot is off, every sub-step), reset(); HelicopterModel::step (input filter), reset(). With the
//! layer off (or never created) every hook is skipped.
//!
//! Strings of the JS become enums / numbers: phase, cue, prot, the approach stage, the 'assist' event types
//! ([`AssistEv`], payload in events.rs). Runway ends are copies of the world's [`RunwayEnd`] (their `id` is the host's
//! key to the name). `requestApproach(world = this.world)`: the Rust call takes the world explicitly (a model cannot keep
//! the borrowed world of the last step); the host passes the one it steps with.
//!
//! The layer's own state is moved out of the model for the duration of a hook (`Option::take`, no allocation) so that
//! the JS `this.m` reads and writes become plain `&mut` model access.
use crate::autopilot::{approach_geometry, find_approach, ApPhase, ApReason, Geo, RunwayEnd};
use crate::events::{AssistEv, Ev, Warn};
use crate::fixedwing::{Action, FixedWing, Input, Law, W};
use crate::helicopter::{obstacle_height, HAction, HInput, HelicopterModel};
use crate::heli_afcs::{hold_blend_at, HMode};
use crate::js::{is_finite, nn, or, truthy};
use crate::jsmath as m;
use crate::util::{clamp, lerp, move_toward, smoothstep, wrap_pi, DEG, G0, KT, PI};
use crate::world::{ground_at, is_water, on_runway_or};

/// `m.tailStrikeDeg ?? 12`: FixedWing stores NaN when `tail` has no `strikeDeg` (JS undefined).
#[inline]
fn tail_strike_or_12(d: f64) -> f64 { if d != d { 12.0 } else { d } }

const AIM: f64 = 300.0;

/// İstanbul Havalimanı's backup runways ("yedek pist"): never an assisted approach target.
pub const BACKUP_RUNWAYS: [&str; 4] = ["LTFM 16L", "LTFM 34R", "LTFM 17R", "LTFM 35L"];

#[inline] fn min3(a: f64, b2: f64, c: f64) -> f64 { m::min2(m::min2(a, b2), c) }
#[inline] fn max3(a: f64, b2: f64, c: f64) -> f64 { m::max2(m::max2(a, b2), c) }

/// Tunables per category (degrees, knots, metres, seconds).
#[derive(Clone, Copy, Debug)]
pub struct FwTune {
    pub bank: f64, pub bank_app: f64, pub pitch_up: f64, pub pitch_down: f64, pub g_max: f64, pub g_min: f64, pub gdot: f64,
    pub p_rate: f64, pub climb: f64, pub climb_pitch: f64, pub n_max: f64, pub n_min: f64, pub safe_agl: f64, pub gate: f64,
    pub pull: f64, pub sink_min: f64, pub sink_max: f64, pub retard: f64, pub min_runway: f64, pub app_kt: f64, pub down: f64, pub down_high: f64, pub kth: f64,
    pub kq: f64, pub rud: f64,
    /// without engines (assist.js, above GLIDE)
    pub glide: f64, pub glide_g: f64, pub slack: f64, pub slow_l: f64, pub glide_deg: f64, pub gear_k: f64, pub gear_h: f64,
    pub aim_g: f64, pub pull_a: f64, pub stop_len: f64,
}

pub const AIRLINER: FwTune = FwTune {
    bank: 35.0, bank_app: 25.0, pitch_up: 18.0, pitch_down: -10.0, g_max: 12.0, g_min: -8.0, gdot: 4.0, p_rate: 12.0, climb: 6.0,
    climb_pitch: 12.0, n_max: 1.8, n_min: 0.3, safe_agl: 450.0, gate: 7000.0, pull: 6.0, sink_min: 0.75, sink_max: 6.0, retard: 6.0,
    min_runway: 1600.0, app_kt: 210.0, down: 8.0, down_high: 15.0, kth: 0.10, kq: 0.10, rud: 0.4,
    glide: 1.3, glide_g: 1.17, slack: 6.0, slow_l: 8000.0, glide_deg: 3.8, gear_k: 1.25, gear_h: 350.0, aim_g: 700.0, pull_a: 2.0,
    stop_len: 2900.0,
};
pub const FIGHTER: FwTune = FwTune {
    bank: 35.0, bank_app: 30.0, pitch_up: 25.0, pitch_down: -15.0, g_max: 20.0, g_min: -12.0, gdot: 8.0, p_rate: 50.0, climb: 10.0,
    climb_pitch: 14.0, n_max: 4.0, n_min: -0.5, safe_agl: 450.0, gate: 5500.0, pull: 10.0, sink_min: 1.2, sink_max: 8.0, retard: 4.0,
    min_runway: 1400.0, app_kt: 250.0, down: 15.0, down_high: 25.0, kth: 0.06, kq: 0.05, rud: 0.12,
    glide: 1.8, glide_g: 1.5, slack: 16.0, slow_l: 4000.0, glide_deg: 6.6, gear_k: 1.7, gear_h: 300.0, aim_g: 300.0, pull_a: 5.0,
    stop_len: 2400.0,
};

/// `GLIDE[spec.id]`: [glide, glideG, gearK, glideDeg] of the aircraft that differ from their category.
fn glide_own(id: Option<&str>) -> Option<[f64; 4]> {
    match id { Some("nf5") => Some([1.4, 1.4, 1.7, 7.0]), Some("f4") => Some([1.65, 1.55, 2.3, 6.6]), Some("b737") => Some([1.3, 1.17, 1.33, 3.65]), _ => None }
}

/// An arc's angle, 0 … 2π (all but a full circle is none at all: the end of a turn).
fn arc(v: f64) -> f64 {
    let mut v = m::fmod(v, 2.0 * PI);
    if v < 0.0 { v += 2.0 * PI; }
    if v > 2.0 * PI - 0.03 { 0.0 } else { v }
}

// ------------------------------------------------------------------------------------------------ runway choice
/// No runway is taken for the mission's sake with more wind than this from behind.
const TAILWIND: f64 = 10.0 * KT;
/// Far beside the final (m: from there on, wholly from FAR_FULL on) the way leads to a point FAR_AIM m before the gate first (assist.js FAR).
const FAR: f64 = 16000.0;
const FAR_FULL: f64 = 21000.0;
const FAR_AIM: f64 = 16000.0;
/// An approach to a mission's own field (assist.js OWN): m from the threshold up to which the height comes down as on any other; m of the
/// way ahead whose hills count (not beyond the field); m/s of climb over them (fighter, airliner); m abeam of the runway from which it is not yet near enough for the gear;
/// the last m of the way in, whose hills are known (final_clear).
const OWN_NEAR: f64 = 12000.0;
const OWN_LOOK: f64 = 12000.0;
const OWN_CLIMB: (f64, f64) = (20.0, 9.0);
const OWN_BESIDE: f64 = 12000.0;
const OWN_FINAL: f64 = 10000.0;
/// `HIGH`: too high to come down on the way in.
const HIGH_FROM: f64 = 200.0;
const HIGH_NEAR: f64 = 7000.0;
const HIGH_FAR: f64 = 9000.0;
/// `landingEnds` membership: a landing end, not a backup runway, long enough.
#[inline]
pub fn is_landing_end(e: &RunwayEnd, min_length: f64) -> bool {
    // `if (!e.landing || BACKUP_RUNWAYS.has(e.name) || e.backup) continue` (runwayEnds never sets e.backup)
    if !e.landing || e.backup { return false; }
    !(e.length - or(e.displaced, 0.0) < min_length)
}

/// `finalClear(world, e, from = 10000)`: no hill in the end's own glide path on the last `from` m; true without a ground.
pub fn final_clear(w: W, e: &RunwayEnd, from: f64) -> bool {
    let Some(ww) = w.as_mut() else { return true; };
    if !ww.caps().ground { return true; }
    let mut d = 1000.0;
    while d <= from {
        if e.elevation + (d + AIM) * e.gs_tan - ww.ground_height(e.x - e.dx * d, e.z - e.dz * d) < 15.0 { return false; }
        d += 250.0;
    }
    true
}

/// `runwayUnder(runways, x, z, psi)`: index of the runway end the point lies on, pointing within 35° of psi.
pub fn runway_under(ends: &[RunwayEnd], x: f64, z: f64, psi: f64) -> Option<usize> {
    let mut best = None; let mut best_lat = f64::INFINITY;
    for (i, e) in ends.iter().enumerate() {
        let (vx, vz) = (x - e.px, z - e.pz);
        let along = vx * e.dx + vz * e.dz; let lat = vx * -e.dz + vz * e.dx;
        if along < -60.0 || along > e.length + 60.0 || m::abs(lat) > e.width / 2.0 + 20.0 { continue; }
        if m::abs(wrap_pi(psi - e.course)) > 35.0 * DEG { continue; }
        if m::abs(lat) < best_lat { best_lat = m::abs(lat); best = Some(i); }
    }
    best
}

/// `pickRunway(runways, x, z, psi, { gate, minLength, world, want, wind })` over the world's own ends: the end for "İnişe geç".
pub fn pick_runway(w: W, x: f64, z: f64, psi: f64, gate: f64, min_length: f64, want: &[f64], wind: Option<(f64, f64)>) -> Option<RunwayEnd> {
    let ends = w.as_ref()?.runway_ends(); let n = ends.len();
    if !ends.iter().any(|e| is_landing_end(e, min_length)) { return None; }
    let on_final = find_approach(ends, x, z, psi, gate + 6000.0, None).map(|i| ends[i]).filter(|e| is_landing_end(e, min_length));
    let cost = |e: &RunwayEnd| {
        let (gx, gz) = (e.x - e.dx * gate, e.z - e.dz * gate);
        let d = m::hypot2(gx - x, gz - z);
        let brg = m::atan2(gx - x, -(gz - z));
        let (turn1, turn2) = (m::abs(wrap_pi(brg - psi)), m::abs(wrap_pi(e.course - brg)));
        d + ((turn1 + turn2) / (45.0 * DEG)) * 1000.0
    };
    let mut best = None; let mut best_cost = f64::INFINITY;
    // `want`: ids of the ends a mission's step asks for, tried first in the same way
    if !want.is_empty() {
        let behind = |e: &RunwayEnd| wind.map_or(false, |(wx, wz)| wx * e.dx + wz * e.dz > TAILWIND);
        if let Some(e) = on_final { if want.iter().any(|&i| i == e.id as f64) && !behind(&e) && final_clear(w, &e, 10000.0) { return Some(e); } }
        for &i in want {
            let e = match w.as_ref()?.runway_ends().iter().find(|q| q.id as f64 == i) { Some(q) if is_landing_end(q, min_length) => *q, _ => continue };
            let k = cost(&e);
            if k < best_cost && !behind(&e) && final_clear(w, &e, 10000.0) { best_cost = k; best = Some(e); }
        }
        if best.is_some() { return best; }
    }
    if let Some(e) = on_final { if final_clear(w, &e, 10000.0) { return Some(e); } }
    for i in 0..n {
        let e = w.as_ref()?.runway_ends()[i];
        if !is_landing_end(&e, min_length) { continue; }
        let k = cost(&e);
        if k < best_cost && final_clear(w, &e, 10000.0) { best_cost = k; best = Some(e); }
    }
    best
}

/// `topAt(world, x, z)`: the ground or the roof at a point, whichever is higher; never below the sea.
fn top_at(w: W, x: f64, z: f64) -> f64 {
    let mut top = 0.0;
    let Some(ww) = w.as_mut() else { return top; };
    let caps = ww.caps();
    let g = if caps.ground { ww.ground_height(x, z) } else { 0.0 };
    let o = if caps.obstacle_height { ww.obstacle_height(x, z) } else { 0.0 };
    if g > top { top = g; }
    if o > top { top = o; }
    top
}

/// `_tooMuch`: metres of height more than the way in still takes away (the turn back included when it flies out).
fn too_much(c: &FwTune, a: &FwApp, y: f64, g: &Geo, r: f64, gsp: f64, gate_min: f64) -> f64 {
    if a.stage == Stage::Final { return y - g.gs_alt - 4.0 * g.along / gsp + 150.0; }
    let way = m::max2(0.0, g.along + (if a.stage == Stage::Out { 2.5 * r } else { 0.55 * m::abs(g.lateral) }) - gate_min); let t = 0.9 * way / gsp; let low = 750.0 / c.down;
    y - a.rw.elevation - (a.gate_dist + AIM) * a.rw.gs_tan - m::max2(if t < low { t * c.down } else { 750.0 + (t - low) * c.down_high }, way * a.rw.gs_tan)
}

/// `_trackAt(lateral, R, along)`: the track to fly beside the final: in onto it, or outbound two radii to the side a.side; FAR away, both to a point before the gate.
fn track_at(a: &FwApp, lateral: f64, r: f64, along: f64) -> f64 {
    let l = m::abs(lateral);
    if l > FAR {
        let way = m::atan2(l, along - a.gate_dist - FAR_AIM); let out = truthy(a.side);
        let near = if out { PI - (60.0 * DEG) * (2.0 / PI) * m::atan(l / r - 2.0) } else { (60.0 * DEG) * (2.0 / PI) * m::atan((2.0 * l) / r) };
        return a.rw.course - m::sign(lateral) * (near + (if out { way - near } else { m::max2(0.0, way - near) }) * m::min2(1.0, (l - FAR) / (FAR_FULL - FAR)));
    }
    if !truthy(a.side) { a.rw.course - (60.0 * DEG) * (2.0 / PI) * m::atan((2.0 * lateral) / r) }
    else { a.rw.course + PI + (60.0 * DEG) * (2.0 / PI) * m::atan((lateral - a.side * 2.0 * r) / r) }
}

/// `_topAhead(world, track, R, lim, far)`: the highest ground or roof on the next `far` metres of the way as it is going to be flown, on five lines 45 m apart.
fn top_ahead(w: W, md: &FixedWing, a: &FwApp, track: f64, r: f64, lim: f64, far: f64) -> f64 {
    let rw = &a.rw; let v = m::max2(md.ad.v, 30.0); let (side, step) = (45.0, 50.0); let roll = m::min2(1.0, 0.8 * step / v);
    let (mut x, mut z, mut k, mut phi, mut top) = (md.pos.x, md.pos.z, track, md.ad.phi, 0.0);
    let mut i = 0;
    while i as f64 * step <= far {
        let (sx, sz) = (m::sin(k), -m::cos(k));
        let mut e = if i % 2 != 0 { -side } else { -2.0 * side };
        while e <= 2.0 * side { top = m::max2(top, top_at(w, x - sz * e, z + sx * e)); e += 2.0 * side; }
        let mut err = wrap_pi(track_at(a, (x - rw.x) * -rw.dz + (z - rw.z) * rw.dx, r, a.along - (x - md.pos.x) * rw.dx - (z - md.pos.z) * rw.dz) - k);
        if truthy(a.round) && m::abs(err) > 90.0 * DEG && m::sign(err) != a.round { err = a.round * (2.0 * PI - m::abs(err)); }
        phi += (clamp(err * 2.0, -lim, lim) - phi) * roll;
        k += G0 * m::tan(phi) / (v * v) * step;
        x += sx * step; z += sz * step; i += 1;
    }
    top
}

/// The path (rad) that leads over the ground and the roofs of the next 20 s straight on, 60 m above them (the gear down: no more than it is high now, it may be landing).
fn path_over(w: W, md: &FixedWing) -> f64 {
    if w.is_none() { return 0.0; }
    let (p, v) = (md.pos, md.velocity); let gs = m::max2(m::hypot2(v.x, v.z), 30.0); let h = if md.sys.gear_handle_down { clamp(md.agl, 0.0, 60.0) } else { 60.0 };
    let mut up = 0.0;
    for k in 1..=20 { let s = k as f64; up = m::max2(up, m::atan2(top_at(w, p.x + v.x * s, p.z + v.z * s) + m::min2(10.0 * s, h) - p.y, gs * s)); }
    up
}

/// The autopilot is on its way down to (or at) a height that is 40 m above all that stands on the next 20 s: the warning is about the way down, which ends there.
fn levels_off(w: W, md: &FixedWing) -> bool {
    let (p, v, alt) = (md.pos, md.velocity, md.autopilot.altitude);
    if w.is_none() || p.y < alt - 10.0 { return false; }
    for k in 0..=20 { let s = k as f64; if top_at(w, p.x + v.x * s, p.z + v.z * s) + 40.0 > alt { return false; } }
    true
}

fn has_runways(w: &Option<&mut dyn crate::world::World>) -> bool { matches!(w, Some(ww) if ww.caps().runways) }

// ------------------------------------------------------------------------------------------------ public enums
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase { Ground = 0, Takeoff, Initial, Flight, Rollout, Lift, Hover }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cue { None = 0, Thr, Rotate, GearUp, Approach, Lift }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Prot { None = 0, Stall, Overspeed, PullUp, Terrain, Sink, Bank, Pitch }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stage { Gate = 0, In, Out, Final, Rollout, Slow, Descend, Water, Blocked }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Via { Button = 0, Gear, Lever }

pub const PHASE_NAMES: [&str; 7] = ["ground", "takeoff", "initial", "flight", "rollout", "lift", "hover"];
pub const CUE_NAMES: [&str; 6] = ["", "thr", "rotate", "gearUp", "approach", "lift"];
pub const PROT_NAMES: [&str; 8] = ["", "stall", "overspeed", "pullUp", "terrain", "sink", "bank", "pitch"];
pub const STAGE_NAMES: [&str; 9] = ["gate", "in", "out", "final", "rollout", "slow", "descend", "water", "blocked"];

// ================================================================================================ fixed wing
/// The assisted approach (`this.app`). Fields undefined until the first approach frame are NaN / 0 / false.
#[derive(Clone, Copy, Debug)]
pub struct FwApp {
    /// own: the runway is one a mission's step asked for (OWN_*)
    pub own: bool,
    pub rw: RunwayEnd, pub via: Via, pub stage: Stage, pub gate_dist: f64, pub g_t: f64, pub phi_t: f64, pub track_cmd: f64,
    pub look_t: f64, pub top: f64, pub round: f64, pub trk0: f64, pub bank_t: f64,
    pub along: f64, pub lateral: f64, pub far: bool, pub dist: f64, pub vert: f64, pub dir: f64, pub glide: f64, pub cfg_t: f64, pub sb: bool,
    pub gear_set: bool, pub geared: bool, pub pow_t: f64, pub t: f64,
    /// undefined → false / 0 / NaN until written
    pub go_around: bool, pub high: bool, pub side: f64, pub cue_roll: f64, pub cue_pitch: f64, pub gs_alt: f64,
    /// engines out
    pub l: f64, pub final_d: f64, pub plan_t: f64, pub ahead: bool, pub way: f64, pub need: f64, pub spare: f64, pub turn: f64,
    pub weave: f64, pub swing: f64, pub swung: bool, pub gear_alt: bool, pub gear_t: f64, pub gear_pos: f64,
}

/// Auto thrust (`this.at`).
#[derive(Clone, Copy, Debug, Default)]
pub struct AutoThrust { pub on: bool, pub tgt: f64, pub i: f64, pub rate: f64, pub prev: f64, pub lever0: f64, pub bias: f64 }

/// Spec numbers the layer reads (JS `??` defaults applied where the JS applies them at the read).
#[derive(Clone, Debug)]
struct FwAssistSpec {
    vmo: Option<f64>, mmo: Option<f64>, vle: Option<f64>, alpha_limit: Option<f64>, landing_flap_index: Option<f64>, own: Option<[f64; 4]>,
    /// flapDetents[i].vfe
    vfe: alloc::vec::Vec<Option<f64>>,
}

#[derive(Clone, Debug)]
pub struct FwAssist {
    pub fighter: bool,
    pub c: FwTune,
    pub kg: f64, pub to_power: f64, pub rot_pitch: f64,
    pub on: bool,
    pub out: Input,
    pub app: Option<FwApp>,
    pub at: AutoThrust,
    pub geo: Geo,
    pub phase: Phase, pub cue: Cue, pub prot: Prot, pub prot_t: f64,
    pub g_ref: f64, pub g_t: f64, pub g_floor: f64, pub g_ceil: f64, pub rel_p: f64, pub g_slew: f64,
    /// HOLD = None
    pub phi_ref: Option<f64>, pub phi_t: f64, pub rel_r: f64, pub bank_max: f64, pub th_max: f64,
    pub n_alpha: f64, pub retard: bool, pub power: Option<f64>,
    pub air_t: f64, pub gnd_t: f64, pub climbout: bool, pub theta0: f64,
    pub to_set: bool, pub power_set: bool, pub over_set: bool, pub pull_set: bool, pub rot_auto: bool,
    pub rw: Option<RunwayEnd>, pub rw_t: f64, pub rud_i: f64, pub sat_t: f64, pub cut_back: bool, pub cut_t: f64, pub parked: bool, pub ap_up: f64, pub pull_t: f64, pub pull_g: f64, pub pull_keep: f64, pub hands_t: f64, pub rise: f64, pub last_lever: f64, pub law_t: f64, pub idle_set: bool, pub touch_t: f64,
    pub gear_cue_t: f64, pub landed_app: bool, pub manual_app: bool,
    /// engines out
    pub dead: bool, pub v_prev: f64, pub v_dot: f64, pub g_fast: f64, pub g_slow: f64, pub v_glide: f64, pub dead_t: f64, pub h_speed: f64,
    /// the heading to the free water (NaN: none), and how long the player has steered since
    pub sea_psi: f64, pub sea_t: f64,
    pub fit_d: f64, pub fit_s: f64, pub g_clean: f64, pub g_gear: f64, pub g_way: f64, pub gear_seen: bool, pub turn1: f64, pub arcs: f64,
    /// undefined until the first flight frame (NaN: every comparison false, like undefined)
    pub rel_delay_p: f64, pub rel_delay_r: f64, pub level_rate: f64,
    /// `this.lastRoll || 0`
    pub last_roll: f64,
    spec: FwAssistSpec,
}

impl FwAssist {
    pub fn new(m: &FixedWing) -> FwAssist {
        let fighter = m.fighter;
        let sj = &m.spec_json;
        let limits = sj.get("limits");
        let kg = match sj.get("autopilot").f("Kgamma") { Some(v) => v, None => if fighter { 1.2 } else { 0.8 } };
        let to_power = if fighter { nn(sj.f("abDetent"), 0.9) } else { 0.9 };
        let rot_pitch = m::min2(if fighter { 11.0 } else { 10.0 }, tail_strike_or_12(m.tail_strike_deg) - 2.5);
        let spec = FwAssistSpec {
            vmo: limits.f("vmo"), mmo: limits.f("mmo"), vle: limits.f("vle"), alpha_limit: sj.get("fcs").f("alphaLimit"),
            landing_flap_index: sj.f("landingFlapIndex"), own: glide_own(sj.s("id")),
            vfe: sj.get("flapDetents").as_arr().iter().map(|d| d.f("vfe")).collect(),
        };
        let mut a = FwAssist {
            fighter, c: if fighter { FIGHTER } else { AIRLINER }, kg, to_power, rot_pitch, on: false,
            out: Input::default(), app: None, at: AutoThrust { on: false, tgt: 0.0, i: 0.0, rate: 0.0, prev: -1.0, lever0: 0.0, bias: 0.0 },
            geo: Geo::default(), phase: Phase::Ground, cue: Cue::None, prot: Prot::None, prot_t: 0.0,
            g_ref: 0.0, g_t: 0.0, g_floor: f64::NEG_INFINITY, g_ceil: f64::INFINITY, rel_p: 9.0, g_slew: DEG, phi_ref: None, phi_t: 0.0,
            rel_r: 9.0, bank_max: 0.0, th_max: 0.0, n_alpha: 9.0, retard: false, power: None, air_t: 0.0, gnd_t: 0.0, climbout: false,
            theta0: 0.0, to_set: false, power_set: false, over_set: false, pull_set: false, rot_auto: false, rw: None, rw_t: 0.0, rud_i: 0.0, sat_t: 0.0, cut_back: false, cut_t: 0.0, parked: false, ap_up: 0.0, pull_t: 0.0, pull_g: 0.0, pull_keep: 0.0, hands_t: 9.0, rise: 0.0,
            last_lever: 0.0, law_t: -1.0, idle_set: false, touch_t: 0.0, gear_cue_t: 0.0, landed_app: false, manual_app: false,
            dead: false, v_prev: -1.0, v_dot: 0.0, g_fast: 0.0, g_slow: 0.0, v_glide: 0.0, dead_t: 0.0, h_speed: 0.0, sea_psi: f64::NAN, sea_t: 0.0, fit_d: 0.0, fit_s: 0.0,
            g_clean: 0.0, g_gear: 0.0, g_way: 0.0, gear_seen: false, turn1: 0.0, arcs: 0.0,
            rel_delay_p: f64::NAN, rel_delay_r: f64::NAN, level_rate: f64::NAN, last_roll: 0.0, spec,
        };
        a.reset(m);
        a
    }

    fn emit(m: &mut FixedWing, t: AssistEv, a: &[f64]) { m.emit(Ev::Assist, t as u16, a); }

    pub fn set_enabled(&mut self, m: &mut FixedWing, on: bool) {
        if on == self.on { return; }
        self.on = on;
        if !on { self.cancel_approach(m, true); self.at.on = false; self.cue = Cue::None; self.prot = Prot::None; }
        else if !(m.wow || m.on_ground) {
            self.phase = if m.fcs.blend > 0.95 { Phase::Flight } else { Phase::Initial }; self.climbout = false; self.theta0 = m.ad.theta;
        }
        self.law_t = -1.0;
    }

    pub fn reset(&mut self, m: &FixedWing) {
        self.phase = Phase::Ground;
        self.cue = Cue::None; self.prot = Prot::None; self.prot_t = 0.0;
        self.g_ref = 0.0; self.g_t = 0.0; self.g_floor = f64::NEG_INFINITY; self.g_ceil = f64::INFINITY; self.rel_p = 9.0; self.g_slew = DEG;
        self.phi_ref = None; self.phi_t = 0.0; self.rel_r = 9.0; self.bank_max = self.c.bank * DEG; self.th_max = self.c.pitch_up * DEG;
        self.n_alpha = 9.0; self.retard = false; self.power = None;
        self.air_t = 0.0; self.gnd_t = 0.0; self.climbout = false; self.theta0 = 0.0;
        self.to_set = false; self.power_set = false; self.over_set = false; self.pull_set = false; self.rot_auto = false;
        self.rw = None; self.rw_t = 0.0; self.rud_i = 0.0; self.sat_t = 0.0; self.cut_back = false; self.cut_t = 0.0; self.parked = false; self.ap_up = 0.0; self.pull_t = 0.0; self.pull_g = 0.0; self.pull_keep = 0.0; self.hands_t = 9.0; self.rise = 0.0; self.last_lever = 0.0; self.law_t = -1.0; self.idle_set = false; self.touch_t = 0.0;
        self.gear_cue_t = 0.0; self.landed_app = false; self.manual_app = false;
        self.dead = false; self.v_prev = -1.0; self.v_dot = 0.0; self.g_fast = 0.0; self.g_slow = 0.0; self.v_glide = 0.0; self.dead_t = 0.0;
        self.h_speed = 0.0; self.fit_d = 0.0; self.fit_s = 0.0; self.sea_psi = f64::NAN; self.sea_t = 0.0;
        let own = self.spec.own;
        self.g_clean = own.map_or(self.c.glide_deg, |o| o[3]) * DEG; self.g_gear = self.g_clean * own.map_or(self.c.gear_k, |o| o[2]); self.g_way = 1.05 * self.g_clean; self.gear_seen = false; self.turn1 = 0.0; self.arcs = 0.0;
        self.app = None;
        self.at.on = false;
        if !(m.wow || m.on_ground) { self.phase = if m.fcs.blend > 0.95 { Phase::Flight } else { Phase::Initial }; self.theta0 = m.ad.theta; }
    }

    // -------------------------------------------------------------------------------------------- approach mode
    pub fn request_approach(&mut self, m: &mut FixedWing, w: W, want: &[f64]) -> bool {
        if !self.on || m.crashed || m.wow || m.on_ground { Self::emit(m, AssistEv::NoRunway, &[0.0]); return false; }
        self.sea_psi = f64::NAN; self.sea_t = 0.0;
        let rw = if has_runways(w) {
            if Self::no_thrust(m) { self.pick_glide(m, w) }
            else { pick_runway(w, m.pos.x, m.pos.z, m.ad.psi, self.c.gate, self.c.min_runway, want, m.wx.as_ref().map(|q| (q.wx, q.wz))) }
        } else { None };
        let Some(rw) = rw else { Self::emit(m, AssistEv::NoRunway, &[if self.sea_psi.is_nan() { 1.0 } else { 2.0 }]); return false; };
        self.manual_app = false;
        self.start_approach(m, rw, Via::Button);
        if let Some(a) = self.app.as_mut() { a.own = !Self::no_thrust(m) && want.iter().any(|&i| i == rw.id as f64); }
        true
    }

    fn start_approach(&mut self, m: &mut FixedWing, rw: RunwayEnd, via: Via) {
        self.app = Some(FwApp {
            own: false, rw, via, stage: Stage::Gate, gate_dist: self.c.gate, g_t: 0.0, phi_t: 0.0, track_cmd: rw.course, look_t: 0.0, top: 0.0, round: 0.0, trk0: f64::NAN, bank_t: 0.0,
            along: 0.0, lateral: 0.0, far: false, dist: 0.0, vert: 0.0, dir: 0.0, glide: 0.0, cfg_t: 1.0, sb: false, gear_set: false, geared: false, pow_t: 5.0, t: 0.0,
            go_around: false, high: false, side: 0.0, cue_roll: f64::NAN, cue_pitch: f64::NAN, gs_alt: f64::NAN,
            l: f64::NAN, final_d: 0.0, plan_t: 0.0, ahead: false, way: 0.0, need: 0.0, spare: 0.0, turn: 0.0, weave: 0.0, swing: 0.0, swung: false, gear_alt: false,
            gear_t: 0.0, gear_pos: -1.0,
        });
        self.climbout = false;
        if m.autopilot.on { m.ap_disengage(ApReason::Assist); }
        self.at_engage(m);
        Self::emit(m, AssistEv::Approach, &[rw.id as f64, via as u8 as f64]);
    }

    pub fn cancel_approach(&mut self, m: &mut FixedWing, silent: bool) {
        let Some(a) = self.app else { return; };
        self.app = None;
        if !silent { self.manual_app = true; }
        if a.sb && m.sys.speedbrake_cmd { m.command(Action::Speedbrake); }
        if self.at.on { self.at_off(m, false); }
        if !silent { Self::emit(m, AssistEv::Approach, &[f64::NAN, f64::NAN, 1.0]); }
    }

    fn at_engage(&mut self, m: &FixedWing) {
        let at = &mut self.at;
        at.on = true; at.i = m.lever_power(); at.prev = -1.0; at.rate = 0.0; at.lever0 = self.last_lever; at.tgt = m.ias; at.bias = 0.0;
    }

    /// An airliner on one engine: the live one turns it (assist.js _oneOut).
    fn one_out(&self, m: &FixedWing) -> bool { !self.fighter && m.fuel > 0.0 && m.pp.engines.iter().any(|e| e.failed) && m.pp.engines.iter().any(|e| !e.failed) }
    /// No thrust to be had: every engine out, or no fuel.
    fn no_thrust(m: &FixedWing) -> bool { !(m.fuel > 0.0 && m.pp.engines.iter().any(|e| !e.failed)) }

    /// Gliding (engines out): the flight-path angles that keep the speed in its band (assist.js _glideBand).
    fn glide_band(&mut self, m: &FixedWing, dt: f64) {
        let c = self.c; let ad = m.ad; let sys = &m.sys;
        let v = m::max2(ad.v, 30.0); let vs1g = or(m.v_speeds.vs1g, 60.0); let vle = nn(self.spec.vle, 999.0);
        if self.v_prev < 0.0 { self.v_prev = v; self.v_dot = 0.0; self.dead_t = 0.0; if let Some(a) = self.app.as_mut() { a.l = f64::NAN; a.final_d = 0.0; } }
        self.dead_t += dt;
        self.v_dot += ((v - self.v_prev) / dt - self.v_dot) * m::min2(1.0, dt / 1.2);
        self.v_prev = v;
        let g0 = m::asin(clamp(m::sin(ad.gamma) + self.v_dot / G0, -0.35, 0.1));
        let own = self.spec.own;
        let slow = sys.gear > 0.5 || m.agl < 250.0 || matches!(self.app, Some(a) if a.stage == Stage::Final || a.l < c.slow_l);
        let v_clean = m::min2(vs1g * own.map_or(c.glide, |o| o[0]), vle - 12.0 * KT);
        let v_gear = m::min2(vs1g * own.map_or(c.glide_g, |o| o[1]), vle - 30.0 * KT);
        let vg = if slow { v_gear } else { v_clean };
        self.v_glide = vg;
        self.g_slow = g0 + clamp(0.5 * (m.ias - vg), -8.0, 8.0) * DEG;
        self.g_fast = g0 + clamp(0.5 * (m.ias - vg - (if slow { c.slack } else { 25.0 }) * KT), -8.0, 8.0) * DEG;
        // the height the speed above the final's is worth
        let vf = (v_gear + 0.5 * c.slack * KT) * v / m::max2(m.ias, 30.0);
        self.h_speed = (v * v - vf * vf) / (2.0 * G0);
        // the angle down clean and with the gear, wings level at a steady speed and with the engines run down
        if self.dead_t > 15.0 && !sys.speedbrake_cmd && sys.speedbrake < 0.05 && m::abs(ad.phi) < 10.0 * DEG && m::abs(self.v_dot) < 0.4 && m::abs(m.ias - vg) < 40.0 * KT {
            let k = m::min2(1.0, dt / 3.0);
            if sys.gear < 0.05 {
                self.g_clean += (clamp(-g0, 0.7 * c.glide_deg * DEG, 1.6 * c.glide_deg * DEG) - self.g_clean) * k;
                if !self.gear_seen { self.g_gear = self.g_clean * own.map_or(c.gear_k, |o| o[2]); }
            } else if sys.gear > 0.98 { self.g_gear += (clamp(-g0, self.g_clean, 2.6 * self.g_clean) - self.g_gear) * k; self.gear_seen = true; }
        }
        self.g_way = if sys.gear_handle_down { self.g_gear } else { 1.05 * self.g_clean };   // (the way to the final is planned with this)
    }

    fn at_off(&mut self, m: &mut FixedWing, to_idle: bool) {
        self.at.on = false;
        let p = if to_idle { 0.0 } else { clamp(m.effective_lever(), 0.0, 1.0) };
        m.pending_throttle = Some(p);
        m.lever_target = p; m.lever_latched = true; m.lever_ref = None; m.lever = Some(m.lever_target);
    }

    // -------------------------------------------------------------------------------------------- per frame
    /// Input filter (FixedWingModel.step): the input the model flies this frame.
    pub fn input(&mut self, m: &mut FixedWing, dt: f64, raw: &Input, w: W) -> Input {
        let o = &mut self.out;
        o.pitch = clamp(or(raw.pitch, 0.0), -1.0, 1.0); o.roll = clamp(or(raw.roll, 0.0), -1.0, 1.0);
        o.yaw = clamp(or(raw.yaw, 0.0), -1.0, 1.0); o.brake = clamp(or(raw.brake, 0.0), 0.0, 1.0);
        o.throttle = clamp(if is_finite(raw.throttle) { raw.throttle } else { 0.0 }, 0.0, 1.0);
        let lever = o.throttle;
        if m.crashed || m.ditched || dt <= 0.0 { self.last_lever = lever; return *raw; }
        let ground = m.wow || m.on_ground;
        self.hands_t = if m::abs(o.pitch) > 0.04 || m::abs(o.roll) > 0.04 { 0.0 } else { self.hands_t + dt };
        if ground {
            self.gnd_t += dt;
            let air = self.phase == Phase::Flight || self.phase == Phase::Initial;
            if air && self.climbout && self.air_t < 6.0 && self.app.is_none() {
                self.phase = Phase::Takeoff; self.to_set = true;
            } else if air {
                self.phase = if m.ground_speed > 15.0 { Phase::Rollout } else { Phase::Ground };
                self.touch_t = 0.0; self.idle_set = false;
                self.rw = match self.app {
                    Some(a) => Some(a.rw),
                    None => if has_runways(w) { let ends = w.as_ref().unwrap().runway_ends(); runway_under(ends, m.pos.x, m.pos.z, m.ad.psi).map(|i| ends[i]) } else { None },
                };
                if let Some(a) = self.app.as_mut() { self.landed_app = true; a.stage = Stage::Rollout; }
                if self.at.on { self.at_off(m, true); }
            }
            self.air_t = 0.0; self.manual_app = false;
        } else {
            self.gnd_t = 0.0; self.air_t += dt;
            if self.phase == Phase::Ground || self.phase == Phase::Takeoff || self.phase == Phase::Rollout {
                if self.phase == Phase::Takeoff && matches!(self.app, Some(a) if a.stage == Stage::Rollout) { self.cancel_approach(m, true); self.landed_app = false; }
                self.climbout = self.phase == Phase::Takeoff || (self.phase == Phase::Ground && !self.landed_app);
                if self.phase == Phase::Rollout { self.climbout = false; }
                self.phase = Phase::Initial; self.theta0 = m.ad.theta;
                self.rw = None; self.rot_auto = false;
            }
            if self.phase == Phase::Initial && self.air_t > 1.0 && m.fcs.blend > 0.95 { self.phase = Phase::Flight; self.law_t = -1.0; }
        }
        // the autopilot flown at the ground: the assist takes over and climbs (assist.js)
        let own = m.autopilot.on && self.app.is_none() && m.ap.app.is_none() && m.ap.phase == ApPhase::None;
        self.ap_up = if own { m::max2(self.ap_up + if m.warn(Warn::PullUp) { dt } else { -dt / 2.0 }, 0.0) } else if self.pull_keep > 0.0 { 0.75 } else { 0.0 };
        if self.ap_up > 1.0 && levels_off(w, m) { self.ap_up = 0.75; }
        if self.ap_up > 1.0 { self.ap_up = 0.0; m.ap_disengage(ApReason::Assist); }
        if m.autopilot.on {
            if self.app.is_some() { self.approach_frame(m, dt, w); if self.at.on { self.at.on = false; } }
            self.cue = Cue::None; self.prot = Prot::None;
            self.last_lever = lever;
            return *raw;
        }
        if !ground { self.go_around(m, dt, lever, or(raw.pitch, 0.0)); }
        if ground { self.ground_frame(m, dt, w, lever); }
        else if self.phase == Phase::Initial { self.initial_frame(m); }
        else { self.flight_frame(m, dt, w, lever); }
        if self.at.on {
            let d = lever - self.last_lever;
            if lever > 0.95 && d > 0.0 { self.at.on = false; Self::emit(m, AssistEv::AtOff, &[]); }
            else if truthy(d) { self.at.bias = clamp(or(self.at.bias, 0.0) + d * 60.0 * KT, -10.0 * KT, 25.0 * KT); }
        }
        self.last_lever = lever;
        self.out
    }

    /// `_goAround(dt, lever, pull)`: on the final, take-off power and within 5 s the nose held up until it climbs, or the gear raised: the player's go-around.
    fn go_around(&mut self, m: &mut FixedWing, dt: f64, lever: f64, pull: f64) {
        let down = m.sys.gear_handle_down;
        let Some(a) = self.app.as_mut().filter(|a| a.stage == Stage::Final) else { return; };
        if down { a.geared = true; }
        if lever < self.to_power - 0.03 { a.pow_t = 0.0; return; }
        if lever > 0.95 && lever > self.last_lever { a.pow_t = 0.0; }
        a.pow_t += dt;
        let (geared, pow_t) = (a.geared, a.pow_t);
        if Self::no_thrust(m) || !(geared && !down || pow_t < 5.0 && pull > 0.3 && m.vertical_speed > 1.0) { return; }
        self.at.on = false; self.cancel_approach(m, false); self.climbout = true; self.air_t = 0.0;
    }

    fn ground_frame(&mut self, m: &mut FixedWing, dt: f64, w: W, lever: f64) {
        let ad = m.ad;
        let gs = m.ground_speed;
        self.prot = Prot::None; self.power = None;
        let one = self.one_out(m);
        let o = &mut self.out;
        let steer = if m::abs(o.yaw) >= m::abs(o.roll) { o.yaw } else { o.roll };
        o.yaw = steer * clamp(1.0 - (gs - 6.0) / 20.0, if one { 0.3 } else { 0.06 }, 1.0);
        if gs > 12.0 { o.yaw -= clamp(0.06 * (ad.r / DEG), -0.3, 0.3); }
        o.roll = if gs > 12.0 { clamp(-0.15 * (ad.phi / DEG) - 0.05 * (ad.p / DEG), -1.0, 1.0) } else { 0.0 };
        // ---- phase on the ground (without an engine: no word of a take-off, and no take-off power)
        let dead = Self::no_thrust(m);
        if self.phase == Phase::Rollout {
            self.touch_t += dt;
            if gs < 1.0 {
                self.phase = Phase::Ground;
                if lever < 0.08 { m.sys.parking_brake = true; self.parked = true; }
                if self.app.is_some() { self.app = None; let id = self.rw.map_or(f64::NAN, |r| r.id as f64); Self::emit(m, AssistEv::Landed, &[id]); }
            }
        } else if self.phase == Phase::Ground && lever > 0.12 && gs < 30.0 && !dead {
            self.phase = Phase::Takeoff; self.to_set = false; self.landed_app = false; self.cut_back = false; self.sat_t = 0.0; self.rud_i = 0.0;
            self.rw = if has_runways(w) { let ends = w.as_ref().unwrap().runway_ends(); runway_under(ends, m.pos.x, m.pos.z, ad.psi).map(|i| ends[i]) } else { None };
        } else if self.phase == Phase::Takeoff && gs < 2.0 && lever < 0.1 && !(self.cut_t > 0.0) {
            self.phase = Phase::Ground;
            if self.cut_back && lever < 0.08 { m.sys.parking_brake = true; self.parked = true; }
        }
        // (a brake pedal let go releases the parking brake: not the assist's own, it stays set until the throttle moves)
        if self.parked { if m.sys.parking_brake && lever < 0.08 { m.last_brake_in = 0.0; } else { self.parked = false; } }
        // ---- throttle: the first push goes to take-off power
        if self.phase == Phase::Takeoff && !self.to_set && lever < self.to_power - 0.03 && lever > self.last_lever && gs < 25.0 {
            self.to_set = true;
            m.pending_throttle = Some(self.to_power);
            Self::emit(m, AssistEv::TakeoffPower, &[]);
        }
        if self.phase == Phase::Takeoff && lever >= self.to_power - 0.03 { self.to_set = true; }
        // ---- centreline (take-off power on one engine: from standstill)
        if (self.phase == Phase::Takeoff || self.phase == Phase::Rollout) && (gs > 12.0 || (one && lever > 0.5 && gs > 0.5)) {
            if self.rw.is_none() && has_runways(w) {
                self.rw_t -= dt;
                if self.rw_t <= 0.0 {
                    self.rw_t = 0.5;
                    let ends = w.as_ref().unwrap().runway_ends();
                    self.rw = runway_under(ends, m.pos.x, m.pos.z, ad.psi).map(|i| ends[i]);
                }
            }
            if let Some(rw) = self.rw {
                let (vx, vz) = (m.pos.x - rw.px, m.pos.z - rw.pz);
                let lat = vx * -rw.dz + vz * rw.dx;
                let hdg_e = wrap_pi(ad.psi - rw.course) / DEG;
                if m::abs(lat) < rw.width / 2.0 + 10.0 && m::abs(hdg_e) < 30.0 {
                    let o = &mut self.out;
                    let e = -(clamp(lat * 0.04, -0.3, 0.3) + hdg_e * 0.12);
                    if one {   // up to the full rudder against the live engine; too slow for it: the power comes off, once
                        self.rud_i = clamp(self.rud_i + e * dt, -1.0, 1.0);
                        o.yaw = clamp(o.yaw + clamp(2.0 * e + self.rud_i, -1.0, 1.0), -1.0, 1.0);
                        self.sat_t = if self.phase == Phase::Takeoff && m::abs(o.yaw) >= 1.0 && m::abs(hdg_e) > 3.0 && o.yaw * hdg_e < 0.0 { self.sat_t + dt } else { 0.0 };
                        if self.sat_t > 0.3 && !self.cut_back && lever > 0.1 { self.cut_back = true; self.cut_t = 0.5; Self::emit(m, AssistEv::PowerCut, &[]); }
                    } else {
                        let own = m::abs(steer) > 0.3 && steer * e < 0.0;   // (a key that steers back to the centreline is no wish of its own)
                        let k = if own { 0.35 } else { 1.0 };
                        // (no engine: no nose-wheel steering; the more the nose stands off the runway the more pedal: assist.js)
                        let lim = if gs > 20.0 { if Self::no_thrust(m) { 0.6 } else if own { 0.12 } else { clamp(self.c.rud + 0.05 * (m::abs(hdg_e) - 5.0), self.c.rud, 0.6) } } else { 0.4 };
                        o.yaw = clamp(o.yaw + k * clamp(e, -lim, lim), -1.0, 1.0);
                    }
                }
            }
        }
        // (cut: shut and braked until it stands and the lever has been let go)
        if self.cut_back && self.phase == Phase::Takeoff {
            self.cut_t = if one && lever > self.last_lever { 0.5 } else { self.cut_t - dt };
            if one { self.out.throttle = 0.0; if lever > self.last_lever || lever > 0.1 { m.pending_throttle = Some(0.0); } if gs > 0.3 && self.out.brake < 0.6 { self.out.brake = 0.6; } }
        }
        // ---- rotation
        self.cue = Cue::None;
        if self.phase == Phase::Takeoff {
            let vr = or(m.v_speeds.vr, 60.0);
            if lever < 0.1 && gs < 5.0 && !dead { self.cue = Cue::Thr; }
            if self.out.pitch < 0.0 && gs > 10.0 { self.out.pitch = 0.0; }
            if m.ias < vr - 3.0 * KT {
                if self.out.pitch > 0.0 { self.out.pitch = 0.0; }
            } else {
                self.cue = Cue::Rotate;
                let mut short = false;
                if let Some(rw) = self.rw { if m.ias > vr + 3.0 * KT {
                    let along = (m.pos.x - rw.px) * rw.dx + (m.pos.z - rw.pz) * rw.dz;
                    short = rw.length - along < m::max2(600.0, 0.3 * rw.length);
                } }
                if short && !self.rot_auto { self.rot_auto = true; Self::emit(m, AssistEv::Rotate, &[]); }
                if self.out.pitch > 0.15 || self.rot_auto {
                    let (th, q) = (ad.theta / DEG, ad.q / DEG);
                    self.out.pitch = clamp(0.25 * (self.rot_pitch - th) - 0.15 * q + 0.15, 0.0, 1.0);
                    if th > self.rot_pitch + 0.5 { self.out.pitch = m::min2(self.out.pitch, 0.0); }
                }
            }
        } else if self.phase == Phase::Rollout {
            if !self.idle_set { self.idle_set = true; if lever > 0.08 { m.pending_throttle = Some(0.0); } self.out.throttle = 0.0; }
            // (the touchdown with the lever still up switched the autobrake and the ground spoilers off: both again, once it is at idle)
            if self.landed_app && !self.fighter && self.touch_t <= 1.0 && lever <= 0.2 && self.last_lever > 0.2 { if self.out.brake <= 0.6 && m.sys.autobrake == crate::fixedwing::AB_OFF { m.sys.autobrake = m.s.ab_landing; } m.sys.gs_armed = true; }
            let advancing = lever > 0.6 && lever > self.last_lever;
            if advancing && !dead { self.phase = Phase::Takeoff; }
            else if dead { if self.touch_t > 1.0 && gs > 0.3 { self.out.brake = 1.0; } }   // (a fast touchdown, and no reverser)
            else if self.touch_t > 1.0 && gs > 0.3 {   // (wheel brakes to a stop, harder where the runway left asks for more: assist.js)
                let left = match self.rw { Some(rw) => rw.length - 60.0 - (m.pos.x - rw.px) * rw.dx - (m.pos.z - rw.pz) * rw.dz, None => f64::INFINITY }; let need = gs * gs / (2.0 * m::max2(left, 1.0));
                if !(m.sys.autobrake != 0) || !m.fx.autobrake || need > 2.3 { self.out.brake = m::max2(self.out.brake, clamp(need / 2.6, 0.6, 1.0)); }
            }
            if self.out.pitch > 0.0 && m.ias < or(m.v_speeds.vr, 60.0) - 10.0 * KT { self.out.pitch *= 0.5; }
        } else if lever < 0.1 && gs < 3.0 && self.gnd_t > 3.0 && !dead && on_runway_or(w, m.pos.x, m.pos.z, false) { self.cue = Cue::Thr; }
    }

    fn initial_frame(&mut self, m: &FixedWing) {
        let c = self.c; let ad = m.ad;
        let (th, q, phi, p) = (ad.theta / DEG, ad.q / DEG, ad.phi / DEG, ad.p / DEG);
        let mut tt = if self.climbout { m::min2(c.climb_pitch, self.rot_pitch + 2.0) } else { clamp(self.theta0 / DEG, 2.0, 8.0) };
        if self.out.pitch < -0.3 { tt -= 5.0; }
        let v_min = Self::v_prot(m);
        if m.ias < v_min { tt -= clamp((v_min - m.ias) / KT, 0.0, 10.0); }
        let kth = c.kth * (if m.law == Law::Conventional { 1.4 } else { 1.0 });
        let o = &mut self.out;
        o.pitch = clamp(kth * (tt - th) - c.kq * q, -1.0, 1.0);
        let roll_in = o.roll;
        o.roll = clamp(0.05 * (0.0 - phi) - 0.03 * p, -0.4, 0.4);
        if m::abs(phi) < 10.0 || m::sign(roll_in) != m::sign(phi) { o.roll = clamp(o.roll + 0.35 * roll_in, -1.0, 1.0); }
        self.cue = if m.gear_handle_down && m.vertical_speed > 1.0 && m.agl > 8.0 { Cue::GearUp } else { Cue::None };
        self.prot = Prot::None;
        self.g_ref = ad.gamma; self.phi_ref = None;
    }

    fn flight_frame(&mut self, m: &mut FixedWing, dt: f64, w: W, lever: f64) {
        let c = self.c; let ad = m.ad;
        let v = m::max2(ad.v, 30.0); let (agl, ias, vs) = (m.agl, m.ias, m.vertical_speed);
        let (mut g_t, mut phi_t, mut g_floor, mut g_ceil, mut prot) = (0.0, 0.0, f64::NEG_INFINITY, f64::INFINITY, Prot::None);
        let mut bank_max = c.bank * DEG;
        self.power = None; self.retard = false;
        let dead = Self::no_thrust(m);
        self.dead = dead;
        if dead { self.glide_band(m, dt); self.climbout = false; } else { self.v_prev = -1.0; self.sea_psi = f64::NAN; }
        // automatic approach mode: gear lowered near a runway
        if !m.sys.gear_handle_down { self.manual_app = false; }
        if self.app.is_none() && !self.manual_app && m.sys.gear_handle_down && agl > 60.0 && has_runways(w) {
            self.rw_t -= dt;
            if self.rw_t <= 0.0 {
                self.rw_t = 1.0;
                let ends = w.as_ref().unwrap().runway_ends();
                if let Some(rw) = find_approach(ends, m.pos.x, m.pos.z, ad.psi, 16000.0, None).map(|i| ends[i]) {
                    if is_landing_end(&rw, c.min_runway) && (final_clear(w, &rw, 10000.0) || self.past_hill(m, w, &rw)) { self.start_approach(m, rw, Via::Gear); }
                }
            }
        }
        // ---- targets when the stick is released
        self.rel_delay_p = 0.8; self.rel_delay_r = 1.5; self.level_rate = 4.0 * DEG; self.g_slew = 1.0 * DEG;
        if self.app.is_some() {
            self.approach_frame(m, dt, w);
            let a = self.app.unwrap();
            g_t = a.g_t; phi_t = a.phi_t; bank_max = (if dead { c.bank } else { c.bank_app }) * DEG;
            self.rel_delay_p = 0.5; self.rel_delay_r = 0.6; self.level_rate = 8.0 * DEG; self.g_slew = 2.5 * DEG;
        } else if self.climbout {
            let h_t = (m.pos.y - agl) + c.safe_agl;
            g_t = m::min2(c.climb * DEG, m::asin(clamp((0.08 * (h_t - m.pos.y)) / v, -0.07, 0.3)));
            self.g_slew = 1.5 * DEG;
            if agl > c.safe_agl - 30.0 { self.climbout = false; }
        } else if dead {   // (level flight would only spend the speed)
            g_t = self.g_slow; self.g_slew = 2.5 * DEG;
            if !self.sea_psi.is_nan() {   // to the free water, until the player steers for two seconds
                if self.last_roll != 0.0 { self.sea_t += dt; }
                if self.last_roll != 0.0 && self.sea_t > 2.0 { self.sea_psi = f64::NAN; }
                else { phi_t = clamp(wrap_pi(self.sea_psi - m::atan2(m.velocity.x, -m.velocity.z)) * 2.0, -c.bank * DEG, c.bank * DEG); }
            }
        }
        self.g_t = g_t; self.phi_t = phi_t;
        // ---- limits near the ground
        bank_max = m::min2(bank_max, lerp(6.0, c.bank, smoothstep(4.0, 70.0, agl)) * DEG);
        self.th_max = (if agl < 8.0 && (!self.climbout || vs < 1.0) { m::min2(c.pitch_up, tail_strike_or_12(m.tail_strike_deg) - 2.5) } else { c.pitch_up }) * DEG;
        // ---- low speed: nose down, take-off power
        let v_prot = Self::v_prot(m);
        if ias < v_prot && !m.wow {
            g_ceil = m::min2(g_ceil, ad.gamma + 0.5 * DEG * ((ias - v_prot) / KT));
            prot = Prot::Stall;
            if !self.power_set && !self.at.on && !dead && lever < self.to_power - 0.05 { self.power_set = true; m.pending_throttle = Some(self.to_power); Self::emit(m, AssistEv::Power, &[]); }
            if self.at.on { self.power = Some(self.top_power(m, 1.0)); }
        } else if ias > v_prot + 15.0 * KT { self.power_set = false; }
        // ---- overspeed: nose up, less power (gear down in the climb: the gear comes up instead)
        let vle = match self.spec.vle { Some(x) if m.sys.gear_handle_down && truthy(x) => x, _ => f64::INFINITY };
        let v_lim = m::min2(nn(self.spec.vmo, 300.0) - 5.0 * KT, vle - 5.0 * KT);
        let over = m::max2(ias - v_lim, (ad.mach - (nn(self.spec.mmo, 2.0) - 0.01)) * 650.0);
        if over > 0.0 {
            if vle < f64::INFINITY && ias > vle - 5.0 * KT && self.app.is_none() && agl > 100.0 && m.sys.gear_handle_down && !m.fx.gear_no_retract {
                m.command(Action::Gear); Self::emit(m, AssistEv::Gear, &[0.0]);
            } else {
                g_floor = m::max2(g_floor, ad.gamma + 0.5 * DEG * (over / KT));
                if prot == Prot::None { prot = Prot::Overspeed; }
                if !self.over_set && !self.at.on && lever > 0.35 { self.over_set = true; m.pending_throttle = Some(m::max2(0.25, lever - 0.35)); Self::emit(m, AssistEv::Overspeed, &[]); }
            }
        } else if over < -15.0 * KT { self.over_set = false; }
        // ---- terrain / obstacles ahead (EGPWS look-ahead) and a sink floor near the ground
        let landing = m.sys.gear_handle_down && !self.climbout && (self.app.is_some() || (vs < 0.0 && agl < 60.0));
        let free = self.hands_t > 2.0;   // as steep as it takes only with nobody at the stick for two seconds: who flies low by hand has the same limit as ever
        if !free { self.pull_t = 0.0; }
        let pull_up = m.warnings[crate::events::Warn::PullUp as usize];
        if dead {   // (a climb or a held height would end in a stall: over what is ahead only as far as the speed carries)
            self.pull_set = false;
            if pull_up && !matches!(self.app, Some(a) if a.stage == Stage::Final) { g_floor = m::max2(g_floor, m::min2(self.g_slow, c.pull * DEG)); prot = Prot::PullUp; }
        } else if pull_up {
            self.pull_keep = 8.0;
            if free { self.pull_t -= dt; if self.pull_t <= 0.0 { self.pull_t = 0.25; self.pull_g = path_over(w, m); } }
            g_floor = m::max2(g_floor, if free { clamp(self.pull_g, c.pull * DEG, c.pull * 2.5 * DEG) } else { c.pull * DEG });
            phi_t = 0.0; bank_max = m::min2(bank_max, 15.0 * DEG); self.rel_r = m::max2(self.rel_r, self.rel_delay_r);
            prot = Prot::PullUp;
            if !self.pull_set && !self.at.on && lever < 0.85 { self.pull_set = true; m.pending_throttle = Some(m::max2(lever, m::min2(self.to_power, 0.9))); Self::emit(m, AssistEv::PullUp, &[]); }
        } else {
            self.pull_set = false;
            if self.pull_keep > 0.0 && self.app.is_none() {   // the stick released after the warning: on over what is still ahead, level only behind it (8 s at least)
                self.pull_keep -= dt;
                if free {
                    self.pull_t -= dt;
                    if self.pull_t <= 0.0 { self.pull_t = 0.25; self.pull_g = path_over(w, m); }
                    self.g_t = m::max2(self.g_t, m::min2(self.pull_g, c.pull * 2.5 * DEG));
                    if self.pull_g > 2.0 * DEG { self.pull_keep = m::max2(self.pull_keep, 2.0); }
                }
            }
            if !landing && agl < 300.0 {
                let vs_min = -agl / 8.0;
                g_floor = m::max2(g_floor, m::asin(clamp(vs_min / v, -0.5, 0.0)));
                if agl < 60.0 { g_floor = m::max2(g_floor, 0.0); }
                if vs < vs_min - 1.0 && prot == Prot::None { prot = Prot::Terrain; }
            }
        }
        let _ = phi_t;
        // ---- gear down near the ground: sink rate limited (assisted flare) + thrust retard
        // (over the runway itself the height and the sink count from its surface: assist.js)
        let on_rw = match self.app { Some(a) => a.stage == Stage::Final && a.along < 300.0, None => agl < 60.0 && self.over_runway_area(m, w) };
        let h_flare = match self.app {
            Some(a) if !on_rw && a.stage == Stage::Final && a.along < 2500.0 && !(dead && a.along < 300.0) => m::max2(0.0, m.pos.y - m.gear_height - a.rw.elevation),
            _ => agl,
        };
        if (m.sys.gear_handle_down || dead) && h_flare < (if dead { 200.0 } else { 60.0 }) {
            self.rise = if on_rw { self.rise_ahead(m, w) } else { 0.0 };
            let vs_min = self.rise + if dead && h_flare > 30.0 { -m::sqrt(c.sink_max * c.sink_max + 2.0 * c.pull_a * (h_flare - 30.0)) } else { -min3(c.sink_min + h_flare * 0.18, m::max2(c.sink_min, h_flare / 3.5), c.sink_max) };
            g_floor = m::max2(g_floor, m::asin(clamp(vs_min / v, -0.5, 0.0)));
            if h_flare < c.retard && vs < 0.0 && !self.climbout && (self.app.is_some() || self.over_runway_area(m, w)) { self.retard = true; self.power = Some(0.0); }
            if vs < vs_min - 0.5 && prot == Prot::None { prot = Prot::Sink; }
        }
        // ---- AoA protection
        let mut a_safe = m::min2(m.lp.alpha_stall - 2.0 * DEG, nn(self.spec.alpha_limit, 99.0) * DEG);
        if m.fcs.alpha_prot_a > 0.0 { a_safe = m::min2(a_safe, m.fcs.alpha_prot_a); }
        self.n_alpha = m::max2(m.n_for_alpha(a_safe), 0.2);
        if prot == Prot::None && m::abs(ad.phi) > bank_max - 2.0 * DEG && m::abs(self.last_roll) > 0.3 { prot = Prot::Bank; }
        // gliding to a runway: the stick moves the path only near the planned one (a dive or a climb now is a landing short of it)
        if dead && self.app.is_some() && agl > 60.0 {
            g_floor = m::max2(g_floor, m::min2(g_t, self.g_fast) - 2.0 * DEG);
            g_ceil = m::min2(g_ceil, m::max2(g_t, self.g_slow) + 1.5 * DEG);
        }
        self.g_floor = g_floor; self.g_ceil = g_ceil; self.bank_max = bank_max;
        if prot != Prot::None { self.prot = prot; self.prot_t = 1.0; } else { self.prot_t -= dt; if self.prot_t <= 0.0 { self.prot = Prot::None; } }
        // cues
        self.cue = Cue::None;
        let gd = m.sys.gear_handle_down;
        if gd && self.app.is_none() && self.air_t < 90.0 && vs > 1.0 && agl > 8.0 && agl < 600.0 && !landing { self.cue = Cue::GearUp; }
        else if self.app.is_none() && !self.climbout && !gd && self.air_t > 45.0 && has_runways(w) { self.cue = Cue::Approach; }
    }

    /// The most power the layer may set, 1..2 = afterburner: a fighter on one engine has the live one's too (share 0..1).
    fn top_power(&self, m: &FixedWing, share: f64) -> f64 { if m.fx.thrust_yaw_comp && m.pp.has_ab && !self.dead { 1.0 + share } else { 1.0 } }
    /// Lowest speed the protections allow: 1.15 VS1g of the present configuration + 3 kt; for an aircraft that flies its
    /// approach closer to the stall than that (F-4E: vlsFactor 1.10), 4 % below its VLS.
    fn v_prot(m: &FixedWing) -> f64 { or(m.v_speeds.vs1g, 40.0) * m::min2(1.15, m.s.vls_factor.unwrap_or(1.2) - 0.04) + 3.0 * KT }

    /// On the final of an end with a hill before it (final_clear), flown by hand, the hill behind: the approach goes straight in.
    /// An airliner that is too high or too fast over it does not stop on those 2.3 km (assist.js _pastHill).
    fn past_hill(&mut self, m: &FixedWing, w: W, rw: &RunwayEnd) -> bool {
        approach_geometry(rw, m.pos.x, m.pos.z, &mut self.geo);
        let g = self.geo; let vls = m.v_speeds.vls;
        g.along > m::max2(self.c.gate * 0.6, 2500.0) && m::abs(g.lateral) < 300.0 && m::abs(wrap_pi(m::atan2(m.velocity.x, -m.velocity.z) - rw.course)) < 30.0 * DEG
            && (self.fighter || m.pos.y - g.gs_alt + (m.ias * m.ias - vls * vls) / (2.0 * G0) < 60.0) && final_clear(w, rw, m::min2(g.along, 10000.0))
    }

    /// Vertical speed (m/s) of the runway's surface along the next second of the way; before its end the last one.
    fn rise_ahead(&self, m: &FixedWing, w: W) -> f64 {
        let (p, v) = (m.pos, m.velocity); let (x, z) = (p.x + v.x, p.z + v.z); let most = 0.03 * m::hypot2(v.x, v.z);
        if on_runway_or(w, p.x, p.z, false) && on_runway_or(w, x, z, false) { clamp(ground_at(w, x, z) - ground_at(w, p.x, p.z), -most, most) } else { self.rise }
    }

    fn over_runway_area(&self, m: &FixedWing, w: W) -> bool {
        if on_runway_or(w, m.pos.x + m.velocity.x * 2.0, m.pos.z + m.velocity.z * 2.0, false) { return true; }
        self.app.is_some()
    }

    fn approach_frame(&mut self, m: &mut FixedWing, dt: f64, w: W) {
        let c = self.c; let ad = m.ad;
        let mut a = self.app.unwrap();
        let rw = a.rw;
        a.t += dt;
        approach_geometry(&rw, m.pos.x, m.pos.z, &mut self.geo);
        let g = self.geo;
        let v = m::max2(ad.v, 30.0); let y = m.pos.y;
        let (vx, vz) = (m.velocity.x, m.velocity.z); let gsp = m::max2(m::hypot2(vx, vz), 30.0);
        let track = if m::hypot2(vx, vz) > 20.0 { m::atan2(vx, -vz) } else { ad.psi };
        a.along = g.along; a.lateral = g.lateral; a.dist = m::hypot2(g.dist_threshold, g.lateral);
        let dead = self.dead; let bank = if dead { c.bank } else { c.bank_app };
        let r = clamp((v * v) / (G0 * m::tan(bank * DEG)), 800.0, 4000.0);
        let gate_min = m::max2(a.gate_dist * 0.6, 2500.0); let off = m::max2(0.0, m::abs(g.lateral) - 2.0 * r); let join = gate_min + 0.62 * off + m::min2(off, r);
        a.far = m::abs(g.lateral) > FAR;
        let trk_rel = wrap_pi(track - rw.course);
        if dead { self.glide_plan(m, &mut a, dt, &g, r, trk_rel); }
        else if a.stage == Stage::Gate { a.stage = if g.along > join && (m::cos(trk_rel) > 0.2 || g.along > join + 2.0 * r) { Stage::In } else { Stage::Out }; }
        if dead { /* (glide_plan) */ } else if a.stage == Stage::In {
            // (a far field of a mission: not before OWN_FINAL, assist.js)
            if m::abs(g.lateral) < 300.0 && m::abs(trk_rel) < 30.0 * DEG && g.along > 1500.0 && !(a.own && g.along > OWN_FINAL) { a.stage = Stage::Final; }
            else if g.along < gate_min * 0.7 && (m::abs(g.lateral) > 400.0 || m::abs(trk_rel) > 50.0 * DEG) { a.stage = Stage::Out; }
        } else if a.stage == Stage::Out {
            if g.along > join + r && (m::abs(g.lateral) > 1.2 * r || !a.high && m::cos(trk_rel) > 0.0) && (!a.high || g.along > HIGH_FAR || g.along > HIGH_NEAR && too_much(&c, &a, y, &g, r, gsp, gate_min) <= 0.0) { a.stage = Stage::In; a.high = false; }
        } else if a.stage == Stage::Final {
            let unstable = g.along < 2500.0 && ((m.agl < 90.0 && g.along > 300.0 && (m::abs(g.lateral) > 90.0 || m::abs(trk_rel) > 25.0 * DEG))
                || (m.agl < 45.0 && m.agl > 8.0 && m::abs(g.lateral) > rw.width / 2.0 + 15.0));
            if unstable || (g.along < -300.0 && m.agl > 30.0) {
                a.stage = Stage::Out; a.go_around = true; Self::emit(m, AssistEv::GoAround, &[]);
                // (past_hill: the way round onto this end again would come down through the hill)
                let other = if final_clear(w, &rw, 10000.0) { None } else { pick_runway(w, m.pos.x, m.pos.z, track, c.gate, c.min_runway, &[], None) };
                if let Some(o) = other { a.rw = o; a.stage = Stage::Gate; }
            }
        }
        if !dead && (a.stage == Stage::In || a.stage == Stage::Final && g.along > gate_min) && g.along < HIGH_NEAR && too_much(&c, &a, y, &g, r, gsp, gate_min) > HIGH_FROM { a.stage = Stage::Out; a.high = true; }
        let mut track_cmd;
        if a.stage == Stage::Final {
            let v_lat_des = clamp(-g.lateral / (if dead { 11.0 } else { 14.0 }), -gsp * 0.5, gsp * 0.5);
            track_cmd = rw.course + m::asin(clamp(v_lat_des / gsp, -0.5, 0.5));
            if dead { track_cmd += self.glide_weave(&mut a, &g); }
        } else if dead { track_cmd = track + a.turn; }
        else {
            a.side = if a.stage == Stage::In { 0.0 } else if truthy(a.side) { a.side } else if g.lateral >= 0.0 { 1.0 } else { -1.0 };
            track_cmd = track_at(&a, g.lateral, r, g.along);
        }
        if a.stage != Stage::Out { a.side = 0.0; }
        a.track_cmd = track_cmd;
        let mut trk_err = wrap_pi(track_cmd - track);
        if dead && a.stage != Stage::Final { trk_err = a.turn; }
        else if a.stage != Stage::Final && m::abs(trk_err) > (if a.round != 0.0 { 90.0 } else { 100.0 }) * DEG && (a.round != 0.0 || m::abs(g.lateral) > 50.0) {
            // (the side of a long turn is picked once: straight across the final it changed with every degree)
            if a.round == 0.0 { a.round = -m::sign(g.lateral) * m::sign(or(m::cos(trk_rel), -1.0)); }
            if m::sign(trk_err) != a.round { trk_err = a.round * (2.0 * PI - m::abs(trk_err)); }
        } else { a.round = 0.0; }
        let lim = (if m.agl < 60.0 { 10.0 } else { bank }) * DEG;
        // (a fighter on one engine flies straight with a degree or two of bank: measured, the zero of the bank command)
        let turn = if dt > 0.0 && a.trk0.is_finite() { wrap_pi(track - a.trk0) / dt } else { 0.0 };
        a.trk0 = track;
        a.bank_t = if m.fx.thrust_yaw_comp && !dead {
            clamp(a.bank_t + (ad.phi - m::atan((gsp * turn) / G0) - a.bank_t) * m::min2(1.0, dt / 5.0), -4.0 * DEG, 4.0 * DEG)
        } else { 0.0 };
        a.phi_t = clamp(trk_err * 2.0 + a.bank_t, -lim, lim);
        a.dir = if m::abs(trk_err) > (if !dead { 6.0 } else if a.dir != 0.0 { 3.0 } else { 9.0 }) * DEG { m::sign(trk_err) } else { 0.0 };
        let d_phi = a.phi_t - ad.phi;
        a.cue_roll = if m::abs(d_phi) > 6.0 * DEG { m::sign(d_phi) } else { 0.0 };
        if dead { self.glide_down(m, &mut a, dt, &g, w); self.app = Some(a); return; }
        let mut vs_cmd;
        let tgs = rw.gs_tan;
        let nominal = gsp * tgs;
        if a.stage == Stage::Final {
            a.gs_alt = g.gs_alt; a.vert = y - g.gs_alt;
            vs_cmd = -nominal + clamp((g.gs_alt - y) * 0.15, -4.0, nominal + 1.0);
            // (low, far out: over the hills and the roofs before the runway: assist.js)
            if g.along > 2500.0 && y < g.gs_alt - 30.0 {
                a.look_t -= dt;
                if a.look_t <= 0.0 { a.look_t = 0.5; a.top = m::max2(top_ahead(w, m, &a, track, r, bank * DEG, m::min2(6000.0, g.along - 1500.0)), a.top - 15.0); }
                vs_cmd = m::max2(vs_cmd, clamp((m::min2(g.gs_alt, a.top + 100.0) - y) * 0.08, 0.0, 10.0));
            }
        } else {
            let gate_alt = rw.elevation + (a.gate_dist + AIM) * tgs;
            let mut alt_t = m::max2(m::min2(gate_alt, g.gs_alt), rw.elevation + (if a.stage == Stage::Out { 250.0 } else { 150.0 }));
            if a.go_around { alt_t = m::max2(alt_t, gate_alt + 150.0); }
            a.look_t -= dt;
            if a.look_t <= 0.0 { a.look_t = 0.5; a.top = m::max2(top_ahead(w, m, &a, track, r, bank * DEG, if a.own { clamp(a.dist, 6000.0, OWN_LOOK) } else { 6000.0 }), a.top - 15.0); }
            alt_t = m::max2(alt_t, a.top + 150.0);
            if a.own { alt_t = m::max2(alt_t, m::min2(y, gate_alt + (a.dist - OWN_NEAR) * rw.gs_tan)); }
            a.gs_alt = alt_t; a.vert = y - alt_t;
            let climb = m::max2(if a.own { if self.fighter { OWN_CLIMB.0 } else { OWN_CLIMB.1 } } else { 6.0 }, if alt_t == a.top + 150.0 { 10.0 } else { 6.0 });
            vs_cmd = clamp((alt_t - y) * 0.08, -c.down - (c.down_high - c.down) * clamp((y - alt_t - 500.0) / 500.0, 0.0, 1.0), if a.go_around { 10.0 } else { climb });
            if a.go_around && y > alt_t - 30.0 { a.go_around = false; }
        }
        a.glide = if a.vert > 30.0 { 1.0 } else if a.vert < -30.0 { -1.0 } else { 0.0 };
        a.g_t = m::asin(clamp(vs_cmd / v, -0.2, 0.2));
        let d_g = a.g_t - ad.gamma;
        a.cue_pitch = if m::abs(d_g) > 1.5 * DEG { -m::sign(d_g) } else { 0.0 };
        self.approach_config(m, &mut a, dt, &g);
        self.app = Some(a);
    }

    /// Engines out: the shortest way (turn, straight, turn, radius r) onto the final, d metres before the threshold (assist.js _glideWay).
    fn glide_way(&mut self, x: f64, y: f64, psi: f64, r: f64, d: f64) -> f64 {
        let mut best = f64::INFINITY;
        for k in 0..4 {
            let s1 = if k & 1 != 0 { -1.0 } else { 1.0 }; let s2 = if k & 2 != 0 { -1.0 } else { 1.0 };
            let dx = -d - (x - s1 * r * m::sin(psi)); let dy = s2 * r - (y + s1 * r * m::cos(psi)); let dd = m::hypot2(dx, dy);
            let mut phi = m::atan2(dy, dx); let mut s = dd;
            if s1 != s2 {
                if dd < 2.0 * r { continue; }
                phi += s1 * m::asin(2.0 * r / dd); s = m::sqrt(dd * dd - 4.0 * r * r);
            }
            let t1 = arc(s1 * (phi - psi)); let arcs = r * (t1 + arc(-s2 * phi)); let len = s + arcs;
            if len < best { best = len; self.turn1 = s1 * t1; self.arcs = arcs; }
        }
        best
    }

    fn glide_need(&mut self, x: f64, y: f64, psi: f64, r: f64, d: f64) -> f64 {
        let l = self.glide_way(x, y, psi, r, d);
        (l + 0.25 * self.arcs) * m::tan(self.g_way) + (d - self.c.aim_g) * m::tan(self.g_gear)
    }

    fn glide_fit(&mut self, x: f64, y: f64, psi: f64, r: f64, h: f64, keep: f64) -> f64 {
        let slope = m::tan(self.g_way); let cx = m::cos(psi); let sy = m::sin(psi);
        let mut best = f64::INFINITY; let mut left = 0.0;
        self.fit_d = 1800.0; self.fit_s = 0.0;
        let mut s = 0.0;
        while s < 12500.0 {
            let mut d = 1800.0;
            while d < 9100.0 {
                let over = h - 20.0 - s * slope - self.glide_need(x + s * cx, y + s * sy, psi, r, d);
                let cost = if over < 0.0 { 1e6 - over + 1e6 * s } else { over + 0.012 * s };
                if cost < best { best = cost; left = over; self.fit_d = d; self.fit_s = s; }
                d += 900.0;
            }
            s += 1500.0;
        }
        if best < 1e6 {
            let mut k = 450.0;
            while k > 40.0 {
                let over = h - keep - self.fit_s * slope - self.glide_need(x + self.fit_s * cx, y + self.fit_s * sy, psi, r, self.fit_d + k);
                if over >= 0.0 && over < left { self.fit_d += k; left = over; }
                k /= 2.0;
            }
        }
        left
    }

    /// Engines out: the stage, the turn to fly now, the angle down and the height to spare (assist.js _glidePlan).
    fn glide_plan(&mut self, m: &FixedWing, a: &mut FwApp, dt: f64, g: &Geo, big_r: f64, trk_rel: f64) {
        let c = self.c; let h0 = m.pos.y - m.gear_height - a.rw.elevation; let h = h0 + self.h_speed; let tan_g = m::tan(self.g_gear);
        let r = 1.1 * big_r; let round = 2.6 * PI * r * m::tan(self.g_clean);
        let way = m::max2(g.along - c.aim_g, 50.0);
        if a.stage == Stage::Gate || a.stage == Stage::Out { a.stage = if m.agl < 120.0 && g.along < 60.0 && m::abs(g.lateral) < 100.0 && m::abs(trk_rel) < 35.0 * DEG { Stage::Final } else { Stage::In }; }   // (over the runway: straight ahead)
        if a.stage == Stage::In && !a.ahead && !truthy(a.swing) && m::abs(g.lateral) < 300.0 && m::abs(trk_rel) < 30.0 * DEG && g.along > 800.0 && h <= way * tan_g + round { a.stage = Stage::Final; }
        if a.stage == Stage::Final && g.along > 0.0 && h > way * tan_g + 1.2 * round { a.stage = Stage::In; a.final_d = 0.0; }
        // an airliner far too high for the S-turns of glide_weave, with room for a wide one: off to a side first
        if a.stage == Stage::Final && !self.fighter && g.along > 1800.0 + 3.0 * r && h - way * tan_g > 250.0 { a.stage = Stage::In; a.swing = if g.lateral >= 0.0 { -1.0 } else { 1.0 }; a.swung = true; }
        if a.stage != Stage::In {
            a.turn = 0.0; a.way = way; a.need = m::atan2(h0, way); a.spare = h - way * tan_g;
            return;
        }
        let (x, y) = (-g.along, g.lateral);
        if truthy(a.swing) {   // (away until the way back uses the height, all but 100 m: the turns take more than planned)
            let over = h - 100.0 - self.glide_need(x, y, trk_rel, r, 1800.0);
            if over > 0.0 && m::abs(trk_rel) < 150.0 * DEG {
                a.turn = a.swing * 90.0 * DEG; a.way = way; a.spare = over; a.need = if m.sys.gear_handle_down { self.g_gear } else { self.g_clean };
                return;
            }
            a.swing = 0.0; a.final_d = 1800.0; a.plan_t = 1.0; a.ahead = false; a.l = f64::NAN;
        }
        let replan = if !(a.final_d > 0.0) { true } else { a.plan_t -= dt; a.plan_t <= 0.0 };
        if replan {
            a.plan_t = 1.0; self.glide_fit(x, y, trk_rel, r, h, if a.swung { 100.0 } else { 20.0 });
            a.final_d = self.fit_d; a.ahead = self.fit_s > 0.0;
        }
        let mut d = a.final_d; let mut l = self.glide_way(x, y, trk_rel, r, d);
        if l > a.l + 3.0 * r && h - (d - c.aim_g) * tan_g < (l + 0.25 * self.arcs) * m::tan(self.g_way) {
            let far = a.l + 3.0 * r;
            l = self.glide_way(x, y, trk_rel, 0.8 * r, d);
            if l > far { d = m::max2(900.0, d - 1200.0); l = self.glide_way(x, y, trk_rel, 0.8 * r, d); }
            if l > far && d > 900.0 && !self.fighter { d = 900.0; l = self.glide_way(x, y, trk_rel, 0.8 * r, d); }
            if l > far && g.along > 1000.0 && m::cos(trk_rel) > (if self.fighter { 0.2 } else { -0.35 }) && m::abs(g.lateral) < (if self.fighter { 1.0 } else { 1.3 }) * r {   // (still around: onto the final from here)
                a.stage = Stage::Final; a.turn = 0.0; a.l = way; a.way = way; a.need = m::atan2(h0, way); a.spare = h - way * tan_g;
                return;
            }
        }
        a.l = l;
        let hf = (d - c.aim_g) * tan_g;
        a.way = l + d - c.aim_g; a.need = if a.ahead { if m.sys.gear_handle_down { self.g_gear } else { self.g_clean } } else { m::atan2(h0 - hf, m::max2(l, 50.0)) };
        a.spare = h - hf - (l + 0.25 * self.arcs) * m::tan(self.g_way);
        a.turn = if a.ahead { 0.0 } else { clamp(self.turn1, -90.0 * DEG, 90.0 * DEG) };
    }

    /// Engines out, on the final with height to spare: S-turns over the centreline (assist.js _glideWeave).
    fn glide_weave(&self, a: &mut FwApp, g: &Geo) -> f64 {
        if g.along < 4500.0 || a.spare < 30.0 || self.fighter { a.weave = 0.0; return 0.0; }
        if !truthy(a.weave) { a.weave = if g.lateral >= 0.0 { -1.0 } else { 1.0 }; }
        else if g.lateral * a.weave > 300.0 { a.weave = -a.weave; }
        a.weave * m::min2(45.0 * DEG, m::acos(1.0 / (1.0 + a.spare / (m::tan(self.g_gear) * (g.along - 2700.0)))))
    }

    fn glide_down(&mut self, m: &mut FixedWing, a: &mut FwApp, dt: f64, g: &Geo, w: W) {
        let c = self.c; let h = m.pos.y - m.gear_height - a.rw.elevation;
        a.gs_alt = m.pos.y; a.vert += (a.spare - a.vert) * m::min2(1.0, dt / 2.0); a.go_around = false;
        a.glide = if a.vert > (if a.glide > 0.0 { 20.0 } else { 45.0 }) { 1.0 } else if a.vert < (if a.glide < 0.0 { -20.0 } else { -45.0 }) { -1.0 } else { 0.0 };
        a.g_t = clamp(-a.need, self.g_fast, self.g_slow);
        let d_g = a.g_t - m.ad.gamma;
        a.cue_pitch = if m::abs(d_g) > 1.5 * DEG { -m::sign(d_g) } else { 0.0 };
        self.at.tgt = self.v_glide;
        if !m.sys.gear_handle_down && !a.gear_set && m.ias < nn(self.spec.vle, 999.0) - 5.0 * KT {
            let pays = if a.stage == Stage::Final { a.spare > 0.0 && a.way < 11000.0 }
                else { !a.ahead && a.l < 6000.0 && a.spare > (a.l + 0.25 * self.arcs) * (m::tan(self.g_gear) - m::tan(1.05 * self.g_clean)) };
            let reach = a.stage == Stage::Final && h + self.h_speed > g.along * m::tan(self.g_clean);
            if pays || (h < c.gear_h && (reach || !is_water(w, m.pos.x, m.pos.z))) {
                a.gear_set = true; m.command(Action::Gear); Self::emit(m, AssistEv::Gear, &[1.0]);
            }
        }
        // the handle is down and the legs do not move (no hydraulics): the alternate extension, once
        if m.sys.gear_handle_down && m.sys.gear < 0.98 && !a.gear_alt {
            a.gear_t = if m.sys.gear == a.gear_pos { a.gear_t + dt } else { 0.0 }; a.gear_pos = m.sys.gear;
            if a.gear_t > 1.5 { a.gear_alt = true; m.command(Action::GearAlternate); }
        }
        let fast = m.ias > self.v_glide - 2.0 * KT && a.spare > (if a.stage == Stage::Final { 40.0 } else { 0.02 * a.way + 80.0 }) && m.agl > 120.0;
        if !a.sb && !m.sys.speedbrake_cmd && fast { a.sb = true; m.command(Action::Speedbrake); Self::emit(m, AssistEv::Speedbrake, &[1.0]); }
        else if a.sb && m.sys.speedbrake_cmd && (m.ias < self.v_glide - 10.0 * KT || a.spare < 10.0 || m.agl < 100.0) { a.sb = false; m.command(Action::Speedbrake); }
    }

    /// Engines out over the sea: the heading nearest to the present one on which the glide ends on free water, NaN: none (assist.js _seaWay).
    fn sea_way(&self, m: &FixedWing, w: W, r: f64) -> f64 {
        let p = m.pos; let psi = m.ad.psi; let hh = p.y + self.h_speed; let (sx, cx) = (m::sin(psi), m::cos(psi));
        for k in 0..=10 {
            let d = k as f64 * 15.0 * DEG; let h = hh - r * d * m::tan(1.25 * self.g_clean); let f = r * m::sin(d); let q = r * (1.0 - m::cos(d));
            if k > 0 && h < 150.0 { break; }
            if self.sea_ahead(w, p.x + sx * f + cx * q, p.z - cx * f + sx * q, psi + d, h) { return psi + d; }
            if k > 0 && self.sea_ahead(w, p.x + sx * f - cx * q, p.z - cx * f - sx * q, psi - d, h) { return psi - d; }
        }
        f64::NAN
    }

    /// Engines out: a glide of h metres straight on from (x0, z0) on psi ends on the water, with nothing in its way before (assist.js _seaAhead).
    fn sea_ahead(&self, w: W, x0: f64, z0: f64, psi: f64, h: f64) -> bool {
        let (sx, sz) = (m::sin(psi), -m::cos(psi)); let s = h / m::tan(self.g_clean);
        if !is_water(w, x0, z0) { return false; }
        let d0 = m::max2(s - 4000.0, 0.0);
        // (every 400 m first, then between them, down to 25 m: assist.js)
        for b in [16u32, 8, 4, 2, 1] {
            let mut i = if b == 16 { 0 } else { b };
            loop {
                let d = d0 + 25.0 * i as f64;
                if d > s + 2000.0 { break; }
                let (x, z) = (x0 + sx * d, z0 + sz * d); let y = m::max2((s + 300.0 - d) * 0.06, 4.0);
                if (d > s + 600.0 && !is_water(w, x, z)) || top_at(w, x, z) > y { return false; }
                if b > 1 { if let Some(ww) = w.as_mut() { if ww.caps().hit_test && ww.hit_test(x, y, z, 80.0).is_some() { return false; } } }   // (every 50 m, 76 m to each side: the wings, pylons between the points, and a way that is not quite the planned one)
                i += if b == 16 { 16 } else { 2 * b };
            }
        }
        true
    }

    /// Engines out: the runway end the height fits best (assist.js _pickGlide).
    fn pick_glide(&mut self, m: &FixedWing, w: W) -> Option<RunwayEnd> {
        let ends = w.as_ref()?.runway_ends();
        if self.v_prev < 0.0 { self.glide_band(m, 1.0); }
        let c = self.c; let v = m::max2(m.ad.v, 30.0); let r = 1.1 * clamp((v * v) / (G0 * m::tan(c.bank * DEG)), 800.0, 4000.0);
        // just after the lift-off: the runway still below, straight ahead
        let under = if m.agl < 120.0 { runway_under(ends, m.pos.x, m.pos.z, m.ad.psi) } else { None };
        if let Some(i) = under { return Some(ends[i]); }
        let mut g = Geo::default();
        let mut best = None; let mut best_score = f64::NEG_INFINITY;
        for e in ends.iter() {
            if !is_landing_end(e, c.min_runway) { continue; }
            approach_geometry(e, m.pos.x, m.pos.z, &mut g);
            let psi = wrap_pi(m.ad.psi - e.course); let h = m.pos.y - m.gear_height - e.elevation + self.h_speed;
            let aligned = g.along > 1800.0 && m::abs(g.lateral) < 300.0 && m::abs(psi) < 30.0 * DEG;
            let left = if aligned { h - (g.along - c.aim_g) * m::tan(self.g_gear) } else { self.glide_fit(-g.along, g.lateral, psi, r, h, 20.0) };
            let way = m::hypot2(g.along, g.lateral);
            let score = -way - (if left < 0.0 { -20.0 * left } else { 10.0 * m::max2(0.0, left - (if aligned { 0.05 * way } else { 100.0 })) })
                - 10.0 * m::max2(0.0, c.stop_len - (e.length - or(e.displaced, 0.0)));
            if score > best_score { best_score = score; best = Some(*e); }
        }
        // an airliner over the sea and no runway in reach: down onto the water, straight on or turned to where it is free (assist.js _pickGlide)
        if let Some(e) = best {
            if !self.fighter && is_water(w, m.pos.x, m.pos.z) {
                approach_geometry(&e, m.pos.x, m.pos.z, &mut g);
                let k = m::min2(1.0, self.v_glide / m.ias);
                if self.glide_fit(-g.along, g.lateral, wrap_pi(m.ad.psi - e.course), r * k * k, m.pos.y - m.gear_height - e.elevation + self.h_speed, 20.0) < -20.0 {
                    self.sea_psi = self.sea_way(m, w, r * k * k);
                    if !self.sea_psi.is_nan() { return None; }
                }
            }
        }
        best
    }

    fn approach_config(&mut self, m: &mut FixedWing, a: &mut FwApp, dt: f64, g: &Geo) {
        let c = self.c;
        let v = m.v_speeds;
        let vle999 = nn(self.spec.vle, 999.0);
        let d_thr = if a.far { f64::INFINITY } else if a.own { m::max2(g.dist_threshold, m::abs(g.lateral) - OWN_BESIDE) } else { g.dist_threshold };
        let fin = a.stage == Stage::Final && d_thr < 20000.0;
        let mut tgt;
        if m.sys.gear_handle_down && m.sys.flap_index >= nn(self.spec.landing_flap_index, 0.0) { tgt = or(v.vapp, v.vls + 5.0 * KT) + 5.0 * KT; }
        else if self.fighter { tgt = if m.sys.gear_handle_down { or(v.vapp, 70.0) + 10.0 * KT } else { m::min2(c.app_kt * KT, vle999 - 25.0 * KT) }; }
        else { tgt = m::max2(or(v.vls, 60.0) + 12.0 * KT, or(v.vapp, 60.0) + 5.0 * KT); }
        if !fin && !m.sys.gear_handle_down { tgt = m::max2(tgt, min3(c.app_kt * KT, or(v.vls, 60.0) + 50.0 * KT, vle999 - 25.0 * KT)); }
        if a.stage == Stage::Final { self.at.bias = m::min2(or(self.at.bias, 0.0), if m.agl < 100.0 { 0.0 } else { 10.0 * KT }); }
        tgt += or(self.at.bias, 0.0);
        self.at.tgt = clamp(tgt, or(v.vls, 50.0) + 2.0 * KT, nn(self.spec.vmo, 300.0) - 10.0 * KT);
        // configuration
        // with the autopilot on: no speedbrake, gear and flaps only where it can still take the glide path (assist.js)
        if m.autopilot.on {
            if a.sb { a.sb = false; if m.sys.speedbrake_cmd { m.command(Action::Speedbrake); } }
            if m.pos.y - g.gs_alt > 1000.0 { return; }
        }
        if !m.sys.gear_handle_down && !a.gear_set && (a.stage == Stage::Final || d_thr < 8000.0) && d_thr < 12000.0 && m.ias < (vle999 - 5.0 * KT) {
            a.gear_set = true; m.command(Action::Gear); Self::emit(m, AssistEv::Gear, &[1.0]);
        }
        if !self.fighter {
            a.cfg_t -= dt;
            if a.cfg_t <= 0.0 {
                let n = self.spec.vfe.len();
                let k = m.sys.flap_index; let k_l = nn(self.spec.landing_flap_index, (n as f64) - 1.0);
                if k < k_l && (fin || d_thr < 15000.0) {
                    let next = (k as usize) + 1;
                    let vfe_next = match self.spec.vfe.get(next) { Some(&Some(x)) if truthy(x) => x, _ => f64::INFINITY };
                    if m.ias < vfe_next - 6.0 * KT { m.command(Action::FlapsDown); a.cfg_t = 3.0; Self::emit(m, AssistEv::Flaps, &[next as f64]); }
                }
            }
        }
        if !m.autopilot.on && !a.sb && !m.sys.speedbrake_cmd && m.ias > self.at.tgt + 20.0 * KT && m.agl > 150.0 { a.sb = true; m.command(Action::Speedbrake); Self::emit(m, AssistEv::Speedbrake, &[1.0]); }
        else if a.sb && m.sys.speedbrake_cmd && (m.ias < self.at.tgt + 5.0 * KT || m.agl < 150.0) { a.sb = false; m.command(Action::Speedbrake); }
    }

    // -------------------------------------------------------------------------------------------- substep law
    /// Assisted flight law (the autopilot update with the autopilot off, every sub-step): writes m.ap_out.
    pub fn law(&mut self, m: &mut FixedWing, h: f64, inp: &Input) {
        if !self.on || self.phase != Phase::Flight || m.wow { return; }
        let c = self.c; let ad = m.ad;
        let v = m::max2(ad.v, 30.0);
        if self.law_t < 0.0 || m.time - self.law_t > 0.1 { self.g_ref = ad.gamma; self.phi_ref = None; self.at.prev = -1.0; }
        self.law_t = m.time;
        // ---- pitch
        let mut sp = if m::abs(inp.pitch) > 0.04 { clamp(inp.pitch, -1.0, 1.0) } else { 0.0 };
        if sp < 0.0 && m.sys.gear_handle_down && m.agl < 30.0 { sp *= 0.3; }
        let mut gdot = 0.0;
        if self.app.is_some() {
            gdot = sp * c.gdot * DEG;
            self.g_ref += gdot * h + (1.0 - m::abs(sp)) * clamp(self.g_t - self.g_ref, -self.g_slew * h, self.g_slew * h);
            self.rel_p = if truthy(sp) { 0.0 } else { self.rel_p + h };
        } else if truthy(sp) { self.rel_p = 0.0; gdot = sp * c.gdot * DEG; self.g_ref += gdot * h; }
        else {
            self.rel_p += h;
            if self.rel_p > self.rel_delay_p { self.g_ref = move_toward(self.g_ref, self.g_t, self.g_slew * h); }
        }
        self.g_ref = clamp(self.g_ref, ad.gamma - 4.0 * DEG, ad.gamma + 4.0 * DEG);
        let a0 = m::max2(ad.alpha, 0.0);
        let mut g_hi = min3(c.g_max * DEG, self.th_max - a0, self.g_ceil);
        let g_lo = max3((if self.dead { -20.0 } else { c.g_min }) * DEG, (if self.dead { -22.0 } else { c.pitch_down }) * DEG - ad.alpha, self.g_floor);   // (engines out: the nose down is all the speed there is)
        if g_hi < g_lo { g_hi = g_lo; }
        self.g_ref = clamp(self.g_ref, g_lo, g_hi);
        let kg = self.kg * (if m.sys.gear_handle_down && m.agl < 20.0 { 1.8 } else { 1.0 });
        let mut n = m.n_level(ad.gamma, ad.phi, true) + (v * kg * (self.g_ref - ad.gamma)) / G0;
        if truthy(sp) && self.g_ref > g_lo && self.g_ref < g_hi { n += (v * gdot) / G0; }
        n = m::min2(n, self.n_alpha);
        n = clamp(n, c.n_min, c.n_max);
        // ---- roll
        let mut sr = if m::abs(inp.roll) > 0.04 { clamp(inp.roll, -1.0, 1.0) } else { 0.0 };
        self.last_roll = sr;
        if matches!(self.app, Some(a) if a.stage == Stage::Final) && m.agl < 60.0 { sr *= 0.5; }
        let (bmax, p_max) = (self.bank_max, c.p_rate * DEG);
        let mut p;
        if self.app.is_some() {
            p = sr * p_max + (1.0 - m::abs(sr)) * 0.8 * (clamp(self.phi_t, -bmax, bmax) - ad.phi);
            self.rel_r = if truthy(sr) { 0.0 } else { self.rel_r + h }; self.phi_ref = None;
            let room = bmax - m::sign(sr) * ad.phi;
            if truthy(sr) && room < 10.0 * DEG { p = if m::sign(p) == m::sign(sr) { m::sign(sr) * m::min2(m::abs(p), m::max2(0.0, room) * 1.5) } else { p }; }
        } else if truthy(sr) {
            self.rel_r = 0.0; self.phi_ref = None;
            p = sr * p_max;
            let room = bmax - m::sign(sr) * ad.phi;
            if room < 10.0 * DEG { p = m::sign(sr) * m::min2(m::abs(p), m::max2(0.0, room) * 1.5); }
        } else {
            self.rel_r += h;
            let mut pr = match self.phi_ref { Some(x) => x, None => clamp(ad.phi, -bmax, bmax) };
            if self.rel_r > self.rel_delay_r { pr = move_toward(pr, clamp(self.phi_t, -bmax, bmax), self.level_rate * h); }
            pr = clamp(pr, -bmax, bmax);
            self.phi_ref = Some(pr);
            p = 0.8 * (pr - ad.phi);
        }
        if ad.phi > bmax { p = m::min2(p, 0.8 * (bmax - ad.phi)); }
        else if ad.phi < -bmax { p = m::max2(p, 0.8 * (-bmax - ad.phi)); }
        p = clamp(p, -p_max, p_max);
        let out = &mut m.ap_out;
        out.active = true; out.n_cmd = Some(n); out.p_cmd = Some(p); out.pedal = None; out.ground_pitch = None;
        // ---- thrust
        let mut power = self.power;
        let top = self.top_power(m, clamp((or(m.v_speeds.vapp, 0.0) + 12.0 - m::min2(self.at.tgt, m.ad.ias)) / 4.0, 0.0, 1.0));
        let at = &mut self.at;
        if at.on && power.is_none() {
            let ias = m.ad.ias;
            if at.prev >= 0.0 { at.rate += (((ias - at.prev) / h) - at.rate) * m::min2(1.0, h / 0.6); }
            at.prev = ias;
            let e = at.tgt - ias;
            at.i = clamp(at.i + 0.012 * e * h, 0.0, top);
            power = Some(clamp(at.i + 0.05 * e - 0.25 * at.rate, 0.0, top));
        }
        m.ap_out.power = power;
    }
}

impl FixedWing {
    /// `setAssist(on)`: creates the layer on the first switch-on; returns whether the layer exists.
    pub fn set_assist(&mut self, on: bool) -> bool {
        if on && self.assist.is_none() { self.assist = Some(FwAssist::new(self)); }
        if let Some(mut a) = self.assist.take() { a.set_enabled(self, on); self.assist = Some(a); true } else { false }
    }

    /// `assist.requestApproach(world, want)`; false without the layer (JS: no `assist` object to call). want: runway end ids, empty = none.
    pub fn assist_request_approach(&mut self, mut world: Option<&mut dyn crate::world::World>, want: &[f64]) -> bool {
        let Some(mut a) = self.assist.take() else { return false; };
        let r = a.request_approach(self, &mut world, want);
        self.assist = Some(a);
        r
    }

    /// `assist.cancelApproach(silent)`.
    pub fn assist_cancel_approach(&mut self, silent: bool) {
        if let Some(mut a) = self.assist.take() { a.cancel_approach(self, silent); self.assist = Some(a); }
    }

    pub(crate) fn assist_reset(&mut self) {
        if let Some(mut a) = self.assist.take() { a.reset(self); self.assist = Some(a); }
    }

    pub(crate) fn assist_input(&mut self, dt: f64, raw: &Input, w: W) -> Input {
        let mut a = self.assist.take().unwrap();
        let r = a.input(self, dt, raw, w);
        self.assist = Some(a);
        r
    }

    pub(crate) fn assist_law(&mut self, h: f64, inp: &Input) {
        let mut a = self.assist.take().unwrap();
        a.law(self, h, inp);
        self.assist = Some(a);
    }
}

// ================================================================================================ helicopter
#[derive(Clone, Copy, Debug)]
pub struct HApp {
    pub stage: Stage, pub t: f64, pub dist: f64, pub dir: f64, pub glide: f64, pub vert: f64, pub lateral: f64, pub water: bool,
    /// undefined → 0 / false until written
    pub clear_t: f64, pub blocked: bool, pub flat: bool,
}

impl HApp {
    fn new(stage: Stage) -> HApp { HApp { stage, t: 0.0, dist: 0.0, dir: 0.0, glide: 0.0, vert: 0.0, lateral: 0.0, water: false, clear_t: 0.0, blocked: false, flat: false } }
}

#[derive(Clone, Copy, Debug)]
pub struct HeliAssist {
    pub on: bool,
    pub out: HInput,
    /// `this.at = { on: false }` (never switched on for the helicopter)
    pub at_on: bool,
    pub phase: Phase, pub cue: Cue, pub prot: Prot, pub prot_t: f64,
    pub app: Option<HApp>,
    pub lift_t: f64, pub fwd_t: f64, pub last_lever: f64, pub air_t: f64,
    /// undefined → 0 / false until written
    pub rel_r: f64, pub col_raised: bool, pub park: bool, pub hand: f64, pub agl0: f64, pub rise: f64,
    /// the vertical acceleration (m/s², over 0.15 s) and the speed it came from (NaN: none yet)
    pub az: f64, pub vz0: f64,
}

impl HeliAssist {
    pub fn new() -> HeliAssist {
        let mut a = HeliAssist {
            on: false, out: HInput::default(), at_on: false, phase: Phase::Ground, cue: Cue::None, prot: Prot::None, prot_t: 0.0,
            app: None, lift_t: 0.0, fwd_t: 0.0, last_lever: 0.0, air_t: 0.0, rel_r: 0.0, col_raised: false, park: false, hand: 0.0, az: 0.0, vz0: f64::NAN, agl0: f64::NAN, rise: 0.0,
        };
        a.reset();
        a
    }

    fn emit(m: &mut HelicopterModel, t: AssistEv, a: &[f64]) { m.emit(Ev::Assist, t as u16, a); }

    pub fn set_enabled(&mut self, m: &mut HelicopterModel, on: bool) {
        if on == self.on { return; }
        self.on = on;
        if !on { self.cancel_approach(m, true); self.cue = Cue::None; self.prot = Prot::None; }
        self.vz0 = f64::NAN; self.agl0 = f64::NAN;
        self.phase = if m.on_ground { Phase::Ground } else { Phase::Flight };
    }

    pub fn reset(&mut self) {
        self.phase = Phase::Ground; self.cue = Cue::None; self.prot = Prot::None; self.prot_t = 0.0;
        self.app = None; self.lift_t = 0.0; self.fwd_t = 0.0; self.last_lever = 0.0; self.air_t = 0.0; self.park = false; self.col_raised = false; self.az = 0.0; self.vz0 = f64::NAN; self.hand = 0.0; self.agl0 = f64::NAN; self.rise = 0.0;
    }

    pub fn request_approach(&mut self, m: &mut HelicopterModel) -> bool {
        if !self.on || m.crashed || m.on_ground { Self::emit(m, AssistEv::NoRunway, &[0.0]); return false; }
        if !m.afcs.ap.on { m.command(HAction::Autopilot); }
        if !m.afcs.ap.on { Self::emit(m, AssistEv::NoRunway, &[1.0]); return false; }
        if m.afcs.ap.mode == HMode::Nav { let nav = m.afcs.nav.take(); let s = m.sens; m.afcs.engage(&s); m.afcs.nav = nav; }
        // the guided hover to the route's last point stays as it is: it flies on to the point and lands there
        self.app = Some(HApp { flat: true, ..HApp::new(Stage::Slow) });
        Self::emit(m, AssistEv::Approach, &[f64::NAN, Via::Button as u8 as f64]);
        true
    }

    pub fn cancel_approach(&mut self, m: &mut HelicopterModel, silent: bool) {
        if self.app.is_none() { return; }
        self.app = None;
        let agl = m.agl;
        let ap = &mut m.afcs.ap;
        if ap.on && ap.mode == HMode::Hover && ap.radar && ap.altitude < 0.5 { ap.altitude = m::max2(agl, 5.0); }
        if !silent { Self::emit(m, AssistEv::Approach, &[f64::NAN, f64::NAN, 1.0]); }
    }

    /// Input filter (HelicopterModel.step). May move the collective lever (`raw.throttle`). Returns true when the model
    /// flies `self.out` (the JS returns `o`), false for `raw`.
    pub fn input(&mut self, m: &mut HelicopterModel, dt: f64, raw: &mut HInput, w: W) -> bool {
        if m.crashed || dt <= 0.0 { return false; }
        let ground = m.on_ground || m.wow > 0.5;
        let lever = clamp(if is_finite(raw.throttle) { raw.throttle } else { 0.0 }, 0.0, 1.0);
        self.cue = Cue::None; let mut prot = Prot::None;
        self.az = if self.vz0.is_nan() { 0.0 } else { self.az + ((m.vertical_speed - self.vz0) / dt - self.az) * m::min2(1.0, dt / 0.15) };
        self.vz0 = m.vertical_speed;
        // how fast the ground below rises towards it (a slope flown at)
        self.rise = if self.agl0.is_nan() { 0.0 } else { self.rise + (clamp(m.vertical_speed - (m.agl - self.agl0) / dt, -20.0, 20.0) - self.rise) * m::min2(1.0, dt / 0.3) };
        self.agl0 = m.agl;
        // how far the player's hand has moved the lever one way (assist.js)
        let d = lever - m.lever_written.unwrap_or(self.last_lever);   // (from where the model wrote it last: that is not the hand)
        self.hand = if m.afcs.ap.on && !ground { 0.0 } else { move_toward((if d * self.hand < 0.0 { 0.0 } else { self.hand }) + d, 0.0, 0.05 * dt) };
        let powered = m.fuel > 0.0 && m.engines.iter().any(|e| e.running);
        if ground {
            self.air_t = 0.0;
            if self.app.is_some() && !m.afcs.ap.on { self.app = None; self.park = true; Self::emit(m, AssistEv::Landed, &[f64::NAN]); }
            if !powered { self.phase = Phase::Ground; }   // (no engine: no word of a lift-off)
            else if m.afcs.ap.on {
                // (just set down by the hold, still on: the lever it moves is no lift-off; pulled up by hand it goes up again, assist.js)
                if lever < 0.1 { self.cue = Cue::Lift; }
                let ap = &mut m.afcs.ap;
                if (self.phase == Phase::Lift || self.hand > 0.04) && ap.mode == HMode::Hover && ap.radar && ap.altitude < 8.0 {
                    self.app = None; ap.altitude = 8.0; self.phase = Phase::Hover; Self::emit(m, AssistEv::Hover, &[]);
                } else if self.phase != Phase::Hover || ap.altitude < 8.0 { self.phase = Phase::Ground; }
            } else if self.phase != Phase::Lift {
                self.phase = Phase::Ground;
                if lever < 0.1 { self.cue = Cue::Lift; }
                if lever > 0.12 && d > 1e-4 { self.phase = Phase::Lift; self.lift_t = 0.0; self.hand = 0.0; Self::emit(m, AssistEv::TakeoffPower, &[]); }
            }
            if self.phase == Phase::Lift {
                self.lift_t += dt;
                let target = m.afcs.hover_trim.collective + 0.07;
                if self.hand < -0.04 { self.phase = Phase::Ground; }
                else if lever < target { raw.throttle = m::min2(target, lever + 0.3 * dt); }
                if self.lift_t > 20.0 { self.phase = Phase::Ground; }
            }
        } else {
            self.air_t += dt;
            if self.air_t > 0.5 { self.park = false; }
            if self.phase == Phase::Lift || self.phase == Phase::Ground {
                if self.phase == Phase::Lift {
                    let target = m.afcs.hover_trim.collective + 0.07;
                    if !m.afcs.ap.on {
                        if lever < target { raw.throttle = m::min2(target, lever + 0.3 * dt); }
                        if m.wow < 0.3 && m.agl > 1.0 { m.command(HAction::Autopilot); }
                    }
                    if m.afcs.ap.on {   // (the hold has the lever from here on)
                        let ap = &mut m.afcs.ap;
                        if ap.mode == HMode::Hover && ap.radar { ap.altitude = m::max2(ap.altitude, 8.0); }
                        self.phase = Phase::Hover; Self::emit(m, AssistEv::Hover, &[]);
                    }
                    if self.air_t > 6.0 && self.phase == Phase::Lift { self.phase = Phase::Flight; }
                } else { self.phase = Phase::Flight; }
            }
            if self.phase == Phase::Hover && !m.afcs.ap.on { self.phase = Phase::Flight; }
            if self.phase == Phase::Hover && m.afcs.ap.on && m.afcs.ap.mode == HMode::Hover && self.app.is_none() {
                self.fwd_t = if or(raw.pitch, 0.0) < -0.7 { self.fwd_t + dt } else { 0.0 };
                if self.fwd_t > 2.5 && m::hypot2(m.sens.gs_f, m.sens.gs_r) > 7.0 && m.agl > 25.0 {
                    m.command(HAction::Autopilot); self.phase = Phase::Flight; self.fwd_t = 0.0; Self::emit(m, AssistEv::Forward, &[]);
                }
            }
            if self.app.is_some() { self.landing_frame(m, dt, w); }
            let ap = m.afcs.ap;
            if ap.on && ap.mode == HMode::Hover && ap.radar && self.app.is_none() {
                if ap.altitude < 2.5 && ap.altitude > -0.5 && !is_water(w, m.pos.x, m.pos.z) {
                    self.app = Some(HApp::new(Stage::Descend));
                    Self::emit(m, AssistEv::Approach, &[f64::NAN, Via::Lever as u8 as f64]);
                }
            }
            if m.afcs.ap.on { Self::hold_floor(m, w); }
            if m.afcs.ap.on && m.afcs.ap.mode == HMode::Hover && m.agl < 5.0 {
                let k = clamp((m.agl - 1.0) / 4.0, 0.2, 1.0);
                let o = &mut self.out;
                o.pitch = or(raw.pitch, 0.0) * k; o.roll = or(raw.roll, 0.0) * k; o.yaw = or(raw.yaw, 0.0);
                o.brake = or(raw.brake, 0.0); o.throttle = raw.throttle;
                self.last_lever = clamp(if is_finite(raw.throttle) { raw.throttle } else { 0.0 }, 0.0, 1.0);
                if prot != Prot::None { self.prot = prot; self.prot_t = 1.0; } else { self.prot_t -= dt; if self.prot_t <= 0.0 { self.prot = Prot::None; } }
                return true;
            }
        }
        // ---- protections with the hold off
        let mut res_o = false;
        if !ground && !m.afcs.ap.on {
            // (measured to the ground: a slope rising under it closes in as a descent does)
            let (agl, vz) = (m.agl, m.vertical_speed - clamp(self.rise - 1.0, 0.0, 12.0));
            let over_water = is_water(w, m.pos.x, m.pos.z);
            let fast = m::hypot2(m.velocity.x, m.velocity.z) > 12.0;
            let mut vz_min = -(0.8 + m::sqrt(3.0 * m::max2(agl - 2.0, 0.0)));
            if agl < 40.0 {
                let floor = if over_water { if agl < 6.0 { 0.5 } else { -(0.5 + 0.1 * agl) } }
                    else if fast { -m::max2(0.0, (agl - 15.0) * 0.15) } else { -(1.0 + 0.3 * agl) };
                vz_min = m::max2(vz_min, floor);
            } else if over_water || fast { vz_min = m::max2(vz_min, -m::sqrt((if over_water { 20.25 } else { 14.0625 }) + 2.4 * (agl - 40.0))); }
            // (power off — both engines out or no fuel — the collective holds the rotor speed: raising it bleeds NR
            // and turns an autorotation flare into a drop; the protection is for a descent the engines can stop)
            if powered && vz < vz_min && m.torque < 1.02 && m.rotor_rpm > 0.97 {
                // up to 3.2 m/s² of braking, harder only where the ground is too near for that (assist.js)
                let need = (vz * vz) / (2.0 * m::max2(agl - 1.5, 0.5)); let own = or(raw.throttle, 0.0);
                let acc = m::max2(m::min2(1.5 * (vz_min - vz) + 0.5, 3.2), m::min2(1.3 * need, 9.0));
                raw.throttle = clamp(m::max2(own, m.collective) + clamp(0.12 * (acc - self.az), -0.3, 1.2) * dt, own, 1.0);
                prot = Prot::Sink; self.col_raised = true; self.hand = 0.0;
            } else if self.col_raised && !powered {
                self.col_raised = false;   // (power lost after a save: the lever is the player's again, for the autorotation)
            } else if self.col_raised {
                let hover = m.afcs.hover_trim.collective;
                let lev = or(raw.throttle, 0.0);
                if self.hand > 0.04 || lev < self.last_lever - 0.02 || lev <= hover { self.col_raised = false; }
                else if vz > 0.5 { raw.throttle = m::max2(hover, lev - 0.08 * dt); }
            }
            let o = &mut self.out;
            o.pitch = clamp(or(raw.pitch, 0.0), -1.0, 1.0); o.roll = clamp(or(raw.roll, 0.0), -1.0, 1.0);
            o.yaw = or(raw.yaw, 0.0); o.brake = or(raw.brake, 0.0); o.throttle = raw.throttle;
            let (th, ph, agl2) = (m.pitch, m.roll, m.agl);
            let low = agl2 < 15.0;
            // (power off: the autorotation flare needs its nose-up attitude down to a few metres — 20° to 6 m, then down to
            // 10° at 3 m for the touchdown attitude; nose down and with power the step at 15 m as before)
            let p_dn = if low { 10.0 } else { 20.0 };
            let p_up = if powered { p_dn } else { 10.0 + 10.0 * clamp((agl2 - 3.0) / 3.0, 0.0, 1.0) };
            let r_lim = if low { 12.0 } else { 30.0 };
            if th > p_up - 3.0 && o.pitch > 0.0 { o.pitch = 0.0; if prot == Prot::None { prot = Prot::Pitch; } }
            if th < -p_dn + 3.0 && o.pitch < 0.0 { o.pitch = 0.0; if prot == Prot::None { prot = Prot::Pitch; } }
            if th > p_up { o.pitch = -clamp(0.06 * (th - p_up), 0.0, 0.5); }
            if th < -p_dn { o.pitch = clamp(0.06 * (-p_dn - th), 0.0, 0.5); }
            if m::abs(ph) > r_lim - 3.0 && m::sign(o.roll) == m::sign(ph) { o.roll = 0.0; if prot == Prot::None { prot = Prot::Bank; } }
            if m::abs(ph) > r_lim { o.roll = -m::sign(ph) * clamp(0.05 * (m::abs(ph) - r_lim), 0.0, 0.5); }
            self.rel_r = if m::abs(or(raw.roll, 0.0)) > 0.04 { 0.0 } else { or(self.rel_r, 0.0) + dt };
            let lean = ph - lerp(m.afcs.hover_trim.phi, m.afcs.ph_trim_f, smoothstep(15.0, 28.0, m.sens.v)) / DEG;   // (level = the bank that flies straight, see assist.js)
            if self.rel_r > 1.5 && m::abs(lean) > 3.0 && m::abs(ph) <= r_lim { o.roll = clamp(-0.02 * lean, -0.35, 0.35); }
            if agl2 < 40.0 && m.vertical_speed < -3.0 && th < 0.0 { o.pitch = m::max2(o.pitch, clamp(0.05 * -th, 0.0, 0.6)); if prot == Prot::None { prot = Prot::Terrain; } }
            if agl2 < 25.0 && th < -3.0 && m::hypot2(m.velocity.x, m.velocity.z) > 12.0 { o.pitch = m::max2(o.pitch, clamp(0.05 * (-3.0 - th), 0.0, 0.5)); if prot == Prot::None { prot = Prot::Terrain; } }
            res_o = true;
        } else if !ground && m.afcs.ap.mode != HMode::Hover && (m::abs(or(raw.pitch, 0.0)) > 0.04 || m::abs(or(raw.roll, 0.0)) > 0.04) {
            // ---- the forward hold: the stick turns the attitude it keeps, without a limit of its own (assist.js)
            let o = &mut self.out;
            o.pitch = clamp(or(raw.pitch, 0.0), -1.0, 1.0); o.roll = clamp(or(raw.roll, 0.0), -1.0, 1.0);
            o.yaw = or(raw.yaw, 0.0); o.brake = or(raw.brake, 0.0); o.throttle = raw.throttle;
            let (th, ph, near) = (m.pitch, m.roll, clamp((m.agl - 15.0) / 45.0, 0.0, 1.0));
            let p_dn = 10.0 + 10.0 * near;
            let p_up = if powered { p_dn } else { 10.0 + 10.0 * clamp((m.agl - 3.0) / 3.0, 0.0, 1.0) };
            let r_lim = 12.0 + 18.0 * near;
            let (lon, lat) = (o.pitch != 0.0, o.roll != 0.0);
            if th > p_up - 3.0 && o.pitch > 0.0 { o.pitch = 0.0; prot = Prot::Pitch; }
            if th < -p_dn + 3.0 && o.pitch < 0.0 { o.pitch = 0.0; prot = Prot::Pitch; }
            if lon && th > p_up { o.pitch = -clamp(0.06 * (th - p_up), 0.0, 0.5); }
            if lon && th < -p_dn { o.pitch = clamp(0.06 * (-p_dn - th), 0.0, 0.5); }
            if m::abs(ph) > r_lim - 3.0 && m::sign(o.roll) == m::sign(ph) { o.roll = 0.0; if prot == Prot::None { prot = Prot::Bank; } }
            if lat && m::abs(ph) > r_lim { o.roll = -m::sign(ph) * clamp(0.05 * (m::abs(ph) - r_lim), 0.0, 0.5); }
            if lon && th < 0.0 && m.vertical_speed < -m::max2(1.5, 0.15 * (m.agl - 8.0)) { o.pitch = m::max2(o.pitch, clamp(0.05 * -th, 0.0, 0.6)); if prot == Prot::None { prot = Prot::Terrain; } }
            if lon && m.agl < 25.0 && th < -3.0 && m::hypot2(m.velocity.x, m.velocity.z) > 12.0 { o.pitch = m::max2(o.pitch, clamp(0.05 * (-3.0 - th), 0.0, 0.5)); if prot == Prot::None { prot = Prot::Terrain; } }
            res_o = true;
        }
        if ground && self.park && self.phase != Phase::Lift {
            let o = &mut self.out;
            o.pitch = or(raw.pitch, 0.0); o.roll = or(raw.roll, 0.0); o.yaw = or(raw.yaw, 0.0); o.brake = 1.0; o.throttle = raw.throttle;
            res_o = true;
        }
        if prot != Prot::None { self.prot = prot; self.prot_t = 1.0; } else { self.prot_t -= dt; if self.prot_t <= 0.0 { self.prot = Prot::None; } }
        self.last_lever = clamp(if is_finite(raw.throttle) { raw.throttle } else { 0.0 }, 0.0, 1.0);
        res_o
    }

    /// The height the hold keeps, which the lever moves: not down into the water (a deck over it carries), nor in forward flight into the ground.
    fn hold_floor(m: &mut HelicopterModel, w: W) {
        let (x, y, z, agl) = (m.pos.x, m.pos.y, m.pos.z, m.agl);
        let ap = &mut m.afcs.ap;
        if ap.mode == HMode::Cruise { ap.altitude = m::max2(ap.altitude, y - agl + clamp(agl, 8.0, 15.0)); }
        else if ap.mode == HMode::Hover && ap.radar && ap.altitude < 4.0 && is_water(w, x, z) {
            let g = ground_at(w, x, z);
            let deck = obstacle_height(w, x, z).map_or(false, |o| is_finite(o) && o > g && y >= o - 1.2);
            if !deck { ap.altitude = 4.0; }
        }
    }

    fn landing_frame(&mut self, m: &mut HelicopterModel, dt: f64, w: W) {
        let mut a = self.app.unwrap();
        a.t += dt;
        if !m.afcs.ap.on { self.app = None; Self::emit(m, AssistEv::Approach, &[f64::NAN, f64::NAN, 1.0]); return; }
        let gs = m::hypot2(m.sens.gs_f, m.sens.gs_r);
        a.water = is_water(w, m.pos.x, m.pos.z);
        let mode = m.afcs.ap.mode;
        if mode == HMode::Cruise || mode == HMode::Nav {
            a.stage = Stage::Slow; m.afcs.ap.speed = move_toward(m.afcs.ap.speed, 0.0, 3.0 * dt);
            // the hold's air -> ground blend follows the slowing command; the command at zero in a wind: hover hold
            // (assist.js; no effect without wind)
            let bl = hold_blend_at(m.afcs.ap.speed);
            if mode == HMode::Cruise { if let Some(ub) = m.afcs.u_b { if ub > bl { m.afcs.u_b = Some(bl); } } }
            if mode == HMode::Cruise && m.afcs.ap.speed == 0.0 && m.wx.as_ref().map_or(false, |w| w.windy) { m.afcs.to_hover = true; }
            self.app = Some(a); return;
        }
        if mode != HMode::Hover { self.app = Some(a); return; }
        if a.water {
            if a.stage != Stage::Water { a.stage = Stage::Water; Self::emit(m, AssistEv::Water, &[]); }
            let ap = &mut m.afcs.ap;
            if ap.radar && ap.altitude < 8.0 { ap.altitude = 8.0; }
            self.app = Some(a); return;
        }
        a.clear_t = or(a.clear_t, 0.0) - dt;
        if a.clear_t <= 0.0 { a.clear_t = 0.5; a.blocked = !Self::clear_below(m, w) || (a.flat && Self::steep(m, w, a.blocked)); }
        if a.blocked {
            if a.stage != Stage::Blocked { a.stage = Stage::Blocked; Self::emit(m, AssistEv::Obstacle, &[]); }
            let agl = m.agl;
            let ap = &mut m.afcs.ap;
            if ap.radar && ap.altitude < m::max2(agl, 8.0) { ap.altitude = m::max2(agl, 8.0); }
            self.app = Some(a); return;
        }
        if gs > 2.5 && a.stage != Stage::Descend { a.stage = Stage::Slow; self.app = Some(a); return; }
        if !m.afcs.ap.radar { a.stage = Stage::Descend; m.afcs.ap.altitude = m::min2(m.afcs.ap.altitude, (m.pos.y - m.agl) + 60.0); self.app = Some(a); return; }
        a.stage = Stage::Descend;
        if gs > 2.0 && m.agl < 5.0 { m.afcs.ap.altitude = 3.0; a.vert = m.agl; self.app = Some(a); return; }   // (moved sideways by the player, assist.js)
        m.afcs.ap.altitude = -1.0;
        a.vert = m.agl;
        self.app = Some(a);
    }

    /// The ground 12 m around the rotor's spot is 3 m higher or lower (refused once: 2.4 m).
    fn steep(m: &HelicopterModel, w: W, was: bool) -> bool {
        let Some(ww) = w.as_mut() else { return false; };
        if !ww.caps().ground { return false; }
        let (x, z) = (m.pos.x, m.pos.z); let g = ww.ground_height(x, z); let most = if was { 2.4 } else { 3.0 };
        for i in 0..8 {
            let a = i as f64 * (PI / 4.0);
            if m::abs(ww.ground_height(x + 12.0 * m::cos(a), z + 12.0 * m::sin(a)) - g) > most { return true; }
        }
        false
    }

    /// No structure within ≈ 25 m of the rotor's spot rises above the ground.
    fn clear_below(m: &HelicopterModel, w: W) -> bool {
        let Some(ww) = w.as_mut() else { return true; };
        let caps = ww.caps();
        if !caps.obstacle_height { return true; }
        let (x, z) = (m.pos.x, m.pos.z);
        let g = if caps.ground { ww.ground_height(x, z) } else { 0.0 };
        for i in 0..17 {
            let r = if i == 0 { 0.0 } else if i <= 8 { 12.0 } else { 25.0 };
            let a = ((i % 8) as f64) * (PI / 4.0);
            let o = ww.obstacle_height(x + r * m::cos(a), z + r * m::sin(a));
            if is_finite(o) && o > g + 1.5 { return false; }
        }
        true
    }
}

impl Default for HeliAssist { fn default() -> Self { HeliAssist::new() } }

impl HelicopterModel {
    /// `setAssist(on)`: creates the layer on the first switch-on; returns whether the layer exists.
    pub fn set_assist(&mut self, on: bool) -> bool {
        if on && self.assist.is_none() { self.assist = Some(HeliAssist::new()); }
        if let Some(mut a) = self.assist.take() { a.set_enabled(self, on); self.assist = Some(a); true } else { false }
    }

    pub fn assist_request_approach(&mut self) -> bool {
        let Some(mut a) = self.assist.take() else { return false; };
        let r = a.request_approach(self);
        self.assist = Some(a);
        r
    }

    pub fn assist_cancel_approach(&mut self, silent: bool) {
        if let Some(mut a) = self.assist.take() { a.cancel_approach(self, silent); self.assist = Some(a); }
    }

    pub(crate) fn assist_reset(&mut self) { if let Some(a) = self.assist.as_mut() { a.reset(); } }

    /// Returns Some(out) when the model flies the layer's output, None for the (possibly lever-moved) raw input.
    pub(crate) fn assist_input(&mut self, dt: f64, raw: &mut HInput, w: W) -> Option<HInput> {
        let mut a = self.assist.take().unwrap();
        let r = a.input(self, dt, raw, w);
        let o = a.out;
        self.assist = Some(a);
        if r { Some(o) } else { None }
    }
}
