//! UH-60 replay (recordings of js/record-heli.mjs): the same operations on `HelicopterModel`, field names read from the
//! Rust model, the lever write-back of every step (`o`, compared as the pseudo-field `inp.throttle`) and the events.
use super::{cause, diff, jnum, kind, same, FieldStat, Report};
use gokyuzu_fdm::events::{Ev, Event, WARN_NAMES};
use gokyuzu_fdm::failures::FailInput;
use gokyuzu_fdm::heli_afcs::HMode;
use gokyuzu_fdm::helicopter::{HAction, HCause, HInput, HStart, HelicopterModel, LeverMode, TrFail, HREASON_TEXTS, HWARN};
use gokyuzu_fdm::json::Json;
use std::path::Path;

fn b(x: bool) -> f64 { if x { 1.0 } else { 0.0 } }

fn action(s: &str) -> HAction {
    match s {
        "nav" => HAction::Nav, "autopilot" => HAction::Autopilot, "lights" => HAction::Lights, "canopy" => HAction::Canopy,
        "sas" => HAction::Sas, "afcs" => HAction::Afcs, "stabilator" => HAction::Stabilator, "emergency" => HAction::Emergency,
        "fireHandle" => HAction::FireHandle, "unlimitedFuel" => HAction::UnlimitedFuel, _ => HAction::Other,
    }
}

pub fn get(f: &mut HelicopterModel, name: &str) -> f64 {
    if let Some(rest) = name.strip_prefix("wheel") {
        let (i, field) = rest.split_once('.').unwrap();
        let w = &f.wheels[i.parse::<usize>().unwrap()];
        return match field { "load" => w.load, "comp" => w.comp, _ => panic!("{name}") };
    }
    let mode = |m: HMode| match m { HMode::None => -1.0, HMode::Hover => 0.0, HMode::Cruise => 1.0, HMode::Nav => 2.0 };
    let tp = |i: usize| f.afcs.trim_pitch.get(i).copied().unwrap_or(f64::NAN);
    match name {
        "pos.x" => f.pos.x, "pos.y" => f.pos.y, "pos.z" => f.pos.z,
        "quat.x" => f.quat.x, "quat.y" => f.quat.y, "quat.z" => f.quat.z, "quat.w" => f.quat.w,
        "vel.x" => f.velocity.x, "vel.y" => f.velocity.y, "vel.z" => f.velocity.z,
        "omega.x" => f.omega.x, "omega.y" => f.omega.y, "omega.z" => f.omega.z,
        "acc" => f.acc, "stepCount" => f.step_count as f64, "fuel" => f.fuel, "mass" => f.mass, "col" => f.col,
        "s.Om" => f.s.om, "s.aLon" => f.s.a_lon, "s.aLat" => f.s.a_lat, "s.vi" => f.s.vi, "s.viT" => f.s.vi_t,
        "s.cLon" => f.s.c_lon, "s.cLat" => f.s.c_lat, "s.cPed" => f.s.c_ped, "s.stab" => f.s.stab, "s.zHub" => f.s.z_hub,
        "o.T" => f.o.t, "o.sev" => f.o.sev, "o.vrs" => f.o.vrs, "o.fx" => f.o.fx, "o.my" => f.o.my, "o.Ttr" => f.o.ttr,
        "o.coning" => f.o.coning,
        "engP0" => f.eng_p[0], "engP1" => f.eng_p[1], "govI" => f.gov_i, "wow" => f.wow, "power" => f.power, "torque" => f.torque,
        "afcs.trimLon" => f.afcs.trim_lon, "afcs.trimLat" => f.afcs.trim_lat, "afcs.trimPed" => f.afcs.trim_ped,
        "afcs.thRef" => f.afcs.th_ref, "afcs.phRef" => f.afcs.ph_ref, "afcs.psiRef" => f.afcs.psi_ref, "afcs.colI" => f.afcs.col_i,
        "afcs.iu" => f.afcs.iu, "afcs.enabled" => b(f.afcs.enabled),
        "ap.on" => b(f.afcs.ap.on), "ap.mode" => mode(f.afcs.ap.mode), "ap.altitude" => f.afcs.ap.altitude,
        "ap.speed" => f.afcs.ap.speed, "ap.heading" => f.autopilot.heading,
        "ht.collective" => f.afcs.hover_trim.collective, "ht.cLon" => f.afcs.hover_trim.c_lon, "ht.theta" => f.afcs.hover_trim.theta,
        "tp5" => tp(5), "tp18" => tp(18),
        "position.x" => f.position.x, "position.y" => f.position.y, "position.z" => f.position.z, "quaternion.w" => f.quaternion.w,
        "airspeed" => f.airspeed, "ias" => f.ias, "mach" => f.mach, "aoa" => f.aoa, "sideslip" => f.sideslip, "agl" => f.agl,
        "heading" => f.heading, "pitch" => f.pitch, "roll" => f.roll, "verticalSpeed" => f.vertical_speed, "gForce" => f.g_force,
        "rotorRPM" => f.rotor_rpm, "vibration" => f.vibration, "stabilator" => f.stabilator, "throttle" => f.throttle,
        "brakes" => f.brakes, "crashed" => b(f.crashed), "onGround" => b(f.on_ground), "stalled" => b(f.stalled),
        "warnings" => { let mut v = 0.0; for i in 0..HWARN.len() { if f.warnings[i] { v += (1u32 << i) as f64; } } v }
        "eng0.n1" => f.engines[0].n1, "eng1.n1" => f.engines[1].n1, "eng0.fuelFlow" => f.engines[0].fuel_flow,
        "eng1.torque" => f.engines[1].torque, "eng0.running" => b(f.engines[0].running), "eng1.running" => b(f.engines[1].running),
        "fire0.t" => f.fire[0].t, "fire1.ext" => f.fire[1].ext, "fireIndex" => f.fail_info.fire_index as f64,
        "trFail" => match f.tr_fail { TrFail::None => 0.0, TrFail::Drive => 1.0, TrFail::Fixed => 2.0 },
        "leverMode" => b(f.lever_mode == LeverMode::Pickup), "pendingThrottle" => f.pending_throttle.unwrap_or(f64::NAN),
        "stabAuto" => b(f.stabilator_auto), "doors" => f.doors, "airTime" => f.air_time,
        "vis.coning" => f.get_visual_state().rotor.coning, "vis.wheelSpeed" => f.get_visual_state().wheel_speed,
        _ => super::assist_snap::heli_get(f, name).unwrap_or_else(|| panic!("unknown field {name}")),
    }
}

