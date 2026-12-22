// Put new nodes into a shipped GLB, take old ones out, cut moving parts out of a baked mesh. Everything that is not named stays
// as it is: Draco payloads and KTX2 images are copied byte for byte (../lib/glb.mjs relayoutBuffer).
import { relayoutBuffer } from '../lib/glb.mjs';
import { decodePrimitive, replaceGeometry } from '../lib/draco-edit.mjs';

const DRACO = 'KHR_draco_mesh_compression';
export const nodeIndex = (json, name) => json.nodes.findIndex((n) => n.name === name);
export const matName = (json, p) => (p.material == null ? '' : json.materials[p.material].name);
const parentOf = (json, i) => json.nodes.find((n) => n.children?.includes(i));

/** Removes nodes with everything below them, then the meshes, accessors and buffer views that nothing uses any more. */
export function removeNodes(glb, pick) {
  const { json } = glb, gone = new Set();
  const take = (i) => { gone.add(i); for (const c of json.nodes[i].children || []) take(c); };
  json.nodes.forEach((n, i) => { if (pick(n.name || '', n)) take(i); });
  if (!gone.size) return 0;
  const at = new Map();
  json.nodes.forEach((n, i) => { if (!gone.has(i)) at.set(i, at.size); });
  json.nodes = json.nodes.filter((n, i) => !gone.has(i));
  const renumber = (list) => list.filter((i) => at.has(i)).map((i) => at.get(i));
  for (const n of json.nodes) if (n.children) { n.children = renumber(n.children); if (!n.children.length) delete n.children; }
  for (const s of json.scenes) s.nodes = renumber(s.nodes);
  sweep(glb);
  return gone.size;
}

/** Drops unused meshes, accessors and Draco views. (Materials stay: the game and the liveries know them by name.) */
export function sweep(glb) {
  const { json } = glb, keep = (list, used) => {
    const at = new Map();
    const out = list.filter((_, i) => used.has(i) && (at.set(i, at.size), true));
    return [out, at];
  };
  const [meshes, mesh] = keep(json.meshes, new Set(json.nodes.filter((n) => n.mesh != null).map((n) => n.mesh)));
  json.meshes = meshes;
  for (const n of json.nodes) if (n.mesh != null) n.mesh = mesh.get(n.mesh);
  const prims = json.meshes.flatMap((m) => m.primitives);
  const [accessors, accessor] = keep(json.accessors, new Set(prims.flatMap((p) => [p.indices, ...Object.values(p.attributes)])));
  json.accessors = accessors;
  for (const p of prims) {
    p.indices = accessor.get(p.indices);
    for (const k of Object.keys(p.attributes)) p.attributes[k] = accessor.get(p.attributes[k]);
  }
  const used = new Set([...json.images || []].map((i) => i.bufferView));
  for (const a of json.accessors) if (a.bufferView != null) used.add(a.bufferView);
  for (const p of prims) if (p.extensions?.[DRACO]) used.add(p.extensions[DRACO].bufferView);
  glb.bin = relayoutBuffer(json, glb.bin, new Map(), new Set(json.bufferViews.map((_, i) => i).filter((i) => !used.has(i))));
}

/**
 * Copies nodes (with everything below them) of `src` below the node `parent` of `glb`. Materials are matched by name; one that
 * is new comes along (without textures). `src` and `glb` share the frame: roots are placed with their own transform.
 */
export function addNodes(glb, src, roots, parent) {
  const { json } = glb, S = src.json, views = new Map(), at = new Map();
  const material = (i) => {
    const name = S.materials[i].name, k = json.materials.findIndex((m) => m.name === name);
    if (k >= 0) return k;
    if (JSON.stringify(S.materials[i]).includes('Texture"')) throw new Error(`material ${name} is new here and has textures`);
    return json.materials.push(structuredClone(S.materials[i])) - 1;
  };
  const accessor = (i) => {
    const { bufferView, byteOffset, ...a } = structuredClone(S.accessors[i]);
    return json.accessors.push(a) - 1;
  };
  const mesh = (i) => json.meshes.push({ name: S.meshes[i].name, primitives: S.meshes[i].primitives.map((p) => {
    const d = p.extensions?.[DRACO];
    if (!d) throw new Error('only Draco-compressed primitives can be carried over');
    const v = S.bufferViews[d.bufferView], view = json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: 0 }) - 1;
    views.set(view, Buffer.from(src.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)));
    return { attributes: Object.fromEntries(Object.entries(p.attributes).map(([k, a]) => [k, accessor(a)])), indices: accessor(p.indices),
      material: material(p.material), extensions: { [DRACO]: { bufferView: view, attributes: { ...d.attributes } } } };
  }) }) - 1;
  const node = (i) => {
    const { children, mesh: m, ...n } = structuredClone(S.nodes[i]);
    if (nodeIndex(json, n.name) >= 0) throw new Error(`node ${n.name} is already there`);
    const k = json.nodes.push(n) - 1;
    at.set(n.name, k);
    if (m != null) n.mesh = mesh(m);
    if (children) n.children = children.map(node);
    return k;
  };
  for (const [name, below] of roots.map((r) => (Array.isArray(r) ? r : [r, parent]))) {
    const i = nodeIndex(S, name), to = below === null ? null : json.nodes[nodeIndex(json, below)];
    if (i < 0 || to === undefined) throw new Error(`no node ${i < 0 ? name : below}`);
    const k = node(i);
    if (to) (to.children ||= []).push(k); else json.scenes[0].nodes.push(k);
  }
  glb.bin = relayoutBuffer(json, glb.bin, views);
  return at;
}

