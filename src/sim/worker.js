// Web Worker entry of the worker SimHost (?sim=worker; src/sim/worker-host.js is the page side, src/sim/worker-core.js
// the simulation side). The flight models import "three" and module workers have no import map: the dev server
// (tools/serve.mjs) serves this file bundled as /src/sim/worker.bundle.js.
import '../core/old-browsers.js';   // (first)
import { createSimWorker } from './worker-core.js';

// static imports a bundler can follow (= schema.js AIRCRAFT_IDS)
const SPECS = {
  a320neo: () => import('../aircraft/a320neo/spec.js'),
  b737: () => import('../aircraft/b737/spec.js'),
  f16: () => import('../aircraft/f16/spec.js'),
  f22: () => import('../aircraft/f22/spec.js'),
  uh60: () => import('../aircraft/uh60/spec.js'),
  nf5: () => import('../aircraft/nf5/spec.js'),
  kaan: () => import('../aircraft/kaan/spec.js'),
  f35: () => import('../aircraft/f35/spec.js'),
  f4: () => import('../aircraft/f4/spec.js'),
};

const core = createSimWorker((msg, transfer) => self.postMessage(msg, transfer || []), {
  loadSpec: (id) => {
    if (!Object.hasOwn(SPECS, id)) return Promise.reject(new Error(`sim worker: unknown aircraft ${id}`));
    return SPECS[id]().then((m) => m.default);
  },
  // init { fdm }: the WASM core, loaded when the page asks for it (startWorkerHost({ fdm }))
  loadFdm: (src) => import('../flight/wasm-load.js').then((m) => m.loadWasmFactories(src, m.fetchBytes)),
});
self.onmessage = (e) => { core.onMessage(e.data); };
