// The depth map of the sea lies on the coast of the terrain, from the Bulgarian border to Hopa and round Cyprus: it draws
// the surf, the shallow water and the open sea (terrain-material.js). A grid that is a metre a texel too short moved it
// 1.7 km at Karpaz once.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { loadRegionalTerrain } from './tr-data.mjs';

const file = process.env.DEPTH || new URL('../assets/tr/terrain/water_depth.png', import.meta.url);
if (!existsSync(file)) { console.log('SKIP tr-sea: no terrain'); process.exit(0); }

/** 8-bit RGB picture without interlace. */
function decode(png) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), parts = [];
  assert.deepEqual([...png.subarray(24, 29)], [8, 2, 0, 0, 0], 'an 8-bit RGB picture');
  for (let at = 8; at < png.length;) { const n = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + n)); at += n + 12; }
  const raw = inflateSync(Buffer.concat(parts)), row = w * 3, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
    for (let k = 0; k < row; k++) {
      const a = k > 2 ? out[to + k - 3] : 0, b = y ? out[to + k - row] : 0, c = k > 2 && y ? out[to + k - row - 3] : 0;
      let add = 0;
      if (kind === 1) add = a; else if (kind === 2) add = b; else if (kind === 3) add = a + b >> 1;
      else if (kind === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[to + k] = raw[from + k] + add;
    }
  }
  return { w, h, out };
}
const { w, out } = decode(readFileSync(file)), { fly, mirror } = loadRegionalTerrain();
const header = JSON.parse(readFileSync(new URL('../assets/tr/terrain/index.json', import.meta.url)));
const water = (x, z) => { fly(x, z); return mirror.isWater(x, z); };

let shores = 0; const bad = [];
for (const [name, { box: [x0, z0, bw, bh], uv: [u0, v0, uw, vh] }] of [['whole map', { ...header.depthBase, uv: [0, 0, 4096, 3072], box: [...header.depthBase.box.slice(0, 3), header.depthBase.box[3] * .75] }], ...header.depthInsets.map(s => [s.name || 'Menderes', s])]) {
  const cell = bw / uw, run = Math.round((cell > 200 ? 3600 : 1800) / cell), off = cell > 200 ? 700 : 350, wide = name === 'whole map' ? 53 : 23;
  assert.equal(bh / vh, cell, name);
  const shore = (i, j) => (out[((v0 + j) * w + u0 + i) * 3 + 1] / 255) ** 2 * 2000;
  const cross = (at, x, z, dx, dz) => {              // k: the last dry texel, wet for `run` texels after it
    shores++;
    if (water(x - dx * off, z - dz * off) || !water(x + dx * off, z + dz * off)) bad.push(`${name} ${Math.round(x)},${Math.round(z)}`);
  };
  const scan = (n, line, value, place) => {
    for (let k = run; k < n - run; k++) for (const s of [1, -1]) {
      if (value(line, k) > 12 || value(line, k + s) < 12) continue;
      let plain = true;                              // (a shore the line crosses squarely, with land and sea behind it)
      for (let m = 1; m <= run && plain; m++) plain = value(line, k - s * m) < 12 && value(line, k + s * m) > (m > 1 ? Math.min(1500, (m - 1) * cell * .8) : 12);
      if (plain) cross(k, ...place(line, k + s * .5, s));
    }
  };
  for (let i = 9; i < uw; i += wide) scan(vh, i, (a, k) => shore(a, k), (a, k, s) => [x0 + (a + .5) * cell, z0 + (k + .5) * cell, 0, s]);
  for (let j = 9; j < vh; j += wide) scan(uw, j, (a, k) => shore(k, a), (a, k, s) => [x0 + (k + .5) * cell, z0 + (a + .5) * cell, s, 0]);
}
assert.ok(shores > 150, shores + ' shores');
assert.ok(bad.length <= shores * .03, `${bad.length} of ${shores} shores lie elsewhere in the terrain: ${bad.slice(0, 12).join('; ')}`);
console.log('PASS the depth map meets the coast at', shores - bad.length, 'of', shores, 'places');
