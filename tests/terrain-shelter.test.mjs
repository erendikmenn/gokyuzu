// The terrain's one-sample halo supports a centred second difference, including right on a tile boundary.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NS, NV } from '../src/world-sf/terrain-heights.js';
import { writeShelter } from '../src/world-sf/terrain-alpine.js';
import { createTerrainBatch } from '../src/world-sf/terrain-batch.js';

const grid = (f, x = 0, z = 0) => Float32Array.from({ length: NS * NS }, (_, k) => f(k % NS - 1 + x, Math.floor(k / NS) - 1 + z));
const count = NV * NV, perim = [0, 32, NV - 1, 2600, count - 1];
const mask = (h, d = 32) => writeShelter(h, d, new Uint8Array(count + perim.length), perim);
const plane = (x, z) => 3100 + 11 * x - 3 * z;
assert.ok(mask(grid(plane)).every((v) => v === 128));
const bowl = (x, z) => plane(x, z) + 5 * Math.abs(x - 64) + 3 * Math.abs(z - 64);
const heights = grid(bowl), original = heights.slice(), m = mask(heights);
assert.ok(m[64] > 128 && m[64] < 255 && m[count - 1] === 255);
assert.equal(mask(grid((x, z) => -bowl(x, z)))[count - 1], 1);
assert.ok(mask(heights, 512)[64] < m[64]);
assert.deepEqual(heights, original);
const east = mask(grid(bowl, 64)), south = mask(grid(bowl, 0, 64));
for (let i = 0; i < NV; i++) {
  assert.equal(m[NV * i + 64], east[NV * i]);
  assert.equal(m[64 * NV + i], south[i]);
}
perim.forEach((p, k) => assert.equal(m[count + k], m[p]));

// Optional R8 slot follows the existing two geometry uploads, reuses the staging texture, dies with the atlas.
for (const on of [false, true]) {
  const copies = [];
  const renderer = { copyTextureToTexture: (src, dst, _, at) => copies.push({ src, dst, at: at.clone() }) };
  const b = createTerrainBatch({ renderer, perim: Array(256).fill(0), index: new THREE.BufferAttribute(new Uint16Array(6), 1),
    maxTiles: 8, maxLayers: () => 8, maxSlots: 2, aniso: () => 1, makeMaterial: () => new THREE.MeshBasicMaterial(),
    parent: new THREE.Group(), writeShelter: on ? writeShelter : null });
  const add = () => b.addGeometry(new Float32Array(3 * count), new Float32Array(count), new Int8Array(3 * count), null, heights, 32);
  const slot = add();
  assert.equal(copies.length, on ? 3 : 2);
  b.freeGeometry(slot);
  assert.equal(add(), slot);
  let freed = 0;
  if (on) {
    const { src, dst, at } = copies[2];
    assert.equal(src, copies[5].src);
    assert.equal(dst.unpackAlignment, 1);
    assert.deepEqual(src.image.data, m.slice(0, count));
    assert.deepEqual(at, copies[0].at);
    for (const t of [src, dst]) t.addEventListener('dispose', () => freed++);
  }
  b.dispose();
  assert.equal(freed, on ? 2 : 0);
}
console.log('PASS bounded gully/ridge mask, halo seams, skirt and optional atlas lifecycle');
