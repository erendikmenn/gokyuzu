#!/usr/bin/env node
// Every terrain tile of the three maps, looked at without a browser: what a flight would show as a hole, a step or a seam.
//
//   node tools/assets/terrain-audit.mjs [--map sf,ist,tr] [--jobs 4] [--out .cache/terrain-audit] [--no-images]   (about a minute with 8 jobs)
//
// Heights (hz/): the file of every tile is there and decodes, the bounds in index.bin hold, neighbours of one level have
// the same edge (a difference is a crack, one deeper than the skirt can be looked through), and the skirt hides the edge of a neighbour one level coarser (skirt depth from
// src/world-sf/terrain.js: max(2, 2.5 err + 0.004 size)). Pictures (img/): every tile the index promises exists, 512 px,
// not blank; the colour step over the border of two neighbours against the steps inside them (a seam); files no tile asks
// for. Writes heights.csv, images.csv (one row per problem) and summary.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { NS, NV, WB, parseHeightFile, decodeTile, heightFileOf } from '../../src/world-sf/terrain-heights.js';
import { parseTree } from '../../src/world-sf/terrain-tree.js';
import { terrainInset } from '../../src/maps/tr-grid.js';
import { insetTile } from '../../src/world-sf/terrain-address.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const inflate = (file) => { const b = fs.readFileSync(file); let r; try { r = zlib.inflateSync(b); } catch { r = zlib.inflateRawSync(b); } return r.buffer.slice(r.byteOffset, r.byteOffset + r.length); };
const INSET = { tr: terrainInset };   // the Istanbul square of the country is drawn from Istanbul's own files
const folder = (m) => path.join(ROOT, 'assets', m, 'terrain');

