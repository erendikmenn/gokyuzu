#!/usr/bin/env node
// Every model and texture the game ships, in numbers: one script, one table. No browser and no graphics card: the geometry is decoded
// here (Draco / meshopt), and what can be seen of it is found with a small rasterizer in JavaScript.
//
//   node tools/assets/model-audit.mjs [--only <regex>] [--jobs 4] [--out .cache/model-audit] [--samples 24] [--again]
//
// A file that did not change since the last run is not looked at again (<out>/cache/, keyed by its bytes and this script).
// Writes <out>/models.json, models.csv (one row per GLB), images.csv (one row per picture in a GLB), files.csv (picture files of the maps,
// per family) and prints a short table. Columns of models.csv:
//   draws        mesh primitives in the scene (what one pass draws before anything is joined), mats = materials, sameMats = materials that
//                equal another one in everything but the name
//   tris, verts, dup (two triangles on the same three points, facing the same way), back (the same, facing opposite ways),
//   flat (no area), mm5 (longest edge under 5 mm), unseen = triangles no view reaches: outside models from 42 directions all round
//   (buildings and landmarks: from 30 degrees below the horizon up), cockpits from the pilot's eye and points 12 cm around it.
//   Tolerant on purpose: what is called unseen is hidden behind something else in every one of those views.
//   coplanar     share of the seen pixels where a second surface lies within 0.1 mm of the first (it flickers)
//   gpuWin / gpuApple   MB of the textures on the card with mips, in the format KTX2Loader picks (BC7 / ETC2 + ASTC); geoMB = vertex + index
//   decodeMs     geometry decoding here, single thread
// Columns of images.csv: used = share of the picture some triangle reads, texelsPerM = median texels per metre on the model, topLevel = PSNR
// of the finest level against the next one enlarged (above 45 dB the finest level shows nothing new), spread = largest standard deviation of a
// channel (0 = one flat colour), tilt = mean slope of a normal map in degrees, same = the same bytes also in these files.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

// ---------------------------------------------------------------- small linear algebra (column-major 4x4)
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}

// ---------------------------------------------------------------- decoding
let draco = null, meshopt = null, glb = null, ktx = null;
async function libs() {
  const require = createRequire(import.meta.url);
  glb = await import('./lib/glb.mjs');
  draco = await require('draco3dgltf').createDecoderModule({});
  meshopt = (await import('meshoptimizer')).MeshoptDecoder; await meshopt.ready;
  ktx = await import('./lib/ktx2.mjs');
}
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function decoder(json, bin) {
  const views = new Map();
  const view = (i) => {
    if (views.has(i)) return views.get(i);
    const bv = json.bufferViews[i], x = bv.extensions && (bv.extensions.EXT_meshopt_compression || bv.extensions.KHR_meshopt_compression);
    let out;
    if (x) {
      const src = bin.subarray(x.byteOffset || 0, (x.byteOffset || 0) + x.byteLength);
      out = { data: new Uint8Array(x.count * x.byteStride), stride: x.byteStride };
      meshopt.decodeGltfBuffer(out.data, x.count, x.byteStride, src, x.mode, x.filter);
    } else { const o = bv.byteOffset || 0; out = { data: new Uint8Array(bin.subarray(o, o + bv.byteLength)), stride: bv.byteStride || 0 }; }
    views.set(i, out);
    return out;
  };
  const accessor = (i) => {
    const a = json.accessors[i], n = COUNT[a.type], T = TYPES[a.componentType], size = T.BYTES_PER_ELEMENT;
    const out = a.type === 'SCALAR' ? new Uint32Array(a.count) : new Float32Array(a.count * n);
    if (a.bufferView == null) return out;
    const { data, stride } = view(a.bufferView), step = stride || n * size, dv = new DataView(data.buffer, data.byteOffset), base = a.byteOffset || 0;
    const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    const k = a.normalized && a.type !== 'SCALAR' ? 1 / NORM[a.componentType] : 1;
    for (let v = 0; v < a.count; v++) for (let c = 0; c < n; c++) out[v * n + c] = dv[get](base + v * step + c * size, true) * k;
    return out;
  };
  const cache = new Map();
  return function primitive(p) {
    const key = JSON.stringify([p.attributes, p.indices, p.extensions?.KHR_draco_mesh_compression]);
    if (cache.has(key)) return cache.get(key);
    const d = p.extensions && p.extensions.KHR_draco_mesh_compression;
    let r;
    if (d) {
      const bv = json.bufferViews[d.bufferView], src = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
      const dec = new draco.Decoder(), buf = new draco.DecoderBuffer(), mesh = new draco.Mesh();
      buf.Init(src, src.length);
      const st = dec.DecodeBufferToMesh(buf, mesh);
      if (!st.ok()) throw new Error('draco: ' + st.error_msg());
      const read = (id, n) => {
        if (id == null) return null;
        const at = dec.GetAttributeByUniqueId(mesh, id), arr = new draco.DracoFloat32Array();
        dec.GetAttributeFloatForAllPoints(mesh, at, arr);
        const o = new Float32Array(mesh.num_points() * n), m = at.num_components();
        for (let v = 0; v < mesh.num_points(); v++) for (let c = 0; c < n; c++) o[v * n + c] = c < m ? arr.GetValue(v * m + c) : 0;
        draco.destroy(arr);
        return o;
      };
      const nf = mesh.num_faces(), index = new Uint32Array(nf * 3), bytes = nf * 12, ptr = draco._malloc(bytes);
      dec.GetTrianglesUInt32Array(mesh, bytes, ptr); index.set(new Uint32Array(draco.HEAPF32.buffer, ptr, nf * 3)); draco._free(ptr);
      r = { pos: read(d.attributes.POSITION, 3), nor: read(d.attributes.NORMAL, 3), uv: read(d.attributes.TEXCOORD_0, 2), index };
      draco.destroy(mesh); draco.destroy(buf); draco.destroy(dec);
    } else {
      const pos = accessor(p.attributes.POSITION);
      const index = p.indices != null ? accessor(p.indices) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
      r = { pos, nor: p.attributes.NORMAL != null ? accessor(p.attributes.NORMAL) : null, uv: p.attributes.TEXCOORD_0 != null ? accessor(p.attributes.TEXCOORD_0) : null, index };
    }
    cache.set(key, r);
    return r;
  };
}

