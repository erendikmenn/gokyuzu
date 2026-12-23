// Integration check against the five pre-layer building GLBs and JSON files.
// node tests/tr-hangar-assets.mjs <private checkout with assets/>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readGlb } from '../tools/assets/lib/glb.mjs';
import { detailGlb, Part } from '../tools/geo/airport-detail.mjs';
import { build, hangarLayer } from '../tools/geo/tr/hangars/build.mjs';
import { AIRPORTS, planHangars } from '../tools/geo/tr/hangars/plan.mjs';

const tools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
const validator = tools('gltf-validator');
const { GLB_BUFFER, NodeIO } = tools('@gltf-transform/core');
const { ALL_EXTENSIONS } = tools('@gltf-transform/extensions');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await tools('draco3dgltf').createDecoderModule(),
});
const input = process.argv[2];
assert.ok(input, 'provide the directory containing the base assets/');
const work = mkdtempSync(join(tmpdir(), 'gokyuzu-hangar-'));
const read = (root, path) => readFileSync(join(root, path));

async function checkLayer(source, updated, meta, stats, file) {
  const { json: a, bin: original } = readGlb(source);
  const { json: b, bin } = readGlb(updated);
  assert.deepEqual(bin.subarray(0, a.buffers[0].byteLength), original.subarray(0, a.buffers[0].byteLength));
  for (const key of ['scenes', 'materials', 'textures', 'images', 'samplers', 'extensionsRequired'])
    assert.deepEqual(b[key], a[key], key);
  for (const key of ['meshes', 'accessors', 'bufferViews'])
    assert.deepEqual(b[key].slice(0, a[key].length), a[key], key);
  const plans = planHangars(meta);
  const chosen = new Set(plans.map(p => p.anchor));
  assert.equal(chosen.size, plans.length);
  for (const [i, node] of a.nodes.entries()) {
    if (!chosen.has(node.name)) {
      assert.deepEqual(b.nodes[i], node);
      continue;
    }
    const children = b.nodes[i].children;
    const addition = children.at(-1);
    assert.ok(addition >= a.nodes.length);
    assert.ok(b.nodes[addition].name.startsWith('hangars_'));
    assert.deepEqual(b.nodes[i], { ...node, children: [...(node.children || []), addition] });
  }
  assert.equal(b.nodes.length - a.nodes.length, chosen.size);
  const used = new Set(a.meshes.flatMap(m => m.primitives.map(p => p.material)));
  const added = b.meshes.slice(a.meshes.length).flatMap(m => m.primitives);
  assert.ok(added.length > 0);
  assert.ok(added.every(p => used.has(p.material)), 'no new material passes');
  assert.equal(b.asset.extras.gokyuzuAirportDetail.hangars.signature, stats.signature);
  const resources = { [GLB_BUFFER]: new Uint8Array(bin) };
  for (const { uri } of b.images || []) {
    if (!uri) continue;
    assert.match(uri, /^shared\/[\w.-]+\.ktx2$/);
    resources[uri] = new Uint8Array(read(input, join(dirname(file), uri)));
  }
  const { issues } = await validator.validateBytes(new Uint8Array(updated), {
    externalResourceFunction: async uri => resources[uri],
  });
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.filter(m => !m.severity).slice(0, 3)));
  const decoded = (await io.readJSON({ json: b, resources })).getRoot();
  let triangles = 0;
  for (const mesh of decoded.listMeshes().slice(a.meshes.length)) {
    for (const p of mesh.listPrimitives()) {
      const positions = p.getAttribute('POSITION'), normals = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0');
      assert.equal(positions.getCount(), normals.getCount());
      assert.equal(positions.getCount(), uv.getCount());
      for (const attribute of [positions, normals, uv]) assert.ok(attribute.getArray().every(Number.isFinite));
      assert.ok(p.getIndices().getArray().every(i => i < positions.getCount()));
      triangles += p.getIndices().getCount() / 3;
    }
  }
  assert.equal(triangles, stats.triangles);
  return { hangars: plans.filter(b => !b.cargo).length, cargo: plans.filter(b => b.cargo).length, triangles };
}

try {
  for (const id of AIRPORTS) {
    const base = 'assets/' + (id === 'ltac' || id === 'ltbj' ? 'tr' : 'ist') + '/airports/' + id;
    for (const suffix of ['.json', '_buildings.glb']) {
      const path = base + suffix;
      mkdirSync(dirname(join(work, path)), { recursive: true });
      copyFileSync(join(input, path), join(work, path));
    }
  }
  const dry = await build({ root: work, dryRun: true });
  assert.ok(Object.values(dry).every(r => r.changed));
  // A new fictional field in the optional manifest must never be visited
  // or require a building asset. There is deliberately no sixth GLB here.
  const manifest = 'assets/tr/airports/manifest.json';
  const synthetic = JSON.stringify({ airports: [...AIRPORTS, 'cigli-fictional'],
    buildings: { 'cigli-fictional': 'absent.glb' } });
  writeFileSync(join(work, manifest), synthetic);
  assert.deepEqual(await build({ root: work, dryRun: true }), dry);
  await assert.rejects(build({ root: work, airports: ['cigli-fictional'] }), /Unsupported civil airport/);
  const bad = structuredClone(dry);
  bad[AIRPORTS.at(-1)].sourceSha = 'not the expected building file';
  await assert.rejects(build({ root: work, expected: bad }), /SHA-256/);
  const results = await build({ root: work, expected: dry });
  assert.equal(read(work, manifest).toString(), synthetic);
  let hangars = 0, cargo = 0, triangles = 0;
  for (const [icao, result] of Object.entries(results)) {
    const source = read(input, result.file), output = read(work, result.file);
    const meta = JSON.parse(read(input, result.file.replace('_buildings.glb', '.json')));
    const stats = await checkLayer(source, output, meta, result, result.file);
    hangars += stats.hangars;
    cargo += stats.cargo;
    triangles += stats.triangles;
    console.log('PASS', icao, stats);
  }
  assert.equal(hangars, 64);
  assert.equal(cargo, 3);
  assert.ok(triangles <= 34000);
  const repeated = await build({ root: work, expected: results });
  for (const [id, r] of Object.entries(repeated)) {
    assert.equal(r.changed, false);
    assert.equal(r.outputSha, results[id].outputSha);
  }
  // Compose after a distinct prior layer, including a child on one of our
  // anchors. The new record must leave both the old mesh and signature intact.
  const file = results.ltac.file;
  const meta = JSON.parse(read(input, file.replace('_buildings.glb', '.json')));
  const prior = await detailGlb(read(input, file), meta, 'fixture', ({ add }) => {
    const part = new Part('sample');
    part.box('grey', [0, 0, 0], [1, 1, 1]);
    add(planHangars(meta)[0].anchor, part);
  });
  const combined = await detailGlb(prior.data, meta, 'hangars', hangarLayer);
  await checkLayer(prior.data, combined.data, meta, combined.stats, file);
  assert.deepEqual(readGlb(combined.data).json.asset.extras.gokyuzuAirportDetail.fixture, prior.stats);
  console.log('PASS repeated build, independent layer, SHA preflight and unrelated manifest entry');
} finally {
  rmSync(work, { recursive: true, force: true });
}
