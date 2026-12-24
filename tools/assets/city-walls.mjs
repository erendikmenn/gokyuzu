#!/usr/bin/env node
// Turns the walls of San Francisco's far blocks (city/l2, l3) that stand inside out. blender/city/build_tiles.py drew a block's walls
// along its ring, which faces them inwards; the city material draws front faces only, so from 3.6 km on the roofs hung in the
// air. A wall is inside out when the roof that ends on its top edge lies on the side it faces. It is wound the other way, its normal
// is negated, and its two u values change places, so that the façade is not mirrored. Every other vertex keeps its place on the Draco
// grid; a second run finds nothing. Afterwards: node tools/assets/city_meshopt.mjs --map sf --levels 2,3 (the files the game loads).
// usage: node tools/assets/city-walls.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeGlb, writeFileAtomic } from './lib/glb.mjs';
import { decodePrimitive, replaceGeometry } from './lib/draco-edit.mjs';

const CITY = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../assets/sf/city');
const CHECK = process.argv.includes('--check');

/** The walls of a tile: [{ corners: [vertex × 4], tris: [index offset], normal: [x, z], area, inward: true | false | null }]. */
function walls(index, { POSITION: { array: P } }) {
  const at = (v) => `${P[v * 3].toFixed(3)},${P[v * 3 + 1].toFixed(3)},${P[v * 3 + 2].toFixed(3)}`;
  const edge = (a, b) => [at(a), at(b)].sort().join('|');
  const roofs = new Map(), byCorner = new Map(), list = [];
  for (let q = 0; q < index.length; q += 3) {
    const [a, b, c] = index.subarray(q, q + 3), d = (v, k) => P[v * 3 + k] - P[a * 3 + k];
    const x = d(b, 1) * d(c, 2) - d(b, 2) * d(c, 1), y = d(b, 2) * d(c, 0) - d(b, 0) * d(c, 2), z = d(b, 0) * d(c, 1) - d(b, 1) * d(c, 0), l = Math.hypot(x, y, z);
    if (!l) continue;
    if (Math.abs(y) / l > .5) {
      for (const [u, v, inner] of [[a, b, c], [b, c, a], [c, a, b]]) roofs.set(edge(u, v), [...(roofs.get(edge(u, v)) || []), inner]);
      continue;
    }
    const known = [a, b, c].map((v) => byCorner.get(v)).find(Boolean), wall = known || { corners: [], tris: [], normal: [x / l, z / l], area: 0, inward: null };
    if (!known) list.push(wall);
    wall.tris.push(q); wall.area += l / 2;
    for (const v of [a, b, c]) if (!wall.corners.includes(v)) { wall.corners.push(v); byCorner.set(v, wall); }
  }
  const posts = new Map();
  for (const w of list) {
    if (w.corners.length !== 4) throw new Error(`a wall of ${w.corners.length} corners`);
    const top = Math.max(...w.corners.map((v) => P[v * 3 + 1])), up = w.corners.filter((v) => top - P[v * 3 + 1] < .01);
    w.posts = up.map(at);
    if (up.length !== 2) continue;
    const sides = new Set((roofs.get(edge(...up)) || []).map((v) => Math.sign((P[v * 3] - P[up[0] * 3]) * w.normal[0] + (P[v * 3 + 2] - P[up[0] * 3 + 2]) * w.normal[1])).filter(Boolean));
    if (sides.size === 1) w.inward = sides.has(1);
    if (w.inward != null) for (const p of w.posts) posts.set(p, [...(posts.get(p) || []), w.inward]);
  }
  for (const w of list) {                            // no roof on its edge, or one on each side: like the walls it meets at its corners
    if (w.inward != null) continue;
    const next = new Set(w.posts.flatMap((p) => posts.get(p) || []));
    w.beside = true;
    if (next.size === 1) w.inward = next.has(true);
  }
  for (const w of list) {                            // a block without a roof: its walls together enclose it
    if (w.inward != null) continue;
    const ring = [w];
    for (const r of ring) for (const o of list) if (o.inward == null && !ring.includes(o) && o.posts.some((p) => r.posts.includes(p))) ring.push(o);
    const mid = (r, k) => r.corners.reduce((sum, v) => sum + P[v * 3 + k], 0) / r.corners.length, x = ring.reduce((sum, r) => sum + mid(r, 0), 0) / ring.length, z = ring.reduce((sum, r) => sum + mid(r, 2), 0) / ring.length;
    const out = ring.reduce((sum, r) => sum + ((mid(r, 0) - x) * r.normal[0] + (mid(r, 2) - z) * r.normal[1]) * r.area, 0);
    const closed = ring.length > 2 && ring.every((r) => r.posts.every((p) => ring.filter((o) => o.posts.includes(p)).length === 2));
    if (closed) for (const r of ring) r.inward = out < 0;
    else if (globalThis.process.env.SHOW) console.log('open', ring.length, x | 0, z | 0, ring.map((r) => r.area.toFixed(1)).join(' '), ring.map((r) => r.posts.length).join(''));
  }
  return list;
}

function turn({ index, attributes: { NORMAL: { array: N }, TEXCOORD_0: { array: U } } }, wall) {
  for (const q of wall.tris) [index[q + 1], index[q + 2]] = [index[q + 2], index[q + 1]];
  const u = [...new Set(wall.corners.map((v) => U[v * 2]))];
  if (u.length !== 2) throw new Error(`a wall with ${u.length} u values`);
  for (const v of wall.corners) {
    for (let k = 0; k < 3; k++) N[v * 3 + k] *= -1;
    U[v * 2] = U[v * 2] === u[0] ? u[1] : u[0];
  }
}

let left = 0;
for (const level of ['l2', 'l3']) {
  const sum = { tiles: 0, files: 0, walls: 0, turned: 0, m2: 0, beside: 0, unknown: 0, before: 0, after: 0, triangles: 0, lost: 0 };
  for (const name of fs.readdirSync(path.join(CITY, level)).filter((f) => f.endsWith('.glb')).sort()) {
    const file = path.join(CITY, level, name), bytes = fs.readFileSync(file), glb = readGlb(bytes), [primitive] = glb.json.meshes[0].primitives;
    const geometry = await decodePrimitive(glb.json, glb.bin, primitive), list = walls(geometry.index, geometry.attributes), wrong = list.filter((w) => w.inward);
    sum.tiles++; sum.walls += list.length; sum.turned += wrong.length; sum.unknown += list.filter((w) => w.inward == null).length;
    sum.beside += wrong.filter((w) => w.beside).length; sum.m2 += wrong.reduce((s, w) => s + w.area, 0);
    sum.before += bytes.length; sum.triangles += geometry.index.length / 3;
    if (!wrong.length || CHECK) { sum.after += bytes.length; continue; }
    for (const w of wrong) turn(geometry, w);
    await replaceGeometry(glb, [{ primitive, geometry }]);
    const out = writeGlb(glb.json, glb.bin), meta = file.replace(/\.glb$/, '.json');
    sum.lost += geometry.index.length / 3 - glb.json.accessors[primitive.indices].count / 3;
    writeFileAtomic(file, out);
    if (fs.existsSync(meta)) writeFileAtomic(meta, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta, 'utf8')), bytes: out.length }));
    sum.files++; sum.after += out.length;
  }
  left += sum.turned;
  console.log(level, JSON.stringify({ ...sum, m2: Math.round(sum.m2) }));
}
if (CHECK && left) process.exit(1);
