//! src/nav port vs tests/nav.test.mjs geometry (KSFO 28R from the Golden Gate, straight in, established on final,
//! helicopter, no env) and a route + LNAV sequence. Expected values: the JS model in Node 26.8.2 arm64 (bit patterns),
//! so the file runs with `--features v8-arm64-fma` only (portable fdlibm is within 1 ulp).
#![cfg(feature = "v8-arm64-fma")]
use gokyuzu_fdm::autopilot::runway_ends_from_json;
use gokyuzu_fdm::json;
use gokyuzu_fdm::nav::{build_approach, Bounds, From, Lnav, NavCat, NavEnv, NavIn, NavPhase, Route, Wp, WpKind};
use gokyuzu_fdm::world::{World, WorldCaps};

struct Flat;
impl World for Flat {
    fn caps(&self) -> WorldCaps { WorldCaps { ground: true, ..Default::default() } }
    fn ground_height(&mut self, _x: f64, _z: f64) -> f64 { 4.0 }
}

const RAD: f64 = std::f64::consts::PI / 180.0;
const BOUNDS: Bounds = Bounds { min_x: -16467.0, max_x: 20799.0, min_z: -28016.0, max_z: 7745.0 };
const GGB: &[(WpKind, u64, u64, u64)] = &[
    (WpKind::Base, 0x40d539321dedccb1, 0x40b44f6557bf0fd8, 0x408d870a3d70a3d7),
    (WpKind::If, 0x40ccc0f86ebb0948, 0x40bcfb5390ca2e6e, 0x408400a3d70a3d71),
    (WpKind::Faf, 0x40c796fc67521e94, 0x40b79f10f6a16775, 0x408400a3d70a3d71),
    (WpKind::Thr, 0x40988e8f5c28f5c3, 0x408290f5c28f5c29, 0x4010000000000000),
];
const STRAIGHT: &[(WpKind, u64, u64, u64)] = &[
    (WpKind::If, 0x40ccc0f86ebb0948, 0x40bcfb5390ca2e6e, 0x408400a3d70a3d71),
    (WpKind::Faf, 0x40c796fc67521e94, 0x40b79f10f6a16775, 0x408400a3d70a3d71),
    (WpKind::Thr, 0x40988e8f5c28f5c3, 0x408290f5c28f5c29, 0x4010000000000000),
];
const EST: &[(WpKind, u64, u64, u64)] = &[
    (WpKind::Faf, 0x40bbb62097c44f84, 0x40ab08c002ca5e4e, 0x4074f47ae147ae15),
    (WpKind::Thr, 0x40988e8f5c28f5c3, 0x408290f5c28f5c29, 0x4010000000000000),
];
const HELI: &[(WpKind, u64, u64, u64)] = &[
    (WpKind::Base, 0x40b7abae038279c5, 0x409345ed2e1ee45c, 0x4071251eb851eb85),
    (WpKind::If, 0x40af8aa4907ceace, 0x409d476283a1e044, 0x4066dc28f5c28f5c),
    (WpKind::Hov, 0x4097b98acb77f060, 0x4081b3d74bdba2fa, 0x4027000000000000),
];
const FIGHTERNOENV: &[(WpKind, u64, u64, u64)] = &[
    (WpKind::Base, 0x40d0b23e03a663fa, 0x40aea0020a6da789, 0x4088c3d70a3d70a4),
    (WpKind::If, 0x40c6552ecded8ea4, 0x40b651065aac1db4, 0x407e7ae147ae147b),
    (WpKind::Faf, 0x40c28c77e56a35b5, 0x40b263783ce6a841, 0x407e7ae147ae147b),
    (WpKind::Thr, 0x40988e8f5c28f5c3, 0x408290f5c28f5c29, 0x4010000000000000),
];

fn ksfo28r() -> gokyuzu_fdm::autopilot::RunwayEnd {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data/sf/runways.json");
    let (ends, names) = runway_ends_from_json(&json::parse(&std::fs::read_to_string(p).unwrap()).unwrap());
    let i = names.iter().position(|n| n == "KSFO 28R").unwrap();
    assert_eq!(i, 4);
    ends[i]
}

