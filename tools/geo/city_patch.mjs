#!/usr/bin/env node
// Remove, replace and add single buildings in finished city tiles (the raw data of the San Francisco pipeline is gone:
// the city is patched, not rebuilt). Two inputs beside this file:
//   city_patches_<map>.json  { patches: [{ id, why, poly: [[x, z], …] | circle: [x, z, r], minH?, maxH?, levels? }] }
//       footprints the open data calls a "building" but a landmark models (bridge towers and anchorages, the Hunters
//       Point crane): they stood there twice, once as a facade box. A building goes when its footprint's middle is inside.
//       Beside it `greys: [{ id, why, poly }]`: roofs there that took their tint from a broken green strip of the aerial
//       photo (tools/geo/imagery_repair.py) become grey of the same lightness
//   city_towers_<map>.json   (tools/geo/city_towers_osm.py) named high-rises with their real outline and setbacks: `rm`
//       the boxes they replace, `parts` / `beams` their volumes (tools/geo/city_shapes.mjs)
//
//   node tools/geo/city_patch.mjs --map sf --dump out.json [--rings 60]   every building of L0 (anchor, box, height,
//                                                       facade layers; outlines from that height on)
//   node tools/geo/city_patch.mjs --map sf --list       what would change, per level
//   node tools/geo/city_patch.mjs --map sf --apply      write the tiles, index.json and the obstacle rasters
//
// L0 / L1 know their buildings by the anchor (TEXCOORD_1); L2 / L3 are merged blocks: pieces that share corners, or, where
// a tower is merged with its neighbours, the triangles inside its L0 outline.
// Always starts from the unpatched tiles, kept in data/<map>/cache/city_orig/ (l0 … l3, obst, index.json: copy them there
// once from the published assets), so a run is repeatable and a dropped patch comes back. Writes the Draco source tile
// (assets/<map>/city/l<k>); then turn the far walls outwards, take out the merged far blocks this tool misses (their height or
// outline lies off the near building's) and repack the tiles that are newer than their pack:
//   node tools/assets/city-walls.mjs && node tools/assets/city-leftovers.mjs --map sf && node tools/assets/city_meshopt.mjs --map <map>
// Every file is written beside the old one and renamed over it.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { TileMesh, addBuilding, solidsOf } from './city_shapes.mjs';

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

/** Vertex colours (k per vertex, 0 … 1) inside a grey patch that are clearly green → grey of their red and blue. In place; returns how many. */
export function greyOut(C, k, P, tx, tz, patches) {
  let n = 0;
  for (let v = 0; v < P.length / 3; v++) {
    const c = v * k, base = (C[c] + C[c + 2]) / 2;
    if (C[c + 1] < base * 1.12 + 0.01 || !patches.some((p) => inside(p, P[v * 3] + tx, P[v * 3 + 2] + tz))) continue;
    C[c + 1] = base; n++;
  }
  return n;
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

/** Outline(s) of a building in plan: the lower edges of its walls, chained. Map metres. */
export function outlines({ P, I, tx = 0, tz = 0 }, b) {
  const seg = new Map(), key = (v) => `${Math.round((P[v * 3] + tx) * 10)},${Math.round((P[v * 3 + 2] + tz) * 10)}`;
  for (const t of b.tris) {
    for (let c = 0; c < 3; c++) {
      const v = I[t + c], w = I[t + (c + 1) % 3];
      if (P[v * 3 + 1] > b.minY + 0.3 || P[w * 3 + 1] > b.minY + 0.3) continue;
      const kv = key(v), kw = key(w);
      if (kv === kw) continue;
      if (seg.get(kw) === kv) seg.delete(kw); else seg.set(kv, kw);   // (a floor's inner edges cancel out)
    }
  }
  const rings = [];
  while (seg.size) {
    const first = seg.keys().next().value, ring = [];
    let k = first;
    while (seg.has(k)) { ring.push(k.split(',').map((q) => q / 10)); const n = seg.get(k); seg.delete(k); k = n; }
    if (ring.length > 2) rings.push(ring);
  }
  return rings;
}

/** Triangles of a merged far block that belong to one of its buildings: inside its near outline, up to its height. */
export function trisWithin({ P, I, tx = 0, tz = 0 }, rings, minH, maxH, slack = 3) {
  const close = (x, z) => rings.some((r) => inside({ poly: r }, x, z) || r.some((a, i) => {
    const b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz) < slack;
  }));
  const out = [];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], top = Math.max(...v.map((q) => P[q * 3 + 1]));
    if (top >= minH && top <= maxH && v.every((q) => close(P[q * 3] + tx, P[q * 3 + 2] + tz))) out.push(t);
  }
  return out;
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

