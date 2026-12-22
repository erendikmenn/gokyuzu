//! Gökyüzü flight dynamics core: a port of `src/flight/*.js` (see docs/arch/rust-core.md).
//!
//! `no_std` on purpose: every transcendental goes through [`jsmath`] (fdlibm, the library V8 uses), so by default the
//! results are the same natively and in WASM. Two opt-in features trade that for bit-exactness with a particular JS
//! engine: `v8-arm64-fma` (native test harness; calls the host C `pow` like V8) and `host-math` (WASM; imports the
//! browser's own `Math.*`).
#![cfg_attr(not(feature = "std"), no_std)]
extern crate alloc;

pub mod jsmath;
pub mod js;
pub mod json;
pub mod three;
pub mod util;
pub mod atmosphere;
pub mod weather;
pub mod cloud_field;
pub mod weather_field;
pub mod engine;
pub mod aero;
pub mod events;
pub mod world;
pub mod failures;
pub mod fw_failures;
pub mod fcs;
pub mod autopilot;
pub mod fixedwing;
pub mod heli_aero;
pub mod heli_afcs;
pub mod helicopter;
pub mod heli_failures;
pub mod assist;
pub mod nav;
