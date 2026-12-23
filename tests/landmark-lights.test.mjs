// The landmarks' lights (src/world-sf/landmarks.js createGlow): only what blinks is written again, and every light always
// has the colour a full rewrite would give it.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGlow } from '../src/world-sf/landmarks.js';

const N = 3000, g = createGlow(4096), camera = new THREE.PerspectiveCamera(), at = new THREE.Vector3(), kinds = ['warn', 'lamp', 'nav'];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const fill = (n) => { for (let i = 0; i < n; i++) g.add(at.set(i, 0, 0), '#ff8040', 2, i % 40 ? 0 : 1 + rnd(), 0.3, rnd(), 0.5 + rnd(), kinds[i % 3]); };
fill(N);
const A = g.points.geometry.attributes.aColor;
const want = (t, night) => g.lights.map((L) => { const on = L.period > 0 ? (((t / L.period + L.phase) % 1) < L.duty ? 1 : 0.04) : 1; return Math.fround(L.r * (L.kind === 'warn' ? 0.7 + 1.3 * night : L.kind === 'lamp' ? night * 1.2 : 0.25 + 0.9 * night) * L.intensity * on); });
const same = (t, night, say) => { const w = want(t, night); for (let i = 0; i < w.length; i++) assert.ok(Math.abs(A.array[i * 3] - w[i]) < 1e-6, `${say}: light ${i}`); };
// the card's copy: what three would upload
const card = new Float32Array(A.array.length); let floats = 0;
const upload = () => { for (const r of A.updateRanges) { card.set(A.array.subarray(r.start, r.start + r.count), r.start); floats += r.count; } A.clearUpdateRanges(); };

g.update(0, camera, null, 0); assert.equal(A.updateRanges.length, 1); assert.equal(A.updateRanges[0].count, N * 3, 'the first time: all of them'); upload(); same(0, 0, 'start');
floats = 0;
for (let k = 1; k <= 200; k++) { g.update(k * 0.051, camera, null, 0); if (k % 3) upload(); }
upload(); same(200 * 0.051, 0, "after 10 s");
assert.deepEqual(card.subarray(0, N * 3), A.array.subarray(0, N * 3), 'the card has the same colours, frames without a drawing included');
assert.ok(floats < N * 3 * 200 * 0.1, `a tenth of a full rewrite at most (${(floats / (N * 6)).toFixed(1)} %)`);
const v = A.version; g.update(10.21, camera, null, 0); assert.equal(A.version, v, 'not more often than 20 times a second');
g.update(10.22, camera, null, 0.5); upload(); same(10.22, 0.5, 'dusk: all of them at once');
g.clear(); fill(N); g.update(10.23, camera, null, 0.5); same(10.23, 0.5, 'as many others in their place');
g.update(3, camera, null, 0.5); same(3, 0.5, 'the clock went back');
for (let k = 0; k < 400; k++) g.update(3 + k * 0.05, camera, null, 0.5);
assert.ok(A.updateRanges.length <= 65, 'the list stays short while nothing is drawn');
console.log(`PASS landmark lights: ${(floats / (N * 6)).toFixed(1)} % of a full rewrite by day`);
