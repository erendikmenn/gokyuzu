//! Per-frame cost of the Rust core on recorded scenarios (same inputs as js/bench.mjs):
//!   bench <recording.json ...> [--reps N]
#[path = "../world.rs"]
mod world;
use gokyuzu_fdm::failures::{FailInput, Kind};
use gokyuzu_fdm::fixedwing::{Action, FixedWing, Input, ResetOpts, Start};
use gokyuzu_fdm::json::{self, Json};
use std::time::Instant;

fn jnum(j: &Json) -> f64 { match j { Json::Num(n) => *n, Json::Str(s) if s == "-0" => -0.0, _ => f64::NAN } }

fn main() {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let reps = match args.iter().position(|a| a == "--reps") { Some(i) => { let r = args[i + 1].parse().unwrap(); args.drain(i..i + 2); r } None => 5 };
    for file in &args {
        let rec = json::parse(&std::fs::read_to_string(file).unwrap()).unwrap();
        let mut best = f64::INFINITY; let mut frames = 0;
        for _ in 0..reps {
            let mut fw = FixedWing::new(rec.get("spec").clone(), &Json::Null);
            let mut w = world::FlatWorld::new(rec.s("runways").unwrap_or("sf"));
            let mut t = 0.0; frames = 0;
            for op in rec.get("ops").as_arr() {
                match op.s("op").unwrap() {
                    "reset" => {
                        let s = op.get("start");
                        fw.reset(&Start { x: s.f_or("x", 0.0), z: s.f_or("z", 0.0), heading: s.f("heading"), altitude: s.f("altitude"), speed: s.f("speed") }, Some(&mut w), &ResetOpts::default());
                    }
                    "cmd" => {
                        let a = match op.s("a").unwrap() { "gear" => Action::Gear, "flapsUp" => Action::FlapsUp, "autopilot" => Action::Autopilot,
                            "reverser" => Action::Reverser, "emergency" => Action::Emergency, other => panic!("{other}") };
                        fw.command(a);
                    }
                    "inject" => {
                        let o = op.get("opts");
                        let k = match op.s("kind").unwrap() { "engine" => Kind::Engine, "fire" => Kind::Fire, "hydraulic" => Kind::Hydraulic, "gear" => Kind::Gear, other => panic!("{other}") };
                        fw.failures_inject(k, &FailInput { index: o.f("index"), restartable: match o.get("restartable") { Json::Bool(b) => Some(*b), _ => None },
                            delay: o.f("delay"), which: o.s("which"), alternate: match o.get("alternate") { Json::Bool(b) => Some(*b), _ => None }, ..Default::default() });
                    }
                    _ => {
                        let i = op.get("i");
                        let inp = Input { pitch: jnum(i.at(0)), roll: jnum(i.at(1)), yaw: jnum(i.at(2)), throttle: jnum(i.at(3)), brake: jnum(i.at(4)) };
                        let dt = jnum(op.get("dt"));
                        let t0 = Instant::now();
                        fw.step(dt, &inp, Some(&mut w));
                        t += t0.elapsed().as_secs_f64();
                        frames += 1;
                    }
                }
            }
            best = best.min(t);
        }
        let name = format!("{}-{}", rec.s("aircraft").unwrap(), rec.s("scenario").unwrap());
        println!("{:<20} {:>6} frames {:>8.2} µs/frame (best of {reps})", name, frames, best / frames as f64 * 1e6);
    }
}
