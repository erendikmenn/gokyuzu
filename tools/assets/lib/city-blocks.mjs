// Reads finished city tiles (Draco or meshopt) and takes them apart: triangles with their normals, blocks (a roof and the
// walls that end on its edge), and height rasters of the roofs. Map metres, heights above the ground.
import fs from 'node:fs';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readGlb } from './glb.mjs';
import { decodePrimitive, replaceGeometry } from './draco-edit.mjs';

const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const isMeshopt = (primitive) => !primitive.extensions?.KHR_draco_mesh_compression;
/** The stored bytes of an accessor behind its meshopt view; `filter`: turned back into numbers. */
async function stored({ json, bin }, id, filter) {
  await MeshoptDecoder.ready;
  const view = json.bufferViews[json.accessors[id].bufferView].extensions.EXT_meshopt_compression, raw = new Uint8Array(view.count * view.byteStride);
  MeshoptDecoder.decodeGltfBuffer(raw, view.count, view.byteStride, bin.subarray(view.byteOffset, view.byteOffset + view.byteLength), view.mode, filter ? view.filter : 'NONE');
  return { raw, view };
}

async function decodeMeshopt(glb, primitive) {
  const read = async (id) => { const a = glb.json.accessors[id], { raw } = await stored(glb, id, true); return { size: SIZE[a.type], array: new TYPES[a.componentType](raw.buffer, 0, a.count * SIZE[a.type]) }; }, attributes = {};
  for (const [name, id] of Object.entries(primitive.attributes)) attributes[name] = await read(id);
  return { index: Uint32Array.from((await read(primitive.indices)).array), attributes };
}

/** A city tile → { glb, primitive, geometry, index, P: [x, y, z …], N: a normal per triangle, S: its area, corners(triangle), layer(triangle), seed(triangle), anchor(triangle) }. */
export async function readTile(file) {
  const glb = readGlb(fs.readFileSync(file)), [primitive] = glb.json.meshes[0].primitives, [tx, , tz] = glb.json.nodes.find((n) => n.mesh != null).translation;
  const geometry = isMeshopt(primitive) ? await decodeMeshopt(glb, primitive) : await decodePrimitive(glb.json, glb.bin, primitive);
  const { index, attributes } = geometry, P = Float64Array.from(attributes.POSITION.array), n = index.length / 3, N = new Float32Array(n * 3), S = new Float32Array(n);
  for (let v = 0; v < P.length; v += 3) { P[v] += tx; P[v + 2] += tz; }
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [index[t * 3] * 3, index[t * 3 + 1] * 3, index[t * 3 + 2] * 3], u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), w = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m);
    S[t] = l / 2;
    for (let k = 0; k < 3; k++) N[t * 3 + k] = l ? m[k] / l : 0;
  }
  const L = attributes.TEXCOORD_2?.array, A = attributes.TEXCOORD_1?.array;
  const corners = (t) => [0, 1, 2].map((k) => { const v = index[t * 3 + k] * 3; return [P[v], P[v + 1], P[v + 2]]; });
  return { glb, primitive, geometry, index, P, N, S, count: n, corners, layer: (t) => Math.round(L[index[t * 3] * 2]), seed: (t) => L[index[t * 3] * 2 + 1], anchor: (t) => [A[index[t * 3] * 2] + tx, A[index[t * 3] * 2 + 1] + tz] };
}

const steep = (tile, t) => Math.abs(tile.N[t * 3 + 1]) < .5;

/** Blocks of a tile whose walls and roofs are separate faces (San Francisco's l2 and l3): lists of triangles. `skip(triangle)` leaves some out. */
export function blocks(tile, skip = () => false) {
  const { index, P, N, count } = tile, parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; }, join = (a, b) => { parent[find(b)] = find(a); };
  const at = (v) => `${P[v * 3].toFixed(2)},${P[v * 3 + 1].toFixed(2)},${P[v * 3 + 2].toFixed(2)}`, edge = (a, b) => [at(a), at(b)].sort().join('|');
  const roofs = new Map(), walls = new Map(), first = new Map(), put = (map, key, t) => (map.get(key) || map.set(key, []).get(key)).push(t);
  for (let t = 0; t < count; t++) {
    if (skip(t)) continue;
    const v = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
    if (!steep(tile, t)) { v.forEach((a, k) => put(roofs, edge(a, v[(k + 1) % 3]), t)); continue; }
    for (const a of v) if (first.has(a)) join(first.get(a), t); else first.set(a, t);
    const top = Math.max(...v.map((a) => P[a * 3 + 1])), up = v.filter((a) => top - P[a * 3 + 1] < .02);
    if (up.length === 2) put(walls, edge(...up), t);
  }
  for (const [key, list] of roofs) {
    const ends = walls.get(key) || [];
    if (!ends.length) for (const t of list) join(list[0], t);
    for (const w of ends) {                          // (a wall between two equally high blocks belongs to the one behind it)
      const a = index[w * 3] * 3, behind = list.find((t) => tile.corners(t).reduce((s, c) => s + (c[0] - P[a]) * N[w * 3] + (c[2] - P[a + 2]) * N[w * 3 + 2], 0) < 0);
      join(behind ?? list[0], w);
    }
  }
  const roofed = new Set(), posts = new Map();
  for (let t = 0; t < count; t++) if (!skip(t) && !steep(tile, t)) roofed.add(find(t));
  for (let t = 0; t < count; t++) {                  // no roof at all (a minaret, a cut block): the faces that share a corner
    if (skip(t) || roofed.has(find(t))) continue;
    for (let k = 0; k < 3; k++) { const key = at(index[t * 3 + k]); if (posts.has(key)) join(posts.get(key), t); else posts.set(key, t); }
  }
  const out = new Map();
  for (let t = 0; t < count; t++) if (!skip(t)) put(out, find(t), t);
  return [...out.values()];
}

