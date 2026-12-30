// Reversed z in a float depth target (src/core/float-depth-target.js): which cards get it, and what the wrapped render() does.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFloatDepthTarget } from '../src/core/float-depth-target.js';
import { classifyDevice, preferReversedDepth, reversedDepthWorks } from '../src/core/gpu-device.js';

const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0';
for (const gpu of ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)']) {
  const d = classifyDevice({ ua, gpu });
  assert.ok(preferReversedDepth(d), gpu);
  for (const o of [{ os: 'mac' }, { kind: 'phone' }, { kind: 'tablet' }, { engine: 'gecko' }, { tier: 'software' }, { gpu: '' }, { gpu: gpu.replace(/Direct3D11/g, 'Vulkan') }]) assert.ok(!preferReversedDepth({ ...d, ...o }), JSON.stringify(o));
}
// Macs: Chrome and Safari with an Apple chip; not Firefox, not an Intel Mac, not an iPad that says it is a Mac, not a phone
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ', m4 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', safari = mac + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const apple = (o) => preferReversedDepth(classifyDevice({ platform: 'MacIntel', ...o }));
assert.ok(apple({ ua: mac + 'AppleWebKit/537.36 Chrome/159.0 Safari/537.36', gpu: m4 }) && apple({ ua: safari, gpu: 'Apple GPU' }));
assert.ok(!apple({ ua: mac + 'Gecko/20100101 Firefox/150.0', gpu: 'Apple M1, or similar' }) && !apple({ ua: safari, gpu: 'Apple GPU', maxTouchPoints: 5 }));
assert.ok(!apple({ ua: mac + 'AppleWebKit/537.36 Chrome/159.0 Safari/537.36', gpu: 'ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics, Unspecified Version)' }));
assert.ok(!preferReversedDepth(classifyDevice({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1', platform: 'iPhone', gpu: 'Apple GPU' })));

// asked before the renderer exists: no extension, no float depth with samples, or an error → log depth
const card = ({ ext = {}, status = 1, error = 0 } = {}) => new Proxy({ getExtension: () => ext, FRAMEBUFFER_COMPLETE: 1, NO_ERROR: 0, checkFramebufferStatus: () => status, getError: () => error }, { get: (o, k) => (k in o ? o[k] : k === String(k).toUpperCase() ? 7 : () => ({})) });
assert.ok(reversedDepthWorks(card()) && !reversedDepthWorks(card({ ext: null })) && !reversedDepthWorks(card({ status: 2 })) && !reversedDepthWorks(card({ error: 1280 })));

// a renderer that only records what it is told
const calls = [], props = new Map(), depth = { reversed: null, clear: null }, offsets = [], gl = { polygonOffset(...a) { offsets.push([this === gl, ...a]); } };
let target = null, size = [800, 600];
const renderer = {
  info: { autoReset: true, resets: 0, reset() { this.resets++; } }, shadowMap: { autoUpdate: true }, xr: { isPresenting: false },
  properties: { get(o) { if (!props.has(o)) props.set(o, {}); return props.get(o); } },
  getContext: () => gl,
  state: { reset() { depth.reversed = false; depth.clear = null; }, buffers: { depth: { setReversed(v) { depth.reversed = v; }, setClear(v) { depth.clear = v; } } } },
  getRenderTarget: () => target, setRenderTarget(t) { target = t; }, getDrawingBufferSize: (v) => v.set(...size),
  render(scene) { calls.push({ scene, target, shadows: this.shadowMap.autoUpdate, reset: this.info.autoReset }); if (scene.fail) throw Error('driver'); },
};
const T = installFloatDepthTarget(renderer, { samples: 4 }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();

renderer.render(scene, camera);
assert.equal(calls.length, 2, 'the scene, then the copy');
assert.match(calls[1].scene.children[0].material.fragmentShader, /outColor = vec4\(texelFetch\(tSrc, ivec2\(gl_FragCoord\.xy\), 0\)\.rgb, 1\.0\);/, 'the canvas is opaque: the page does not come through soft edges');
gl.polygonOffset(5, 20); assert.deepEqual(offsets, [[true, 0, 0]], 'a material\'s polygonOffset stays without effect, as with log depth');
const first = calls[0].target;
assert.ok(first && first.samples === 4 && first.width === 800 && first.depthTexture.type === THREE.FloatType && first.isXRRenderTarget);
assert.ok(calls[0].shadows && !calls[1].shadows && calls[1].target === null, 'the shadow pass runs once');
assert.equal(renderer.info.resets, 1); assert.ok(renderer.info.autoReset && renderer.shadowMap.autoUpdate && target === null, 'everything put back');

renderer.render(scene, camera);
assert.equal(calls[2].target, first, 'the same target as long as the size stays');
size = [640, 480]; renderer.render(scene, camera);
assert.equal(calls[4].target.width, 640); assert.equal(T.stats.reallocations, 2);

// antialiasing changes in flight (a canvas could not)
let gone = 0; T.target.addEventListener('dispose', () => gone++);
T.samples = 0; assert.equal(gone, 1); T.samples = 0; renderer.render(scene, camera);
assert.equal(calls[6].target.samples, 0); T.samples = 4; renderer.render(scene, camera); assert.equal(calls[8].target.samples, 4);

// somebody else's target passes through; a failed frame leaves nothing behind
const other = {}; target = other; renderer.render(scene, camera); assert.equal(calls[10].target, other); assert.equal(calls.length, 11); target = null;
scene.fail = true; assert.throws(() => renderer.render(scene, camera)); assert.ok(target === null && renderer.info.autoReset && renderer.shadowMap.autoUpdate);
renderer.state.reset(); assert.deepEqual(depth, { reversed: true, clear: 1 }, 'a state reset keeps reversed z');
console.log('PASS float depth target: cards, target, copy, live antialiasing, recovery');
