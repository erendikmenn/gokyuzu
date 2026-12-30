// Small synthetic directory in the format of tools/geo/world/build.py. No local CSVs or server needed.
import assert from 'node:assert/strict';
import { createWorldAirports, distanceM } from '../src/maps/world-airports/index.js';

const revision = 'a'.repeat(64), provenance = { source: 'OurAirports' };
const field = (id, lat, lon, country) => ({ id, lat, lon, country, elevationM: null, runways: [] });
const files = {
  'manifest.json': { schema: 1, revision, provenance, tileDegrees: 4, codes: ['A', 'B', 'X'],
    tiles: { 1980: 2, 2069: 1, 2025: 1, 3960: 1 }, countries: { TR: [1980, 2069], XY: [1980, 2025, 3960] } },
  'tiles/1980.json': [{ ...field('B', 0, -179.98, 'TR'), name: 'Batı Iğdır' }, field('C', 0, -179.97, 'XY')],
  'tiles/2069.json': [{ ...field('A', 0, 179.995, 'TR'), icao: 'XXXX', iata: 'ABC', name: 'İstanbul – Gökçen' }],
  'tiles/2025.json': [field('ZERO', 0, 0, 'XY')],
  'tiles/3960.json': [field('NORTH', 89.99, -180, 'XY')],
  'codes/A.json': [['ABC', 'A', 'TR', 2069, 0], ['A', 'A', 'TR', 2069, 1]],
  'codes/B.json': [['B', 'B', 'TR', 1980, 1]],
  'codes/X.json': [['XXXX', 'A', 'TR', 2069, 0]],
  'names.json': [['Batı Iğdır', 'B', 'TR', 1980], ['İstanbul – Gökçen', 'A', 'TR', 2069], ['Gökçen', 'C', 'XY', 1980]],
};
const requests = [];
function reader() {
  requests.length = 0;
  return createWorldAirports({ baseURL: 'fixture', loadJSON: async path => {
    const file = path === 'fixture/manifest.json' ? 'manifest.json' : path.slice(('fixture/' + revision + '/').length);
    requests.push(file);
    return structuredClone(files[file]);
  } });
}
const ids = fields => fields.map(f => f.id);
const origin = { lat: 0, lon: 180, radiusKm: 4 };
{
  const db = reader();
  assert.deepEqual(requests, []);
  const [east, west] = await Promise.all([db.nearby(origin), db.nearby({ ...origin, lon: -180 })]);
  assert.deepEqual(ids(east), ['A', 'B', 'C']);
  assert.deepEqual(west, east);
  assert.equal(east[0].provenance.source, 'OurAirports');
  assert.ok(Math.abs(east[0].distanceM - 556) < 1);
  assert.deepEqual(ids(await db.nearby({ ...origin, radiusKm: 1 })), ['A']);
  assert.deepEqual(ids(await db.nearby({ ...origin, limit: 2 })), ['A', 'B']);
  assert.deepEqual(requests.sort(), ['manifest.json', 'tiles/1980.json', 'tiles/2069.json']);
  console.log('PASS  lazy loading, shared requests, date line, distance, radius and limit');
}
{
  const db = reader();
  assert.deepEqual(ids(await db.nearby({ ...origin, country: 'xy' })), ['C']);
  assert.deepEqual(await db.nearby({ ...origin, country: 'ZZ' }), []);
  assert.deepEqual(requests, ['manifest.json', 'tiles/1980.json']);
  assert.deepEqual(ids(await db.nearby({ lat: 90, lon: 0, radiusKm: 2 })), ['NORTH']);
  assert.deepEqual(ids(await db.nearby({ lat: 0, lon: 0, radiusKm: 0 })), ['ZERO']);
  assert.ok(Number.isFinite(distanceM(origin, { lat: 0, lon: 0 })));
  assert.equal(distanceM({ lat: -90, lon: -12 }, { lat: -90, lon: 150 }), 0);
  console.log('PASS  country pruning, mixed tiles, polar cap, origin and antipodes');
}
{
  const db = reader();
  for (const bad of [{ lat: null }, { lon: NaN }, { lon: 181 }, { radiusKm: -1 }, { radiusKm: Infinity },
    { country: '__proto__' }, { limit: 0 }, { limit: 1.5 }]) await assert.rejects(db.nearby({ ...origin, ...bad }), RangeError);
  assert.deepEqual(requests, []);
  let n = 0;
  const retry = createWorldAirports({ loadJSON: async () => ++n === 1 ? {} : files['manifest.json'] });
  await assert.rejects(retry.manifest(), /Invalid/);
  assert.equal((await retry.manifest()).revision, revision);
  console.log('PASS  invalid queries do no I/O and a failed load can be retried');
}
{
  const db = reader();
  assert.deepEqual(await db.search(null), []);
  assert.deepEqual(await db.search('  '), []);
  assert.deepEqual(requests, []);
  assert.deepEqual(ids(await db.search(' abc ')), ['A']);
  assert.deepEqual(ids(await db.search('xxxx')), ['A']);
  assert.equal(await db.get('ABC'), null);
  assert.equal((await db.get('a')).id, 'A');
  assert.deepEqual(await db.search('abc', { country: 'xy', by: 'code' }), []);
  assert.deepEqual(requests, ['manifest.json', 'codes/A.json', 'tiles/2069.json', 'codes/X.json']);
  assert.deepEqual(ids(await db.search('istanbul gokcen')), ['A']);
  assert.deepEqual(ids(await db.search('GÖKÇEN')), ['C', 'A']);
  assert.deepEqual(ids(await db.search('gokcen', { country: 'TR' })), ['A']);
  assert.deepEqual(ids(await db.search('igdir')), ['B']);
  assert.deepEqual(ids(await db.search('tanbul')), ['A']);
  assert.deepEqual(ids(await db.search('gokcen', { by: 'name', limit: 1 })), ['C']);
  assert.equal(requests.filter(f => f === 'names.json').length, 1);
  await assert.rejects(db.search('A', { by: 'invalid' }), RangeError);
  console.log('PASS  exact IATA, ICAO and id, lazy name index, Turkish letters, ranking and country');
}
{
  const db = reader();
  files['codes/A.json'].unshift(['ABC', 'ABC', 'XY', 1980, 1]);
  files['tiles/1980.json'][1].id = 'ABC';
  assert.deepEqual(ids(await db.search('abc')), ['A', 'ABC']);
  assert.equal((await db.get('ABC')).country, 'XY');
  console.log('PASS  an unrelated local ident cannot hide an IATA match');
}
