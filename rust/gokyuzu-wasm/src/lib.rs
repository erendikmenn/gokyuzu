//! WASM binding of gokyuzu-fdm (raw exports, see docs/arch/rust-core.md). Native builds are std (tests only).
#![cfg_attr(target_arch = "wasm32", no_std)]