fn check(name: &str, got: &[Wp], want: &[(WpKind, u64, u64, u64)]) {
    assert_eq!(got.len(), want.len(), "{name}: point count");
    for (g, w) in got.iter().zip(want) {
        assert_eq!(g.kind, w.0, "{name}");
        assert_eq!((g.x.to_bits(), g.z.to_bits(), g.alt.unwrap().to_bits()), (w.1, w.2, w.3), "{name} {:?}", g.kind);
        assert!(g.fixed_alt);
    }
}

fn build(cat: NavCat, from: From, env: Option<NavEnv>) -> Vec<Wp> {
    let rw = ksfo28r();
    let mut out = [Wp::default(); 4];
    let mut id = 1;
    let mut flat = Flat;
    let mut w: Option<&mut dyn World> = Some(&mut flat);
    let n = build_approach(&rw, cat, &from, env.as_ref(), &mut w, &mut id, &mut out);
    assert_eq!(id, 1 + n as u32, "one id per point");
    out[..n].to_vec()
}

/// runwayEnds gsTan (fixedwing-autopilot.js): the end's `glideslope` (deg) when a number in 2.5..4.5, else 3°; the
/// expected doubles are V8's Math.tan(g * Math.PI / 180) (node, bit patterns)
#[test]
fn runway_end_glideslope() {
    let txt = r#"{"airports":[{"icao":"TST","elevation":10,"runways":[
        {"ends":[{"ident":"A","x":0,"z":0,"headingTrue":90,"glideslope":3.5},{"ident":"B","x":3000,"z":0,"headingTrue":270,"glideslope":3.2}]},
        {"ends":[{"ident":"C","x":0,"z":100,"headingTrue":90,"glideslope":2.5},{"ident":"D","x":3000,"z":100,"headingTrue":270,"glideslope":4.5}]},
        {"ends":[{"ident":"E","x":0,"z":200,"headingTrue":90,"glideslope":2.4},{"ident":"F","x":3000,"z":200,"headingTrue":270,"glideslope":4.6}]},
        {"ends":[{"ident":"G","x":0,"z":300,"headingTrue":90,"glideslope":"3.5"},{"ident":"H","x":3000,"z":300,"headingTrue":270,"glideslope":null}]},
        {"ends":[{"ident":"I","x":0,"z":400,"headingTrue":90},{"ident":"J","x":3000,"z":400,"headingTrue":270,"glideslope":true}]}]}]}"#;
    let (ends, names) = runway_ends_from_json(&json::parse(txt).unwrap());
    let (t3, t35, t32, t25, t45) = (0x3faad53144273e73u64, 0x3faf50b4fa91688au64, 0x3faca00ffeafc647u64, 0x3fa65aba23cf256du64, 0x3fb425cb88f37c5au64);
    let want = [t35, t32, t25, t45, t3, t3, t3, t3, t3, t3];
    for (i, w) in want.iter().enumerate() {
        assert_eq!(ends[i].gs_tan.to_bits(), *w, "{}: {} vs {}", names[i], ends[i].gs_tan, f64::from_bits(*w));
    }
    // the SF data has no glideslope: every end 3°, and the G/S altitude 6000 m before the 28R aim point on it
    let rw = ksfo28r();
    assert_eq!(rw.gs_tan.to_bits(), t3);
    let mut g = gokyuzu_fdm::autopilot::Geo::default();
    let mut e35 = rw; e35.gs_tan = f64::from_bits(t35);
    gokyuzu_fdm::autopilot::approach_geometry(&e35, rw.aim_x - rw.dx * 6000.0, rw.aim_z - rw.dz * 6000.0, &mut g);
    assert_eq!(g.gs_alt, rw.elevation + 6000.0 * f64::from_bits(t35));
}

