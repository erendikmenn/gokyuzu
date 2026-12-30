// node tools/geo/world/verify-pavement.mjs
// CPU-only point tests against the installed Türkiye meshes. No renderer or movement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import aip from '../../../data/world/airfield-aip.json' with { type: 'json' };
import { gatePositions } from '../../../data/world/airfield-gates.js';
import { createWorldAirports } from '../../../src/maps/world-airports/index.js';
import { freeGrid } from '../../../src/maps/world/free-grid.js';
import { worldGate } from '../../../src/maps/world/game-gate.js';
import { regionCatalog } from '../../../src/maps/world/region-grid.js';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const db = createWorldAirports({ baseURL: '.cache/world-airports', loadJSON: read });
const regions = regionCatalog({ loadJSON: read });
const { grid } = await regions.read('tr');

function surfaces(code) {
  const root = 'assets/tr/airports/';
  const layout = read(root + code.toLowerCase() + '.json');
  assert.equal(layout.icao, code);
  const bytes = readFileSync(root + layout.bin);
  function array(name) {
    const [offset, count, type] = layout.arrays[name];
    const ArrayType = { f32: Float32Array, u16: Uint16Array, u32: Uint32Array }[type];
    return new ArrayType(bytes.buffer, bytes.byteOffset + offset, count);
  }
  function mesh(kind) {
    const name = 'surf.' + kind;
    if (!layout.arrays[name + '.i']) return () => false;
    const vertices = array(name + '.p'), indices = array(name + '.i');
    return ([x, z]) => {
      function side(i, j) {
        const a = 2 * i, b = 2 * j;
        return (vertices[b] - vertices[a]) * (z - vertices[a + 1]) -
          (vertices[b + 1] - vertices[a + 1]) * (x - vertices[a]);
      }
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2];
        const ab = side(a, b), bc = side(b, c), ca = side(c, a);
        if (Math.abs(ab + bc + ca) < 1e-5) continue;
        if (Math.min(ab, bc, ca) >= -1e-5 || Math.max(ab, bc, ca) <= 1e-5) return true;
      }
      return false;
    };
  }
  const main = mesh('runway'), secondary = mesh('runway2');
  const apron = mesh('apron'), taxi = mesh('taxiway');
  return { layout, runway: p => main(p) || secondary(p), parking: p => apron(p) || taxi(p) };
}

let strips = 0, samples = 0, marks = 0, entries = 0;
const rejected = [];
for (const id of Object.keys(aip.airfields)) {
  const field = await regions.align(await db.get(id));
  const { icao, elevationM } = field;
  assert.equal(field.regional, 'tr', id);
  const { layout, runway, parking } = surfaces(icao);
  const chart = freeGrid(field);
  function project(p) {
    const [x, north] = chart.fwd(p.lon, p.lat);
    return { x, z: -north };
  }
  function local(x, z) {
    const p = grid.position(chart.inv(x, -z));
    return [p.x - layout.origin[0], p.z - layout.origin[1]];
  }
  const runways = field.runways.map(r => ({ width: r.widthM, ends: [project(r.a), project(r.b)] }));
  for (const { width, ends: [a, b] } of runways) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    for (const d of [1, 55, length * .1, length * .25, length * .5, length * .75, length * .9, length - 55, length - 1]) {
      for (const side of [0, width * .46, -width * .46]) {
        const p = local(a.x + dx * d - dz * side, a.z + dz * d + dx * side);
        assert.ok(runway(p), id + ' ' + d + ' m / ' + side + ' m');
        samples++;
      }
    }
    strips++;
  }
  if (!Object.hasOwn(gatePositions, icao)) continue;
  const [ref, bridge, lon, lat] = gatePositions[icao];
  const { x, z } = grid.position({ lon, lat });
  const hits = layout.stands.filter(s =>
    Math.hypot(layout.origin[0] + s.x - x, layout.origin[1] + s.z - z) < .02);
  assert.equal(hits.length, 1, id);
  assert.equal(!!hits[0].jb, bridge, id);
  if (!['LTBJ', 'LTBU'].includes(icao)) assert.equal(hits[0].ref, icao === 'LTAC' ? '16' : ref, id);
  marks++;
  const gate = worldGate({ icao, elevation: elevationM, center: project(field), runways }, chart);
  if (!gate?.mapped) {
    rejected.push(id);
    continue;
  }
  assert.equal(gate.id, ref, id);
  for (let i = 0; i <= 91; i++) {
    const p = local(gate.stop.x + (gate.entry.x - gate.stop.x) * i / 91,
      gate.stop.z + (gate.entry.z - gate.stop.z) * i / 91);
    assert.ok(parking(p) && !runway(p), id + ' stand ' + ref + ' at ' + i);
  }
  entries++;
}
assert.deepEqual([strips, samples, marks, entries], [85, 2295, 53, 52]);
// LTAS stand 1 is published. The current model has too little clearance
// behind it and the PRKG chart gives no alternative inbound direction.
assert.deepEqual(rejected, ['LTAS']);
console.log('PASS  installed Türkiye pavement', { strips, samples, marks, entries, rejected });
