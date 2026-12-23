import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync, inflateSync } from 'node:zlib';
import { utm } from '../src/maps/tr.js';

const file = name => fileURLToPath(new URL('../'+name, import.meta.url));
const json = name => JSON.parse(readFileSync(file(name)));
const pin = json('data/tr/landmarks.json').landmarks.find(p => p.id === 'mistral');
const asset = 'assets/tr/landmarks/mistral.json';
const built = existsSync(file('assets/tr/landmarks/index.json'));
const tools = createRequire(new URL('../tools/assets/package.json', import.meta.url));
const installed = p => {
  try { tools.resolve(p); return true; } catch { return false; }
};
const gltf = installed('@gltf-transform/core') && installed('@gltf-transform/extensions');
// The model's own ground: the road viaducts of Bayraklı pass the corner of the rectangle below, outside this outline.
const onPodium = (x, z) => {
  const p = json(asset).clear[0];
  let inside = false;
  for (let i = 0, j = p.length-1; i < p.length; j = i++) {
    const [ax, az] = p[i], [bx, bz] = p[j], u = x-pin.x, v = z-pin.z;
    if (az > v !== bz > v && u < (bx-ax)*(v-az)/(bz-az)+ax) inside = !inside;
  }
  return inside;
};
const inParcel = (x, z) => x > pin.x-145 && x < pin.x+114 && z > pin.z-37 && z < pin.z+50;
// Centres of OSM ways 1304501848 and 1304501849. The game axes are east and south.
const towers = [
  { x: 66.36, z: -8.09, height: 216, lon: 27.1794196, lat: 38.4480310 },
  { x: -66.36, z: 8.09, height: 154, lon: 27.1778983, lat: 38.4478875 },
];
test('Mistral spans both surveyed centres without clearing neighbouring parcels', () => {
  const [east, north] = utm.fwd(28.974167, 41.025556);
  assert.equal(pin.excludeRadius, 0);
  for (const tower of towers) {
    const [u, v] = utm.fwd(tower.lon, tower.lat);
    assert.ok(Math.hypot(u-east-pin.x-tower.x, north-v-pin.z-tower.z) < .12);
  }
});

test('The physics pin contains full-depth tiles under both roofs', { skip: !built }, () => {
  const dir = 'assets/tr/terrain/packs/pins/';
  const pins = json(dir+'index.json');
  for (const tower of towers) {
    const x = tower.x+pin.x, z = tower.z+pin.z;
    const group = pins.groups.find(({ box }) =>
      box && x >= box[0] && z >= box[1] && x < box[0]+box[2] && z < box[1]+box[2]);
    assert.ok(group);
    // A neighbouring landmark can populate the right group without the
    // fine tiles directly below the new buildings.
    const data = inflateSync(readFileSync(file(dir+group.file)));
    const { tiles } = JSON.parse(data.subarray(4, 4+data.readUInt32LE(0)));
    const [u, v, side] = group.box;
    assert.ok(tiles.some(([level, i, j]) => {
      const n = 2**(level-pins.level), width = side/n;
      return width === 512 && i%n === Math.floor((x-u)/width) && j%n === Math.floor((z-v)/width);
    }), 'regenerate terrain.py pins for Mistral');
  }
});

test('Mistral carries two stepped colliders, rooftop beacons and a low open arcade', { skip: !built }, () => {
  const m = json(asset);
  assert.deepEqual(m.origin, { x: pin.x, z: pin.z });
  assert.equal(m.heading, 0);
  assert.equal(m.base, 'terrain');
  assert.deepEqual(json('assets/tr/landmarks/index.json').landmarks.find(l => l.id === m.id), m);
  assert.equal(m.clear.length, 1);
  assert.ok(m.lights.some(p => p.k === 'lamp' && p.p[1] < 11));
  for (const { x, z, height } of towers) {
    const boxes = m.collision.filter(c => Math.hypot(c.c[0]-x, c.c[2]-z) < 9 && c.c[1] > 10);
    assert.ok(boxes.length >= 7);
    assert.equal(Math.round(Math.max(...boxes.map(c => c.c[1]+c.h[1]))), height);
    assert.ok(new Set(boxes.map(c => c.yaw)).size >= 4, 'collision follows the tower turns');
    const lamps = m.lights.filter(p => p.k === 'warn' && Math.hypot(p.p[0]-x, p.p[2]-z) < 26);
    assert.equal(lamps.length, 4);
    assert.ok(Math.abs(Math.max(...lamps.map(l => l.p[1]))-height) < .3);
  }
  const arcade = m.collision.filter(c => Math.abs(c.c[0]) < 24);
  assert.ok(arcade.some(c => c.c[1]-c.h[1] > 8));
  assert.ok(arcade.every(c => c.c[1]+c.h[1] < 11));
});