// ---------------------------------------------------------------- what can be seen
const DIRS = 42;
function directions(minElevation) {
  const out = [];
  for (let i = 0; out.length < DIRS && i < DIRS * 4; i++) {
    const n = minElevation > -1 ? DIRS * 2 / (1 - minElevation) : DIRS, y = 1 - (2 * i + 1) / n;
    if (y < minElevation) break;
    const r = Math.sqrt(1 - y * y), a = i * 2.399963;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}
/**
 * One view: `px` are the screen positions of all corners (x, y in pixels, z = distance), nine numbers per triangle. Marks what is in front in
 * `seen` and returns [pixels covered, pixels with a second surface within 0.1 mm].
 */
function drawView(px, tri, W, H, tol, seen, persp) {
  const N = W * H, z1 = new Float64Array(N).fill(Infinity), z2 = new Float64Array(N).fill(Infinity), id = new Int32Array(N).fill(-1), id2 = new Int32Array(N).fill(-1);
  const nt = px.length / 9, facing = new Int8Array(nt);
  for (let t = 0; t < nt; t++) {
    const o = t * 9, ax = px[o], ay = px[o + 1], az = px[o + 2], bx = px[o + 3], by = px[o + 4], bz = px[o + 5], cx = px[o + 6], cy = px[o + 7], cz = px[o + 8];
    if (!(az > 0 && bz > 0 && cz > 0)) continue;                          // (behind the eye, or cut by its plane)
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area === 0) continue;
    const front = area < 0;                                                // (y runs down on the screen)
    if (!front && !tri.two[t]) continue;
    facing[t] = 1;
    if (tri.clear[t]) continue;                                            // glass hides nothing
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - .5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - .5));
    if (x0 > x1 || y0 > y1) continue;
    const k = 1 / area, qa = persp ? 1 / az : az, qb = persp ? 1 / bz : bz, qc = persp ? 1 / cz : cz;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const fx = x + .5, fy = y + .5;
      const c = ((bx - ax) * (fy - ay) - (fx - ax) * (by - ay)) * k, b = ((fx - ax) * (cy - ay) - (cx - ax) * (fy - ay)) * k, a = 1 - b - c;
      if (a < 0 || b < 0 || c < 0) continue;
      const q = a * qa + b * qb + c * qc, z = persp ? 1 / q : q, i = y * W + x;
      if (z < z1[i]) { z2[i] = z1[i]; id2[i] = id[i]; z1[i] = z; id[i] = t; } else if (z < z2[i]) { z2[i] = z; id2[i] = t; }
    }
  }
  let cover = 0, double = 0;
  const w = tri.weld;
  for (let i = 0; i < N; i++) {
    if (id[i] < 0) continue;
    cover++; seen[id[i]] = 1;
    if (id2[i] < 0 || z2[i] - z1[i] > 1e-4) continue;
    const p = id[i] * 3, q = id2[i] * 3;                                   // (neighbours of one surface share a corner)
    if (w[p] !== w[q] && w[p] !== w[q + 1] && w[p] !== w[q + 2] && w[p + 1] !== w[q] && w[p + 1] !== w[q + 1] && w[p + 1] !== w[q + 2] && w[p + 2] !== w[q] && w[p + 2] !== w[q + 1] && w[p + 2] !== w[q + 2]) double++;
  }
  // small ones no pixel centre hit: asked at seven points, with room for the slope inside a pixel
  const S = [[1 / 3, 1 / 3, 1 / 3], [.8, .1, .1], [.1, .8, .1], [.1, .1, .8], [.45, .45, .1], [.1, .45, .45], [.45, .1, .45]];
  for (let t = 0; t < nt; t++) {
    if (seen[t] || !facing[t]) continue;
    const o = t * 9;
    for (const [a, b, c] of S) {
      const x = Math.floor(a * px[o] + b * px[o + 3] + c * px[o + 6]), y = Math.floor(a * px[o + 1] + b * px[o + 4] + c * px[o + 7]);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const z = a * px[o + 2] + b * px[o + 5] + c * px[o + 8];
      if (z <= z1[y * W + x] + (persp ? tol * z : tol)) { seen[t] = 1; break; }
    }
  }
  return [cover, double];
}
function outsideViews(P, tri, minElevation) {
  const nt = P.length / 9, seen = new Uint8Array(nt);
  let cover = 0, double = 0;
  for (const d of directions(minElevation)) {
    const up = Math.abs(d[1]) > .95 ? [1, 0, 0] : [0, 1, 0];
    let r = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
    const l = Math.hypot(...r); r = r.map((v) => v / l);
    const u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
    const px = new Float64Array(P.length);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zn = Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] * r[0] + P[i + 1] * r[1] + P[i + 2] * r[2], y = P[i] * u[0] + P[i + 1] * u[1] + P[i + 2] * u[2], z = -(P[i] * d[0] + P[i + 1] * d[1] + P[i + 2] * d[2]);
      px[i] = x; px[i + 1] = y; px[i + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < zn) zn = z;
    }
    const size = Math.max((x1 - x0) / 2048, (y1 - y0) / 2048, .008), W = Math.max(1, Math.ceil((x1 - x0) / size)), H = Math.max(1, Math.ceil((y1 - y0) / size));
    for (let i = 0; i < P.length; i += 3) { px[i] = (px[i] - x0) / size; px[i + 1] = (y1 - px[i + 1]) / size; px[i + 2] += 1 - zn; }
    const [c, k] = drawView(px, tri, W, H, 1.5 * size + .001, seen, false);
    cover += c; double += k;
  }
  return { seen, coplanar: cover ? double / cover : 0 };
}
function eyeViews(P, tri, eye) {
  const nt = P.length / 9, seen = new Uint8Array(nt), R = 900, o = .12;
  let cover = 0, double = 0;
  for (const off of [[0, 0, 0], [o, 0, 0], [-o, 0, 0], [0, o, 0], [0, -o * .5, 0], [0, 0, o], [0, 0, -o]]) {
    const e = [eye[0] + off[0], eye[1] + off[1], eye[2] + off[2]];
    for (const [f, u] of [[[0, 0, -1], [0, 1, 0]], [[0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]]]) {
      const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], px = new Float64Array(P.length), h = R / 2;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i] - e[0], y = P[i + 1] - e[1], z = P[i + 2] - e[2], w = x * f[0] + y * f[1] + z * f[2];
        px[i + 2] = w > .01 ? w : -1;
        px[i] = h + h * (x * r[0] + y * r[1] + z * r[2]) / w; px[i + 1] = h - h * (x * u[0] + y * u[1] + z * u[2]) / w;
      }
      const [c, k] = drawView(px, tri, R, R, .004, seen, true);
      cover += c; double += k;
    }
  }
  // triangles cut by the eye's plane in every view (large ones around the pilot) count as seen
  for (let t = 0; t < nt; t++) if (!seen[t]) { const a = t * 9; for (let k = 0; k < 9; k += 3) if (Math.hypot(P[a + k] - eye[0], P[a + k + 1] - eye[1], P[a + k + 2] - eye[2]) < .05) { seen[t] = 1; break; } }
  return { seen, coplanar: cover ? double / cover : 0 };
}