if (!isMainThread) {
  const sharp = createRequire(import.meta.url)('sharp');
  sharp.concurrency(1);
  const EDGE = 512;
  parentPort.on('message', async ({ kind, map, part }) => {
    const dir = folder(map), out = [];
    if (kind === 'heights') for (const f of part) {
      // f: { path, tiles: [{ k, key }] } -> the four edges, the lowest and highest sample of each tile
      let raw, at, bad = null;
      try { raw = inflate(path.join(dir, f.path)); at = parseHeightFile(raw); } catch (e) { bad = e.code === 'ENOENT' ? 'missing' : String(e.message); }
      for (const t of f.tiles) {
        if (bad || !at.has(t.key)) { out.push({ k: t.k, bad: bad || 'not in its file' }); continue; }
        const rec = decodeTile(new Uint8Array(raw), at.get(t.key)), dv = new DataView(rec), base = dv.getFloat32(0, true), sc = dv.getFloat32(4, true), v = new Uint16Array(rec, 8, NS * NS);
        const h = (x, y) => base + v[(y + 1) * NS + x + 1] * sc, e = new Float32Array(NV * 4); let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < NV; i++) { e[i] = h(i, 0); e[NV + i] = h(NV - 1, i); e[2 * NV + i] = h(i, NV - 1); e[3 * NV + i] = h(0, i); }   // N E S W
        for (let y = 0; y < NV; y++) for (let x = 0; x < NV; x++) { const a = h(x, y); if (a < lo) lo = a; if (a > hi) hi = a; }
        const sun = new Uint8Array(rec, 8 + NS * NS * 2 + WB, NV * NV); let dark = 0; for (const s of sun) if (s < 8) dark++;
        out.push({ k: t.k, e, lo, hi, sc, dark: dark / sun.length });
      }
    } else for (const t of part) {
      try {
        const file = path.join(dir, t.path), bytes = fs.statSync(file).size;
        const { data: d, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), W = info.width, H = info.height;
        const px = (x, y) => { const o = (y * W + x) * 4; return [d[o], d[o + 1], d[o + 2], d[o + 3]]; };
        const e = new Uint8Array(EDGE * 4 * 8);   // N E S W: the outermost line and the one inside it
        const lines = [(i) => px(i, 0), (i) => px(i, 1), (i) => px(W - 1, i), (i) => px(W - 2, i), (i) => px(i, H - 1), (i) => px(i, H - 2), (i) => px(0, i), (i) => px(1, i)];
        if (W === EDGE && H === EDGE) lines.forEach((l, n) => { for (let i = 0; i < EDGE; i++) e.set(l(i), (n * EDGE + i) * 4); });
        let s = 0, q = 0, land = 0, black = 0; let N = 0;
        for (let y4 = 1; y4 < H; y4 += 3) for (let o = (y4 * W + y4 % 5) * 4, end = (y4 + 1) * W * 4; o < end; o += 20) { N++; const y = .299 * d[o] + .587 * d[o + 1] + .114 * d[o + 2]; if (d[o + 3] > 127) { land++; s += y; q += y * y; if (y < 3) black++; } }
        out.push({ k: t.k, W, H, bytes, e, mean: land ? s / land : 0, sd: land ? Math.sqrt(Math.max(0, q / land - (s / land) ** 2)) : 0, land: land / N, black: land ? black / land : 0 });
      } catch (err) { out.push({ k: t.k, bad: /missing|ENOENT/.test(err.message) ? 'missing' : err.message }); }
    }
    parentPort.postMessage(out);
  });
} else {
  const out = path.resolve(ROOT, arg('--out', '.cache/terrain-audit')); fs.mkdirSync(out, { recursive: true });
  const jobs = +arg('--jobs', 4), pool = Array.from({ length: jobs }, () => new Worker(fileURLToPath(import.meta.url)));
  const run = (kind, map, items, size) => new Promise((done, fail) => {
    const res = []; let next = 0, open = 0;
    const give = (w) => { if (next >= items.length) { if (!open) done(res); return; } open++; w.postMessage({ kind, map, part: items.slice(next, next += size) }); };
    for (const w of pool) { w.removeAllListeners('message'); w.removeAllListeners('error'); w.on('error', fail); w.on('message', (r) => { for (const x of r) res.push(x); open--; give(w); }); }
    for (const w of pool) if (next < items.length) give(w); if (!items.length) done(res);
  });
  const summary = {}, H = [['map', 'tile', 'problem', 'value', 'limit']], I = [['map', 'tile', 'problem', 'value', 'limit']];
  for (const map of arg('--map', 'sf,ist,tr').split(',')) {
    const t0 = Date.now(), dir = folder(map), t = parseTree(inflate(path.join(dir, 'index.bin'))), hd = t.header, base = t.base, size = (k) => hd.rootSize / 2 ** t.L[k];
    const name = (k) => `${t.L[k] + base}/${t.i[k]}_${t.j[k]}`, at = new Map(); for (let k = 0; k < t.count; k++) at.set(name(k), k);
    const near = (k, dx, dy) => at.get(`${t.L[k] + base}/${t.i[k] + dx}_${t.j[k] + dy}`);
    const own = new Set((hd.ownGround || []).map((o) => o.join('/'))), from = (k, picture) => { const s = insetTile(INSET[map], t.L[k], t.i[k], t.j[k]); return s && (picture || !own.has(`${t.L[k] + base}/${t.i[k]}/${t.j[k]}`)) ? { up: '../../ist/terrain/', L: s.L, i: s.i, j: s.j } : { up: '', L: t.L[k] + base, i: t.i[k], j: t.j[k] }; };
    const S = summary[map] = { tiles: t.count, levels: {}, height: {}, image: {} };
    for (let k = 0; k < t.count; k++) S.levels[t.L[k] + base] = (S.levels[t.L[k] + base] || 0) + 1;
    // ---- heights
    const files = new Map();
    for (let k = 0; k < t.count; k++) { const q = from(k), f = heightFileOf(hd.heightFiles, q.L, q.i, q.j); f.path = q.up + f.path; if (!files.has(f.path)) files.set(f.path, { path: f.path, tiles: [] }); files.get(f.path).tiles.push({ k, key: f.key }); }
    const hs = new Array(t.count); for (const r of await run('heights', map, [...files.values()], 64)) hs[r.k] = r;
    const bump = (o, p) => { o[p] = (o[p] || 0) + 1; }, addH = (k, p, v, l) => { bump(S.height, p); H.push([map, name(k), p, +v.toFixed?.(3) || v, l]); };
    let worst = 0, dark = 0, edges = 0;
    for (let k = 0; k < t.count; k++) {
      const a = hs[k];
      if (!a || a.bad) { bump(S.height, a ? a.bad : 'lost'); H.push([map, name(k), a ? a.bad : 'lost', '', '']); continue; }
      const tol = Math.max(0.03, 2 * a.sc); if (a.dark > .98) dark++;
      if (a.lo < t.hmin[k] - 1.01 || a.hi > t.hmax[k] + 1.01) addH(k, 'bounds', Math.max(t.hmin[k] - a.lo, a.hi - t.hmax[k]), 1);
      for (const [dx, dy, s, o] of [[1, 0, 1, 3], [0, 1, 2, 0]]) {   // (its east edge = the west edge of the tile to the east)
        const n = near(k, dx, dy), b = n !== undefined && hs[n]; if (!b || b.bad) continue;
        let m = 0; for (let i = 0; i < NV; i++) m = Math.max(m, Math.abs(a.e[s * NV + i] - b.e[o * NV + i]));
        worst = Math.max(worst, m); const deep = Math.max(2, Math.min(t.err[k], t.err[n]) * 2.5 + size(k) * 0.004); if (m > tol + 2 * b.sc) addH(k, m > deep ? 'open crack' : 'crack', m, +deep.toFixed(1));
      }
      const p = t.parent[k], b = p >= 0 && hs[p];
      if (b && !b.bad) {   // the same edges on the parent's coarser grid: what a neighbour one level up shows
        const skirt = Math.max(2, t.err[k] * 2.5 + size(k) * 0.004), qx = t.i[k] & 1, qy = t.j[k] & 1; let m = 0, hole = 0;
        for (const [s, along, dx, dy] of [[qy ? 2 : 0, qx, 0, qy ? 1 : -1], [qx ? 1 : 3, qy, qx ? 1 : -1, 0]]) {
          let w = 0; for (let i = 0; i < NV; i++) { const u = along * 32 + i / 2, f = Math.floor(u), c = b.e[s * NV + f], h = f === u ? c : (c + b.e[s * NV + f + 1]) / 2; w = Math.max(w, a.e[s * NV + i] - h); }
          m = Math.max(m, w);
          if (near(p, dx, dy) !== undefined && near(k, dx, dy) === undefined) { edges++; hole = Math.max(hole, w); }   // the ground next door never gets finer: the gap stays from close up
        }
        if (hole > skirt) addH(k, 'hole', hole, +skirt.toFixed(1)); else
        if (m > skirt) addH(k, 'skirt', m, +skirt.toFixed(1));
      }
    }
    S.height.worstEdge = +worst.toFixed(3); S.height.allShade = dark; S.height.levelEdges = edges; S.height.files = files.size;
    const onDisk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).filter((f) => /\.(bin|webp)$/.test(f)) : [];
    S.height.unused = onDisk(path.join(dir, 'hz')).filter((f) => !files.has('hz/' + f)).length;
    // ---- pictures
    if (!process.argv.includes('--no-images')) {
      const want = []; for (let k = 0; k < t.count; k++) if (t.img[k]) { const q = from(k, true); want.push({ k, path: `${q.up}img/${q.L}/${q.i}_${q.j}.webp` }); }
      const im = new Array(t.count), sd = []; for (const r of await run('images', map, want, 24)) im[r.k] = r;
      const addI = (k, p, v, l) => { bump(S.image, p); I.push([map, name(k), p, typeof v === 'number' ? +v.toFixed(2) : v, l]); };
      let bytes = 0; const seams = [];
      for (const { k } of want) {
        const a = im[k]; if (a.bad) { addI(k, a.bad === 'missing' ? 'missing' : 'broken', a.bad, ''); continue; }
        bytes += a.bytes; if (a.W !== 512 || a.H !== 512) { addI(k, 'size', `${a.W}x${a.H}`, 512); continue; }
        if (a.land > .02 && a.sd < 1) addI(k, 'blank', a.sd, 1); if (a.black > .2) addI(k, 'black', a.black, .2); sd.push(a.sd);
        for (const [dx, dy, s, o] of [[1, 0, 1, 3], [0, 1, 2, 0]]) {
          const n = near(k, dx, dy), b = n !== undefined && im[n]; if (!b || b.bad || b.W !== 512) continue;
          const E = (r, side, inner, i, c) => r.e[((side * 2 + inner) * 512 + i) * 4 + c]; let j = 0, g = 0, sum = [0, 0, 0], c = 0;
          for (let i = 0; i < 512; i++) { if (E(a, s, 0, i, 3) < 250 || E(b, o, 0, i, 3) < 250) continue; c++; for (let q = 0; q < 3; q++) { const A = E(a, s, 0, i, q), B = E(b, o, 0, i, q); j += Math.abs(A - B); sum[q] += A - B; g += (Math.abs(A - E(a, s, 1, i, q)) + Math.abs(B - E(b, o, 1, i, q))) / 2; } }
          if (c < 64) continue; const step = j / c / 3, inside = g / c / 3, tint = Math.max(...sum.map((x) => Math.abs(x) / c));
          seams.push(tint); if (tint > 8 && step > 1.6 * inside) addI(k, 'seam ' + (dx ? 'E' : 'S'), tint, +inside.toFixed(1));
        }
      }
      seams.sort((a, b) => a - b); const pc = (p) => +(seams[Math.floor(p * (seams.length - 1))] || 0).toFixed(2);
      S.image = { ...S.image, promised: want.length, MB: +(bytes / 1e6).toFixed(1), borders: seams.length, tint50: pc(.5), tint95: pc(.95), tint99: pc(.99), tintMax: pc(1) };
      const have = new Set(want.map((w) => w.path)); const extra = onDisk(path.join(dir, 'img')).filter((f) => !have.has('img/' + f));
      S.image.unused = extra.length; S.image.unusedMB = +(extra.reduce((s, f) => s + fs.statSync(path.join(dir, 'img', f)).size, 0) / 1e6).toFixed(1);
      if (extra.length) fs.writeFileSync(path.join(out, `unused-${map}.txt`), extra.join('\n') + '\n');
    }
    S.seconds = Math.round((Date.now() - t0) / 1000); console.log(map, JSON.stringify(S));
  }
  for (const [f, rows] of [['heights.csv', H], ['images.csv', I]]) fs.writeFileSync(path.join(out, f), rows.map((r) => r.join(',')).join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1)); await Promise.all(pool.map((w) => w.terminate()));
}