#[test]
fn glideslope_dots_matches_js() {
    // (gs_deg, h, along) → glideslopeDots({ gsDeg }, h, along) in V8 (NaN / ∞: an end without one, 3°)
    let cases: [(f64, f64, f64, u64); 9] = [
        (3.0, 60.0, 1200.0, 0xbfd928f5c3c55a53), (3.0, 150.0, 2500.0, 0x3ff3d2ba826d75a1),
        (3.5, 183.4, 3000.0, 0xbf70c1c50b9fb249), (3.5, 100.0, 3000.0, 0xc00f2ae8a5e9c814),
        (3.2, 400.0, 9000.0, 0xbffc146c05d45e26), (2.5, 10.0, 150.0, 0x40120588a7869dd3),
        (4.5, -5.0, 800.0, 0xc02281cc658817a5), (f64::NAN, 60.0, 1200.0, 0xbfd928f5c3c55a53), (f64::INFINITY, 60.0, 1200.0, 0xbfd928f5c3c55a53),
    ];
    for (g, h, a, w) in cases {
        let v = gokyuzu_fdm::autopilot::glideslope_dots(g, h, a);
        assert_eq!(v.to_bits(), w, "gs {g} h {h} along {a}: {v} vs {}", f64::from_bits(w));
    }
}

#[test]
fn approach_geometry_matches_js() {
    let rw = ksfo28r();
    let env = Some(NavEnv { obstacle: false, bounds: Some(BOUNDS) });
    check("ggb", &build(NavCat::Airliner, From { x: -14500.0, z: -23500.0, track: 100.0 * RAD }, env), GGB);
    check("straight", &build(NavCat::Airliner, From { x: rw.x - rw.dx * 30000.0, z: rw.z - rw.dz * 30000.0 + 1500.0, track: rw.course },
        Some(NavEnv { obstacle: false, bounds: None })), STRAIGHT);
    check("est", &build(NavCat::Airliner, From { x: rw.x - rw.dx * 9000.0, z: rw.z - rw.dz * 9000.0, track: rw.course }, env), EST);
    check("heli", &build(NavCat::Helicopter, From { x: -14500.0, z: -23500.0, track: 0.0 }, env), HELI);
    check("fighter, no env", &build(NavCat::Fighter, From { x: 0.0, z: 0.0, track: f64::NAN }, None), FIGHTERNOENV);
}

/// tests/nav.test.mjs "base leg shrunk down to 0.5": full length and the mirrored side outside the map → 0.85 … 0.50
/// of the base length; only 0.5 fits (route.js once stopped at 0.55: an accumulated k -= 0.05 skipped 0.5).
#[test]
fn base_leg_shrinks_to_half() {
    let j = json::parse(r#"{"airports":[{"icao":"TST","elevation":0,"runways":[{"id":"36/18","width":45,"elevation":0,
        "ends":[{"ident":"36","x":0,"z":0,"headingTrue":0},{"ident":"18","x":0,"z":-3000,"headingTrue":180}]}]}]}"#).unwrap();
    let rw = runway_ends_from_json(&j).0[0];
    let env = Some(NavEnv { obstacle: false, bounds: Some(Bounds { min_x: -30000.0, max_x: 30000.0, min_z: -30000.0, max_z: 14500.0 }) });
    let mut out = [Wp::default(); 4];
    let mut id = 1;
    let mut w: Option<&mut dyn World> = None;
    let n = build_approach(&rw, NavCat::Airliner, &From { x: 20000.0, z: 0.0, track: f64::NAN }, env.as_ref(), &mut w, &mut id, &mut out);
    let pts = &out[..n];
    let b = pts.iter().find(|p| p.kind == WpKind::Base).expect("base point");
    let f = pts.iter().find(|p| p.kind == WpKind::If).expect("IF");
    assert_eq!((b.x, b.z - f.z), (2600.0, 2600.0), "base leg 0.5 × 5200 m");
    // 100 m less map: 0.5 does not fit either → B stays outside at 0.5 on the same side (tests/nav.test.mjs twin)
    let env = Some(NavEnv { obstacle: false, bounds: Some(Bounds { min_x: -30000.0, max_x: 30000.0, min_z: -30000.0, max_z: 14400.0 }) });
    let n = build_approach(&rw, NavCat::Airliner, &From { x: 20000.0, z: 0.0, track: f64::NAN }, env.as_ref(), &mut w, &mut id, &mut out);
    let pts = &out[..n];
    let b = pts.iter().find(|p| p.kind == WpKind::Base).expect("base point");
    let f = pts.iter().find(|p| p.kind == WpKind::If).expect("IF");
    assert_eq!((f.z, b.x, b.z - f.z), (8.0 * 1852.0, 2600.0, 2600.0), "IF at 8 NM, base 0.5 × 5200 m");
    assert!(b.z > 14400.0 + 3000.0, "base outside the map");
}

