import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { coastRows, nightPairError } from '../src/world-sf/night_pair.js';
import { decodePngSize } from '../tools/deploy/night_pair_check.mjs';
import { tileSet } from '../src/world-sf/night_rings.js';
import { MAP } from '../src/maps/tr.js';
import { labels } from '../src/maps/tr-places.js';

const file = name => fileURLToPath(new URL('../'+name, import.meta.url));
const json = name => JSON.parse(readFileSync(file(name)));
const rings = { path: 'night/', tile: 512, cells: [24, 96], origin: [-325632, -335872], levels: 31, tiles: [[3, 1, 2], []] };
const bad = r => nightPairError({ rings: r, rows: 60, box: [0, 0, 100, 100], size: 512 }, 512, 512);
assert.equal(bad(rings), '');
for (const malformed of [null, 0, { ...rings, path: '../x/' }, { ...rings, path: 'https://a/' }, { ...rings, tile: 500 }, { ...rings, cells: [24] },
  { ...rings, origin: [0, NaN] }, { ...rings, tiles: [[1, 2], []] }, { ...rings, tiles: [[1, 2, -3], []] }, { ...rings, tiles: [[]] }]) assert.ok(bad(malformed), JSON.stringify(malformed));
assert.ok(MAP.nightAtlas);

const coast = { origin: [1, 4], angle: Math.PI/2, span: [15, 8], uv: [.05, .34, .4, .12] };
const validate = item => nightPairError({ coast: item, rings, rows: 60,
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
  for (const [directory, dimension] of [['terrain/', 2048], [packs.terrain.nightSmall, 1024]]) {
    const pair = base+directory+'night_lights';
    const m = json(pair+'.json');
    const { w, h } = decodePngSize(readFileSync(file(pair+'.png')));
    assert.equal(dimension, w);
    assert.equal(nightPairError(m, w, h), '');
    assert.deepEqual(m.rings, meta.rings);
    assert.deepEqual(m.coast, meta.coast);
    assert.deepEqual(m.box, meta.box);
    assert.ok(Math.abs(m.rows/m.size - meta.rows/meta.size) < 1e-9);
    if (m.coast) {
      const [along, across] = coastRows(m.coast);
      const inside = ({ x, z }) => [along, across].every(row => Math.abs(value(row, x, z) - .5) < .48);
      assert.equal(MAP.cities.some(inside), false);
      assert.ok(inside({ x: -161946, z: 332069 }) && inside({ x: -166377, z: 330137 }));
      assert.ok(m.coast.uv[1]*2*m.size > m.rows + 8, 'the coast lies below the country');
    }
  }
  // every listed tile is there and only those, and the towns are lit: the brightest light within 1.5 km of the centre
  const { tile, cells: [fine], origin: [x0, z0], tiles } = meta.rings, S = tile*fine, sets = tiles.map(tileSet);
  for (const [ring, set] of sets.entries()) {
    const names = readdirSync(file(base+'terrain/night/'+ring)).filter(n => n.endsWith('.bin'));
    assert.equal(names.length, set.size, 'ring '+ring);
    for (const n of names) { const [i, j] = n.split('.')[0].split('_').map(Number); assert.ok(set.has(i*65536+j), n); }
  }
  let lit = 0;
  const read = (ring, i, j) => inflateSync(readFileSync(file(`${base}terrain/night/${ring}/${i}_${j}.bin`)));
  for (const [kind, name, x, z] of labels.filter(l => l[0] === 'hub' || l[0] === 'city')) {
    const i = Math.floor((x-x0)/S), j = Math.floor((z-z0)/S);
    assert.ok(sets[0].has(i*65536+j), name+' has a light tile');
    const t = read(0, i, j), u = Math.floor((x-x0)/fine)-i*tile, v = Math.floor((z-z0)/fine)-j*tile;
    assert.equal(t.length, tile*tile*2);
    let most = 0;
    for (let b = Math.max(0, v-60); b < Math.min(tile, v+60); b++) for (let a = Math.max(0, u-60); a < Math.min(tile, u+60); a++) most = Math.max(most, t[b*tile+a], t[tile*tile+b*tile+a]);
    assert.ok(most > (kind === 'hub' ? 15 : 6) && most <= 31, `${kind} ${name}: ${most}`);
    lit++;
  }
  assert.ok(lit > 150, 'towns looked at: '+lit);
  console.log('PASS Türkiye night lights:', sets[0].size, '+', sets[1].size, 'tiles,', lit, 'towns lit');
}
