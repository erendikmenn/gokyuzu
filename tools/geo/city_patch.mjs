#!/usr/bin/env node
// Remove single buildings from finished city tiles (the raw data of the San Francisco pipeline is gone: the city is
// patched, not rebuilt). A footprint that the open data calls a "building" but a landmark models (bridge towers and
// anchorages, the Hunters Point crane, towers with their own model) stands twice otherwise: a facade box around the model.
//
//   node tools/geo/city_patch.mjs --map sf --dump out.json          every building of L0 (anchor, box, height, facade layer)
//   node tools/geo/city_patch.mjs --map sf --list                   what the patch file would remove, per level
//   node tools/geo/city_patch.mjs --map sf --apply                  write the tiles, index.json and the obstacle rasters
//
// Patch file: tools/geo/city_patches_<map>.json = { patches: [{ id, why, poly: [[x, z], …] | circle: [x, z, r],
//   minH?, maxH? (building height above its ground, m), levels? }] } in map metres. A building goes when its footprint's
// middle lies inside. L0 / L1 know their buildings by the anchor (TEXCOORD_1); L2 / L3 are merged blocks: pieces that
// share corners.
// Writes the Draco source tile (assets/<map>/city/l<k>) and drops the obstacle solids; then run
//   node tools/assets/city_meshopt.mjs --map <map>                  (repacks the tiles that are newer than their pack)
// Every file is written beside the old one and renamed over it. Applying twice changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const require = createRequire(path.join(ROOT, 'tools', 'assets', 'package.json'));

/** Is (x, z) inside the patch's area? */
export function inside(patch, x, z) {
  if (patch.circle) return Math.hypot(x - patch.circle[0], z - patch.circle[1]) <= patch.circle[2];
  let hit = false;
  const p = patch.poly;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  }
  return hit;
}

/** Bounds of a patch: [minX, minZ, maxX, maxZ]. */
export function bounds(patch) {
  if (patch.circle) { const [x, z, r] = patch.circle; return [x - r, z - r, x + r, z + r]; }
  const xs = patch.poly.map((p) => p[0]), zs = patch.poly.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

/** Group a tile's triangles into buildings. Returns [{ tris: [first index …], x, z, minX … maxZ, minY, maxY, layer }]. */
export function buildingsOf({ P, A, L, I, tx = 0, tz = 0 }) {
  const n = P.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const byKey = new Map();
  for (let v = 0; v < n; v++) {   // same anchor (L0 / L1) or same corner in plan (L2 / L3: a wall and its roof)
    const k = A ? `${A[v * 2].toFixed(2)},${A[v * 2 + 1].toFixed(2)}` : `${P[v * 3].toFixed(1)},${P[v * 3 + 2].toFixed(1)}`;
    const o = byKey.get(k); if (o === undefined) byKey.set(k, v); else join(o, v);
  }
  if (!A) for (let t = 0; t < I.length; t += 3) { join(I[t], I[t + 1]); join(I[t], I[t + 2]); }
  const out = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = find(I[t]);
    let b = out.get(r);
    if (!b) out.set(r, b = { tris: [], minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, minY: 1e9, maxY: -1e9, layers: {}, ax: A ? A[I[t] * 2] + tx : null, az: A ? A[I[t] * 2 + 1] + tz : null });
    b.tris.push(t);
    for (let c = 0; c < 3; c++) {
      const v = I[t + c], x = P[v * 3] + tx, y = P[v * 3 + 1], z = P[v * 3 + 2] + tz;
      if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x; if (z < b.minZ) b.minZ = z; if (z > b.maxZ) b.maxZ = z;
      if (y < b.minY) b.minY = y; if (y > b.maxY) b.maxY = y;
    }
    if (L) { const l = Math.round(L[I[t] * 2]); b.layers[l] = (b.layers[l] || 0) + 1; }
  }
  return [...out.values()].map((b) => ({ ...b, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }));
}

const matches = (p, b, level) => (!p.levels || p.levels.includes(level)) && inside(p, b.x, b.z) && b.maxY >= (p.minH ?? -1e9) && b.maxY <= (p.maxH ?? 1e9);

