import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createUtm } from '../src/maps/utm.js';
import { createAirportStream } from '../src/world-sf/airport-stream.js';

const file = path => new URL('../' + path, import.meta.url);
const read = path => JSON.parse(readFileSync(file(path), 'utf8'));
const region = read('data/tr/region.json');
const fields = read('data/tr/runways.json').airports;
const ist = read('data/ist/runways.json').airports;
assert.deepEqual(fields.slice(0, ist.length), ist, 'İstanbul threshold data must remain identical');
assert.deepEqual(region.originUTM, read('data/ist/region.json').originUTM);
assert.equal(region.crs, read('data/ist/region.json').crs);
const utm = createUtm(region.crs);
if (existsSync(file('assets/ist/airports/manifest.json'))) {
  const local = read('assets/ist/airports/manifest.json');
  const regional = existsSync(file('assets/tr/airports/manifest.json')) && read('assets/tr/airports/manifest.json');
  for (const field of ist) {
    const id = field.icao.toLowerCase();
    const name = id + '_buildings.glb';
    if (!existsSync(file('assets/ist/airports/' + name))) continue;
    assert.equal(local.buildings[id], name, field.icao + ' must use its model on the İstanbul map');
    if (regional) assert.equal(regional.buildings[id], name, 'shared model for ' + id);
  }
}
for (const [id, near, runwayCount] of [['LTAC', [33.0, 40.12], 3], ['LTBJ', [27.155, 38.29], 2]]) {
  const field = fields.find(a => a.icao === id);
  const { minX, minZ, maxX, maxZ } = region.local;
  const [east, north] = utm.fwd(...near);
  assert.ok(Math.hypot(east - region.originUTM[0] - field.center.x, region.originUTM[1] - north - field.center.z) < 1700);
  assert.equal(field.runways.length, runwayCount);
  const ids = new Set();
  for (const runway of field.runways) {
    const [a, b] = runway.ends;
    assert.equal(runway.id, a.ident + '/' + b.ident);
    assert.ok(runway.length > 3150 && runway.length < 3800);
    assert.ok(Math.abs(Math.hypot(a.x-b.x, a.z-b.z) - runway.length) < .03);
    assert.ok(Math.abs(Math.abs(a.headingTrue - b.headingTrue) - 180) < .002);
    for (const end of runway.ends) {
      assert.ok(!ids.has(end.ident));
      ids.add(end.ident);
      assert.ok(end.x > minX && end.x < maxX && end.z > minZ && end.z < maxZ);
      assert.ok(Math.abs(field.elevation - end.elevation) < 25);
      const geo = utm.inv(end.x + region.originUTM[0], region.originUTM[1] - end.z);
      const [e, n] = utm.fwd(geo.lon, geo.lat);
      assert.ok(Math.hypot(e - region.originUTM[0] - end.x, region.originUTM[1] - n - end.z) < .25);
    }
  }
  const base = 'assets/tr/airports/' + id.toLowerCase();
  if (!existsSync(file(base + '.json'))) continue;
  const meta = read(base + '.json');
  assert.ok(meta.stands.length >= 100 && meta.jetbridges.length >= 20);
  const corridors = meta.jetbridges.filter(j => j.fixed);
  const contact = meta.stands.filter(s => s.jb);
  assert.ok(corridors.length >= 15 && contact.length >= 15);
  assert.ok(contact.filter(s => s.occ).length >= 9);
  for (const bridge of corridors) {
    assert.equal(bridge.c.length, 2);
    assert.equal(bridge.occ, false);
    const [[x, z], [u, v]] = bridge.c;
    assert.ok(Math.hypot(x-u, z-v) > 15);
  }
  for (const s of contact) {
    const arms = meta.jetbridges.filter(j => j.sp?.[0] === s.x && j.sp[1] === s.z);
    assert.ok(arms.length > 0 && arms.every(j => j.sh === s.h));
    assert.equal(arms.some(j => j.occ), s.occ);
    if (s.cls === 'narrow') assert.ok(arms.filter(j => j.occ).length <= 1);
    for (const t of contact) if (s.occ && t.occ && t !== s) {
      const radius = a => a.cls === 'wide' ? 31 : 18;
      assert.ok(Math.hypot(t.x-s.x, t.z-s.z) >= radius(s)+radius(t));
    }
  }
  assert.ok(meta.structures.some(s => s.kind === 'tower_generic'));
  assert.ok(meta.buildings.length >= 50);
  const data = readFileSync(file(base + '.bin'));
  assert.ok(data.length > 400000);
  assert.equal(meta.bin, id.toLowerCase() + '.bin');
}
const club = fields.find(f => f.icao === 'LTBL');
assert.ok(club.fictional && club.name.includes('Çiğli'));
assert.deepEqual(club.runways.flatMap(r => r.ends.map(e => e.ident)), ['09', '27']);
if (existsSync(file('assets/tr/airports/manifest.json'))) {
  const manifest = read('assets/tr/airports/manifest.json');
  assert.ok(manifest.airports.includes('ltbl'));
  assert.equal(manifest.buildings.ltbl, 'ltbl_buildings.glb');
  const base = 'assets/tr/airports/';
  const meta = read(base+'ltbl.json');
  assert.deepEqual(meta.origin, [club.center.x, club.center.z]);
  assert.ok(meta.fictional && meta.buildings.filter(b => b.kind === 'hangar').length === 6);
  for (const b of meta.buildings) {
    assert.ok(b.obb.every(Number.isFinite) && b.poly.every(([,z]) => z < -180));
    if (b.kind === 'hangar') assert.ok(b.door_edge >= 0);
  }
  assert.equal(meta.floods.length, 8);
  assert.ok(existsSync(file(base+meta.bin)) && existsSync(file(base+manifest.buildings.ltbl)));
}
console.log('PASS regional airfields share one grid with six added strips and twelve ends');

