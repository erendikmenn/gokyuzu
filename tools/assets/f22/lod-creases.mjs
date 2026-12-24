#!/usr/bin/env node
// Crisp edges for the parked F-22 (f22_lod.glb). blender/aircraft/f22/scene_f22.py decimates the merged aircraft; where an edge
// of a fin, a flap or an aileron collapsed, one normal was left for both sides of the thin part, and a dark smear ran over the
// skin. Here the corners round such an edge get their own normals again: the faces that meet at a point and are joined by edges
// flatter than CREASE (smooth_sharp's angle in exterior.py) share one, weighted by their corner angles. A corner keeps its
// normal if that already fits; positions, texture coordinates, triangles and the other materials stay as they are.
// Run it after an export with --lod. Idempotent; both files hold the same geometry and get the same bytes.
//
// usage: node tools/assets/f22/lod-creases.mjs [--root <repo>] [--out <dir>] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeFileAtomic, writeGlb } from '../lib/glb.mjs';
import { decodePrimitive, primitivesOf, replaceGeometry } from '../lib/draco-edit.mjs';

const argv = process.argv.slice(2), option = (name, value) => (argv.includes(name) ? path.resolve(argv[argv.indexOf(name) + 1]) : value);
const ROOT = option('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
const DIR = path.join(ROOT, 'assets/aircraft/f22'), OUT = option('--out', DIR);
const FILES = ['f22_lod.glb', 'f22_lod.phone.glb'], MATERIAL = 'f22_skin_lod';
const CREASE = Math.cos(32 * Math.PI / 180), KEEP = Math.cos(10 * Math.PI / 180);   // an edge is sharp above; a stored normal fits below

/** New normals for the corners at sharp edges → { corners (changed), needles (triangles without area) }; `g` is updated in place. */
export function crease(g) {
  const P = g.attributes.POSITION.array, N = g.attributes.NORMAL.array, index = g.index, faces = index.length / 3;
  const weld = new Map(), point = Array.from({ length: P.length / 3 }, (_, v) => {
    const k = [0, 1, 2].map((c) => Math.round(P[v * 3 + c] * 1e5)).join();
    if (!weld.has(k)) weld.set(k, weld.size);
    return weld.get(k);
  });
  const normal = new Float64Array(faces * 3), angle = new Float64Array(faces * 3), edges = new Map();
  let needles = 0;
  for (let f = 0; f < faces; f++) {
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => P[index[f * 3 + k] * 3 + c]));
    const side = [0, 1, 2].map((k) => { const d = p[(k + 1) % 3].map((q, c) => q - p[k][c]), l = Math.hypot(...d) || 1; return d.map((q) => q / l); });
    const [u, w] = [side[0], side[2].map((q) => -q)], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    if (l < 1e-6) { needles++; continue; }                             // no area, no side: nobody's neighbour
    for (let k = 0; k < 3; k++) {
      normal[f * 3 + k] = n[k] / l;
      angle[f * 3 + k] = Math.acos(Math.max(-1, Math.min(1, -side[k].reduce((s, q, c) => s + q * side[(k + 2) % 3][c], 0))));
      const a = point[index[f * 3 + k]], b = point[index[f * 3 + (k + 1) % 3]], key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push(f);
    }
  }
  const at = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2];
  const parent = Array.from(index, (_, c) => c), find = (c) => { while (parent[c] !== c) c = parent[c] = parent[parent[c]]; return c; };
  const corner = (f, p) => [0, 1, 2].map((k) => f * 3 + k).find((c) => point[index[c]] === p), sharp = new Set();
  for (const [key, list] of edges) {
    const ends = key.split(',').map(Number);
    for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      if (at(normal, list[i] * 3, normal, list[j] * 3) < CREASE) ends.forEach((p) => sharp.add(p));
      else for (const p of ends) parent[find(corner(list[i], p))] = find(corner(list[j], p));
    }
  }
  const sum = new Map();
  for (let c = 0; c < index.length; c++) {
    const f = Math.floor(c / 3) * 3, r = find(c), s = sum.get(r) || [0, 0, 0];
    for (let k = 0; k < 3; k++) s[k] += normal[f + k] * angle[c];
    sum.set(r, s);
  }
  const names = Object.keys(g.attributes), made = new Map(), extra = Object.fromEntries(names.map((n) => [n, []]));
  let corners = 0, next = P.length / 3;
  for (let c = 0; c < index.length; c++) {
    const v = index[c], s = sum.get(find(c)), l = Math.hypot(...s);
    if (!sharp.has(point[v]) || !angle[c] || l < 1e-9) continue;
    const n = s.map((q) => q / l);
    if (at(n, 0, N, v * 3) >= KEEP * Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2])) continue;
    corners++;
    const key = `${v},${find(c)}`;
    if (!made.has(key)) {
      made.set(key, next++);
      for (const name of names) { const { size, array } = g.attributes[name]; for (let k = 0; k < size; k++) extra[name].push(name === 'NORMAL' ? n[k] : array[v * size + k]); }
    }
    index[c] = made.get(key);
  }
  // vertices nobody uses any more go
  const used = new Map(), all = Object.fromEntries(names.map((n) => [n, Float32Array.from([...g.attributes[n].array, ...extra[n]])]));
  for (let c = 0; c < index.length; c++) { if (!used.has(index[c])) used.set(index[c], used.size); index[c] = used.get(index[c]); }
  for (const name of names) {
    const { size } = g.attributes[name], out = new Float32Array(used.size * size);
    for (const [from, to] of used) for (let k = 0; k < size; k++) out[to * size + k] = all[name][from * size + k];
    g.attributes[name].array = out;
  }
  return { corners, needles };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of FILES) {
    const file = path.join(DIR, name), glb = readGlb(fs.readFileSync(file)), size = fs.statSync(file).size;
    const [{ primitive }] = primitivesOf(glb.json, MATERIAL), geometry = await decodePrimitive(glb.json, glb.bin, primitive), triangles = geometry.index.length / 3;
    const before = geometry.attributes.POSITION.array.length / 3, { corners, needles } = crease(geometry);
    if (!corners) { console.log(`${name}: every corner fits`); continue; }
    await replaceGeometry(glb, [{ primitive, geometry }]);
    const left = glb.json.accessors[primitive.indices].count / 3, after = glb.json.accessors[primitive.attributes.POSITION].count;
    if (left < triangles - needles) throw new Error(`${name}: ${triangles - left} triangles were lost, ${needles} have no area`);   // (Draco drops those)
    const data = writeGlb(glb.json, glb.bin);
    console.log(`${name}: ${corners} of ${triangles * 3} corners, triangles ${triangles} -> ${left} (${needles} without area), vertices ${before} -> ${after}, ${size} -> ${data.length} bytes`);
    if (!argv.includes('--dry')) { fs.mkdirSync(OUT, { recursive: true }); writeFileAtomic(path.join(OUT, name), data); }
  }
}
