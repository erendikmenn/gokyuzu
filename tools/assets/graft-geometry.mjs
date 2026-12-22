#!/usr/bin/env node
// Put re-built geometry into the GLBs that ship, without touching anything else in them.
//
// The shipped aircraft GLBs carry a livery and textures that a fresh checkout does not have (local brand files, the
// texture scripts' output), and re-encoding every texture for a changed wheel would change every texture. A Blender
// build without textures gives the same geometry as the shipped file (same nodes, triangles, bounds), so a geometry fix
// is built that way, in a scratch copy of the repository, and only the named parts are carried over:
//   - the Draco payload of each primitive is copied byte for byte from the fresh GLB (no second quantisation)
//   - materials are matched by name and stay the shipped ones, with their KTX2 textures
//   - every other buffer view of the shipped file (images, other meshes) is copied byte for byte
//
// usage: node tools/assets/graft-geometry.mjs --from <fresh.glb> --nodes <a,b*,c> [--materials <m1,m2>] <shipped.glb> ...
//   --nodes      node names, `*` as a wildcard at the end; the node's transform is taken over as well
//   --materials  only the primitives with these materials (default: all of the node's primitives)
//   --dry        print the plan, write nothing
// Example (A320neo wheels; full and phone share one geometry, so do the two stand-ins):
//   OUT="$(mktemp -d)"; cp -R blender "$OUT/"; mkdir -p "$OUT/assets/aircraft/a320neo"
//   (cd "$OUT" && GOKYUZU_BRAND=off blender -b --factory-startup -P blender/aircraft/a320neo/build.py -- --skip-interior)
//   A=assets/aircraft/a320neo
//   node tools/assets/graft-geometry.mjs --from "$OUT/$A/a320neo.glb" --nodes 'wheel_*' $A/a320neo.glb $A/a320neo.phone.glb
//   node tools/assets/graft-geometry.mjs --from "$OUT/$A/a320neo_lod.glb" --nodes a320neo_lod_mesh --materials tire,hub \
//     $A/a320neo_lod.glb $A/a320neo_lod.phone.glb
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeGlb, relayoutBuffer, writeFileAtomic } from './lib/glb.mjs';

const DRACO = 'KHR_draco_mesh_compression';
const viewBytes = ({ json, bin }, i) => {
  const v = json.bufferViews[i];
  return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
};

/** Node name test for a list of names, `*` allowed at the end. */
export function nameFilter(list) {
  const exact = new Set(), prefix = [];
  for (const n of list) if (n.endsWith('*')) prefix.push(n.slice(0, -1)); else exact.add(n);
  return (n) => exact.has(n) || prefix.some((p) => n.startsWith(p));
}

/**
 * Replace the geometry of the picked nodes of `ship` by that of `fresh` (both { json, bin }).
 * @returns {{ json, bin, changes: { node, material, from: number, to: number }[] }} triangle counts before / after
 */
