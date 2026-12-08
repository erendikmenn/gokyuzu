//! Route / LNAV (gokyuzu_fdm::nav) in the replay: the recorded route + guidance fields (js/route-scenarios.mjs
//! `fwRouteFields` / `heliRouteFields`) and the route operations (`routeNew`, `route`, `setRoute`).
//!
//! The recorder keeps one route object, attached to the model or not. Here the route lives in the model while attached
//! (`model.route`) and in `RouteHost::held` while detached; `RouteHost::get` is the recorder's `getRoute()`.
use super::jnum;
use gokyuzu_fdm::fixedwing::FixedWing;
use gokyuzu_fdm::heli_afcs::HMode;
use gokyuzu_fdm::helicopter::HelicopterModel;
use gokyuzu_fdm::json::Json;
use gokyuzu_fdm::nav::{Bounds, LnavOut, NavCat, NavEnv, Route};
use gokyuzu_fdm::world::World;

fn b(x: bool) -> f64 { if x { 1.0 } else { 0.0 } }

#[derive(Default)]
pub struct RouteHost { pub held: Option<Box<Route>> }

impl RouteHost {
    /// The recorder's route (held, else the one attached to the model).
    pub fn get<'a>(&'a self, attached: Option<&'a Route>) -> Option<&'a Route> { self.held.as_deref().or(attached) }
}

/// Route / nav field shared by both recorders, None for a name this module does not know.
fn common(r: Option<&Route>, nav: Option<&LnavOut>, name: &str) -> Option<f64> {
    if let Some(field) = name.strip_prefix("rt.") {
        let Some(r) = r else { return Some(f64::NAN); };
        let n = r.n_wp;
        let sum = |g: &dyn Fn(&gokyuzu_fdm::nav::Wp) -> f64| { let mut s = 0.0; for i in 0..n { s += g(r.wp(i)) * (i + 1) as f64; } s };
        return Some(match field {
            "version" => r.version as f64, "seq" => r.seq as f64, "active" => r.active as f64, "finished" => b(r.finished),
            "len" => n as f64, "user" => r.user.len() as f64, "originX" => r.origin_x, "originZ" => r.origin_z,
            "px" => r.px, "pz" => r.pz, "ptrack" => r.ptrack, "pValid" => b(r.p_valid),
            "ids" => { let mut h = 7.0; for i in 0..n { h = (h * 31.0 + r.wp(i).id as f64) % 1000000007.0; } h }
            "kinds" => { let mut h = 0.0; for i in 0..n { h = h * 8.0 + r.wp(i).kind as u8 as f64; } h }
            "wx" => sum(&|w| w.x), "wz" => sum(&|w| w.z), "walt" => sum(&|w| w.alt.unwrap_or(-7.0)),
            "wspd" => sum(&|w| w.spd.unwrap_or(0.0) + w.mach.unwrap_or(0.0) * 1000.0),
            "defaults" => r.default_alt.unwrap_or(-7.0) + r.default_spd.unwrap_or(-11.0) * 1e5 + r.default_mach.unwrap_or(-13.0) * 1e9,
            "appRw" => r.approach.as_ref().map_or(-1.0, |a| a.rw.id as f64),
            "appFromTrack" => r.approach.as_ref().and_then(|a| a.from).map_or(f64::NAN, |f| f.track),
            _ => panic!("unknown field {name}"),
        });
    }
    let field = name.strip_prefix("nav.")?;
    if field == "present" { return Some(b(nav.is_some())); }
    let Some(n) = nav else { return Some(f64::NAN); };
    Some(match field {
        "valid" => b(n.valid), "index" => n.index as f64, "count" => n.count as f64,
        "kind" => n.kind.map_or(-1.0, |k| k as u8 as f64), "dist" => n.dist, "brg" => n.brg, "course" => n.course, "xtk" => n.xtk,
        "along" => n.along, "legLength" => n.leg_length, "trackCmd" => n.track_cmd, "alt" => n.alt, "speed" => n.speed,
        "phase" => n.phase as u8 as f64, "appArm" => b(n.app_arm), "rw" => n.rw.map_or(-1.0, |r| r.id as f64), "hover" => b(n.hover),
        "hx" => n.hx, "hz" => n.hz, "hAlt" => n.h_alt, "remaining" => n.remaining, "seq" => n.seq as f64, "finished" => b(n.finished),
        "turnRadius" => n.turn_radius, "legSpeed" => n.leg_speed, "spdMach" => n.spd_mach, "spdAuto" => b(n.spd_auto),
        _ => panic!("unknown field {name}"),
    })
}

