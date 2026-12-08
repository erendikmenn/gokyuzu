//! The recorder's field names (js/record.mjs `fields`) read from the Rust model, and event keys on both sides.
use gokyuzu_fdm::events::{Ev, Event, NAV_EV_NAMES, WARN_NAMES};
use gokyuzu_fdm::fixedwing::FixedWing;
use gokyuzu_fdm::json::Json;

const WARN_BITS: usize = 14;

fn b(x: bool) -> f64 { if x { 1.0 } else { 0.0 } }

pub fn get(f: &FixedWing, name: &str) -> f64 {
    if let Some(rest) = name.strip_prefix("wheel") {
        let (i, field) = rest.split_once('.').unwrap();
        let w = &f.wheels[i.parse::<usize>().unwrap()];
        return match field { "load" => w.load, "comp" => w.comp, _ => panic!("{name}") };
    }
    let e = &f.pp.engines;
    match name {
        "pos.x" => f.pos.x, "pos.y" => f.pos.y, "pos.z" => f.pos.z,
        "quat.x" => f.quat.x, "quat.y" => f.quat.y, "quat.z" => f.quat.z, "quat.w" => f.quat.w,
        "vel.x" => f.velocity.x, "vel.y" => f.velocity.y, "vel.z" => f.velocity.z,
        "omega.x" => f.omega.x, "omega.y" => f.omega.y, "omega.z" => f.omega.z,
        "acc" => f.acc, "time" => f.time, "fuel" => f.fuel, "mass" => f.mass,
        "act.elevator" => f.act.elevator, "act.aileron" => f.act.aileron, "act.rudder" => f.act.rudder, "act.trim" => f.act.trim,
        "act.tvc" => f.act.tvc,
        "sys.gear" => f.sys.gear, "sys.flapPos" => f.sys.flap_pos, "sys.flapIndex" => f.sys.flap_index, "sys.spoilers" => f.sys.spoilers,
        "sys.speedbrake" => f.sys.speedbrake, "sys.brake" => f.sys.brake, "sys.parkingBrake" => b(f.sys.parking_brake),
        "sys.groundSpoilers" => b(f.sys.ground_spoilers), "sys.reverserCmd" => b(f.sys.reverser_cmd),
        "sys.gearHandleDown" => b(f.sys.gear_handle_down),
        "pp.x" => f.pp.st.x, "pp.ab" => f.pp.st.ab, "pp.rev" => f.pp.st.rev, "pp.thrust" => f.pp.st.thrust,
        "pp.fuelFlow" => f.pp.st.fuel_flow, "pp.yaw" => f.pp.st.yaw,
        "eng0.n1" => e[0].n1, "eng0.thrust" => e[0].thrust,
        "eng1.n1" => e.get(1).map_or(0.0, |x| x.n1), "eng1.thrust" => e.get(1).map_or(0.0, |x| x.thrust),
        "fcs.blend" => f.fcs.blend, "fcs.gammaRef" => f.fcs.gamma_ref, "fcs.phiRef" => f.fcs.phi_ref, "fcs.uReq" => f.fcs.u_req,
        "fcs.nCmd" => f.fcs.n_cmd,
        "ap.on" => b(f.autopilot.on), "ap.altitude" => f.autopilot.altitude, "ap.heading" => f.autopilot.heading,
        "ap.speed" => f.autopilot.speed, "ap.athrI" => f.ap.athr_i,
        "position.x" => f.position.x, "position.y" => f.position.y, "position.z" => f.position.z, "quaternion.w" => f.quaternion.w,
        "ias" => f.ias, "mach" => f.mach, "aoa" => f.aoa, "sideslip" => f.sideslip, "agl" => f.agl, "heading" => f.heading,
        "pitch" => f.pitch, "roll" => f.roll, "verticalSpeed" => f.vertical_speed, "gForce" => f.g_force, "throttle" => f.throttle,
        "groundSpeed" => f.ground_speed, "buffet" => f.buffet,
        "crashed" => b(f.crashed), "onGround" => b(f.on_ground), "wow" => b(f.wow), "stalled" => b(f.stalled),
        "ditched" => b(f.ditched), "tailStrike" => b(f.tail_strike),
        "warnings" => {
            let mut v = 0.0;
            for i in 0..WARN_BITS { if f.warnings[i] { v += (1u32 << i) as f64; } }
            v
        }
        "vs.vls" => f.v_speeds.vls, "vs.vr" => f.v_speeds.vr,
        _ => crate::assist_snap::fw_get(f, name).unwrap_or_else(|| panic!("unknown field {name}")),
    }
}

fn jstr(j: &Json) -> String {
    match j { Json::Null => String::new(), Json::Bool(v) => v.to_string(), Json::Str(s) => s.clone(), Json::Num(n) => n.to_string(), _ => "?".into() }
}

/// Recorded JS event [type, type/kind/reason, on/down] → key (crash reasons are texts: type only).
pub fn js_event_key(e: &Json) -> String {
    let t = jstr(e.at(0));
    match t.as_str() {
        "crash" => t,
        "nav" => format!("nav/{}", jstr(e.at(1))),
        _ => format!("{}/{}/{}", t, jstr(e.at(1)), jstr(e.at(2))),
    }
}

const KINDS: [&str; 6] = ["engine", "engineAll", "fire", "hydraulic", "gear", "tailRotor"];
const AP_REASONS: [&str; 10] = ["", "pilot", "limit", "ground", "stick", "touchdown", "rollout", "failure", "ditch", "assist"];

pub fn rust_event_key(e: &Event) -> String {
    let on = |x: f64| if x.is_nan() { String::new() } else { (x != 0.0).to_string() };
    match e.ev {
        Ev::Warning => format!("warning/{}/{}", WARN_NAMES[e.code as usize], on(e.a[0])),
        Ev::Gear => format!("gear//{}", on(e.a[0])),
        Ev::Flaps => "flaps//".into(),
        Ev::Reverser => format!("reverser//{}", on(e.a[0])),
        Ev::Autopilot => format!("autopilot/{}/{}", AP_REASONS[e.code as usize], on(e.a[0])),
        Ev::Afterburner => format!("afterburner//{}", on(e.a[0])),
        Ev::Stall => format!("stall//{}", on(e.a[0])),
        Ev::Touchdown => "touchdown//".into(),
        Ev::Takeoff => "takeoff//".into(),
        Ev::Ditch => "ditch//".into(),
        Ev::Crash => "crash".into(),
        Ev::Failure => format!("failure/{}/{}", KINDS[e.code as usize], on(e.a[0])),
        Ev::Nav => format!("nav/{}", NAV_EV_NAMES[e.code as usize]),
        Ev::Afcs => format!("afcs//{}", on(e.a[0])),
        Ev::Assist => "assist".into(),   // (keys with payload: assist_snap::event_key)
    }
}
