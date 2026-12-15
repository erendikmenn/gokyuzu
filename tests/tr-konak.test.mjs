import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';

const path = name => fileURLToPath(new URL('../'+name, import.meta.url));
const metadata = path('assets/tr/landmarks/saat_kulesi.json');
const haveAssets = existsSync(metadata);
const tools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
const installed = p => {
  try { tools.resolve(p); return true; } catch { return false; }
};
const gltf = installed('@gltf-transform/core') && installed('@gltf-transform/extensions');
const canRead = gltf && installed('draco3dgltf');

test('Konak’s four porches, lighting and progressively lighter models', { skip: !haveAssets }, () => {
  const site = JSON.parse(readFileSync(metadata));
  const porches = site.collision.filter(c => c.n.endsWith('sebil'));
  assert.equal(porches.length, 4);
  for (const c of porches) assert.ok(Math.abs(Math.hypot(c.c[0], c.c[2])-4.025) < .01);
  assert.ok(site.lights.length >= 12);
  assert.ok(site.clear.some(ring => ring.length >= 6));
  assert.ok(site.lights.length < 90, 'trunk lights should share the texture');
  assert.ok(site.lods[0].dist < 800);
  for (let i = 0; i < 3; i++) {
    const b = readFileSync(path(site.lods[i].url));
    const h = JSON.parse(b.subarray(20, 20+b.readUInt32LE(12)));
    const tris = h.meshes.flatMap(m => m.primitives).reduce((n, p) => n+h.accessors[p.indices].count/3, 0);
    assert.equal(tris, site.tris[i]);
    assert.ok(tris < [60000, 15000, 2000][i], 'budget for clock, plaza and adjoining buildings at LOD '+i);
    assert.ok(b.length < [1650000, 440000, 64000][i], 'transferred size of LOD '+i);
    if (i === 2) assert.equal(h.images?.length || 0, 0);
    if (i === 0) {
      assert.ok(h.images.some(t => t.name.includes('face') && t.mimeType === 'image/ktx2'));
      assert.ok(h.materials.find(m => m.name.includes('lattice'))?.normalTexture);
      assert.ok(h.materials.find(m => m.name.includes('ceramic'))?.emissiveTexture);
    }
  }
});

test('Yalı Camii and Government House replace the older building and obstacle footprints', { skip: !haveAssets }, () => {
  const site = JSON.parse(readFileSync(metadata));
  const mosque = site.collision.find(c => c.n.endsWith('Yalı Camii'));
  assert.ok(mosque.g && mosque.r > 4.8 && mosque.r < 5.5);
  assert.ok(Math.hypot(mosque.a[0]-52.33, mosque.a[2]+19.79) < .25);
  const minaret = site.collision.filter(c => c.n.endsWith('minaresi'));
  assert.ok(minaret.some(c => c.b[1] > 21 && c.r < .5));
  const house = site.collision.filter(c => c.n.endsWith('Hükümet Konağı'));
  assert.ok(house.some(c => c.t === 'box' && c.c[0] > 80 && c.h[0] > 20));

  // OBS1 uses absolute anchors. Catch an old generic roof, dome or minaret
  // left in the same district even when the detailed landmark loads first.
  const obstacles = gunzipSync(readFileSync(path('assets/tr/city/obst/-155_291.bin.gz')));
  assert.equal(obstacles.subarray(0, 4).toString(), 'OBS1');
  const n = obstacles.readUInt32LE(12);
  assert.ok(n > 100);
  for (let i = 0; i < n; i++) {
    const x = obstacles.readFloatLE(24+i*12) - site.origin.x;
    const z = obstacles.readFloatLE(28+i*12) - site.origin.z;
    assert.ok(Math.hypot(x-52.33, z+19.79) > 10, 'old mosque obstacle');
    assert.ok(Math.hypot(x-101.41, z-30.41) > 8, 'old government building obstacle');
  }
});

// Count disconnected solids after welding the texel and normal splits. This checks
// the exported meshes, including the repeated elements that share a draw call.
function components(part) {
  const p = part.getAttribute('POSITION'), indices = part.getIndices().getArray();
  const weld = new Map(), links = [];
  const vertex = [];
  for (let j = 0; j < p.getCount(); j++) {
    const [x, y, z] = p.getElement(j, []);
    const key = [x, y, z].map(v => Math.round(v*1000)).join('/');
    if (!weld.has(key)) { weld.set(key, links.length); links.push(links.length); }
    vertex.push(weld.get(key));
  }
  const root = k => {
    while (links[k] !== k) { links[k] = links[links[k]]; k = links[k]; }
    return k;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const start = root(vertex[indices[i]]);
    links[root(vertex[indices[i+1]])] = start;
    links[root(vertex[indices[i+2]])] = start;
  }
  const groups = new Map();
  for (let j = 0; j < p.getCount(); j++) {
    const id = root(vertex[j]);
    if (!groups.has(id)) groups.set(id, { bottom: Infinity, top: -Infinity });
    const item = groups.get(id), y = p.getElement(j, [])[1];
    item.bottom = Math.min(item.bottom, y);
    item.top = Math.max(item.top, y);
  }
  return [...groups.values()];
}

