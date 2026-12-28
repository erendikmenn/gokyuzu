// node tests/world-route-entry.test.mjs [--snapshot | --all]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { configureWidths, routeEntry, searchAirports } from '../src/maps/world/catalog.js';
import { cellAt } from '../src/maps/world/cells.js';
import { regionalWidths } from '../src/maps/world/widths.js';

const origin = { id: 'XX-01', icao: 'ABCD', iata: 'ABC', lat: 41, lon: 29, runways: [] };
const target = { id: '00A', lat: -33, lon: 151, runways: [], type: 'heliport' };
const fields = [origin, target, { ...target, id: 'ABC' }, { ...target, id: 'BAD', lat: 95 },
  { ...origin, id: 'PAD', icao: null, iata: 'DUO' }, { ...target, id: 'HUB', iata: 'DUO' }];
let reads = 0;
const directory = {
  async get(id) { reads++; return fields.find(f => f.id === id); },
  async search(code, options) {
    reads++;
    assert.deepEqual(options, { by: 'code', limit: 2 });
    return fields.filter(f => f.icao === code || f.iata === code);
  },
};
const open = (query, db = directory) => routeEntry(new URLSearchParams(query), db);
for (const query of ['from=ABC', 'to=ABC', 'from=&to=ABC', 'from=A&from=B&to=C', 'from=A&to=B&to=B',
  'from=../XX&to=00A', 'from=X--Y&to=ABC', 'from=New+York&to=ABC', 'from=' + 'A'.repeat(17) + '&to=B'])
  assert.match((await open(query)).error, /geçerli meydan kodu/);
assert.equal(reads, 0);
function ids({ route, error }) {
  assert.ok(route, error);
  return route.fields.map(f => f.id);
}
assert.deepEqual(ids(await open('from=+xx-01+&to=00a')), ['XX-01', '00A']);
assert.deepEqual(ids(await open('from=abcd&to=ABC')), ['XX-01', 'ABC']);
assert.match((await open('from=ABCD&to=XX-01')).error, /iki farklı/);
assert.match((await open('from=00A&to=ABC')).error, /iki farklı/); // same coordinates
for (const code of ['BAD', 'DUO', 'NONE'])
  assert.match((await open('from=' + code + '&to=00A')).error, /bulunamadı/);
assert.match((await open('from=XX-01&to=00A', { get() { throw Error('offline'); } })).error, /okunamadı/);
console.log('PASS  exact idents, ICAO, collisions, non-runway fields and invalid route links');

const all = process.argv.includes('--all');
if (all || process.argv.includes('--snapshot')) {
  const baseURL = '.cache/world-airports';
  const codes = new Map();
  const loadJSON = async path => {
    assert.ok(!path.endsWith('/names.json'));
    // The full sweep visits tiles in geographic order. Avoid repeatedly
    // parsing the same code shards as they rotate out of the reader cache.
    if (codes.has(path)) return codes.get(path);
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (all && path.includes('/codes/')) codes.set(path, data);
    return data;
  };
  const db = createWorldAirports({ baseURL, loadJSON });
  configureWidths(regionalWidths((await loadJSON('data/tr/airfields.json')).airfields));
  const { route } = await open('from=LTFM&to=KJFK', db);
  assert.deepEqual(ids({ route }), ['LTFM', 'KJFK']);
  assert.deepEqual((await open('from=ist&to=jfk', db)).route.fields, route.fields);
  for (const field of route.fields) {
    assert.deepEqual(route.inCell(cellAt(field)), [field]);
    assert.deepEqual(field, (await searchAirports(field.id, db))[0]);
    assert.ok(field.runways.length > 0);
  }
  assert.ok(route.fields[0].runways.some(r => r.widthM === 60));
  assert.deepEqual(ids(await open('from=RJTT&to=SYD', db)), ['RJTT', 'YSSY']);
  assert.deepEqual(ids(await open('from=IS-0016&to=LTBJ', db)), ['IS-0016', 'LTBJ']);
  assert.match((await open('from=NO-SUCH-ID&to=LTBJ', db)).error, /bulunamadı/);
  console.log('PASS  local snapshot, global destinations, IATA, chart cells and enriched runway widths');

  if (all) {
    const { revision, tiles, stats } = await db.manifest();
    let count = 0;
    for (const key of Object.keys(tiles)) {
      const rows = await loadJSON(baseURL + '/' + revision + '/tiles/' + key + '.json');
      for (const { id, lon } of rows) {
        const to = lon < 0 ? 'LTFM' : 'KJFK'; // avoid colocated endpoints
        const result = await open({ from: id, to }, db);
        assert.ok(result.route, id + ' ' + result.error);
        assert.deepEqual(ids(result), [id, to]);
        count++;
      }
    }
    assert.equal(count, stats.airports.kept);
    console.log('PASS  all', count, 'catalog idents resolve to their own records');
  }
}

