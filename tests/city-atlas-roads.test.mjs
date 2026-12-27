import assert from 'node:assert/strict';
import { roadMesh, roadSpans } from '../src/world-sf/city-atlas-roads.js';
import { attachDetails } from '../src/world-sf/city-atlas.js';
import { QUALITY } from '../src/core/quality.js';

const ring = { origin: [-325632, -335872], cells: [24] };
const flat = { getHeight: () => 8, isWater: () => false };
const band = (i, j) => j === 8 || j === 9 ? 24 : 0;
function spans(sample) {
  const out = [];
  roadSpans(sample, 0, 0, (...p) => out.push(p));
  return out;
}
assert.equal(spans(() => 0).length, 0);
assert.equal(spans(() => 31).length, 0);
assert.equal(spans((i, j) => i === 4 && j === 4 ? 30 : 0).length, 0);
assert.deepEqual(spans(band), Array.from({ length: 32 }, (_, i) => [i, 8.5, i + 1, 8.5]));
assert.deepEqual(spans((i, j) => band(j, i))[0], [8.5, 0, 8.5, 1]);
assert.ok(spans((i, j) => i === 12 ? 0 : band(i, j)).every(([a, , b]) => a !== 12 && b !== 12));
assert.ok(spans((i, j) => j % 4 ? 0 : 28).length <= 80);
const make = (terrain, fields = []) => roadMesh(band, 0, 0, ring, terrain, fields, null);
assert.equal(make({ ...flat, isWater: () => true }), null);
assert.equal(make({ ...flat, getHeight: x => x }), null);
assert.equal(make(flat, [{ x0: -330000, x1: -320000, z0: -340000, z1: -330000 }]), null);
const mesh = make(flat);
assert.equal(mesh.position.x, ring.origin[0] + 12);
assert.equal(mesh.geometry.index.count, 32 * 30 * 3);
assert.ok(mesh.geometry.attributes.normal.getY(0) > 0.99);
assert.ok(Math.abs(mesh.geometry.attributes.position.getY(0) - 8.12) < 1e-5);
mesh.geometry.dispose();

const update = () => {}, city = { update, setQuality() {} };
attachDetails({ terrain: { levelAt: () => 8 }, quality: QUALITY.low }, city);
assert.equal(city.update, update);
city.setQuality(QUALITY.medium);
assert.notEqual(city.update, update);
city.setQuality(QUALITY.low);
assert.equal(city.update, update);
console.log('PASS city arterial ridge, budget, ground and quality gating');