/** The square metres of a triangle seen from above: calls each(x, z, y) for every cell whose middle it covers. */
export function cells(tile, t, each) {
  const [a, b, c] = tile.corners(t), d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(d) < 1e-6) return;
  const x0 = Math.floor(Math.min(a[0], b[0], c[0])), x1 = Math.max(a[0], b[0], c[0]), z0 = Math.floor(Math.min(a[2], b[2], c[2])), z1 = Math.max(a[2], b[2], c[2]);
  for (let z = z0 + .5; z < z1; z++) for (let x = x0 + .5; x < x1; x++) {
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (u >= 0 && v >= 0 && u + v <= 1) each(x, z, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
  }
}

/** Highest roof per square metre of a square of the map. */
export class Heights {
  constructor(x, z, size) { this.x = Math.floor(x); this.z = Math.floor(z); this.size = Math.ceil(size); this.y = new Float32Array(this.size * this.size); }
  add(tile, skip = () => false) {
    for (let t = 0; t < tile.count; t++) {
      if (Math.abs(tile.N[t * 3 + 1]) < .05 || skip(t)) continue;                    // (spires count)
      cells(tile, t, (x, z, y) => { const c = Math.floor(x) - this.x, r = Math.floor(z) - this.z; if (c >= 0 && r >= 0 && c < this.size && r < this.size && y > this.y[r * this.size + c]) this.y[r * this.size + c] = y; });
    }
  }
  at(x, z) { const c = Math.floor(x) - this.x, r = Math.floor(z) - this.z; return c >= 0 && r >= 0 && c < this.size && r < this.size ? this.y[r * this.size + c] : 0; }
}

/** The tile without these triangles → { json, bin, box: bounds of what is left }. No vertex moves: a meshopt tile keeps the stored bytes, a Draco tile its grid. */
export async function withoutTriangles({ glb, primitive, geometry, count, P }, gone) {
  const kept = [], at = new Map(), { index, attributes } = geometry, box = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, maxY: 0 };
  for (let t = 0; t < count; t++) if (!gone.has(t)) kept.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  const next = Uint32Array.from(kept, (v) => (at.has(v) || at.set(v, at.size), at.get(v))), json = structuredClone(glb.json), [target] = json.meshes[0].primitives;
  for (const v of at.keys()) { const [x, y, z] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x); box.minZ = Math.min(box.minZ, z); box.maxZ = Math.max(box.maxZ, z); box.maxY = Math.max(box.maxY, y); }
  const pick = (array, size) => { const out = new array.constructor(at.size * size); for (const [v, w] of at) for (let k = 0; k < size; k++) out[w * size + k] = array[v * size + k]; return out; };
  if (!isMeshopt(primitive)) {
    const changed = { json, bin: glb.bin };
    await replaceGeometry(changed, [{ primitive: target, geometry: { index: next, attributes: Object.fromEntries(Object.entries(attributes).map(([name, a]) => [name, { ...a, array: pick(a.array, a.size) }])) } }]);
    return { json: changed.json, bin: changed.bin, box };
  }
  await MeshoptEncoder.ready;
  const parts = [], ids = [...Object.values(primitive.attributes), primitive.indices];
  let offset = 0, room = 0;
  if (new Set(ids.map((id) => json.accessors[id].bufferView)).size !== json.bufferViews.length) throw new Error('views that belong to no attribute');
  for (const id of ids) {
    const { raw, view } = await stored(glb, id, false), isIndex = id === primitive.indices, stride = view.byteStride, n = isIndex ? next.length : at.size;
    const data = isIndex ? new Uint8Array((stride === 2 ? Uint16Array : Uint32Array).from(next).buffer) : pick(raw, stride), coded = Buffer.from(MeshoptEncoder.encodeGltfBuffer(data, n, stride, view.mode));
    const a = json.accessors[id], v = json.bufferViews[a.bufferView];
    a.count = n; v.byteOffset = room; v.byteLength = n * stride; room += Math.ceil((n * stride) / 4) * 4;
    Object.assign(v.extensions.EXT_meshopt_compression, { byteOffset: offset, byteLength: coded.length, count: n });
    parts.push(coded, Buffer.alloc((4 - (coded.length % 4)) % 4)); offset += Math.ceil(coded.length / 4) * 4;
    if (id === primitive.attributes.POSITION && a.min) { const p = pick(attributes.POSITION.array, 3); for (let k = 0; k < 3; k++) { a.min[k] = Infinity; a.max[k] = -Infinity; for (let q = k; q < p.length; q += 3) { a.min[k] = Math.min(a.min[k], p[q]); a.max[k] = Math.max(a.max[k], p[q]); } } }
  }
  json.buffers.forEach((b, k) => { b.byteLength = k === (json.bufferViews[0].extensions.EXT_meshopt_compression.buffer || 0) ? offset : room; });
  return { json, bin: Buffer.concat(parts), box };
}
