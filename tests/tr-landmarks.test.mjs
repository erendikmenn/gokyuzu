import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { utm } from '../src/maps/tr.js';

const file = path => new URL('../'+path, import.meta.url);
const data = path => JSON.parse(readFileSync(file(path)));
const pins = data('data/tr/landmarks.json').landmarks;
const old = data('data/ist/landmarks.json').landmarks;
const sites = new Map(pins.map(p => [p.id, p]));
assert.equal(sites.size, pins.length);
for (const p of old) assert.deepEqual(sites.get(p.id), p);

const heights = { anitkabir: 35.55, atakule: 125, kocatepe: 91, saat_kulesi: 25, folkart: 200, asansor: 59 };
const [east, north] = utm.fwd(28.974167, 41.025556);
for (const id of Object.keys(heights)) {
  const p = sites.get(id);
  const [x, y] = utm.fwd(p.lon, p.lat);
  assert.ok(Math.hypot(x-east-p.x, north-y-p.z) < .1, id+' is on the game grid');
}
const index = 'assets/tr/landmarks/index.json';
if (existsSync(file(index))) {
  const models = data(index).landmarks;
  const groups = data('assets/tr/terrain/packs/pins/index.json').groups;
  const base = data('assets/ist/landmarks/index.json').landmarks;
  const newer = data('assets/ist/landmarks/index_ty.json').landmarks;
  const shared = base.filter(m => !newer.some(t => t.replaces === m.id)).concat(newer);
  assert.deepEqual(models.filter(m => !Object.hasOwn(heights, m.id)), shared);
  assert.equal(new Set(models.map(m => m.id)).size, models.length);
  const totals = [0, 0, 0];
  for (const [id, height] of Object.entries(heights)) {
    const m = models.find(t => t.id === id);
    const { x, z } = sites.get(id);
    assert.deepEqual(m.origin, { x, z });
    assert.ok(groups.some(g => {
      if (!g.box) return false;
      const [u, v, s] = g.box;
      return x >= u && x < u+s && z >= v && z < v+s;
    }), id+' terrain pin');
    const y = m.bounds.max[1] - (id === 'asansor' ? m.bounds.min[1] : 0);
    assert.ok(Math.abs(y-height) < 2, id+' elevation');
    assert.ok(m.collision.length && m.lights.length);
    if (id === 'atakule' || id === 'folkart') assert.ok(m.clear?.some(p => p.length >= 4));
    assert.equal(m.lods.length, 3);
    for (const [i, l] of m.lods.entries()) {
      assert.ok(l.url.startsWith('assets/tr/landmarks/'));
      const glb = readFileSync(file(l.url));
      assert.equal(glb.subarray(0, 4).toString(), 'glTF');
      assert.equal(glb.readUInt32LE(8), glb.length);
      const header = JSON.parse(glb.subarray(20, 20+glb.readUInt32LE(12)));
      assert.ok(header.meshes.length);
      if (!i) assert.ok(header.images?.length);
      if (id === 'folkart' || id === 'atakule') {
        assert.ok(header.materials.some(t => t.name.includes('rim_emit') && t.emissiveFactor?.some(v => v > 0)));
      }
      for (const img of header.images || []) {
        assert.ok(img.mimeType === 'image/ktx2' || (i === 1 && img.mimeType === 'image/webp'));
      }
      if (i) {
        assert.ok(l.dist > m.lods[i-1].dist);
        assert.ok(m.tris[i] < m.tris[i-1]);
      }
      totals[i] += m.tris[i];
    }
  }
  assert.ok(totals[0] < 100000 && totals[2] < 5000);
  console.log('PASS', shared.length, 'shared sites,', Object.keys(heights).length, 'new, triangles by LOD', totals);
}
