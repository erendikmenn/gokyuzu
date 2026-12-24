// A mesh's bounding box and sphere taken in slices are the ones three computes in one go (src/core/bounds-slices.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { boundsInSlices } from '../src/core/bounds-slices.js';

let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const n of [1, 3, 500, 16384, 40001]) for (const slice of [7, 512, 16384, 1e9]) {
  const P = new Float32Array(n * 3).map((_, i) => (rnd() - 0.4) * [500, 80, 700][i % 3]), g = new THREE.BufferGeometry(); if (slice === 7 && n > 1000) continue;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.computeBoundingBox(); g.computeBoundingSphere();
  const b = boundsInSlices(P); let steps = 1; while (!b.next(slice)) steps++;
  assert.equal(steps, 2 * Math.ceil(n / slice)); assert.deepEqual(b.box, g.boundingBox); assert.deepEqual(b.sphere, g.boundingSphere);
}
// the far buildings' buffers go up first, also while no tile waits (src/world-sf/city.js): behind the loop's early end they would come late or never
assert.match(readFileSync(new URL('../src/world-sf/city.js', import.meta.url), 'utf8'), /function processJobs\([^)]*\) \{\s*if \(uploadFarPart\(\)\) return;/);
console.log('bounds-slices: ok');
