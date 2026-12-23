// The flat tree index (src/world-sf/terrain-tree.js): both file layouts, lazily created nodes, imagery budget.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { terrainKey as key, imageryUrl } from '../src/world-sf/terrain-address.js';
import { parseTree, treeFromRecords, createNodes, errorOf } from '../src/world-sf/terrain-tree.js';

const read = path => new URL('../' + path, import.meta.url);

// ---- keys: no two tiles of the country's finest level share one ------------------------------------------------------
assert.notEqual(key(13, 4096 + 5, 7), key(13, 5, 8));
assert.notEqual(key(12, 8191, 8191), key(13, 0, 0));
assert.ok(key(13, 8191, 8191) < 2 ** 31);

// ---- layout 2, written by hand ---------------------------------------------------------------------------------------
{
  const header = { nodeCount: 9, tree: 2, levelBase: -1, rootSize: 1024 };
  const h = Buffer.from(JSON.stringify(header));
  // root (kids) -> 4 tiles, the last of them (kids) -> 4 tiles
  const flags = [1 | 2 | 4, 2, 8, 0, 1 | 2, 2, 2, 2, 2];
  const error = [160, 0, 0, 0, 32, 0, 0, 0, 0];
  const min = [20, 0, 20, 5, 10, 0, 1, 2, 3], max = [5137, 137, 5137, 0, 300, 4, 3, 2, 1];
  const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
  const raw = Buffer.concat([len, h, Buffer.from([...flags, ...error, ...min.map(v => v & 255), ...min.map(v => v >> 8), ...max.map(v => v & 255), ...max.map(v => v >> 8)])]);
  const t = parseTree(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  assert.deepEqual([...t.L], [0, 1, 1, 1, 1, 2, 2, 2, 2]);
  assert.deepEqual([...t.i], [0, 0, 1, 0, 1, 2, 3, 2, 3]);
  assert.deepEqual([...t.j], [0, 0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([...t.first], [1, -1, -1, -1, 5, -1, -1, -1, -1]);
  assert.equal(t.hmin[0], -20); assert.equal(t.hmax[0], 5137, 'Ağrı Dağı fits');
  assert.equal(t.hmin[4], -10); assert.equal(t.hmax[4], 4837); assert.equal(t.hmax[5], 4833);
  assert.equal(t.water[0], 1); assert.equal(t.water[2], 2); assert.equal(t.img[3], 0);
  assert.equal(t.err[1], 0); assert.ok(Math.abs(t.err[0] - errorOf(160)) < 1e-3);
  let made = 0;
  const nodes = createNodes(t, k => { made++; return { L: t.L[k], i: t.i[k], j: t.j[k], fileL: t.L[k] + t.base }; });
  assert.equal(made, 1, 'only the root exists at the start');
  assert.equal(nodes.root.kids, undefined);
  const deep = nodes.get(key(2, 3, 2));
  assert.deepEqual([deep.L, deep.i, deep.j], [2, 3, 2]);
  assert.equal(deep.parent.parent, nodes.root); assert.equal(deep.children, null); assert.equal(made, 9);
  assert.equal(nodes.get(key(2, 3, 2)), deep);
  assert.equal(nodes.get(key(2, 0, 0)), undefined); assert.equal(nodes.get(key(3, 6, 4)), undefined);
  assert.equal(imageryUrl('a/', deep), 'a/img/1/3_2.webp', 'files keep their numbers under a new root');
  assert.equal([...nodes.values()].length, 9);
  // a height query and the question whether a tile has children make no nodes; the answers are those of a tree that has them all
  const { createHeightSampler, NS } = await import('../src/world-sf/terrain-sampler.js');
  const plant = (lazy) => { const N = createNodes(t, (k) => ({ L: t.L[k], i: t.i[k], j: t.j[k], size: 1024 >> t.L[k], x0: t.i[k] * (1024 >> t.L[k]), z0: t.j[k] * (1024 >> t.L[k]), heights: null, hBase: t.L[k] * 100 + k, hScale: 0 }));
    const give = (n) => { n.heights = new Uint16Array(NS * NS); }; give(N.root); if (!lazy) for (const c of N.root.children) for (const d of c.children || []) void d.L; return { N, give, s: createHeightSampler(N.root, 0, 0, 1024) }; };
  const a = plant(true), b = plant(false), ask = (p) => [[10, 10], [600, 10], [600, 600], [1000, 1000]].map(([x, z]) => p.s.getHeight(x, z));
  assert.deepEqual([a.N.size, a.N.root.splits, b.N.size], [1, true, 9]);
  assert.deepEqual(ask(a), ask(b)); assert.equal(a.N.size, 1, 'a query makes no nodes');
  for (const p of [a, b]) for (const c of p.N.root.children) p.give(c);
  assert.deepEqual(ask(a), ask(b)); assert.deepEqual(ask(a), [101, 102, 104, 104]); assert.equal(a.N.size, 5);
  assert.deepEqual(a.N.root.children.map((c) => c.splits), [false, false, false, true]);
  for (const p of [a, b]) p.give(p.N.root.children[3].children[3]);
  assert.deepEqual(ask(a), ask(b)); assert.equal(ask(a)[3], 208);
  console.log('PASS layout 2: order, bounds, file numbers and nodes on first use');
}

// ---- layout 1 and index.json give the tiles they list ------------------------------------------------------------------
for (const map of ['sf', 'ist', 'tr']) {
  const dir = `assets/${map}/terrain/`;
  if (!existsSync(read(dir + 'index.bin'))) continue;
  const raw = inflateSync(readFileSync(read(dir + 'index.bin')));
  const t0 = performance.now();
  const t = parseTree(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const ms = performance.now() - t0;
  assert.equal(t.count, t.header.nodeCount);
  for (let k = 0; k < t.count; k++) {
    const p = t.parent[k];
    assert.ok(k === 0 ? p === -1 : t.L[p] === t.L[k] - 1 && t.i[p] === t.i[k] >> 1 && t.j[p] === t.j[k] >> 1);
    assert.ok(t.hmin[k] <= t.hmax[k]);
    assert.equal(t.first[k] >= 0, !!t.kids[k]);
  }
  if (t.header.tree !== 2 && existsSync(read(dir + 'index.json'))) {
    const { nodes, ...header } = JSON.parse(readFileSync(read(dir + 'index.json')));
    const j = treeFromRecords(header, nodes);
    assert.deepEqual(j.i, t.i); assert.deepEqual(j.j, t.j); assert.deepEqual(j.first, t.first); assert.deepEqual(j.img, t.img);
  }
  console.log('PASS', map, t.count, 'tiles,', Math.round(ms), 'ms');
}