// Exercise the public map entry point, including its lazy data module and
// retry, instead of checking a second URL parser on a separate page.
const { gameDirectory } = await import('./world-game-directory.mjs');
const { setupPage } = await import('./small-dom.mjs');
const saves = { 'gokyuzu.world-route': '{"v":1,"id":"date"}', 'irtifa.world.service.1': '{"v":1,"mode":"full"}',
  'gokyuzu.long-haul': 'untouched' };
const page = setupPage({ search: '?map=world&from=ltfm&to=kjfk&telemetry=0', store: saves });
document.baseURI = location.href;
globalThis.irtifaStageGame = true;
const archive = gameDirectory();
let fail = true;
const unexpected = [];
globalThis.fetch = async (url, options) => {
  const { origin, pathname } = new URL(url, document.baseURI);
  if (origin !== location.origin || options?.credentials !== 'omit' || !pathname.startsWith('/js/dunya-2712-v1/')) {
    unexpected.push(String(url));
    throw Error('Unexpected fetch');
  }
  return archive.respond(pathname, options.headers?.Range, path => fail && path === 'manifest.json' ? 503 : 0);
};
const { MAPS, loadMap, pickMap } = await import('../src/maps/index.js');
const start = () => loadMap(pickMap(new URLSearchParams(location.search)));
assert.deepEqual(archive.reads, []);
await assert.rejects(start(), /Map 503/);
assert.equal(MAPS.world.field, undefined);
fail = false;
const { map, spawns, runways } = await start();
assert.equal(map, MAPS.world);
assert.deepEqual(map.fields.map(f => f.id), ['LTFM', 'KJFK']);
assert.equal(archive.reads.filter(p => p === 'manifest.json').length, 2);
assert.equal(archive.reads.filter(p => p.includes('/tiles/')).length, 2);
assert.equal(runways.airports.length, 2);
assert.ok(runways.airports.every(a => a.runways.length === 1));
assert.ok(spawns.some(s => s.final));
for (const to of ['LTFM', 'LTFD', 'NOT-FOUND']) {
  await assert.rejects(map.selectAirport('LTFM', to), /pisti|bulunamadı/);
  assert.equal(map.spawns, spawns);
  assert.equal(map.runways, runways);
}
const { loadWorldMap } = await import('../src/maps/world/game-map.js');
for (const [query, expected] of [
  ['from=rjtt&to=yssy', ['RJTT', 'YSSY']],
  ['from=KJFK&to=KJFK', ['KJFK']],
  ['from=KJFK&to=RJTT&to=YSSY', ['KJFK']],
  ['from=LTFM&from=KJFK', ['LTFM']],
  ['from=NOT-FOUND&to=LTFD', ['LTFM']],
]) {
  location.search = '?' + query;
  const loaded = await loadWorldMap({}, {}, () => {});
  assert.deepEqual(loaded.map.fields.map(f => f.id), expected, query);
}
assert.ok(!archive.reads.some(p => p.endsWith('names.json')));
assert.deepEqual(Object.fromEntries(page.store), saves);
assert.deepEqual(unexpected, []);
console.log('PASS  staged map link, range retry, duplicate and unusable destinations, untouched saves');
