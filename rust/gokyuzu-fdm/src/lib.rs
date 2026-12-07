//! Gökyüzü flight dynamics core: a port of `src/flight/*.js` (see docs/arch/rust-core.md).
//!
//! `no_std` on purpose: every transcendental goes through [`jsmath`] (fdlibm, the library V8 uses), so by default the
//! results are the same natively and in WASM. Two opt-in features trade that for bit-exactness with a particular JS
//! engine: `v8-arm64-fma` (native test harness; calls the host C `pow` like V8) and `host-math` (WASM; imports the
//! browser's own `Math.*`).
#![no_std]
extern crate alloc;

pub mod jsmath;