/// tests/nav.test.mjs "a NaN altitude / speed counts as none": Some(NaN) = None in the setters (route.js orNull).
#[test]
fn nan_alt_speed_is_none() {
    let mut w: Option<&mut dyn World> = None;
    let mut r = Route::new(1);
    r.set_position(0.0, 0.0, 0.0);
    let a = r.add(1000.0, -5000.0, None, None, &mut w);
    let b = r.add(3000.0, -8000.0, None, Some(f64::NAN), &mut w);
    r.set_default_alt(Some(1500.0));
    assert!(r.set_alt(a, Some(f64::NAN)));
    let (ia, ib) = (r.index_of(a).unwrap(), r.index_of(b).unwrap());
    assert_eq!((r.wp(ia).alt, r.wp(ib).alt, r.alt_for(Some(r.wp(ia)))), (None, None, Some(1500.0)));
    r.set_default_alt(Some(f64::NAN));
    assert_eq!(r.default_alt, None);
    assert!(r.set_speed(a, Some(f64::NAN), Some(0.8)));
    assert_eq!((r.wp(ia).spd, r.wp(ia).mach), (None, Some(0.8)));
    r.set_default_speed(Some(f64::NAN), None);
    assert_eq!((r.default_spd, r.default_mach), (None, None));
    r.set_default_speed(Some(f64::NAN), Some(0.8));
    assert_eq!((r.default_spd, r.default_mach), (None, Some(0.8)));
    assert!(r.set_speed(a, None, Some(f64::NAN)));
    assert_eq!((r.wp(ia).spd, r.wp(ia).mach), (None, None));
    assert!(r.set_alt(a, Some(f64::INFINITY)));
    assert_eq!(r.wp(ia).alt, Some(f64::INFINITY));
    assert!(r.set_alt(a, Some(-5.0)));
    assert_eq!(r.wp(ia).alt, Some(0.0));
}

