// tools/geo/airport-footings.mjs: no airport building hangs in the air where the ground falls away from its anchor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { footing, widen } from '../tools/geo/airport-footings.mjs';
import { bendLine } from '../tools/geo/tr/airfields-refine.mjs';
import { terrainSurface } from '../tools/geo/airport_refine.mjs';

const box = [[-10, -5], [10, -5], [10, 5], [-10, 5]];

test('a footing closes the gap under the low walls and leaves the others alone', () => {
  const ground = (x) => (x > 0 ? -x * 0.8 : 0);   // 8 m lower at the east wall
  const faces = footing('b', [box], ground).faces;
  assert.equal(footing('b', [box], () => -2.9), null, 'the walls reach 3 m down themselves');
  assert.equal(footing('b', [box], ground, 16), null, 'a deep foundation is there already');
  for (const { points: [a, b, c, d] } of faces) {
    assert.ok(c[1] > -3 && d[1] > -3, 'laps over the lower edge of the wall');
    for (const p of [a, b]) assert.ok(p[1] <= Math.min(ground(p[0]), -3) - 0.29, 'ends in the ground');
  }
  const east = faces.filter((f) => f.points.every((p) => p[0] > 10)), west = faces.filter((f) => f.points.every((p) => p[0] <= 0));   // (level there)
  assert.ok(east.length >= 5 && west.length === 0, `${east.length} ${west.length}`);
});

test('the footing stands proud of the wall, whichever way the outline turns', () => {
  for (const ring of [box, box.slice().reverse()]) for (const [x, z] of widen(ring, 0.06)) assert.ok(Math.abs(Math.abs(x) - 10.06) < 1e-9 && Math.abs(Math.abs(z) - 5.06) < 1e-9, `${x} ${z}`);
});

test('a fence gets posts where the ground bends, and only there', () => {
  const bank = (x) => (x < 15 ? 6 : x > 21 ? 3 : 6 - (x - 15) / 2), flat = [[0, 0], [60, 0]];
  assert.deepEqual(bendLine(flat, () => 3), flat);
  const line = bendLine(flat, bank);
  assert.deepEqual([line[0], line.at(-1)], [[0, 0], [60, 0]]);
  for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.05) {
    const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, y = bank(line[i - 1][0]) + (bank(line[i][0]) - bank(line[i - 1][0])) * t;
    assert.ok(Math.abs(y - bank(x)) < 0.3, `${x}: ${y - bank(x)}`);
  }
});

const dir = new URL('../assets/ist/', import.meta.url);
test('Istanbul: every building reaches the ground all around', { skip: !fs.existsSync(new URL('airports/ltfm_buildings.glb', dir)) || !fs.existsSync(new URL('terrain/hz', dir)) }, () => {
  const g = terrainSurface(new URL('terrain', dir).pathname);
  for (const id of ['ltfm', 'ltfj', 'ltba']) {
    const meta = JSON.parse(fs.readFileSync(new URL(`airports/${id}.json`, dir))), b = fs.readFileSync(new URL(`airports/${id}_buildings.glb`, dir)), gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), [ox, oz] = meta.origin;
    const low = (n) => Math.min(0, ...[n, ...(n.children || []).map((i) => gltf.nodes[i])].flatMap((q) => (gltf.meshes[q.mesh]?.primitives ?? []).map((p) => gltf.accessors[p.attributes.POSITION].min[1])));
    let seen = 0;
    for (const n of gltf.scenes[0].nodes.map((i) => gltf.nodes[i])) {
      const s = meta.buildings.find((q) => n.name?.endsWith('_' + q.id) && !n.name.startsWith('sign_') && !(q.minh > 0)); if (!s || n.rotation) continue;
      const base = g(n.translation[0] + ox, n.translation[2] + oz) + low(n); seen++;
      for (const [x, z] of s.poly) assert.ok(g(x + ox, z + oz) > base - 0.1, `${id} ${s.id}: ${(base - g(x + ox, z + oz)).toFixed(1)} m in the air`);
    }
    assert.ok(seen > 100, `${id}: ${seen} buildings`);
  }
});
