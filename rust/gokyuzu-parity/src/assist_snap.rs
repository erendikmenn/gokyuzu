//! Assisted flight (gokyuzu_fdm::assist) in the replay: the layer's recorded fields (js/assist-scenarios.mjs
//! `fwAssistFields` / `heliAssistFields`), the 'assist' event keys and the helicopter world variants (city block, water).
use gokyuzu_fdm::assist::{Cue, Phase, Prot, Stage, Via};
use gokyuzu_fdm::autopilot::RunwayEnd;
use gokyuzu_fdm::events::{AssistEv, Event, ASSIST_EV_NAMES};
use gokyuzu_fdm::fixedwing::FixedWing;
use gokyuzu_fdm::helicopter::HelicopterModel;
use gokyuzu_fdm::world::{Span, World, WorldCaps};

fn b(x: bool) -> f64 { if x { 1.0 } else { 0.0 } }
fn ph(p: Phase) -> f64 { p as u8 as f64 }
fn cue(c: Cue) -> f64 { c as u8 as f64 }
fn prot(p: Prot) -> f64 { p as u8 as f64 }
fn stage(s: Stage) -> f64 { s as u8 as f64 }
fn via(v: Via) -> f64 { v as u8 as f64 }
fn rw_id(r: Option<RunwayEnd>) -> f64 { r.map_or(-1.0, |r| r.id as f64) }

/// Fixed-wing assist field, None for a name this module does not know.
pub fn fw_get(f: &FixedWing, name: &str) -> Option<f64> {
    let o = |x: Option<f64>| x.unwrap_or(f64::NAN);
    match name {
        "pendingThrottle" => return Some(o(f.pending_throttle)),
        "apOut.active" => return Some(b(f.ap_out.active)),
        "apOut.nCmd" => return Some(o(f.ap_out.n_cmd)),
        "apOut.pCmd" => return Some(o(f.ap_out.p_cmd)),
        "apOut.power" => return Some(o(f.ap_out.power)),
        _ => {}
    }
    if !(name.starts_with("as.") || name.starts_with("at.") || name.starts_with("out.") || name == "app" || name.starts_with("app.")) { return None; }
    let Some(a) = f.assist.as_ref() else { return Some(f64::NAN); };
    if let Some(field) = name.strip_prefix("app.") {
        let Some(p) = a.app.as_ref() else { return Some(f64::NAN); };
        return Some(match field {
            "stage" => stage(p.stage), "rw" => p.rw.id as f64, "via" => via(p.via), "gT" => p.g_t, "phiT" => p.phi_t,
            "trackCmd" => p.track_cmd, "along" => p.along, "lateral" => p.lateral, "dist" => p.dist, "vert" => p.vert, "dir" => p.dir,
            "glide" => p.glide, "cfgT" => p.cfg_t, "sb" => b(p.sb), "gearSet" => b(p.gear_set), "t" => p.t, "goAround" => b(p.go_around),
            "side" => p.side, "cueRoll" => p.cue_roll, "cuePitch" => p.cue_pitch, "gsAlt" => p.gs_alt, "top" => p.top, "round" => p.round, "trk0" => p.trk0, "bankT" => p.bank_t,
            "l" => p.l, "finalD" => p.final_d, "ahead" => b(p.ahead), "need" => p.need, "spare" => p.spare, "turn" => p.turn, "weave" => p.weave, "swing" => p.swing,
            "gearAlt" => b(p.gear_alt),
            _ => panic!("unknown field {name}"),
        });
    }
    Some(match name {
        "as.on" => b(a.on), "as.phase" => ph(a.phase), "as.cue" => cue(a.cue), "as.prot" => prot(a.prot), "as.protT" => a.prot_t,
        "as.gRef" => a.g_ref, "as.gT" => a.g_t, "as.gFloor" => a.g_floor, "as.gCeil" => a.g_ceil, "as.relP" => a.rel_p, "as.gSlew" => a.g_slew,
        "as.phiRef" => o(a.phi_ref), "as.phiT" => a.phi_t, "as.relR" => a.rel_r, "as.bankMax" => a.bank_max, "as.thMax" => a.th_max,
        "as.nAlpha" => a.n_alpha, "as.retard" => b(a.retard), "as.power" => o(a.power), "as.airT" => a.air_t, "as.gndT" => a.gnd_t,
        "as.climbout" => b(a.climbout), "as.theta0" => a.theta0,
        "as.flags" => b(a.to_set) + 2.0 * b(a.power_set) + 4.0 * b(a.over_set) + 8.0 * b(a.pull_set) + 16.0 * b(a.rot_auto)
            + 32.0 * b(a.idle_set) + 64.0 * b(a.landed_app) + 128.0 * b(a.manual_app),
        "as.rw" => rw_id(a.rw), "as.rwT" => a.rw_t, "as.lastLever" => a.last_lever, "as.lawT" => a.law_t, "as.touchT" => a.touch_t,
        "as.relDelayP" => a.rel_delay_p, "as.relDelayR" => a.rel_delay_r, "as.levelRate" => a.level_rate, "as.lastRoll" => a.last_roll,
        "as.dead" => b(a.dead), "as.vGlide" => a.v_glide, "as.gSlow" => a.g_slow, "as.gFast" => a.g_fast, "as.hSpeed" => a.h_speed,
        "as.gClean" => a.g_clean, "as.gGear" => a.g_gear, "as.gWay" => a.g_way, "as.turn1" => a.turn1,
        "at.on" => b(a.at.on), "at.tgt" => a.at.tgt, "at.I" => a.at.i, "at.rate" => a.at.rate, "at.prev" => a.at.prev,
        "at.lever0" => a.at.lever0, "at.bias" => a.at.bias,
        "out.pitch" => a.out.pitch, "out.roll" => a.out.roll, "out.yaw" => a.out.yaw, "out.throttle" => a.out.throttle, "out.brake" => a.out.brake,
        "app" => b(a.app.is_some()),
        _ => panic!("unknown field {name}"),
    })
}

