import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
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

// the photographs run into İstanbul's own pictures: no line of another colour along its square (blend.py)
const read = path => new URL('../assets/' + path, import.meta.url);
const picker = () => { try { return createRequire(new URL('../tools/assets/package.json', import.meta.url))('sharp'); } catch { return null; } };
const sharp = existsSync(read('tr/terrain/img/7/31_36.webp')) && existsSync(read('ist/terrain/img/4/0_4.webp')) && picker();
if (!sharp) console.log('SKIP the colours around İstanbul: no pictures, or no decoder (npm i in tools/assets)');
else {
  const LIMIT = 10;
  const pixels = async path => existsSync(read(path)) ? (await sharp(fileURLToPath(read(path))).ensureAlpha().raw().toBuffer()) : null, N = 512;
  const mean = (a, x, y, w, h) => {
    const sum = [0, 0, 0];
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) { const k = (v * N + u) * 4; if (a[k + 3] < 255) return null; for (let c = 0; c < 3; c++) sum[c] += a[k + c]; }
    return sum.map(s => s / w / h);
  };
  // level 7: İstanbul's square is tiles 32..47 of both axes (north of it there is only sea)
  for (const [side, tile] of [['west', k => [`31_${32 + k}`, `0_${k}`, s => [[N - 8, s, 8, 32], [0, s, 8, 32]]]], ['east', k => [`48_${32 + k}`, `15_${k}`, s => [[0, s, 8, 32], [N - 8, s, 8, 32]]]],
    ['south', k => [`${32 + k}_48`, `${k}_15`, s => [[s, 0, 32, 8], [s, N - 8, 32, 8]]]]]) {
    const steps = [], tiles = [];
    for (let k = 0; k < 16; k++) {
      const [there, here, at] = tile(k), [a, b] = await Promise.all([pixels(`tr/terrain/img/7/${there}.webp`), pixels(`ist/terrain/img/4/${here}.webp`)]);
      const from = steps.length;
      if (a && b) for (let s = 0; s < N; s += 32) { const p = mean(a, ...at(s)[0]), q = mean(b, ...at(s)[1]); if (p && q) steps.push(p.map((v, c) => q[c] - v)); }
      if (steps.length - from > 5) tiles.push([Math.max(...[0, 1, 2].map(c => Math.abs(steps.slice(from).reduce((s, d) => s + d[c], 0) / (steps.length - from)))), there]);
    }
    tiles.sort((a, b) => b[0] - a[0]);
    const off = [0, 1, 2].map(c => steps.reduce((s, d) => s + d[c], 0) / steps.length);
    assert.ok(steps.length > 50 && off.every(v => Math.abs(v) < 5), `${side} of İstanbul the colour changes by ${off.map(v => v.toFixed(1))} of 255 (${steps.length} places)`);
    assert.ok(tiles[0][0] < LIMIT, `${side} of İstanbul the colour changes by ${tiles[0][0].toFixed(1)} of 255 along tile 7/${tiles[0][1]}`);   // (opposite steps must not cancel out)
    console.log('PASS', side, 'of İstanbul the colours meet:', off.map(v => v.toFixed(1)).join(' '), 'of 255 in', steps.length, 'places; the worst of', tiles.length, 'tiles', tiles[0][0].toFixed(1));
  }
}
