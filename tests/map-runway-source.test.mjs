import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadMap, useMap, mapHooks } from '../src/maps/index.js';
import { loadRunways } from '../src/ui/shared.js';

Object.assign(mapHooks, { AIRPORTS:{}, AIRPORT_ORDER:[], BRIDGES:[], TIPS:[], TOUCH_TIPS:[], TOWERS:{}, setNavData(){} });
const reads = [];
const loader = { async loadJSON(path) {
  reads.push(path);
  return JSON.parse(await readFile(new URL('../' + path, import.meta.url)));
} };
const fields = new Set();
for (const id of ['sf', 'ist', 'sf', 'ist']) {
  const flight = await loadMap(id, loader);
  const selected = useMap(id);
  assert.equal(selected.runways, flight.runways);
  assert.equal(await loadRunways(), flight.runways);
  assert.ok(selected.runways.airports.length > 0);
  fields.add(selected.runways);
}
assert.equal(fields.size, 2);
assert.deepEqual(reads, ['data/sf/runways.json', 'data/ist/region.json', 'data/ist/runways.json']);
console.log('PASS HUD and flight instruments read the selected field list without a second download');
