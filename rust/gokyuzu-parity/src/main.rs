//! Parity replay: reads recordings of `js/record.mjs` (spec, runway data, reset / step / command / inject operations
//! and the JS state after each), runs the same operations on the Rust core and compares every recorded field and the
//! event stream.
//!
//!   gokyuzu-parity <recording.json | dir> [--verbose] [--tol <abs>]
//!
//! Per recording it prints: frames, first divergent operation (field, JS vs Rust), how many operations were bit-exact,
//! the largest absolute difference per field group and its growth (drift). Exit status 1 when any recording is not
//! bit-exact (or exceeds --tol when given).
mod assist_snap;
mod heli;
mod route_snap;
mod snapshot;
mod world;

use gokyuzu_fdm::failures::{FailCause, FailInput, Kind};
use gokyuzu_fdm::fixedwing::{Action, FixedWing, Input, ResetOpts, Start};
use gokyuzu_fdm::json::{self, Json};
use gokyuzu_fdm::weather::{CloudsCfg, WeatherCfg, CLOUD_KINDS};
use std::path::{Path, PathBuf};

fn action(s: &str) -> Option<Action> {
    Some(match s {
        "emergency" => Action::Emergency, "fireHandle" => Action::FireHandle, "engineRestart" => Action::EngineRestart,
        "apuStart" => Action::ApuStart, "gearAlternate" => Action::GearAlternate, "gear" => Action::Gear,
        "flapsDown" => Action::FlapsDown, "flapsUp" => Action::FlapsUp, "speedbrake" => Action::Speedbrake,
        "speedbrakeHold" => Action::SpeedbrakeHold, "speedbrakeRelease" => Action::SpeedbrakeRelease,
        "reverser" => Action::Reverser, "canopy" => Action::Canopy, "lights" => Action::Lights, "autopilot" => Action::Autopilot,
        "nav" => Action::Nav, "unlimitedFuel" => Action::UnlimitedFuel, "refill" => Action::Refill, _ => return None,
    })
}

fn kind(s: &str) -> Option<Kind> {
    Some(match s { "engine" => Kind::Engine, "engineAll" => Kind::EngineAll, "fire" => Kind::Fire, "hydraulic" => Kind::Hydraulic,
        "gear" => Kind::Gear, "tailRotor" => Kind::TailRotor, _ => return None })
}

fn cause(s: &str) -> FailCause {
    match s { "failure" => FailCause::Failure, "flameout" => FailCause::Flameout, "fire" => FailCause::Fire, "shutdown" => FailCause::Shutdown, _ => FailCause::Other }
}

/// JS value of a recorded number (non-finite values are recorded as strings).
fn jnum(j: &Json) -> f64 {
    match j {
        Json::Num(n) => *n,
        Json::Str(s) => match s.as_str() { "-0" => -0.0, "Infinity" => f64::INFINITY, "-Infinity" => f64::NEG_INFINITY, _ => f64::NAN },
        _ => f64::NAN,
    }
}

/// Angle readouts in degrees that wrap at 0/360 or ±180: the difference is taken around the circle.
const ANGLES: [&str; 3] = ["heading", "roll", "ap.heading"];

fn diff(name: &str, js: f64, rs: f64) -> f64 {
    if js.is_nan() || rs.is_nan() { return f64::INFINITY; }
    let d = (js - rs).abs();
    if ANGLES.contains(&name) { d.min((360.0 - d).abs()) } else { d }
}

fn same(a: f64, b: f64) -> bool { a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan()) }

#[derive(Default)]
struct FieldStat { max_abs: f64, at_op: usize, first_bad: Option<usize> }

struct Report {
    name: String,
    frames: usize,
    ops: usize,
    exact_ops: usize,
    first: Option<(usize, String, f64, f64)>,
    stats: Vec<FieldStat>,
    fields: Vec<String>,
    event_mismatch: Option<(usize, String, String)>,
    crashed: (bool, bool),
    /// largest |Δposition| (m) over the run and at the end
    pos_drift: (f64, f64),
}

