// Offline additions to the existing, terrain-draped airport buildings. Keep the base
// primitives, texture data, scene anchors and other authors' geometry byte-for-byte.
// npm ci --prefix tools/assets supplies the project's Draco encoder.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readGlb, writeGlb } from '../assets/lib/glb.mjs';

const tools = createRequire(new URL('../assets/package.json', import.meta.url));
const DRACO = 'KHR_draco_mesh_compression';
const maps = { ltfm: 'ist', ltfj: 'ist', ltba: 'ist', ltac: 'tr', ltbj: 'tr', ltbl: 'tr' };
const vec = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const sub = (a, b) => a.map((v, i) => v-b[i]);
const along = (a, d, k) => a.map((v, i) => v+d[i]*k);
const cross = ([x, y, z], [u, v, w]) => [y*w-z*v, z*u-x*w, x*v-y*u];
function unit(v) {
  const n = Math.hypot(...v);
  if (!(n > 1e-8)) throw new Error('Degenerate airport geometry');
  return v.map(x => x/n);
}

// Local Three.js coordinates in metres. +Y is up, positive yaw turns +X toward -Z.
export class Part {
  constructor(name) {
    this.name = name;
    this.faces = [];
  }

  tri(material, a, b, c, uv) { return this.face(material, [a, b, c], uv); }
  quad(material, a, b, c, d, uv) { return this.face(material, [a, b, c, d], uv); }

  face(material, points, uv) {
    if (![3, 4].includes(points.length) || !points.every(p => vec(p))) throw new Error('Invalid face in '+this.name);
    if (uv && (uv.length !== points.length || !uv.every(p => vec(p, 2)))) throw new Error('Invalid UVs in '+this.name);
    this.faces.push({ material, points, uv });
    return this;
  }

  box(material, centre, dimensions, yaw = 0, faces = 'xXyYzZ') {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return this.solid(material, centre, dimensions, [[c, 0, -s], [0, 1, 0], [s, 0, c]], faces);
  }

  beam(material, a, b, width, height = width, faces = 'xXyYzZ') {
    const delta = sub(b, a), axis = unit(delta);
    const side = unit(cross(axis, Math.abs(axis[1]) > .9999 ? [1, 0, 0] : [0, 1, 0]));
    return this.solid(material, along(a, delta, .5), [Math.hypot(...delta), height, width],
      [axis, cross(side, axis), side], faces);
  }

  solid(material, centre, dimensions, axes, faces) {
    if (!vec(dimensions) || dimensions.some(n => n <= 0)) throw new Error('Invalid dimensions in '+this.name);
    const half = axes.map((axis, k) => axis.map(x => x*dimensions[k]/2));
    for (const f of faces) {
      const k = 'xyz'.indexOf(f.toLowerCase()), sign = f === f.toLowerCase() ? -1 : 1;
      if (k < 0) throw new Error('Unknown box side '+f);
      const c = along(centre, half[k], sign), u = half[(k+1)%3], v = half[(k+2)%3];
      const point = (i, j) => along(along(c, u, i), v, j);
      this.quad(material, point(-sign, -1), point(sign, -1), point(sign, 1), point(-sign, 1));
    }
    return this;
  }
}

// Same cells as tools/geo/airports_ist_atlas.py. glTF V starts at the top.
// Ankara and İzmir use separate constant materials. 'glass' stays dark, 'lamp'
// uses the existing day/night-controlled glass. Raw material names also work.
const colours = {
  white: [0, 'metal_white'], grey: [1, 'metal_grey'], dark: [2, 'steel_dark'], concrete: [3, 'concrete'],
  ivory: [5, 'paint_white'], red: [6, 'paint_red'], black: [8, 'steel_dark'], navy: [10, 'steel_dark'],
  metal: [18, 'metal_grey'], glass: [21, 'steel_dark'], lamp: [null, 'glass_cab'],
};
function resolveMaterial(gltf, name) {
  const index = key => gltf.materials.findIndex(m => m.name === key);
  const alias = Object.hasOwn(colours, name) && colours[name];
  if (alias && alias[0] != null && index('ist_atlas') >= 0) {
    const cell = alias[0];
    return { id: index('ist_atlas'), swatch: [(cell%16+.5)/16, (Math.floor(cell/16)+.5)/8] };
  }
  const id = index(alias ? alias[1] : name);
  if (id < 0) throw new Error('Unknown airport material '+name);
  return { id };
}

