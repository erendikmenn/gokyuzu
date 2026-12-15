#!/usr/bin/env node
// Bake the game's aircraft into lightweight, unrigged replicas. Preserve
// the main KTX2 skin with its mips, bake trim to vertex colours, and retain the
// rolling gear and helicopter rotors as independent parts. Never touch hero
// meshes, public livery packages, source textures or their hashes.
//
//   npm ci --prefix tools/assets
//   node tools/assets/online.mjs [--check] [--force] [--only=kaan,f35]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Matrix4, Matrix3, Vector3, Color } from 'three';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { decodeKTX2, dropLevels, encodeKTX2, loadRGBA } from './lib/ktx2.mjs';
import { onlineFleet, auditReplica, useExterior } from './lib/online-fleet.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const check = process.argv.includes('--check'), force = process.argv.includes('--force');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
if (!check) {
  await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  io.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(), 'meshopt.decoder': MeshoptDecoder });
}

function groupFor(id, node, material) {
  if (useExterior(id)) {
    if (material === 'canopy_glass') return 'glass';
    for (let p = node; p; p = p.getParentNode()) {
      if (/^(gear|wheel)_/.test(p.getName())) return 'gear';
    }
    return null;
  }
  if (id === 'a320neo' && material === 'dark') return 'gear';
  if (id === 'uh60') {
    for (let p = node; p; p = p.getParentNode()) {
      if (/^rotor_(main|tail)$/.test(p.getName())) return p;
    }
    return null;
  }
  return /(?:^|_)(?:gear|tire|wheel|hub|chrome|door_inner|leg_door)(?:_|$)/i.test(material) && !/well/.test(material) ? 'gear' : null;
}

function group(name, pivot = [0, 0, 0]) {
  return { name, pivot, positions: [], normals: [], colours: [], uvs: [], indices: [] };
}

const linear = (value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const clamp = (v) => Math.max(0, Math.min(1, v));
const unit = (v) => v < 0 || v > 1 ? v - Math.floor(v) : v;
async function tintOf(texture) {
  if (!texture) return null;
  const bytes = texture.getImage();
  const { data, width, height } = texture.getMimeType() === 'image/ktx2'
    ? await decodeKTX2(dropLevels(bytes, 512)) : await loadRGBA(bytes, 512);
  return (colour, uv) => {
    const x = Math.round(unit(uv[0]) * (width - 1)), y = Math.round(unit(uv[1]) * (height - 1));
    const idx = 4 * (y * width + x);
    for (let k = 0; k < 3; k++) colour[k] *= linear(data[idx + k] / 255);
  };
}

// Place the wing, tail and nacelle alongside the fuselage so readable details
// survive sparse UV islands. Repeat the outer texels into a 4px mip gutter.
const AIRLINER_UVS = {
  fuselage: [0, 0, 1024, 512], wing: [0, 512, 512, 512], tail: [512, 512, 512, 256],
  htail: [512, 768, 256, 256], stab: [512, 768, 256, 256], nacelle: [768, 768, 256, 256],
};
async function airlinerAtlas(src) {
  const size = 1024, data = new Uint8Array(size * size * 4).fill(255);
  for (const mat of src.getRoot().listMaterials()) {
    const rect = AIRLINER_UVS[mat.getName()], tex = mat.getBaseColorTexture();
    if (!rect || !tex) continue;
    const [x, y, w, h] = rect;
    const pixels = await decodeKTX2(dropLevels(tex.getImage(), Math.max(w, h)));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = Math.round(clamp((i - 4) / (w - 9)) * (pixels.width - 1));
      const v = Math.round(clamp((j - 4) / (h - 9)) * (pixels.height - 1));
      const a = 4 * (u + pixels.width * v), b = 4 * (x + i + size * (y + j));
      for (let k = 0; k < 3; k++) data[b + k] = pixels.data[a + k];
    }
  }
  return encodeKTX2({ data, width: size, height: size, alphaMin: 255 },
    { mode: 'etc1s', kind: 'color', threads: 1, mipFilter: 'box' });
}

