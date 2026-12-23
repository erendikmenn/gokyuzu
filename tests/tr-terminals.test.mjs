import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readGlb } from '../tools/assets/lib/glb.mjs';
import { detailGlb } from '../tools/geo/airport-detail.mjs';
import { airports, terminalLayer } from '../tools/geo/tr/terminal/build.mjs';
import { bridges } from '../tools/geo/tr/terminal/bridges.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
const ready = ['@gltf-transform/core', '@gltf-transform/extensions', 'draco3dgltf', 'gltf-validator'].every(m => {
  try { tools.resolve(m); return true; } catch { return false; }
});

test('The terminal selection stays limited to the five commercial airport models', () => {
  assert.deepEqual(airports, ['ltfm', 'ltfj', 'ltba', 'ltac', 'ltbj']);
  assert.throws(() => terminalLayer({ meta: { icao: 'OTHER' } }), /Unsupported/);
});

test('Fixed bridge collars meet the existing rotunda despite a change of apron elevation', () => {
  const meta = { jetbridges: [
    { c: [[5, 4], [25, 7]], fixed: true },
    { c: [[25, 7], [47, 8]], occ: false },
  ] };
  const placements = [];
  bridges({ meta, add: (name, part, transform) => placements.push({ name, part, transform }) });
  const link = placements.find(p => p.part.name === 'connection');
  assert.equal(link.name, 'jetbridge_0');
  assert.deepEqual(link.transform.offset, [20, 0, 3]);
  const y = link.part.faces.flatMap(f => f.points.map(p => p[1]));
  assert.ok(Math.min(...y) < 7.8-5.56 && Math.max(...y) > 7.4);
  assert.deepEqual(placements.find(p => p.part.name === 'rotunda').transform.offset, [0, 0, 0]);
  assert.equal(placements.filter(p => p.name === 'jetbridge_1').length, 2);
});

for (const id of airports) {
  const region = ['ltac', 'ltbj'].includes(id) ? 'tr' : 'ist';
  const base = resolve(root, 'assets', region, 'airports', id);
  const file = base+'_buildings.glb';
  test(id.toUpperCase()+' preserves the base data and decodes its terminal layer',
    { skip: !ready || !existsSync(file) }, async () => {
      const original = readFileSync(file), before = readGlb(original);
      const meta = JSON.parse(readFileSync(base+'.json')), survey = structuredClone(meta);
      const { data, stats } = await detailGlb(original, meta, 'terminals', terminalLayer);
      const again = await detailGlb(data, meta, 'terminals', terminalLayer);
      assert.deepEqual(survey, meta);
      assert.equal(again.changed, false);
      assert.ok(again.data.equals(data));
      const { json, bin } = readGlb(data);
      assert.deepEqual(json.asset.extras.gokyuzuKtx2, before.json.asset.extras.gokyuzuKtx2);
      assert.deepEqual(json.scenes, before.json.scenes);
      for (const key of ['images', 'textures', 'samplers', 'extensionsUsed', 'extensionsRequired'])
        assert.deepEqual(json[key], before.json[key]);
      for (const key of ['materials', 'meshes', 'accessors', 'bufferViews'])
        assert.deepEqual(json[key].slice(0, before.json[key].length), before.json[key]);
      const len = before.json.buffers[0].byteLength;
      assert.ok(bin.subarray(0, len).equals(before.bin.subarray(0, len)));
      assert.ok(data.length-original.length < 145000);
      assert.ok(json.materials.length-before.json.materials.length <= Number(id === 'ltfj'));
      const roots = json.scenes[json.scene || 0].nodes.map(i => json.nodes[i]);
      const children = [];
      for (const node of roots) {
        const parts = (node.children || []).map(i => json.nodes[i]).filter(n => n.name.startsWith('terminals_'));
        if (parts.length) assert.match(node.name, /^(terminal_|jetbridge_)/);
        children.push(...parts);
      }
      assert.equal(children.length, stats.placements);
      const count = part => children.filter(n => json.meshes[n.mesh].name === 'terminals_'+part).length;
      assert.equal(count('connection'), meta.jetbridges.filter(j => j.fixed).length);
      assert.equal(count('rotunda'), meta.jetbridges.filter(j => !j.fixed).length);
      assert.ok(stats.triangles < (id === 'ltfm' ? 23000 : 16500));
      const report = await tools('gltf-validator').validateBytes(data, {
        maxIssues: 1500, externalResourceFunction: async uri => {
          assert.match(uri, /^shared\/[\w.-]+\.ktx2$/);
          return readFileSync(resolve(dirname(file), uri));
        },
      });
      assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues.messages.filter(m => !m.severity).slice(0, 3)));

      const { NodeIO, GLB_BUFFER } = tools('@gltf-transform/core');
      const io = new NodeIO().registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
        .registerDependencies({ 'draco3d.decoder': await tools('draco3dgltf').createDecoderModule() });
      const { resources } = await io.readAsJSON(file);
      resources[GLB_BUFFER] = bin;
      const doc = await io.readJSON({ json, resources });
      const parts = doc.getRoot().listNodes().filter(n => n.getName().startsWith('terminals_'));
      assert.equal(parts.length, stats.placements);
      const counts = new Map();
      for (const mesh of new Set(parts.map(n => n.getMesh()))) {
        let triangles = 0;
        for (const p of mesh.listPrimitives()) {
          assert.equal(p.getMaterial().getAlphaMode(), 'OPAQUE');
          for (const attr of ['POSITION', 'NORMAL', 'TEXCOORD_0'])
            assert.ok(p.getAttribute(attr).getArray().every(Number.isFinite));
          const xyz = p.getAttribute('POSITION'), indices = p.getIndices().getArray();
          for (let i = 0; i < indices.length; i += 3) {
            const [x, y, z] = xyz.getElement(indices[i], []);
            const [a, b, c] = xyz.getElement(indices[i+1], []);
            const [u, v, w] = xyz.getElement(indices[i+2], []);
            const area2 = Math.hypot((b-y)*(w-z)-(c-z)*(v-y), (c-z)*(u-x)-(a-x)*(w-z), (a-x)*(v-y)-(b-y)*(u-x));
            assert.ok(area2 > 1e-7, mesh.getName()+' zero-area triangle after decompression');
          }
          triangles += indices.length/3;
        }
        counts.set(mesh, triangles);
      }
      assert.equal(parts.reduce((n, p) => n+counts.get(p.getMesh()), 0), stats.triangles);
      if (id === 'ltfm') {
        const piers = parts.filter(n => /^terminals_w128253712[678]$/.test(n.getMesh().getName()));
        assert.equal(piers.length, 3);
        const panels = piers.flatMap(p => p.getMesh().listPrimitives()).filter(p => p.getMaterial().getName() === 'fac_glass');
        // One distant existing stand starts 57 m away from the nearest pier.
        assert.equal(panels.reduce((n, p) => n+p.getIndices().getCount()/6, 0), 56);
      }
    });
}
