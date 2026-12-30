// tools/geo/terrain_patch.py: a correction of the published terrain is in every file that carries heights, and nothing outside it moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodeTile, heightFileOf, NS, NV, parseHeightFile, WB } from '../src/world-sf/terrain-heights.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
// everything the tiles around a patch hold outside it, from the terrain before the patch (September 2026); a rebuilt terrain needs new ones:
//   TERRAIN_DIR=<terrain without any patch> REGION=sf node tests/terrain-patch.test.mjs   prints them (all of a region: a coarse tile sees several patches)
const OUTSIDE = { kngz_taxiway_b_mound: 'cbb894186c529a16', ltfm_taxiway_south_of_09_27: '5c33784391aa6718', ltfm_stubs_north_of_09_27: '7cf97e53a729fc05', ltba_apron_of_the_west_hangar: '6290fa52d4939f18' };

for (const region of process.env.REGION ? [process.env.REGION] : ['sf', 'ist']) {
const dir = process.env.TERRAIN_DIR || path.join(root, 'assets', region, 'terrain'), skip = !fs.existsSync(path.join(dir, 'hz')) && 'no terrain here', { patches } = read(`data/${region}/terrain_patches.json`);
const idx = skip ? null : JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), files = new Map();
const have = skip ? null : new Map(idx.nodes.map((n) => [n.slice(0, 3).join('/'), n]));
function tile(L, i, j) {
  if (!have.has(`${L}/${i}/${j}`)) return null;
  const f = heightFileOf(idx.heightFiles, L, i, j);
  if (!files.has(f.path)) { const u = new Uint8Array(zlib.inflateSync(fs.readFileSync(path.join(dir, f.path)))); files.set(f.path, { u, at: parseHeightFile(u.buffer) }); }
  const F = files.get(f.path), rec = decodeTile(F.u, F.at.get(f.key)), dv = new DataView(rec), hmin = dv.getFloat32(0, true), scale = dv.getFloat32(4, true), v = new Uint16Array(rec, 8, NS * NS), s = idx.rootSize / 2 ** L;
  return { L, i, j, d: s / 64, x0: idx.rootMinX + i * s, z0: idx.rootMinZ + j * s, hmin, scale, v, h: (r, c) => hmin + v[r * NS + c] * scale, head: new Uint8Array(rec, 0, 8), water: new Uint8Array(rec, 8 + NS * NS * 2, WB), sun: new Uint8Array(rec, 8 + NS * NS * 2 + WB, NV * NV) };
}
const boxOf = (p) => { const x = p.poly.map((q) => q[0]), z = p.poly.map((q) => q[1]); return [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)]; };
/** Every tile that touches the box, one more metre around it included. */
const around = ([x0, z0, x1, z1], m = 1) => idx.nodes.flatMap(([L, i, j]) => { const s = idx.rootSize / 2 ** L, x = idx.rootMinX + i * s, z = idx.rootMinZ + j * s, e = m + s / 64; return x <= x1 + e && x + s >= x0 - e && z <= z1 + e && z + s >= z0 - e ? [tile(L, i, j)] : []; });
const inside = ([x0, z0, x1, z1], x, z, m) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;

test(region + ': outside a patch every sample is the one that was there', { skip }, () => {
  for (const p of patches) {
    const box = boxOf(p), hash = crypto.createHash('sha256'), touched = (x, z, m) => patches.some((q) => inside(boxOf(q), x, z, m));   // (a neighbour patch may share the tile)
    for (const t of around(box, 60)) {
      hash.update(`${t.L}/${t.i}/${t.j}`).update(t.head).update(t.water);
      const v = Uint16Array.from(t.v), sun = Uint8Array.from(t.sun);
      for (let r = 0; r < NS; r++) for (let c = 0; c < NS; c++) if (touched(t.x0 + (c - 1) * t.d, t.z0 + (r - 1) * t.d, 2 * t.d)) v[r * NS + c] = 0;   // (a coarse sample is a mean of its neighbours)
      for (let r = 0; r < NV; r++) for (let c = 0; c < NV; c++) if (touched(t.x0 + c * t.d, t.z0 + r * t.d, 48)) sun[r * NV + c] = 0;   // (the shadow it throws)
      hash.update(v).update(sun);
    }
    const got = hash.digest('hex').slice(0, 16);
    if (process.env.TERRAIN_DIR) console.log(p.id, got); else assert.equal(got, OUTSIDE[p.id], p.id);
  }
});

test(region + ': inside, the ground is a skin over the edge: no higher and no lower than it, on every level that sees it', { skip: skip || !!process.env.TERRAIN_DIR }, () => {
  for (const p of patches.filter((q) => !q.level)) {
    const box = boxOf(p), fine = around(box).filter((t) => t.L === Math.max(...idx.nodes.map((n) => n[0]))), edge = [], mid = [];
    for (const t of fine) for (let r = 0; r < NS; r++) for (let c = 0; c < NS; c++) { const x = t.x0 + (c - 1) * t.d, z = t.z0 + (r - 1) * t.d; if (inside(box, x, z, 0)) mid.push(t.h(r, c)); else if (inside(box, x, z, 2 * t.d)) edge.push(t.h(r, c)); }
    assert.ok(mid.length > 100 && Math.max(...mid) <= Math.max(...edge) + 0.01 && Math.min(...mid) >= Math.min(...edge) - 0.01, `${p.id}: ${Math.min(...mid)} … ${Math.max(...mid)}, edge ${Math.min(...edge)} … ${Math.max(...edge)}`);
  }
});