fn jstr(j: &Json) -> String {
    match j { Json::Null => String::new(), Json::Bool(v) => v.to_string(), Json::Str(s) => s.clone(), Json::Num(n) => n.to_string(), _ => "?".into() }
}

fn js_event_key(e: &Json) -> String { format!("{}/{}/{}", jstr(e.at(0)), jstr(e.at(1)), jstr(e.at(2))) }

const KINDS: [&str; 6] = ["engine", "engineAll", "fire", "hydraulic", "gear", "tailRotor"];

/// Crash text as the JS builds it (`Kolektif çok düşük, ` + the reason with its first letter lower-cased, Turkish rules).
fn crash_text(code: u16, cause: f64) -> String {
    let r = HREASON_TEXTS[code as usize];
    if cause != HCause::Collective as u8 as f64 { return r.to_string(); }
    let mut ch = r.chars();
    let first = ch.next().unwrap();
    let low = match first { 'I' => "ı".to_string(), 'İ' => "i".to_string(), c => c.to_lowercase().collect() };
    format!("Kolektif çok düşük, {low}{}", ch.as_str())
}

fn rust_event_key(e: &Event) -> String {
    let on = |x: f64| if x.is_nan() { String::new() } else { (x != 0.0).to_string() };
    match e.ev {
        Ev::Warning => format!("warning/{}/{}", WARN_NAMES[e.code as usize], on(e.a[0])),
        Ev::Autopilot => format!("autopilot//{}", on(e.a[0])),
        Ev::Afcs => format!("afcs//{}", on(e.a[0])),
        Ev::Touchdown => "touchdown//".into(),
        Ev::Takeoff => "takeoff//".into(),
        Ev::Crash => format!("crash/{}/", crash_text(e.code, e.a[0])),
        Ev::Failure => format!("failure/{}/{}", KINDS[e.code as usize], on(e.a[0])),
        Ev::Assist => super::assist_snap::event_key(e, &[], &[]),
        other => format!("{other:?}"),
    }
}

