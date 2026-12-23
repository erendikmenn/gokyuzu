// Volumetric clouds: who gets them (never a phone, a tablet or a weak card, whatever preset is chosen) and in which order the see-through
// things of a frame are drawn around them.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cloudsWanted, raysOf } from '../src/world-sf/clouds-gate.js';
import { installCloudStage } from '../src/world-sf/cloud-stage.js';
import { classifyDevice } from '../src/core/gpu-device.js';
import { resolveQuality } from '../src/core/quality.js';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
const win = (gpu) => classifyDevice({ ua: WIN, gpu: `ANGLE (X, ${gpu} Direct3D11 vs_5_0 ps_5_0, D3D11)` });
const want = (device, preset = 'high', query = 'hava=firtina&tohum=7', webgl = true) =>
  cloudsWanted({ params: new URLSearchParams(query), quality: resolveQuality(preset, device), device, webgl });

const macs = [classifyDevice({ ua: MAC, gpu: 'Apple GPU' }), classifyDevice({ ua: MAC, gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)' })];
for (const d of [...macs, win('NVIDIA GeForce RTX 4060')]) {
  assert.deepEqual(want(d), { kind: 'firtina', seed: 7 });
  assert.ok(want(d, 'ultra'));
  assert.equal(want(d, 'medium'), null); assert.equal(want(d, 'low'), null);
  assert.equal(want(d, 'high', 'hava=firtina', false), null, 'WebGPU / reversed depth: clear sky');
  for (const q of ['', 'hava=acik', 'hava=', 'hava=constructor', 'clouds=1']) assert.equal(want(d, 'ultra', q), null, q);
}
assert.deepEqual(['low', 'medium', 'high', 'ultra', undefined].map(raysOf), [0, 0, 3, 2, 0], 'a preset below high, also one that is chosen in flight: no clouds');
assert.equal(want(macs[0], 'high', 'hava=parcali&tohum=abc').seed, 1);
assert.equal(want(macs[0], 'high', 'hava=parcali&tohum=-12.7').seed, 12);
const never = [
  classifyDevice({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15', gpu: 'Apple GPU', maxTouchPoints: 5 }),
  classifyDevice({ ua: MAC, gpu: 'Apple GPU', maxTouchPoints: 5 }),   // iPadOS says it is a Mac
  classifyDevice({ ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile', gpu: 'Mali-G715', maxTouchPoints: 5 }),
  win('Intel(R) UHD Graphics 620'), win('AMD Radeon 780M Graphics'), win('NVIDIA GeForce GTX 1050 Ti'), win('NVIDIA GeForce GT 730'), win('Microsoft Basic Render Driver'), win('Something new'),
];
for (const d of never) for (const preset of ['high', 'ultra']) assert.equal(want(d, preset), null, `${d.kind} ${d.tier}`);

// ---- the stage: order, and nothing left behind ----
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), log = [];
let sort = null, on = true, below = false, target = null;
const add = (root, name, renderOrder) => { let r = scene.getObjectByName(root); if (!r) { r = new THREE.Group(); r.name = root; scene.add(r); } const m = new THREE.Mesh(); m.name = name; m.renderOrder = renderOrder; r.add(m); return m; };
const things = [add('F16_rig', 'glass', 5), add('F16_rig', 'hud', 0), add('smoke_trails', 'smoke', 8), add('airports', 'runway lights', 10), add('sf-sky-dome', 'stars', 0), add('landmarks', 'lamp', 10)];
const renderer = {
  shadowMap: { autoUpdate: true }, info: { autoReset: true, reset() {} }, properties: { get: () => ({}) }, getContext: () => ({}), getDrawingBufferSize: (v) => v.set(8, 4),
  getRenderTarget: () => target, setRenderTarget(t) { target = t; }, setTransparentSort(f) { sort = f; },
  render(s) { if (s === scene) log.push(sort ? [...things, mesh].filter((o) => o.visible).map((object, id) => ({ object, id, groupOrder: 0, renderOrder: object.renderOrder, z: 0.5 })).sort(sort).map((i) => i.object.name).join(', ') : 'plain'); },
};
const mesh = new THREE.Mesh(); mesh.name = 'CLOUDS';
const stage = installCloudStage({ renderer, scene, camera, mesh, enabled: () => on, prepare: () => log.push('prepare'), below: () => below });
renderer.render(scene, camera);
assert.deepEqual(log.splice(0), ['prepare', 'stars, runway lights, lamp, CLOUDS, hud, glass, smoke'], 'from above: the clouds lie over the lights of the ground');
below = true; renderer.render(scene, camera);
assert.deepEqual(log.splice(0), ['prepare', 'stars, CLOUDS, runway lights, lamp, hud, glass, smoke'], 'from below: the lights stand in front of the clouds');
assert.ok(sort === null && target === null && !mesh.visible && renderer.shadowMap.autoUpdate && renderer.info.autoReset, 'the renderer is as it was');
on = false; renderer.render(scene, camera);
assert.deepEqual(log.splice(0), ['plain'], 'clouds off: the frame as it always was');
on = true; renderer.render(scene, new THREE.PerspectiveCamera());
assert.deepEqual(log.splice(0), ['plain'], 'another camera (thumbnails, warm-up): untouched');

// ---- what flies and is seen through: hidden pixel by pixel by a cloud before it ----
{
  const { hideBehind } = await import('../src/world-sf/cloud-behind.js'), sky = new THREE.Scene(), compiled = [], root = (name, m) => { const g = new THREE.Group(); g.name = name; g.add(new THREE.Mesh(new THREE.BufferGeometry(), m)); sky.add(g); return m; };
  const LOG = '#include <logdepthbuf_fragment>', smoke = root('smoke_trails', new THREE.ShaderMaterial({ transparent: true, fragmentShader: `void main() { ${LOG} if (true) { gl_FragColor = vec4(1.0); } }` }));
  const own = root('F16_rig', new THREE.MeshStandardMaterial({ transparent: true })), solid = root('kc135', new THREE.MeshStandardMaterial()), shared = { tLight: { value: null }, tFront: { value: null }, uScreen: { value: new THREE.Vector4() } }, keys = [own, solid].map((m) => m.customProgramCacheKey());
  const look = hideBehind(sky, shared, { skip: (o) => o.name === 'F16_rig', compile: (o) => compiled.push(o.name) }); look(); look();
  const sh = { uniforms: {}, fragmentShader: smoke.fragmentShader }; smoke.onBeforeCompile(sh, null);
  assert.ok(/gl_FragColor\.a \*= 1\.0 - cloudHides\( vFragDepth - 1\.0 \);\s*#endif\s*}$/.test(sh.fragmentShader) && sh.fragmentShader.split('float cloudHides(').length === 2 && sh.uniforms.tFront === shared.tFront, 'the last thing its shader does');
  assert.deepEqual([own, solid].map((m) => m.customProgramCacheKey()), keys, 'the own aircraft and solid things are left alone'); assert.deepEqual(compiled, ['smoke_trails'], 'compiled ahead, once');
}
console.log('PASS cloud gate: desktops with a real card on high / ultra only; cloud stage: draw order, off = untouched; smoke and flares behind a cloud are hidden');
