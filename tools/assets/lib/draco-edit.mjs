// Edit the geometry of single Draco primitives of a GLB. A primitive is decoded, changed and encoded again on its own
// quantization grid (same bits, origin and range, so an untouched vertex keeps its exact position); every other
// bufferView is copied byte for byte (lib/glb.mjs relayoutBuffer).
import draco3d from 'draco3dgltf';
import { relayoutBuffer } from './glb.mjs';

const EXT = 'KHR_draco_mesh_compression';
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
let modules = null;
const draco = () => (modules ||= Promise.all([draco3d.createDecoderModule({}), draco3d.createEncoderModule({})]));

/** Primitives by material name: [{ mesh, primitive }]. */
export const primitivesOf = (json, material) => json.meshes.flatMap((mesh) => mesh.primitives
  .filter((p) => p.material != null && json.materials[p.material].name === material).map((primitive) => ({ mesh, primitive })));

/** Decode one Draco primitive → { index: Uint32Array, attributes: { NAME: { size, array, grid } } } (grid = quantization). */
export async function decodePrimitive(json, bin, primitive) {
  const [D] = await draco();
  const ext = primitive.extensions[EXT], view = json.bufferViews[ext.bufferView];
  const bytes = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const decode = (skipTransform) => {
    const buffer = new D.DecoderBuffer(), decoder = new D.Decoder(), mesh = new D.Mesh();
    buffer.Init(new Int8Array(bytes), bytes.length);
    if (skipTransform) decoder.SkipAttributeTransform(D.POSITION), decoder.SkipAttributeTransform(D.TEX_COORD), decoder.SkipAttributeTransform(D.NORMAL), decoder.SkipAttributeTransform(D.COLOR);
    if (!decoder.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error('Draco decode failed');
    D.destroy(buffer);
    return { decoder, mesh };
  };
  const raw = decode(true), { decoder, mesh } = decode(false);
  const points = mesh.num_points(), faces = mesh.num_faces();
  const index = new Uint32Array(faces * 3), tri = new D.DracoInt32Array();
  for (let f = 0; f < faces; f++) { decoder.GetFaceFromMesh(mesh, f, tri); for (let k = 0; k < 3; k++) index[f * 3 + k] = tri.GetValue(k); }
  const attributes = {};
  for (const [name, id] of Object.entries(ext.attributes)) {
    if (json.accessors[primitive.attributes[name]].componentType !== 5126) throw new Error(`${name}: only float attributes are supported`);
    const size = SIZE[json.accessors[primitive.attributes[name]].type];
    const values = new D.DracoFloat32Array(), array = new Float32Array(points * size);
    decoder.GetAttributeFloatForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, id), values);
    for (let i = 0; i < array.length; i++) array[i] = values.GetValue(i);
    const attribute = raw.decoder.GetAttributeByUniqueId(raw.mesh, id);
    let grid;
    if (name === 'NORMAL') {
      const t = new D.AttributeOctahedronTransform();
      grid = t.InitFromAttribute(attribute) ? { bits: t.quantization_bits() } : null;
    } else {
      const t = new D.AttributeQuantizationTransform();
      grid = t.InitFromAttribute(attribute) ? { bits: t.quantization_bits(), origin: Array.from({ length: size }, (_, k) => t.min_value(k)), range: t.range() } : null;
    }
    attributes[name] = { size, array, grid };
    D.destroy(values);
  }
  for (const used of [tri, raw.mesh, raw.decoder, mesh, decoder]) D.destroy(used);   // (a whole city does not fit in the decoder's memory)
  return { index, attributes };
}