/// Fixed-wing route field (fwRouteFields), None for a name this module does not know.
pub fn fw_get(f: &FixedWing, host: &RouteHost, name: &str) -> Option<f64> {
    if let Some(v) = common(host.get(f.route.as_deref()), f.nav(), name) { return Some(v); }
    let (a, s) = (&f.autopilot, &f.ap);
    Some(match name {
        "ap.lnav" => b(a.lnav), "ap.athr" => b(a.athr), "ap.mode" => a.mode as f64, "ap.phase" => s.phase as u8 as f64,
        "ap.routeApp" => b(s.route_app), "ap.app" => s.app.map_or(-1.0, |i| i as f64), "ap.navSeq" => s.nav_seq,
        "ap.navVer" => s.nav_ver, "ap.navSpeed" => s.nav_speed, "ap.cfgT" => s.cfg_t, "ap.vsCmd" => s.vs_cmd,
        // JS: the index of the end named A.approachRunway; the replay worlds' end ids are their indices
        "ap.approachRunway" => a.approach_runway.map_or(-1.0, |i| i as f64),
        _ => return None,
    })
}

/// Helicopter route field (heliRouteFields), None for a name this module does not know.
pub fn heli_get(h: &HelicopterModel, host: &RouteHost, name: &str) -> Option<f64> {
    if let Some(v) = common(host.get(h.route.as_deref()), h.nav(), name) { return Some(v); }
    Some(match name {
        "afcs.navHover" => b(h.afcs.nav_hover), "afcs.posCaptured" => b(h.afcs.pos_captured),
        "afcs.xRef" => h.afcs.x_ref, "afcs.zRef" => h.afcs.z_ref,
        "afcs.navAlt" => h.afcs.nav_alt, "afcs.altitude" => h.afcs.ap.altitude,
        "afcs.mode" => match h.afcs.ap.mode { HMode::Hover => 0.0, HMode::Cruise => 1.0, HMode::Nav => 2.0, HMode::None => -1.0 },
        "a.lnav" => b(h.autopilot.lnav), "a.on" => b(h.autopilot.on),
        _ => return None,
    })
}

fn opt(j: &Json) -> Option<f64> { if matches!(j, Json::Null) { None } else { Some(jnum(j)) } }
fn id(j: &Json) -> u32 { jnum(j) as u32 }

/// `routeNew` / `route` operations. `attached`: the model's route slot. Returns the key of the
/// `route` call's return value as the recorder writes it (`r`: waypoint id / true / false / null) for the comparison.
pub fn op(o: &Json, host: &mut RouteHost, attached: &mut Option<Box<Route>>, world: &mut dyn World) -> Option<(String, String)> {
    match o.s("op")? {
        "routeNew" => {
            let mut r = Route::new(jnum(o.get("firstId")) as u32);
            let bj = o.get("bounds");
            let bounds = if matches!(bj, Json::Obj(_)) {
                Some(Bounds { min_x: bj.f_or("minX", f64::NAN), max_x: bj.f_or("maxX", f64::NAN), min_z: bj.f_or("minZ", f64::NAN), max_z: bj.f_or("maxZ", f64::NAN) })
            } else { None };
            r.env = Some(NavEnv { obstacle: world.caps().obstacle_height, bounds });
            host.held = Some(Box::new(r));
            None
        }
        "route" => {
            let ends: Vec<_> = world.runway_ends().to_vec();
            let r: &mut Route = match host.held.as_deref_mut() { Some(r) => r, None => attached.as_deref_mut().expect("route op without a route") };
            let a = o.get("args");
            let mut w: Option<&mut dyn World> = Some(world);
            let fn_ = o.s("fn").unwrap();
            let bl = |x: bool| x.to_string();
            let got = match fn_ {
                "add" => r.add(jnum(a.at(0)), jnum(a.at(1)), opt(a.at(2)).map(|x| x as i64), opt(a.at(3)), &mut w).to_string(),
                "move" => bl(r.move_wp(id(a.at(0)), jnum(a.at(1)), jnum(a.at(2)), &mut w)),
                "remove" => bl(r.remove(id(a.at(0)), &mut w)),
                "setAlt" => bl(r.set_alt(id(a.at(0)), opt(a.at(1)))),
                "setDefaultAlt" => { r.set_default_alt(opt(a.at(0))); "null".into() }
                "setSpeed" => bl(r.set_speed(id(a.at(0)), opt(a.at(1)), opt(a.at(2)))),
                "setDefaultSpeed" => { r.set_default_speed(opt(a.at(0)), opt(a.at(1))); "null".into() }
                "directTo" => bl(r.direct_to(id(a.at(0)))),
                "directToPoint" => r.direct_to_point(jnum(a.at(0)), jnum(a.at(1)), opt(a.at(2)), &mut w).to_string(),
                "setApproach" => {
                    let rw = ends[jnum(a.at(0)) as usize];
                    let cat = a.at(1).str().map(|s| NavCat::from_str(Some(s)));
                    if r.set_approach(&rw, cat, None, &mut w) { "true".into() } else { "null".into() }
                }
                "clearApproach" => { r.clear_approach(); "null".into() }
                "clear" => { r.clear(); "null".into() }
                "setPosition" => { r.set_position(jnum(a.at(0)), jnum(a.at(1)), jnum(a.at(2))); "null".into() }
                other => panic!("unknown route fn {other}"),
            };
            let want = match o.get("r") { Json::Null => "null".to_string(), Json::Bool(v) => v.to_string(), j => (jnum(j) as i64).to_string() };
            Some((format!("{fn_}={want}"), format!("{fn_}={got}")))
        }
        _ => None,
    }
}
