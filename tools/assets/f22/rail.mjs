#!/usr/bin/env node
// Right canopy rail of the built F-22 cockpit, repaired in place. blender/aircraft/f22/cksides.py swept the rail's section
// along a mirrored frame on the right, so its faces looked into the section: from the seat one saw through the near side to
// the inside of the far one, and the bake had shaded that inside. The source has the fix (sweep's `flip`), but a rebuild
// re-bakes and re-packs the whole atlas. Here the rail's 526 triangles are turned round and their texels are copied from
// the left rail, which is the same section mirrored; all other geometry and texels stay as they are. The left rail's plate
// (CANOPY RAIL NO STEP) has no twin on the right, so the shade baked under it is filled from the bare rail beside it.
// Idempotent. Afterwards: node tools/assets/textures.mjs --only aircraft.
//
// usage: node tools/assets/f22/rail.mjs [--root <repo>] [--out <dir>]     (writes _orig and _light in assets/aircraft/f22)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { imageBytes, readGlb, relayoutBuffer, writeFileAtomic, writeGlb } from '../lib/glb.mjs';
import { decodePrimitive, primitivesOf, replaceGeometry } from '../lib/draco-edit.mjs';

const argv = process.argv.slice(2), option = (name, value) => (argv.includes(name) ? path.resolve(argv[argv.indexOf(name) + 1]) : value);
const ROOT = option('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
const DIR = path.join(ROOT, 'assets/aircraft/f22'), OUT = option('--out', DIR);
const TRIANGLES = 526, PADDING = 24;                                   // two sweeps: 12 sides x 19 + 5 x 7 quads; texels (4096) round an island
const RAIL = { x: 0.40, y0: 0.44, y1: 0.80 };                          // node space (m): right of the pilot, sill height
const SHADE = { u0: 1728, u1: 1752, v0: 3836, v1: 3900 }, BESIDE = 12; // texels (4096) of the plate's shade, whole 4 x 4 blocks; bare rows read on either side

const triangles = (g) => {
  const P = g.attributes.POSITION.array, corner = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  return Array.from({ length: g.index.length / 3 }, (_, t) => {
    const v = [0, 1, 2].map((k) => g.index[t * 3 + k]), p = v.map(corner);
    const u = p[1].map((q, k) => q - p[0][k]), w = p[2].map((q, k) => q - p[0][k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    return { t, v, p, n: n.map((c) => c / l), c: [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3) };
  });
};

/** Strips (triangles joined by vertices) of the right rail in which every triangle looks the other way than its mirror image. */
function turnedStrips(all) {
  const cell = (c, d = [0, 0, 0]) => c.map((v, k) => Math.round(v * 500) + d[k]).join();
  const left = new Map();
  for (const a of all) if (a.c[0] < 0) { const k = cell([-a.c[0], a.c[1], a.c[2]]); if (!left.has(k)) left.set(k, []); left.get(k).push(a); }
  const parent = new Map(), find = (v) => { while (parent.get(v) !== v) v = parent.get(v); return v; };
  for (const { v } of all) { for (const k of v) if (!parent.has(k)) parent.set(k, k); parent.set(find(v[0]), find(v[1])); parent.set(find(v[1]), find(v[2])); }
  const strips = new Map();
  for (const a of all) { const r = find(a.v[0]); if (!strips.has(r)) strips.set(r, []); strips.get(r).push(a); }
  const inRail = ({ p }) => p.every(([x, y]) => x > RAIL.x && y > RAIL.y0 && y < RAIL.y1);
  const out = [];
  for (const strip of strips.values()) {
    if (!strip.every(inRail)) continue;
    const pairs = strip.map((a) => {
      let best = null;
      for (let i = 0; i < 27; i++) for (const m of left.get(cell(a.c, [i % 3 - 1, (i / 3 | 0) % 3 - 1, (i / 9 | 0) - 1])) || []) {
        const dot = -a.n[0] * m.n[0] + a.n[1] * m.n[1] + a.n[2] * m.n[2];
        const off = Math.min(...[0, 1, 2].map((r) => a.p.reduce((s, p, k) => { const q = m.p[(k + r) % 3]; return s + Math.hypot(p[0] + q[0], p[1] - q[1], p[2] - q[2]); }, 0)));
        if (dot < -0.9 && off < 0.004 && (!best || off < best.off)) best = { a, m, off };
      }
      return best;
    });
    if (pairs.every(Boolean)) out.push(...pairs);
  }
  return out;
}

/** Texels of the triangles' UV islands: owner[texel] = triangle (+1), grown by `padding` texels. */
function cover(all, uv, size, padding) {
  const owner = new Int32Array(size * size);
  let front = [];
  for (const { t, v } of all) {
    const q = v.map((k) => [uv[k * 2] * size - 0.5, uv[k * 2 + 1] * size - 0.5]);
    const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
    if (!area) continue;
    const [x0, x1, y0, y1] = [Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[1]))];
    for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(size - 1, y1); y++) for (let x = Math.max(0, Math.ceil(x0)); x <= Math.min(size - 1, x1); x++) {
      const e = [0, 1, 2].map((k) => { const a = q[(k + 1) % 3], b = q[(k + 2) % 3]; return ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area; });
      if (e.every((s) => s >= -1e-6) && !owner[y * size + x]) { owner[y * size + x] = t + 1; front.push(y * size + x); }
    }
  }
  for (let r = 0; r < padding; r++) {
    const next = [];
    for (const i of front) {
      const x = i % size, y = (i / size) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, j = Y * size + X;
        if (X >= 0 && Y >= 0 && X < size && Y < size && !owner[j]) { owner[j] = owner[i]; next.push(j); }
      }
    }
    front = next;
  }
  return owner;
}