/// Helicopter assist field, None for a name this module does not know.
pub fn heli_get(h: &HelicopterModel, name: &str) -> Option<f64> {
    if !(name.starts_with("as.") || name.starts_with("out.") || name == "app" || name.starts_with("app.")) { return None; }
    let Some(a) = h.assist.as_ref() else { return Some(f64::NAN); };
    if let Some(field) = name.strip_prefix("app.") {
        let Some(p) = a.app.as_ref() else { return Some(f64::NAN); };
        return Some(match field {
            "stage" => stage(p.stage), "t" => p.t, "vert" => p.vert, "water" => b(p.water), "clearT" => p.clear_t, "blocked" => b(p.blocked),
            _ => panic!("unknown field {name}"),
        });
    }
    Some(match name {
        "as.on" => b(a.on), "as.phase" => ph(a.phase), "as.cue" => cue(a.cue), "as.prot" => prot(a.prot), "as.protT" => a.prot_t,
        "as.liftT" => a.lift_t, "as.fwdT" => a.fwd_t, "as.lastLever" => a.last_lever, "as.airT" => a.air_t, "as.relR" => a.rel_r,
        "as.colRaised" => b(a.col_raised),
        "out.pitch" => a.out.pitch, "out.roll" => a.out.roll, "out.yaw" => a.out.yaw, "out.throttle" => a.out.throttle, "out.brake" => a.out.brake,
        "app" => b(a.app.is_some()),
        _ => panic!("unknown field {name}"),
    })
}

/// `assist/<type>/<JSON of the rest of the event>` as js/assist-scenarios.mjs `assistEvent` + the recorder's key.
/// names: runway end names by id; labels: flap detent labels.
pub fn event_key(e: &Event, names: &[String], labels: &[String]) -> String {
    let t = ASSIST_EV_NAMES[e.code as usize];
    let rw = |x: f64| if x.is_nan() { String::new() } else { names[x as usize].clone() };
    let tf = |x: f64| x != 0.0;
    let rest = match e.code {
        c if c == AssistEv::NoRunway as u16 => format!("{{\"why\":\"{}\"}}", if e.a[0] == 0.0 { "ground" } else { "none" }),
        c if c == AssistEv::Approach as u16 => {
            if e.a[2] == 1.0 { "{\"off\":true}".to_string() }
            else { format!("{{\"runway\":\"{}\",\"via\":\"{}\"}}", rw(e.a[0]), ["button", "gear", "lever"][e.a[1] as usize]) }
        }
        c if c == AssistEv::Gear as u16 => format!("{{\"down\":{}}}", tf(e.a[0])),
        c if c == AssistEv::Flaps as u16 => format!("{{\"label\":\"{}\"}}", labels[e.a[0] as usize]),
        c if c == AssistEv::Speedbrake as u16 => format!("{{\"on\":{}}}", tf(e.a[0])),
        c if c == AssistEv::Landed as u16 => format!("{{\"runway\":\"{}\"}}", rw(e.a[0])),
        _ => "{}".to_string(),
    };
    format!("assist/{t}/{rest}")
}

/// Helicopter world of a recording (js/record-heli.mjs `world`): the flat test world (runway strip only), with a 56 m building 20 m east of the origin ('city') or
/// water east of x = 2000 ('water') (js/assist-scenarios.mjs heliWorld).
pub struct AssistWorld { pub base: super::world::FlatWorld, kind: u8 }

impl AssistWorld {
    pub fn new(kind: Option<&str>) -> AssistWorld {
        AssistWorld { base: super::world::FlatWorld::new("test"), kind: match kind { Some("city") => 1, Some("water") => 2, _ => 0 } }
    }
}

impl World for AssistWorld {
    fn caps(&self) -> WorldCaps { self.base.caps() }
    fn ground_height(&mut self, x: f64, z: f64) -> f64 { self.base.ground_height(x, z) }
    fn is_water(&mut self, x: f64, z: f64) -> bool { if self.kind == 2 { x > 2000.0 } else { self.base.is_water(x, z) } }
    // js/record-heli.mjs: the test strip only (FlatWorld adds the SF runways of record.mjs)
    fn is_on_runway(&mut self, x: f64, z: f64) -> bool { x.abs() < 30.0 && z < 50.0 && z > -4050.0 }
    fn hit_test(&mut self, x: f64, y: f64, z: f64, r: f64) -> Option<u32> { self.base.hit_test(x, y, z, r) }
    fn obstacle_span(&mut self, x: f64, z: f64) -> Option<Span> { self.base.obstacle_span(x, z) }
    fn obstacle_height(&mut self, x: f64, z: f64) -> f64 {
        if self.kind == 1 { if (x - 20.0).abs() < 15.0 && z.abs() < 15.0 { 60.0 } else { f64::NEG_INFINITY } } else { self.base.obstacle_height(x, z) }
    }
    fn runway_ends(&self) -> &[RunwayEnd] { self.base.runway_ends() }
}