export function emptyRaster(i, j, w, cell) {
  const b = Buffer.alloc(24 + w * w * 2);
  b.write('OBS1'); b.writeInt32LE(i, 4); b.writeInt32LE(j, 8); b.writeFloatLE(cell, 16); b.writeUInt16LE(w, 20); b.writeUInt16LE(w, 22);
  return b;
}

/** Append solids [{ x, z (anchor), ring, top }] (lowest first) to an obstacle tile; every cell keeps its tallest. */
export function addSolids(buf, add) {
  const HEAD = 24, n = buf.readUInt32LE(12), w = buf.readUInt16LE(20), h = buf.readUInt16LE(22), cell = buf.readFloatLE(16);
  const x0 = buf.readInt32LE(4) * w * cell, z0 = buf.readInt32LE(8) * h * cell, rows = Buffer.alloc(add.length * 12);
  add.forEach((s, k) => [s.x, s.z, s.top].forEach((v, j) => rows.writeFloatLE(v, k * 12 + j * 4)));
  const table = Buffer.concat([buf.subarray(HEAD, HEAD + n * 12), rows]), ras = Buffer.from(buf.subarray(HEAD + n * 12)), top = (v) => table.readFloatLE((v - 1) * 12 + 8);
  add.forEach((s, k) => {
    const xs = s.ring.map((p) => p[0]), zs = s.ring.map((p) => p[1]), at = (v, o, m) => Math.max(0, Math.min(m - 1, Math.floor((v - o) / cell)));
    for (let r = at(Math.min(...zs) - 1, z0, h); r <= at(Math.max(...zs) + 1, z0, h); r++) for (let c = at(Math.min(...xs) - 1, x0, w); c <= at(Math.max(...xs) + 1, x0, w); c++) {
      // (touched, not only covered: the cell's middle and points near its corners, like the pipeline's all_touched)
      const x = x0 + (c + 0.5) * cell, z = z0 + (r + 0.5) * cell, e = cell * 0.45;
      if (!inside({ poly: s.ring }, x, z) && ![[-e, -e], [e, -e], [e, e], [-e, e]].some((d) => inside({ poly: s.ring }, x + d[0], z + d[1]))) continue;
      const o = (r * w + c) * 2, v = ras.readUInt16LE(o);
      if (!v || top(v) < s.top) ras.writeUInt16LE(n + k + 1, o);
    }
  });
  const head = Buffer.from(buf.subarray(0, HEAD)); head.writeUInt32LE(n + add.length, 12);
  return Buffer.concat([head, table, ras]);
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
    const packs = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', map, 'packs.json'), 'utf8')), L = index.levels[Number(opt('--level', 0))], out = [], ringsFrom = Number(opt('--rings', 1e9));
    for (const t of L.tiles) {
      const d = await IO.read(path.join(ROOT, 'assets', map, packs.city?.tiles?.[L.dir] || `city/${L.dir}`, `${t.i}_${t.j}.glb`)), m = read(d, L.placement === 'anchor');
      for (const b of buildingsOf(m)) {
        const r = (v) => Math.round(v * 10) / 10, layer = Object.entries(b.layers).sort((p, q) => q[1] - p[1]).map((e) => +e[0]);
        out.push({ t: `${t.i}_${t.j}`, x: r(b.x), z: r(b.z), ax: b.ax == null ? null : r(b.ax), az: b.az == null ? null : r(b.az), w: r(b.maxX - b.minX), d: r(b.maxZ - b.minZ), y0: r(b.minY), h: r(b.maxY), n: b.tris.length, l: layer.slice(0, 5), ...(b.maxY >= ringsFrom ? { r: outlines(m, b) } : {}) });
      }
    }
    fs.writeFileSync(opt('--dump'), JSON.stringify(out));
    console.log(`${map}: ${out.length} buildings of ${L.tiles.length} ${L.dir} tiles`);
    return;
  }
  const readJson = (f, k) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8'))[k] : []);
  const patchFile = opt('--patches', path.join(HERE, `city_patches_${map}.json`)), patches = readJson(patchFile, 'patches').slice(), greys = readJson(patchFile, 'greys') || [];
  const towers = readJson(opt('--towers', path.join(HERE, `city_towers_${map}.json`)), 'towers').concat(readJson(path.join(HERE, `city_sheds_${map}.json`), 'towers'));
  for (const t of towers) for (const [x, z, h] of t.rm) patches.push({ id: t.id, tower: true, circle: [x, z, 9], minH: h - 14, maxH: h + 6, own: t.parts.filter((p) => p.z0 < 1).map((p) => p.r.map((q) => [q[0] + t.x, q[1] + t.z])) });
  const apply = argv.includes('--apply'), B = patches.map(bounds), M = 400;   // (tiles overhang their square by up to a long building)
  const base = path.join(ROOT, 'data', map, 'cache', 'city_orig');
  if (!fs.existsSync(path.join(base, 'index.json'))) throw new Error(`${base}: copy the unpatched l0 … l3, obst and index.json there first`);
  const src = JSON.parse(fs.readFileSync(path.join(base, 'index.json'), 'utf8'));
  const atlas = JSON.parse(fs.readFileSync(path.join(cityDir, 'atlas', 'atlas.json'), 'utf8')).layers;
  const seedOf = (id) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 1021; return (h + 1) / 1024; };
  const writeIf = (file, buf) => { if (fs.existsSync(file) && fs.readFileSync(file).equals(buf)) return 0; replace(file, buf); return 1; };
  let tiles = 0, gone = 0, added = 0, written = 0, parts = 0;
  const per = {}, note = (id, dir, b) => { const o = (per[id] = per[id] || {}); (o[dir] = o[dir] || []).push(`${b.x.toFixed(0)},${b.z.toFixed(0)} h${b.maxY.toFixed(0)}`); };
  for (const p of patches) per[p.id] = per[p.id] || {};
  for (const L of src.levels) {
    const S = L.size, here = new Map();
    for (const t of towers) { const k = `${Math.floor(t.x / S)}_${Math.floor(t.z / S)}`; if (!here.has(k)) here.set(k, []); here.get(k).push(t); }
    const known = new Set(L.tiles.map((t) => `${t.i}_${t.j}`));
    for (const k of here.keys()) if (!known.has(k)) { const [i, j] = k.split('_').map(Number); L.tiles.push({ i, j, minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, maxY: 0, tris: 0, bytes: 0, buildings: 0, fresh: true }); }
    for (const t of L.tiles) {
      const name = `${t.i}_${t.j}.glb`, from = path.join(base, L.dir, name), file = path.join(cityDir, L.dir, name), add = here.get(`${t.i}_${t.j}`) || [];
      const near = t.fresh ? [] : patches.filter((p, k) => B[k][0] <= t.maxX + M && B[k][2] >= t.minX - M && B[k][1] <= t.maxZ + M && B[k][3] >= t.minZ - M && (!p.levels || p.levels.includes(L.level)));
      const grey = t.fresh ? [] : greys.filter((p) => { const b = bounds(p); return b[0] <= t.maxX && b[2] >= t.minX && b[1] <= t.maxZ && b[3] >= t.minZ; });
      let doc = null, m = null, blds = [], drop = [], tint = 0;
      if (near.length || add.length || grey.length) {
        // (an empty square: a neighbour's tile gives the document's shape, all its triangles are dropped)
        doc = await IO.read(t.fresh ? path.join(base, L.dir, `${src.levels[L.level].tiles[0].i}_${src.levels[L.level].tiles[0].j}.glb`) : from);
        m = read(doc, L.placement === 'anchor');
        blds = buildingsOf(m);
        if (t.fresh) { drop = blds; m.node.setTranslation([(t.i + 0.5) * S, 0, (t.j + 0.5) * S]).setName(`m${t.i}_${t.j}`.replace(/-/g, 'm')); m.tx = (t.i + 0.5) * S; m.tz = (t.j + 0.5) * S; } else {
          for (const b of blds) { const p = near.find((q) => matches(q, b, L.level)); if (p) { drop.push(b); note(p.id, L.dir, b); (p.hit = p.hit || new Set()).add(L.level); if (!L.level && p.tower) p.rings = [...outlines(m, b), ...p.own]; } }
          if (L.level > 1) for (const p of near) if (p.rings?.length && !p.hit.has(L.level)) {   // merged with its neighbours
            const tris = trisWithin(m, p.rings, p.minH, p.maxH);
            if (tris.length) { parts++; drop.push({ tris, part: true }); note(p.id, L.dir, { x: p.circle[0], z: p.circle[1], maxY: p.maxH - 6 }); }
          }
        }
      }
      if (grey.length) {
        const a = m.prim.getAttribute('COLOR_0'), C = floats(a);
        if ((tint = greyOut(C, a.getElementSize(), m.P, m.tx, m.tz, grey))) { a.setNormalized(false).setArray(C); console.log(`${grey.map((p) => p.id)}: ${L.dir} ${name}, ${tint} vertices to grey`); }
      }
      if (!drop.length && !add.length && !tint) {   // untouched: as published (a patch that was taken back is undone)
        if (apply && !(fs.existsSync(file) && fs.statSync(file).size === fs.statSync(from).size)) written += writeIf(file, fs.readFileSync(from));
        continue;
      }
      tiles++; gone += t.fresh ? 0 : drop.filter((b) => !b.part).length; added += add.length;
      if (!apply) continue;
      const dead = new Set(drop.flatMap((b) => b.tris)), keep = [];
      for (let k = 0; k < m.I.length; k += 3) if (!dead.has(k)) keep.push(m.I[k], m.I[k + 1], m.I[k + 2]);
      const used = new Map(), idx = keep.map((v) => { let r = used.get(v); if (r === undefined) used.set(v, r = used.size); return r; });
      const old = [...used.keys()], extra = [];
      for (const b of add) { const g = new TileMesh(atlas, seedOf(b.id)); addBuilding(g, b, L.level); if (g.I.length) extra.push({ b, g }); }
      const n = old.length + extra.reduce((q, e) => q + e.g.P.length / 3, 0);
      if (!keep.length && !extra.length) { t.empty = true; continue; }   // nothing left: the tile leaves the index
      for (const s of m.prim.listSemantics()) {
        const a = m.prim.getAttribute(s), k = a.getElementSize(), arr = floats(a), o = new Float32Array(n * k);
        old.forEach((v, r) => { for (let j = 0; j < k; j++) o[r * k + j] = arr[v * k + j]; });
        let at = old.length;
        for (const { b, g } of extra) {
          const c = g.P.length / 3, dx = b.x - m.tx, dz = b.z - m.tz;
          for (let v = 0; v < c; v++, at++) {
            if (s === 'POSITION') o.set([g.P[v * 3] + dx, g.P[v * 3 + 1], g.P[v * 3 + 2] + dz], at * k);
            else if (s === 'NORMAL') o.set(g.N.slice(v * 3, v * 3 + 3), at * k);
            else if (s === 'TEXCOORD_0') o.set(g.UV.slice(v * 2, v * 2 + 2), at * k);
            else if (s === 'TEXCOORD_1') o.set(L.placement === 'anchor' ? [dx, dz] : [0, 0], at * k);
            else if (s === 'TEXCOORD_2') o.set(g.L.slice(v * 2, v * 2 + 2), at * k);
            else if (s === 'COLOR_0') o.set([...g.C.slice(v * 3, v * 3 + 3), 1].slice(0, k), at * k);
          }
        }
        a.setNormalized(false).setArray(o);
      }
      let first = old.length;
      for (const { g } of extra) { for (const v of g.I) idx.push(v + first); first += g.P.length / 3; }
      m.prim.getIndices().setArray(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx));
      const ext = doc.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'KHR_draco_mesh_compression');
      if (ext) ext.setEncoderOptions({ method: 1, encodeSpeed: 5, decodeSpeed: 5, quantizationBits: { POSITION: 16, NORMAL: 10, COLOR: 8, TEX_COORD: 16, GENERIC: 16 }, quantizationVolume: 'mesh' });
      const glb = Buffer.from(await IO.writeBinary(doc));
      written += writeIf(file, glb);
      const P = m.prim.getAttribute('POSITION').getArray(), mm = [1e9, 1e9, -1e9, -1e9, 0];
      for (let v = 0; v < n; v++) { const x = P[v * 3] + m.tx, z = P[v * 3 + 2] + m.tz; if (x < mm[0]) mm[0] = x; if (z < mm[1]) mm[1] = z; if (x > mm[2]) mm[2] = x; if (z > mm[3]) mm[3] = z; mm[4] = Math.max(mm[4], P[v * 3 + 1]); }
      Object.assign(t, { minX: r1(mm[0]), maxX: r1(mm[2]), minZ: r1(mm[1]), maxZ: r1(mm[3]), maxY: r1(mm[4]), tris: idx.length / 3, bytes: glb.length, buildings: Math.max(0, (t.fresh ? 0 : t.buildings - drop.filter((b) => !b.part).length) + extra.length) });
      delete t.fresh;
    }
    L.tiles = L.tiles.filter((t) => !t.empty && !t.fresh);
  }
  for (const [id, o] of Object.entries(per)) { const miss = src.levels.filter((L) => !o[L.dir]).map((L) => L.dir); if (!towers.some((t) => t.id === id && !t.rm.length)) console.log(`${id}: ${Object.entries(o).map(([d, a]) => `${d} ${a.length} (${a.slice(0, 4).join('; ')}${a.length > 4 ? '; …' : ''})`).join(' | ')}${miss.length ? `   [no ${miss.join(', ')}]` : ''}`); }
  // obstacle rasters
  let ot = 0, os = 0;
  const S = src.obstacles.size, C = src.obstacles.cell, solids = towers.flatMap((t) => solidsOf(t).map((q) => ({ ...q, x: t.x, z: t.z })));
  for (const s of solids) { const xs = s.ring.map((p) => p[0]), zs = s.ring.map((p) => p[1]); s.box = [Math.min(...xs) - C, Math.min(...zs) - C, Math.max(...xs) + C, Math.max(...zs) + C]; }
  const have = new Set(src.obstacles.tiles);
  for (const s of solids) for (let i = Math.floor(s.box[0] / S); i <= Math.floor(s.box[2] / S); i++) for (let j = Math.floor(s.box[1] / S); j <= Math.floor(s.box[3] / S); j++) have.add(`${i}_${j}`);
  src.obstacles.tiles = [...have];
  for (const k of src.obstacles.tiles) {
    const [i, j] = k.split('_').map(Number), x0 = i * S, z0 = j * S, near = patches.filter((p, q) => B[q][0] <= x0 + S + M && B[q][2] >= x0 - M && B[q][1] <= z0 + S + M && B[q][3] >= z0 - M);
    const add = solids.filter((s) => s.box[0] < x0 + S && s.box[2] > x0 && s.box[1] < z0 + S && s.box[3] > z0);
    const from = path.join(base, src.obstacles.dir, `${k}.bin.gz`), file = path.join(cityDir, src.obstacles.dir, `${k}.bin.gz`), is = fs.existsSync(from);
    let raw = is ? zlib.gunzipSync(fs.readFileSync(from)) : emptyRaster(i, j, S / C, C), r = { buf: raw, removed: 0 };
    if (near.length && is) r = dropSolids(raw, (x, z, top) => near.some((p) => inside(p, x, z) && top >= (p.minH ?? -1e9) && top <= (p.maxH ?? 1e9) + 8));
    if (add.length) r.buf = addSolids(r.buf, add);
    if (!r.removed && !add.length) { if (apply && !(fs.existsSync(file) && fs.statSync(file).size === fs.statSync(from).size)) written += writeIf(file, fs.readFileSync(from)); continue; }
    ot++; os += r.removed;
    if (apply) written += writeIf(file, zlib.gzipSync(r.buf, { level: 9 }));
  }
  if (apply) written += writeIf(path.join(cityDir, 'index.json'), Buffer.from(JSON.stringify(src)));
  console.log(`${map}: ${gone} pieces and ${parts} parts of blocks out, ${added} in, ${tiles} tiles; ${os} solids out, ${solids.length} in, ${ot} obstacle tiles${apply ? `; ${written} files written` : ' (add --apply)'}`);
}
const r1 = (v) => Math.round(v * 10) / 10;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
