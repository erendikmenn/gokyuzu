// No server or aircraft simulation. --snapshot uses the full local OurAirports release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWorldAirports, runwayStart, runwaySuitability } from '../src/maps/world-airports/index.js';
import { precise, routeEntry, searchAirports } from '../src/maps/world/catalog.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { localFrame } from '../src/maps/world/geo.js';
import { chooseStrip } from '../src/maps/world/runway.js';
import airliner from '../src/aircraft/a350/spec.js';

const revision = 'f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067';
const source = { source: 'OurAirports' };
const igdir = {
  id: 'LTCT', icao: 'LTCT', iata: 'IGD', country: 'TR', sourceId: '44790', type: 'medium_airport',
  name: 'Iğdır Airport', lat: 39.976627, lon: 43.876648, elevationM: 945.185, runways: [],
  unlocated: [{ id: '308434', aIdent: '12', bIdent: '30', lengthM: 3000.146, widthM: 45.11,
    geometry: 'unknown', reason: 'missingEnds', surface: 'CONCRETE', lengthSource: 'reported' }],
};
function fixture(row = igdir, version = revision) {
  const requests = [];
  const files = {
    'manifest.json': { schema: 1, revision: version, provenance: source, tileDegrees: 4,
      tiles: { 2935: 1 }, countries: { TR: [2935] }, codes: ['L', 'I'] },
    'codes/L.json': [['LTCT', row.id, row.country, 2935, 0]],
    'codes/I.json': [['IGD', row.id, row.country, 2935, 0]],
    'names.json': [[row.name, row.id, row.country, 2935]],
    'tiles/2935.json': [row],
  };
  const db = createWorldAirports({ baseURL: 'test', loadJSON: path => {
    const file = path.replace('test/', '').replace(version + '/', '');
    requests.push(file);
    assert.ok(Object.hasOwn(files, file), 'unplanned request ' + path);
    return files[file];
  } });
  return { db, requests };
}
{
  const { db, requests } = fixture();
  assert.deepEqual(requests, []);
  const [field, [iata], [near]] = await Promise.all([
    db.get('LTCT'), db.search('IGD'), db.nearby({ lat: igdir.lat, lon: igdir.lon, radiusKm: 1 }),
  ]);
  assert.equal(field.runways.length, 1, 'LTCT AD 2.12 should supply both missing ends');
  assert.equal(field, iata);
  assert.deepEqual(near, { ...field, distanceM: 0 });
  assert.deepEqual(requests.sort(), ['codes/I.json', 'codes/L.json', 'manifest.json', 'tiles/2935.json']);
  assert.equal(igdir.runways.length, 0);
  assert.equal(igdir.unlocated.length, 1);
  assert.ok(!field.unlocated?.length);
  assert.equal(field.elevationM, 945.49);
  assert.match(field.provenance.source, /AIP Türkiye/);
  const [r] = field.runways;
  assert.equal(r.id, '308434');
  assert.match(r.source, /AD 2 LTCT, AIRAC AMDT 12\/26/);
  assert.equal(r.a.elevationM, 945.49);
  assert.equal(r.b.elevationM, 932.38);
  assert.equal(runwayStart(field, 'airliner').endIdent, '12');
  assert.equal(runwayStart(field, 'airliner', 'b').endIdent, '30');
  assert.deepEqual((await searchAirports('LTCT', db))[0].runways.map(r => r.widthM), [45]);
  assert.deepEqual(await db.search('Iğdır Bülent Aydın', { by: 'name' }), [field]);
  assert.notEqual((await fixture().db.get('LTCT')).runways[0].a, r.a, 'readers must not share mutable points');
}
for (const change of [{ country: 'CY' }, { icao: 'LTCV' }, { sourceId: '12345' },
  { type: 'heliport' }, { type: 'closed' }, { lat: 39.7 }, { lon: 39.976627, lat: 43.876648 }]) {
  const { db } = fixture({ ...igdir, ...change });
  assert.equal((await db.get('LTCT')).runways.length, 0, JSON.stringify(change));
  assert.deepEqual(await db.search('Iğdır Bülent Aydın', { by: 'name' }), [], JSON.stringify(change));
  assert.equal((await db.search('Iğdır Airport', { by: 'name' })).length, 1);
}
assert.deepEqual((await fixture(igdir, 'a'.repeat(64)).db.get('LTCT')).runways, []);
console.log('PASS  revision, identity, geographic ownership and lazy Iğdır lookup');

