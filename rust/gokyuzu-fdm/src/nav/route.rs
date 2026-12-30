//! src/nav/route.js: the route model (user waypoints, then the approach procedure points) and the approach geometry
//! (`buildApproach`).
//!
//! Differences from the JS object, none of them visible in the numbers:
//! - no compiled `waypoints` array: `wp(i)` reads `user[i]` or the approach point `i − user.len()`. The compiled
//!   *length* is kept (`n_wp`), because the JS reads the stale `waypoints.length` (through `hasActive`) between an edit's
//!   splice and its `_compile()`.
//! - the approach has at most 4 points (`[Wp; 4]` + len); `user` is a Vec with 64 points reserved. Edits are calls
//!   outside the model step; the step paths (`set_position`, `sequence`, `restart_leg`, `restart`) never allocate.
//! - `nextId` (a module global in JS) is per route: `Route::new(first_id)`. Every `buildApproach` takes one id per
//!   point, as in the JS.
//! - `env` { groundAt, obstacleAt, bounds }: `NavEnv` keeps the bounds and whether obstacleAt exists; the queries go to
//!   the `World` passed with the edit (groundAt = the finite-checked ground height, map.js `envForRoute`).
//! - names (`'1'`, `'GİRİŞ'`, 'IF', 'FAF', the runway ident), listeners, `legs()` and `clearance()` stay with the host
//!   (UI only). `version` counts the `_changed()` calls exactly (the adapter notifies its listeners).
use crate::autopilot::RunwayEnd;
use crate::js::is_finite;
use crate::jsmath as m;
use crate::util::{FT, PI};
use crate::world::{ground_at, World};
use alloc::vec::Vec;

pub const NM: f64 = 1852.0;
const DEG: f64 = PI / 180.0;
const AIM: f64 = 300.0;

type W<'a, 'b> = &'a mut Option<&'b mut dyn World>;

/// Aircraft category (route speeds, LNAV and approach tables). Any other JS category string behaves as 'airliner'.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum NavCat { #[default] Airliner, Fighter, Helicopter }

impl NavCat {
    pub fn from_str(s: Option<&str>) -> NavCat {
        match s { Some("fighter") => NavCat::Fighter, Some("helicopter") => NavCat::Helicopter, _ => NavCat::Airliner }
    }
}

