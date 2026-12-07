//! src/nav: route model (route.rs), LNAV guidance (lnav.rs) and route speeds (speed.rs).
//!
//! The route lives inside the model (`FixedWing::route`, `HelicopterModel::route`: `Option<Box<Route>>`, set with
//! `set_route` / moved out with `take_route`); the host's map edits become calls on it (`route_mut()`), outside the step.
//! `Route::legs()` / `clearance()` (map drawing) are not ported.
pub mod route;
pub mod lnav;
pub mod speed;

pub use lnav::{Lnav, LnavOut, NavIn, NavPhase};
pub use route::{build_approach, Bounds, From, NavCat, NavEnv, Route, Wp, WpKind, NM};
pub use speed::{clamp_fixed_wing, clamp_heli, ias_of, leg_speed, SpdOut, SpdSrc};
