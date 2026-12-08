//! The flat test world of tests/fixedwing.test.mjs / js/record.mjs: ground at 4 m, no water, no obstacles, the test
//! strip along -Z plus the real SF runways for isOnRunway, runway ends from data/sf/runways.json or the test runway 36.
use gokyuzu_fdm::autopilot::{runway_ends_from_json, RunwayEnd};
use gokyuzu_fdm::jsmath as m;
use gokyuzu_fdm::json::{self, Json};
use gokyuzu_fdm::world::{World, WorldCaps};

const ELEV: f64 = 4.0;

struct Rect { ax: f64, az: f64, ux: f64, uz: f64, len: f64, half: f64 }

pub struct FlatWorld { ends: Vec<RunwayEnd>, rects: Vec<Rect>, #[allow(dead_code)] pub names: Vec<String> }

fn sf_runways() -> Json {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data/sf/runways.json");
    json::parse(&std::fs::read_to_string(p).expect("data/sf/runways.json")).unwrap()
}

fn test_runways() -> Json {
    json::parse(r#"{ "airports": [{ "icao": "TEST", "elevation": 4, "runways": [{ "id": "18/36", "width": 60, "elevation": 4,
      "ends": [{ "ident": "36", "x": 0, "z": 0, "headingTrue": 0 }, { "ident": "18", "x": 0, "z": -4000, "headingTrue": 180 }] }] }] }"#).unwrap()
}

impl FlatWorld {
    pub fn new(which: &str) -> FlatWorld {
        let sf = sf_runways();
        let mut rects = Vec::new();
        for apt in sf.get("airports").as_arr() {
            for r in apt.get("runways").as_arr() {
                let (a, b) = (r.get("ends").at(0), r.get("ends").at(1));
                let (dx, dz) = (b.f_or("x", f64::NAN) - a.f_or("x", f64::NAN), b.f_or("z", f64::NAN) - a.f_or("z", f64::NAN));
                let len = m::hypot2(dx, dz);
                rects.push(Rect { ax: a.f_or("x", f64::NAN), az: a.f_or("z", f64::NAN), ux: dx / len, uz: dz / len, len, half: r.f_or("width", f64::NAN) / 2.0 });
            }
        }
        let data = if which == "test" { test_runways() } else { sf };
        let (ends, names) = runway_ends_from_json(&data);
        FlatWorld { ends, rects, names }
    }
    fn real_runway(&self, x: f64, z: f64) -> bool {
        for r in &self.rects {
            let (px, pz) = (x - r.ax, z - r.az);
            let along = px * r.ux + pz * r.uz;
            if along >= 0.0 && along <= r.len && m::abs(px * -r.uz + pz * r.ux) <= r.half { return true; }
        }
        false
    }
}

impl World for FlatWorld {
    fn caps(&self) -> WorldCaps {
        WorldCaps { ground: true, water: true, on_runway: true, hit_test: true, obstacle_span: false, obstacle_height: true, runways: true }
    }
    fn ground_height(&mut self, _x: f64, _z: f64) -> f64 { ELEV }
    fn is_water(&mut self, _x: f64, _z: f64) -> bool { false }
    fn is_on_runway(&mut self, x: f64, z: f64) -> bool { (m::abs(x) < 30.0 && z < 50.0 && z > -4050.0) || self.real_runway(x, z) }
    fn hit_test(&mut self, _x: f64, _y: f64, _z: f64, _r: f64) -> Option<u32> { None }
    fn obstacle_height(&mut self, _x: f64, _z: f64) -> f64 { f64::NEG_INFINITY }
    fn runway_ends(&self) -> &[RunwayEnd] { &self.ends }
}