// ---------------------------------------------------------------- pictures
function pictureHead(b) {
  if (b.toString('latin1', 1, 5) === 'KTX ') { const sc = b.readUInt32LE(44); return { fmt: sc === 1 ? 'etc1s' : 'uastc', w: b.readUInt32LE(20), h: b.readUInt32LE(24), layers: Math.max(1, b.readUInt32LE(32)), levels: b.readUInt32LE(40), alpha: null }; }
  if (b[0] === 0x89) return { fmt: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20), levels: 0 };
  if (b[0] === 0xff && b[1] === 0xd8) { let o = 2; while (o < b.length) { if (b[o] !== 0xff) { o++; continue; } const m = b[o + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { fmt: 'jpeg', h: b.readUInt16BE(o + 5), w: b.readUInt16BE(o + 7), levels: 0 }; o += 2 + b.readUInt16BE(o + 2); } }
  if (b.toString('latin1', 8, 12) === 'WEBP') {
    const c = b.toString('latin1', 12, 16);
    if (c === 'VP8 ') return { fmt: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, levels: 0 };
    if (c === 'VP8L') { const v = b.readUInt32LE(21); return { fmt: 'webp', w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1, levels: 0 }; }
    return { fmt: 'webp', w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), levels: 0 };
  }
  return { fmt: '?', w: 0, h: 0, levels: 0 };
}
const MIP = 4 / 3 / 1048576;
/** MB on the card with mips: [Windows (BC7), Apple (ETC1S → ETC2, UASTC → ASTC)]. Pictures that are not KTX2 go up as RGBA8 (the maps' own are packed at run time: gpu-bc.js). */
function onCard(h, alpha) {
  const t = h.w * h.h * (h.layers || 1) * MIP;
  if (h.fmt === 'uastc') return [t, t];
  if (h.fmt === 'etc1s') return [t, alpha ? t : t / 2];
  return [t * 4, t * 4];
}
async function lookAtPicture(bytes, h, kind) {
  let a, b;
  const { createRequire: cr } = await import('node:module'), sharp = cr(import.meta.url)('sharp');
  if (h.fmt === 'etc1s' || h.fmt === 'uastc') { a = await ktx.decodeKTX2(bytes, 0); h.alpha = a.hasAlpha; } else { const r = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); a = { data: r.data, width: r.info.width, height: r.info.height }; }
  const W = a.width, H = a.height, w = W >> 1, hh = H >> 1, d = a.data;
  // spread per channel and slope of a normal map, on every 4th texel
  const s = [0, 0, 0], q = [0, 0, 0]; let n = 0, tilt = 0;
  const step = Math.max(1, Math.floor(Math.max(W, H) / 1024));
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    const o = (y * W + x) * 4; n++;
    for (let c = 0; c < 3; c++) { s[c] += d[o + c]; q[c] += d[o + c] ** 2; }
    if (kind === 'normal') { const nx = d[o] / 127.5 - 1, ny = d[o + 1] / 127.5 - 1, nz = Math.max(.01, d[o + 2] / 127.5 - 1); tilt += Math.atan(Math.hypot(nx, ny) / nz); }
  }
  const spread = q.map((v, c) => Math.sqrt(Math.max(0, v / n - (s[c] / n) ** 2)));
  // finest level against the next one enlarged (box down, bilinear up)
  let top = null;
  if (w > 8 && hh > 8) {
    b = new Float32Array(w * hh * 3);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const o = (y * 2 * W + x * 2) * 4 + c; b[(y * w + x) * 3 + c] = (d[o] + d[o + 4] + d[o + W * 4] + d[o + W * 4 + 4]) / 4; }
    let se = 0, m = 0;
    for (let y = 1; y < H - 2; y += 1 + (step > 1)) for (let x = 1; x < W - 2; x += 1 + (step > 1)) {
      const fx = (x + .5) / 2 - .5, fy = (y + .5) / 2 - .5, ix = Math.min(w - 2, Math.floor(fx)), iy = Math.min(hh - 2, Math.floor(fy)), ux = fx - ix, uy = fy - iy, k = (iy * w + ix) * 3;
      for (let c = 0; c < 3; c++) { const v = (b[k + c] * (1 - ux) + b[k + 3 + c] * ux) * (1 - uy) + (b[k + w * 3 + c] * (1 - ux) + b[k + w * 3 + 3 + c] * ux) * uy; se += (v - d[(y * W + x) * 4 + c]) ** 2; m++; }
    }
    top = se ? 10 * Math.log10(65025 * m / se) : 99;
  }
  return { mean: s.map((v) => Math.round(v / n)), spread: Math.max(...spread), tilt: kind === 'normal' ? tilt / n * 57.2958 : null, top };
}

