import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { insetTile, imageryUrl, terrainKey } from '../src/world-sf/terrain-address.js';
import { NS, WB, heightFileOf, decodeTile, parseHeightFile } from '../src/world-sf/terrain-heights.js';
import { createTreeMirror } from '../src/world-sf/terrain-sampler.js';
import { terrainInset as inset } from '../src/maps/tr-grid.js';

const read = path => new URL('../' + path, import.meta.url);
const path = 'assets/tr/terrain/';

export function loadRegionalTerrain() {
  const data = inflateSync(readFileSync(read(path + 'index.bin')));
  const start = 4 + data.readUInt32LE(0);
  const index = JSON.parse(data.toString('utf8', 4, start));
  assert.equal(data.length, start + index.nodeCount * 12);
  const { rootMinX: x0, rootMinZ: z0, rootSize: size } = index;
  const ist = JSON.parse(readFileSync(read(inset.base + 'index.json')));
  assert.equal(size >> 3, ist.rootSize);
  assert.equal(x0 + 2*ist.rootSize, ist.rootMinX);
  assert.equal(z0 + 2*ist.rootSize, ist.rootMinZ);
  const nodes = new Map(), files = new Set();
  let inherited = 0;
  for (let off = start; off < data.length; off += 12) {
    const L = data[off], i = data.readUInt16LE(off+1), j = data.readUInt16LE(off+3);
    const flags = data[off+5];
    const id = terrainKey(L, i, j);
    assert.ok(!nodes.has(id), 'no duplicate tile ' + id);
    const n = { L, i, j, inset: insetTile(inset, L, i, j), kids: flags & 1 };
    nodes.set(id, n);
    if (n.inset) inherited++;
    const t = n.inset || n;
    const { path: href, key } = heightFileOf(index.heightFiles, t.L, t.i, t.j);
    n.file = (t.base || path) + href;
    n.key = key;
    files.add(n.file);
    if (flags & 2) files.add(imageryUrl(path, n));
    assert.ok(data.readInt16LE(off+8) <= data.readInt16LE(off+10));
  }
  assert.equal(inherited, ist.nodes.length);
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
  return { mirror, fly, files, nodes };
}
