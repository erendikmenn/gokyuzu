//! Route / LNAV (gokyuzu_fdm::nav) over the WASM ABI: the map's route edits as calls, the guidance in the state
//! block (NAV slots, written by `publish_nav` after every call), the waypoint list in a mirror block on demand.
//!
//! JS keeps one Route object that the map edits whether or not a model flies it (`model.setRoute(route | null)`).
//! Here the route lives in the model while attached and in the handle's `held` slot while detached; the edits and
//! the mirror act on "the route" = held, else the attached one (the parity replay's `RouteHost`, src/route_snap.rs).
//! Edits run outside `step()` (they may allocate: a user waypoint past the reserved capacity), the step itself does not.
use gokyuzu_fdm::autopilot::RunwayEnd;
use gokyuzu_fdm::nav::route::Approach;
use gokyuzu_fdm::nav::{Bounds, From, LnavOut, NavCat, NavEnv, Route, Wp, WpKind};
use gokyuzu_fdm::world::World;

/// LnavOut + route header slots (relative to the model's NAV base); NaN while there is no nav / route.
pub mod nav_slot {
    pub const PRESENT: usize = 0;      // model.nav != null
    pub const VALID: usize = 1;
    pub const INDEX: usize = 2;
    pub const COUNT: usize = 3;
    pub const KIND: usize = 4;         // nav::WpKind, -1 = '' (nothing flown yet)
    pub const DIST: usize = 5;
    pub const BRG: usize = 6;
    pub const COURSE: usize = 7;
    pub const XTK: usize = 8;
    pub const ALONG: usize = 9;
    pub const LEG_LENGTH: usize = 10;
    pub const TRACK_CMD: usize = 11;
    pub const ALT: usize = 12;
    pub const SPEED: usize = 13;
    pub const PHASE: usize = 14;       // nav::NavPhase
    pub const APP_ARM: usize = 15;
    pub const RW: usize = 16;          // runway end id (index in the bound world's ends, or the host's id >= 2^31 for an end outside it), -1 = null
    pub const HOVER: usize = 17;
    pub const HX: usize = 18;
    pub const HZ: usize = 19;
    pub const H_ALT: usize = 20;
    pub const REMAINING: usize = 21;
    pub const SEQ: usize = 22;
    pub const FINISHED: usize = 23;
    pub const TURN_RADIUS: usize = 24;
    pub const LEG_SPEED: usize = 25;
    pub const SPD_MACH: usize = 26;
    pub const SPD_AUTO: usize = 27;
    /// the route (held, else attached): present, version, seq, active, finished
    pub const RT: usize = 28;
    pub const LEN: usize = 33;
}

/// Mirror block: header, then `CAP` waypoints × `WP` values.
pub mod mirror {
    /// n_wp, user.len, active, finished, version, seq, originX, originZ, approach runway end id (-1),
    /// approach category (NavCat, -1), defaultAlt, defaultSpd, defaultMach (NaN = null), remaining
    pub const HDR: usize = 14;
    /// id, x, z, alt, spd, mach (NaN = null), kind (WpKind), fixedAlt, fixedSpd, hover
    pub const WP: usize = 10;
    pub const CAP: usize = 128;          // longer routes are cut: header[0] (n_wp) > the returned count
    pub const LEN: usize = HDR + CAP * WP;
}

/// Route call codes (`gk_*_route_call`): the arguments are f64, NaN = null / default.
pub mod call {
    pub const ADD: u32 = 0;              // (x, z, index, alt) → id
    pub const MOVE: u32 = 1;             // (id, x, z) → 0/1
    pub const REMOVE: u32 = 2;           // (id) → 0/1
    pub const SET_ALT: u32 = 3;          // (id, alt) → 0/1
    pub const SET_DEFAULT_ALT: u32 = 4;  // (alt) → NaN
    pub const SET_SPEED: u32 = 5;        // (id, ias, mach) → 0/1
    pub const SET_DEFAULT_SPEED: u32 = 6;// (ias, mach) → NaN
    pub const DIRECT_TO: u32 = 7;        // (id) → 0/1
    pub const DIRECT_TO_POINT: u32 = 8;  // (x, z, alt) → id
    pub const SET_APPROACH: u32 = 9;     // (runway end index, category: 0 airliner 1 fighter 2 helicopter, NaN keep) → 1 / NaN (null);
                                         // the index is into the route's runway ends (`gk_*_route_runways`), else the bound world's
    pub const CLEAR_APPROACH: u32 = 10;  // () → NaN
    pub const CLEAR: u32 = 11;           // () → NaN
    pub const SET_POSITION: u32 = 12;    // (x, z, track) → NaN
    pub const RESTART: u32 = 13;         // (x, z, track) → NaN
}

