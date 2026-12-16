import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { network } from '../tools/geo/tr/route-network.mjs';
import { buildSpawns, cities } from '../src/maps/tr.js';
import { terrainInset } from '../src/maps/tr-grid.js';
import { terrainKey, insetTile } from '../src/world-sf/terrain-address.js';

const read = path => new URL('../' + path, import.meta.url);
const runways = JSON.parse(readFileSync(read('data/tr/runways.json')));
const { hubs, routes } = network(runways);
const departures = buildSpawns(runways).filter(s => !s.final);
assert.deepEqual(hubs.map(h => h.id), cities.map(c => c.id));
assert.equal(routes.length, departures.length * (cities.length - 1) * 2);
for (const d of departures) {
  for (const c of cities) {
    if (d.city === c.id) continue;
    const pair = routes.filter(r => r.from === d.id && r.to === c.id);
    assert.deepEqual(pair.map(r => r.kind), ['airliner', 'helicopter']);
    for (const r of pair) {
      assert.deepEqual(r.points[0], [Math.round(d.x), Math.round(d.z)]);
      assert.ok(r.points.length >= 6 && r.points.flat().every(Number.isFinite));
    }
  }
}
console.log('PASS regional bake follows', routes.length, 'game routes and', hubs.length, 'hubs');

const index = read('assets/tr/terrain/index.json');
if (existsSync(index)) {
  const { rootMinX, rootMinZ, rootSize, nodes } = JSON.parse(readFileSync(index));
  const cells = new Map(nodes.map(n => [terrainKey(...n), n]));
  const tested = new Set();
  const step = rootSize >> 8;
  for (const { from, to, points } of routes) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1], dx = points[i][0] - x, dz = points[i][1] - z;
      const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 500));
      for (let k = 0; k <= count; k++) {
        const a = Math.floor((x - rootMinX + dx * k / count) / step);
        const b = Math.floor((z - rootMinZ + dz * k / count) / step);
        if (insetTile(terrainInset, 8, a, b)) continue;
        const id = terrainKey(8, a, b);
        if (tested.has(id)) continue;
        const cell = cells.get(id);
        assert.ok(cell, `${from} → ${to} missing regional tile ${a}/${b}`);
        if (cell[7] !== 2) {
          assert.equal(cell[8], 1, `${from} → ${to} missing L8 photography at ${a}/${b}`);
        }
        tested.add(id);
      }
    }
  }
  console.log('PASS complete L8 coverage over', tested.size, 'non-inset route cells');
}
