// Node worker_threads entry of the worker SimHost for tests/sim-worker.test.mjs: the same simulation side as the
// browser's src/sim/worker.js (src/sim/worker-core.js), plus a test world built here from a module (functions do not
// cross threads): init { world: { module, export, args } }.
import { parentPort } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { createSimWorker } from '../src/sim/worker-core.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';

const core = createSimWorker((msg, transfer) => parentPort.postMessage(msg, transfer || []), {
  loadSpec: (id) => {
    if (!AIRCRAFT_IDS.includes(id)) return Promise.reject(new Error(`unknown aircraft ${id}`));
    return import(`../src/aircraft/${id}/spec.js`).then((m) => m.default);
  },
  loadWorld: (w) => import(w.module).then((m) => m[w.export](...(w.args || []))),
  // init { fdm }: a path to the .wasm (tests/fdm.mjs), or a Module / bytes
  loadFdm: (src) => import('../src/flight/wasm-load.js').then((m) => m.loadWasmFactories(src, (p) => readFile(p))),
});
parentPort.on('message', (msg) => { core.onMessage(msg); });
