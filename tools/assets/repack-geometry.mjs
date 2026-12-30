#!/usr/bin/env node
// The same geometry in fewer bytes: Blender's exporter packs a baked mesh loosely (the F-4's `ck_main`: 223 KB, 150 KB here). The
// parts are decoded and encoded again on their own quantization grid (lib/draco-edit.mjs; its origin is rounded to a millionth), and
// every triangle is compared, corner by corner, before the file is written: the same steps of the old grid, the same normals.
// It takes a little longer to decode: `ck_main` 44 ms in place of 31 on an M-series Mac.
// Run it on the _orig, then on the converted files with --orig: they get the source mark of the new _orig, and textures.mjs finds them
// up to date without encoding the images again.
//
// usage: node tools/assets/repack-geometry.mjs --nodes a,b [--orig <_orig.glb>] <file.glb> …
import crypto from 'node:crypto';
import fs from 'node:fs';
import { readGlb, writeFileAtomic, writeGlb } from './lib/glb.mjs';
import { decodePrimitive, replaceGeometry } from './lib/draco-edit.mjs';

const argv = process.argv.slice(2), option = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv.splice(i, 2)[1]; };
const nodes = option('--nodes')?.split(','), orig = option('--orig');
if (!nodes || !argv.length) throw new Error('usage: repack-geometry.mjs --nodes a,b [--orig <_orig.glb>] <file.glb> …');

/** Triangles as sorted text: steps of places, coordinates and colours on the grids of `first`, each triangle from its smallest corner on (its winding stays). */
function triangles({ index, attributes }, first = attributes) {
  const exact = Object.entries(attributes).filter(([k]) => k !== 'NORMAL'), corner = (v) => exact.map(([name, { size, array }]) => { const { grid } = first[name]; return Array.from({ length: size }, (_, k) => (grid ? Math.round((array[v * size + k] - grid.origin[k]) / grid.range * (2 ** grid.bits - 1)) : array[v * size + k])); }).join();
  const N = attributes.NORMAL?.array, out = [];
  for (let t = 0; t < index.length; t += 3) {
    const v = [...index.subarray(t, t + 3)], c = v.map(corner), s = c.indexOf([...c].sort()[0]), o = [s, (s + 1) % 3, (s + 2) % 3];
    out.push([o.map((k) => c[k]).join('|'), N && o.flatMap((k) => [...N.subarray(v[k] * 3, v[k] * 3 + 3)])]);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

for (const file of argv) {
  const glb = readGlb(fs.readFileSync(file)), edits = [], old = [], before = fs.statSync(file).size;
  for (const name of nodes) {
    const node = glb.json.nodes.find((n) => n.name === name);
    if (node?.mesh == null) throw new Error(`${file}: no part ${name}`);
    for (const primitive of glb.json.meshes[node.mesh].primitives) { const geometry = await decodePrimitive(glb.json, glb.bin, primitive); edits.push({ primitive, geometry }); old.push(triangles(geometry)); }
  }
  await replaceGeometry(glb, edits);
  for (const [k, { primitive, geometry }] of edits.entries()) {
    const now = triangles(await decodePrimitive(glb.json, glb.bin, primitive), geometry.attributes), was = old[k];
    // two triangles in one place may change turns: their normals are compared as a set
    if (now.length !== was.length || now.some((t, j) => t[0] !== was[j][0])) throw new Error(`${file}: a triangle changed`);
    let off = 0;
    for (let a = 0; a < now.length;) {
      let b = a + 1; while (b < now.length && now[b][0] === now[a][0]) b++;
      if (now[a][1]) for (let j = a; j < b; j++) off = Math.max(off, Math.min(...was.slice(a, b).map((w) => Math.max(...w[1].map((v, m) => Math.abs(v - now[j][1][m]))))));
      a = b;
    }
    if (off > 0.03) throw new Error(`${file}: a normal moved by ${off}`);
    console.log(`${file}: ${now.length} triangles, none changed; normals within ${off.toFixed(4)}`);
  }
  if (orig) glb.json.asset.extras.gokyuzuKtx2.src = crypto.createHash('sha1').update(fs.readFileSync(orig)).digest('hex').slice(0, 16);   // as textures.mjs writes it
  const data = writeGlb(glb.json, glb.bin);
  if (data.length < before) writeFileAtomic(file, data);
  console.log(`${file}: ${before} -> ${Math.min(before, data.length)} bytes`);
}
