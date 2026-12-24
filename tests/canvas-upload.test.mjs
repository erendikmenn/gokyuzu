// Canvases that become textures (src/core/canvas-upload.js): drawn by the processor behind Direct3D 11, by the card everywhere else.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { opaqueAsItLies, uploadContext } from '../src/core/canvas-upload.js';
import { classifyDevice } from '../src/core/gpu-device.js';

const asked = [], canvas = { getContext: (kind, options) => { asked.push([kind, options]); return 'context'; } };
const ask = (device, options) => { assert.equal(uploadContext(canvas, options, classifyDevice(device)), 'context'); const [kind, o] = asked.pop(); assert.equal(kind, '2d'); return o; };
const lies = (device) => opaqueAsItLies(classifyDevice(device));
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0';
for (const gpu of ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)']) {
  assert.deepEqual(ask({ ua: windows, gpu }, { alpha: false }), { alpha: false, willReadFrequently: true });
  assert.equal(lies({ ua: windows, gpu }), true, 'an opaque one goes up premultiplied: the same bytes, no conversion');
}
assert.equal(lies({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', platform: 'MacIntel', gpu: 'Apple GPU' }), true);
assert.equal(lies({ ua: 'Macintosh Chrome/159.0', platform: 'MacIntel', gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)' }), false, 'drawn on the card: nothing to win');
assert.deepEqual(ask({ ua: 'Macintosh Chrome/159.0', platform: 'MacIntel', gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)' }, { alpha: false }), { alpha: false });
assert.deepEqual(ask({ ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/159.0 Mobile', gpu: 'Mali-G715', maxTouchPoints: 5 }), {});

// a display draws its layers and maps into its own canvas: one of them left on the card would be read back at every redraw
for (const f of readdirSync(new URL('../src/avionics/', import.meta.url), { recursive: true })) {
  if (f.endsWith('.js')) assert.ok(!/getContext\(/.test(readFileSync(new URL(`../src/avionics/${f}`, import.meta.url), 'utf8')), `${f}: take the context from uploadContext()`);
}
// the tanker's two pictures are painted in the frame that calls it: on the card their gradients cost a program each, 130 to 190 ms
for (const d of ['refuel', ...readdirSync(new URL('../src/aircraft/', import.meta.url), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `aircraft/${e.name}`)]) {
  for (const f of readdirSync(new URL(`../src/${d}/`, import.meta.url))) if (f.endsWith('.js')) assert.ok(!/getContext\(/.test(readFileSync(new URL(`../src/${d}/${f}`, import.meta.url), 'utf8')), `${d}/${f}: take the context from uploadContext()`);
}
assert.ok(!/getContext\(/.test(readFileSync(new URL('../src/world-sf/airports_extras.js', import.meta.url), 'utf8')), 'airports_extras.js: take the context from uploadContext()');
console.log('canvas-upload: ok');