test('Generic building anchors and obstacles are absent from the Mistral site', { skip: !built }, () => {
  const data = gunzipSync(readFileSync(file('assets/tr/city/obst/-151_287.bin.gz')));
  assert.equal(data.toString('ascii', 0, 4), 'OBS1');
  const n = data.readUInt32LE(12);
  assert.ok(n > 100, 'surrounding streets still have colliders');
  for (let i = 0; i < n; i++) {
    assert.ok(!inParcel(data.readFloatLE(24+i*12), data.readFloatLE(28+i*12)), 'generic obstacle on the podium');
  }
  const source = 'assets/tr/city/_cache/city/tiles/L1_-151_287.json';
  if (existsSync(file(source))) {
    const stillPresent = json(source).buildings.filter(b => inParcel(...b.a));
    assert.deepEqual(stillPresent.map(b => b.id), []);
  }
});

test('No duplicate shell or shop remains in any of the four decoded city tiles',
  { skip: !built || !gltf || !installed('meshoptimizer') }, async () => {
    const decoder = tools('meshoptimizer').MeshoptDecoder;
    await decoder.ready;
    const io = new (tools('@gltf-transform/core').NodeIO)()
      .registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
      .registerDependencies({ 'meshopt.decoder': decoder });
    for (const key of ['l0/-302_574', 'l1/-151_287', 'l2/-76_143', 'l3/-76_143']) {
      const doc = await io.read(file('assets/tr/city/'+key+'.glb'));
      const nodes = doc.getRoot().listNodes().filter(n => n.getMesh());
      assert.ok(nodes.length, key+' surrounding buildings missing');
      for (const node of nodes) {
        const [x, , z] = node.getTranslation();
        for (const part of node.getMesh().listPrimitives()) {
          const p = part.getAttribute('POSITION').getArray();
          for (let j = 0; j < p.length; j += 3) {
            assert.ok(!onPodium(p[j]+x, p[j+2]+z), key+' generic building on the podium');
          }
        }
      }
    }
  });

test('All three GLBs keep the regional transfer budget and night lighting', { skip: !built }, () => {
  const site = json(asset);
  for (const [lod, model] of site.lods.entries()) {
    const b = readFileSync(file(model.url));
    assert.ok(b.length < [440000, 125000, 12000][lod]);
    const h = JSON.parse(b.subarray(20, 20+b.readUInt32LE(12)));
    const tris = h.meshes.flatMap(m => m.primitives).reduce((n, p) => n+h.accessors[p.indices].count/3, 0);
    assert.equal(tris, site.tris[lod]);
    assert.ok(tris < [29000, 6000, 370][lod]);
    assert.ok(h.materials.every(m => !m.alphaMode || m.alphaMode === 'OPAQUE'));
    assert.equal(h.images?.length || 0, lod === 2 ? 0 : 4);
    for (const img of h.images || []) assert.equal(img.mimeType, 'image/ktx2');
    const lit = h.materials.filter(m => m.name.endsWith('_emit') && m.emissiveFactor?.some(v => v > 0));
    assert.ok(lit.length >= 2);
    if (lod < 2) assert.equal(lit.filter(m => m.emissiveTexture && m.pbrMetallicRoughness.baseColorTexture).length, 2);
  }
});

test('Decoded towers stay distinct and retain both crown heights at every distance',
  { skip: !built || !gltf || !installed('draco3dgltf') }, async () => {
    const io = new (tools('@gltf-transform/core').NodeIO)()
      .registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
      .registerDependencies({ 'draco3d.decoder': await tools('draco3dgltf').createDecoderModule() });
    for (const [lod, { url }] of json(asset).lods.entries()) {
      const doc = await io.read(file(url));
      const top = [0, 0];
      const levels = new Map();
      for (const mesh of doc.getRoot().listMeshes()) {
        const part = mesh.listPrimitives()[0];
        const pos = part.getAttribute('POSITION');
        const heights = new Set();
        for (let i = 0; i < pos.getCount(); i++) {
          const [x, y, z] = pos.getElement(i, []);
          assert.ok(Number.isFinite(x+y+z));
          if (y > 12.6) heights.add(Math.round(y*10));
          if (y <= 15) continue;
          const id = x > 0 ? 0 : 1;
          assert.ok(Math.hypot(x-towers[id].x, z-towers[id].z) < 25, 'unintended upper bridge');
          top[id] = Math.max(top[id], y);
        }
        levels.set(mesh.getName(), heights.size);
      }
      if (!lod) {
        assert.equal(levels.get('mistral_office'), 47, '46 glazed storeys above the podium');
        assert.equal(levels.get('mistral_residence'), 73, '36 terraces above the podium');
      }
      for (const [i, tower] of towers.entries()) assert.ok(Math.abs(top[i]-tower.height) < .3, url);
    }
  });