function addGeometry(g, node, prim, factor, sampler, skinned, rect) {
  const pos = prim.getAttribute('POSITION'), norm = prim.getAttribute('NORMAL');
  const colour = prim.getAttribute('COLOR_0'), uv = prim.getAttribute('TEXCOORD_0');
  const matrix = new Matrix4().fromArray(node.getWorldMatrix());
  const normal = new Matrix3().getNormalMatrix(matrix);
  const v = new Vector3();
  const data = [], rgb = [], st = [0, 0];
  const offset = g.positions.length / 3;
  for (let i = 0; i < pos.getCount(); i++) {
    v.fromArray(pos.getElement(i, data)).applyMatrix4(matrix);
    g.positions.push(v.x - g.pivot[0], v.y - g.pivot[1], v.z - g.pivot[2]);
    if (norm) v.fromArray(norm.getElement(i, data)).applyNormalMatrix(normal);
    else v.set(0, 1, 0);
    g.normals.push(v.x, v.y, v.z);
    if (uv) uv.getElement(i, st);
    if (rect) g.uvs.push((rect[0] + 4.5 + (rect[2] - 9) * clamp(st[0])) / 1024,
      (rect[1] + 4.5 + (rect[3] - 9) * clamp(st[1])) / 1024);
    else if (skinned) g.uvs.push(st[0], st[1]);
    rgb[0] = rgb[1] = rgb[2] = 1;
    if (colour) colour.getElement(i, rgb);
    if (sampler) sampler(rgb, st);
    for (let k = 0; k < 3; k++) g.colours.push(Math.round(255 * clamp(rgb[k] * factor[k])));
  }
  const index = prim.getIndices()?.getArray();
  for (let i = 0; i < (index ? index.length : pos.getCount()); i++) g.indices.push(offset + (index ? index[i] : i));
}

// Preserve UV seams and shading as well as the silhouette. Keep subparts that
// are already small intact. A normalized byte colour costs 3 bytes per vertex.
function addMesh(doc, scene, buffer, g, skin, airliner, exterior) {
  const positions = Float32Array.from(g.positions);
  const n = positions.length / 3;
  const indices = Uint32Array.from(g.indices);
  const keep = exterior ? { skin: 12400, body: 7800, gear: 2400, glass: 1200 }[g.name]
    : g.name === 'skin' ? (airliner ? 14300 : 8200) : g.name === 'body' ? (skin ? 5800 : 11000) : 1800;
  const attrs = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) attrs[i * 5 + j] = g.normals[i * 3 + j];
    if (g.uvs.length) { attrs[i * 5 + 3] = g.uvs[i * 2]; attrs[i * 5 + 4] = g.uvs[i * 2 + 1]; }
  }
  const simplified = indices.length <= keep * 3 ? indices : MeshoptSimplifier.simplifyWithAttributes(
    indices, positions, 3, attrs, 5, [0.03, 0.03, 0.03, 0.1, 0.1], null, 3 * keep, airliner || exterior ? 0.005 : 0.04,
    g.uvs.length && !airliner && !exterior ? ['RegularizeLight'] : ['RegularizeLight', 'Permissive'])[0];
  const [remap, kept] = MeshoptSimplifier.compactMesh(simplified);
  const accessor = (array, type) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
  const pack = (a, size, Type = Float32Array) => {
    const dest = new Type(kept * size);
    for (let i = 0; i < n; i++) {
      const k = remap[i];
      if (k >= kept) continue;
      for (let j = 0; j < size; j++) dest[k * size + j] = a[i * size + j];
    }
    return dest;
  };
  const mat = doc.createMaterial(g.name).setRoughnessFactor(0.53).setMetallicFactor(0.14);
  if (g.name === 'glass') {
    mat.setAlphaMode('BLEND').setBaseColorFactor([1, 1, 1, .45]).setRoughnessFactor(.16).setMetallicFactor(.48);
  }
  const prim = doc.createPrimitive().setMaterial(mat)
    .setIndices(accessor(kept < 65535 ? Uint16Array.from(simplified) : simplified, 'SCALAR'))
    .setAttribute('POSITION', accessor(pack(positions, 3), 'VEC3'))
    .setAttribute('NORMAL', accessor(pack(g.normals, 3), 'VEC3'))
    .setAttribute('COLOR_0', accessor(pack(g.colours, 3, Uint8Array), 'VEC3').setNormalized(true));
  if (g.uvs.length) {
    mat.setBaseColorTexture(skin);
    prim.setAttribute('TEXCOORD_0', accessor(pack(g.uvs, 2), 'VEC2'));
  }
  scene.addChild(doc.createNode(g.name).setMesh(doc.createMesh(g.name).addPrimitive(prim)).setTranslation(g.pivot));
}