pub fn run(rec: &Json, path: &Path, verbose: bool) -> Report {
    let mut fields: Vec<String> = rec.get("fields").as_arr().iter().map(|f| f.str().unwrap().to_string()).collect();
    let n_state = fields.len();
    fields.push("inp.throttle".into());
    let mut w = super::assist_snap::AssistWorld::new(rec.s("world"));
    let mut hm = HelicopterModel::new(rec.get("spec").clone(), &Json::Null);
    let mut host = super::route_snap::RouteHost::default();
    let mut rep = Report {
        name: path.file_stem().unwrap().to_string_lossy().into_owned(), frames: 0, ops: 0, exact_ops: 0, first: None,
        stats: (0..fields.len()).map(|_| FieldStat::default()).collect(), fields: fields.clone(), event_mismatch: None,
        crashed: (false, false), pos_drift: (0.0, 0.0),
    };
    for (oi, op) in rec.get("ops").as_arr().iter().enumerate() {
        hm.events.clear();
        let mut lever_out: Option<(f64, f64)> = None;
        let mut ret: Option<(String, String)> = None;
        match op.s("op").unwrap() {
            "reset" => {
                let s = op.get("start");
                let start = HStart { x: s.f_or("x", f64::NAN), z: s.f_or("z", f64::NAN), heading: s.f_or("heading", f64::NAN),
                    altitude: s.f("altitude"), speed: s.f_or("speed", f64::NAN) };
                hm.reset(&start, Some(&mut w));
            }
            "step" => {
                let i = op.get("i");
                let mut inp = HInput { pitch: jnum(i.at(0)), roll: jnum(i.at(1)), yaw: jnum(i.at(2)), throttle: jnum(i.at(3)), brake: jnum(i.at(4)) };
                hm.step(jnum(op.get("dt")), &mut inp, Some(&mut w));
                lever_out = Some((jnum(op.get("o")), inp.throttle));
                rep.frames += 1;
            }
            "weather" => {
                let c = op.get("cfg");
                hm.set_weather(if c.is_null() { None } else {
                    Some(gokyuzu_fdm::weather::WeatherCfg::normalized(c.f_or("windFromDeg", 0.0), c.f_or("windKt", 0.0), c.f_or("gustKt", 0.0),
                        c.f_or("turbulence", 0.0), c.f_or("oatDevC", 0.0), c.f_or("seed", 0.0)))
                }, crate::clouds(c));
            }
            "cmd" => { hm.command(action(op.s("a").unwrap())); }
            "inject" => {
                let k = kind(op.s("kind").unwrap()).expect("kind");
                let o = op.get("opts");
                let input = FailInput {
                    index: o.f("index").filter(|x| x.fract() == 0.0 && x.is_finite()),
                    restartable: match o.get("restartable") { Json::Bool(v) => Some(*v), _ => None },
                    cause: o.s("cause").filter(|s| !s.is_empty()).map(cause),
                    delay: o.f("delay"),
                    systems: o.s("systems").filter(|s| !s.is_empty()),
                    which: o.s("which").filter(|s| !s.is_empty()),
                    alternate: match o.get("alternate") { Json::Bool(v) => Some(*v), _ => None },
                    mode: o.s("mode"),
                    random: o.get("random").truthy(),
                };
                hm.failures_inject(k, &input);
            }
            "setAssist" => { hm.set_assist(op.get("on").truthy()); }
            "requestApproach" => { hm.assist_request_approach(); }
            "cancelApproach" => { hm.assist_cancel_approach(false); }
            "clear" => { let k = op.s("kind").map(|s| kind(s).expect("kind")); hm.failures_clear(k); }
            // route / LNAV
            "setRoute" => {
                if op.get("on").truthy() { let r = host.held.take().or_else(|| hm.take_route()); hm.set_route(r); }
                else { if hm.route.is_some() { host.held = hm.take_route(); } hm.set_route(None); }
            }
            "routeNew" | "route" => { ret = super::route_snap::op(op, &mut host, &mut hm.route, &mut w); }
            other => panic!("unknown op {other}"),
        }
        rep.ops += 1;
        let s = op.get("s");
        let mut exact = true;
        for k in 0..fields.len() {
            let (js, rs) = if k < n_state { (jnum(s.at(k)), match super::route_snap::heli_get(&hm, &host, &fields[k]) { Some(v) => v, None => get(&mut hm, &fields[k]) }) }
                else { match lever_out { Some(v) => v, None => continue } };
            if !same(js, rs) {
                exact = false;
                let st = &mut rep.stats[k];
                if st.first_bad.is_none() { st.first_bad = Some(oi); }
                let d = diff(&fields[k], js, rs);
                if d > st.max_abs { st.max_abs = d; st.at_op = oi; }
                if rep.first.is_none() { rep.first = Some((oi, fields[k].clone(), js, rs)); }
            }
        }
        if exact { rep.exact_ops += 1; }
        let pi = |n: &str| fields.iter().position(|f| f == n).unwrap();
        let dp = ((jnum(s.at(pi("pos.x"))) - hm.pos.x).powi(2) + (jnum(s.at(pi("pos.y"))) - hm.pos.y).powi(2)
            + (jnum(s.at(pi("pos.z"))) - hm.pos.z).powi(2)).sqrt();
        rep.pos_drift.0 = rep.pos_drift.0.max(dp);
        rep.pos_drift.1 = dp;
        if rep.event_mismatch.is_none() {
            let mut want: Vec<String> = op.get("ev").as_arr().iter().map(js_event_key).collect();
            let mut got: Vec<String> = hm.events.as_slice().iter().map(rust_event_key).collect();
            if let Some((a, b)) = ret { want.push(a); got.push(b); }   // a route call's return value
            if want != got { rep.event_mismatch = Some((oi, want.join(" "), got.join(" "))); }
        }
        if verbose && !exact && rep.first.as_ref().map(|f| f.0) == Some(oi) { eprintln!("  first divergence at op {oi}"); }
    }
    let ci = fields.iter().position(|f| f == "crashed").unwrap();
    let last = rec.get("ops").as_arr().last().unwrap();
    rep.crashed = (jnum(last.get("s").at(ci)) != 0.0, hm.crashed);
    rep
}
