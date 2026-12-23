//! The UH-60 per-frame path (step) must not touch the heap: a counting global allocator around step() on the ground
//! (lift-off), in the coupled hover / landing, in cruise with failures (fire handle, autorotation, tail rotor) and into a
//! crash. The spec comes from the JS source through Node (`node` on PATH).
use gokyuzu_fdm::failures::{FailInput, Kind};
use gokyuzu_fdm::helicopter::{HAction, HInput, HStart, HelicopterModel};
use gokyuzu_fdm::json::{self, Json};
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

#[path = "../src/world.rs"]
mod world;

struct Counting;
static COUNT: AtomicUsize = AtomicUsize::new(0);
static ON: AtomicBool = AtomicBool::new(false);
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 { if ON.load(Ordering::Relaxed) { COUNT.fetch_add(1, Ordering::Relaxed); } System.alloc(l) }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) { System.dealloc(p, l) }
    unsafe fn realloc(&self, p: *mut u8, l: Layout, n: usize) -> *mut u8 { if ON.load(Ordering::Relaxed) { COUNT.fetch_add(1, Ordering::Relaxed); } System.realloc(p, l, n) }
}
#[global_allocator]
static A: Counting = Counting;

fn spec() -> Json {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let out = std::process::Command::new("node")
        .current_dir(root)
        .args(["--input-type=module", "-e", "const s = (await import('./src/aircraft/uh60/spec.js')).default; process.stdout.write(JSON.stringify(s));"])
        .output().expect("node");
    json::parse(std::str::from_utf8(&out.stdout).unwrap()).unwrap()
}

/// n frames at 60 Hz with one persistent input (the model writes the lever back into it); returns the allocations.
fn steps(h: &mut HelicopterModel, w: &mut world::FlatWorld, inp: &mut HInput, n: usize, pilot: impl Fn(usize, &HelicopterModel, &mut HInput)) -> usize {
    let mut allocs = 0;
    for i in 0..n {
        pilot(i, h, inp);
        COUNT.store(0, Ordering::Relaxed);
        ON.store(true, Ordering::Relaxed);
        h.step(1.0 / 60.0, inp, Some(w));
        let _ = h.get_visual_state();
        ON.store(false, Ordering::Relaxed);
        allocs += COUNT.load(Ordering::Relaxed);
    }
    allocs
}

#[test]
fn heli_step_does_not_allocate() {
    let sp = spec();
    COUNT.store(0, Ordering::Relaxed);
    ON.store(true, Ordering::Relaxed);
    let mut h = HelicopterModel::new(sp, &Json::Null);
    ON.store(false, Ordering::Relaxed);
    assert!(COUNT.load(Ordering::Relaxed) > 0, "the counter sees allocations (construction allocates)");
    let mut w = world::FlatWorld::new("test");

    // ground: lever up into a hover, lift off, accelerate
    h.reset(&HStart { x: 0.0, z: 0.0, heading: 0.0, altitude: None, speed: 0.0 }, Some(&mut w));
    let mut inp = HInput::default();
    let a = steps(&mut h, &mut w, &mut inp, 1500, |i, _, inp| { inp.throttle = (i as f64 * 0.002).min(0.75); inp.pitch = if i > 1000 { -0.3 } else { 0.0 }; });
    assert_eq!(a, 0, "ground / lift-off");
    assert!(!h.crashed && h.agl > 1.0, "lifted off (agl {}, crashed {})", h.agl, h.crashed);

    // coupled hover and beep-down landing
    h.reset(&HStart { x: 0.0, z: -500.0, heading: 0.0, altitude: Some(44.0), speed: 10.0 }, Some(&mut w));
    inp.throttle = h.pending_throttle.unwrap();
    steps(&mut h, &mut w, &mut inp, 60, |_, _, _| {});
    h.command(HAction::Autopilot);
    assert!(h.afcs.ap.on, "AFCS hover hold engaged");
    let a = steps(&mut h, &mut w, &mut inp, 3000, |i, h, inp| { if i > 600 && h.afcs.ap.on && h.afcs.ap.altitude > 0.3 { inp.throttle -= 0.004; } });
    assert_eq!(a, 0, "coupled hover / landing");
    assert!(!h.crashed && h.on_ground, "landed (agl {})", h.agl);

    // cruise with failures, VRS-ish descent, autorotation into the ground
    h.reset(&HStart { x: 2000.0, z: -3000.0, heading: 0.5, altitude: Some(500.0), speed: 50.0 }, Some(&mut w));
    inp.throttle = h.pending_throttle.unwrap();
    h.failures_inject(Kind::Fire, &FailInput { index: Some(1.0), delay: Some(1.0), ..Default::default() });
    h.failures_inject(Kind::TailRotor, &FailInput { mode: Some("fixed"), ..Default::default() });
    let a = steps(&mut h, &mut w, &mut inp, 600, |i, _, inp| { inp.roll = ((i as f64) * 0.02).sin() * 0.4; });
    assert_eq!(a, 0, "fire / tail rotor");
    h.command(HAction::Emergency);
    h.failures_inject(Kind::EngineAll, &FailInput::default());
    let a = steps(&mut h, &mut w, &mut inp, 6000, |_, _, inp| { inp.throttle = 0.1; inp.pitch = 0.1; });
    assert_eq!(a, 0, "autorotation / crash");
    assert!(h.crashed, "autorotation ended on the ground");
}