#[test]
fn route_and_lnav_match_js() {
    let rw = ksfo28r();
    let mut flat = Flat;
    let mut w: Option<&mut dyn World> = Some(&mut flat);
    let mut r = Route::new(17);
    r.env = Some(NavEnv { obstacle: false, bounds: Some(BOUNDS) });
    r.set_position(-1500.0, -14500.0, 340.0 * RAD);
    let _a = r.add(-4000.0, -21000.0, None, Some(900.0), &mut w);
    let b = r.add(3000.0, -25000.0, None, Some(1200.0), &mut w);
    let _c = r.add(9000.0, -17000.0, Some(1), None, &mut w);
    r.set_default_alt(Some(1500.0));
    assert!(r.set_speed(b, None, Some(0.7)));
    assert!(r.set_approach(&rw, Some(NavCat::Airliner), None, &mut w));
    let ids: Vec<u32> = (0..r.len()).map(|i| r.wp(i).id).collect();
    assert_eq!(ids, vec![17, 19, 18, 20, 21, 22, 23]);
    let mut l = Lnav::new();
    let mut s = NavIn { x: -1500.0, z: -14500.0, vx: 0.0, vz: -120.0, alt: 600.0, hdg: 0.0, category: NavCat::Airliner, bank_max: 25.0 * RAD,
        roll_time: 5.0, heading_gain: 2.0, on_ground: false };
    let want: &[(bool, usize, usize, WpKind, NavPhase, u32, [u64; 10])] = &[
        (true, 0, 7, WpKind::Wpt, NavPhase::Enroute, 0, [0x40bb3431b31117ca, 0x40752f665ad6c92f, 0xbfd77fc6ae0c8e62, 0x0000000000000000, 0x8000000000000000, 0xbfd77fc6ae0c8e62, 0x408c200000000000, 0x4060138d4fdf3b64, 0x40f58d12b9d9729e, 0x40a897ccd58e5663]),
        (true, 1, 7, WpKind::Wpt, NavPhase::Enroute, 1, [0x40ca50b8a06f2503, 0x405a99da241bde48, 0x3ffde8a225150891, 0x40648a41462fcf46, 0x406020f71f0f34ce, 0x3ffcb0bb53932e6b, 0x4097700000000000, 0x4060138d4fdf3b64, 0x40f3d1cf2b821ace, 0x40a897ccd58e5663]),
        (true, 2, 7, WpKind::Wpt, NavPhase::Enroute, 2, [0x40c2e78635f55667, 0x407448fa2441c5be, 0xbfe4978fa3269ee1, 0xc06e36b851eb8502, 0x40743f851eb85200, 0xbfe100edf132e775, 0x4092c00000000000, 0x406cd5cfb051d68a, 0x40f073a8de32e0fa, 0x40a897ccd58e5663]),
        (true, 3, 7, WpKind::Base, NavPhase::Approach, 3, [0x40e135f9ede54540, 0x406286fd26106962, 0x4004b0e6e79fb26c, 0xc0325f1b3c14c098, 0x40721ca29be16f87, 0x4004c252333d7167, 0x408d870a3d70a3d7, 0x405b02209aaa3ad2, 0x40ec093710e9361d, 0x40a897ccd58e5663]),
        (true, 4, 7, WpKind::If, NavPhase::Approach, 4, [0x40bbfffb43f29045, 0x406e86a8d2b46518, 0xbffe0a09b86dd0fa, 0x40900449fa64454c, 0x407039a9c86b00be, 0xc002f9b4b1a1f633, 0x408400a3d70a3d71, 0x405b02209aaa3ad2, 0x40d577fed0fca411, 0x40a897ccd58e5663]),
        (true, 5, 7, WpKind::Faf, NavPhase::Final, 5, [0x40a850c69d125a1c, 0x4072641f5ed72298, 0xbff1790c0e4bba6d, 0x4065879dfaccde2f, 0xc06017eed1460f7e, 0xbff2c0023109753f, 0x408400a3d70a3d71, 0x4057266516db0dd8, 0x40cd32c2383e8f33, 0x40a897ccd58e5663]),
    ];
    for (k, wnt) in want.iter().enumerate() {
        let o = *l.update(Some(&mut r), &s, 0.1);
        assert_eq!((o.valid, o.index, o.count, o.kind, o.phase, o.seq), (wnt.0, wnt.1, wnt.2, Some(wnt.3), wnt.4, wnt.5), "update {k}");
        let got = [o.dist, o.brg, o.course, o.xtk, o.along, o.track_cmd, o.alt, o.speed, o.remaining, o.turn_radius].map(f64::to_bits);
        assert_eq!(got, wnt.6, "update {k}: dist brg course xtk along trackCmd alt speed remaining turnRadius");
        let wp = *r.wp(r.active.min(r.len() - 1));
        s.x = s.x + (wp.x - s.x) * 0.97; s.z = s.z + (wp.z - s.z) * 0.97;
    }
    assert_eq!((r.version, r.seq, r.active), (6, 5, 5));
}

fn sf_end(name: &str) -> gokyuzu_fdm::autopilot::RunwayEnd {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data/sf/runways.json");
    let (ends, names) = runway_ends_from_json(&json::parse(&std::fs::read_to_string(p).unwrap()).unwrap());
    ends[names.iter().position(|n| n == name).unwrap()]
}

