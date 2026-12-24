// The boom operator's station is a file of its own (src/refuel/kc135-rig.js), asked for when somebody comes near: one that cannot be
// had is not asked for every time the last answer is in, sixty times a minute.
import assert from 'node:assert/strict';
import * as THREE from 'three';

let clock = 1000;
performance.now = () => clock;
console.warn = () => {};
const { loadTanker } = await import('../src/refuel/kc135-rig.js');
const settle = () => new Promise((ok) => setImmediate(ok));

async function asked(failure, seconds = 180) {
  let n = 0;
  const loader = { loadGLTF(name) {
    if (/operator/.test(name)) { n++; return Promise.reject(failure()); }
    const scene = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ name: 'kc_body' }));
    mesh.name = 'airframe'; scene.add(mesh);
    return Promise.resolve({ scene });
  } };
  const rig = await loadTanker(loader);
  rig.setLod(300);
  for (let t = 0; t < seconds; t += 0.1) { clock += 100; rig.setBoom({ pitch: 0.5, yaw: 0, extend: 1, stowed: 0 }); rig.setLod(300); await settle(); }
  rig.dispose();
  return n;
}
const missing = await asked(() => Object.assign(new Error('404'), { response: { status: 404 } }));
const damaged = await asked(() => new Error('decode'));
const offline = await asked(() => new TypeError('Failed to fetch'));
assert.equal(missing, 1, 'not there: asked for once');
assert.equal(damaged, 3, 'damaged: twice more');
assert.ok(offline >= 4 && offline <= 9, `no connection: ${offline} times in three minutes`);
console.log(`PASS operator station in 3 minutes: missing ${missing}, damaged ${damaged}, offline ${offline} requests`);
process.exit(0);
