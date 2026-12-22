import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { assetsAt } from '../src/maps/tr-grid.js';

const file = path => new URL('../'+path, import.meta.url);
const data = path => JSON.parse(readFileSync(file(path)));
const own = 'assets/tr/';
const base = (x, z) => assetsAt(x, z) || own;
assert.equal(base(0, 0), 'assets/ist/');
assert.equal(base(332000, 106000), own);
assert.equal(base(-154000, 290000), own);
if (existsSync(file(own+'city/index.json'))) {
  const city = data(own+'city/index.json');
  const packs = data(own+'packs.json');
  const trees = data(own+'city/'+city.trees);
  const totals = { ank: 0, izm: 0, ist: 0, country: 0 };
  const around = (x, z, u, v) => Math.hypot(x-u, z-v) < 45000;
  for (const level of city.levels) {
    const seen = new Set();
    for (const tile of level.tiles) {
      const { i, j, minX: x, minZ: z } = tile;
      const root = base(x, z);
      assert.equal(root, base(i*level.size, j*level.size));
      const key = i+'_'+j;
      assert.ok(!seen.has(key));
      seen.add(key);
      const url = root+'city/'+level.dir+'/'+key+'.glb';
      assert.equal(statSync(file(url)).size, tile.bytes);
      if (level.level === 0) totals[root !== own ? 'ist' : around(x, z, 332000, 106000) ? 'ank' : around(x, z, -154000, 290000) ? 'izm' : 'country'] += tile.buildings;
      if (root === own && around(x, z, 332000, 106000)) assert.ok(tile.ground > 600, 'include plateau height in LOD requests');
    }
  }
  assert.ok(totals.ank > 100000 && totals.izm > 200000 && totals.ist > 400000);
  for (const key of city.obstacles.tiles) {
    const [i, j] = key.split('_').map(Number);
    const root = base(i*city.obstacles.size, j*city.obstacles.size);
    assert.ok(existsSync(file(root+'city/'+city.obstacles.dir+'/'+key+'.bin.gz')));
  }
  let regional = 0;
  for (const t of trees.tiles) {
    const root = base(t.i*trees.size, t.j*trees.size);
    const name = '/'+t.i+'_'+t.j+'.bin';
    const size = statSync(file(root+'city/trees'+name)).size;
    assert.equal(size, 16+t.n*12);
    for (const low of packs.city.treesLow) {
      assert.equal(low.tiles, trees.tiles.length);
      assert.ok(statSync(file(root+low.dir+name)).size <= size);
    }
    if (root === own) regional += t.n;
  }
  assert.ok(regional > 1000000);
  console.log('PASS regional city layers', totals, regional, 'additional trees,', city.obstacles.tiles.length, 'collision sectors');
}
