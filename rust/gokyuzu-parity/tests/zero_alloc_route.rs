//! Route / LNAV (gokyuzu_fdm::nav) must not touch the heap per frame: a counting global allocator around step() with a
//! route attached. A320neo: user waypoints, an in-flight insert, the approach to the test runway (TEST 36) flown in NAV
//! to the autoland; UH-60: waypoints and the helicopter approach to the hover point. Route edits are host calls between
//! frames and are not counted. Specs come from the JS sources through Node (`node` on PATH).
use gokyuzu_fdm::fixedwing::{Action, FixedWing, Input, ResetOpts, Start};
use gokyuzu_fdm::helicopter::{HAction, HInput, HStart, HelicopterModel};
use gokyuzu_fdm::json::{self, Json};
use gokyuzu_fdm::nav::{NavCat, NavEnv, Route};
use gokyuzu_fdm::world::World;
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

/// A route over the test world (env: obstacle query, no bounds), first waypoint id 1.
fn new_route(w: &world::FlatWorld) -> Route {
    let mut r = Route::new(1);
    r.env = Some(NavEnv { obstacle: w.caps().obstacle_height, bounds: None });
    r
}

/// One test (the counter is global: tests running in parallel threads would count each other's allocations).
#[test]
fn route_step_does_not_allocate() {
    fixed_wing();
    heli();
}

fn fixed_wing() {
    let sp = spec("a320neo");
    let spawn = sp.f("spawnSpeed");
    let mut fw = FixedWing::new(sp, &Json::Null);
    let mut w = world::FlatWorld::new("test");
    let rw36 = w.runway_ends().iter().copied().find(|e| e.landing && e.x == 0.0 && e.z == 0.0).expect("TEST 36");
    fw.reset(&Start { x: 4000.0, z: 42000.0, heading: Some(0.0), altitude: Some(1200.0), speed: spawn }, Some(&mut w), &ResetOpts::default());
    let mut inp = Input { throttle: fw.pending_throttle.take().unwrap_or(0.6), ..Default::default() };
    let mut r = new_route(&w);
    {
        let mut wo: Option<&mut dyn World> = Some(&mut w);
        r.add(4000.0, 32000.0, None, Some(1100.0), &mut wo);
        r.add(1500.0, 24000.0, None, None, &mut wo);
        r.set_default_alt(Some(900.0));
        r.set_approach(&rw36, Some(NavCat::Airliner), None, &mut wo);
    }
    fw.set_route(Some(Box::new(r)));
    fw.command(Action::Autopilot);
    let steps = |fw: &mut FixedWing, w: &mut world::FlatWorld, inp: &mut Input, n: usize| {
        let mut allocs = 0;
        for _ in 0..n {
            let x = *inp;
            allocs += counted(|| fw.step(1.0 / 60.0, &x, Some(&mut *w))).1;
            if let Some(p) = fw.pending_throttle.take() { inp.throttle = p; }
        }
        allocs
    };
    let a = steps(&mut fw, &mut w, &mut inp, 60 * 40);
    assert_eq!(a, 0, "a320neo: NAV en route");
    assert!(fw.autopilot.lnav, "a320neo: LNAV engaged");
    // an insert in flight (host call, not counted), then on to the approach, the autoland and the roll-out
    {
        let mut wo: Option<&mut dyn World> = Some(&mut w);
        fw.route_mut().unwrap().add(2500.0, 28000.0, Some(1), Some(1000.0), &mut wo);
    }
    let a = steps(&mut fw, &mut w, &mut inp, 60 * 500);
    assert_eq!(a, 0, "a320neo: route, approach, autoland");
    assert!(!fw.crashed, "a320neo: not crashed");
    assert!(fw.route.as_ref().unwrap().active > 0, "a320neo: the route sequenced");
}

fn heli() {
    let mut h = HelicopterModel::new(spec("uh60"), &Json::Null);
    let mut w = world::FlatWorld::new("test");
    let rw36 = w.runway_ends().iter().copied().find(|e| e.landing && e.x == 0.0 && e.z == 0.0).expect("TEST 36");
    h.reset(&HStart { x: 1500.0, z: 3000.0, heading: 0.0, altitude: Some(300.0), speed: 40.0 }, Some(&mut w));
    let mut inp = HInput { throttle: h.pending_throttle.unwrap_or(0.5), ..Default::default() };
    let mut r = new_route(&w);
    {
        let mut wo: Option<&mut dyn World> = Some(&mut w);
        r.add(1500.0, -1000.0, None, Some(250.0), &mut wo);
        r.add(600.0, 1500.0, None, None, &mut wo);
        r.set_approach(&rw36, Some(NavCat::Helicopter), None, &mut wo);
    }
    h.set_route(Some(Box::new(r)));
    let mut run = |h: &mut HelicopterModel, inp: &mut HInput, n: usize| {
        let mut allocs = 0;
        for _ in 0..n { allocs += counted(|| { h.step(1.0 / 60.0, inp, Some(&mut w)); let _ = h.get_visual_state(); }).1; }
        allocs
    };
    let a = run(&mut h, &mut inp, 60);
    assert_eq!(a, 0, "uh60: route attached");
    h.command(HAction::Autopilot);
    let a = run(&mut h, &mut inp, 60 * 20);
    assert_eq!(a, 0, "uh60: autopilot");
    h.command(HAction::Nav);
    let a = run(&mut h, &mut inp, 60 * 400);
    assert_eq!(a, 0, "uh60: NAV legs, approach, hover point");
    assert!(!h.crashed, "uh60: not crashed");
    assert!(h.route.as_ref().unwrap().active > 0, "uh60: the route sequenced");
}