/** Encode geometry as returned by decodePrimitive → { data: Buffer, ids: { NAME: id }, points, faces }. */
async function encode({ index, attributes }) {
  const [, E] = await draco();
  const uvSets = Object.keys(attributes).filter((name) => name.startsWith('TEXCOORD_')).length;
  const each = uvSets > 2;                            // the plain encoder has one grid for each type; the other one has a grid for each attribute
  const builder = new E.MeshBuilder(), mesh = new E.Mesh(), ids = {}, grids = [];
  const points = attributes.POSITION.array.length / 3, seen = new Set();
  builder.AddFacesToMesh(mesh, index.length / 3, index);
  for (const [name, { size, array, grid }] of Object.entries(attributes)) {
    // so with the plain one a second UV set goes in as a generic attribute (glTF finds it by its id)
    const type = name === 'POSITION' ? E.POSITION : name === 'NORMAL' ? E.NORMAL : name === 'TEXCOORD_0' || (each && name.startsWith('TEXCOORD_')) ? E.TEX_COORD : name === 'COLOR_0' ? E.COLOR : E.GENERIC;
    ids[name] = builder.AddFloatAttribute(mesh, type, points, size, array);
    if (!grid) continue;
    if (!each && seen.has(type)) throw new Error(`two attributes of the type of ${name}: the encoder has one grid for each type`);
    seen.add(type);
    grids.push([each ? ids[name] : type, type, size, grid]);
  }
  const encoder = each ? new E.ExpertEncoder(mesh) : new E.Encoder();
  for (const [key, type, size, grid] of grids) {
    if (type === E.NORMAL) encoder.SetAttributeQuantization(key, grid.bits);
    else encoder.SetAttributeExplicitQuantization(key, grid.bits, size, grid.origin, grid.range);
  }
  encoder.SetSpeedOptions(3, 3);
  encoder.SetEncodingMethod(E.MESH_EDGEBREAKER_ENCODING);
  encoder.SetTrackEncodedProperties(true);
  const out = new E.DracoInt8Array(), length = each ? encoder.EncodeToDracoBuffer(false, out) : encoder.EncodeMeshToDracoBuffer(mesh, out);
  if (length <= 0) throw new Error('Draco encode failed');
  const data = Buffer.alloc(length);
  for (let i = 0; i < length; i++) data[i] = out.GetValue(i);
  return { data, ids, points: encoder.GetNumberOfEncodedPoints(), faces: encoder.GetNumberOfEncodedFaces() };
}

/**
 * Replace the geometry of primitives: edits = [{ primitive, geometry }]. `glb` = { json, bin } is updated in place. A
 * vertex that leaves the primitive's grid is an error (it would be clamped).
 */
export async function replaceGeometry(glb, edits) {
  const views = new Map();
  for (const { primitive, geometry } of edits) {
    for (const [name, { size, array, grid }] of Object.entries(geometry.attributes)) {
      if (!grid?.origin) continue;
      const slack = Math.max(1e-5, grid.range / 2 ** grid.bits / 50);     // a tile of 2 km: single precision itself is off by 6e-5
      for (let i = 0; i < array.length; i++) {
        const v = array[i] - grid.origin[i % size];
        if (v < -slack || v > grid.range + slack) throw new Error(`${name} leaves the quantization grid`);
      }
    }
    const { data, ids, points, faces } = await encode(geometry);
    const ext = primitive.extensions[EXT];
    ext.attributes = ids;
    views.set(ext.bufferView, data);
    glb.json.accessors[primitive.indices].count = faces * 3;
    for (const name of Object.keys(ids)) {
      const a = glb.json.accessors[primitive.attributes[name]], { size, array } = geometry.attributes[name];
      a.count = points;
      if (!a.min) continue;
      a.min = Array.from({ length: size }, () => Infinity); a.max = Array.from({ length: size }, () => -Infinity);
      for (const v of geometry.index) for (let k = 0; k < size; k++) {
        a.min[k] = Math.min(a.min[k], array[v * size + k]); a.max[k] = Math.max(a.max[k], array[v * size + k]);
      }
    }
  }
  glb.bin = relayoutBuffer(glb.json, glb.bin, views);
}