/** Drop solids from an obstacle tile (OBS1: header, solids table, 4 m raster of index + 1). hit(x, z, top) -> bool. */
export function dropSolids(buf, hit) {
  const HEAD = 24, n = buf.readUInt32LE(12), w = buf.readUInt16LE(20), h = buf.readUInt16LE(22), cell = buf.readFloatLE(16);
  const x0 = buf.readInt32LE(4) * w * cell, z0 = buf.readInt32LE(8) * h * cell;
  const box = Array.from({ length: n }, () => [1e9, 1e9, -1e9, -1e9]), ras = HEAD + n * 12;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const v = buf.readUInt16LE(ras + (r * w + c) * 2);
    if (!v) continue;
    const b = box[v - 1], x = x0 + (c + 0.5) * cell, z = z0 + (r + 0.5) * cell;
    if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z;
  }
  const gone = new Set();
  for (let s = 0; s < n; s++) {
    const ax = buf.readFloatLE(HEAD + s * 12), az = buf.readFloatLE(HEAD + s * 12 + 4), top = buf.readFloatLE(HEAD + s * 12 + 8), b = box[s];
    if (b[2] < b[0]) { if (hit(ax, az, top)) gone.add(s + 1); continue; }   // (fully covered by a taller one)
    if (hit((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, top)) gone.add(s + 1);
  }
  if (!gone.size) return { buf, removed: 0 };
  const out = Buffer.from(buf);   // (indices stay: a dropped solid keeps its row, no cell points at it any more)
  let cells = 0;
  for (let k = 0; k < w * h; k++) if (gone.has(buf.readUInt16LE(ras + k * 2))) { out.writeUInt16LE(0, ras + k * 2); cells++; }
  return { buf: out, removed: cells ? gone.size : 0 };
}

async function io() {
  const { NodeIO } = await import(require.resolve('@gltf-transform/core'));
  const { ALL_EXTENSIONS } = await import(require.resolve('@gltf-transform/extensions'));
  const { MeshoptDecoder } = await import(require.resolve('meshoptimizer'));
  await MeshoptDecoder.ready;
  const draco3d = require('draco3dgltf');
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule(), 'meshopt.decoder': MeshoptDecoder });
}
const floats = (acc) => { if (!acc) return null; const n = acc.getCount(), k = acc.getElementSize(), o = new Float32Array(n * k), e = []; for (let i = 0; i < n; i++) { acc.getElement(i, e); for (let j = 0; j < k; j++) o[i * k + j] = e[j]; } return o; };
function read(doc, anchor) {
  const node = doc.getRoot().listNodes().find((n) => n.getMesh()), prim = node.getMesh().listPrimitives()[0], [tx, , tz] = node.getTranslation();
  const I = new Uint32Array(prim.getIndices().getCount()); for (let i = 0; i < I.length; i++) I[i] = prim.getIndices().getScalar(i);
  return { node, prim, tx, tz, I, P: floats(prim.getAttribute('POSITION')), A: anchor ? floats(prim.getAttribute('TEXCOORD_1')) : null, L: floats(prim.getAttribute('TEXCOORD_2')) };
}
function replace(file, data) { fs.writeFileSync(file + '.new', data); fs.renameSync(file + '.new', file); }