const full = [[0, 1], [1, 1], [1, 0], [0, 0]];
function batchFaces(gltf, part) {
  const batches = new Map();
  for (const { material, points, uv } of part.faces) {
    const { id, swatch } = resolveMaterial(gltf, material);
    if (!batches.has(id)) batches.set(id, { position: [], normal: [], tex: [], indices: [] });
    const batch = batches.get(id);
    const start = batch.position.length/3;
    const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    for (let i = 0; i < points.length; ++i) {
      batch.position.push(...points[i]);
      batch.normal.push(...normal);
      batch.tex.push(...(swatch || (uv || full)[i]));
    }
    batch.indices.push(start, start+1, start+2);
    if (points.length === 4) batch.indices.push(start, start+2, start+3);
  }
  return batches;
}

let encoder;
export const dracoEncoder = () => encoder ??= tools('draco3dgltf').createEncoderModule();
function compress(module, batch) {
  const builder = new module.MeshBuilder(), mesh = new module.Mesh();
  const enc = new module.Encoder(), output = new module.DracoInt8Array();
  try {
    const count = batch.position.length/3, triangles = batch.indices.length/3;
    builder.AddFacesToMesh(mesh, triangles, Uint32Array.from(batch.indices));
    const attr = (type, size, a) => builder.AddFloatAttributeToMesh(mesh, type, count, size, Float32Array.from(a));
    const attributes = { POSITION: attr(module.POSITION, 3, batch.position), NORMAL: attr(module.NORMAL, 3, batch.normal),
      TEXCOORD_0: attr(module.TEX_COORD, 2, batch.tex) };
    enc.SetTrackEncodedProperties(true);
    enc.SetSpeedOptions(5, 5);
    enc.SetAttributeQuantization(module.POSITION, 17);
    enc.SetAttributeQuantization(module.NORMAL, 10);
    enc.SetAttributeQuantization(module.TEX_COORD, 15);
    const length = enc.EncodeMeshToDracoBuffer(mesh, output);
    if (length <= 0 || enc.GetNumberOfEncodedFaces() !== triangles) throw new Error('Draco airport encoding failed');
    const bytes = Buffer.allocUnsafe(length);
    for (let i = 0; i < length; ++i) bytes[i] = output.GetValue(i);
    return { bytes, attributes, vertices: enc.GetNumberOfEncodedPoints(), triangles };
  } finally {
    for (const object of [output, enc, mesh, builder]) module.destroy(object);
  }
}

// Small additions can use ordinary glTF accessors when the build has no Draco
// encoder. Existing compressed meshes and their required extension stay intact.
function plainPrimitive(gltf, binary, material, batch) {
  const buffer = gltf.buffers[0];
  function add(values, width, componentType, bounds = {}) {
    const pad = (4-buffer.byteLength%4)%4;
    const bytes = Buffer.from(values.buffer);
    const bufferView = gltf.bufferViews.push({ buffer: 0, byteOffset: buffer.byteLength+pad, byteLength: bytes.length })-1;
    binary.push(Buffer.alloc(pad), bytes);
    buffer.byteLength += pad+bytes.length;
    return gltf.accessors.push({ bufferView, componentType, count: values.length/width,
      type: width === 1 ? 'SCALAR' : 'VEC'+width, ...bounds })-1;
  }
  const positions = Float32Array.from(batch.position);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => { min[i%3] = Math.min(min[i%3], v); max[i%3] = Math.max(max[i%3], v); });
  const attributes = {
    POSITION: add(positions, 3, 5126, { min, max }),
    NORMAL: add(Float32Array.from(batch.normal), 3, 5126),
    TEXCOORD_0: add(Float32Array.from(batch.tex), 2, 5126),
  };
  const indices = positions.length/3 < 65536 ? add(Uint16Array.from(batch.indices), 1, 5123)
    : add(Uint32Array.from(batch.indices), 1, 5125);
  return { attributes, indices, material, mode: 4 };
}

export function appendPrimitive(gltf, binary, material, batch, module) {
  const { bytes, attributes, vertices, triangles } = compress(module, batch);
  const buffer = gltf.buffers[0], pad = (16-buffer.byteLength%16)%16;
  binary.push(Buffer.alloc(pad), bytes);
  const bufferView = gltf.bufferViews.push({ buffer: 0, byteOffset: buffer.byteLength+pad, byteLength: bytes.length })-1;
  buffer.byteLength += pad+bytes.length;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  batch.position.forEach((v, i) => { min[i%3] = Math.min(min[i%3], v); max[i%3] = Math.max(max[i%3], v); });
  const accessor = (type, extra) =>
    gltf.accessors.push({ componentType: 5126, count: vertices, type, ...extra })-1;
  return {
    attributes: { POSITION: accessor('VEC3', { min, max }), NORMAL: accessor('VEC3'), TEXCOORD_0: accessor('VEC2') },
    indices: accessor('SCALAR', { componentType: vertices < 65536 ? 5123 : 5125, count: triangles*3 }),
    material, mode: 4, extensions: { [DRACO]: { bufferView, attributes } },
  };
}