/** Connected pieces of a primitive (vertices at the same place are one): [{ faces: [first index, …], lo, hi }]. */
export function pieces({ index, attributes: { POSITION: { array: P, grid } } }) {
  const step = grid.range / (2 ** grid.bits - 1), seen = new Map(), parent = [], id = new Int32Array(P.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = `${Math.round(P[3 * i] / step)},${Math.round(P[3 * i + 1] / step)},${Math.round(P[3 * i + 2] / step)}`;
    if (!seen.has(k)) { seen.set(k, parent.length); parent.push(parent.length); }
    id[i] = seen.get(k);
  }
  const root = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) parent[root(id[index[i + k]])] = root(id[index[i]]);
  const list = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const r = root(id[index[i]]);
    if (!list.has(r)) list.set(r, { faces: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
    const c = list.get(r);
    c.faces.push(i);
    for (let k = 0; k < 9; k++) {
      const v = P[3 * index[i + (k / 3 | 0)] + k % 3];
      c.lo[k % 3] = Math.min(c.lo[k % 3], v); c.hi[k % 3] = Math.max(c.hi[k % 3], v);
    }
  }
  return [...list.values()];
}

/**
 * Takes connected pieces out of the mesh of node `from` and gives them nodes of their own beside it, with the same material and
 * UVs. parts: [{ name, pivot, lo, hi, faces }]: every piece that lies in the box lo..hi; `faces` is the expected triangle count.
 */
export async function cutParts(glb, from, parts) {
  const { json } = glb, source = json.nodes[nodeIndex(json, from)], owner = parentOf(json, nodeIndex(json, from));
  const [primitive] = json.meshes[source.mesh].primitives, g = await decodePrimitive(json, glb.bin, primitive);
  const list = pieces(g), taken = new Set(), edits = [];
  for (const { name, pivot, lo, hi, faces } of parts) {
    const mine = list.filter((c) => c.lo.every((v, k) => v >= lo[k] && c.hi[k] <= hi[k]));
    const first = mine.flatMap((c) => c.faces);
    if (first.length !== faces) throw new Error(`${name}: ${first.length} triangles in its box, ${faces} expected`);
    const at = new Map(), index = [];
    for (const i of first) {
      if (taken.has(i)) throw new Error(`${name}: a triangle belongs to two parts`);
      taken.add(i);
      for (let k = 0; k < 3; k++) { const v = g.index[i + k]; if (!at.has(v)) at.set(v, at.size); index.push(at.get(v)); }
    }
    const attributes = {};
    for (const [key, { size, array, grid }] of Object.entries(g.attributes)) {
      const out = new Float32Array(at.size * size);
      for (const [v, i] of at) for (let k = 0; k < size; k++) out[i * size + k] = array[v * size + k] - (key === 'POSITION' ? pivot[k] : 0);
      attributes[key] = { size, array: out, grid };
    }
    const P = attributes.POSITION.array, min = [0, 1, 2].map((k) => P.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), Infinity));
    const range = Math.max(...P.map((v, i) => v - min[i % 3]));
    attributes.POSITION.grid = { bits: 14, origin: min, range };
    const accessor = (type, componentType, more) => json.accessors.push({ componentType, count: 0, type, ...more }) - 1;
    const copy = { attributes: Object.fromEntries(Object.keys(attributes).map((k) => [k, accessor(`VEC${attributes[k].size}`, 5126,
      k === 'POSITION' ? { min: [0, 0, 0], max: [0, 0, 0] } : {})])), indices: accessor('SCALAR', 5123), material: primitive.material,
      extensions: { [DRACO]: { bufferView: json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: 0 }) - 1, attributes: {} } } };
    const mesh = json.meshes.push({ name, primitives: [copy] }) - 1;
    const node = json.nodes.push({ name, mesh, translation: [...pivot] }) - 1;
    if (owner) owner.children.push(node); else json.scenes[0].nodes.push(node);
    edits.push({ primitive: copy, geometry: { index: Uint32Array.from(index), attributes } });
  }
  const rest = [];
  for (let i = 0; i < g.index.length; i += 3) if (!taken.has(i)) rest.push(g.index[i], g.index[i + 1], g.index[i + 2]);
  edits.push({ primitive, geometry: { ...g, index: Uint32Array.from(rest) } });
  await replaceGeometry(glb, edits);
}
