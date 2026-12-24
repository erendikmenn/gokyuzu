#!/usr/bin/env node
// Weave on the pilot's vest (part `crew_chest`) of the built F-16 and F-22 cockpits, laid anew. blender/common/crew_dress.py
// unrolled the vest round the middle of its box; the oxygen hose and the lap widen the box ahead and to one side, so that
// middle lay on the front of the collar and the weave ran there in zigzags. The source unrolls it round the axis of the body
// now, but a rebuild bakes the whole cockpit again: here only the texture coordinates of this one part are computed anew by
// the same formula. Positions, normals, colours and every other part stay.
// Idempotent. Afterwards: node tools/assets/textures.mjs --only aircraft.
//
// usage: node tools/assets/crew-chest.mjs [--root <repo>] [--out <dir>]     (writes _orig and _light in assets/aircraft/<id>)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeFileAtomic, writeGlb } from './lib/glb.mjs';
import { decodePrimitive, replaceGeometry } from './lib/draco-edit.mjs';

const argv = process.argv.slice(2), option = (name, value) => (argv.includes(name) ? path.resolve(argv[argv.indexOf(name) + 1]) : value);
const ROOT = option('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const OUT = option('--out', path.join(ROOT, 'assets/aircraft'));
const PART = 'crew_chest', TILE = 0.17;                                // as in crew_dress.py
const SHIFT = ([...PART].reduce((s, c) => s + c.charCodeAt(0), 0) % 97) / 97;
const NEAR = 0.01;                                                     // tiles (1.7 mm): the grid of the coordinates is finer

/** Weave coordinates of every corner of every triangle, unrolled round the axis through `centre`. Local axes: x right, y back, z down the spine. */
function unroll({ index, attributes: { POSITION: { array: P } } }, turns, centre = [0, 0]) {
  const uv = new Float32Array(index.length * 2);
  for (let t = 0; t < index.length; t += 3) {
    const v = [...index.subarray(t, t + 3)], a = v.map((i) => Math.atan2(P[i * 3 + 1] - centre[1], P[i * 3] - centre[0]) / (2 * Math.PI));
    const across = Math.max(...a) - Math.min(...a) > 0.5;                // over the seam: on by one round
    v.forEach((i, k) => {
      uv[(t + k) * 2] = (across && a[k] < 0 ? a[k] + 1 : a[k]) * turns + SHIFT;
      uv[(t + k) * 2 + 1] = 1 - (-P[i * 3 + 2] / TILE + SHIFT);          // glTF counts v from the top
    });
  }
  return uv;
}

/** Share of the corners whose coordinates agree with the part's own (whole tiles do not matter). */
function agree({ index, attributes: { TEXCOORD_0: { array: T } } }, uv) {
  let same = 0;
  for (let c = 0; c < index.length; c++) if ([0, 1].every((k) => { const d = uv[c * 2 + k] - T[index[c] * 2 + k]; return Math.abs(d - Math.round(d)) < NEAR; })) same++;
  return same / index.length;
}

/** The part with a vertex for every different corner. */
function rebuild({ index, attributes }, uv) {
  const { TEXCOORD_0: old, ...rest } = attributes, seen = new Map(), from = [], T = [], out = new Uint32Array(index.length);
  for (let c = 0; c < index.length; c++) {
    const v = index[c], at = [uv[c * 2], uv[c * 2 + 1]];
    const key = [...Object.values(rest).flatMap(({ size, array }) => [...array.subarray(v * size, (v + 1) * size)]), ...at].join();
    if (!seen.has(key)) { seen.set(key, from.length); from.push(v); T.push(...at); }
    out[c] = seen.get(key);
  }
  const min = [0, 1].map((k) => T.reduce((m, v, i) => (i % 2 === k ? Math.min(m, v) : m), Infinity)), max = [0, 1].map((k) => T.reduce((m, v, i) => (i % 2 === k ? Math.max(m, v) : m), -Infinity));
  const next = {};
  for (const [name, { size, array, grid }] of Object.entries(attributes)) {
    if (name === 'TEXCOORD_0') next[name] = { size, array: Float32Array.from(T), grid: { bits: old.grid.bits, origin: min, range: Math.max(max[0] - min[0], max[1] - min[1]) } };
    else next[name] = { size, grid, array: Float32Array.from(from.flatMap((v) => [...array.subarray(v * size, (v + 1) * size)])) };
  }
  return { index: out, attributes: next };
}

for (const id of ['f16', 'f22']) {
  let turns = 0;
  for (const sub of ['_orig', '_light']) {
    const name = `${id}/${sub}/${id}_cockpit.glb`, glb = readGlb(fs.readFileSync(path.join(ROOT, 'assets/aircraft', name)));
    const primitive = glb.json.meshes[glb.json.nodes.find((n) => n.name === PART).mesh].primitives[0], geometry = await decodePrimitive(glb.json, glb.bin, primitive);
    const P = geometry.attributes.POSITION.array, box = [0, 1].map((k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi]; });
    turns ||= Math.max(1, Math.round(Math.PI * (box[0][1] - box[0][0] + box[1][1] - box[1][0]) / 2 / TILE));      // (the phone's copy was thinned out of the full one)
    const uv = unroll(geometry, turns);
    if (agree(geometry, uv) > 0.99) { console.log(`${name}: already unrolled round the body`); continue; }
    const before = agree(geometry, unroll(geometry, turns, box.map(([lo, hi]) => (lo + hi) / 2)));
    if (before < (sub === '_orig' ? 0.99 : 0.5)) throw new Error(`${name}: only ${(before * 100).toFixed(1)} % of the corners follow the old formula`);
    const next = rebuild(geometry, uv);
    await replaceGeometry(glb, [{ primitive, geometry: next }]);
    const to = path.join(OUT, name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    writeFileAtomic(to, writeGlb(glb.json, glb.bin));
    console.log(`${name}: ${turns} tiles round, ${(before * 100).toFixed(1)} % followed the old formula, ${P.length / 3} -> ${next.attributes.POSITION.array.length / 3} vertices, ${fs.statSync(to).size} bytes`);
  }
}