test('Konak detail survives Draco compression and vertex shading', { skip: !haveAssets || !canRead }, async () => {
  const io = new (tools('@gltf-transform/core').NodeIO)()
    .registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await tools('draco3dgltf').createDecoderModule() });
  const doc = await io.read(path('assets/tr/landmarks/saat_kulesi.glb'));
  const part = key => doc.getRoot().listMeshes().find(m => m.getName() === 'saat_kulesi_'+key).listPrimitives()[0];
  const count = (key, min, max) => components(part(key)).filter(c => c.bottom >= min && c.top <= max).length;
  assert.equal(count('dial', 18, 21), 4);
  assert.equal(count('rose', 6, 9), 20);
  assert.equal(count('jade', 6, 9), 20);
  assert.equal(count('jade', 20, 23), 12);
  assert.equal(count('water', 1, 1.5), 12);
  assert.equal(count('water', 2.6, 3), 4);
  assert.equal(count('palm', 0, 12), 2, 'illuminated palms either side of the clock');
  assert.equal(count('flag', 20, 24), 2, 'two flags outside the arcade');
  assert.ok(count('ceramic', 1, 7) >= 7, 'ornamental tiles around seven windows');
  assert.ok(part('frond').getAttribute('POSITION').getCount() > 500);
  const shades = part('trim').getAttribute('COLOR_0');
  assert.ok(shades.getMin([])[0] < .58*shades.getMax([])[0], 'ambient visibility lost');
  const tip = part('bronze').getAttribute('POSITION').getMax([])[1];
  assert.ok(Math.abs(tip-25) < .075, 'finial height');
});

test('Konak wharf and moored ferry keep separate obstacle heights on either side of the tile boundary',
  { skip: !haveAssets }, () => {
    for (const [cell, expected] of [
      ['-156_291', [5.12, 6.86, 9.25, 9.46, 14.47, 14.96]],
      ['-155_291', [5.12, 6.86]],
    ]) {
      const b = gunzipSync(readFileSync(path('assets/tr/city/obst/'+cell+'.bin.gz')));
      const heights = [];
      for (let i = 0, n = b.readUInt32LE(12); i < n; i++) {
        const off = 24+i*12, x = b.readFloatLE(off), z = b.readFloatLE(off+4);
        if (Math.hypot(x+155010.26, z-291188.62) < .12 || Math.hypot(x+155020.74, z-291214.74) < .12)
          heights.push(+b.readFloatLE(off+8).toFixed(2));
      }
      assert.deepEqual(heights, expected, cell);
    }
  });

test('Konak waterfront fits the existing single city draw at each distance',
  { skip: !haveAssets || !gltf || !installed('meshoptimizer') }, async () => {
    const decoder = tools('meshoptimizer').MeshoptDecoder;
    await decoder.ready;
    const io = new (tools('@gltf-transform/core').NodeIO)()
      .registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
      .registerDependencies({ 'meshopt.decoder': decoder });
    for (const [address, min, max] of [
      ['l0/-312_582', 1000, 2600], ['l1/-156_291', 90, 300], ['l2/-78_145', 1, 65],
    ]) {
      const prefix = 'assets/tr/city/'+address;
      const [cx, cz] = JSON.parse(readFileSync(path(prefix+'.json'))).center;
      const doc = await io.read(path(prefix+'.glb'));
      const parts = doc.getRoot().listMeshes().flatMap(m => m.listPrimitives());
      assert.equal(parts.length, 1);
      assert.equal(doc.getRoot().listTextures().length, 0);
      const p = parts[0].getAttribute('POSITION').getArray();
      const indices = parts[0].getIndices().getArray();
      let n = 0, high = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i]*3, b = indices[i+1]*3, c = indices[i+2]*3;
        const x = p[a]+cx, z = p[a+2]+cz;
        if (x < -155065 || x > -154955 || z < 291151 || z > 291230) continue;
        high = Math.max(high, p[a+1], p[b+1], p[c+1]);
        const dx = p[b]-p[a], dy = p[b+1]-p[a+1], dz = p[b+2]-p[a+2];
        const ex = p[c]-p[a], ey = p[c+1]-p[a+1], ez = p[c+2]-p[a+2];
        assert.ok(Math.hypot(dy*ez-dz*ey, dz*ex-dx*ez, dx*ey-dy*ex) > 1e-8, 'collapsed face at '+address);
        n++;
      }
      assert.ok(n >= min && n <= max, address+' waterfront triangles '+n);
      assert.ok(high <= 15.1 && (address.startsWith('l2') || high >= 14), address+' skyline '+high);
    }
  });
