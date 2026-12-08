//! The UH-60 assist layer power off (tests/assist.test.mjs 8c / 8d, the Rust twin): a model held in a set state (no
//! step), one layer frame. 8c: below 15 m the relaxed limit is for the nose-up flare only — a nose-down attitude of −12°
//! / −16° is still pulled back at the powered 10° (full forward stick → no nose-down command), the flare to +12° passes.
//! 8d: both engines out while the sink protection holds the lever up (col_raised): the flag clears and the lever stays.
//! Specs come from the JS sources through Node (`node` on PATH).
use gokyuzu_fdm::assist::HeliAssist;
use gokyuzu_fdm::helicopter::{HInput, HStart, HelicopterModel};
use gokyuzu_fdm::json::{self, Json};
use gokyuzu_fdm::world::World;

#[path = "../src/world.rs"]
mod world;

fn spec(id: &str) -> Json {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let out = std::process::Command::new("node")
        .current_dir(root)
        .args(["--input-type=module", "-e", &format!("const s = (await import('./src/aircraft/{id}/spec.js')).default; process.stdout.write(JSON.stringify(s));")])
        .output().expect("node");
    json::parse(std::str::from_utf8(&out.stdout).unwrap()).unwrap()
}

/// A UH-60 in the air (hold off), then the state the layer reads set as the JS stubs set it.
fn model(w: &mut world::FlatWorld, agl: f64, pitch: f64, vz: f64, powered: bool, hover: f64, collective: f64) -> HelicopterModel {
    let mut h = HelicopterModel::new(spec("uh60"), &Json::Null);
    h.reset(&HStart { x: 0.0, z: 0.0, heading: 0.0, altitude: Some(300.0), speed: 10.0 }, Some(w));
    if h.afcs.ap.on { h.afcs.ap.on = false; }
    h.on_ground = false; h.wow = 0.0; h.crashed = false;
    h.agl = agl; h.pitch = pitch; h.roll = 0.0; h.vertical_speed = vz;
    h.velocity.x = 10.0; h.velocity.y = 0.0; h.velocity.z = 0.0;
    h.fuel = 100.0; for e in h.engines.iter_mut() { e.running = powered; }
    h.torque = 0.5; h.rotor_rpm = 1.0; h.collective = collective; h.afcs.hover_trim.collective = hover;
    h
}

fn frame(a: &mut HeliAssist, h: &mut HelicopterModel, w: &mut world::FlatWorld, raw: &mut HInput) -> HInput {
    let mut ww: Option<&mut dyn World> = Some(w);
    a.input(h, 1.0 / 60.0, raw, &mut ww);
    a.out
}

#[test]
fn power_off_nose_down_still_limited_flare_passes() {
    let mut w = world::FlatWorld::new("test");
    let mut bad = Vec::new();
    for agl in [3.0, 6.0, 10.0] {
        for th in [-12.0, -16.0] {
            for powered in [false, true] {
                let mut h = model(&mut w, agl, th, -1.0, powered, 0.5, 0.3);
                let mut a = HeliAssist::new(); a.set_enabled(&mut h, true);
                let o = frame(&mut a, &mut h, &mut w, &mut HInput { pitch: -1.0, roll: 0.0, yaw: 0.0, throttle: 0.3, brake: 0.0 });
                if !(o.pitch >= 0.0) { bad.push(format!("{agl} m {th}° {} → {}", if powered { "on" } else { "off" }, o.pitch)); }
            }
        }
    }
    assert!(bad.is_empty(), "a nose-down command below 15 m: {}", bad.join(" | "));
    let mut h = model(&mut w, 10.0, 12.0, -1.0, false, 0.5, 0.3);
    let mut a = HeliAssist::new(); a.set_enabled(&mut h, true);
    let o = frame(&mut a, &mut h, &mut w, &mut HInput { pitch: 1.0, roll: 0.0, yaw: 0.0, throttle: 0.3, brake: 0.0 });
    assert!(o.pitch > 0.9, "the power-off flare to +12° at 10 m is cut: {}", o.pitch);
}

#[test]
fn power_lost_after_a_sink_save_hands_the_lever_back() {
    let mut w = world::FlatWorld::new("test");
    let mut run = |powered: bool| {
        let mut h = model(&mut w, 29.0, 0.0, -0.5, powered, 0.618, 0.7);
        let mut a = HeliAssist::new(); a.set_enabled(&mut h, true);
        a.col_raised = true; a.last_lever = 0.702;
        let o = frame(&mut a, &mut h, &mut w, &mut HInput { pitch: 0.0, roll: 0.0, yaw: 0.0, throttle: 0.702, brake: 0.0 });
        (a.col_raised, o.throttle)
    };
    let (off_flag, off_lever) = run(false);
    let (on_flag, _) = run(true);
    assert!(!off_flag && off_lever == 0.702, "power off: flag {off_flag}, lever {off_lever}");
    assert!(on_flag, "powered: the flag stays (the lever unmoved, over the hover collective)");
}