/// `gk_*_route_load` buffer: the page's Route (src/nav/route.js) as it stands, header then `n_user + n_app` waypoints
/// × `mirror::WP` (user points, then the approach points). NaN = null.
pub mod load_slot {
    pub const VERSION: usize = 0;
    pub const CATEGORY: usize = 1;       // NavCat
    pub const DEFAULT_ALT: usize = 2;    // + DEFAULT_SPD, DEFAULT_MACH
    pub const ACTIVE: usize = 5;
    pub const FINISHED: usize = 6;
    pub const SEQ: usize = 7;
    pub const ORIGIN: usize = 8;         // x, z
    pub const P: usize = 10;             // px, pz, ptrack, pValid
    pub const N_USER: usize = 14;
    pub const N_APP: usize = 15;         // -1: no approach
    pub const APP_CAT: usize = 16;       // NavCat
    /// the approach's runway end: id (its index in the bound world's ends, by object; for an end not there a host id
    /// >= 2^31 distinct per end, or -1 = u32::MAX for all of them), then x, z, course,
    /// dx, dz, elevation, length, width, aimX, aimZ, landing, px, pz, displaced, backup, gsTan, slope
    pub const RW: usize = 17;
    pub const FROM: usize = 35;          // present, x, z, track
    pub const HDR: usize = 39;
}

/// The attached route's sequencing state (`publish_dyn`, the host writes it back to the page's Route): present,
/// version, seq, active, finished, originX, originZ, px, pz, ptrack, pValid.
pub const DYN_LEN: usize = 11;

fn b(x: bool) -> f64 { if x { 1.0 } else { 0.0 } }
fn opt(x: f64) -> Option<f64> { if x.is_nan() { None } else { Some(x) } }
fn or_nan(x: Option<f64>) -> f64 { x.unwrap_or(f64::NAN) }

/// The route the map edits: held, else attached.
pub fn current<'a>(held: &'a Option<Box<Route>>, attached: &'a Option<Box<Route>>) -> Option<&'a Route> {
    held.as_deref().or(attached.as_deref())
}

/// `createRoute()` + `route.env` (the map's envForRoute: obstacles when the world has them, the map bounds).
pub fn new_route(first_id: u32, obstacle: bool, bounds: Option<Bounds>) -> Box<Route> {
    let mut r = Route::new(first_id);
    r.env = Some(NavEnv { obstacle, bounds });
    Box::new(r)
}

/// The runway end a setApproach call names: index `i` into the route's ends, else into the world's.
pub fn approach_end(route_ends: &[RunwayEnd], world_ends: &[RunwayEnd], i: f64) -> Option<RunwayEnd> {
    let ends = if route_ends.is_empty() { world_ends } else { route_ends };
    if i >= 0.0 && (i as usize) < ends.len() { Some(ends[i as usize]) } else { None }
}

/// One route method; `rw`: setApproach's runway end (approach_end).
pub fn route_call(r: &mut Route, code: u32, a: [f64; 4], rw: Option<RunwayEnd>, world: Option<&mut dyn World>) -> f64 {
    let mut w = world;
    let id = |x: f64| x as u32;
    match code {
        call::ADD => r.add(a[0], a[1], opt(a[2]).map(|x| x as i64), opt(a[3]), &mut w) as f64,
        call::MOVE => b(r.move_wp(id(a[0]), a[1], a[2], &mut w)),
        call::REMOVE => b(r.remove(id(a[0]), &mut w)),
        call::SET_ALT => b(r.set_alt(id(a[0]), opt(a[1]))),
        call::SET_DEFAULT_ALT => { r.set_default_alt(opt(a[0])); f64::NAN }
        call::SET_SPEED => b(r.set_speed(id(a[0]), opt(a[1]), opt(a[2]))),
        call::SET_DEFAULT_SPEED => { r.set_default_speed(opt(a[0]), opt(a[1])); f64::NAN }
        call::DIRECT_TO => b(r.direct_to(id(a[0]))),
        call::DIRECT_TO_POINT => r.direct_to_point(a[0], a[1], opt(a[2]), &mut w) as f64,
        call::SET_APPROACH => {
            let Some(rw) = rw else { return f64::NAN; };
            let cat = match a[1] { c if c == 0.0 => Some(NavCat::Airliner), c if c == 1.0 => Some(NavCat::Fighter), c if c == 2.0 => Some(NavCat::Helicopter), _ => None };
            if r.set_approach(&rw, cat, None, &mut w) { 1.0 } else { f64::NAN }
        }
        call::CLEAR_APPROACH => { r.clear_approach(); f64::NAN }
        call::CLEAR => { r.clear(); f64::NAN }
        call::SET_POSITION => { r.set_position(a[0], a[1], a[2]); f64::NAN }
        call::RESTART => { r.restart(a[0], a[1], a[2]); f64::NAN }
        _ => f64::NAN,
    }
}

