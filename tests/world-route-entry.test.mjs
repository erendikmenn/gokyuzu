// node tests/world-route-entry.test.mjs [--snapshot]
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

if (process.argv.includes('--snapshot')) {
  const loadJSON = async path => {
    assert.ok(!path.endsWith('/names.json'));
    return JSON.parse(await readFile(path, 'utf8'));
  };
  const db = createWorldAirports({ baseURL: '.cache/world-airports', loadJSON });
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
}
