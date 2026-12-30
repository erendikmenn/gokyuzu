#!/usr/bin/env node
// Copies one node of a GLB, with everything below it, into another GLB: meshes, materials, textures and images go over byte for
// byte (Draco payloads, KTX2 images), nothing is decoded. For a rebuild that leaves out a part which another file already has in its
// final form: the A320neo's `interior_lite` is baked from the detailed flight deck, so an exterior-only build takes it from the file
// in use instead of baking the deck again.
//
// usage: node tools/assets/attach-node.mjs --from <with the node.glb> --node <name> [--parent <name>] [--same-materials] <file.glb> …
//   the node goes below --parent (default: the target's scene root node); a node of that name already there is an error
//   --same-materials: a material whose name the target has is the target's one (nothing of it is copied)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readGlb, writeGlb, textureSource, writeFileAtomic } from './lib/glb.mjs';

/** Adds node `name` of `src` ({ json, bin }) to `dst` below `parent`; returns the new { json, bin }. */
export function attachNode(src, dst, name, parent = null, { sameMaterials = false } = {}) {
  const S = src.json, D = dst.json;
  const root = S.nodes.findIndex((n) => n.name === name);
  if (root < 0) throw new Error(`no node ${name} in the source`);
  if (D.nodes.some((n) => n.name === name)) throw new Error(`the target already has a node ${name}`);
  const at = parent ? D.nodes.findIndex((n) => n.name === parent) : D.scenes[D.scene || 0].nodes[0];
  if (at < 0) throw new Error(`no node ${parent} in the target`);
  const chunks = [dst.bin];
  let size = dst.bin.length;
  const copier = (key, copy) => {
    const map = new Map();
    return (i) => {
      if (i == null) return i;
      if (!map.has(i)) { const o = copy(structuredClone(S[key][i])); (D[key] = D[key] || []).push(o); map.set(i, D[key].length - 1); }
      return map.get(i);
    };
  };
  const view = copier('bufferViews', (v) => {
    const data = src.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), pad = (16 - (size % 16)) % 16;
    if (pad) { chunks.push(Buffer.alloc(pad)); size += pad; }
    v.byteOffset = size; v.buffer = 0;
    chunks.push(data); size += data.length;
    return v;
  });
  const accessor = copier('accessors', (a) => { if (a.sparse) throw new Error('sparse accessor'); if (a.bufferView != null) a.bufferView = view(a.bufferView); return a; });
  const image = copier('images', (i) => { i.bufferView = view(i.bufferView); return i; });
  const sampler = copier('samplers', (s) => s);
  const texture = copier('textures', (t) => {
    const from = textureSource(t);
    if (t.source != null) t.source = image(t.source);
    if (t.extensions?.KHR_texture_basisu) t.extensions.KHR_texture_basisu.source = image(from);
    if (t.sampler != null) t.sampler = sampler(t.sampler);
    return t;
  });
  const slots = (o) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') { if (/Texture$/.test(k) && v.index != null) v.index = texture(v.index); else slots(v); } };
  const copied = copier('materials', (m) => { slots(m); return m; });
  const material = (i) => { const there = sameMaterials && i != null ? D.materials.findIndex((m) => m.name === S.materials[i].name) : -1; return there < 0 ? copied(i) : there; };
  const mesh = copier('meshes', (m) => {
    for (const p of m.primitives) {
      if (p.targets) throw new Error('morph targets');
      for (const k of Object.keys(p.attributes)) p.attributes[k] = accessor(p.attributes[k]);
      p.indices = accessor(p.indices);
      p.material = material(p.material);
      const d = p.extensions?.KHR_draco_mesh_compression;
      if (d) d.bufferView = view(d.bufferView);
    }
    return m;
  });
  const node = copier('nodes', (n) => { if (n.skin != null) throw new Error('skinned node'); if (n.mesh != null) n.mesh = mesh(n.mesh); if (n.children) n.children = n.children.map(node); return n; });
  (D.nodes[at].children = D.nodes[at].children || []).push(node(root));
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (S[k]) D[k] = [...new Set([...(D[k] || []), ...S[k]])];
  const bin = Buffer.concat(chunks);
  D.buffers[0].byteLength = bin.length;
  return { json: D, bin };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2), take = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1]; };
  const from = take('--from'), name = take('--node'), parent = take('--parent'), same = argv.indexOf('--same-materials'), sameMaterials = same >= 0;
  if (sameMaterials) argv.splice(same, 1);
  if (!from || !name || !argv.length) throw new Error('usage: attach-node.mjs --from <a.glb> --node <name> [--parent <name>] [--same-materials] <file.glb> …');
  for (const f of argv) {
    const out = attachNode(readGlb(fs.readFileSync(from)), readGlb(fs.readFileSync(f)), name, parent, { sameMaterials });
    writeFileAtomic(f, writeGlb(out.json, out.bin));
    console.log(`${f}: + ${name}, ${fs.statSync(f).size} bytes`);
  }
}
