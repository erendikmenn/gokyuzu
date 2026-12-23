import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { insetTile, imageryUrl, terrainKey, fileLevel } from '../src/world-sf/terrain-address.js';
import { parseTree } from '../src/world-sf/terrain-tree.js';
import { NS, WB, heightFileOf, decodeTile, parseHeightFile } from '../src/world-sf/terrain-heights.js';
import { createTreeMirror } from '../src/world-sf/terrain-sampler.js';
import { terrainInset as inset } from '../src/maps/tr-grid.js';

const read = path => new URL('../' + path, import.meta.url);
const path = 'assets/tr/terrain/';

export function loadRegionalTerrain() {
  const data = inflateSync(readFileSync(read(path + 'index.bin')));
  const tree = parseTree(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
  const index = tree.header;
  const { rootMinX: x0, rootMinZ: z0, rootSize: size } = index;
  const ist = JSON.parse(readFileSync(read(inset.base + 'index.json')));
  assert.equal(size >> inset.level, ist.rootSize);
  assert.equal(x0 + inset.i*ist.rootSize, ist.rootMinX);
  assert.equal(z0 + inset.j*ist.rootSize, ist.rootMinZ);
  const own = new Set((index.ownGround || []).map(([L, i, j]) => terrainKey(L - tree.base, i, j)));
  const nodes = new Map(), files = new Set();
  let inherited = 0;
  for (let k = 0; k < tree.count; k++) {
    const L = tree.L[k], i = tree.i[k], j = tree.j[k], id = terrainKey(L, i, j);
    assert.ok(!nodes.has(id), 'no duplicate tile ' + id);
    const n = { L, i, j, fileL: L + tree.base, inset: insetTile(inset, L, i, j), kids: tree.kids[k], water: tree.water[k], img: tree.img[k], hmin: tree.hmin[k], hmax: tree.hmax[k] };
    nodes.set(id, n);
    if (n.inset) inherited++;
    const t = own.has(id) ? n : n.inset || n;
    const { path: href, key } = heightFileOf(index.heightFiles, fileLevel(t), t.i, t.j);
    n.file = (t.base || path) + href;
    n.key = key;
    files.add(n.file);
    if (n.img) files.add(imageryUrl(path, n));
    assert.ok(n.hmin <= n.hmax);
  }
  assert.ok(inherited >= ist.nodes.length, 'the whole İstanbul tree is a branch');
  const mirror = createTreeMirror(x0, z0, size);
  const loaded = new Set();
  function fly(x, z) {
    const current = mirror.nodeAt(x, z);
    if (current && !nodes.get(terrainKey(current.L, current.i, current.j)).kids) return mirror.getHeight(x, z);
    for (let L = 0; ; L++) {
      const i = Math.floor((x-x0)/(size >> L)), j = Math.floor((z-z0)/(size >> L));
      const key = terrainKey(L, i, j);
      const tile = nodes.get(key);
      assert.ok(tile, 'missing branch over ' + [x, z]);
      if (!loaded.has(key)) {
        const bytes = Uint8Array.from(inflateSync(readFileSync(read(tile.file))));
        const off = parseHeightFile(bytes.buffer).get(tile.key);
        assert.notEqual(off, undefined);
        const raw = decodeTile(bytes, off);
        const dv = new DataView(raw);
        mirror.apply({ L, i, j, hBase: dv.getFloat32(0, true), hScale: dv.getFloat32(4, true),
          heights: new Uint16Array(raw, 8, NS*NS), wbits: new Uint8Array(raw, 8+NS*NS*2, WB) });
        loaded.add(key);
      }
      if (!tile.kids) break;
    }
    return mirror.getHeight(x, z);
  }
  return { mirror, fly, files, nodes, tree };
}
