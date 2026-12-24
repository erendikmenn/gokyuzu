// Pictures of the missions' aircraft from six sides, drawn by the CPU (no browser, no GPU): is every mark where and whose it should be?
//   node tools/missions/paints.mjs [--dir assets/missions/air] [--out <dir>] [type-paint …]      <type-paint>.png, two rows of three views
// The model is <type>.glb, the paint <type>-<paint>.glb, which only carries its map (tools/assets/air/pack.mjs). Light from above and behind the viewer.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** A .glb → { json, bin, view(i) } with meshopt-packed views unpacked. */
export async function glb(file) {
  await MeshoptDecoder.ready; const b = fs.readFileSync(file), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const view = (i) => {
    const v = json.bufferViews[i], x = v.extensions?.EXT_meshopt_compression || v.extensions?.KHR_meshopt_compression; if (!x) return { d: bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), stride: v.byteStride };
    const out = new Uint8Array(x.count * x.byteStride); MeshoptDecoder.decodeGltfBuffer(out, x.count, x.byteStride, bin.subarray(x.byteOffset || 0, (x.byteOffset || 0) + x.byteLength), x.mode, x.filter); return { d: out, stride: x.byteStride };
  };
  const acc = (i) => {
    const a = json.accessors[i], T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType], w = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], v = view(a.bufferView), step = v.stride || w * T.BYTES_PER_ELEMENT;
    const out = new Float64Array(a.count * w), dv = new DataView(v.d.buffer, v.d.byteOffset, v.d.byteLength), get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType], max = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < w; c++) out[k * w + c] = dv[get]((a.byteOffset || 0) + k * step + c * T.BYTES_PER_ELEMENT, true) / max; return out;
  };
  return { json, view, acc };
}
let draco = null;
/** A draco-packed primitive → { POSITION, TEXCOORD_0, idx } as flat lists. */
async function unpack(g, pr) {
  const x = pr.extensions?.KHR_draco_mesh_compression; if (!x) return null;
  if (!draco) { const req = createRequire(import.meta.url), dir = path.dirname(req.resolve('three/examples/jsm/libs/draco/draco_wasm_wrapper.js')), mod = { exports: {} }; new Function('module', 'exports', 'require', '__dirname', '__filename', fs.readFileSync(path.join(dir, 'draco_wasm_wrapper.js'), 'utf8'))(mod, mod.exports, req, dir, 'draco_wasm_wrapper.js'); draco = await mod.exports({ wasmBinary: fs.readFileSync(path.join(dir, 'draco_decoder.wasm')) }); }
  const D = draco, b = g.view(x.bufferView).d, dec = new D.Decoder(), buf = new D.DecoderBuffer(), m = new D.Mesh(); buf.Init(new Int8Array(b.buffer, b.byteOffset, b.length), b.length); if (!dec.DecodeBufferToMesh(buf, m).ok()) throw new Error('draco');
  const N = m.num_points(), out = { idx: new Float64Array(m.num_faces() * 3) }, f = new D.DracoInt32Array(), a = new D.DracoFloat32Array(); for (let i = 0; i < m.num_faces(); i++) { dec.GetFaceFromMesh(m, i, f); for (let k = 0; k < 3; k++) out.idx[3 * i + k] = f.GetValue(k); }
  for (const [name, w] of [['POSITION', 3], ['TEXCOORD_0', 2]]) if (x.attributes[name] != null) { dec.GetAttributeFloatForAllPoints(m, dec.GetAttributeByUniqueId(m, x.attributes[name]), a); const o = out[name] = new Float64Array(N * w); for (let i = 0; i < o.length; i++) o[i] = a.GetValue(i); }
  for (const o of [f, a, m, buf]) D.destroy(o); D.destroy(dec); return out;
}
/** All triangles of a model in its own space: { p (9 per triangle), t (6), mat }. */
export async function triangles(g) {
  const out = [], M = (n) => { if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0]; return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0, 2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0, 2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, ...t, 1]; };
  const mul = (a, b) => Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; return s; });
  const walk = async (i, up) => {
    const n = g.json.nodes[i], m = mul(up, M(n));
    if (n.mesh != null) for (const pr of g.json.meshes[n.mesh].primitives) {
      const q = await unpack(g, pr), P = q?.POSITION || g.acc(pr.attributes.POSITION), U = q ? q.TEXCOORD_0 : pr.attributes.TEXCOORD_0 != null ? g.acc(pr.attributes.TEXCOORD_0) : null, I = q ? q.idx : pr.indices != null ? g.acc(pr.indices) : Float64Array.from({ length: P.length / 3 }, (_, k) => k), p = [], t = [], x = pr.material != null ? g.json.materials[pr.material].pbrMetallicRoughness?.baseColorTexture?.extensions?.KHR_texture_transform : null;
      for (const k of I) { const a = P[3 * k], b = P[3 * k + 1], c = P[3 * k + 2]; p.push(m[0] * a + m[4] * b + m[8] * c + m[12], m[1] * a + m[5] * b + m[9] * c + m[13], m[2] * a + m[6] * b + m[10] * c + m[14]); if (U) t.push(U[2 * k] * (x?.scale?.[0] ?? 1) + (x?.offset?.[0] ?? 0), U[2 * k + 1] * (x?.scale?.[1] ?? 1) + (x?.offset?.[1] ?? 0)); else t.push(0, 0); }
      out.push({ name: `${n.name || ''}/${g.json.meshes[n.mesh].name || ''}`, p, t, mat: pr.material });
    }
    for (const c of n.children || []) await walk(c, m);
  };
  for (const i of g.json.scenes[g.json.scene || 0].nodes) await walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}
