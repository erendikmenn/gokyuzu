import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { readGlb, writeGlb } from '../tools/assets/lib/glb.mjs';
import { detailGlb, Part } from '../tools/geo/airport-detail.mjs';

const tools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
const ready = ['draco3dgltf', '@gltf-transform/core', '@gltf-transform/extensions'].every(m => {
  try { tools.resolve(m); return true; } catch { return false; }
});
const draco = 'KHR_draco_mesh_compression';
const marker = Buffer.from('sentinel');
function base(materials) {
  return writeGlb({
    asset: { version: '2.0', extras: { gokyuzuKtx2: { src: 'source' } } },
    extensionsRequired: [draco], extensionsUsed: [draco],
    buffers: [{ byteLength: marker.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: marker.length }],
    materials: materials.map(name => ({ name })), accessors: [], meshes: [],
    nodes: [{ name: 'hall', translation: [4, 5, 6] }, { name: 'annex' }],
    scenes: [{ nodes: [0, 1] }], scene: 0,
  }, marker);
}
function windows({ add }) {
  const bay = new Part('bay');
  bay.box('white', [0, 2, 0], [3, 4, .5], Math.PI/2);
  bay.beam('red', [0, 3, 0], [1, 5, -2], .1);
  bay.quad('lamp', [0, 1, 1], [2, 1, 1], [2, 3, 1], [0, 3, 1]);
  add('hall', bay);
  add('annex', bay, { offset: [1, 0, 0], yaw: Math.PI/2, scale: [2, 1, 1] });
}

test('A new airport layer preserves geometry, materials, texture stamp and the other layer', { skip: !ready }, async () => {
  const source = base(['glass_cab', 'ist_atlas']);
  const first = await detailGlb(source, {}, 'author1', windows);
  const other = await detailGlb(first.data, {}, 'author2', windows);
  const again = await detailGlb(other.data, {}, 'author1', windows);
  assert.equal(again.changed, false);
  assert.deepEqual(again.data, other.data);
  const a = readGlb(first.data), b = readGlb(other.data);
  assert.deepEqual(b.json.asset.extras.gokyuzuKtx2, { src: 'source' });
  assert.deepEqual(b.json.materials, a.json.materials);
  assert.deepEqual(b.json.scenes, a.json.scenes);
  assert.deepEqual(b.json.nodes[0].translation, [4, 5, 6]);
  assert.deepEqual(b.json.nodes[0].children, [2, 4]);
  assert.deepEqual(b.json.meshes[0], a.json.meshes[0]);
  assert.deepEqual(a.bin.subarray(0, marker.length), marker);
  assert.deepEqual(b.bin.subarray(0, a.json.buffers[0].byteLength), a.bin.subarray(0, a.json.buffers[0].byteLength));
  assert.equal(first.stats.triangles, 52);
  assert.equal(first.stats.parts, 1);
  assert.equal(first.stats.placements, 2);
  const io = new (tools('@gltf-transform/core').NodeIO)()
    .registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await tools('draco3dgltf').createDecoderModule() });
  const doc = await io.readBinary(other.data);
  const [panels, lights] = doc.getRoot().listMeshes()[0].listPrimitives();
  assert.equal(panels.getMaterial().getName(), 'ist_atlas');
  assert.equal(lights.getMaterial().getName(), 'glass_cab');
  assert.equal(panels.getIndices().getCount(), 72);
  const uv = panels.getAttribute('TEXCOORD_0');
  assert.ok(Math.abs(uv.getMin([])[0]-.5/16) < .001);
  assert.ok(Math.abs(uv.getMax([])[0]-6.5/16) < .001);
  assert.ok(Math.abs(uv.getMax([])[1]-.5/8) < .001);
});

test('Material aliases resolve by name and invalid changes fail before writing', { skip: !ready }, async () => {
  const source = base(['paint_red', 'glass_cab', 'metal_white']);
  const first = await detailGlb(source, {}, 'windows', windows);
  const { json } = readGlb(first.data);
  assert.deepEqual(json.meshes[0].primitives.map(p => p.material), [2, 0, 1]);
  const beam = new Part('lintel').beam('white', [0, 1, 0], [2, 1, 0], .2);
  await assert.rejects(detailGlb(first.data, {}, 'windows', ({ add }) => add('hall', beam)), /already present/);
  await assert.rejects(detailGlb(first.data, {}, 'other', ({ add }) => add('missing', beam)), /anchor missing/);
  await assert.rejects(detailGlb(base(['glass_cab']), {}, 'windows', windows), /Unknown airport material/);
  assert.throws(() => new Part('bad').box('white', [0, 0, 0], [1, 0, 1]), /dimensions/);
});
