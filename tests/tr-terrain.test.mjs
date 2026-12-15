import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { insetTile, imageryUrl, terrainKey } from '../src/world-sf/terrain-address.js';
import { NS, WB, heightFileOf, decodeTile, parseHeightFile } from '../src/world-sf/terrain-heights.js';
import { createTreeMirror } from '../src/world-sf/terrain-sampler.js';

const read = path => new URL('../' + path, import.meta.url);
const path = 'assets/tr/terrain/';
const inset = { level: 3, i: 2, j: 2, base: 'assets/ist/terrain/' };
assert.notEqual(terrainKey(11, 1234, 1080), terrainKey(11, 1235, 56));
assert.equal(insetTile(null, 9, 0, 1), null);
assert.equal(insetTile(inset, 2, 1, 1), null);
assert.equal(insetTile(inset, 3, 1, 2), null);
assert.equal(insetTile(inset, 4, 4, 6), null);
assert.deepEqual(insetTile(inset, 11, 676, 712), { L: 8, i: 164, j: 200, base: inset.base });
assert.equal(imageryUrl(path, { inset: insetTile(inset, 3, 2, 2) }), 'assets/ist/terrain/img/0/0_0.webp');
assert.equal(imageryUrl(path, { L: 10, i: 641, j: 400 }), 'assets/tr/terrain/img/10/641_400.webp');
console.log('PASS high-coordinate tile keys and shared İstanbul addresses');

if (existsSync(read(path + 'index.bin'))) {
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
  for (const url of files) assert.ok(existsSync(read(url)), 'missing tile ' + url);
  for (const n of nodes.values()) {
    if (n.L > 0) assert.ok(nodes.get(terrainKey(n.L-1, n.i>>1, n.j>>1))?.kids);
    if (!n.kids) continue;
    for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) {
      assert.ok(nodes.has(terrainKey(n.L+1, n.i*2+dx, n.j*2+dz)));
    }
  }
  console.log('PASS', nodes.size, 'nodes,', files.size, 'reachable files and all sibling groups');
  // Run the worker's actual height and water queries every 250 m along each route.
  const mirror = createTreeMirror(x0, z0, size);
  const loaded = new Set();
  function fly(x, z) {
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
  const fields = JSON.parse(readFileSync(read('data/tr/runways.json'))).airports;
  for (const f of fields.slice(-2)) {
    for (const strip of f.runways) {
      const [a, b] = strip.ends;
      for (let i = 0; i <= 160; ++i) {
        const t = i/160;
        const x = a.x+(b.x-a.x)*t, z = a.z+(b.z-a.z)*t;
        const actual = fly(x, z);
        assert.equal(mirror.isWater(x, z), false);
        assert.ok(Math.abs(actual-(a.elevation+(b.elevation-a.elevation)*t)) < .04,
          f.icao + ' uneven runway at ' + [x, z, actual]);
      }
    }
  }
  const hubs = ['LTFM', 'LTAC', 'LTBJ'].map(id => fields.find(f => f.icao === id));
  for (let k = 0; k < hubs.length; k++) {
    const a = hubs[k].center, b = hubs[(k+1)%3].center;
    const distance = Math.hypot(b.x-a.x, b.z-a.z);
    let sea = 0, peak = 0, samples = 0;
    for (let i = 0; i <= Math.ceil(distance/250); i++) {
      const t = Math.min(1, 250*i/distance);
      const x = a.x+(b.x-a.x)*t, z = a.z+(b.z-a.z)*t;
      const h = fly(x, z);
      assert.ok(Number.isFinite(h) && h >= -10 && h < 3200);
      if (mirror.isWater(x, z)) sea++;
      peak = Math.max(peak, h);
      samples++;
    }
    assert.ok(peak > 700);
    if (k === 2) assert.ok(sea >= 150, 'İzmir to İstanbul crosses the Sea of Marmara');
    console.log('PASS', hubs[k].icao, 'to', hubs[(k+1)%3].icao, Math.round(distance/1000), 'km,',
      samples, 'samples,', sea, 'wet, peak', Math.round(peak), 'm');
  }
}
