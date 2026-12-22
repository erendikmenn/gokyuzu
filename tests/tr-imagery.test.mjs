import assert from 'node:assert/strict';
import { setImageLevels } from '../src/world-sf/terrain-tree.js';
import { terrainInset } from '../src/maps/tr-grid.js';

// tiles as [level, parent's number, inside İstanbul, picture]
const list = [[0, -1, 0, 1], [9, 0, 0, 1], [10, 1, 0, 1], [11, 2, 0, 1], [11, 2, 0, 1], [12, 4, 0, 1], [13, 5, 0, 1], [12, 4, 0, 1], [13, 7, 0, 0], [10, -1, 1, 1], [9, -1, 1, 1]];
const [root, shared, core, city, beach, pier, head, other, geometryOnly, ist, istSuburb] = list.keys();
for (const reverse of [false, true]) {
  const order = [...list.keys()];
  if (reverse) order.reverse();
  const at = new Map(order.map((k, n) => [k, n])), rows = order.map(k => list[k]);
  const place = (r, axis) => r[2] ? terrainInset[axis] << (r[0] - terrainInset.level) : 0;
  const tree = {
    count: rows.length, L: rows.map(r => r[0]), i: rows.map(r => place(r, 'i')), j: rows.map(r => place(r, 'j')),
    img: rows.map(r => r[3]), parent: rows.map(r => r[1] < 0 ? -1 : at.get(r[1])), imageLevel: rows.map(r => r[0]),
  };
  setImageLevels(tree, 11, terrainInset);
  assert.equal(tree.imageLevel[at.get(root)], 0);
  const available = (tile, offset) => !!list[tile][3] && tree.imageLevel[at.get(tile)] <= 11 + offset;
  for (const offset of [0, -1, -2]) {
    assert.equal(available(city, offset), offset === 0);
    assert.equal(available(ist, offset), offset === 0);
    assert.equal(available(istSuburb, offset), offset >= -1);
    assert.equal(available(geometryOnly, offset), false);
    assert.equal(available(head, offset), offset === 0);
    assert.equal(available(pier, offset), offset >= -1);
    assert.equal(available(beach, offset), true);
    assert.equal(available(other, offset), offset === 0);
  }
  assert.ok(available(shared, -2) && available(core, -2));
}

const legacy = { count: 9, L: [...Array(9).keys()], i: Array(9).fill(0), j: Array(9).fill(0), img: Array(9).fill(1), parent: [...Array(9).keys()].map(k => k - 1), imageLevel: [...Array(9).keys()] };
setImageLevels(legacy, 8);
assert.deepEqual(legacy.imageLevel, legacy.L);
console.log('PASS local detail keeps the existing quality caps in neighbouring branches and İstanbul');