/// Waypoint kind ('wpt' user point, then the procedure points).
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum WpKind { #[default] Wpt = 0, Base, If, Faf, Thr, Hov }

#[derive(Clone, Copy, Debug, Default)]
pub struct Wp {
    pub id: u32,
    pub x: f64, pub z: f64,
    /// m MSL; None = null (keep the present altitude / route default)
    pub alt: Option<f64>,
    pub spd: Option<f64>, pub mach: Option<f64>,
    pub kind: WpKind,
    pub fixed_alt: bool, pub fixed_spd: bool, pub hover: bool,
}

/// `{ x, z, track (rad, NaN = unknown) }` the approach is flown from.
#[derive(Clone, Copy, Debug, Default)]
pub struct From { pub x: f64, pub z: f64, pub track: f64 }

#[derive(Clone, Copy, Debug)]
pub struct Bounds { pub min_x: f64, pub max_x: f64, pub min_z: f64, pub max_z: f64 }

/// route.env: { groundAt, obstacleAt (when the world has getObstacleHeight), bounds (or null) }.
#[derive(Clone, Copy, Debug)]
pub struct NavEnv { pub obstacle: bool, pub bounds: Option<Bounds> }

#[derive(Clone, Copy, Debug)]
pub struct Approach {
    pub rw: RunwayEnd,
    /// A separate world end with the same chart name. Gear-down search uses
    /// its slot, while NAV and a captured approach retain `rw` by identity.
    pub search_id: Option<u32>,
    pub category: NavCat,
    pub points: [Wp; 4],
    pub len: usize,
    /// `A.from` (undefined until the first rebuild)
    pub from: Option<From>,
}

impl Approach {
    #[inline] pub fn points(&self) -> &[Wp] { &self.points[..self.len] }
}

/// APPROACH per category.
#[derive(Clone, Copy, Debug)]
pub struct AppParams { pub d_if: f64, pub d_if_min: f64, pub capture: f64, pub base: f64, pub cone: f64, pub min_agl: f64, pub base_above: f64, pub hover_agl: f64, pub hover_past: f64 }

pub fn app_params(c: NavCat) -> AppParams {
    match c {
        NavCat::Airliner => AppParams { d_if: 8.0, d_if_min: 5.0, capture: 1.3, base: 5200.0, cone: 50.0, min_agl: 1500.0 * FT, base_above: 1000.0 * FT, hover_agl: f64::NAN, hover_past: f64::NAN },
        NavCat::Fighter => AppParams { d_if: 6.0, d_if_min: 4.0, capture: 1.0, base: 4200.0, cone: 55.0, min_agl: 1500.0 * FT, base_above: 1000.0 * FT, hover_agl: f64::NAN, hover_past: f64::NAN },
        NavCat::Helicopter => AppParams { d_if: 1.5, d_if_min: 0.8, capture: 0.0, base: 1500.0, cone: 60.0, min_agl: 500.0 * FT, base_above: 300.0 * FT, hover_agl: 7.5, hover_past: 60.0 },
    }
}

#[inline] fn round100ft(v: f64) -> f64 { m::round(v / (100.0 * FT)) * 100.0 * FT }
#[inline] fn floor100ft(v: f64) -> f64 { m::floor(v / (100.0 * FT) + 1e-6) * 100.0 * FT }
#[inline] fn ceil100ft(v: f64) -> f64 { m::ceil(v / (100.0 * FT) - 1e-6) * 100.0 * FT }
/// route.js's wrapPi (`a < 0 ? a + π : a − π`: not util::wrap_pi's `(a + 2π) − π`).
#[inline] pub(crate) fn wrap_pi_nav(a: f64) -> f64 { let a = m::fmod(a + PI, 2.0 * PI); if a < 0.0 { a + PI } else { a - PI } }

/// True course (rad, 0 = north, clockwise) from (x0,z0) to (x1,z1).
#[inline]
pub fn course_to(x0: f64, z0: f64, x1: f64, z1: f64) -> f64 { m::atan2(x1 - x0, -(z1 - z0)) }

pub const USER_CAPACITY: usize = 64;

pub struct Route {
    pub user: Vec<Wp>,
    pub approach: Option<Approach>,
    /// compiled `waypoints.length`
    pub n_wp: usize,
    pub default_alt: Option<f64>,
    pub default_spd: Option<f64>,
    pub default_mach: Option<f64>,
    pub active: usize,
    /// where the active leg starts when it is flown from a place of its own (x NaN: from the point before it)
    pub origin_x: f64, pub origin_z: f64,
    pub version: u32,
    pub seq: u32,
    pub finished: bool,
    pub px: f64, pub pz: f64, pub ptrack: f64, pub p_valid: bool,
    pub category: NavCat,
    pub env: Option<NavEnv>,
    /// the JS module's `nextId`
    pub next_id: u32,
}

/// An altitude / speed argument: Some(NaN) counts as None (route.js orNull: a NaN is no value; ±Infinity stays).
fn num(v: Option<f64>) -> Option<f64> { v.filter(|x| !x.is_nan()) }

impl Route {
    /// `createRoute()`; `first_id`: the id the next waypoint gets (JS: the module counter, 1 at load).
    pub fn new(first_id: u32) -> Route {
        Route {
            user: Vec::with_capacity(USER_CAPACITY), approach: None, n_wp: 0, default_alt: None, default_spd: None, default_mach: None,
            active: 0, origin_x: 0.0, origin_z: 0.0, version: 0, seq: 0, finished: false,
            px: 0.0, pz: 0.0, ptrack: 0.0, p_valid: false, category: NavCat::Airliner, env: None, next_id: first_id,
        }
    }

    #[inline] fn changed(&mut self) { self.version = self.version.wrapping_add(1); }

    /// Aircraft position / track (every LNAV update; also the FROM point of a new first leg).
    #[inline]
    pub fn set_position(&mut self, x: f64, z: f64, track: f64) {
        self.px = x; self.pz = z;
        if is_finite(track) { self.ptrack = track; }
        self.p_valid = true;
    }

    #[inline] pub fn len(&self) -> usize { self.n_wp }
    #[inline] pub fn is_empty(&self) -> bool { self.n_wp == 0 }
    /// A leg is there to fly.
    #[inline] pub fn has_active(&self) -> bool { !self.finished && self.active < self.n_wp }
    /// Compiled waypoint i (user points, then approach points).
    #[inline]
    pub fn wp(&self, i: usize) -> &Wp {
        let nu = self.user.len();
        if i < nu { &self.user[i] } else { &self.approach.as_ref().unwrap().points[i - nu] }
    }
    #[inline]
    fn wp_mut(&mut self, i: usize) -> &mut Wp {
        let nu = self.user.len();
        if i < nu { &mut self.user[i] } else { &mut self.approach.as_mut().unwrap().points[i - nu] }
    }
    pub fn active_waypoint(&self) -> Option<&Wp> { if self.has_active() { Some(self.wp(self.active)) } else { None } }
    /// The active leg starts at `origin` (route.js fromOrigin): always the first one, and one begun in mid-route.
    #[inline] pub fn from_origin(&self) -> bool { self.active == 0 || !self.origin_x.is_nan() }
    /// FROM point of the active leg: Some(waypoint) or None = `origin`.
    #[inline] pub fn leg_from(&self) -> Option<&Wp> { if self.from_origin() { None } else { Some(self.wp(self.active - 1)) } }
    /// (x, z) of legFrom().
    #[inline]
    pub fn leg_from_xz(&self) -> (f64, f64) { match self.leg_from() { Some(w) => (w.x, w.z), None => (self.origin_x, self.origin_z) } }
    pub fn index_of(&self, id: u32) -> Option<usize> { (0..self.n_wp).find(|&i| self.wp(i).id == id) }
    pub fn by_id(&self, id: u32) -> Option<&Wp> { self.index_of(id).map(|i| self.wp(i)) }
    /// Index of the first approach point (= user.len()) or None.
    pub fn approach_start(&self) -> Option<usize> { self.approach.as_ref().map(|_| self.user.len()) }
    #[inline] pub fn on_approach(&self) -> bool { self.approach.is_some() && self.has_active() && self.active >= self.user.len() }

    /// Altitude flown toward waypoint w (m MSL) or None (keep the present one). `legFrom()`'s origin: `alt_for(None)`.
    pub fn alt_for(&self, w: Option<&Wp>) -> Option<f64> {
        let w = w?;
        if w.alt.is_some() { return w.alt; }
        if w.kind == WpKind::Wpt && self.default_alt.is_some() { return self.default_alt; }
        None
    }

    #[inline] fn reset_origin(&mut self) { self.origin_x = self.px; self.origin_z = self.pz; }

    fn compile(&mut self) {
        let n = self.user.len() + self.approach.as_ref().map_or(0, |a| a.len);
        self.n_wp = n;
        if self.active > n { self.active = n; }
        if n == 0 { self.active = 0; self.finished = false; }
    }

    fn find_user(&self, id: u32) -> Option<usize> { self.user.iter().position(|p| p.id == id) }

    /// `add(x, z, { index, alt })`: append (or insert at `index` of the user list) a user waypoint; returns its id.
    pub fn add(&mut self, x: f64, z: f64, index: Option<i64>, alt: Option<f64>, w: W) -> u32 {
        let alt = num(alt);
        let id = self.next_id; self.next_id += 1;
        let wpt = Wp { id, x, z, alt, spd: None, mach: None, kind: WpKind::Wpt, fixed_alt: false, fixed_spd: false, hover: false };
        let was_empty = !self.has_active();
        let nu = self.user.len() as i64;
        let index = index.unwrap_or(nu).min(nu).max(0) as usize;
        self.user.insert(index, wpt);
        if was_empty {
            self.active = if self.finished { index } else { self.active.min(index) };
            self.finished = false;
            self.reset_origin();
        } else if index < self.active { self.active += 1; }
        self.rebuild_approach(false, false, w);
        self.compile();
        self.changed();
        id
    }

    pub fn move_wp(&mut self, id: u32, x: f64, z: f64, w: W) -> bool {
        let Some(i) = self.find_user(id) else { return false; };
        self.user[i].x = x; self.user[i].z = z;
        self.rebuild_approach(false, false, w);
        self.compile();
        self.changed();
        true
    }

    pub fn remove(&mut self, id: u32, w: W) -> bool {
        let Some(i) = self.find_user(id) else { return false; };
        let gone = self.user.remove(i);
        if i < self.active {
            if i == self.active - 1 && !self.from_origin() { self.origin_x = gone.x; self.origin_z = gone.z; }   // (the leg being flown stays as it is)
            self.active -= 1;
        }
        else if i == self.active { self.reset_origin(); }   // TO waypoint deleted: direct to the next one
        self.rebuild_approach(false, false, w);
        self.compile();
        self.changed();
        true
    }

    pub fn set_alt(&mut self, id: u32, alt: Option<f64>) -> bool {
        let Some(i) = self.index_of(id) else { return false; };
        if self.wp(i).fixed_alt { return false; }
        self.wp_mut(i).alt = num(alt).map(|a| m::max2(0.0, a));
        self.changed();
        true
    }

    pub fn set_default_alt(&mut self, alt: Option<f64>) {
        self.default_alt = num(alt).map(|a| m::max2(0.0, a));
        self.changed();
    }

    /// Leg speed into waypoint `id`: ias (m/s CAS) or mach; both None = automatic.
    pub fn set_speed(&mut self, id: u32, ias: Option<f64>, mach: Option<f64>) -> bool {
        let Some(i) = self.index_of(id) else { return false; };
        if self.wp(i).fixed_spd { return false; }
        let (ias, mach) = (num(ias), num(mach));
        let p = self.wp_mut(i);
        p.spd = ias.map(|v| m::max2(0.0, v));
        p.mach = if ias.is_none() { mach.map(|v| m::max2(0.0, v)) } else { None };
        self.changed();
        true
    }

    pub fn set_default_speed(&mut self, ias: Option<f64>, mach: Option<f64>) {
        let (ias, mach) = (num(ias), num(mach));
        self.default_spd = ias.map(|v| m::max2(0.0, v));
        self.default_mach = if ias.is_none() { mach.map(|v| m::max2(0.0, v)) } else { None };
        self.changed();
    }

    pub fn clear(&mut self) {
        self.user.clear(); self.approach = None; self.n_wp = 0; self.active = 0; self.finished = false;
        self.changed();
    }

    /// "Direkt git" to an existing waypoint: the points before it are dropped, the leg starts at the present position.
    pub fn direct_to(&mut self, id: u32) -> bool {
        let Some(i) = self.index_of(id) else { return false; };
        let nu = self.user.len();
        if i < nu { self.user.drain(0..i); }
        else {
            self.user.clear();
            let a = self.approach.as_mut().unwrap();
            let k = i - nu;
            a.points.copy_within(k..a.len, 0);
            a.len -= k;
        }
        self.active = 0; self.finished = false;
        self.reset_origin();
        self.compile();
        self.changed();
        true
    }

    /// Direct-to a free point: the route becomes that single point (flown from the present position). Returns its id.
    pub fn direct_to_point(&mut self, x: f64, z: f64, alt: Option<f64>, w: W) -> u32 {
        self.user.clear(); self.approach = None; self.n_wp = 0;
        self.active = 0; self.finished = false;
        let id = self.add(x, z, None, alt, w);
        self.changed();
        id
    }

    /// Called by LNAV: the active waypoint was passed.
    pub fn sequence(&mut self) {
        if !self.has_active() { return; }
        self.active += 1;
        self.origin_x = f64::NAN; self.origin_z = f64::NAN;
        if self.active >= self.n_wp { self.finished = true; }
        self.seq = self.seq.wrapping_add(1);
    }
    /// Fly the leg from the present position (AP engaged in NAV on a leg that starts at the aircraft's place, not at a point).
    #[inline] pub fn restart_leg(&mut self) { if self.from_origin() { self.reset_origin(); } }
    /// Flight reset: fly the whole route again from the new position (x, z).
    pub fn restart(&mut self, x: f64, z: f64, track: f64) {
        if self.n_wp == 0 { return; }
        self.set_position(x, z, track);
        self.active = 0; self.finished = false;
        self.reset_origin();
        self.seq = self.seq.wrapping_add(1);
        self.changed();
    }

    // ------------------------------------------------------------------------------------------ approach
    /// "Bu piste yaklaş": build the approach to runway end `rw` for the category (None: keep the route's). `env`: Some
    /// replaces route.env (JS `if (env) this.env = env`). False (JS null) for a departure-only end.
    pub fn set_approach(&mut self, rw: &RunwayEnd, category: Option<NavCat>, env: Option<NavEnv>, w: W) -> bool {
        if !rw.landing { return false; }
        if env.is_some() { self.env = env; }
        if let Some(c) = category { self.category = c; }
        self.approach = Some(Approach { rw: *rw, search_id: None, category: self.category, points: [Wp::default(); 4], len: 0, from: None });
        // idle or flying the old approach: fly the new one from its first point, built from the present position
        // (route.js setApproach)
        let restart = !self.has_active() || self.active >= self.user.len();
        if restart { self.active = self.user.len(); self.finished = false; self.reset_origin(); }
        self.rebuild_approach(true, restart, w);
        self.compile();
        self.changed();
        true
    }

    pub fn clear_approach(&mut self) {
        if self.approach.is_none() { return; }
        let nu = self.user.len();
        self.approach = None;
        if self.active > nu { self.active = nu; }
        self.compile();
        if self.active >= self.n_wp && self.n_wp > 0 { self.finished = true; }
        self.changed();
    }

    /// Recompute the approach points from the point before them (only while the approach is not being flown yet).
    /// `here`: from the present position (set_approach's restart: the user points are behind the aircraft)
    fn rebuild_approach(&mut self, force: bool, here: bool, w: W) {
        let Some(a) = self.approach.as_ref() else { return; };
        let nu = self.user.len();
        if !force && self.active >= nu && a.len > 0 && self.has_active() { return; }
        let from = if nu > 0 && !here {
            let last = self.user[nu - 1];
            let prev = if self.active == nu - 1 && self.from_origin() { Some((self.origin_x, self.origin_z)) }
                else if nu > 1 { Some((self.user[nu - 2].x, self.user[nu - 2].z)) } else { None };
            From { x: last.x, z: last.z, track: match prev { Some((px, pz)) => course_to(px, pz, last.x, last.z), None => f64::NAN } }
        } else { From { x: self.px, z: self.pz, track: if self.p_valid { self.ptrack } else { f64::NAN } } };
        let (rw, cat, old, old_len) = (a.rw, a.category, a.points, a.len);
        let env = self.env;
        let mut pts = [Wp::default(); 4];
        let n = build_approach(&rw, cat, &from, env.as_ref(), w, &mut self.next_id, &mut pts);
        // speeds the player set on the entry legs survive the rebuild
        for p in pts[..n].iter_mut() {
            if let Some(o) = old[..old_len].iter().find(|q| q.kind == p.kind) { if !p.fixed_spd { p.spd = o.spd; p.mach = o.mach; } }
        }
        let a = self.approach.as_mut().unwrap();
        a.points = pts; a.len = n; a.from = Some(from);
    }

    /// Total distance (m) from the present position along the remaining route.
    pub fn remaining(&self) -> f64 {
        if !self.has_active() { return 0.0; }
        let b = self.wp(self.active);
        let mut d = m::hypot2(b.x - self.px, b.z - self.pz);
        for i in self.active + 1..self.n_wp {
            let (p, q) = (self.wp(i), self.wp(i - 1));
            d += m::hypot2(p.x - q.x, p.z - q.z);
        }
        d
    }
}

// ------------------------------------------------------------------------------------------ approach geometry
/// Point `along` m out on the approach side of the threshold and `lateral` m right of the final course.
#[inline]
fn approach_point(rw: &RunwayEnd, along: f64, lateral: f64) -> (f64, f64) {
    (rw.x - rw.dx * along - rw.dz * lateral, rw.z - rw.dz * along + rw.dx * lateral)
}
#[inline] fn gs_alt_at(rw: &RunwayEnd, d_thr: f64) -> f64 { rw.elevation + m::max2(d_thr + AIM, 0.0) * rw.gs_tan }
#[inline]
fn in_bounds(p: (f64, f64), b: Option<&Bounds>) -> bool {
    let margin = -3000.0;
    let Some(b) = b else { return true; };
    p.0 > b.min_x + margin && p.0 < b.max_x - margin && p.1 > b.min_z + margin && p.1 < b.max_z - margin
}
/// env.obstacleAt(x, z) folded into h (`Number.isFinite(o) && o > h`).
#[inline]
fn with_obstacle(env: &NavEnv, w: W, x: f64, z: f64, h: f64) -> f64 {
    if env.obstacle {
        if let Some(ww) = w.as_mut() { let o = ww.obstacle_height(x, z); if is_finite(o) && o > h { return o; } }
    }
    h
}
fn top_along(env: Option<&NavEnv>, w: W, a: (f64, f64), b: (f64, f64)) -> f64 {
    let step = 200.0;
    let Some(env) = env else { return f64::NEG_INFINITY; };
    let l = m::hypot2(b.0 - a.0, b.1 - a.1);
    let n = m::max2(1.0, m::ceil(l / step));
    let mut top = f64::NEG_INFINITY;
    let mut k = 0.0;
    while k <= n {
        let t = k / n;
        let (x, z) = (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t);
        let g = ground_at(w, x, z);
        let h = with_obstacle(env, w, x, z, g);
        if h > top { top = h; }
        k += 1.0;
    }
    top
}

/// Approach points for runway end `rw` flown from `from`, written to `out`; returns their count (≤ 4).
/// Fixed wing: [BASE?] → IF → FAF → threshold (or FAF → threshold when established). Helicopter: [BASE?] → IF → hover
/// point just past the threshold. `next_id`: the id counter (one per point).
pub fn build_approach(rw: &RunwayEnd, category: NavCat, from: &From, env: Option<&NavEnv>, w: W, next_id: &mut u32, out: &mut [Wp; 4]) -> usize {
    let heli = category == NavCat::Helicopter;
    let p = app_params(category);
    let bounds = env.and_then(|e| e.bounds);
    let bounds = bounds.as_ref();
    let elev = rw.elevation;
    // ---- IF distance: as far out as the map and the terrain allow
    let mut d_if = p.d_if_min * NM;
    let mut d = p.d_if;
    while d >= p.d_if_min - 1e-6 {
        let pt = approach_point(rw, d * NM, 0.0);
        if in_bounds(pt, bounds) {
            let mut ok = true;
            if let (false, Some(e)) = (heli, env) {
                let mut s = 1500.0;
                while s <= d * NM {
                    let q = approach_point(rw, s, 0.0);
                    let g = ground_at(w, q.0, q.1);
                    let h = with_obstacle(e, w, q.0, q.1, g);
                    // clearance below the glide path: 15 m near the runway, growing to 120 m further out
                    if h > gs_alt_at(rw, s) - m::min2(120.0, m::max2(15.0, (s - 1000.0) * 0.03)) { ok = false; break; }
                    s += 250.0;
                }
            }
            if ok { d_if = d * NM; break; }
        }
        d -= 0.5;
    }
    let ifp = approach_point(rw, d_if, 0.0);
    let mut n = 0usize;
    let mut push = |n: &mut usize, x: f64, z: f64, kind: WpKind, alt: f64| {
        out[*n] = Wp { id: 0, x, z, alt: Some(alt), spd: None, mach: None, kind, fixed_alt: false, fixed_spd: false, hover: kind == WpKind::Hov };
        *n += 1;
    };
    let mut alt_if;
    if heli {
        alt_if = ceil100ft(m::max2(elev + p.min_agl, top_along(env, w, ifp, (rw.x, rw.z)) + 100.0));
    } else {
        // level at the IF below the glide slope: intercept `capture` NM after the IF (shorter for a close-in IF)
        let capture = m::min2(p.capture, m::max2(0.5, d_if / NM - 4.2)) * NM;
        alt_if = floor100ft(gs_alt_at(rw, d_if - capture));
        alt_if = m::max2(alt_if, ceil100ft(elev + p.min_agl * 0.66));
        let top = top_along(env, w, ifp, approach_point(rw, m::max2(d_if - capture - NM, 1500.0), 0.0));
        if is_finite(top) { alt_if = m::max2(alt_if, ceil100ft(top + 150.0)); }
    }
    // ---- entry: straight in, established on final, or via a base-turn point (45° intercept)
    let (fx, fz) = (from.x - rw.x, from.z - rw.z);
    let a_q = -(fx * rw.dx + fz * rw.dz);
    let l_q = -fx * rw.dz + fz * rw.dx;
    let trk_ok = is_finite(from.track);
    let trk_err = if trk_ok { m::abs(wrap_pi_nav(from.track - rw.course)) } else { PI };
    let established = !heli && a_q > 2.5 * NM && a_q < d_if + 2.0 * NM && m::abs(l_q) < a_q * m::tan(25.0 * DEG) && trk_err < 50.0 * DEG;
    if established {
        let d_f = m::max2(m::min2(a_q - 1.5 * NM, d_if), 2.0 * NM);
        let f = approach_point(rw, d_f, 0.0);
        push(&mut n, f.0, f.1, WpKind::Faf, m::max2(floor100ft(gs_alt_at(rw, d_f)), ceil100ft(elev + 500.0 * FT)));
    } else {
        let straight = a_q > d_if + 0.4 * p.base && m::abs(l_q) <= (a_q - d_if) * m::tan(p.cone * DEG);
        if !straight {
            let mut s = if m::abs(l_q) > 400.0 { m::sign(l_q) }
                else if trk_ok { if m::sin(from.track - rw.course) >= 0.0 { -1.0 } else { 1.0 } } else { 1.0 };
            let mut l = p.base;
            let mut b = approach_point(rw, d_if + l, s * l);
            if !in_bounds(b, bounds) {
                let b2 = approach_point(rw, d_if + l, -s * l);
                #[allow(unused_assignments)]   // (route.js flips `s` too; nothing reads it afterwards)
                if in_bounds(b2, bounds) { s = -s; b = b2; }
                else {
                    // shorter base legs, 0.85 … 0.50 of the full length (route.js: exact factors i / 20). If 0.50 does not
                    // fit either, B stays outside at 0.50 on this side (normally in the world beyond the map; route.js says why)
                    let mut i = 17;
                    while i >= 10 && !in_bounds(b, bounds) { l = p.base * (i as f64 / 20.0); b = approach_point(rw, d_if + l, s * l); i -= 1; }
                }
            }
            let mut alt_b = alt_if + p.base_above;
            let top = m::max2(top_along(env, w, b, ifp), top_along(env, w, (from.x, from.z), b));
            if is_finite(top) { alt_b = m::max2(alt_b, ceil100ft(top + (if heli { 100.0 } else { 300.0 }))); }
            push(&mut n, b.0, b.1, WpKind::Base, round100ft(alt_b));
        }
        push(&mut n, ifp.0, ifp.1, WpKind::If, alt_if);
        if !heli {
            let mut d_faf = (alt_if - elev) / rw.gs_tan - AIM;
            d_faf = m::min2(d_faf, d_if - 0.5 * NM);
            let f = approach_point(rw, d_faf, 0.0);
            push(&mut n, f.0, f.1, WpKind::Faf, alt_if);
        }
    }
    if heli {
        let h = approach_point(rw, -p.hover_past, 0.0);
        let g = match env { Some(_) => ground_at(w, h.0, h.1), None => elev };
        push(&mut n, h.0, h.1, WpKind::Hov, g + p.hover_agl);
    } else {
        push(&mut n, rw.x, rw.z, WpKind::Thr, elev);
    }
    for q in out[..n].iter_mut() {
        q.id = *next_id; *next_id += 1;
        q.fixed_alt = true;
        q.spd = None; q.mach = None;
        q.fixed_spd = matches!(q.kind, WpKind::Faf | WpKind::Thr | WpKind::Hov);   // the final keeps its procedure speeds
    }
    n
}