/** Build a named layer against any compatible version of the airport GLB.
 * New parts hang from the original scene roots and receive the same terrain
 * drape. Reusing a Part shares its compressed mesh across all placements. */
export async function detailGlb(source, meta, layer, build, { plain = false } = {}) {
  if (!/^[a-z][a-z0-9_-]*$/.test(layer)) throw new Error('Invalid airport detail layer');
  const { json: gltf, bin } = readGlb(source);
  if (!bin || gltf.buffers?.length !== 1 || !gltf.extensionsRequired?.includes(DRACO))
    throw new Error('Expected a Draco-compressed airport GLB');
  const roots = new Map(gltf.scenes[gltf.scene ?? 0].nodes.map(i => [gltf.nodes[i].name, i]));
  const parts = new Map(), placements = [];
  function add(anchor, part, { offset = [0, 0, 0], yaw = 0, scale = [1, 1, 1] } = {}) {
    if (!roots.has(anchor)) throw new Error('Airport anchor missing: '+anchor);
    if (!part.faces.length) throw new Error('Empty airport part '+part.name);
    if (!vec(offset) || !Number.isFinite(yaw) || !vec(scale) || scale.some(s => s <= 0))
      throw new Error('Invalid transform for '+part.name);
    if (!parts.has(part)) parts.set(part, parts.size);
    placements.push({ anchor, index: parts.get(part), offset, yaw, scale });
  }
  await build({ meta, gltf, add });
  if (!placements.length) throw new Error('No airport details for '+meta.icao);
  const signature = createHash('sha256').update(JSON.stringify([[...parts.keys()], placements])).digest('hex');
  const extras = gltf.asset.extras ??= {}, layers = extras.gokyuzuAirportDetail ??= {};
  if (Object.hasOwn(layers, layer)) {
    if (layers[layer].signature !== signature)
      throw new Error('Different '+layer+' layer already present. Rebuild from the airport before this layer.');
    return { data: source, stats: layers[layer], changed: false };
  }
  const module = plain ? null : await dracoEncoder();
  const binary = [bin.subarray(0, gltf.buffers[0].byteLength)], first = gltf.meshes.length;
  for (const part of parts.keys()) {
    const primitives = [];
    for (const [id, batch] of batchFaces(gltf, part))
      primitives.push(plain ? plainPrimitive(gltf, binary, id, batch) : appendPrimitive(gltf, binary, id, batch, module));
    gltf.meshes.push({ name: layer+'_'+part.name, primitives });
  }
  let triangles = 0;
  for (const { anchor, index, offset, yaw, scale } of placements) {
    const mesh = first+index;
    triangles += gltf.meshes[mesh].primitives.reduce((n, p) => n+gltf.accessors[p.indices].count/3, 0);
    const child = { name: layer+'_'+gltf.nodes.length, mesh, translation: offset };
    if (yaw) child.rotation = [0, Math.sin(yaw/2), 0, Math.cos(yaw/2)];
    if (scale.some(x => x !== 1)) child.scale = scale;
    (gltf.nodes[roots.get(anchor)].children ??= []).push(gltf.nodes.push(child)-1);
  }
  const stats = layers[layer] = { signature, triangles, parts: parts.size, placements: placements.length };
  return { data: writeGlb(gltf, Buffer.concat(binary)), stats, changed: true };
}

/** Write one finished file atomically. The root must be a private checkout with assets/.
 * No edits to the manifest, collision data, runway metadata or texture sources. */
export async function addAirportDetail({ root, icao, layer, dryRun = false, plain = false }, build) {
  const id = icao.toLowerCase();
  if (!Object.hasOwn(maps, id)) throw new Error('Unsupported airport '+icao);
  const base = resolve(root, 'assets', maps[id], 'airports', id);
  const file = base+'_buildings.glb';
  const src = readFileSync(file);
  const { data, stats, changed } = await detailGlb(src, JSON.parse(readFileSync(base+'.json')), layer, build, { plain });
  if (changed && !dryRun) {
    const temp = file+'.'+randomUUID()+'.tmp';
    try {
      writeFileSync(temp, data, { flag: 'wx' });
      if (!readFileSync(file).equals(src)) throw new Error('Concurrent edit to '+file);
      renameSync(temp, file);
    } finally {
      rmSync(temp, { force: true });
    }
  }
  return { ...stats, changed, before: src.length, after: data.length };
}