export function graft(ship, fresh, { nodes, materials = null }) {
  const json = structuredClone(ship.json), F = fresh.json;
  const pick = nameFilter(nodes), wanted = materials && new Set(materials);
  const replace = new Map(), changes = [];
  const matName = (j, p) => (p.material == null ? '' : j.materials[p.material].name);
  const tris = (j, p) => j.accessors[p.indices].count / 3;

  const material = (p) => {
    const name = matName(F, p);
    const at = (json.materials || []).findIndex((m) => m.name === name);
    if (at >= 0) return at;
    const def = structuredClone(F.materials[p.material]);
    if (JSON.stringify(def).includes('Texture"')) throw new Error(`material ${name} is new here and has textures`);
    return json.materials.push(def) - 1;
  };
  const accessor = (i) => {
    const a = structuredClone(F.accessors[i]);
    if (a.bufferView != null || a.sparse) throw new Error('only Draco-compressed primitives can be carried over');
    return json.accessors.push(a) - 1;
  };
  const primitive = (p) => {
    const d = p.extensions && p.extensions[DRACO];
    if (!d) throw new Error('only Draco-compressed primitives can be carried over');
    const view = json.bufferViews.push({ buffer: 0, byteLength: 0 }) - 1;
    replace.set(view, Buffer.from(viewBytes(fresh, d.bufferView)));
    return {
      attributes: Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, accessor(i)])),
      extensions: { [DRACO]: { bufferView: view, attributes: { ...d.attributes } } },
      indices: accessor(p.indices), material: material(p), ...(p.mode == null ? {} : { mode: p.mode }),
    };
  };

  const names = new Map(json.nodes.map((n, i) => [n.name, i]));
  let found = 0;
  for (const n of F.nodes) {
    if (!pick(n.name || '')) continue;
    if (!names.has(n.name)) throw new Error(`node ${n.name} is not in the shipped GLB`);
    found++;
    const to = json.nodes[names.get(n.name)];
    if (!wanted) for (const k of ['translation', 'rotation', 'scale', 'matrix']) if (n[k]) to[k] = [...n[k]]; else delete to[k];
    if (n.mesh == null) continue;
    if (to.mesh == null) throw new Error(`node ${n.name} has no mesh in the shipped GLB`);
    const mesh = json.meshes[to.mesh];
    const users = json.nodes.filter((q) => q.mesh === to.mesh).length;
    if (users > 1) throw new Error(`the mesh of ${n.name} is shared by ${users} nodes`);
    const now = F.meshes[n.mesh].primitives.filter((p) => !wanted || wanted.has(matName(F, p)));
    const old = mesh.primitives.filter((p) => !wanted || wanted.has(matName(json, p)));
    for (const m of new Set([...old.map((p) => matName(json, p)), ...now.map((p) => matName(F, p))])) {
      const sum = (j, list) => list.filter((p) => matName(j, p) === m).reduce((s, p) => s + tris(j, p), 0);
      changes.push({ node: n.name, material: m, from: sum(json, old), to: sum(F, now) });
    }
    // same place in the list as before (GLTFLoader numbers the meshes of a node in this order)
    const next = new Map(now.map((p) => [matName(F, p), p]));
    const list = [];
    for (const p of mesh.primitives) {
      const m = matName(json, p);
      if (!old.includes(p)) list.push(p);
      else if (next.has(m)) { list.push(primitive(next.get(m))); next.delete(m); }
    }
    for (const p of next.values()) list.push(primitive(p));
    mesh.primitives = list;
  }
  if (!found) throw new Error(`no node matches ${nodes.join(',')}`);
  for (const p of nodes) if (!F.nodes.some((n) => nameFilter([p])(n.name || ''))) throw new Error(`no node matches ${p}`);
  for (const m of materials || []) if (!changes.some((c) => c.material === m)) throw new Error(`no part of ${nodes.join(',')} has the material ${m}`);

  // accessors and buffer views nothing points at any more
  const used = new Set();
  for (const m of json.meshes) for (const p of m.primitives) { for (const i of Object.values(p.attributes)) used.add(i); used.add(p.indices); }
  const at = new Map();
  json.accessors = json.accessors.filter((a, i) => used.has(i) && (at.set(i, at.size), true));
  for (const m of json.meshes) for (const p of m.primitives) {
    for (const k of Object.keys(p.attributes)) p.attributes[k] = at.get(p.attributes[k]);
    p.indices = at.get(p.indices);
  }
  const views = new Set();
  for (const a of json.accessors) if (a.bufferView != null) views.add(a.bufferView);
  for (const im of json.images || []) if (im.bufferView != null) views.add(im.bufferView);
  for (const m of json.meshes) for (const p of m.primitives) if (p.extensions && p.extensions[DRACO]) views.add(p.extensions[DRACO].bufferView);
  const drop = new Set(json.bufferViews.map((_, i) => i).filter((i) => !views.has(i)));
  return { json, bin: relayoutBuffer(json, ship.bin, replace, drop), changes };
}

function main() {
  const argv = process.argv.slice(2), opt = {}, files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry') opt.dry = true;
    else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i];
    else files.push(argv[i]);
  }
  if (!opt.from || !opt.nodes || !files.length) {
    console.error('usage: graft-geometry.mjs --from <fresh.glb> --nodes <a,b*> [--materials <m,n>] [--dry] <shipped.glb> ...');
    process.exit(2);
  }
  const fresh = readGlb(fs.readFileSync(opt.from));
  for (const file of files) {
    const before = fs.readFileSync(file);
    const r = graft(readGlb(before), fresh, { nodes: opt.nodes.split(','), materials: opt.materials && opt.materials.split(',') });
    const after = writeGlb(r.json, r.bin);
    if (!opt.dry) writeFileAtomic(file, after);
    console.log(`${opt.dry ? 'would write' : 'wrote'} ${path.relative(process.cwd(), file)}: ${before.length} -> ${after.length} bytes`);
    for (const c of r.changes) console.log(`  ${c.node} ${c.material}: ${c.from} -> ${c.to} triangles`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
