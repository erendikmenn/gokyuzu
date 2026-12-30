// The landmark layer with its two batches (landmarks.js, landmark-batch.js, landmark-pictures.js), from the outside: which model of a landmark is drawn at
// which distance, warning lamps, a change of the quality, the way back (?lmmid=0), and a model that cannot be merged.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLandmarks } from '../src/world-sf/landmarks.js';
import { createPictures } from '../src/world-sf/landmark-pictures.js';

const picture = (seed, size = 64) => {
  const mips = []; for (let w = size; w >= 1; w >>= 1) mips.push({ data: new Uint8Array(Math.max(1, w >> 2) ** 2 * 16).fill(seed), width: w, height: w });
  const t = new THREE.CompressedTexture(mips, size, size, THREE.RGBA_BPTC_Format); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; return t;
};
const mesh = (name, set) => { const m = new THREE.MeshStandardMaterial(set); m.name = name; return new THREE.Mesh(new THREE.BoxGeometry(20, 30, 20), m); };
const models = {
  near: () => [mesh('a0_wall', { map: picture(1, 512) }), mesh('a0_roof', { roughnessMap: picture(2, 512) })],
  mid: () => [mesh('a1_wall', { map: picture(3) }), mesh('a1_brick', { map: picture(4) }), mesh('a1_warn_emit', { emissive: 0xff0000, emissiveIntensity: 2 }), mesh('a1_glass_blend', { transparent: true })],
  far: () => [mesh('a2_flat', { color: 0x808080 })],
};
const loadGLTF = async (url) => { const scene = new THREE.Group(); scene.add(...models[url]()); return { scene }; };
const lods = [{ url: 'near', dist: 600 }, { url: 'mid', dist: 2000 }, { url: 'far', dist: 6000 }];
const def = (id, x) => ({ id, base: 'sea', heading: 0, origin: { x, z: 0 }, bounds: { min: [-10, 0, -10], max: [10, 30, 10] }, lods });
const make = async (search = '', more = {}) => {
  globalThis.location = { search };
  const sent = [], renderer = { extensions: { has: () => true }, domElement: { height: 900 }, getContext: () => ({ isContextLost: () => false }), initTexture: (t) => sent.push(t), shadowMap: { enabled: true, render() {} } };
  try { const layer = await createLandmarks({ scene: new THREE.Scene(), renderer, loader: { loadJSON: async () => ({ landmarks: [def('a', 0)] }), loadGLTF }, quality: { shadows: true }, ...more }); await layer.ready; return { layer, sent }; } finally { delete globalThis.location; }
};
const settle = (layer, x) => { const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1e5); cam.position.set(x, 10, 0); return (async () => { for (let i = 0; i < 6; i++) { layer.update(0.1, cam); await new Promise((r) => setTimeout(r, 1)); } })(); };
/** The LODs of a landmark that are on the screen, by their own meshes and in the batches. */
const shown = (it) => {
  const out = new Set();
  it.lods.forEach((o, k) => { if (!o) return; if (it.group.visible && o.visible) o.traverse((m) => { if (m.isMesh && m.visible) out.add(k); }); for (const m of it.joined[k] || []) if (it.batchOf(k).handle(m).on) out.add(k); });
  return [...out];
};

