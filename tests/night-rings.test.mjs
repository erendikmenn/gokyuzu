// The street light rings that follow the camera over a country (src/world-sf/night_rings.js): every texel shows the tile
// that belongs to its place, for the desktop's and the phone's size, also after moves, over missing tiles and after a
// failed download. Run: node tests/night-rings.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createNightRings, halve, ringOrigin, tileSet } from '../src/world-sf/night_rings.js';

assert.deepEqual([...tileSet([0, 1, 2, 3, 7, 1])], [1 * 65536, 2 * 65536, 7 * 65536 + 3]);

const TILE = 64, X0 = -5000, Z0 = 3000, CELLS = [24, 96];
const value = (ring, i, j, u, v) => (i * 7 + j * 13 + (u >> 3) * 3 + (v >> 3) * 5 + ring * 11) % 31 + 1;   // (constant over 8 texels: the half size is exact)
const tileOf = (ring, i, j) => {
  const b = new Uint8Array(TILE * TILE * 2);
  for (let v = 0; v < TILE; v++) for (let u = 0; u < TILE; u++) { b[v * TILE + u] = value(ring, i, j, u, v); b[TILE * TILE + v * TILE + u] = 31 - value(ring, i, j, u, v); }
  return b;
};
const COUNT = 40, GAP = (i, j) => (i * 3 + j) % 11 === 0;
const runs = [];
for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) if (!GAP(i, j)) runs.push(j, i, 1);
const meta = { rings: { path: 'night/', tile: TILE, cells: CELLS, origin: [X0, Z0], tiles: [runs, runs] } };

function setup(side, broken = () => false) {
  const image = { width: side, height: side, data: new Uint8Array(side * side * 2) }, asked = [];
  const atlas = { image, mipmapsAutoUpdate: true };
  let copies = 0, mips = 0;
  const renderer = { copyTextureToTexture(src, dst, region, at) {
    copies++; mips += dst.mipmapsAutoUpdate ? 1 : 0;
    const { width, height, data } = src.image;
    for (let y = 0; y < height; y++) image.data.set(data.subarray(y * width * 2, (y + 1) * width * 2), ((at.y + y) * side + at.x) * 2);
  } };
  const uniforms = Array.from({ length: 6 }, () => new THREE.Vector4());
  const load = async (url) => {
    asked.push(url);
    if (broken()) throw new Error('offline');
    const [, ring, i, j] = /night\/(\d)\/(\d+)_(\d+)\.bin$/.exec(url).map(Number);
    assert.ok(!GAP(i, j), 'asked for a tile that does not exist');
    return tileOf(ring, i, j).slice().buffer;
  };
  const rings = createNightRings({ base: '/t/', meta, atlas, renderer, uniforms, load });
  const settle = async (x, z) => {
    const before = copies;
    for (let k = 0, idle = 0; k < 4000 && idle < 3; k++) { const c = copies; rings.update(x, z); assert.ok(copies - c <= 1, 'one strip per frame'); idle = rings.busy ? 0 : idle + 1; await new Promise((r) => setImmediate(r)); }
    return copies - before;
  };
  /** What the shader reads at a place from ring k (0…1 of the texture's range), or null outside. */
  const read = (k, x, z) => {
    const t = uniforms[k], slot = uniforms[2].getComponent(k), p = [x * t.x + t.z, z * t.y + t.w];
    if (!slot || p.some((v) => Math.abs(v - 0.5) >= 0.49)) return null;
    const u = Math.floor((p[0] + slot % 2) * side / 2), v = Math.floor((p[1] + (slot >> 1)) * side / 2);
    return [...image.data.subarray((v * side + u) * 2, (v * side + u) * 2 + 2)];
  };
  return { rings, uniforms, settle, read, asked, count: () => ({ copies, mips }) };
}

const seen = (v) => v << 3 | v >> 2;
let lit = 0, dark = 0;
function check({ read, uniforms }, k, half, x, z, label) {
  const t = uniforms[k], side = 1 / t.x;
  for (let n = 0; n < 4000; n++) {
    const px = x + ((n * 0.618034) % 1 - 0.5) * side * 0.7, pz = z + ((n * 0.754878) % 1 - 0.5) * side * 0.7;
    const got = read(k, px, pz);
    assert.ok(got, `${label}: a place within the ring is covered`);
    const c = CELLS[k], u = Math.floor((px - X0) / c), v = Math.floor((pz - Z0) / c), i = Math.floor(u / TILE), j = Math.floor(v / TILE);
    const none = i < 0 || j < 0 || i >= COUNT || j >= COUNT || GAP(i, j);
    const want = none ? [0, 0] : [value(k, i, j, u - i * TILE, v - j * TILE), 31 - value(k, i, j, u - i * TILE, v - j * TILE)].map(seen);
    assert.deepEqual(got, want, `${label}: ring ${k} at ${px.toFixed(0)}, ${pz.toFixed(0)}${half ? ' (half)' : ''}`);
    none ? dark++ : lit++;
  }
}

for (const [side, half] of [[512, false], [256, true]]) {
  const s = setup(side);
  assert.equal(s.read(0, 20000, 30000), null, 'nothing is shown before the first ring is complete');
  let [x, z] = [21000, 31000];
  assert.equal(await s.settle(x, z), 32, 'two rings of sixteen strips');
  for (let step = 0; step < 14; step++) {
    check(s, 0, half, x, z, 'step ' + step); check(s, 1, half, x, z, 'step ' + step);
    const slots = [s.uniforms[2].x, s.uniforms[2].y];
    assert.ok(slots[0] !== slots[1] && slots.every((v) => v >= 1 && v <= 3), 'each ring has a quarter of its own');
    x += 1100; z += step % 2 ? 900 : -500;
    await s.settle(x, z);
  }
  assert.equal(await s.settle(x + 5, z - 5), 0, 'a small move writes nothing');
  const { copies, mips } = s.count();
  assert.equal(mips * 16, copies, 'mip levels are made once per ring');
}
{ // offline at first: nothing shown, no error; later it comes
  let down = true;
  const s = setup(512, () => down), now = performance.now;
  for (let k = 0; k < 20; k++) { s.rings.update(21000, 31000); await new Promise((r) => setImmediate(r)); }
  assert.equal(s.read(0, 21000, 31000), null);
  const tried = s.asked.length;
  for (let k = 0; k < 20; k++) { s.rings.update(21000, 31000); await new Promise((r) => setImmediate(r)); }
  assert.equal(s.asked.length, tried, 'waits before it asks again');
  down = false;
  performance.now = () => now.call(performance) + 6000;
  await s.settle(21000, 31000);
  performance.now = now;
  check(s, 0, false, 21000, 31000, 'after the connection came back');
}
assert.equal(ringOrigin({ side: 800, x0: 0, z0: 0, at: [0, 0] }, 450, 420), null);
assert.deepEqual(ringOrigin({ side: 800, x0: 0, z0: 0, at: [0, 0] }, 520, 400), [100, 0]);
assert.deepEqual([...halve(new Uint8Array([1, 3, 5, 7, 2, 2, 2, 2]), 2)], [4, 2]);
assert.ok(lit > 50000 && dark > 5000, `both kinds of place were looked at (${lit}, ${dark})`);
console.log('PASS street light rings: right tile under every texel, desktop and phone, moves, gaps, lost connection');
