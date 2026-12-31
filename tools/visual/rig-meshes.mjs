// The aircraft of the game in Node: a GLB of assets/aircraft/<id>/ as a three.js scene with its real triangles (no pictures),
// posed by the game's own rig. For checks that measure the model itself: tools/visual/stores-fit.mjs, tests/weapons-mounts.test.mjs.
// Draco comes from three.js (examples/jsm/libs/draco), so nothing has to be installed.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { readGlb } from '../assets/lib/glb.mjs';

export const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const modelFile = (id, name = id) => path.join(REPO, 'assets/aircraft', id, `${name}.glb`);

let decoder = null;
function draco() {
  if (decoder) return decoder;
  // (the package is an ES module, this file of it a CommonJS script: run as one)
  const file = path.join(REPO, 'node_modules/three/examples/jsm/libs/draco/draco_decoder.js'), module = { exports: {} };
  vm.runInThisContext(`(function (module, exports, require, __filename, __dirname) {${fs.readFileSync(file, 'utf8')}\n})`)(module, module.exports, createRequire(import.meta.url), file, path.dirname(file));
  return decoder = module.exports({});
}

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function accessor(json, bin, i) {
  const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = ARRAYS[a.componentType], n = SIZE[a.type], step = v.byteStride || n * T.BYTES_PER_ELEMENT;
  const out = new T(a.count * n), from = (v.byteOffset || 0) + (a.byteOffset || 0);
  for (let k = 0; k < a.count; k++) out.set(new T(bin.buffer.slice(bin.byteOffset + from + k * step, bin.byteOffset + from + k * step + n * T.BYTES_PER_ELEMENT)), k * n);
  return out;
}

async function geometry(json, bin, p) {
  const g = new THREE.BufferGeometry(), ext = p.extensions?.KHR_draco_mesh_compression;
  if (!ext) {
    g.setAttribute('position', new THREE.BufferAttribute(accessor(json, bin, p.attributes.POSITION), 3));
    if (p.indices != null) g.setIndex(new THREE.BufferAttribute(accessor(json, bin, p.indices), 1));
    return g;
  }
  const D = await draco(), view = json.bufferViews[ext.bufferView], bytes = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const buffer = new D.DecoderBuffer(), dec = new D.Decoder(), mesh = new D.Mesh(), values = new D.DracoFloat32Array(), tri = new D.DracoInt32Array();
  buffer.Init(new Int8Array(bytes), bytes.length);
  if (!dec.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error('Draco decode failed');
  dec.GetAttributeFloatForAllPoints(mesh, dec.GetAttributeByUniqueId(mesh, ext.attributes.POSITION), values);
  const at = new Float32Array(mesh.num_points() * 3), index = new Uint32Array(mesh.num_faces() * 3);
  for (let i = 0; i < at.length; i++) at[i] = values.GetValue(i);
  for (let f = 0; f < index.length; f += 3) { dec.GetFaceFromMesh(mesh, f / 3, tri); for (let k = 0; k < 3; k++) index[f + k] = tri.GetValue(k); }
  for (const o of [values, tri, mesh, buffer, dec]) D.destroy(o);
  return g.setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(new THREE.BufferAttribute(index, 1));
}

/** The scene of a GLB as GLTFLoader builds it: nodes by name, extras in userData, a node of several materials a group of meshes. */
export async function readScene(file) {
  const { json, bin } = readGlb(fs.readFileSync(file)), scene = new THREE.Group(), cache = new Map();
  const materials = (json.materials ?? []).map((m) => new THREE.MeshStandardMaterial({ name: m.name, transparent: m.alphaMode === 'BLEND' }));
  const geometryOf = async (mesh, k) => { const key = `${mesh}:${k}`; if (!cache.has(key)) cache.set(key, await geometry(json, bin, json.meshes[mesh].primitives[k])); return cache.get(key); };
  const nodes = [];
  for (const n of json.nodes) {
    const list = [];
    if (n.mesh != null) for (const [k, p] of json.meshes[n.mesh].primitives.entries()) list.push(new THREE.Mesh(await geometryOf(n.mesh, k), materials[p.material] ?? new THREE.MeshStandardMaterial()));
    const o = list.length === 1 ? list[0] : new THREE.Group();
    if (list.length > 1) for (const [k, m] of list.entries()) { m.name = k ? `${n.name}_${k}` : n.name; o.add(m); }
    o.name = n.name ?? '';
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    o.userData = n.extras ?? {};
    nodes.push(o);
  }
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => nodes[i].add(nodes[c])));
  for (const i of json.scenes[json.scene ?? 0].nodes) scene.add(nodes[i]);
  scene.updateMatrixWorld(true);
  return scene;
}

// the F-4's rig joins its flaps, slats and doors into one draw and leaves their own meshes empty (../../src/aircraft/cockpit-parts.js)
const built = new WeakMap();
/** A mesh's triangles, also when its rig has emptied it. */
export const shapeOf = (o) => (o.geometry.attributes.position ? o.geometry : built.get(o)) ?? null;

/** The game's rig on the full model; null when the asset is not here. */
export async function readRig(id) {
  const file = modelFile(id);
  if (!fs.existsSync(file)) return null;
  // the rigs paint a glow sprite on a canvas
  const ink = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink }), createElementNS: () => ({ style: {} }) };
  const [{ createRig }, { default: spec }] = await Promise.all([import(`../../src/aircraft/${id}/model.js`), import(`../../src/aircraft/${id}/spec.js`)]);
  const scene = await readScene(file);
  scene.traverse((o) => { if (o.isMesh) built.set(o, o.geometry); });
  return { rig: createRig(scene), spec };
}

/** What the rig needs to stand still; gear, flaps ... on top. */
export const still = (v = {}) => ({ time: 0, airspeed: 0, mach: 0, onGround: true, aoa: 0, aileron: 0, elevator: 0, rudder: 0, flaps: 0, slats: 0, spoilers: 0, speedbrake: 0, gear: 1,
  gearCompression: [.35, .35, .35], wheelSpeed: 0, steer: 0, canopy: 0, engines: [{ n1: 0, throttle: 0, afterburner: 0 }, { n1: 0, throttle: 0, afterburner: 0 }], tvc: { pitch: 0, yaw: 0 }, lights: {}, ...v });

/** Pose the rig and let what moves by itself (slats, struts) come to rest. */
export function pose(rig, v) {
  for (let k = 0; k < 60; k++) rig.update(.1, still(v));
  rig.object.updateMatrixWorld(true);
}
