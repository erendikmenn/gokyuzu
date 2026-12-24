// The quality raised in flight: the forest is as full as if the flight had begun with it. The most instances a species may have were set once, by the first
// preset; over the woods 17 km from İzmir's airport 43,000 of 73,000 trees stood, whole squares of 250 m were bare.
// Run: node tests/tree-quality.test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCityTrees } from '../src/world-sf/city_trees.js';
import { QUALITY } from '../src/core/quality.js';
import { assetsAt } from '../src/maps/tr-grid.js';

const T = new URL('../', import.meta.url).pathname, A = 'assets/tr/', base = A + 'city/';
if (!fs.existsSync(T + base + 'index.json')) { console.log('skipped: no city of Türkiye here'); process.exit(0); }
const J = (f) => JSON.parse(fs.readFileSync(T + f)), packs = J(A + 'packs.json'), idx = J(base + 'index.json'), species = J(base + idx.trees).species;
globalThis.fetch = async (url) => { const p = String(url).replace(/^file:\/\//, '').replace(/\?.*$/, ''), f = p.startsWith('/') ? p : T + p; return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); };
const loader = { loadGLTF: async (u) => { const scene = new THREE.Group(); for (const s of species) { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.name = `${s}_lod${/lod0/.test(u) ? 0 : 1}`; scene.add(m); } return { scene }; } };
const c = new THREE.PerspectiveCamera(60, 16 / 9, 1, 1e6); c.position.set(-167000, 300, 297000); c.rotation.set(-0.15, Math.PI / 4, 0, 'YXZ'); c.updateMatrixWorld(true);

/** Trees in the picture, started with one preset and raised to another. */
async function trees(first, then) {
  const t = await createCityTrees({ quality: QUALITY[first], base, getH: () => 0, indexUrl: base + idx.trees, loader, renderer: null, packs, assets: A, map: { assetsAt }, playable: true });
  const count = () => { let n = 0; t.object.traverse((o) => { if (o.isInstancedMesh) n += o.count; }); return n; };
  const settle = async () => { let n = -1, same = 0; for (let k = 0; k < 2000 && same < 40; k++) { t.update(0.3, c); await new Promise((r) => setTimeout(r, 2)); const m = count(); same = m === n && m ? same + 1 : 0; n = m; } return n; };
  let n = await settle(); if (then) { t.setQuality(QUALITY[then]); n = await settle(); } t.dispose?.(); return n;
}
const full = await trees('high');
assert.ok(full > 60000, `${full} trees`);
for (const first of ['low', 'medium']) { const n = await trees(first, 'high'); assert.ok(n > 0.98 * full, `begun with ${first}: ${n} trees, begun with high: ${full}`); }
console.log(`PASS the forest fills when the quality is raised in flight (${full} trees)`);
process.exit(0);
