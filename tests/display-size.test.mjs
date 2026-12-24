// The size of the cockpit displays (createDisplay's maxSize, flight-deck.js displayLimit) and a screen that changes its display.
import assert from 'node:assert/strict';
import { Mesh } from 'three';
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'width' ? 10 : stub), apply: () => stub, set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: (kind) => (kind === '2d' ? stub : null) }) };
const { createDisplay } = await import('../src/avionics/index.js');

const size = (type, o) => { const { canvas } = createDisplay(type, o); return [canvas.width, canvas.height]; };
assert.deepEqual(size('a320.pfd'), [1024, 1024]); assert.deepEqual(size('a320.pfd', { maxSize: 512 }), [512, 512]);
assert.deepEqual(size('uh60.mfd.pfd', { maxSize: 512 }), [512, 384]); assert.deepEqual(size('a320.sd', { maxSize: 512 }), [512, 512]);
assert.deepEqual(size('f35.panorama', { maxSize: 512 }), size('f35.panorama'), 'a wide display keeps its size (and its page)');
assert.equal(createDisplay('a320.pfd', { maxSize: 512 }), createDisplay('a320.pfd', { maxSize: 512 }), 'both seats share one');

const mesh = new Mesh(); let before = 0; mesh.onBeforeRender = () => { before++; };
const large = createDisplay('a320.pfd', { mesh }), small = createDisplay('a320.pfd', { mesh, maxSize: 512 });
assert.notEqual(large, small); mesh.onBeforeRender();
assert.equal(before, 1); assert.ok(small.watched && small.lastSeen > 0 && large.lastSeen === 0, 'the screen reports to the display it shows');
// the size follows what the screen shows: half until one zooms in, and no going to and fro at the limit
const { displayLimit } = await import('../src/app/flight-deck.js');
assert.equal(displayLimit(1080, 100), 512); assert.equal(displayLimit(1440, 100), 512); assert.equal(displayLimit(2160, 100), 512);
assert.equal(displayLimit(1080, 22), Infinity); assert.equal(displayLimit(1080, 55), Infinity); assert.equal(displayLimit(2160, 90), Infinity);
assert.equal(displayLimit(1080, 62, 512), 512); assert.equal(displayLimit(1080, 62, Infinity), Infinity); assert.equal(displayLimit(1080, 75, Infinity), 512);
// opaque displays go up premultiplied where the processor draws them (canvas-upload.js opaqueAsItLies) and in WebKit; dials with clear parts never, additive HUDs always
{
  const { detectDevice, classifyDevice } = await import('../src/core/gpu-device.js'), device = detectDevice(), before = { ...device };
  const on = (ua, gpu, platform) => { Object.assign(device, classifyDevice({ ua, gpu, platform })); return Object.fromEntries(['a320.pfd', 'airshow.wide', 'f16.hud', 'f4.instruments', 'airshow.hud'].map((t) => [t, createDisplay(t, { shared: false }).texture.premultiplyAlpha])); };
  const all = { 'a320.pfd': true, 'airshow.wide': true, 'f16.hud': true, 'f4.instruments': false, 'airshow.hud': false };
  assert.deepEqual(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0', 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)'), all);
  assert.deepEqual(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', 'Apple GPU', 'MacIntel'), all);
  assert.deepEqual(on('Macintosh Chrome/159.0', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', 'MacIntel'), { ...all, 'a320.pfd': false, 'airshow.wide': false });
  Object.assign(device, before);
}
console.log('display-size: ok');
