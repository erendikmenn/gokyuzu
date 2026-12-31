// Entry of the node pages (gpu.html → the SF game, ada-gpu.html → Ada; docs/perf/webgpu-port.md): registers the
// WebGPURenderer backend and the ported materials of the app, then starts the app unchanged. The app
// picks the backend through src/core/renderer-backend.js; nothing here runs on the default pages.
import { setNodeBackendFactory } from './renderer-backend.js';
import { createNodeBackend } from './node-backend.js';

setNodeBackendFactory(createNodeBackend);
const app = document.documentElement.dataset.app;
if (app === 'ada') {
  await import('../ada/node/ports.js');
  await import('../ada/main.js');
} else {
  await import('../world-sf/node/ports.js');
  await (await import('../app/start.js')).started;
}
