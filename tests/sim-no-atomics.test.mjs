// Safari before 16.4 has no Atomics on a page that is not cross-origin isolated (ours is not): the flight snapshots must
// work without it (src/sim/schema.js: loadIndex / storeIndex). Runs the whole view test (tests/sim-view.test.mjs) in a
// process whose Atomics is taken away before the first import.
// Run: node tests/sim-no-atomics.test.mjs (≈ 10 s)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const r = spawnSync(process.execPath, ['--import', 'data:text/javascript,delete globalThis.Atomics', fileURLToPath(new URL('./sim-view.test.mjs', import.meta.url))], { encoding: 'utf8' });
const missing = /Atomics is not defined/.test(r.stdout + r.stderr);
console.log(r.status === 0 ? 'PASS  sim-view without Atomics' : `FAIL  sim-view without Atomics${missing ? ' (something still needs it)' : ''}\n${(r.stdout + r.stderr).slice(-1500)}`);
process.exit(r.status === 0 ? 0 : 1);