// ---------------------------------------------------------------- one GLB
const round = (v, d = 3) => (v == null || !Number.isFinite(v) ? v : +v.toFixed(d));
async function audit({ file, family, see, pictures, eye, down }) {
  const buf = fs.readFileSync(path.join(ROOT, file)), { json: j, bin } = glb.readGlb(buf);
  const imageViews = new Set((j.images || []).map((i) => i.bufferView)), viewBytes = (i) => { const bv = j.bufferViews[i], x = bv.extensions && Object.values(bv.extensions)[0]; return x && x.byteLength ? x.byteLength : bv.byteLength; };
  const imgBytes = (j.images || []).reduce((s, im) => s + (im.bufferView != null ? viewBytes(im.bufferView) : 0), 0);
  const geoBytes = (j.bufferViews || []).reduce((s, _, i) => s + (imageViews.has(i) ? 0 : viewBytes(i)), 0);
  const prim = decoder(j, bin), t0 = performance.now();
  for (const m of j.meshes || []) for (const p of m.primitives) if ((p.mode ?? 4) === 4) prim(p);
  const decodeMs = performance.now() - t0;
  // the scene
  const list = [], world = [], parents = new Map(); let empty = 0, mirrored = 0;
  (function walk(ids, m, parent) { for (const i of ids) { const n = j.nodes[i], w = mul(m, local(n)); world[i] = w; parents.set(i, parent); if (n.mesh != null) for (const p of j.meshes[n.mesh].primitives) if ((p.mode ?? 4) === 4) list.push({ node: i, p, w }); if (n.mesh == null && !n.children) empty++; const det = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[4] * (w[1] * w[10] - w[2] * w[9]) + w[8] * (w[1] * w[6] - w[2] * w[5]); if (det < 0 && n.mesh != null) mirrored++; walk(n.children || [], w, i); } })((j.scenes || [{ nodes: j.nodes.map((_, i) => i) }])[j.scene || 0].nodes, ident(), -1);
  let total = 0, verts = 0, geoMem = 0;
  for (const l of list) { l.g = prim(l.p); total += l.g.index.length / 3; }
  const once = new Set();
  for (const l of list) if (!once.has(l.g)) { once.add(l.g); const n = l.g.pos.length / 3; verts += n; const col = l.p.attributes.COLOR_0 != null ? 4 : 0; geoMem += n * (12 + (l.g.nor ? 12 : 0) + (l.g.uv ? 8 : 0) + col) + l.g.index.length * (n > 65535 ? 4 : 2); }
  const P = new Float64Array(total * 9), tri = { two: new Uint8Array(total), clear: new Uint8Array(total), weld: new Int32Array(total * 3), part: new Int32Array(total) };
  const weld = new Map(), points = new Map();
  let t = 0, dup = 0, back = 0, flat = 0, mm5 = 0, area = 0;
  list.forEach((l, li) => {
    const { pos, index } = l.g, w = l.w, m = j.materials?.[l.p.material] || {}, det = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[4] * (w[1] * w[10] - w[2] * w[9]) + w[8] * (w[1] * w[6] - w[2] * w[5]);
    const glass = m.alphaMode === 'BLEND' || !!m.extensions?.KHR_materials_transmission; l.t0 = t; l.area = 0;
    for (let i = 0; i < index.length; i += 3, t++) {
      const order = det < 0 ? [0, 2, 1] : [0, 1, 2], k = [];
      for (let c = 0; c < 3; c++) {
        const v = index[i + order[c]] * 3, o = t * 9 + c * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2];
        P[o] = w[0] * x + w[4] * y + w[8] * z + w[12]; P[o + 1] = w[1] * x + w[5] * y + w[9] * z + w[13]; P[o + 2] = w[2] * x + w[6] * y + w[10] * z + w[14];
        const key = `${Math.round(P[o] * 5000)},${Math.round(P[o + 1] * 5000)},${Math.round(P[o + 2] * 5000)}`;
        let id = weld.get(key); if (id === undefined) weld.set(key, id = weld.size);
        tri.weld[t * 3 + c] = id; k.push(id);
      }
      tri.two[t] = m.doubleSided ? 1 : 0; tri.clear[t] = glass ? 1 : 0; tri.part[t] = li;
      const o = t * 9, ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const a = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; area += a; l.area += a;
      if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2] || a < 1e-10) { flat++; continue; }
      if (Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) < .005) mm5++;
      const s = [...k].sort((x, y) => x - y), key = s.join(), at = k.indexOf(s[0]), turn = k[(at + 1) % 3] === s[1] ? 1 : 2, had = points.get(key) || 0;
      if (had & turn) dup++; else if (had) back++;
      points.set(key, had | turn);
    }
  });
  // what no view reaches
  let unseen = null, coplanar = null, hidden = [];
  if (see && total && total < 900000) {
    const r = see === 'eye' ? eyeViews(P, tri, eye) : outsideViews(P, tri, down ?? -1);
    unseen = 0; coplanar = r.coplanar;
    const per = new Map();
    for (let i = 0; i < total; i++) if (!r.seen[i]) { unseen++; const n = tri.part[i]; per.set(n, (per.get(n) || 0) + 1); }
    hidden = [...per].map(([li, n]) => ({ part: j.nodes[list[li].node].name, mat: j.materials?.[list[li].p.material]?.name, n, of: list[li].g.index.length / 3 })).sort((a, b) => b.n - a.n).slice(0, 12);
  }
  // materials
  const mats = j.materials || [], bare = mats.map((m) => { const { name, extras, ...r } = m; return JSON.stringify(r); }), drawn = new Map();
  for (const l of list) drawn.set(l.p.material, (drawn.get(l.p.material) || 0) + 1);
  // pictures
  const images = [];
  for (let i = 0; i < (j.images || []).length; i++) {
    const im = j.images[i], b = im.bufferView != null ? glb.imageBytes(j, bin, i) : im.uri ? fs.readFileSync(path.join(ROOT, path.dirname(file), decodeURIComponent(im.uri))) : null;
    if (!b) continue;
    const h = pictureHead(b), roles = new Set(), users = [];
    mats.forEach((m, mi) => { for (const s of glb.materialSlots(m)) if (glb.textureSource(j.textures[s.index]) === i) { roles.add(s.key); if (!users.includes(mi)) users.push(mi); } });
    const kind = roles.has('normal') ? 'normal' : roles.has('baseColor') || roles.has('emissive') ? 'color' : 'data';
    const row = { file, i, name: im.name || im.uri || '', uri: im.uri ? path.posix.normalize(path.posix.join(path.posix.dirname(file), im.uri)) : null, roles: [...roles].join('+'), mats: users.map((k) => mats[k].name).join('+'), fmt: h.fmt, w: h.w, h: h.h, bytes: b.length, sha: crypto.createHash('sha1').update(b).digest('hex').slice(0, 12) };
    if (pictures) Object.assign(row, await lookAtPicture(b, h, kind));
    [row.gpuWin, row.gpuApple] = onCard(h, h.alpha);
    // share of the picture that is read, and texels per metre
    const N = 512, hit = new Uint8Array(N * N), dens = []; let any = false;
    for (const l of list) {
      if (!users.includes(l.p.material) || !l.g.uv) continue;
      const { uv, index } = l.g; any = true;
      for (let k = 0, tt = l.t0; k < index.length; k += 3, tt++) {
        const a = index[k] * 2, bb = index[k + 1] * 2, c = index[k + 2] * 2;
        let ax = uv[a] * N, ay = uv[a + 1] * N, bx = uv[bb] * N, by = uv[bb + 1] * N, cx = uv[c] * N, cy = uv[c + 1] * N;
        const ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), o = tt * 9;
        const wa = Math.hypot((P[o + 4] - P[o + 1]) * (P[o + 8] - P[o + 2]) - (P[o + 5] - P[o + 2]) * (P[o + 7] - P[o + 1]), (P[o + 5] - P[o + 2]) * (P[o + 6] - P[o]) - (P[o + 3] - P[o]) * (P[o + 8] - P[o + 2]), (P[o + 3] - P[o]) * (P[o + 7] - P[o + 1]) - (P[o + 4] - P[o + 1]) * (P[o + 6] - P[o]));
        if (wa > 0) dens.push([Math.sqrt(Math.abs(ar) / wa) / N * Math.sqrt(h.w * h.h), wa]);
        const x0 = Math.floor(Math.min(ax, bx, cx) - .5), x1 = Math.ceil(Math.max(ax, bx, cx) + .5), y0 = Math.floor(Math.min(ay, by, cy) - .5), y1 = Math.ceil(Math.max(ay, by, cy) + .5);
        if (x1 - x0 > 2 * N || y1 - y0 > 2 * N) { hit.fill(1); continue; }
        const q = ar ? 1 / ar : 0, e = -.02;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const fx = x + .5, fy = y + .5, g = ((bx - ax) * (fy - ay) - (fx - ax) * (by - ay)) * q, f = ((fx - ax) * (cy - ay) - (cx - ax) * (fy - ay)) * q;
          if (ar && (g < e || f < e || 1 - g - f < e)) continue;
          hit[((y % N + N) % N) * N + (x % N + N) % N] = 1;
        }
      }
    }
    if (any) { row.used = hit.reduce((s, v) => s + v, 0) / hit.length; dens.sort((x, y) => x[0] - y[0]); let half = dens.reduce((s, v) => s + v[1], 0) / 2; for (const [v, w] of dens) if ((half -= w) <= 0) { row.texelsPerM = v; break; } }
    images.push(row);
  }
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < box[c]) box[c] = P[i]; if (P[i] > box[c + 3]) box[c + 3] = P[i]; }
  const parts = [...list.reduce((m, l) => { const n = j.nodes[l.node].name || `#${l.node}`; m.set(n, (m.get(n) || 0) + l.g.index.length / 3); return m; }, new Map())].sort((a, b) => b[1] - a[1]);
  return {
    file, family, bytes: buf.length, jsonBytes: buf.readUInt32LE(12), geoBytes, imgBytes, comp: (j.extensionsUsed || []).includes('KHR_draco_mesh_compression') ? 'draco' : (j.extensionsUsed || []).some((e) => /meshopt/.test(e)) ? 'meshopt' : 'none',
    nodes: j.nodes.length, empty, mirrored, animations: (j.animations || []).length, draws: list.length, mats: mats.length, sameMats: mats.length - new Set(bare).size, twoSided: mats.filter((m) => m.doubleSided).length, glass: mats.filter((m) => m.alphaMode === 'BLEND' || m.extensions?.KHR_materials_transmission).length,
    unusedMats: mats.filter((_, i) => !drawn.has(i)).map((m) => m.name), tris: total, verts, dup, back, flat, mm5, unseen, coplanar: round(coplanar, 5), area: round(area, 1), size: [box[3] - box[0], box[4] - box[1], box[5] - box[2]].map((v) => round(v, 1)),
    geoMB: round(geoMem / 1048576), gpuWin: round(images.reduce((s, i) => s + (i.gpuWin || 0), 0)), gpuApple: round(images.reduce((s, i) => s + (i.gpuApple || 0), 0)), decodeMs: round(decodeMs, 1),
    parts: parts.slice(0, 14), matDraws: [...drawn].map(([m, n]) => [mats[m]?.name, n]).sort((a, b) => b[1] - a[1]).slice(0, 14), hidden, images,
  };
}

