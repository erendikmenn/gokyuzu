// Build the independent airport centre-line pages from the same z14 vector
// tiles as World. No downloaded imagery or runtime navigation API required.
// node tools/geo/world/taxi-pages.mjs OUT BASE/map.json BASE/map [BATCH/pages.json ...]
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
import { worldAirfieldPlan } from '../../../src/maps/world/world-airfield-plans.js';
import { projectTaxiChart } from '../../../src/maps/world/taxi-chart.js';
import { freeGrid } from '../../../src/maps/world/free-grid.js';

const [out, index, base, ...extra] = process.argv.slice(2);
assert.ok(out && index && base, 'Expected output, World index, map directory, optional page manifests');
const tiles = new Map(), cache = new Map(), N = 16384, D = Math.PI/180;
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
include(index, base);
for (const path of extra) include(path, dirname(path));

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

function chart(id, lon, lat) {
  const grid = freeGrid({ lon, lat });
  const tx = Math.floor((lon + 180) / 360 * N), ty = Math.floor((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) * N / 2);
  const lines = [], aprons = [];
  // Regional ground and resident airport plans have their own pavement.
  const stream = !worldAirfieldPlan(id) && !['KOAK','LTBA','LTFJ'].includes(id);
  // Include all thresholds even if the terminal sits towards one runway end.
  // Never join disconnected components or interpolate an absent tile here.
  for (let u = tx - 4; u <= tx + 4; u++) for (let y = ty - 4; y <= ty + 4; y++) {
    const x = (u + N) % N;
    const slot = tiles.get(x + '-' + y);
    if (!slot) continue;
    const plan = airportGeometry(vector(slot), { x, y, size: 1024 });
    function project(line, near = false) {
      const path = [];
      let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
      for (let i = 0; i < line.length; i += 2) {
        const lng = (x + line[i] / 4096) * 360 / N - 180;
        const phi = Math.atan(Math.sinh(Math.PI * (1 - (y + line[i+1] / 4096) * 2 / N))) / D;
        const [u,v] = grid.fwd(lng, phi);
        if (Math.hypot(u,v) > 8000) return null;
        if (near) {
          left=Math.min(left,u); right=Math.max(right,u);
          top=Math.min(top,v); bottom=Math.max(bottom,v);
        }
        path.push(Math.round(lng * 1e7), Math.round(phi * 1e7));
      }
      if (near && (left>520 || right< -520 || top>520 || bottom< -520)) return null;
      return path;
    }
    for (const line of plan?.taxi || []) {
      const path=project(line);
      if (path?.length >= 4) lines.push(path);
    }
    // Retain the original rings, including their holes. Just the apron
    // neighbourhood belongs in this airport's immutable taxi page.
    if (stream) for (const polygon of plan?.apron || []) {
      const rings=polygon.map((ring,i)=>project(ring,i===0));
      if (rings.length && rings.every(r=>r?.length>=6)) aprons.push(rings);
    }
  }
  if (!lines.length) return;
  const data = { v: 1, id, lines };
  if (aprons.length) data.aprons=aprons;
  projectTaxiChart(data, { icao: id, x: 0, z: 0 }, grid);
  return data;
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
for (const [id, [, , lon, lat]] of Object.entries(gatePositions)) {
  // The Guarulhos resident plan includes the surveyed 511 service alley.
  if (Object.hasOwn(airfieldPlans, id) || id==='SBGR') continue;
  const data = chart(id, lon, lat);
  if (!data) continue;
  const bytes = gzipSync(JSON.stringify(data), { level: 9 });
  if (size + bytes.length > 4000000) flush();
  chunks.push({ id, offset: size, bytes });
  size += bytes.length;
  console.log(id, data.lines.length, 'lines', bytes.length, 'compressed bytes');
}
flush();
writeFileSync(join(out, 'pages.json'), JSON.stringify(pages));
console.log('Packed', Object.keys(pages).length, 'airport charts in', count, 'bytes');
