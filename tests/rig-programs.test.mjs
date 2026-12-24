// The programs an aircraft asks for behind the loading screen. Its parts are drawn by a batch (src/core/rig-draw-batch.js), so the program each would
// need by itself is not linked, only that of the batch; but one that may leave the batch later (a lamp that is lit, nozzle flaps) has its own ready:
// linking it in flight would hold a frame up by a tenth of a second on a slow laptop. three's own code says which program a mesh gets.
//   node tests/rig-programs.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { have, visual } from './real-rigs.mjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { batchRigParts } from '../src/core/rig-draw-batch.js';
import { compileSeen } from '../src/core/shadow-programs.js';

const NONE = Object.fromEntries(['sun', 'directional', 'point', 'spot', 'spotLightMap', 'rectArea', 'hemi', 'sunShadowMap', 'directionalShadowMap', 'pointShadowMap', 'spotShadowMap'].map((k) => [k, []]));
const lights = { ...NONE, numSpotLightShadowsWithMaps: 0, numLightProbes: 0 }, scene = new THREE.Scene();
const three = WebGLPrograms({ getRenderTarget: () => null, state: { buffers: { depth: { getReversed: () => false } } }, outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping, shadowMap: { enabled: false, type: 0 } },
  { get: () => null }, { has: () => false }, { precision: 'highp', getMaxPrecision: (p) => p, logarithmicDepthBuffer: false }, {}, { numPlanes: 0, numIntersection: 0 });
const keys = (o) => [].concat(o.material).map((m) => three.getProgramCacheKey(three.getParameters(m, lights, [], scene, o, [])));
/** What renderer.compile() would link for all below `root`. */
const linked = (root) => { const all = new Set(); root.traverse((o) => { if ((o.isMesh || o.isSprite) && o.material) for (const k of keys(o)) all.add(k); }); return all; };
/** ... and what the game lets it link. */
const ahead = (root) => compileSeen(null, root, null, scene, linked);
const make = () => ({ extensions: { has: () => true }, info: { render: { frame: 0 } }, shadowMap: { enabled: true, render(f) { f(); } } });
const wide = new THREE.Frustum(); for (const p of wide.planes) p.setComponents(0, 1, 0, 1e9);

{
  const root = new THREE.Group(), map = new THREE.Texture(), add = (mat, set = {}) => { const o = Object.assign(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat), set); root.add(o); return o; };
  const skin = new THREE.MeshStandardMaterial({ map }), strut = new THREE.MeshStandardMaterial({ color: 0x808080 }), lamp = new THREE.MeshStandardMaterial({ emissive: 0xff2010, emissiveIntensity: 0, side: THREE.DoubleSide });
  const skins = [0, 1, 2].map(() => add(skin)), struts = [0, 1, 2].map(() => add(strut)), lamps = [0, 1, 2].map(() => add(lamp)), flap = add(strut); flap.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const [plain] = keys(struts[0]), [own] = keys(skins[0]), [lit] = keys(lamps[0]), old = linked(root); assert.equal(old.size, 3);
  const got = batchRigParts(root, make(), ''); assert.deepEqual(got.map((b) => b.instanceCount), [3, 3, 3], 'a part whose vertices are written anew stays out');
  const all = linked(root); assert.equal(all.size, 6, 'each kind twice: by itself and in a batch');
  const mats = root.children.map((o) => o.material), now = ahead(root);
  assert.deepEqual(root.children.map((o) => o.material), mats, 'every part has its material back');
  assert.ok(!now.has(own), 'no program for a skin that only the batch draws'); assert.ok(now.has(plain), 'the flap draws itself'); assert.ok(now.has(lit), 'a lamp that may be lit has its program'); assert.equal(now.size, 5);
  for (const b of got) assert.ok(keys(b).every((k) => now.has(k)), "the batches' own are there");
  flap.removeFromParent(); assert.ok(!ahead(root).has(plain));
  struts[1].geometry.attributes.position.needsUpdate = true; assert.ok(ahead(root).has(plain), 'one that has left the batch is linked');
  assert.throws(() => compileSeen(null, root, null, scene, () => { throw new Error('x'); }), /x/); assert.deepEqual(root.children.map((o) => o.material), mats.filter((_, k) => k !== 9), 'also when that fails');
  for (const b of got) b.dispose(); assert.ok(ahead(root).has(own), 'the batches are gone: the parts draw themselves');
  { const cabin = new THREE.Group(), paint = [0.2, 0.5, 0.8].map((roughness) => new THREE.MeshStandardMaterial({ roughness })); for (const m of paint) cabin.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m));
    assert.equal(batchRigParts(cabin, make(), '').length, 1); assert.ok(!ahead(cabin).has(plain)); paint[1].color.set(0x203040); assert.ok(ahead(cabin).has(plain), 'one with another colour now draws itself'); paint[1].color.set(0xffffff); assert.ok(!ahead(cabin).has(plain)); }
  const again = new THREE.Group(); for (const x of [0, 1, 2]) again.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(x, 0, 0), skin)); assert.equal(batchRigParts(again, make(), '?acbatch=all').length, 1); assert.deepEqual(ahead(again), linked(again), '?acbatch=all: as before');
}
console.log('ok   what only a batch draws is not linked by itself');

