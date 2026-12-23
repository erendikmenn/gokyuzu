import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const file = path => fileURLToPath(new URL('../'+path, import.meta.url));
const path = file('assets/tr/landmarks/anitkabir.json');
const site = existsSync(path) && JSON.parse(readFileSync(path));
const tools = createRequire(file('tools/assets/package.json'));
const ready = ['draco3dgltf', '@gltf-transform/core', '@gltf-transform/extensions'].every(p => {
  try { tools.resolve(p); return true; } catch { return false; }
});

test('Anıtkabir podium, open square, avenue, lamp row and distance budgets', { skip: !site }, () => {
  assert.ok(site.collision.some(c => c.t === 'box' && c.h[0] === 26 && c.h[2] === 36));
  assert.equal(site.clear.length, 3);
  assert.equal(site.lights.filter(l => l.p[0] < -50).length, 12);
  assert.equal(site.lights.filter(l => l.p[1] > 10).length, 16);
  assert.ok(site.lods[0].dist <= 1350);
  assert.ok(site.lods[1].dist <= 8500);
  for (const [i, lod] of site.lods.entries()) {
    const b = readFileSync(file(lod.url));
    const h = JSON.parse(b.subarray(20, 20+b.readUInt32LE(12)));
    const tris = h.meshes.flatMap(m => m.primitives).reduce((n,p) => n + h.accessors[p.indices].count/3, 0);
    assert.equal(tris, site.tris[i]);
    assert.ok(tris <= [78000, 13000, 900][i]);
    assert.ok(b.length <= [1900000, 250000, 36000][i]);
    if (i === 2) assert.equal(h.images?.length || 0, 0);
    if (i === 0) {
      assert.ok(h.materials.some(m => m.name.includes('relief') && m.normalTexture));
      assert.ok(h.materials.some(m => m.name.includes('post_') && m.emissiveTexture));
      assert.ok(h.materials.some(m => m.name.includes('cloth_') && m.doubleSided));
    }
  }
});

test('decoded memorial has 48 square piers, 42 risers, 373 inlays and paired lions', {skip:!site || !ready}, async () => {
  const io = new (tools('@gltf-transform/core').NodeIO)()
    .registerExtensions(tools('@gltf-transform/extensions').ALL_EXTENSIONS)
    .registerDependencies({'draco3d.decoder':await tools('draco3dgltf').createDecoderModule()});
  const doc = await io.read(file(site.lods[0].url));
  const find = name => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())
    .find(p => p.getMaterial().getName().includes(name));
  const points = p => {
    const pos = p.getAttribute('POSITION');
    return Array.from({length: pos.getCount()}, (_, i) => pos.getElement(i, []));
  };
  function triangles(p, attr, fn) {
    const ids = p.getIndices().getArray(), a = p.getAttribute(attr);
    for (let i = 0; i < ids.length; i += 3) fn(...[0,1,2].map(n => a.getElement(ids[i+n], [])));
  }
  const piers = points(find('post_'));
  assert.equal(piers.length, 48*4*4);
  const heights = piers.map(p => p[1]);
  assert.ok(Math.abs(Math.max(...heights)-Math.min(...heights)-14.4) < .008);
  const risers = new Set();
  triangles(find('ground_'), 'POSITION', (a,b,c) => {
    const xyz = [a,b,c];
    if (a[2]<35.95 || a[2]>53.6 || Math.abs(a[2]-b[2]) > .006 || Math.abs(a[2]-c[2]) > .006) return;
    const xs = xyz.map(v => v[0]);
    if (Math.max(...xs)-Math.min(...xs)<40) return; // The towers also have 15 cm thresholds.
    const ys = xyz.map(v => v[1]);
    if (Math.abs(Math.max(...ys)-Math.min(...ys)-.155) < .006) risers.add(Math.round(a[2]*10));
  });
  assert.equal(risers.size, 42);
  let rugs = 0;
  triangles(find('rug_'), 'TEXCOORD_0', ([u,v],[x,y],[a,b]) => {
    rugs += Math.abs((x-u)*(b-v)-(a-u)*(y-v))*.5;
  });
  assert.ok(Math.abs(373-rugs) < .1, 'four inlaid quadrants and centre band');
  const road = points(find('path_'));
  for (const [axis, length] of [[0,262.2],[2,12.8]]) {
    const p = road.map(v => v[axis]);
    assert.ok(Math.abs(Math.max(...p)-Math.min(...p)-length)<.012);
  }
  const statues = points(find('portico_emit')).filter(([x,,z]) => x > -290 && x < -70 && Math.abs(z-116.5) < 10);
  for (const sign of [-1, 1]) for (let k = 0; k < 6; k++) for (const offset of [-1.65,1.65]) {
    const cx = -285.6+42.6*k+offset;
    const cz = 116.5+sign*8.14;
    const lion = statues.filter(([x,y,z]) => Math.abs(x-cx)<.83 && Math.abs(z-cz)<1.62 && y > 4.17);
    assert.ok(lion.length > 220);
    // Each lion looks inwards, the ear tips sit above the head at the front.
    assert.ok(lion.some(([,y,z]) => y>5.97 && sign*(cz-z)>.5));
  }
});