fn kind_of(c: f64) -> WpKind {
    match c as u8 { 1 => WpKind::Base, 2 => WpKind::If, 3 => WpKind::Faf, 4 => WpKind::Thr, 5 => WpKind::Hov, _ => WpKind::Wpt }
}
fn cat_of(c: f64) -> NavCat { match c as u8 { 1 => NavCat::Fighter, 2 => NavCat::Helicopter, _ => NavCat::Airliner } }
fn wp_of(p: &[f64]) -> Wp {
    Wp { id: p[0] as u32, x: p[1], z: p[2], alt: opt(p[3]), spd: opt(p[4]), mach: opt(p[5]), kind: kind_of(p[6]),
         fixed_alt: p[7] == 1.0, fixed_spd: p[8] == 1.0, hover: p[9] == 1.0 }
}

/// Shared by route_load and the live world table. The caller supplies the current
/// slot for a world end, or the host's out-of-world id for an absent one.
pub const END_LEN: usize = load_slot::FROM - load_slot::RW;
pub fn read_end(e: &[f64], id: u32) -> RunwayEnd {
    RunwayEnd { id, x: e[1], z: e[2], course: e[3], dx: e[4], dz: e[5],
        elevation: e[6], length: e[7], width: e[8], aim_x: e[9], aim_z: e[10], landing: e[11] == 1.0, px: e[12], pz: e[13],
        displaced: e[14], backup: e[15] == 1.0, gs_tan: e[16], slope: e[17] }
}

/// Overwrites `r` with the page's route (`load_slot` buffer). The LNAV state (lnav.rs lastSeq / lastVersion / legStartAlt)
/// is the model's and stays: it sees the edit through `version` as the JS one does. env / next_id stay (the core makes no
/// edits for this host). False (nothing changed) for a malformed buffer.
pub fn load_route(r: &mut Route, d: &[f64]) -> bool {
    use load_slot::*;
    if d.len() < HDR { return false; }
    let nu = d[N_USER] as usize;
    let na = if d[N_APP] < 0.0 { None } else { Some(d[N_APP] as usize) };
    if na.is_some_and(|a| a > 4) || nu > d.len() { return false; }
    let n = nu + na.unwrap_or(0);
    if n.checked_mul(mirror::WP).and_then(|x| x.checked_add(HDR)) != Some(d.len()) { return false; }
    let wp = |i: usize| wp_of(&d[HDR + i * mirror::WP..HDR + (i + 1) * mirror::WP]);
    r.user.clear();
    for i in 0..nu { r.user.push(wp(i)); }
    r.approach = na.map(|a| {
        let e = &d[RW..FROM];
        let rw = read_end(e, if e[0] < 0.0 { u32::MAX } else { e[0] as u32 });
        let mut points = [Wp::default(); 4];
        for (k, p) in points.iter_mut().enumerate().take(a) { *p = wp(nu + k); }
        let from = if d[FROM] == 1.0 { Some(From { x: d[FROM + 1], z: d[FROM + 2], track: d[FROM + 3] }) } else { None };
        Approach { rw, search_id: None, category: cat_of(d[APP_CAT]), points, len: a, from }
    });
    r.n_wp = n;
    r.category = cat_of(d[CATEGORY]);
    r.default_alt = opt(d[DEFAULT_ALT]); r.default_spd = opt(d[DEFAULT_ALT + 1]); r.default_mach = opt(d[DEFAULT_ALT + 2]);
    r.active = d[ACTIVE] as usize; r.finished = d[FINISHED] == 1.0;
    r.version = d[VERSION] as u32; r.seq = d[SEQ] as u32;
    r.origin_x = d[ORIGIN]; r.origin_z = d[ORIGIN + 1];
    r.px = d[P]; r.pz = d[P + 1]; r.ptrack = d[P + 2]; r.p_valid = d[P + 3] == 1.0;
    true
}

/// The attached route's sequencing state (DYN_LEN slots; NaN without one).
pub fn publish_dyn(s: &mut [f64], r: Option<&Route>) {
    s.fill(f64::NAN);
    s[0] = b(r.is_some());
    if let Some(r) = r {
        s[1..DYN_LEN].copy_from_slice(&[r.version as f64, r.seq as f64, r.active as f64, b(r.finished), r.origin_x, r.origin_z,
            r.px, r.pz, r.ptrack, b(r.p_valid)]);
    }
}