async function bake(job) {
  const src = await io.read(job.source);
  const paints = new Map();
  if (job.decal) {
    const overlays = await io.read(job.decal);
    for (const m of overlays.getRoot().listMaterials()) paints.set(m.getName(), m.getBaseColorTexture());
  }
  const doc = new Document();
  doc.getRoot().setExtras({ onlineSource: job.hash });
  const scene = doc.createScene('replica'), buffer = doc.createBuffer();
  const groups = new Map();
  let skin = null, atlas = null;
  const airliner = job.id === 'b737' || job.id === 'a320neo';
  if (airliner) {
    doc.createExtension(KHRTextureBasisu).setRequired(true);
    skin = doc.createTexture('paint').setImage(await airlinerAtlas(src)).setMimeType('image/ktx2');
  }
  for (const node of src.getRoot().listNodes()) {
    if (!node.getMesh() || /_blur$|^screen_/.test(node.getName())) continue;
    for (const prim of node.getMesh().listPrimitives()) {
      const mat = prim.getMaterial(), name = mat?.getName() || '';
      if (job.id === 'a320neo' && name === 'lens') continue;
      if (job.adjustment.hideMaterials?.includes(name)) continue;
      const texture = paints.get(name) || mat?.getBaseColorTexture();
      if (texture && !skin && texture.getMimeType() === 'image/ktx2' && /skin|hull|fuselage/.test(name)) {
        atlas = texture;
        doc.createExtension(KHRTextureBasisu).setRequired(true);
        skin = doc.createTexture('skin').setImage(dropLevels(texture.getImage(), 1024)).setMimeType('image/ktx2');
      }
      const rect = airliner && AIRLINER_UVS[name];
      const use = !!rect || (texture && texture === atlas);
      const part = groupFor(job.id, node, name);
      const key = use ? 'skin' : !part ? 'body' : typeof part === 'string' ? part : part.getName();
      if (!groups.has(key)) groups.set(key, group(key, part?.getWorldTranslation?.()));
      const override = job.adjustment.materials?.[name]?.color;
      const factor = override != null ? new Color(override).toArray() : mat?.getBaseColorFactor() || [1, 1, 1];
      addGeometry(groups.get(key), node, prim, factor, use ? null : await tintOf(texture), use, rect);
    }
  }
  for (const g of groups.values()) addMesh(doc, scene, buffer, g, skin, airliner, useExterior(job.id));
  await doc.transform(draco({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, quantizationVolume: 'scene' }));
  const glb = await io.writeBinary(doc);
  fs.mkdirSync(path.dirname(job.dest), { recursive: true });
  const tmp = job.dest + '.part';
  fs.writeFileSync(tmp, glb);
  auditReplica({ ...job, dest: tmp });
  fs.renameSync(tmp, job.dest);
}

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
for (const job of onlineFleet(ROOT, only)) {
  let fresh = false;
  if (!force) {
    try { auditReplica(job); fresh = true; }
    catch (e) { if (check) throw e; }
  }
  if (!fresh && !check) await bake(job);
  const { draws, triangles, bytes } = auditReplica(job);
  console.log(job.file, draws, 'draws', triangles, 'triangles', Math.round(bytes / 1024), 'KiB');
}
