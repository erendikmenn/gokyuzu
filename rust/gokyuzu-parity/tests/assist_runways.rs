//! Assisted approach runway choice on the real runway data (data/sf, data/ist): landingEnds (backup runways out),
//! pickRunway and runwayUnder against src/flight/assist.js through Node (`node` on PATH).
use gokyuzu_fdm::assist::{is_landing_end, pick_runway, runway_under};
use gokyuzu_fdm::autopilot::{runway_ends_from_json, RunwayEnd};
use gokyuzu_fdm::json::{self, Json};
use gokyuzu_fdm::world::{World, WorldCaps};

/// The map's runways, on no ground or among scattered hills of 198 m (whole numbers: the same in JS): pickRunway leaves out the ends behind one.
struct Ends { ends: Vec<RunwayEnd>, hills: bool }
impl World for Ends {
    fn caps(&self) -> WorldCaps { WorldCaps { ground: self.hills, runways: true, ..Default::default() } }
    fn ground_height(&mut self, x: f64, z: f64) -> f64 { if (((x / 1500.0).floor() * 31.0 + (z / 1500.0).floor() * 17.0) % 23.0 + 23.0) % 23.0 < 2.0 { 198.0 } else { 0.0 } }
    fn runway_ends(&self) -> &[RunwayEnd] { &self.ends }
}

const JS: &str = r#"
import { readFileSync } from 'node:fs';
import { landingEnds, pickRunway, runwayUnder } from './src/flight/assist.js';
import { runwayEnds } from './src/flight/fixedwing-autopilot.js';
const out = {}, hills = { getGroundHeight: (x, z) => ((((Math.floor(x / 1500) * 31 + Math.floor(z / 1500) * 17) % 23) + 23) % 23) < 2 ? 198 : 0 };
for (const map of ['sf', 'ist']) {
  const rw = JSON.parse(readFileSync(`./data/${map}/runways.json`, 'utf8'));
  const ends = runwayEnds(rw);
  const r = { landing: {}, pick: [], hills: [], want: [], under: [] };
  for (const min of [0, 1400, 1600, 3000]) r.landing[min] = landingEnds(rw, min).map((e) => e.name);
  for (let i = 0; i < 400; i++) {
    const a = i * 2.399963, d = 500 + (i * 997) % 30000;
    const x = ends[0].x + d * Math.cos(a), z = ends[0].z + d * Math.sin(a), psi = (i * 0.7) % 6.283 - 3.14;
    const g = i % 2 ? 7000 : 5500, m = i % 3 ? 1600 : 1400;
    const p = pickRunway(rw, x, z, psi, { gate: g, minLength: m });
    r.pick.push(p ? p.name : null);
    const q = pickRunway(rw, x, z, psi, { gate: g, minLength: m, world: hills });
    r.hills.push(q ? q.name : null);
    // three ends asked for (a mission's landing) in 12 m/s of wind from all round: some have it from behind, some are short or behind a hill
    const want = [i, i * 7 + 3, i * 5 + 1].map((k) => ends[k % ends.length].name), wind = { wx: 12 * Math.cos(i * 0.9), wz: 12 * Math.sin(i * 0.9) };
    const s = pickRunway(rw, x, z, psi, { gate: g, minLength: m, world: hills, want, wind });
    r.want.push(s ? s.name : null);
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
        let (mut differ, mut asked, mut refused, mut used) = (0, 0, 0, std::collections::BTreeSet::new());
        for i in 0..400usize {
            let fi = i as f64;
            let (a, d) = (fi * 2.399963, (500 + (i * 997) % 30000) as f64);
            let (x, z) = (ends[0].x + d * gokyuzu_fdm::jsmath::cos(a), ends[0].z + d * gokyuzu_fdm::jsmath::sin(a));
            let psi = (fi * 0.7) % 6.283 - 3.14;
            let (g, m) = (if i % 2 == 1 { 7000.0 } else { 5500.0 }, if i % 3 != 0 { 1600.0 } else { 1400.0 });
            let pick = |hills: bool, want: &[f64], wind| {
                let mut w = Ends { ends: ends.clone(), hills };
                let e = pick_runway(&mut Some(&mut w), x, z, psi, g, m, want, wind)?;
                ends.iter().position(|o| o.id == e.id)
            };
            let (p, q) = (name(&names, pick(false, &[], None)), name(&names, pick(true, &[], None)));
            let want = [i, i * 7 + 3, i * 5 + 1].map(|k| ends[k % ends.len()].id as f64);
            let s = pick(true, &want, Some((12.0 * gokyuzu_fdm::jsmath::cos(fi * 0.9), 12.0 * gokyuzu_fdm::jsmath::sin(fi * 0.9))));
            assert_eq!(&name(&names, s), r.get("want").at(i), "{map}: pickRunway #{i}, three ends asked for in wind");
            if s.is_some_and(|k| want.contains(&(ends[k].id as f64))) { asked += 1; } else { refused += 1; }
            assert_eq!(&p, r.get("pick").at(i), "{map}: pickRunway #{i}");
            assert_eq!(&q, r.get("hills").at(i), "{map}: pickRunway among hills #{i}");
            differ += (p != q) as usize;
            if let Json::Str(s) = &q { used.insert(s.clone()); }
            let e = ends[i % ends.len()];
            let al = ((i * 37) as f64) % (e.length + 100.0) - 50.0;
            let lat = ((i * 13) % 60) as f64 - 30.0;
            let u = runway_under(&ends, e.px + e.dx * al - e.dz * lat, e.pz + e.dz * al + e.dx * lat, e.course + (((i % 7) as f64) - 3.0) * 0.2);
            assert_eq!(&name(&names, u), r.get("under").at(i), "{map}: runwayUnder #{i}");
        }
        assert!(differ > 10 && used.len() > 4, "{map}: the hills change the choice ({differ} of 400) and leave several ends ({})", used.len());
        assert!(asked > 100 && refused > 10, "{map}: an end asked for is taken ({asked} of 400), and refused when none of the three will do ({refused})");
    }
}