/// LnavOut + route header into the state block's NAV slots.
pub fn publish_nav(s: &mut [f64], nav: Option<&LnavOut>, route: Option<&Route>) {
    use nav_slot::*;
    s.fill(f64::NAN);
    s[PRESENT] = b(nav.is_some());
    if let Some(n) = nav {
        s[VALID] = b(n.valid); s[INDEX] = n.index as f64; s[COUNT] = n.count as f64;
        s[KIND] = n.kind.map_or(-1.0, |k| k as u8 as f64);
        s[DIST] = n.dist; s[BRG] = n.brg; s[COURSE] = n.course; s[XTK] = n.xtk; s[ALONG] = n.along; s[LEG_LENGTH] = n.leg_length;
        s[TRACK_CMD] = n.track_cmd; s[ALT] = n.alt; s[SPEED] = n.speed; s[PHASE] = n.phase as u8 as f64; s[APP_ARM] = b(n.app_arm);
        s[RW] = n.rw.map_or(-1.0, |r| r.id as f64); s[HOVER] = b(n.hover); s[HX] = n.hx; s[HZ] = n.hz; s[H_ALT] = n.h_alt;
        s[REMAINING] = n.remaining; s[SEQ] = n.seq as f64; s[FINISHED] = b(n.finished); s[TURN_RADIUS] = n.turn_radius;
        s[LEG_SPEED] = n.leg_speed; s[SPD_MACH] = n.spd_mach; s[SPD_AUTO] = b(n.spd_auto);
    }
    s[RT] = b(route.is_some());
    if let Some(r) = route {
        s[RT + 1] = r.version as f64; s[RT + 2] = r.seq as f64; s[RT + 3] = r.active as f64; s[RT + 4] = b(r.finished);
    }
}

/// The waypoint list into the mirror block; returns the waypoint count written, -1 without a route.
pub fn write_mirror(o: &mut [f64], route: Option<&Route>) -> i32 {
    use mirror::*;
    let Some(r) = route else { return -1; };
    let n = r.n_wp.min(CAP);
    o[0] = r.n_wp as f64; o[1] = r.user.len() as f64; o[2] = r.active as f64; o[3] = b(r.finished);
    o[4] = r.version as f64; o[5] = r.seq as f64; o[6] = r.origin_x; o[7] = r.origin_z;
    o[8] = r.approach.as_ref().map_or(-1.0, |a| a.rw.id as f64);   // (the end's id: world index, or a host's routeLoad id)
    o[9] = r.approach.as_ref().map_or(-1.0, |a| a.category as u8 as f64);
    o[10] = or_nan(r.default_alt); o[11] = or_nan(r.default_spd); o[12] = or_nan(r.default_mach);
    o[13] = r.remaining();
    for i in 0..n {
        let w = r.wp(i);
        let p = &mut o[HDR + i * WP..HDR + (i + 1) * WP];
        p[0] = w.id as f64; p[1] = w.x; p[2] = w.z; p[3] = or_nan(w.alt); p[4] = or_nan(w.spd); p[5] = or_nan(w.mach);
        p[6] = w.kind as u8 as f64; p[7] = b(w.fixed_alt); p[8] = b(w.fixed_spd); p[9] = b(w.hover);
    }
    n as i32
}