/// tests/nav.test.mjs "setApproach while flying the approach": the new approach from its first point, leg from the
/// present position (another runway, another category); past the user points it is built from the present position.
#[test]
fn set_approach_while_flying_restarts() {
    let mut w: Option<&mut dyn World> = None;
    let (r28r, r28l) = (sf_end("KSFO 28R"), sf_end("KSFO 28L"));
    let at = |rw: &gokyuzu_fdm::autopilot::RunwayEnd, d: f64, lat: f64| (rw.x - d * rw.dx - lat * rw.dz, rw.z - d * rw.dz + lat * rw.dx);
    let (p0, p1) = (at(&r28r, 30000.0, 4000.0), at(&r28r, 9000.0, 0.0));
    let env = Some(NavEnv { obstacle: false, bounds: Some(BOUNDS) });
    let flown = |user: bool, w: &mut Option<&mut dyn World>| {
        let mut r = Route::new(1);
        r.set_position(p0.0, p0.1, r28r.course);
        if user { let u = at(&r28r, 25000.0, 3000.0); r.add(u.0, u.1, None, None, w); }
        assert!(r.set_approach(&r28r, Some(NavCat::Airliner), env, w));
        while r.wp(r.active).kind != WpKind::Thr { r.sequence(); }
        r.set_position(p1.0, p1.1, r28r.course);
        r
    };
    let s = NavIn { x: p1.0, z: p1.1, vx: 70.0 * r28r.course.sin(), vz: -70.0 * r28r.course.cos(), alt: 500.0, hdg: r28r.course,
        category: NavCat::Airliner, bank_max: 25.0 * RAD, roll_time: 5.0, heading_gain: 2.0, on_ground: false };
    // another runway: 2 points from 28R's final
    let mut r = flown(false, &mut w);
    assert_eq!((r.len(), r.wp(0).kind, r.active), (3, WpKind::If, 2));
    let mut l = Lnav::new();
    assert!(l.update(Some(&mut r), &s, 1.0 / 60.0).app_arm);
    assert!(r.set_approach(&r28l, Some(NavCat::Airliner), env, &mut w));
    let o = *l.update(Some(&mut r), &s, 1.0 / 60.0);
    assert_eq!((r.len(), r.active, r.has_active(), r.finished), (2, 0, true, false));
    assert_eq!((o.valid, o.kind, o.rw.map(|e| e.id)), (true, Some(WpKind::Faf), Some(r28l.id)));
    assert_eq!((r.origin_x, r.origin_z), p1);
    // another category (map.js setFlight)
    let mut rc = flown(false, &mut w);
    assert!(rc.set_approach(&r28r, Some(NavCat::Fighter), None, &mut w));
    assert_eq!((rc.len(), rc.wp(0).kind, rc.active, rc.has_active(), (rc.origin_x, rc.origin_z)), (2, WpKind::Faf, 0, true, p1));
    // a longer approach: established on 28R (THR leg active), then 28L from 30 km out → its first point
    let mut rl = Route::new(1);
    rl.set_position(p1.0, p1.1, r28r.course);
    assert!(rl.set_approach(&r28r, Some(NavCat::Airliner), env, &mut w));
    rl.sequence();
    assert_eq!((rl.len(), rl.active), (2, 1));
    rl.set_position(p0.0, p0.1, r28r.course);
    assert!(rl.set_approach(&r28l, Some(NavCat::Airliner), env, &mut w));
    assert_eq!((rl.len(), rl.wp(0).kind, rl.active, rl.has_active(), (rl.origin_x, rl.origin_z)), (3, WpKind::If, 0, true, p0));
    // user point passed
    let mut ru = flown(true, &mut w);
    assert!(ru.set_approach(&r28l, Some(NavCat::Airliner), env, &mut w));
    let f = ru.approach.as_ref().unwrap().from.unwrap();
    assert_eq!((ru.user.len(), ru.active, ru.has_active(), (f.x, f.z)), (1, 1, true, p1));
    // flown to the end, then a user point moved: rebuilt from that point as before (no restart)
    let mut rf = flown(true, &mut w);
    while rf.has_active() { rf.sequence(); }
    let u0 = rf.user[0];
    assert!(rf.move_wp(u0.id, u0.x + 500.0, u0.z, &mut w));
    let f = rf.approach.as_ref().unwrap().from.unwrap();
    assert_eq!((rf.finished, f.x, f.z), (true, u0.x + 500.0, u0.z));
}
