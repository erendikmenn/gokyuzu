import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { coastRows, nightPairError } from '../src/world-sf/night_pair.js';
import { decodePngSize } from '../tools/deploy/night_pair_check.mjs';
import { MAP } from '../src/maps/tr.js';

const file = name => fileURLToPath(new URL('../'+name, import.meta.url));
const json = name => JSON.parse(readFileSync(file(name)));
const bad = insetBoxes => nightPairError({ insetBoxes, box: [0, 0, 100, 100], size: 512 }, 512, 512);
for (const malformed of [null, 0, [], [[0, 0, 10, 10]], Array(3).fill([1, 2, 3, Infinity]),
  Array(3).fill([5, 2, 3, 4]), Array(3).fill([0, 0, 10, 150])]) assert.ok(bad(malformed));
assert.equal(bad([[0, 0, 10, 10], [0, 20, 10, 30], [65, 66, 90, 99]]), '');
assert.ok(MAP.nightAtlas);

const coast = { origin: [1, 4], angle: Math.PI/2, span: [15, 8], uv: [.05, .34, .4, .12] };
const validate = item => nightPairError({ coast: item, insetBoxes: Array(3).fill([0, 0, 1, 1]),
  box: [0, 0, 100, 100], size: 512 }, 512, 512);
assert.equal(validate(coast), '');
for (const item of [null, {}, { ...coast, span: [0, 2] }, { ...coast, angle: NaN },
  { ...coast, uv: [0, 0, .7, .9] }, { ...coast, origin: [Infinity, 0] }]) {
  assert.ok(validate(item));
}
const [along, across] = coastRows(coast);
const value = (row, x, z) => row[0]*x + row[1]*z + row[2];
assert.ok(Math.abs(value(along, 1, 19)-1) < 1e-9);
assert.ok(Math.abs(value(across, -7, 4)-1) < 1e-9);

const base = 'assets/tr/';
if (existsSync(file(base+'packs.json'))) {
  const packs = json(base+'packs.json');
  const meta = json(base+'terrain/night_lights.json');
  for (const [directory, dimension] of [['terrain/', 4096], [packs.terrain.nightSmall, 2048]]) {
    const pair = base+directory+'night_lights';
    const m = json(pair+'.json');
    const { w, h } = decodePngSize(readFileSync(file(pair+'.png')));
    assert.equal(dimension, w);
    assert.equal(nightPairError(m, w, h), '');
    assert.deepEqual(m.insetBoxes, meta.insetBoxes);
    assert.deepEqual(m.coast, meta.coast);
    if (m.coast) {
      const [along, across] = coastRows(m.coast);
      const inside = ({ x, z }) => [along, across].every(row => Math.abs(value(row, x, z) - .5) < .48);
      assert.equal(MAP.cities.some(inside), false);
      assert.ok(inside({ x: -161946, z: 332069 }) && inside({ x: -166377, z: 330137 }));
    }
    assert.deepEqual(m.box, meta.box);
    for (const [i, c] of MAP.cities.entries()) {
      const [x, z, x1, z1] = m.insetBoxes[i];
      assert.ok(x < c.x && c.x < x1 && z < c.z && c.z < z1);
      assert.ok((x1-x)*2/w <= (dimension === 4096 ? 32 : 64), c.id+' light texel size');
    }
  }
  console.log('PASS Türkiye night imagery and packed phone variant match all three city bounds');
}
