//! Assisted approach runway choice on the real runway data (data/sf, data/ist): landingEnds (backup runways out),
//! pickRunway and runwayUnder against src/flight/assist.js through Node (`node` on PATH).
use gokyuzu_fdm::assist::{is_landing_end, pick_runway, runway_under};
use gokyuzu_fdm::autopilot::runway_ends_from_json;
use gokyuzu_fdm::json::{self, Json};

const JS: &str = r#"
import { readFileSync } from 'node:fs';
import { landingEnds, pickRunway, runwayUnder } from './src/flight/assist.js';
import { runwayEnds } from './src/flight/fixedwing-autopilot.js';
const out = {};
for (const map of ['sf', 'ist']) {
  const rw = JSON.parse(readFileSync(`./data/${map}/runways.json`, 'utf8'));
  const ends = runwayEnds(rw);
  const r = { landing: {}, pick: [], under: [] };
  for (const min of [0, 1400, 1600, 3000]) r.landing[min] = landingEnds(rw, min).map((e) => e.name);
  for (let i = 0; i < 400; i++) {
    const a = i * 2.399963, d = 500 + (i * 997) % 30000;
    const x = ends[0].x + d * Math.cos(a), z = ends[0].z + d * Math.sin(a), psi = (i * 0.7) % 6.283 - 3.14;
    const g = i % 2 ? 7000 : 5500, m = i % 3 ? 1600 : 1400;
    const p = pickRunway(rw, x, z, psi, { gate: g, minLength: m });
    r.pick.push(p ? p.name : null);
    const e = ends[i % ends.length], al = (i * 37) % (e.length + 100) - 50, lat = ((i * 13) % 60) - 30;
    const u = runwayUnder(rw, e.px + e.dx * al - e.dz * lat, e.pz + e.dz * al + e.dx * lat, e.course + ((i % 7) - 3) * 0.2);
    r.under.push(u ? u.name : null);
  }
  out[map] = r;
}
process.stdout.write(JSON.stringify(out));
"#;

#[test]
fn runway_choice_matches_js() {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let o = std::process::Command::new("node").current_dir(root).args(["--input-type=module", "-e", JS]).output().expect("node");
    assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
    let js = json::parse(std::str::from_utf8(&o.stdout).unwrap()).unwrap();
    let name = |names: &[String], i: Option<usize>| i.map_or(Json::Null, |i| Json::Str(names[i].clone()));
    for map in ["sf", "ist"] {
        let data = json::parse(&std::fs::read_to_string(format!("{root}/data/{map}/runways.json")).unwrap()).unwrap();
        let (ends, names) = runway_ends_from_json(&data);
        let r = js.get(map);
        for min in [0.0, 1400.0, 1600.0, 3000.0] {
            let want: Vec<String> = r.get("landing").get(&(min as u32).to_string()).as_arr().iter().map(|j| j.str().unwrap().to_string()).collect();
            let got: Vec<String> = ends.iter().enumerate().filter(|(_, e)| is_landing_end(e, min)).map(|(i, _)| names[i].clone()).collect();
            assert_eq!(got, want, "{map}: landingEnds(min {min})");
        }
        if map == "ist" { assert_eq!(ends.iter().filter(|e| e.backup).count(), 4, "ist: the four backup runway ends"); }
        for i in 0..400usize {
            let fi = i as f64;
            let (a, d) = (fi * 2.399963, (500 + (i * 997) % 30000) as f64);
            let (x, z) = (ends[0].x + d * gokyuzu_fdm::jsmath::cos(a), ends[0].z + d * gokyuzu_fdm::jsmath::sin(a));
            let psi = (fi * 0.7) % 6.283 - 3.14;
            let (g, m) = (if i % 2 == 1 { 7000.0 } else { 5500.0 }, if i % 3 != 0 { 1600.0 } else { 1400.0 });
            let p = pick_runway(&ends, x, z, psi, g, m);
            assert_eq!(&name(&names, p), r.get("pick").at(i), "{map}: pickRunway #{i}");
            let e = ends[i % ends.len()];
            let al = ((i * 37) as f64) % (e.length + 100.0) - 50.0;
            let lat = ((i * 13) % 60) as f64 - 30.0;
            let u = runway_under(&ends, e.px + e.dx * al - e.dz * lat, e.pz + e.dz * al + e.dx * lat, e.course + (((i % 7) as f64) - 3.0) * 0.2);
            assert_eq!(&name(&names, u), r.get("under").at(i), "{map}: runwayUnder #{i}");
        }
    }
}
