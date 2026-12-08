// The flight-model factories the sim suites build their models with: the JS models (src/flight), or with GK_FDM=wasm
// the Rust core behind src/flight/wasm-model.js (the WASM build at GK_FDM_WASM, default the `wasm` profile output;
// see docs/arch/rust-core.md). The suites run unchanged over either:
//   GK_FDM=wasm node tests/sim-parity.test.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel as jsFixedWing } from '../src/flight/fixedwing.js';
import { createHelicopterModel as jsHelicopter } from '../src/flight/helicopter.js';

const want = process.env.GK_FDM || 'js';
if (want !== 'js' && want !== 'wasm') throw new Error(`GK_FDM=${want}: 'js' (default) or 'wasm'`);
export const FDM = want;

let fixedWing = jsFixedWing, helicopter = jsHelicopter;
/** The .wasm path with GK_FDM=wasm (the worker SimHost's init { fdm }), else null. */
export let WASM_PATH = null;
if (FDM === 'wasm') {
  const path = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
  // (asked for explicitly: a missing build is an error, not a silent JS run)
  if (!existsSync(path)) throw new Error(`GK_FDM=wasm: no WASM build at ${path} (docs/arch/rust-core.md: cargo build --profile wasm …)`);
  const { loadFdmWasm } = await import('../rust/gokyuzu-wasm/js/fdm-wasm.mjs');
  const { createWasmFixedWing, createWasmHelicopter } = await import('../src/flight/wasm-model.js');
  const fdm = await loadFdmWasm(readFileSync(path));
  WASM_PATH = path;
  fixedWing = (spec, opts) => createWasmFixedWing(fdm, spec, opts);
  helicopter = (spec, opts) => createWasmHelicopter(fdm, spec, opts);
  console.log(`flight models: WASM core (${path}, built ${statSync(path).mtime.toISOString()})`);
}

export { fixedWing as createFixedWingModel, helicopter as createHelicopterModel };