if (process.argv.includes('--snapshot')) {
  const db = createWorldAirports({ baseURL: '.cache/world-airports', loadJSON: path => JSON.parse(readFileSync(path)) });
  assert.equal((await db.manifest()).revision, revision);
  // DHMİ AD 2.12. Published lengths in metres, true axes from the WGS84 ends.
  for (const [id, ends, length, width, msl, heading] of [
    ['LTCT', '12/30', 3000, 45, 945.49, 129.20],
    ['LTCV', '11/29', 3000, 45, 622.10, 115.57],
    ['LTDA', '04/22', 2720, 45, 78.94, 42.74],
    ['LTDB', '03R/21L', 3500, 60, 7.62, 31.44],
    ['LTFD', '05/23', 3000, 45, 15.54, 53.84],
    ['LTBJ', '16L/34R', 3240, 45, 124.97, 166.65],
  ]) {
    const field = await db.get(id);
    assert.equal(field.elevationM, msl, id);
    assert.deepEqual(field.runways.map(r => r.aIdent + '/' + r.bIdent), [ends], id);
    assert.ok(!field.unlocated?.length, id);
    const [strip] = field.runways;
    assert.ok(precise(field, strip), id);
    assert.deepEqual([strip.lengthM, strip.widthM, strip.lengthSource], [length, width, 'reported'], id);
    assert.equal(runwaySuitability(field, 'airliner', 45).status, 'ok', id);
    const start = runwayStart(field, 'airliner');
    assert.ok(Math.abs(start.headingDeg - heading) < .02, id + ' true heading');
    for (const end of ['a', 'b']) {
      const pos = runwayStart(field, 'airliner', end);
      const { x, z } = localFrame(strip[end]).toLocal(pos);
      assert.ok(Math.abs(Math.hypot(x, z) - 55) < .001, id);
      assert.equal(pos.headingDeg, strip[end].headingDeg, id);
      assert.equal(pos.elevationM, msl, id);
    }
    assert.ok((await searchAirports(field.iata, db)).find(f => f.id === id)?.runways.length, id);
  }
  const [kocaSeyit] = (await db.get('LTFD')).runways;
  assert.equal(kocaSeyit.b.displacedM, 300);
  assert.equal(kocaSeyit.b.ldaM, 2700);
  assert.equal(kocaSeyit.b.elevationM, 14.64);
  assert.deepEqual(kocaSeyit.b.threshold, { lat: 39.5587472, lon: 27.021425, elevationM: 14.3 });
  assert.equal((await db.get('LTAL')).elevationM, 1074.12);
  // LTAD AD 2.12 omits the surface of the short strip.
  const etimesgut = (await db.get('LTAD')).runways.find(r => r.aIdent === '11R');
  assert.equal(etimesgut.surface, 'ASP');
  assert.equal(etimesgut.surfaceSource, 'OurAirports runways.csv 239294');
  const gazipasa = await db.get('LTFG');
  assert.equal(runwayStart(gazipasa, 'airliner').endIdent, '26');
  assert.equal(runwayStart(gazipasa, 'airliner', 'b'), null);
  assert.equal(gazipasa.runways[0].arrivalIdent, '08');
  // Only the 22R direction offers the whole 2,318 m for takeoff.
  const tulga = await db.get('LTAO');
  assert.equal(runwayStart(tulga, 'airliner').endIdent, '22R');
  assert.equal(runwayStart(tulga, { category: 'airliner' }, 'b'), null);
  assert.equal(runwayStart(tulga, { spec: { category: 'fighter' } }, 'b').endIdent, '04L');
  assert.equal(tulga.runways[0].b.toraM, 2014);
  assert.equal((await searchAirports('LTAO', db))[0].runways[0].aIdent, '22R');
  assert.equal((await db.get('LTAJ')).runways[0].a.ldaM, 2870);
  assert.equal((await db.get('LTCN')).runways[0].b.ldaM, 2000);
  assert.equal((await db.get('LTBV')).runways[0].b.ldaM, undefined); // no declared distances
  console.log('PASS  six AIP fields, pavement, threshold heights and WGS84 headings');

  const regions = regionCatalog({ loadJSON: path => JSON.parse(readFileSync(path)) });
  const tr = await regions.read('tr');
  for (const [id, pack, preferred] of [
    ['LTFM', 'ist', '17L'], ['LTBA', 'ist', '05'], ['LTFJ', 'ist', '06R'],
    ['KSFO', 'sf', '10L'], ['KOAK', 'sf', '12'],
  ]) {
    const field = await db.get(id), native = await regions.align(field);
    assert.equal(field.provenance.aipOwner, undefined, id);
    assert.equal(native.regional, pack, id);
    for (const f of [field, native]) assert.equal(chooseStrip(f, airliner).strip.ends[0].ident, preferred, id);
  }
  assert.equal(await db.get('KNGZ'), null);
  for (const id of ['LTBK', 'LTBX']) {
    const field = await db.get(id);
    assert.equal(field.provenance.aipOwner, undefined);
    assert.equal((await regions.align(field)).regional, 'tr');
    for (const change of [{ type: 'closed' }, { id: 'TR-9999', icao: id }, { sourceId: '123' }]) {
      const other = { ...field, ...change };
      assert.equal((await regions.align(other)).regional, undefined, id + JSON.stringify(change));
    }
  }
  console.log('PASS  original İstanbul and SF choices and separate OSM survey ownership');
  for (const id of ['LTDB', 'LTBJ', 'LTCT', 'LTCV', 'LTDA', 'LTFD', 'LTAC', 'LTAL', 'LTFG', 'LTFN', 'LTAO', 'LTCN', 'TR-0028']) {
    const field = await db.get(id);
    const aligned = await regions.align(field);
    assert.equal(aligned.regional, 'tr', id);
    assert.equal(aligned.elevationM, field.elevationM, id);
    const published = f => f.runways.map(r => [r.id, r.aIdent, r.bIdent, r.lengthM, r.widthM, r.surface,
      r.a.displacedM, r.b.displacedM, r.a.threshold, r.b.threshold, r.departureIdent, r.a.ldaM, r.b.ldaM, r.b.toraM]);
    assert.deepEqual(published(aligned), published(field), id);
    const pack = tr.runways.airports.find(f => f.icao === field.icao);
    for (const r of aligned.runways) for (const end of ['a', 'b']) {
      const native = pack.runways.flatMap(s => s.ends).find(e => e.ident === r[end + 'Ident']);
      const { x, z } = tr.grid.position(r[end]);
      assert.ok(Math.hypot(x - native.x, z - native.z) < .001, id);
      assert.equal(r[end].elevationM, native.endElevation ?? native.elevation, id);
      assert.equal(r[end].headingDeg, native.headingGeo, id);
    }
  }
  const izmir = await db.get('LTBJ');
  for (const other of [{ ...izmir, country: 'CY' }, { ...izmir, id: 'TR-9999', provenance: source },
    { ...izmir, id: 'TR-9999' }, { ...izmir, sourceId: '123' }, { ...izmir, type: 'closed' },
    { ...izmir, provenance: { source: izmir.provenance.source } },
    (await searchAirports('LTBJ', db))[0],
    { ...izmir, runways: [{ ...izmir.runways[0], a: igdir }] }]) {
    assert.equal(await regions.align(other), other);
  }
  console.log('PASS  surveyed regional ends retain the published runway set, displacement, surface and dimensions');

  for (const [query, id] of [['İzmir', 'LTBJ'], ['izmir adnan menderes', 'LTBJ'], ['Sırnak', 'LTCV'],
    ['Iğdır Bülent Aydın', 'LTCT'], ['Hakkari', 'LTCW'], ['Keşan', 'TR-0028']]) {
    const results = await searchAirports(query, db);
    assert.equal(results[0]?.id, id, query);
    assert.equal(results.filter(f => f.id === id).length, 1);
    assert.equal((await db.search(query, { by: 'name', country: 'TR', limit: 1 }))[0].id, id);
    assert.ok(!(await db.search(query, { country: 'US' })).some(f => f.id === id));
  }
  assert.equal(await db.get('LTFL'), null); // stable id remains TR-0028
  const kesan = await db.get('TR-0028');
  assert.equal(kesan.icao, 'LTFL');
  assert.deepEqual(await db.search('ltfl', { by: 'code' }), [kesan]);
  assert.deepEqual(await db.search('LTFL', { by: 'code', country: 'US' }), []);
  const { route } = await routeEntry(new URLSearchParams('from=LTFL&to=ADB'), db);
  assert.deepEqual(route.fields.map(f => f.id), ['TR-0028', 'LTBJ']);
  console.log('PASS  local names and Keşan alias resolve to the existing airport id');

  // Both report 2,300 m. The surveyed ends are 2,302.83 and 2,299.70 m apart.
  for (const [id, status] of [['LTCN', 'ok'], ['LTCU', 'short']]) {
    const field = await db.get(id);
    const [result] = await searchAirports(id, db);
    for (const f of [field, result, await regions.align(field)]) {
      assert.equal(runwaySuitability(f, airliner, 45).status, status, id);
      assert.equal(!!chooseStrip(f, airliner).strip, status === 'ok', id);
    }
  }
  console.log('PASS  metre checks at the 2,300 m boundary use both WGS84 space and published length');
}
