#!/usr/bin/env node
// Two faults of the built NF-5 cockpit, repaired in the finished file (a rebuild would bake its whole atlas again; the sources
// have the same fixes: blender/aircraft/nf5/cockpit.py `cull`, cockpit_crew.py `zipper`):
//   - behind the head box the wall was cut away as never seen, but a head that looks far back leans past the box: black
//     triangles on both sides. The atlas still holds the paint of that place; 20 triangles close it up to the box.
//   - the zip on the pocket of the right arm lay half in the cloth, whose flat facets rise above their curve: it goes up 2.4 mm.
// Run on a repaired file it changes nothing. Afterwards: node tools/assets/textures.mjs --only aircraft/nf5.
//
// usage: node tools/assets/nf5/repair.mjs [--root <repo>] [--out <file.glb>]     (assets/aircraft/nf5/_orig/nf5_cockpit.glb)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeFileAtomic, writeGlb } from '../lib/glb.mjs';
import { decodePrimitive, replaceGeometry } from '../lib/draco-edit.mjs';

const argv = process.argv.slice(2), option = (name, value) => (argv.includes(name) ? path.resolve(argv[argv.indexOf(name) + 1]) : value);
const FILE = path.join(option('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..')), 'assets/aircraft/nf5/_orig/nf5_cockpit.glb');
const glb = readGlb(fs.readFileSync(FILE)), edits = [], said = [];
const part = async (name) => { const mesh = glb.json.meshes[glb.json.nodes.find((n) => n.name === name).mesh], [primitive] = mesh.primitives; return { mesh, primitive, geometry: await decodePrimitive(glb.json, glb.bin, primitive) }; };

// ---- the wall: rows of its grid (y, z aft in metres) with the x of the columns that are still there, right half
{
  const main = await part('ck_main'), { index, attributes: { POSITION: { array: P }, NORMAL: { array: N }, TEXCOORD_0: { array: T } } } = main.geometry;
  const ROWS = [[0.9632, -2.1368, [0.0841, 0.0841]], [1.0242, -2.1261, [0.1439, 0.0720]], [1.0852, -2.1153, [0.1042, 0.1042]], [1.1092, -2.1111, [0.0785, 0.0393]]];
  const find = (x, y, z) => {                                            // the point of the wall there: nearest one that looks ahead
    let best = -1, near = 0.004;
    for (let i = 0; i < P.length / 3; i++) { const d = Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z); if (d < near && N[i * 3 + 2] < -0.9) { near = d; best = i; } }
    if (best < 0) throw new Error(`no point of the wall at ${[x, y, z]}`);
    return best;
  };
  const pos = [...P], nor = [...N], uv = [...T];
  const between = (a, b, t) => {                                         // the wall and its place in the atlas are straight across
    const mix = (A, n) => Array.from({ length: n }, (_, k) => A[a * n + k] * (1 - t) + A[b * n + k] * t), n = mix(nor, 3), l = Math.hypot(...n);
    pos.push(...mix(pos, 3)); nor.push(...n.map((v) => v / l)); uv.push(...mix(uv, 2));
    return pos.length / 3 - 1;
  };
  const grid = ROWS.map(([y, z, [half, quarter]], r) => {               // columns -1/2, -1/4, 0, 1/4, 1/2 of the wall's width
    const L = find(-half, y, z), R = find(half, y, z);
    if (r === 0) return [null, L, between(L, R, 0.5), R, null];
    if (half === quarter) return [L, between(L, R, 0.25), between(L, R, 0.5), between(L, R, 0.75), R];
    const l = find(-quarter, y, z), k = find(quarter, y, z);
    return [L, l, r === 3 ? find(0, y, z) : between(l, k, 0.5), k, R];
  });
  const at = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], added = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    if (r === 0 && (c === 0 || c === 3)) continue;                       // still there
    const [a, b, d, e] = [grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]];
    for (const tri of [[a, b, d], [a, d, e]]) {
      const [p, q, s] = tri.map(at), up = (q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1]);
      added.push(up < 0 ? tri : [tri[0], tri[2], tri[1]]);               // it looks ahead (-z)
    }
  }
  const open = !P.some((_, i) => i % 3 === 0 && Math.abs(P[i]) < 0.002 && Math.abs(P[i + 1] - ROWS[1][0]) < 0.002 && Math.abs(P[i + 2] - ROWS[1][1]) < 0.002);
  if (open) {
    const { POSITION, NORMAL, TEXCOORD_0 } = main.geometry.attributes;
    POSITION.array = Float32Array.from(pos); NORMAL.array = Float32Array.from(nor); TEXCOORD_0.array = Float32Array.from(uv);
    main.geometry.index = Uint32Array.from([...index, ...added.flat()]);
    edits.push(main); said.push(`${added.length} triangles of the wall behind the head box`);
  }
}

// ---- the zip: what is neither red nor sewn red on the right upper arm; round the limb's axis (z), 2.4 mm further out
{
  const arm = await part('crew_upper_R'), { POSITION: { array: P }, COLOR_0: { array: C, size } } = arm.geometry.attributes, zip = [];
  for (let i = 0; i < P.length / 3; i++) if (C[i * size + 1] > 0.45 * C[i * size]) zip.push(i);
  if (zip.length !== 193) throw new Error(`the zip has ${zip.length} points, not 193`);
  if (!arm.mesh.extras?.zip) {                                           // (a mark in the file: it must not go up twice)
    for (const i of zip) { const s = 1 + 0.0024 / Math.hypot(P[i * 3], P[i * 3 + 1]); P[i * 3] *= s; P[i * 3 + 1] *= s; }
    arm.mesh.extras = { ...arm.mesh.extras, zip: 1 };
    edits.push(arm); said.push('the zip on the sleeve 2.4 mm up');
  }
}

if (!edits.length) { console.log('nf5_cockpit: repaired already'); process.exit(0); }
await replaceGeometry(glb, edits);
const to = option('--out', FILE);
writeFileAtomic(to, writeGlb(glb.json, glb.bin));
console.log(`nf5_cockpit: ${said.join(', ')}; ${fs.statSync(to).size} bytes`);
