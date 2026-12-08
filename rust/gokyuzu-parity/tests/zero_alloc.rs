//! The per-frame path (step) must not touch the heap: a counting global allocator around step() for every fixed-wing
//! type, on the ground and in the air, with the autopilot, failures and the look-ahead in play. Specs come from the
//! JS sources through Node (`node` on PATH).
use gokyuzu_fdm::failures::{FailInput, Kind};
use gokyuzu_fdm::fixedwing::{Action, FixedWing, Input, ResetOpts, Start};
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

fn steps(fw: &mut FixedWing, w: &mut world::FlatWorld, n: usize, inp: impl Fn(usize) -> Input) -> usize {
    let mut allocs = 0;
    for i in 0..n {
        let x = inp(i);
        COUNT.store(0, Ordering::Relaxed);
        ON.store(true, Ordering::Relaxed);
        fw.step(1.0 / 60.0, &x, Some(w));
        ON.store(false, Ordering::Relaxed);
        allocs += COUNT.load(Ordering::Relaxed);
    }
    allocs
}

#[test]
fn step_does_not_allocate() {
    for id in ["a320neo", "b737", "f16", "f22"] {
        let sp = spec(id);
        COUNT.store(0, Ordering::Relaxed);
        ON.store(true, Ordering::Relaxed);
        let mut fw = FixedWing::new(sp, &Json::Null);
        ON.store(false, Ordering::Relaxed);
        assert!(COUNT.load(Ordering::Relaxed) > 0, "the counter sees allocations (construction allocates)");
        let mut w = world::FlatWorld::new("test");
        // ground: run-up, roll, rotate
        fw.reset(&Start { x: 0.0, z: 0.0, heading: Some(0.0), ..Default::default() }, Some(&mut w), &ResetOpts::default());
        let a = steps(&mut fw, &mut w, 1500, |i| Input { throttle: 1.0, brake: if i < 200 { 1.0 } else { 0.0 }, pitch: if i > 900 { 0.6 } else { 0.0 }, ..Default::default() });
        assert_eq!(a, 0, "{id}: ground");
        // final approach on the autopilot, with failures
        fw.reset(&Start { x: 0.0, z: 7700.0, heading: Some(0.0), altitude: Some(4.0 + 8000.0 * (3.0f64).to_radians().tan()), speed: None }, Some(&mut w), &ResetOpts::default());
        fw.command(Action::Autopilot);
        let a = steps(&mut fw, &mut w, 3000, |_| Input { throttle: 0.5, ..Default::default() });
        assert_eq!(a, 0, "{id}: approach");
        fw.failures_inject(Kind::Engine, &FailInput { index: Some(0.0), restartable: Some(true), ..Default::default() });
        fw.failures_inject(Kind::Fire, &FailInput { index: Some(0.0), delay: Some(1.0), ..Default::default() });
        let a = steps(&mut fw, &mut w, 2000, |i| Input { throttle: 1.0, pitch: ((i as f64) * 0.01).sin() * 0.5, roll: 0.3, ..Default::default() });
        assert_eq!(a, 0, "{id}: failures");
    }
}
