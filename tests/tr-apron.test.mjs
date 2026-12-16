import assert from 'node:assert/strict';
import { refineApron } from '../tools/geo/tr/apron/refine.mjs';

const mesh = {
  positions: new Float32Array([0, 0, 0, 40, 40, 40, 40, 0, 88, 0, 88, 8, 96, 8]),
  indices: new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6]),
  origin: [-14480, 3840], step: 8,
};
const test = sample => refineApron({ ...mesh, sample });
for (const sample of [() => 1, (x, z) => 50 + .02 * x - .01 * z, () => 0]) {
  const out = test(sample);
  assert.equal(out.contacts, 0);
  assert.deepEqual(out.positions, mesh.positions);
  assert.deepEqual(out.indices, mesh.indices);
}
assert.throws(() => test(() => NaN), /vertex/);
assert.throws(() => refineApron({ ...mesh, sample: () => 0, step: 0 }), /input/);
assert.throws(() => refineApron({ ...mesh, sample: () => 0, indices: [0, 1, 200] }), /index/);

const tent = (x, z) => {
  const a = (x + 14480 - 16) / 8, b = (z - 3840 - 16) / 8;
  return Math.max(0, 1 - Math.max(Math.abs(a), Math.abs(b), Math.abs(a - b)));
};
assert.deepEqual(test((x, z) => -tent(x, z)).indices, mesh.indices, 'no terrain protrusion');
assert.deepEqual(test((x, z) => .04 * tent(x, z)).indices, mesh.indices, 'below pavement clearance');
const out = test(tent);
assert.equal(out.contacts, 2);
assert.deepEqual(out.positions.slice(0, mesh.positions.length), mesh.positions);
assert.deepEqual(out.indices.slice(-3), mesh.indices.slice(-3), 'remote face remains untouched');
assert.deepEqual(test(tent), out, 'deterministic');
const again = refineApron({ ...mesh, ...out, sample: tent });
assert.equal(again.contacts, 0);
assert.deepEqual(again.positions, out.positions);
assert.deepEqual(again.indices, out.indices);

function check({ positions: p, indices: ids }) {
  const edges = new Map();
  let area = 0;
  for (let i = 0; i < ids.length; i += 3) {
    const [a, b, c] = ids.slice(i, i + 3);
    const d = (p[b*2 + 1] - p[a*2 + 1]) * (p[c*2] - p[a*2]) - (p[b*2] - p[a*2]) * (p[c*2 + 1] - p[a*2 + 1]);
    assert.ok(d > 0, 'clockwise, nondegenerate');
    area += d / 2;
    for (const [u, v] of [[a,b],[b,c],[c,a]]) {
      const edge = [Math.min(u, v), Math.max(u, v)].join(',');
      edges.set(edge, 1 + (edges.get(edge) || 0));
    }
  }
  assert.equal(area, 40*40 + 8*8/2);
  for (const [edge, n] of edges) {
    const [a, b] = edge.split(',').map(Number);
    const x = p[2*a], z = p[2*a + 1];
    const rim = x >= 88 || ((x === 0 || x === 40) && x === p[2*b]) ||
      ((z === 0 || z === 40) && z === p[2*b + 1]);
    assert.equal(n, rim ? 1 : 2, 'open or non-manifold edge ' + edge);
  }
}
check(out);
const transition = test((x, z) => tent(x + 8, z) - .2 * tent(x, z));
assert.equal(transition.contacts, 1);
assert.equal(transition.transitions, 1, 'neighbour follows the shared edge');
check(transition);

// This small face has no terrain grid corner inside it. The only high point
// on the long edge is where it crosses the diagonal of an 8 m terrain cell.
const diagonal = refineApron({ origin: [0, 0], step: 8, sample: (x, z) => 1 - Math.abs(x - z) / 8,
  positions: [1, 7, 7, 7, 7, 1], indices: [0, 1, 2] });
assert.equal(diagonal.contacts, 1);
assert.deepEqual([...diagonal.positions.slice(-2)], [4, 4]);
assert.equal(diagonal.indices.length, 6);
console.log('PASS selective apron refinement, shared joins, terrain diagonals, winding, bounds and safe repeat');
