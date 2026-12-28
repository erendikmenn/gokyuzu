// node tests/world-catalog.test.mjs [--snapshot]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorldAirports, distanceM } from '../src/maps/world-airports/index.js';
import { catalogRoute, searchAirports } from '../src/maps/world/catalog.js';
import { createJourney } from '../src/maps/world/journey.js';
import { cellAt } from '../src/maps/world/cells.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { toEcef } from '../src/maps/world/geo.js';

const a = { lat: 41, lon: 29 }, b = { lat: 41.01, lon: 29 };
const strip = { aIdent: '01', bIdent: '19', geometry: 'precise', a, b, lengthM: 1110, widthM: 35 };
const field = { id: 'TR-123', ...a, iata: 'ABC', name: 'Alan', elevationM: null, runways: [strip] };
const lookup = (...rows) => searchAirports('abc', { search: async () => rows });
assert.deepEqual(await lookup(null, {}, ...[
  { id: 1 }, { id: '' }, { id: 'A B' }, { lat: -91 }, { lon: 181 }, { lat: NaN }, { iata: {} },
  { name: [] }, { elevationM: Infinity }, { runways: null },
].map(change => ({ ...field, ...change }))), []);
const bad = [{ geometry: 'estimated' }, { geometry: 'unknown' }, { estimatedEnd: 'b' }, { geometry: null },
  { a: undefined }, { b: a }, { b: { lat: Infinity, lon: 29 } }, { widthM: null }, { widthM: -5 },
  { lengthM: 4000 }, { lengthM: NaN }, { a: { lat: 42, lon: 29 }, b: { lat: 42.01, lon: 29 } }];
const [from, to] = await lookup(field, { ...field, ...b, id: 'TR-456', unlocated: [strip],
  runways: [null, ...bad.map(change => ({ ...strip, ...change }))] });
assert.equal(from.codes, 'TR-123 / ABC');
assert.deepEqual(to.runways, []);
assert.equal(from.runways.length, 1);
assert.notEqual(from.runways[0].a, a);
assert.equal(catalogRoute(from, from), null);
assert.equal(catalogRoute(from, { ...to, ...a }), null);
assert.equal(catalogRoute(from, null), null);
const pair = catalogRoute(from, to);
assert.deepEqual(pair.inCell(cellAt(from)), [from, to]);
assert.deepEqual(pair.inCell(cellAt({ lat: 0, lon: 0 })), []);
// Check both ends after projection. The game's preferred runway can come first.
function checkRunways(record, expected) {
  const grid = freeGrid(record);
  const { airport } = airportRecord(record, grid);
  assert.equal(airport.runways.length, expected.length);
  for (const strip of expected) {
    const runway = airport.runways.find(r => r.id === strip.aIdent + '/' + strip.bIdent);
    assert.equal(runway.width, strip.widthM);
    for (const [i, point] of [strip.a, strip.b].entries()) {
      const { x, z } = runway.ends[i];
      assert.ok(toEcef(point).distanceTo(toEcef(grid.inv(x, -z))) < .001);
    }
  }
}
checkRunways(from, [strip]);
checkRunways(to, []);
console.log('PASS  invalid fields, colocated fixes, hyphenated IDs and only precise chart geometry');

if (process.argv.includes('--snapshot')) {
  const db = createWorldAirports({ baseURL: '.cache/world-airports',
    loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
  for (const [start, end, codes] of [['ist', 'KJFK', ['LTFM', 'KJFK']], ['RJTT', 'syd', ['RJTT', 'YSSY']]]) {
    const [origin] = await searchAirports(start, db), [target] = await searchAirports(end, db);
    const route = catalogRoute(origin, target);
    assert.deepEqual(route.fields.map(f => f.id), codes);
    const flight = createJourney(...route.fields);
    for (const f of route.fields) {
      if (f === target) flight.seek(flight.route.distanceM);
      assert.ok(distanceM(flight.point, f) < .01);
      assert.equal(flight.point.altitudeM, 10668);
      const [mark] = route.inCell(cellAt(f));
      const strips = (await db.get(f.id)).runways.filter(r => r.geometry === 'precise' && r.widthM > 0);
      assert.ok(strips.length);
      checkRunways(mark, strips);
    }
    assert.ok(flight.arrived);
    console.log('PASS  snapshot overflight', ...route.fields.map(f => f.id + '/' + f.runways.length));
  }
}
