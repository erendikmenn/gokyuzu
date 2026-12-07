//! World queries the models make (`world.getGroundHeight`, `isWater`, `isOnRunway`, `hitTest`, `getObstacleSpan`,
//! `getObstacleHeight`, `runways`). JS checks each method for presence (`world && world.isWater && …`); a Rust world
//! says which ones it has with [`World::caps`]. `None` for the whole world is JS `world == null`.
use crate::autopilot::RunwayEnd;

#[derive(Clone, Copy, Debug, Default)]
pub struct WorldCaps {
    pub ground: bool,
    pub water: bool,
    pub on_runway: bool,
    pub hit_test: bool,
    pub obstacle_span: bool,
    pub obstacle_height: bool,
    pub runways: bool,
}

/// An obstacle span `{ bottom, top }` (`bottom = -Infinity` for solids).
#[derive(Clone, Copy, Debug)]
pub struct Span { pub bottom: f64, pub top: f64 }

pub trait World {
    fn caps(&self) -> WorldCaps;
    /// Raw `getGroundHeight(x, z)` (the model applies its own finite check).
    fn ground_height(&mut self, _x: f64, _z: f64) -> f64 { 0.0 }
    fn is_water(&mut self, _x: f64, _z: f64) -> bool { false }
    fn is_on_runway(&mut self, _x: f64, _z: f64) -> bool { false }
    /// `hitTest(x, y, z, r)`: the obstacle hit (an id the host maps to its name), or None (falsy).
    fn hit_test(&mut self, _x: f64, _y: f64, _z: f64, _r: f64) -> Option<u32> { None }
    /// `getObstacleSpan(x, z)`: None = falsy.
    fn obstacle_span(&mut self, _x: f64, _z: f64) -> Option<Span> { None }
    fn obstacle_height(&mut self, _x: f64, _z: f64) -> f64 { f64::NEG_INFINITY }
    /// `runwayEnds(world.runways)`, built once by the host (empty list when the data has no airports).
    fn runway_ends(&self) -> &[RunwayEnd] { &[] }
}

/// `groundAt(world, x, z)`: 0 without a world / method, 0 for a non-finite height.
#[inline]
pub fn ground_at(w: &mut Option<&mut dyn World>, x: f64, z: f64) -> f64 {
    match w {
        Some(w) if w.caps().ground => { let g = w.ground_height(x, z); if crate::js::is_finite(g) { g } else { 0.0 } }
        _ => 0.0,
    }
}

#[inline]
pub fn is_water(w: &mut Option<&mut dyn World>, x: f64, z: f64) -> bool {
    match w { Some(w) if w.caps().water => w.is_water(x, z), _ => false }
}

/// `world && world.isOnRunway ? !!world.isOnRunway(x, z) : dflt`.
#[inline]
pub fn on_runway_or(w: &mut Option<&mut dyn World>, x: f64, z: f64, dflt: bool) -> bool {
    match w { Some(w) if w.caps().on_runway => w.is_on_runway(x, z), _ => dflt }
}
