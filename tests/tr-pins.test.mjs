// Türkiye's copy of İstanbul's full-depth heights is as new as İstanbul's (tools/geo/tr/pins-ist.mjs). With an old copy the aprons, taxiways
// and hangars of LTBA and LTFM stood up to 18 m above the ground of the country's map until the ground under them was drawn in full.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { missing, readGroup, renumbered, same } from '../tools/geo/tr/pins-ist.mjs';

const dir = (map) => new URL(`../assets/${map}/terrain/packs/pins/`, import.meta.url);
const built = fs.existsSync(new URL('index.json', dir('tr'))) && fs.existsSync(new URL('index.json', dir('ist')));
const pack = (q, tiles, bytes) => { const head = Buffer.from(JSON.stringify({ q, tiles })), n = Buffer.alloc(4); n.writeUInt32LE(head.length); return zlib.deflateSync(Buffer.concat([n, head, Buffer.from(bytes)])); };

test('a group is renumbered into the country, and a tile its copy does not have is noticed', () => {
  const src = readGroup(pack(0.1, [[2, 1, 3], [8, 18, 20], [8, 19, 20]], [1, 1, 2, 2, 3, 3]));
  assert.deepEqual(renumbered(src).tiles, [[5, 9, 11], [11, 530, 532], [11, 531, 532]]);
  const copy = readGroup(pack(0.1, [[5, 9, 11], [11, 531, 532]], [1, 1, 3, 3]));
  assert.deepEqual(missing(src, copy), [[11, 530, 532]]);
  const old = readGroup(pack(0.1, renumbered(src).tiles, [1, 1, 2, 2, 9, 9])), now = readGroup(pack(0.1, renumbered(src).tiles, [1, 1, 2, 2, 3, 3]));
  assert.deepEqual([missing(src, old), missing(src, now)], [[], []]);
  assert.deepEqual([same(old, renumbered(src)), same(now, renumbered(src))], [false, true]);
});

test('every group of İstanbul is in the country\'s map as it is today', { skip: !built && 'needs the built assets' }, () => {
  const groups = (map) => JSON.parse(fs.readFileSync(new URL('index.json', dir(map)), 'utf8')).groups;
  const mine = new Map(groups('tr').map((g) => [g.key, g])), old = [], fewer = [];
  let tiles = 0;
  for (const g of groups('ist')) {
    const row = mine.get('ist_' + g.key);
    assert.ok(row, `${g.key} is missing`);
    const data = fs.readFileSync(new URL(row.file, dir('tr'))), copy = readGroup(data);
    assert.deepEqual([row.bytes, row.tiles], [data.length, copy.tiles.length], `${row.file}: not what the index says`);
    tiles += copy.tiles.length;
    const source = readGroup(fs.readFileSync(new URL(g.file, dir('ist'))));
    if (missing(source, copy).length) fewer.push(row.file); else if (!same(copy, renumbered(source))) old.push(row.file);
  }
  assert.ok(tiles > 1000, `${tiles} tiles`);
  assert.deepEqual(fewer, [], 'tiles of İstanbul are not in it: run tools/geo/tr/tiles.py pins');
  assert.deepEqual(old, [], 'old: run node tools/geo/tr/pins-ist.mjs');
});