/** Copies the left rail's texels to the right one's. */
function paint({ data, width: size, channels }, pairs, uv, owner) {
  const source = Buffer.from(data), of = new Map(pairs.map((p) => [p.a.t + 1, p]));
  for (const p of pairs) {
    const at = ({ v }) => v.map((k) => [uv[k * 2] * size - 0.5, uv[k * 2 + 1] * size - 0.5]);
    p.q = at(p.a);
    const m = at(p.m), away = (r) => p.a.p.reduce((s, c, k) => { const q = p.m.p[(k + r) % 3]; return s + Math.hypot(c[0] + q[0], c[1] - q[1], c[2] - q[2]); }, 0);
    const turn = [0, 1, 2].sort((a, b) => away(a) - away(b))[0];
    p.r = [0, 1, 2].map((k) => m[(k + turn) % 3]);
    p.area = (p.q[1][0] - p.q[0][0]) * (p.q[2][1] - p.q[0][1]) - (p.q[2][0] - p.q[0][0]) * (p.q[1][1] - p.q[0][1]);
  }
  let texels = 0;
  for (let i = 0; i < owner.length; i++) {
    const p = of.get(owner[i]);
    if (!p) continue;
    const x = i % size, y = (i / size) | 0;
    let e = [0, 1, 2].map((k) => { const a = p.q[(k + 1) % 3], b = p.q[(k + 2) % 3]; return Math.max(0, ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / p.area); });
    const sum = e[0] + e[1] + e[2];
    e = e.map((s) => s / sum);
    const X = Math.min(size - 1.001, Math.max(0, e.reduce((s, w, k) => s + w * p.r[k][0], 0))), Y = Math.min(size - 1.001, Math.max(0, e.reduce((s, w, k) => s + w * p.r[k][1], 0)));
    const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
    for (let c = 0; c < channels; c++) {
      const at = (dx, dy) => source[((y0 + dy) * size + x0 + dx) * channels + c];
      data[i * channels + c] = Math.round((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy);
    }
    texels++;
  }
  return texels;
}

/** Fills the shade of the plate that only the left rail has: column by column from the bare rows before it to those after it, with the grain of the bare stretch before it. */
function clearShade({ data, width: size, channels }, pairs, owner) {
  const texel = (v) => v * size / 4096, [u0, u1, v0, v1] = [SHADE.u0, SHADE.u1, SHADE.v0, SHADE.v1].map(texel), beside = texel(BESIDE), rows = v1 - v0;
  const mine = new Set(pairs.map((p) => p.a.t + 1));
  for (let v = v0 - rows; v < v1 + beside; v++) for (let u = u0; u < u1; u++) if (!mine.has(owner[v * size + u])) throw new Error(`texel ${u}, ${v} is not the rail's`);
  for (let u = u0; u < u1; u++) for (let c = 0; c < channels; c++) {
    const at = (v) => (v * size + u) * channels + c, mean = (from, n) => { let s = 0; for (let v = from; v < from + n; v++) s += data[at(v)]; return s / n; };
    const before = mean(v0 - beside, beside), after = mean(v1, beside), bare = mean(v0 - rows, rows);
    for (let k = 0; k < rows; k++) data[at(v0 + k)] = Math.max(0, Math.min(255, Math.round(before + (after - before) * (k + 0.5) / rows + data[at(v0 - rows + k)] - bare)));
  }
}

const turnRound = (g, list) => {
  const N = g.attributes.NORMAL.array, inside = new Set(list.flatMap((a) => a.v)), inList = new Set(list.map((a) => a.t));
  for (let t = 0; t < g.index.length / 3; t++) if (!inList.has(t) && [0, 1, 2].some((k) => inside.has(g.index[t * 3 + k]))) throw new Error('the rail shares a vertex with another part');
  for (const v of inside) for (let k = 0; k < 3; k++) N[v * 3 + k] *= -1;
  for (const { t } of list) [g.index[t * 3 + 1], g.index[t * 3 + 2]] = [g.index[t * 3 + 2], g.index[t * 3 + 1]];
};
const cockpitMain = (json) => primitivesOf(json, 'ck_baked').find(({ mesh }) => mesh.name.startsWith('ck_main')).primitive;

const file = (sub) => path.join(DIR, sub, 'f22_cockpit.glb');
const full = readGlb(fs.readFileSync(file('_orig'))), light = readGlb(fs.readFileSync(file('_light')));
const primitive = cockpitMain(full.json), geometry = await decodePrimitive(full.json, full.bin, primitive);
const all = triangles(geometry), pairs = turnedStrips(all), uv = geometry.attributes.TEXCOORD_0.array;
if (!pairs.length) { console.log('f22_cockpit: the right rail already looks outwards'); process.exit(0); }
if (pairs.length !== TRIANGLES) throw new Error(`the right rail has ${pairs.length} turned triangles, not ${TRIANGLES}`);

// images: name -> new bytes; the islands of the other parts (pedals, stick, throttle) keep their texels too
const others = [];
for (const { primitive: p } of primitivesOf(full.json, 'ck_baked')) if (p !== primitive) others.push(await decodePrimitive(full.json, full.bin, p));
const images = new Map();
let rail = null;
for (const name of ['f22_cockpit', 'f22_cockpit_orm']) {
  const i = full.json.images.findIndex((im) => im.name === name), bytes = imageBytes(full.json, full.bin, i);
  const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
  const merged = [...all], uvs = [uv];
  let base = uv.length / 2, t0 = all.length;
  for (const g of others) {
    merged.push(...triangles(g).map((a) => ({ t: a.t + t0, v: a.v.map((k) => k + base) })));
    uvs.push(g.attributes.TEXCOORD_0.array); base += g.attributes.TEXCOORD_0.array.length / 2; t0 += g.index.length / 3;
  }
  const every = Float32Array.from(uvs.flatMap((a) => [...a]));
  const owner = cover(merged, every, info.width, Math.round(PADDING * info.width / 4096));
  const image = { data, width: info.width, channels: info.channels }, texels = paint(image, pairs, uv, owner);
  clearShade(image, pairs, owner);
  images.set(name, await sharp(data, { raw: info }).png({ compressionLevel: 9 }).toBuffer());
  if (!rail) { const mine = new Set(pairs.map((p) => p.a.t + 1)); rail = { size: info.width, inside: (u, v) => mine.has(owner[Math.min(info.width - 1, Math.floor(v * info.width)) * info.width + Math.min(info.width - 1, Math.floor(u * info.width))]) }; }
  console.log(`${name}: ${texels} of ${info.width * info.width} texels from the left rail`);
}

// the phone's copy has fewer triangles in the same atlas: the rail is what lies on the rail's islands
const lightPrimitive = cockpitMain(light.json), lightGeometry = await decodePrimitive(light.json, light.bin, lightPrimitive), lightUv = lightGeometry.attributes.TEXCOORD_0.array;
const lightRail = triangles(lightGeometry).filter(({ v }) => rail.inside(...[0, 1].map((k) => (lightUv[v[0] * 2 + k] + lightUv[v[1] * 2 + k] + lightUv[v[2] * 2 + k]) / 3)));
turnRound(geometry, pairs.map((p) => p.a));
turnRound(lightGeometry, lightRail);
console.log(`turned round: ${pairs.length} triangles, ${lightRail.length} in the phone's copy`);

for (const [sub, glb, edit] of [['_orig', full, { primitive, geometry }], ['_light', light, { primitive: lightPrimitive, geometry: lightGeometry }]]) {
  await replaceGeometry(glb, [edit]);
  const views = new Map();
  for (const [name, bytes] of images) { const im = glb.json.images.find((e) => e.name === name); im.mimeType = 'image/png'; views.set(im.bufferView, bytes); }
  glb.bin = relayoutBuffer(glb.json, glb.bin, views);
  const to = path.join(OUT, sub, 'f22_cockpit.glb');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  writeFileAtomic(to, writeGlb(glb.json, glb.bin));
  console.log(`${path.relative(ROOT, to)}  ${(fs.statSync(to).size / 1e6).toFixed(2)} MB`);
}