/// Exports for one model type: `$p` prefix, `$H` handle, `$get` handle accessor.
#[macro_export]
macro_rules! route_exports {
    ($new:ident, $set:ident, $call:ident, $mirror_ptr:ident, $mirror:ident, $engage:ident, $runways:ident, $load:ident, $H:ty, $get:ident $(, $loaded:ident)?) => {
        /// The page's Route as it stands (`route::load_slot` buffer, `n` f64): into the attached route, else the held one
        /// (a new one when there is none; attach it with set_route). No step, no events, not published until the next
        /// call. Returns 1, 0 for a malformed buffer. Not per step (it may allocate).
        /// # Safety
        /// `p`/`n` readable (f64-aligned).
        #[no_mangle]
        pub unsafe extern "C" fn $load(h: *mut $H, p: *const f64, n: usize) -> i32 {
            let hd = $get(h);
            let d = if p.is_null() || n == 0 { &[][..] } else { core::slice::from_raw_parts(p, n) };
            if hd.model.route.is_none() && hd.route_held.is_none() {
                hd.route_held = Some($crate::route::new_route(1, hd.world.caps.obstacle_height, None));
            }
            let r = match hd.model.route_mut() { Some(r) => r, None => hd.route_held.as_deref_mut().unwrap() };
            if !$crate::route::load_route(r, d) { return 0; }
            $(hd.$loaded();)?
            1
        }
        /// The runway ends setApproach picks from (runways.json; empty / invalid = the bound world's). The map's
        /// runways, which a helicopter's world does not carry. Not per step. Fixed wing: leave it unset or pass the
        /// world's own runways.json, because the autopilot looks the approach's end id up in the world's ends.
        /// # Safety
        /// `p`/`n` readable.
        #[no_mangle]
        pub unsafe extern "C" fn $runways(h: *mut $H, p: *const u8, n: usize) {
            $get(h).route_ends = match str_arg(p, n).and_then(|s| gokyuzu_fdm::json::parse(s).ok()) {
                Some(j) => gokyuzu_fdm::autopilot::runway_ends_from_json(&j).0, None => Vec::new() };
        }
        /// createRoute() (+ env: obstacles from the bound world, bounds when `has_bounds`); replaces the held route.
        /// `first_id`: the id the next waypoint gets (route.js's module-level `nextId`, ≥ 1: id 0 is what a NaN id
        /// argument becomes). Called while a route is attached, the model keeps flying that one; edits go to the new one.
        /// # Safety
        /// Valid handle.
        #[no_mangle]
        pub unsafe extern "C" fn $new(h: *mut $H, first_id: u32, has_bounds: i32, min_x: f64, max_x: f64, min_z: f64, max_z: f64) {
            let hd = $get(h);
            let bounds = if has_bounds != 0 { Some(gokyuzu_fdm::nav::Bounds { min_x, max_x, min_z, max_z }) } else { None };
            hd.route_held = Some($crate::route::new_route(first_id, hd.world.caps.obstacle_height, bounds));
            hd.model.events.clear();
            hd.publish();
        }
        /// model.setRoute(route) (on = 1: the route, held or already attached) / setRoute(null) (on = 0: kept as held).
        /// # Safety
        /// Valid handle.
        #[no_mangle]
        pub unsafe extern "C" fn $set(h: *mut $H, on: i32) {
            let hd = $get(h);
            hd.model.events.clear();
            if on != 0 {
                let r = hd.route_held.take().or_else(|| hd.model.take_route());
                hd.model.set_route(r);
            } else {
                let r = hd.model.take_route();
                hd.model.set_route(None);
                // (a route created by route_new while this one flew stays the held one: JS keeps both objects)
                if hd.route_held.is_none() { hd.route_held = r; }
            }
            hd.publish();
        }
        /// One route method (`route::call` codes; f64 arguments, NaN = null). NaN without a route.
        /// # Safety
        /// Valid handle.
        #[no_mangle]
        pub unsafe extern "C" fn $call(h: *mut $H, code: u32, a0: f64, a1: f64, a2: f64, a3: f64) -> f64 {
            let hd = $get(h);
            hd.model.events.clear();
            let rw = if code == $crate::route::call::SET_APPROACH { $crate::route::approach_end(&hd.route_ends, &hd.world.ends, a0) } else { None };
            let present = hd.world.present;
            let w: Option<&mut dyn gokyuzu_fdm::world::World> = if present { Some(&mut hd.world) } else { None };
            let r = match hd.route_held.as_deref_mut() { Some(r) => Some(r), None => hd.model.route_mut() };
            let v = match r { Some(r) => $crate::route::route_call(r, code, [a0, a1, a2, a3], rw, w), None => f64::NAN };
            hd.publish();
            v
        }
        /// # Safety
        /// Valid handle.
        #[no_mangle]
        pub unsafe extern "C" fn $mirror_ptr(h: *mut $H) -> *const f64 { $get(h).route_mirror.as_ptr() }
        /// Writes the route's waypoints into the mirror block (call when the NAV block's version / seq changed);
        /// returns the waypoint count, -1 without a route.
        /// # Safety
        /// Valid handle.
        #[no_mangle]
        pub unsafe extern "C" fn $mirror(h: *mut $H) -> i32 {
            let hd = $get(h);
            let r = $crate::route::current(&hd.route_held, &hd.model.route);
            $crate::route::write_mirror(&mut hd.route_mirror[..], r)
        }
        /// engageNav() ("Rotayı uç"): 1 = engaged.
        /// # Safety
        /// Valid handle.
        #[no_mangle]
        pub unsafe extern "C" fn $engage(h: *mut $H) -> i32 {
            let hd = $get(h);
            hd.model.events.clear();
            let r = hd.model.engage_nav() as i32;
            hd.publish();
            r
        }
    };
}