fn run(path: &Path, verbose: bool) -> Report {
    let text = std::fs::read_to_string(path).expect("read recording");
    let rec = json::parse(&text).expect("parse recording");
    if rec.s("aircraft") == Some("uh60") { return heli::run(&rec, path, verbose); }
    let spec = rec.get("spec").clone();
    let fields: Vec<String> = rec.get("fields").as_arr().iter().map(|f| f.str().unwrap().to_string()).collect();
    let mut w = world::FlatWorld::new(rec.s("runways").unwrap_or("sf"));
    let labels: Vec<String> = spec.get("flapDetents").as_arr().iter().map(|d| d.s("label").unwrap_or("").to_string()).collect();
    let mut fw = FixedWing::new(spec, &Json::Null);
    let mut host = route_snap::RouteHost::default();
    let mut rep = Report {
        name: path.file_stem().unwrap().to_string_lossy().into_owned(), frames: 0, ops: 0, exact_ops: 0, first: None,
        stats: (0..fields.len()).map(|_| FieldStat::default()).collect(), fields: fields.clone(), event_mismatch: None, crashed: (false, false), pos_drift: (0.0, 0.0),
    };
    for (oi, op) in rec.get("ops").as_arr().iter().enumerate() {
        fw.events.clear();
        let mut ret: Option<(String, String)> = None;
        match op.s("op").unwrap() {
            "reset" => {
                let s = op.get("start");
                let o = op.get("opts");
                let start = Start { x: s.f_or("x", 0.0), z: s.f_or("z", 0.0), heading: s.f("heading"), altitude: s.f("altitude"), speed: s.f("speed") };
                let b = |k: &str| match o.get(k) { Json::Bool(v) => Some(*v), _ => None };
                let opts = ResetOpts { mass: o.f("mass"), fuel: o.f("fuel"), flap_index: o.f("flapIndex"), gear_down: b("gearDown"),
                    throttle: o.f("throttle"), vertical_speed: o.f("verticalSpeed"), approach: b("approach"), bank: o.f("bank"),
                    parking_brake: b("parkingBrake"), at_stand: b("atStand") };
                fw.reset(&start, Some(&mut w), &opts);
            }
            "step" => {
                let i = op.get("i");
                let inp = Input { pitch: jnum(i.at(0)), roll: jnum(i.at(1)), yaw: jnum(i.at(2)), throttle: jnum(i.at(3)), brake: jnum(i.at(4)) };
                fw.step(jnum(op.get("dt")), &inp, Some(&mut w));
                rep.frames += 1;
            }
            "cmd" => {
                let a = action(op.s("a").unwrap()).expect("action");
                // world-less command(), like the JS (the recorder calls f.command(a))
                fw.command(a);
            }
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
                fw.failures_inject(k, &input);
            }
            // weather (normalized by the recorder; null = off)
            "weather" => {
                let c = op.get("cfg");
                fw.set_weather(if c.is_null() { None } else {
                    Some(WeatherCfg::normalized(c.f_or("windFromDeg", 0.0), c.f_or("windKt", 0.0), c.f_or("gustKt", 0.0),
                        c.f_or("turbulence", 0.0), c.f_or("oatDevC", 0.0), c.f_or("seed", 0.0)))
                }, clouds(c));
            }
            // assisted flight
            "setAssist" => { fw.set_assist(op.get("on").truthy()); }
            "requestApproach" => { let want: Vec<f64> = op.get("want").as_arr().iter().filter_map(|v| v.num()).collect(); fw.assist_request_approach(Some(&mut w), &want); }
            "cancelApproach" => { fw.assist_cancel_approach(false); }
            "sync" => { fw.pending_throttle = None; }   // the recorder's input module adopted the lever
            // route / LNAV
            "setRoute" => {
                if op.get("on").truthy() { let r = host.held.take().or_else(|| fw.take_route()); fw.set_route(r); }
                else { if fw.route.is_some() { host.held = fw.take_route(); } fw.set_route(None); }
            }
            "routeNew" | "route" => { ret = route_snap::op(op, &mut host, &mut fw.route, &mut w); }
            other => panic!("unknown op {other}"),
        }
        rep.ops += 1;
        // state
        let s = op.get("s");
        let mut exact = true;
        for (k, name) in fields.iter().enumerate() {
            let js = jnum(s.at(k));
            let rs = route_snap::fw_get(&fw, &host, name).unwrap_or_else(|| snapshot::get(&fw, name));
            if !same(js, rs) {
                exact = false;
                let st = &mut rep.stats[k];
                if st.first_bad.is_none() { st.first_bad = Some(oi); }
                let d = diff(name, js, rs);
                if d > st.max_abs { st.max_abs = d; st.at_op = oi; }
                if rep.first.is_none() { rep.first = Some((oi, name.clone(), js, rs)); }
            }
        }
        if exact { rep.exact_ops += 1; }
        let pi = |n: &str| fields.iter().position(|f| f == n).unwrap();
        let dp = ((jnum(s.at(pi("pos.x"))) - fw.pos.x).powi(2) + (jnum(s.at(pi("pos.y"))) - fw.pos.y).powi(2)
            + (jnum(s.at(pi("pos.z"))) - fw.pos.z).powi(2)).sqrt();
        rep.pos_drift.0 = rep.pos_drift.0.max(dp);
        rep.pos_drift.1 = dp;
        // events
        if rep.event_mismatch.is_none() {
            let mut want: Vec<String> = op.get("ev").as_arr().iter().map(snapshot::js_event_key).collect();
            let mut got: Vec<String> = fw.events.as_slice().iter().map(|e| if e.ev == gokyuzu_fdm::events::Ev::Assist { assist_snap::event_key(e, &w.names, &labels) } else { snapshot::rust_event_key(e) }).collect();
            if let Some((a, b)) = ret { want.push(a); got.push(b); }   // a route call's return value
            if want != got { rep.event_mismatch = Some((oi, want.join(" "), got.join(" "))); }
        }
        if verbose && !exact && rep.first.as_ref().map(|f| f.0) == Some(oi) {
            eprintln!("  first divergence at op {oi}");
        }
    }
    let ci = fields.iter().position(|f| f == "crashed").unwrap();
    let last = rec.get("ops").as_arr().last().unwrap();
    rep.crashed = (jnum(last.get("s").at(ci)) != 0.0, fw.crashed);
    rep
}