test(region + ': neighbours, the coarser levels, the pinned heights and the bounds of the index all tell of the same ground', { skip }, () => {
  const raw = zlib.inflateSync(fs.readFileSync(path.join(dir, 'pins.bin'))), n = raw.readUInt32LE(0), head = JSON.parse(raw.subarray(4, 4 + n).toString()), size = NS * NS * 2 + WB, pin = new Map(head.tiles.map((t, k) => [t.join('/'), 4 + n + k * size]));
  for (const p of patches) {
    let pinned = 0; const seen = new Map(), list = around(boxOf(p), 60);
    for (const t of list) for (let r = 0; r < NS; r++) for (let c = 0; c < NS; c++) { const k = `${t.L}/${t.i * 64 + c - 1}/${t.j * 64 + r - 1}`, h = t.h(r, c), o = seen.get(k); if (o) assert.ok(Math.abs(o[0] - h) <= o[1] + t.scale, `${k}: ${o[0]} and ${h}`); else seen.set(k, [h, t.scale, t.water[(r * NS + c) >> 3] >> (7 - ((r * NS + c) & 7)) & 1]); }
    const box = boxOf(p);
    for (const [k, [h, scale, water]] of seen) {   // the pyramid: [1 2 1] / 4 both ways
      const [L, i, j] = k.split('/').map(Number), d = idx.rootSize / 2 ** L / 64; if (water || !inside(box, idx.rootMinX + i * d, idx.rootMinZ + j * d, 2 * d)) continue;
      let sum = 0, most = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const f = seen.get(`${L + 1}/${2 * i + a}/${2 * j + b}`); if (!f || f[2]) { sum = NaN; break; } sum += f[0] * (2 - Math.abs(a)) * (2 - Math.abs(b)) / 16; most = Math.max(most, f[1]); }
      if (Number.isFinite(sum)) assert.ok(Math.abs(sum - h) <= most + scale + 2e-3, `${k}: ${h}, from below ${sum}`);
    }
    for (const t of list) {
      const node = have.get(`${t.L}/${t.i}/${t.j}`); for (const v of [0, 65535]) { const h = t.hmin + v * t.scale; assert.ok(h >= node[5] - 0.011 && h <= node[6] + 0.011, `${t.L}/${t.i}/${t.j}: ${h} outside ${node[5]} … ${node[6]}`); }
      const at = pin.get(`${t.L}/${t.i}/${t.j}`); if (at === undefined) continue; pinned++;
      const q = new Int32Array(NS * NS);
      for (let r = 0, k = 0; r < NS; r++) for (let c = 0; c < NS; c++, k++) { q[k] = raw.readInt16LE(at + 2 * k) + (c ? q[k - 1] : 0) + (r ? q[k - NS] : 0) - (r && c ? q[k - NS - 1] : 0); assert.ok(Math.abs(q[k] * head.q - t.h(r, c)) <= head.q / 2 + 1e-3, `pins ${t.L}/${t.i}/${t.j} ${r},${c}`); }
    }
    assert.ok(pinned > 5, `${pinned} pinned tiles`);
  }
});

test(region + ': the pavement a patch levels lies on its surface and is even: no slope above 0.1 on it', { skip: skip || !!process.env.TERRAIN_DIR }, async (t) => {
  const { terrainSurface } = await import('../tools/geo/airport_refine.mjs'), g = terrainSurface(dir);
  for (const p of patches.filter((q) => q.level)) {
    const file = path.join(root, 'assets', region, 'airports', p.field); if (!fs.existsSync(file + '.bin')) { t.diagnostic(p.field + ' is not here'); continue; }
    const meta = JSON.parse(fs.readFileSync(file + '.json', 'utf8')), raw = fs.readFileSync(file + '.bin'), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), [ox, oz] = meta.origin, lo = Math.min(...p.level.map((q) => q[2])), hi = Math.max(...p.level.map((q) => q[2]));
    const within = (x, z) => p.poly.reduce((o, [ax, az], k) => { const [bx, bz] = p.poly[(k + 1) % p.poly.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !o : o; }, false);
    let n = 0; const d = idx.rootSize / 2 ** Math.max(...idx.nodes.map((q) => q[0])) / 64;
    for (const s of ['taxiway', 'apron']) {
      const [po, pn] = meta.arrays[`surf.${s}.p`], q = new Float32Array(buf, po, pn);
      for (let k = 0; k < pn; k += 2) { const x = q[k] + ox, z = q[k + 1] + oz; if (!within(x, z)) continue; n++; const h = g(x, z); assert.ok(h > lo - 0.35 && h < hi + 0.35, `${p.id}: ${s} at ${x.toFixed(0)}, ${z.toFixed(0)} is ${h.toFixed(2)} m high`); const m = Math.hypot(g(x + d / 2, z) - g(x - d / 2, z), g(x, z + d / 2) - g(x, z - d / 2)) / d; assert.ok(m < 0.1, `${p.id}: ${s} at ${x.toFixed(0)}, ${z.toFixed(0)} leans ${m.toFixed(2)}`); }
    }
    assert.ok(n > 100, `${p.id}: ${n} corners of pavement`);
  }
});
}
