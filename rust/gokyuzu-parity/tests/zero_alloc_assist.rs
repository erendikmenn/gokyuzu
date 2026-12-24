//! Assisted flight (gokyuzu_fdm::assist) must not touch the heap per frame either: a counting global allocator around
//! step() (and the per-frame layer calls) with the layer on: fixed-wing take-off roll, rotation, climb-out, protections,
//! "İnişe geç" approach to the stop; UH-60 assisted lift-off, hover, forward hand-over, "İnişe geç" vertical landing.
//! Specs come from the JS sources through Node (`node` on PATH).
use gokyuzu_fdm::fixedwing::{FixedWing, Input, ResetOpts, Start};
use gokyuzu_fdm::helicopter::{HInput, HStart, HelicopterModel};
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

fn spec(id: &str) -> Json {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let out = std::process::Command::new("node")
        .current_dir(root)
        .args(["--input-type=module", "-e", &format!("const s = (await import('./src/aircraft/{id}/spec.js')).default; process.stdout.write(JSON.stringify(s));")])
        .output().expect("node");
    json::parse(std::str::from_utf8(&out.stdout).unwrap()).unwrap()
}

fn counted<R>(f: impl FnOnce() -> R) -> (R, usize) {
    COUNT.store(0, Ordering::Relaxed);
    ON.store(true, Ordering::Relaxed);
    let r = f();
    ON.store(false, Ordering::Relaxed);
    (r, COUNT.load(Ordering::Relaxed))
}

/// n frames at 60 Hz; the lever follows pendingThrottle like the input module. Returns the allocations.
fn fw_steps(fw: &mut FixedWing, w: &mut world::FlatWorld, inp: &mut Input, n: usize, pilot: impl Fn(usize, &FixedWing, &mut Input)) -> usize {
    let mut allocs = 0;
    for i in 0..n {
        pilot(i, fw, inp);
        let x = *inp;
        allocs += counted(|| fw.step(1.0 / 60.0, &x, Some(&mut *w))).1;
        if let Some(p) = fw.pending_throttle.take() { inp.throttle = p; }
    }
    allocs
}

/// One test (the counter is global: tests running in parallel threads would count each other's allocations).
#[test]
fn assisted_step_does_not_allocate() {
    fixed_wing();
    heli();
}

fn fixed_wing() {
    for id in ["a320neo", "f16"] {
        let mut fw = FixedWing::new(spec(id), &Json::Null);
        let mut w = world::FlatWorld::new("test");
        fw.reset(&Start { x: 0.0, z: -60.0, heading: Some(0.0), ..Default::default() }, Some(&mut w), &ResetOpts::default());
        fw.pending_throttle = None;
        let (_, a) = counted(|| fw.set_assist(true));
        assert!(a > 0, "{id}: creating the layer allocates (spec tables), once");
        let mut inp = Input::default();
        // take-off: a short push, rotate at the cue, climb-out, a roll held, a long pull, a dive
        let a = fw_steps(&mut fw, &mut w, &mut inp, 6000, |i, f, inp| {
            if i < 20 && inp.throttle < 0.3 { inp.throttle += 0.02; }
            inp.pitch = if f.on_ground && f.ias > f.v_speeds.vr { 0.6 } else if i > 3000 && i < 3600 { 1.0 } else if i > 4500 { -1.0 } else { 0.0 };
            inp.roll = if i > 2400 && i < 2700 { 1.0 } else { 0.0 };
        });
        assert_eq!(a, 0, "{id}: assisted take-off / protections");
        assert!(!fw.on_ground && !fw.crashed, "{id}: airborne");
        // "İnişe geç" from 12 km to the stop
        let d = 12000.0;
        fw.reset(&Start { x: 1500.0, z: d - 300.0, heading: Some(-0.4), altitude: Some(4.0 + d * (3.0f64).to_radians().tan() + 150.0), speed: Some(100.0) },
            Some(&mut w), &ResetOpts { approach: Some(false), gear_down: Some(false), flap_index: Some(0.0), ..Default::default() });
        if let Some(p) = fw.pending_throttle.take() { inp.throttle = p; }
        inp.pitch = 0.0; inp.roll = 0.0;
        let (ok, a) = counted(|| fw.assist_request_approach(Some(&mut w), &[]));
        assert!(ok && a == 0, "{id}: request (allocs {a})");
        let a = fw_steps(&mut fw, &mut w, &mut inp, 60 * 400, |_, _, _| {});
        assert_eq!(a, 0, "{id}: assisted approach / landing / roll-out");
        assert!(fw.on_ground && !fw.crashed, "{id}: landed (gs {})", fw.ground_speed);
    }
}

fn heli() {
    let mut h = HelicopterModel::new(spec("uh60"), &Json::Null);
    let mut w = world::FlatWorld::new("test");
    h.reset(&HStart { x: 0.0, z: 0.0, heading: 0.0, altitude: None, speed: 0.0 }, Some(&mut w));
    h.set_assist(true);
    let mut inp = HInput::default();
    let mut run = |h: &mut HelicopterModel, inp: &mut HInput, n: usize, pilot: &dyn Fn(usize, &HelicopterModel, &mut HInput)| {
        let mut allocs = 0;
        for i in 0..n {
            pilot(i, h, inp);
            allocs += counted(|| { h.step(1.0 / 60.0, inp, Some(&mut w)); let _ = h.get_visual_state(); }).1;
        }
        allocs
    };
    // lift-off into the hover hold, beep up, forward push
    let a = run(&mut h, &mut inp, 60 * 45, &|i, h, inp| {
        if i < 30 && inp.throttle < 0.3 { inp.throttle += 0.02; }
        if i > 60 * 20 && h.afcs.ap.on && h.afcs.ap.altitude < 40.0 { inp.throttle += 0.003; }
    });
    assert_eq!(a, 0, "lift-off / hover");
    assert!(h.afcs.ap.on && h.agl > 5.0, "hover hold (agl {})", h.agl);
    let a = run(&mut h, &mut inp, 60 * 40, &|i, _, inp| { inp.pitch = if i < 60 * 15 { -0.9 } else { 0.0 }; inp.roll = if i > 60 * 25 && i < 60 * 29 { 1.0 } else { 0.0 }; });
    assert_eq!(a, 0, "forward flight / protections");
    let (_, a) = counted(|| h.assist_request_approach());
    assert_eq!(a, 0, "request");
    let a = run(&mut h, &mut inp, 60 * 150, &|_, _, _| {});
    assert_eq!(a, 0, "slow down / hover / vertical landing");
    assert!(h.on_ground && !h.crashed, "landed (agl {})", h.agl);
}