let io = null;
try { const need = createRequire(new URL('../tools/assets/package.json', import.meta.url)), { NodeIO } = need('@gltf-transform/core'), { ALL_EXTENSIONS } = need('@gltf-transform/extensions'); io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await need('draco3dgltf').createDecoderModule() }); } catch { /* not installed */ }
async function model(id) {
  const doc = await io.read(fileURLToPath(new URL(`../assets/aircraft/${id}/${id}.glb`, import.meta.url))); doc.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'KHR_draco_mesh_compression')?.dispose();
  const b = await io.writeBinary(doc), loader = new GLTFLoader(); loader.register((p) => { const get = p.getDependency.bind(p); p.getDependency = (kind, i) => (kind === 'texture' ? Promise.resolve(new THREE.Texture({ width: 4, height: 4 })) : get(kind, i)); return { name: 'stand-in-pictures' }; });
  return (await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene;
}
const on = { nav: true, strobe: true, beacon: true, landing: true, taxi: true }, eng = (o) => { const e = { n1: 1, throttle: 1, afterburner: 0, nozzle: 0.5, reverser: 0, ...o }; return [e, e]; };
const FLIGHT = [{}, { lights: on }, { throttle: 1, wheelSpeed: 60, ias: 70, airspeed: 70, flaps: 1, slats: 1, elevator: 1, steer: 1, lights: on, engines: eng({ afterburner: 1, nozzle: 1 }) },
  { onGround: false, gear: 0, gearCompression: [0, 0, 0], ias: 200, airspeed: 200, mach: 0.7, aileron: 1, rudder: -1, aoa: 0.2, tvc: { pitch: 0.3, yaw: 0.2 }, rotor: { rpm: 1, collective: 1, cyclicX: 1, cyclicY: 1, pedal: 1 } },
  { flaps: 1, spoilers: 1, speedbrake: 1, wheelSpeed: 50, ias: 60, airspeed: 60, lights: on, engines: eng({ reverser: 1 }) }, { canopy: 1 }];
for (const id of ['f16', 'a320neo', 'b737', 'f22', 'f35', 'f4', 'kaan', 'nf5', 'uh60']) {
  if (!io || !have(id)) continue;
  const rig = (await import(`../src/aircraft/${id}/model.js`)).createRig(await model(id)), root = rig.object, gl = make(), before = linked(root).size;
  const batches = batchRigParts(root, gl, ''), all = linked(root).size; root.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });   // (main.js setupShadows)
  const now = ahead(root), missing = new Set(); let drawn = 0;
  for (const view of ['chase', 'cockpit']) { rig.setView?.(view); for (const s of FLIGHT) for (let k = 0; k < 30; k++) {
    rig.update(0.2, visual({ time: k * 0.2, ...s })); root.updateMatrixWorld(); gl.info.render.frame++;
    root.traverseVisible((o) => { if (!o.isMesh || !o.layers.mask || !Object.hasOwn(o, 'intersectsFrustum') || !o.intersectsFrustum(wide)) return; drawn++; for (const key of keys(o)) if (!now.has(key)) missing.add(`${o.name} (${o.material.name})`); });
  } }
  assert.ok(drawn && batches.length); assert.deepEqual([...missing], [], `${id}: nothing is drawn with a program that was not linked`); assert.ok(now.size < all, id);
  console.log(`ok   ${id}: ${now.size} programs of its own (${all} with those that only a part by itself would use, ${before} without batches)`);
}
console.log('PASS programs of an aircraft: only what is drawn is linked, and all of it before the flight');