/// The clouds of a recorded weather (weather.js `clouds`), None without them.
pub fn clouds(c: &Json) -> Option<CloudsCfg> {
    let k = c.get("clouds");
    if k.is_null() { return None; }
    let kind = CLOUD_KINDS.iter().position(|n| Some(*n) == k.s("kind"))? as i32 + 1;
    let mut d = Vec::new();
    if let Json::Arr(a) = k.get("keepClear") { for p in a { for f in ["x", "z", "r", "y"] { d.push(p.f_or(f, 0.0)); } } }
    CloudsCfg::new(kind, k.f_or("seed", 0.0) as i32, k.f_or("share", 1.0), CloudsCfg::places(&d))
}

fn main() {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let verbose = args.iter().any(|a| a == "--verbose");
    let tol: Option<f64> = args.iter().position(|a| a == "--tol").map(|i| args[i + 1].parse().unwrap());
    args.retain(|a| !a.starts_with("--") && a.parse::<f64>().is_err());
    let mut files: Vec<PathBuf> = Vec::new();
    for a in &args {
        let p = PathBuf::from(a);
        if p.is_dir() {
            let mut v: Vec<PathBuf> = std::fs::read_dir(&p).unwrap().map(|e| e.unwrap().path()).filter(|p| p.extension().is_some_and(|e| e == "json")).collect();
            v.sort();
            files.extend(v);
        } else { files.push(p); }
    }
    if files.is_empty() { eprintln!("usage: gokyuzu-parity <recording.json | dir> [--verbose] [--tol abs]"); std::process::exit(2); }
    let mut fail = false;
    println!("{:<20} {:>6} {:>12} {:>9}  {}", "recording", "frames", "exact ops", "events", "first divergence / worst field");
    for f in &files {
        let r = run(f, verbose);
        let ev = if r.event_mismatch.is_none() { "ok" } else { "DIFF" };
        let worst = r.stats.iter().enumerate().max_by(|a, b| a.1.max_abs.partial_cmp(&b.1.max_abs).unwrap()).map(|(i, s)| (r.fields[i].clone(), s.max_abs, s.at_op));
        let first = match &r.first { None => "bit-exact".to_string(), Some((oi, n, js, rs)) => format!("op {oi} {n}: js {js:e} rust {rs:e}") };
        println!("{:<20} {:>6} {:>5}/{:<6} {:>9}  {}", r.name, r.frames, r.exact_ops, r.ops, ev, first);
        if let Some((n, d, at)) = worst { if d > 0.0 {
            println!("{:<20} {:>6} {:>12} {:>9}  worst {n}: |Δ| {d:e} at op {at}; position drift max {:e} m, end {:e} m", "", "", "", "", r.pos_drift.0, r.pos_drift.1);
        } }
        if r.crashed.0 != r.crashed.1 { println!("{:<20} crashed: js {} rust {}", "", r.crashed.0, r.crashed.1); }
        if let Some((oi, want, got)) = &r.event_mismatch { println!("{:<20} events op {oi}: js [{want}] rust [{got}]", ""); }
        if verbose {
            for (i, s) in r.stats.iter().enumerate() {
                if s.max_abs > 0.0 { println!("    {:<16} first op {:>6} max |Δ| {:e} (op {})", r.fields[i], s.first_bad.unwrap(), s.max_abs, s.at_op); }
            }
        }
        let bad = match tol { None => r.first.is_some(), Some(t) => r.stats.iter().any(|s| s.max_abs > t) };
        if bad || r.event_mismatch.is_some() || r.crashed.0 != r.crashed.1 { fail = true; }
    }
    if fail { std::process::exit(1); }
}
