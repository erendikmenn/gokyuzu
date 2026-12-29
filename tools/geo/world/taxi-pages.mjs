// Build the independent airport centre-line pages from the same z14 vector
// tiles as World. No downloaded imagery or runtime navigation API required.
// node tools/geo/world/taxi-pages.mjs OUT BASE/map.json BASE/map [BATCH/pages.json ...]
// Stand expansion on a compact snapshot (full polygons live in survey52):
// node tools/geo/world/taxi-pages.mjs --survey OUT BASE/map.json BASE/local-files.json
// The output is a derivative database. © OpenStreetMap contributors /
// OpenMapTiles / OpenFreeMap, ODbL 1.0. See NOTICE.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { gatePositions } from '../../../data/world/airfield-gates.js';
import { airfieldPlans } from '../../../data/world/airfield-plans.js';
import { airportGeometry } from '../../../src/maps/world/airport-geometry.js';
import { taxiChart } from './taxi-geometry.mjs';

const survey = process.argv[2] === '--survey';
const [out, index, base, ...extra] = process.argv.slice(survey ? 3 : 2);
assert.ok(out && index && base, 'Expected output, World index, map directory, optional page manifests');
const tiles = new Map(), cache = new Map();
const digest = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 24);
function include(file, dir) {
  for (const [name, slot] of Object.entries(JSON.parse(readFileSync(file)))) {
    if (!/^osm\/\d+-\d+$/.test(name)) continue;
    const [hash, offset, length] = slot;
    assert.match(hash, /^[0-9a-f]{24}$/);
    assert.ok(Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(length) && length > 0);
    tiles.set(name.slice(4), { dir, hash, offset, length });
  }
}
let source;
if (survey) {
  assert.equal(extra.length, 0, 'Use one compact snapshot with a single local files manifest');
  const { standSource } = await import('../../qa/stand-source.mjs');
  source = await standSource({ map: index, files: base });
} else {
  include(index, base);
  for (const path of extra) include(path, dirname(path));
}

function vector({ dir, hash, offset, length }) {
  let page = cache.get(hash);
  if (!page) {
    page = readFileSync(join(dir, hash + '.bin'));
    assert.equal(digest(page), hash);
    if (cache.size >= 8) cache.delete(cache.keys().next().value);
    cache.set(hash, page);
  }
  assert.ok(offset + length <= page.length);
  return gunzipSync(page.subarray(offset, offset + length), { maxOutputLength: 6000000 });
}

function planAt(x, y) {
  const slot = tiles.get(x + '-' + y);
  return slot && airportGeometry(vector(slot), { x, y, size: 1024 });
}

mkdirSync(out, { recursive: true });
const pages = {};
let chunks = [], size = 0, count = 0;
function flush() {
  if (!chunks.length) return;
  const data = Buffer.concat(chunks.map(c => c.bytes));
  const hash = digest(data);
  writeFileSync(join(out, hash + '.bin'), data);
  for (const { id, offset, bytes } of chunks) pages['taxi/' + id] = [hash, offset, bytes.length];
  count += data.length;
  size = 0; chunks = [];
}
const ids = survey ? Object.keys(JSON.parse(readFileSync(new URL('../../../data/world/stand-lines.json', import.meta.url)))).sort() : Object.keys(gatePositions);
for (const id of ids) {
  const [, , lon, lat] = gatePositions[id];
  // The Guarulhos resident plan includes the surveyed 511 service alley.
  if (Object.hasOwn(airfieldPlans, id) || id==='SBGR') continue;
  const data = taxiChart(id, lon, lat, source?.planAt ?? planAt);
  if (survey) assert.ok(data?.lines?.length, 'Missing taxi path for ' + id);
  if (!data) continue;
  const bytes = gzipSync(JSON.stringify(data), { level: 9 });
  assert.ok(bytes.length <= 512 * 1024, 'Taxi page too large for ' + id);
  if (size + bytes.length > 4000000) flush();
  chunks.push({ id, offset: size, bytes });
  size += bytes.length;
  console.log(id, data.lines.length, 'lines', bytes.length, 'compressed bytes');
}
flush();
if (survey) assert.equal(Object.keys(pages).length, ids.length);
writeFileSync(join(out, 'pages.json'), JSON.stringify(pages));
console.log('Packed', Object.keys(pages).length, 'airport charts in', count, 'bytes');
