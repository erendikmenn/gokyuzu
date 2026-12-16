import assert from 'node:assert/strict';
import { setImageLevels } from '../src/world-sf/terrain-address.js';
import { terrainInset } from '../src/maps/tr-grid.js';

function tile(L, parent = null, inset = null, img = true) {
  return { L, parent, inset, img, imageLevel: L };
}

for (const reverse of [false, true]) {
  const root = tile(0), shared = tile(8, root), core = tile(9, shared), city = tile(10, core);
  const beach = tile(10, core), pier = tile(11, beach), head = tile(12, pier);
  const other = tile(11, beach), geometryOnly = tile(12, other, null, false);
  const ist = tile(9, null, {}), istSuburb = tile(8, null, {});
  const nodes = [shared, core, city, beach, pier, head, other, geometryOnly, ist, istSuburb];
  setImageLevels(reverse ? nodes.reverse() : nodes, 10, terrainInset);
  assert.equal(root.imageLevel, 0);
  const available = (tile, offset) => tile.img && tile.imageLevel <= 10 + offset;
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
}

const legacy = Array.from({ length: 9 }, (_, l) => tile(l));
setImageLevels(legacy, 8);
assert.ok(legacy.every(n => n.L === n.imageLevel));
console.log('PASS local detail keeps the existing quality caps in neighbouring branches and İstanbul');
