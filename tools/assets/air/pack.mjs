// The missions' light aircraft as the game reads them (src/missions/systems/air/fleet.js), from the raw files the Python steps
// leave in <work dir>: assets/missions/air/<type>.glb with the meshes `body`, `far` (simplified here), `gear` and the
// roughness/metalness sheet, and one <type>-<paint>.glb (.phone.glb: half the size) per paint, which only carries its map.
//   node tools/assets/air/pack.mjs <work dir> [type …]
import { readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { encodeKTX2 } from '../lib/ktx2.mjs';

const OUT = fileURLToPath(new URL('../../../assets/missions/air/', import.meta.url));
const work = process.argv[2], only = process.argv.slice(3);
const FAR = { f16: [3600, 0.01], f4: [3600, 0.012], a320neo: [3600, 0.008], prop: [1700, 0.01], uav: [700, 0.015], cruise: [520, 0.012] };   // triangles, error (of its size)
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression, KHRTextureBasisu])
  .registerDependencies({ 'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule() });

const pixels = async (file, size, kind) => {
  let im = sharp(file).ensureAlpha(); const m = await sharp(file).metadata();
  if (size && size < m.width) im = im.resize(size, size, { kernel: 'lanczos3' });
  const { data, info } = await im.raw().toBuffer({ resolveWithObject: true });
  return encodeKTX2({ data, width: info.width, height: info.height, alphaMin: 255 }, kind === 'color' ? { mode: 'uastc', kind, uastcLevel: 2, rdo: 1.5 } : { mode: 'uastc', kind: 'data', uastcLevel: 2, rdo: 1 });
};
const document = () => { const d = new Document(); d.createBuffer(); d.createExtension(KHRTextureBasisu).setRequired(true); return d; };
async function write(doc, name) {
  mkdirSync(OUT, { recursive: true });
  const bytes = await io.writeBinary(doc), to = path.join(OUT, name), tmp = `${to}.tmp-${process.pid}`;
  writeFileSync(tmp, bytes); renameSync(tmp, to);        // (never in place: the asset folders are hard-linked)
  console.log(name.padEnd(24), bytes.length);
}

/** Drop the points no triangle uses. */
function compact(m, idx) {
  const map = new Map(), out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { let k = map.get(idx[i]); if (k === undefined) map.set(idx[i], k = map.size); out[i] = k; }
  const take = (a, n) => { const o = new Float32Array(map.size * n); for (const [from, to] of map) for (let k = 0; k < n; k++) o[to * n + k] = a[from * n + k]; return o; };
  return { pos: take(m.pos, 3), nor: take(m.nor, 3), uv: take(m.uv, 2), idx: out };
}
function simplified(m, [tris, error]) {
  const [idx, e] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.uv, 2, [0.4, 0.4], null, tris * 3, error, ['Prune']);
  const r = compact(m, idx); console.log('  far', r.idx.length / 3, 'triangles, error', e.toFixed(4)); return r;
}

const files = readdirSync(work), types = files.map((f) => /^out_([a-z0-9]+)\.json$/.exec(f)?.[1]).filter((t) => t && (!only.length || only.includes(t)));
await Promise.all(types.map(async (type) => {
  const meta = JSON.parse(readFileSync(path.join(work, `out_${type}.json`))), raw = readFileSync(path.join(work, `out_${type}.bin`));
  const arr = ([o, n], T) => new T(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + n * 4));
  const doc = document(), scene = doc.createScene(type);
  doc.createExtension(KHRDracoMeshCompression).setRequired(true)
    .setEncoderOptions({ method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, encodeSpeed: 1, decodeSpeed: 5, quantizationBits: { POSITION: 14, NORMAL: 9, TEX_COORD: 13 } });
  const orm = doc.createTexture('orm').setMimeType('image/ktx2').setImage(await pixels(path.join(work, `out_${type}_orm.png`), 0, 'data'));
  const mat = doc.createMaterial('air').setMetallicFactor(1).setRoughnessFactor(1).setMetallicRoughnessTexture(orm);
  const add = (name, m) => {
    const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(doc.getRoot().listBuffers()[0]);
    const p = doc.createPrimitive().setIndices(acc(m.idx, 'SCALAR')).setAttribute('POSITION', acc(m.pos, 'VEC3')).setAttribute('NORMAL', acc(m.nor, 'VEC3')).setAttribute('TEXCOORD_0', acc(m.uv, 'VEC2')).setMaterial(mat);
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)));
  };
  for (const name of ['body', 'gear']) {
    if (!meta[name]) continue;
    const e = meta[name], m = compact({ pos: arr(e.pos, Float32Array), nor: arr(e.nor, Float32Array), uv: arr(e.uv, Float32Array) }, arr(e.idx, Uint32Array));
    add(name, m);
    if (name === 'body') add('far', simplified(m, FAR[type]));
  }
  await write(doc, `${type}.glb`);
  for (const f of files) {
    const paint = new RegExp(`^out_${type}-([a-z0-9]+)_rgb\\.png$`).exec(f)?.[1];
    if (!paint) continue;
    const full = (await sharp(path.join(work, f)).metadata()).width;
    for (const [size, ext] of [[0, '.glb'], ...(full > 1024 ? [[1024, '.phone.glb']] : [])]) {
      const d = document(), b = d.getRoot().listBuffers()[0];
      const t = d.createTexture(paint).setMimeType('image/ktx2').setImage(await pixels(path.join(work, f), size, 'color'));
      const acc = (a, k) => d.createAccessor().setType(k).setArray(new Float32Array(a)).setBuffer(b);
      const p = d.createPrimitive().setAttribute('POSITION', acc([0, 0, 0, 0, 0, 0, 0, 0, 0], 'VEC3')).setAttribute('TEXCOORD_0', acc([0, 0, 0, 0, 0, 0], 'VEC2')).setMaterial(d.createMaterial('paint').setBaseColorTexture(t));
      d.createScene().addChild(d.createNode('paint').setMesh(d.createMesh('paint').addPrimitive(p)));
      await write(d, `${type}-${paint}${ext}`);
    }
  }
}));
