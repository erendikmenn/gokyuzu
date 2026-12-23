// The WASM flight-model factories for a host that loads the core itself (the worker SimHost's entries: src/sim/worker.js,
// tests/sim-worker-node.mjs): src is a compiled WebAssembly.Module, the bytes (ArrayBuffer / view), or a string the
// entry's `read` turns into bytes (a URL: fetch; a path: the file). Imported on demand only (the worker entries, and
// main.js with ?fdm=wasm), so the page's static graph (main.js, worker-host.js → worker-core.js) does not carry the adapter.
import { loadFdmWasm } from '../../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { createWasmFixedWing, createWasmHelicopter } from './wasm-model.js';

/** → { fixedWing(spec, opts), helicopter(spec, opts) } over one core instance. */
export async function loadWasmFactories(src, read) {
  const bytes = typeof src === 'string' ? await read(src) : src;
  const fdm = await loadFdmWasm(bytes);
  return {
    fixedWing: (spec, opts) => createWasmFixedWing(fdm, spec, opts),
    helicopter: (spec, opts) => createWasmHelicopter(fdm, spec, opts),
  };
}

/** Browser `read`: fetch the .wasm (an absolute URL: a relative one resolves against the worker bundle). */
export async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fdm: ${url}: HTTP ${res.status}`);
  return res.arrayBuffer();
}