{
  const { layer } = await make(), it = layer.items[0], mid = () => layer.object.children.filter((o) => o.name === 'lm_mid_batch' && o.visible);
  for (const [x, want] of [[100, 0], [1200, 1], [4000, 2], [1200, 1], [100, 0], [4000, 2]]) { await settle(layer, x); assert.deepEqual(shown(it), [want], `${x} m: only LOD${want}`); }
  await settle(layer, 1200);
  assert.deepEqual(it.lods.map((o) => !!o), [true, true, true]); assert.equal(mid().length, 1, 'the pictures of one size: one draw');
  assert.deepEqual(it.lods[1].children.map((o) => [o.material.name, o.visible]).filter(([, v]) => v), [['a1_glass_blend', true]], 'only what cannot join draws itself');
  // the layer of each wall's picture reaches its vertices and the shader
  const b = mid()[0], P = b.geometry.attributes.aLmPbr, at = (k) => [P.getX(k * 24), P.getY(k * 24), P.getZ(k * 24), P.getW(k * 24)];
  assert.deepEqual([0, 1, 2].map((k) => at(k).slice(2)), [[0, -1], [1, -1], [-1, -1]]);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  b.material.onBeforeCompile(sh);
  assert.match(sh.fragmentShader, /vec4 lmMap = texture\(uLmMaps, vec3\(vLmUv, max\(vLmPbr\.z, 0\.0\)\)\);\s*if \(vLmPbr\.z > -0\.5\) diffuseColor \*= lmMap;/);
  assert.match(sh.fragmentShader, /texture\(uLmMaps, vec3\(vLmUv, max\(vLmPbr\.w, 0\.0\)\)\);\s*if \(vLmPbr\.w > -0\.5\) totalEmissiveRadiance \*= lmGlow\.rgb;/);
  assert.match(sh.fragmentShader, /float roughnessFactor = vLmPbr\.x;[^]*float metalnessFactor = vLmPbr\.y;/); assert.doesNotMatch(sh.fragmentShader, /#include <(map|roughnessmap|metalnessmap)_fragment>/);
  assert.match(sh.vertexShader, /vLmPbr = aLmPbr; vLmUv = uv;\s*vLmEmit = aLmEmit\.rgb \* \(aLmEmit\.w > 1\.5 \? uLmWarn : aLmEmit\.w > 0\.5 \? uLmLamp : 1\.0\);/);
  assert.equal(sh.uniforms.uLmMaps.value, b.material.lmPictures); assert.ok(sh.uniforms.uLmMaps.value.isCompressedArrayTexture);
  assert.equal(b.geometry.attributes.aLmEmit.getW(48), 2, 'a warning lamp');
  // warning lamps blink with the others
  const seen = new Set(), cam = new THREE.PerspectiveCamera(); cam.position.set(1200, 10, 0); for (let i = 0; i < 40; i++) { layer.update(0.1, cam); seen.add(sh.uniforms.uLmWarn.value); }
  assert.deepEqual([...seen].sort(), [0.05, 1]);
  // shadows off and on again
  assert.equal(b.receiveShadow, true); layer.setQuality({ shadows: false }); assert.equal(b.receiveShadow, false); layer.setQuality({ shadows: true }); assert.equal(b.receiveShadow, true);
}
{
  const { layer } = await make('?lmmid=0'), it = layer.items[0]; await settle(layer, 1200);
  assert.deepEqual(shown(it), [1]); assert.ok(!layer.object.children.some((o) => o.name === 'lm_mid_batch'), '?lmmid=0: no such batch');
  assert.deepEqual(it.lods[1].children.map((o) => o.material.name).sort(), ['a1_brick', 'a1_glass_blend', 'a1_wall', 'a1_warn_emit']); assert.ok(it.lods[1].children.every((o) => o.visible));
}
{
  // in flight the pictures are on the card before the building shows
  const { layer, sent } = await make('', { playable: true, precompile: async () => {} }), it = layer.items[0], cam = new THREE.PerspectiveCamera(); cam.position.set(1200, 10, 0);
  let first = null; for (let i = 0; i < 200 && !it.lods[1]; i++) { layer.update(0.1, cam); await new Promise((r) => setTimeout(r, 5)); if (sent.length && first === null) first = !!it.lods[1]; }
  assert.equal(first, false); assert.ok(sent.every((t) => t.isCompressedArrayTexture)); assert.ok(it.lods[1]);
}
{
  // no memory for another batch, or no way to read a picture: the building is drawn as before, not lost
  const add = THREE.BatchedMesh.prototype.addGeometry, warn = console.warn; let warned = 0;
  console.warn = () => { warned++; };
  try {
    THREE.BatchedMesh.prototype.addGeometry = function (...a) { if (this.name.startsWith('lm_')) throw new RangeError('no memory'); return add.apply(this, a); };
    const { layer } = await make(), it = layer.items[0]; await settle(layer, 1200);
    assert.ok(it.lods[1] && !it.failed && warned > 0); assert.deepEqual(it.lods[1].children.map((o) => o.material.name).sort(), ['a1_brick', 'a1_glass_blend', 'a1_wall', 'a1_warn_emit']); assert.ok(it.lods[1].children.every((o) => o.visible));
    assert.deepEqual(shown(it), [1]);
  } finally { THREE.BatchedMesh.prototype.addGeometry = add; console.warn = warn; }
  const plain = () => { const t = new THREE.Texture({ width: 64, height: 64 }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; return t; }, was = [globalThis.OffscreenCanvas, globalThis.document];
  try {
    delete globalThis.OffscreenCanvas; delete globalThis.document; assert.equal(createPictures().layer(plain()), -1, 'cannot be read: its own texture');
    globalThis.document = { createElement: () => ({ getContext() { return { canvas: this, drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }; } }) };
    const { createPictures: fresh } = await import('../src/world-sf/landmark-pictures.js?page'); assert.equal(fresh().layer(plain()), 0, 'no OffscreenCanvas: one of the page');
  } finally { [globalThis.OffscreenCanvas, globalThis.document] = was; if (!was[0]) delete globalThis.OffscreenCanvas; if (!was[1]) delete globalThis.document; }
}
console.log('PASS landmark layer: one model at a time, pictures, warning lamps, quality, ?lmmid=0, a model that cannot be merged');