if (!isMainThread) {
  await libs();
  parentPort.on('message', async (job) => { try { const r = await audit(job); fs.writeFileSync(job.keep, JSON.stringify(r)); parentPort.postMessage({ ok: r }); } catch (e) { parentPort.postMessage({ error: `${job.file}: ${e.stack || e.message}` }); } });
  parentPort.postMessage({ ready: true });
} else {
  const A = (p) => path.join(ROOT, 'assets', p), ls = (d, re) => (fs.existsSync(A(d)) ? fs.readdirSync(A(d)).filter((f) => re.test(f)).sort().map((f) => `assets/${d}/${f}`) : []);
  const pick = (a, n) => (a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor((i + .5) * a.length / n)]));
  const samples = +arg('--samples', 24), jobs = [];
  const add = (family, files, o = {}) => files.forEach((file) => jobs.push({ family, file, pictures: true, ...o }));
  await libs();
  for (const id of fs.readdirSync(A('aircraft')).sort()) {
    const main = `assets/aircraft/${id}/${id}.glb`, { json: j } = glb.readGlb(fs.readFileSync(path.join(ROOT, main)));
    let eye = null;
    (function walk(ids, m) { for (const i of ids) { const w = mul(m, local(j.nodes[i])); if (j.nodes[i].name === 'eye_pilot') eye = [w[12], w[13], w[14]]; walk(j.nodes[i].children || [], w); } })(j.scenes[0].nodes, ident());
    for (const f of ls(`aircraft/${id}`, /\.glb$/)) add('aircraft', [f], /_cockpit/.test(f) ? { see: 'eye', eye } : /_livery_/.test(f) ? {} : { see: 'out' });
  }
  add('refuel', ls('refuel', /\.glb$/), { see: 'out' });
  for (const m of ['sf', 'ist', 'tr']) {
    add(`${m} landmarks`, ls(`${m}/landmarks`, /\.glb$/), { see: 'out', down: -.5 });
    add(`${m} airports`, ls(`${m}/airports`, /\.glb$/), { see: 'out', down: 0 });
    add(`${m} packs`, [...ls(`${m}/packs`, /\.glb$/), ...ls(`${m}/city/packs/trees`, /\.glb$/), ...ls(`${m}/airports/packs`, /\.glb$/)]);
    add(`${m} trees`, ls(`${m}/city/trees`, /\.glb$/));
    for (const l of ['l0', 'l1', 'l2', 'l3']) { const d = fs.existsSync(A(`${m}/city/packs/meshopt/${l}`)) ? `${m}/city/packs/meshopt/${l}` : `${m}/city/${l}`; add(`${m} city ${l}`, pick(ls(d, /\.glb$/), samples)); }
  }
  const only = arg('--only', null), todo = jobs.filter((x) => !only || new RegExp(only).test(x.file)).sort((a, b) => fs.statSync(path.join(ROOT, b.file)).size - fs.statSync(path.join(ROOT, a.file)).size);
  const out = path.resolve(ROOT, arg('--out', '.cache/model-audit')); fs.mkdirSync(out, { recursive: true });
  const rows = [], errors = []; let next = 0;
  const T0 = Date.now(), store = path.join(out, 'cache'), script = fs.readFileSync(fileURLToPath(import.meta.url)); fs.mkdirSync(store, { recursive: true });
  for (const j of todo) j.keep = path.join(store, crypto.createHash('sha1').update(script).update(JSON.stringify(j)).update(fs.readFileSync(path.join(ROOT, j.file))).digest('hex') + '.json');
  if (!process.argv.includes('--again')) for (let i = todo.length - 1; i >= 0; i--) if (fs.existsSync(todo[i].keep)) { rows.push(JSON.parse(fs.readFileSync(todo[i].keep, 'utf8'))); todo.splice(i, 1); }
  if (todo.length) await Promise.all(Array.from({ length: Math.min(+arg('--jobs', 4), todo.length, os.cpus().length) }, () => new Promise((done) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    w.on('message', (m) => { if (m.ok) rows.push(m.ok); if (m.error) errors.push(m.error); if (next < todo.length) w.postMessage(todo[next++]); else w.terminate().then(done); });
    w.on('error', (e) => { errors.push(String(e.stack || e)); done(); });
  })));
  rows.sort((a, b) => (a.family + a.file < b.family + b.file ? -1 : 1));
  // the same picture in more than one file
  const where = new Map();
  for (const r of rows) for (const i of r.images) { if (!where.has(i.sha)) where.set(i.sha, new Set()); where.get(i.sha).add(i.uri || i.file); }
  for (const r of rows) for (const i of r.images) i.same = where.get(i.sha).size - 1;
  const csv = (name, cols, list) => fs.writeFileSync(path.join(out, name), [cols.join(','), ...list.map((r) => cols.map((c) => { const v = typeof r[c] === 'number' ? round(r[c]) : r[c]; return v == null ? '' : /[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v; }).join(','))].join('\n') + '\n');
  csv('models.csv', ['family', 'file', 'bytes', 'geoBytes', 'imgBytes', 'jsonBytes', 'comp', 'draws', 'mats', 'sameMats', 'twoSided', 'glass', 'tris', 'verts', 'dup', 'back', 'flat', 'mm5', 'unseen', 'coplanar', 'nodes', 'empty', 'mirrored', 'animations', 'geoMB', 'gpuWin', 'gpuApple', 'decodeMs', 'size'], rows);
  csv('images.csv', ['file', 'i', 'name', 'roles', 'mats', 'fmt', 'w', 'h', 'bytes', 'gpuWin', 'gpuApple', 'used', 'texelsPerM', 'top', 'spread', 'tilt', 'same', 'sha'], rows.flatMap((r) => r.images));
  // picture files of the maps, per family (all counted, a few opened)
  const fam = [];
  if (!only) for (const m of ['sf', 'ist', 'tr']) {
    const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (/^[._]/.test(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : /\.(webp|png|jpe?g|ktx2)$/i.test(e.name) ? [path.join(d, e.name)] : [])) : []);
    const groups = new Map();
    for (const f of walk(A(m))) { const k = path.relative(A(''), path.dirname(f)).replace(/(img|hz|night)\/-?\d+.*$/, '$1'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
    for (const [k, fs_] of groups) { const n = fs_.length, some = pick(fs_, 40).map((f) => ({ h: pictureHead(fs.readFileSync(f)), s: fs.statSync(f).size })), bytes = fs_.reduce((s, f) => s + fs.statSync(f).size, 0); fam.push({ family: k, files: n, bytes, mean: bytes / n, fmt: [...new Set(some.map((x) => x.h.fmt))].join('+'), sizes: [...new Set(some.map((x) => `${x.h.w}x${x.h.h}`))].slice(0, 6).join(' '), rgbaMBeach: some.reduce((s, x) => s + x.h.w * x.h.h * 4 * MIP, 0) / some.length }); }
  }
  csv('files.csv', ['family', 'files', 'bytes', 'mean', 'fmt', 'sizes', 'rgbaMBeach'], fam);
  fs.writeFileSync(path.join(out, 'models.json'), JSON.stringify({ at: new Date().toISOString(), rows, files: fam, errors }));
  const show = rows.filter((r) => /aircraft|refuel/.test(r.family) && !/phone|livery/.test(r.file));
  console.table(Object.fromEntries(show.map((r) => [path.basename(r.file), { MB: round(r.bytes / 1048576, 2), draws: r.draws, mats: r.mats, tris: r.tris, unseen: r.unseen, back: r.back + r.dup, mm5: r.mm5, winMB: round(r.gpuWin, 1), appleMB: round(r.gpuApple, 1) }])));
  console.log(`${rows.length} models, ${errors.length} errors, ${Math.round((Date.now() - T0) / 1000)} s → ${path.relative(ROOT, out)}`);
  errors.slice(0, 10).forEach((e) => console.log(e));
}