let basis = null;
/** A .ktx2 → { w, h, d (RGBA) } with the transcoder the game itself ships. */
export async function ktx2(bytes) {
  if (!basis) { const req = createRequire(import.meta.url), dir = path.dirname(req.resolve('three/examples/jsm/libs/basis/basis_transcoder.js')), src = fs.readFileSync(path.join(dir, 'basis_transcoder.js'), 'utf8'), mod = { exports: {} }; new Function('module', 'exports', 'require', '__dirname', '__filename', src)(mod, mod.exports, req, dir, 'basis_transcoder.js'); basis = await mod.exports({ wasmBinary: fs.readFileSync(path.join(dir, 'basis_transcoder.wasm')) }); basis.initializeBasis(); }
  const f = new basis.KTX2File(new Uint8Array(bytes)); if (!f.isValid() || !f.startTranscoding()) throw new Error('no valid ktx2'); const w = f.getWidth(), h = f.getHeight(), RGBA32 = 13, d = new Uint8Array(f.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32));
  f.transcodeImage(d, 0, 0, 0, RGBA32, 0, -1, -1); f.close(); f.delete(); return { w, h, d };
}
export function png(w, h, rgb) {
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = (b) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
/** The six sides: what is right, up and towards the viewer, in the model's axes (nose −z, up y, right wing x as in the game). */
const SIDES = [['left', [0, 0, 1], [0, 1, 0], [-1, 0, 0]], ['right', [0, 0, -1], [0, 1, 0], [1, 0, 0]], ['front', [-1, 0, 0], [0, 1, 0], [0, 0, -1]], ['top', [1, 0, 0], [0, 0, -1], [0, 1, 0]], ['below', [-1, 0, 0], [0, 0, -1], [0, -1, 0]], ['back', [1, 0, 0], [0, 1, 0], [0, 0, 1]]];
/** Meshes (triangles()) with their maps ({ [material]: { w, h, d } }) from six sides → rgb of W·3 × W·2. */
export function sixSides(list, maps, W = 640) {
  const img = new Uint8Array(W * 3 * W * 2 * 3).fill(206); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const m of list) for (let i = 0; i < m.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.p[i]); hi[i % 3] = Math.max(hi[i % 3], m.p[i]); }
  const mid = lo.map((v, i) => (v + hi[i]) / 2), k = W * 0.94 / Math.max(...hi.map((v, i) => v - lo[i])), dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
  SIDES.forEach(([, R, U, F], s) => {
    const ox = (s % 3) * W + W / 2, oy = Math.floor(s / 3) * W + W / 2, Z = new Float32Array(W * W).fill(-1e9), x0 = (s % 3) * W, y0 = Math.floor(s / 3) * W;
    for (const m of list) { const T = maps[m.mat] || maps.all; for (let i = 0; i < m.p.length; i += 9) {
      const q = [0, 3, 6].map((o) => { const x = m.p[i + o] - mid[0], y = m.p[i + o + 1] - mid[1], z = m.p[i + o + 2] - mid[2]; return [ox + dot(R, x, y, z) * k, oy - dot(U, x, y, z) * k, dot(F, x, y, z)]; }), [a, b, c] = q, area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-6) continue;
      const e1 = [m.p[i + 3] - m.p[i], m.p[i + 4] - m.p[i + 1], m.p[i + 5] - m.p[i + 2]], e2 = [m.p[i + 6] - m.p[i], m.p[i + 7] - m.p[i + 1], m.p[i + 8] - m.p[i + 2]], n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], L = Math.hypot(...n) || 1, face = dot(F, ...n) / L; if (face < 0) continue;
      const light = 0.55 + 0.35 * face + 0.1 * Math.max(0, n[1] / L), u = m.t.slice(i / 9 * 6, i / 9 * 6 + 6);
      for (let y = Math.max(y0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(y0 + W - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(x0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(x0 + W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
        const px = x + 0.5, py = y + 0.5, wb = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])) / area, wc = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / area, wa = 1 - wb - wc; if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const z = wa * a[2] + wb * b[2] + wc * c[2], j = (y - y0) * W + x - x0; if (z <= Z[j]) continue; Z[j] = z; let col = [150, 150, 150];
        if (T) { const tx = Math.min(T.w - 1, Math.max(0, Math.floor((((wa * u[0] + wb * u[2] + wc * u[4]) % 1) + 1) % 1 * T.w))), ty = Math.min(T.h - 1, Math.max(0, Math.floor((((wa * u[1] + wb * u[3] + wc * u[5]) % 1) + 1) % 1 * T.h))), o = (ty * T.w + tx) * 4; col = [T.d[o], T.d[o + 1], T.d[o + 2]]; }
        const o = (y * W * 3 + x) * 3; for (let c2 = 0; c2 < 3; c2++) img[o + c2] = Math.min(255, col[c2] * light);
      }
    } }
  });
  return { w: W * 3, h: W * 2, rgb: img };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const av = process.argv.slice(2), opt = (k, d) => { const i = av.indexOf(k); return i < 0 ? d : av.splice(i, 2)[1]; }, dir = path.resolve(ROOT, opt('--dir', 'assets/missions/air')), out = opt('--out', path.join(ROOT, 'missions-out')), W = +opt('--size', 640); fs.mkdirSync(out, { recursive: true });
  const all = fs.readdirSync(dir).filter((f) => /^[a-z0-9]+-[a-z0-9]+\.glb$/.test(f)).map((f) => f.slice(0, -4)).filter((f) => !av.length || av.includes(f));
  for (const name of all) {
    const type = name.split('-')[0], M = await glb(path.join(dir, `${type}.glb`)), P = await glb(path.join(dir, `${name}.glb`)), map = await ktx2(P.view(P.json.images[0].bufferView).d), list = (await triangles(M)).filter((m) => !/far|lod|_l1|low/i.test(m.name)), r = sixSides(list, { all: map }, W);
    fs.writeFileSync(path.join(out, `${name}.png`), png(r.w, r.h, r.rgb)); const flat = new Uint8Array(map.w * map.h * 3); for (let i = 0; i < map.w * map.h; i++) for (let c = 0; c < 3; c++) flat[i * 3 + c] = map.d[i * 4 + c]; fs.writeFileSync(path.join(out, `${name}-map.png`), png(map.w, map.h, flat));
    console.log(`${name}: ${list.map((m) => `${m.name} ${m.p.length / 9}`).join(', ')} · map ${map.w}×${map.h}`);
  }
}