async function main() {
  const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const map = opt('--map', 'sf'), cityDir = path.join(ROOT, 'assets', map, 'city');
  const index = JSON.parse(fs.readFileSync(path.join(cityDir, 'index.json'), 'utf8'));
  const IO = await io();
  if (argv.includes('--dump')) {
    const packs = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', map, 'packs.json'), 'utf8')), L = index.levels[Number(opt('--level', 0))], out = [];
    for (const t of L.tiles) {
      const d = await IO.read(path.join(ROOT, 'assets', map, packs.city?.tiles?.[L.dir] || `city/${L.dir}`, `${t.i}_${t.j}.glb`)), m = read(d, L.placement === 'anchor');
      for (const b of buildingsOf(m)) {
        const r = (v) => Math.round(v * 10) / 10, layer = Object.entries(b.layers).sort((p, q) => q[1] - p[1]).map((e) => +e[0]);
        out.push({ t: `${t.i}_${t.j}`, x: r(b.x), z: r(b.z), ax: b.ax == null ? null : r(b.ax), az: b.az == null ? null : r(b.az), w: r(b.maxX - b.minX), d: r(b.maxZ - b.minZ), y0: r(b.minY), h: r(b.maxY), n: b.tris.length, l: layer.slice(0, 5) });
      }
    }
    fs.writeFileSync(opt('--dump'), JSON.stringify(out));
    console.log(`${map}: ${out.length} buildings of ${L.tiles.length} ${L.dir} tiles`);
    return;
  }
  const { patches } = JSON.parse(fs.readFileSync(opt('--patches', path.join(HERE, `city_patches_${map}.json`)), 'utf8'));
  const apply = argv.includes('--apply'), B = patches.map(bounds), M = 400;   // (tiles overhang their square by up to a long building)
  let tiles = 0, gone = 0;
  const perPatch = Object.fromEntries(patches.map((p) => [p.id, {}]));
  for (const L of index.levels) {
    for (const t of L.tiles) {
      const near = patches.filter((p, k) => B[k][0] <= t.maxX + M && B[k][2] >= t.minX - M && B[k][1] <= t.maxZ + M && B[k][3] >= t.minZ - M && (!p.levels || p.levels.includes(L.level)));
      if (!near.length) continue;
      const file = path.join(cityDir, L.dir, `${t.i}_${t.j}.glb`);
      const doc = await IO.read(file), m = read(doc, L.placement === 'anchor'), blds = buildingsOf(m), drop = [];
      for (const b of blds) { const p = near.find((q) => matches(q, b, L.level)); if (p) { drop.push(b); const o = perPatch[p.id]; (o[L.dir] = o[L.dir] || []).push(`${b.x.toFixed(0)},${b.z.toFixed(0)} h${b.maxY.toFixed(0)} ${(b.maxX - b.minX).toFixed(0)}×${(b.maxZ - b.minZ).toFixed(0)}`); } }
      if (!drop.length) continue;
      tiles++; gone += drop.length;
      if (!apply) continue;
      const dead = new Set(drop.flatMap((b) => b.tris)), keep = [];
      for (let k = 0; k < m.I.length; k += 3) if (!dead.has(k)) keep.push(m.I[k], m.I[k + 1], m.I[k + 2]);
      const left = blds.filter((b) => !drop.includes(b));
      if (!keep.length) {   // nothing left: the tile goes from the index (its files stay on the disk, unused)
        t.empty = true; continue;
      }
      // compact the vertices, then Draco again with steps finer than the first run's
      const used = new Map(); const idx = keep.map((v) => { let r = used.get(v); if (r === undefined) used.set(v, r = used.size); return r; });
      const src = [...used.keys()];
      for (const s of m.prim.listSemantics()) {
        const a = m.prim.getAttribute(s), k = a.getElementSize(), arr = a.getArray(), o = new arr.constructor(src.length * k);
        src.forEach((v, r) => { for (let j = 0; j < k; j++) o[r * k + j] = arr[v * k + j]; });
        a.setArray(o);
      }
      m.prim.getIndices().setArray(src.length > 65535 ? new Uint32Array(idx) : new Uint16Array(idx));
      const ext = doc.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'KHR_draco_mesh_compression');
      if (ext) ext.setEncoderOptions({ method: 1, encodeSpeed: 5, decodeSpeed: 5, quantizationBits: { POSITION: 16, NORMAL: 10, COLOR: 8, TEX_COORD: 16, GENERIC: 16 }, quantizationVolume: 'mesh' });
      const glb = Buffer.from(await IO.writeBinary(doc));
      replace(file, glb);
      Object.assign(t, { tris: keep.length / 3, buildings: Math.max(0, (t.buildings || blds.length) - drop.length), bytes: glb.length, minX: r1(Math.min(...left.map((b) => b.minX))), maxX: r1(Math.max(...left.map((b) => b.maxX))), minZ: r1(Math.min(...left.map((b) => b.minZ))), maxZ: r1(Math.max(...left.map((b) => b.maxZ))), maxY: r1(Math.max(...left.map((b) => b.maxY))) });
    }
    if (apply) L.tiles = L.tiles.filter((t) => !t.empty);
  }
  for (const [id, o] of Object.entries(perPatch)) console.log(`${id}: ${Object.entries(o).map(([d, a]) => `${d} ${a.length} (${a.slice(0, 6).join('; ')}${a.length > 6 ? '; …' : ''})`).join(' | ') || 'nothing left to remove'}`);
  // obstacle rasters
  let ot = 0, os = 0;
  const S = index.obstacles.size;
  for (const k of index.obstacles.tiles) {
    const [i, j] = k.split('_').map(Number), near = patches.filter((p, q) => B[q][0] <= (i + 1) * S + M && B[q][2] >= i * S - M && B[q][1] <= (j + 1) * S + M && B[q][3] >= j * S - M);
    if (!near.length) continue;
    const file = path.join(cityDir, index.obstacles.dir, `${k}.bin.gz`);
    const r = dropSolids(zlib.gunzipSync(fs.readFileSync(file)), (x, z, top) => near.some((p) => inside(p, x, z) && top >= (p.minH ?? -1e9) && top <= (p.maxH ?? 1e9) + 8));
    if (!r.removed) continue;
    ot++; os += r.removed;
    if (apply) replace(file, zlib.gzipSync(r.buf, { level: 9 }));
  }
  if (apply) replace(path.join(cityDir, 'index.json'), JSON.stringify(index));
  console.log(`${map}: ${gone} pieces in ${tiles} tiles, ${os} solids in ${ot} obstacle tiles${apply ? ' removed' : ' would go (add --apply)'}`);
}
const r1 = (v) => Math.round(v * 10) / 10;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
