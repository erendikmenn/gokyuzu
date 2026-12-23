import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createUtm } from '../src/maps/utm.js';
import { createAirportStream } from '../src/world-sf/airport-stream.js';

const file = path => new URL('../' + path, import.meta.url);
const read = path => JSON.parse(readFileSync(file(path), 'utf8'));
const region = read('data/tr/region.json');
const fields = read('data/tr/runways.json').airports;
const ist = read('data/ist/runways.json').airports;
for (const [k, own] of ist.entries()) for (const key of Object.keys(own)) {
  const now = key === 'runways' ? fields[k].runways.map(({ published, ...r }) => r) : fields[k][key];   // (published: for the menu)
  assert.deepEqual(now, own[key], 'İstanbul threshold data must remain identical');
}
if (existsSync(file('assets/tr/airports/exclusions.json'))) {
  // the ground the city keeps free: every field has some, and only its own (whole quarters round a field were listed once)
  const kept = read('assets/tr/airports/exclusions.json').airports, own = new Set(ist.map(a => a.icao));
  assert.deepEqual(fields.map(a => a.icao).filter(icao => !own.has(icao) && !kept[icao]?.zones.length), []);
  for (const [icao, { osmIds }] of Object.entries(kept)) assert.ok(osmIds.length < 1000, `${icao}: ${osmIds.length} buildings are not all on the field`);
}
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
// ---- the whole table: every civil and military field with a published or surveyed runway, and Northern Cyprus
const { minX, minZ, maxX, maxZ } = region.local, facts = read('data/tr/airfields.json').airfields;
assert.equal(fields.length, 81);
assert.equal(new Set(fields.map(f => f.icao)).size, 81);
assert.deepEqual(facts.map(f => f.icao).sort(), fields.map(f => f.icao).sort());
assert.deepEqual(fields.filter(f => f.icao.startsWith('LC')).map(f => f.icao).sort(), ['LCEN', 'LCGK'], 'Ercan and Geçitkale');
assert.ok(facts.every(f => f.source && f.runways.length), 'every field names its source');
const wrap = d => ((d + 540) % 360) - 180, use = { sivil: 0, askeri: 0, ortak: 0 };
for (const f of fields) {
  use[f.use]++;
  assert.ok(f.name && f.city && f.military === (f.use === 'askeri'), f.icao);
  for (const r of f.runways) {
    const [a, b] = r.ends, name = f.icao + ' ' + r.id;
    assert.ok([a.ident + '/' + b.ident, b.ident + '/' + a.ident].includes(r.id), name);
    // the zone 35 grid stretches towards the east: 2.8 % at the Iranian border
    const grid = .9996 * (1 + ((r.center.x + region.originUTM[0] - 5e5) / 6.38e6) ** 2 / 2);
    if (r.published && r.published > 1400) assert.ok(Math.abs(r.length / grid / r.published - 1) < .012, `${name} as long as published: ${(r.length / grid).toFixed(0)} m, ${r.published} m`);
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - r.length) < .6 && r.width >= 18 && r.width <= 60, name);
    assert.ok(Math.abs(wrap(a.headingTrue - b.headingTrue)) > 179.9, name + ' ends face each other');
    for (const e of r.ends) {
      assert.ok(e.x > minX && e.x < maxX && e.z > minZ && e.z < maxZ, name + ' on the map');
      const off = Math.abs(wrap(e.headingGeo - parseInt(e.ident, 10) * 10));
      assert.ok(e.headingGeo === undefined || off < 21, `${name} ${e.ident}: named after its direction (${off.toFixed(0)}° with the variation)`);
      assert.ok(e.elevation > -5 && e.elevation < 2200 && Math.abs(e.elevation - f.elevation) < 45, name + ' height');
      if (e.endElevation !== undefined) assert.ok(e.displaced > 0 && Math.abs(e.endElevation - e.elevation) < 6, name);
      if (e.glideslope !== undefined) assert.ok(e.glideslope >= 2.5 && e.glideslope <= 4.5, name);
    }
  }
}
assert.deepEqual(use, { sivil: 43, askeri: 20, ortak: 18 });
const cigli = fields.find(f => f.icao === 'LTBL');
assert.ok(!cigli.fictional && cigli.name.includes('Çiğli') && cigli.military);
assert.deepEqual(cigli.runways.flatMap(r => r.ends.map(e => e.ident)), ['17', '35']);

// ---- what was built from it
/** Names of a GLB's top objects. */
const names = path => {
  const b = readFileSync(file(path));
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).nodes.map(n => n.name);
};
if (existsSync(file('assets/tr/airports/manifest.json'))) {
  const library = new Set(['props', 'propsExtra'].flatMap(k => names(read('assets/tr/airports/manifest.json')[k])));
  const base = 'assets/tr/airports/', manifest = read(base + 'manifest.json'), zones = read(base + 'exclusions.json').airports;
  assert.deepEqual([...manifest.airports].sort(), fields.map(f => f.icao.toLowerCase()).sort());
  let halls = 0;
  for (const f of fields) {
    const id = f.icao.toLowerCase();
    if (ist.some(other => other.icao === f.icao)) continue;
    const meta = read(base + id + '.json');
    assert.ok(Math.hypot(meta.origin[0] - f.center.x, meta.origin[1] - f.center.z) < 2500, id + ': local to its own field');
    assert.ok(existsSync(file(base + meta.bin)) && existsSync(file(base + manifest.buildings[id])), id + ' has a layout and buildings');
    for (const p of meta.props || []) assert.ok(library.has(p.t), `${id}: ${p.t} is in the prop libraries`);
    assert.ok(zones[f.icao]?.zones.length, id + ' keeps the city and the forest out');
    assert.ok(meta.structures.some(s => s.kind.startsWith('tower')) || f.icao === 'LTBW', id + ' has a tower');
    if (meta.buildings.some(b => b.kind === 'terminal')) halls++;
    for (const b of meta.buildings) assert.ok(b.poly.every(p => p.every(Number.isFinite)), id);
  }
  assert.ok(halls >= 55, halls + ' passenger halls');
}
console.log('PASS regional airfields: 81 fields, ' + fields.flatMap(f => f.runways).length + ' runways on one grid');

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
