// Put new nodes into a shipped GLB, take old ones out. Everything that is not named stays
// as it is: Draco payloads and KTX2 images are copied byte for byte (../lib/glb.mjs relayoutBuffer).
import { relayoutBuffer } from '../lib/glb.mjs';

const DRACO = 'KHR_draco_mesh_compression';
export const nodeIndex = (json, name) => json.nodes.findIndex((n) => n.name === name);
export const matName = (json, p) => (p.material == null ? '' : json.materials[p.material].name);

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