// Metadata and the binary buffers have to be from the same bake. A stale
// buffer can otherwise drop the entire airport without an HTTP error.
for (const field of fields) {
  const region = ist.some(other => other.icao === field.icao) ? 'ist' : 'tr';
  const base = 'assets/'+region+'/airports/';
  const path = base+field.icao.toLowerCase()+'.json';
  if (!existsSync(file(path))) continue;
  const { bin, arrays } = read(path);
  const bytes = readFileSync(file(base+bin)).length;
  const sizes = { f32:4, u32:4, u16:2, i16:2, u8:1 };
  const stops = Object.values(arrays).map(([offset, count, type]) => {
    assert.ok(sizes[type] && offset % sizes[type] === 0 && offset >= 0 && count >= 0);
    return offset + sizes[type]*count;
  });
  assert.equal(Math.max(...stops), bytes, 'stale binary for '+field.icao);
}

const queued = fields.map(({ icao, center }) => ({ icao, ...center }));
const loaded = [], pinned = new Set(['LTFM']);
const stream = createAirportStream(queued, 47000, {
  canBuild: a => pinned.has(a.icao),
  async load(a) {
    loaded.push(a.icao);
    return a.icao === 'LTAC' && loaded.length === 2;
  },
  retryDelay: () => 1500,
});
async function visit(icao, now) {
  const a = queued.find(a => a.icao === icao);
  await Promise.all([stream(a.x, a.z, now), stream(a.x, a.z, now)]);
}
await visit('LTFM', 0);
assert.deepEqual(loaded, ['LTFM']);
pinned.add('LTAC');
await stream(183000, 42000, 5000);
assert.deepEqual(loaded, ['LTFM']);
await visit('LTAC', 10000);
await visit('LTAC', 11000);
assert.deepEqual(loaded, ['LTFM', 'LTAC']);
await visit('LTAC', 12000);
await visit('LTBJ', 20000);
assert.deepEqual(loaded, ['LTFM', 'LTAC', 'LTAC'], 'İzmir waits until its exact ground data is pinned');
pinned.add('LTBJ');
await visit('LTBJ', 21000);
await visit('LTFM', 30000);
assert.deepEqual(loaded, ['LTFM', 'LTAC', 'LTAC', 'LTBJ'], 'return journey reuses the existing field');
pinned.add('LTBL');
await visit('LTBL', 40000);
assert.equal(loaded.at(-1), 'LTBL');
assert.equal(loaded.length, 5);
console.log('PASS selective airport streaming, collision readiness, retry and return flight');
