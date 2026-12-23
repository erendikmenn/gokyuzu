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

const heights = { anitkabir: 35.55, atakule: 125, kocatepe: 91, saat_kulesi: 25, folkart: 200, mistral: 216, asansor: 59 };
// Tower tops above the sea; main spans of 1550 m (KGM) and 2023 m (ÇOK A.Ş.). Drawn from their own ground heights: base 'absolute'.
const bridges = { osmangazi: { top: 252, span: 1550 }, canakkale1915: { top: 334, span: 2023 } };
const [east, north] = utm.fwd(28.974167, 41.025556);
for (const id of Object.keys({ ...heights, ...bridges })) {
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
  assert.deepEqual(models.filter(m => !Object.hasOwn(heights, m.id) && !Object.hasOwn(bridges, m.id)), shared);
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
  for (const [id, { top, span }] of Object.entries(bridges)) {
    const m = models.find(t => t.id === id), { x, z } = sites.get(id);
    assert.deepEqual(m.origin, { x, z });
    assert.equal(m.base, 'absolute');
    assert.ok(Math.abs(m.bounds.max[1]-top) < 5, id+' tower top, got '+m.bounds.max[1]);
    assert.ok(m.bounds.max[2]-m.bounds.min[2] > span*1.4, id+' has both side spans');
    assert.ok(m.collision.length > 100 && m.lights.length > 50 && m.traffic.length);
    assert.ok(m.tris[0] < 60000 && m.tris[1] < 12000 && m.tris[2] < 4000);
    for (const l of m.lods) assert.equal(readFileSync(file(l.url)).subarray(0, 4).toString(), 'glTF');
    for (const other of models) {   // never drawn in detail together with a city's own landmarks
      if (other.id !== id && Object.hasOwn(heights, other.id)) {
        assert.ok(Math.hypot(other.origin.x-x, other.origin.z-z) > 4*(m.lods[0].dist+other.lods[0].dist), id+' '+other.id);
      }
    }
  }
  // Use the full near budget for either city's skyline plus the other
  // city's most distant models. Verify their high-detail ranges are disjoint.
  const ankara = ['anitkabir', 'atakule', 'kocatepe'];
  const regions = [ankara, Object.keys(heights).filter(id => !ankara.includes(id))]
    .map(ids => ids.map(id => models.find(t => t.id === id)));
  for (const a of regions[0]) for (const b of regions[1]) {
    const d = Math.hypot(a.origin.x-b.origin.x, a.origin.z-b.origin.z);
    assert.ok(d > 300000 && d > 4*(a.lods[1].dist+b.lods[1].dist), 'separate detail ranges');
  }
  for (const [i, active] of regions.entries()) {
    const far = regions[1-i].reduce((sum, m) => sum+m.tris[2], 0);
    for (const [lod, limit] of [100000, 28000].entries()) {
      const visible = active.reduce((sum, m) => sum+m.tris[lod], far);
      assert.ok(visible < limit, active[0].id+' area LOD'+lod+' budget, got '+visible);
    }
  }
  assert.ok(totals[2] < 5000, 'combined far models');
  console.log('PASS', shared.length, 'shared sites,', Object.keys({ ...heights, ...bridges }).length, 'new, triangles by LOD', totals);
}
