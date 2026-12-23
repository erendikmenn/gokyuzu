//! Small JavaScript-semantics helpers that are not Math functions (see jsmath for those).

/// `x || 1` for a number: 0, -0 and NaN are falsy.
#[inline]
pub fn or1(x: f64) -> f64 { if x == 0.0 || x != x { 1.0 } else { x } }

/// `x || d` for a number.
#[inline]
pub fn or(x: f64, d: f64) -> f64 { if x == 0.0 || x != x { d } else { x } }

/// JS truthiness of a number.
#[inline]
pub fn truthy(x: f64) -> bool { !(x == 0.0 || x != x) }

/// `Number.isFinite`.
#[inline]
pub fn is_finite(x: f64) -> bool { x - x == 0.0 }

/// `a ?? d` for an optional spec number.
#[inline]
pub fn nn(a: Option<f64>, d: f64) -> f64 { match a { Some(v) => v, None => d } }
