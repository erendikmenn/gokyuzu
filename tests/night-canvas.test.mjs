// The night's city lights where the browser has no OffscreenCanvas (Safari before 16.4): read through a canvas of the page.
import assert from 'node:assert/strict';
import { Blob } from 'node:buffer';

delete globalThis.OffscreenCanvas;
const made = [];
globalThis.document = { createElement() {
  const c = { getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(90) }) }) };
  made.push(c); return c;
} };
const { loadNightGround } = await import('../src/world-sf/night_ground.js');
const size = 256, meta = { size, box: [-1000, -1000, 1000, 1000] }, shared = { uNightTex: { value: null }, uNightXform: { value: { set() {} } } };
const png = new Uint8Array(33), dv = new DataView(png.buffer);      // (a PNG's header: its size and RGB)
png.set([137, 80, 78, 71, 13, 10, 26, 10]); dv.setUint32(8, 13); png.set([73, 72, 68, 82], 12); dv.setUint32(16, size); dv.setUint32(20, size); png[24] = 8; png[25] = 2;
const t = await loadNightGround('', { capabilities: { getMaxAnisotropy: () => 8 }, initTexture() {} }, shared, 'desktop', {
  assetData: async (url, kind) => (kind === 'json' ? meta : new Blob([png])), createImageBitmap: async () => ({ width: size, height: size, close() {} }) });
assert.ok(t && shared.uNightTex.value === t, 'the lights are there');
assert.equal(t.image.data[0], 90);
assert.ok(made.length === 1 && made[0].width === 0 && made[0].height === 0, 'the canvas gives its memory back');
// San Francisco's finer map is given 1.4 times the light (the channels are square roots), unless its sidecar says another gain
const light = async (base, more) => (await loadNightGround(base, { capabilities: { getMaxAnisotropy: () => 8 }, initTexture() {} }, shared, 'desktop', {
  assetData: async (url, kind) => (kind === 'json' ? { ...meta, ...more } : new Blob([png])), createImageBitmap: async () => ({ width: size, height: size, close() {} }) })).image.data[0];
assert.deepEqual([await light('/assets/sf/terrain/'), await light('/assets/ist/terrain/'), await light('/assets/sf/terrain/', { gain: 4 })], [Math.round(90 * Math.sqrt(1.4)), 90, 180]);
console.log('PASS night lights without OffscreenCanvas');
