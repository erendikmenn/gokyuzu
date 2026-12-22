#!/usr/bin/env node
// Fixes applied to the built F-16 files in place, for a machine without the Blender 5.2 bakes they came from: a rebuild
// (blender/aircraft/f16/make_all.sh, which carries the same fixes) would re-bake the cockpit atlas and re-encode every
// texture. Only what a step names changes; every other buffer (Draco meshes, KTX2 textures) is copied byte for byte.
// Idempotent: a file that already has a fix is left alone.
//
// usage: node tools/assets/f16/patch.mjs [--root <repo>] [--from <dir of a fresh `build.py -- --export`>] [--orm <skin_orm.png>]
//   --from   where the new gear doors are taken from (their Draco buffers, pivots and opening angles are copied as they
//            are); without it a file that still has the old doors is reported and keeps them
//   --orm    a fresh roughness map (`textures.py` without a livery): the shipped one has the standard paint's markings in it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, relayoutBuffer, writeGlb, writeFileAtomic } from '../lib/glb.mjs';
import { decodePrimitive, primitivesOf, replaceGeometry } from '../lib/draco-edit.mjs';
import { compare, decodeKTX2, dropLevels, encodeKTX2, loadRGBA } from '../lib/ktx2.mjs';

const argv = process.argv.slice(2);
const i = argv.indexOf('--root');
const ROOT = path.resolve(i >= 0 ? argv[i + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
const DIR = path.join(ROOT, 'assets/aircraft/f16');
const from = argv.indexOf('--from');
const FRESH = from >= 0 ? path.resolve(argv[from + 1]) : null;

/**
 * Stand-in skin (f16_lod.glb): colour map only, and without a metallicFactor glTF means 1.0, black chrome. The factors
 * are the full model's ORM averages (metal 0, roughness 0.57), so the swap to the full model does not change the paint.
 */
function standInSkin({ json }) {
  const pbr = json.materials.find((m) => m.name === 'skin_lod').pbrMetallicRoughness;
  if (pbr.metallicFactor === 0) return false;
  pbr.metallicFactor = 0;
  pbr.roughnessFactor = 0.57;
  return true;
}

/**
 * Nozzle: the fuselage skin was closed by a flat disc right behind the petals' hinge, in the paint's colour, in front of
 * the burner liner, the flame holders and the turbine cone. The disc goes. Two gaps that it covered are closed in
 * nozzle_inner: a 36 mm ring from the collar to the liner's mouth, and the liner now reaches the turbine face (5 cm).
 */
const NOZZLE = { y: -0.015, cap: 5.165, mouth: 5.195, collar: 0.556, liner: 0.52, segments: 48, linerEnd: 4.265, turbine: 4.215 };   // node space (m)
async function openNozzle(glb, name) {
  const { json, bin } = glb, near = (a, b) => Math.abs(a - b) < 1e-3;
  const edits = [];
  for (const { primitive } of primitivesOf(json, name === 'f16_lod.glb' ? 'skin_lod' : 'skin')) {
    const max = json.accessors[primitive.attributes.POSITION].max;
    if (max[2] < NOZZLE.cap - 0.01) continue;
    const g = await decodePrimitive(json, bin, primitive), P = g.attributes.POSITION.array;
    const onCap = (v) => near(P[v * 3 + 2], NOZZLE.cap) && Math.hypot(P[v * 3], P[v * 3 + 1] - NOZZLE.y) < 0.6;
    const kept = [];
    for (let i = 0; i < g.index.length; i += 3) {
      const t = g.index.subarray(i, i + 3);
      if (!t.every(onCap)) kept.push(...t);
    }
    if (kept.length === g.index.length) continue;
    edits.push({ primitive, geometry: { ...g, index: Uint32Array.from(kept) } });
  }
  if (!edits.length) return false;
  if (edits.length > 1) throw new Error('more than one aft cap');
  const [{ primitive }] = primitivesOf(json, 'nozzle_inner');
  const g = await decodePrimitive(json, bin, primitive), { POSITION, NORMAL, TEXCOORD_0 } = g.attributes;
  for (let i = 2; i < POSITION.array.length; i += 3) if (near(POSITION.array[i], NOZZLE.linerEnd)) POSITION.array[i] = NOZZLE.turbine;
  const first = POSITION.array.length / 3, N = NOZZLE.segments, position = [], normal = [], uv = [], index = [...g.index];
  for (const r of [NOZZLE.collar, NOZZLE.liner]) for (let j = 0; j <= N; j++) {
    const a = 2 * Math.PI * j / N;
    position.push(r * Math.sin(a), NOZZLE.y + r * Math.cos(a), NOZZLE.mouth); normal.push(0, 0, 1); uv.push(j / N, 0);
  }
  for (let j = 0; j < N; j++) {
    const a = first + j, b = a + N + 1;
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const join = (attribute, extra) => ({ ...attribute, array: Float32Array.from([...attribute.array, ...extra]) });
  edits.push({ primitive, geometry: { index: Uint32Array.from(index),
    attributes: { POSITION: join(POSITION, position), NORMAL: join(NORMAL, normal), TEXCOORD_0: join(TEXCOORD_0, uv) } } });
  await replaceGeometry(glb, edits);
  return true;
}

/**
 * Gear doors: each was a closed box (the well's walls were left on the belly skin), hinged at the box's top. They are
 * plain skin panels hinged at their own edge now, which can stay open beside the leg while the gear is down.
 */
const DOORS = ['gear_door_main_L', 'gear_door_main_R', 'gear_door_nose_L', 'gear_door_nose_R'];
const MAIN_DOOR_ANGLE = 118 * Math.PI / 180;
function skinDoors(glb) {
  const node = (json, name) => json.nodes.find((n) => n.name === name);
  if (Math.abs(Math.abs(node(glb.json, DOORS[0]).extras.open_angle) - MAIN_DOOR_ANGLE) < 1e-4) return false;
  if (!FRESH) { console.warn('  gear doors: old geometry, pass --from <dir> with a fresh export'); return false; }
  const src = readGlb(fs.readFileSync(path.join(FRESH, 'f16.glb'))), views = new Map();
  for (const name of DOORS) {
    const a = node(glb.json, name), b = node(src.json, name);
    for (const key of ['translation', 'rotation', 'scale', 'extras']) { if (b[key]) a[key] = b[key]; else delete a[key]; }
    const material = (json, p) => json.materials[p.material].name;
    const pa = glb.json.meshes[a.mesh].primitives, pb = src.json.meshes[b.mesh].primitives;
    if (pa.map((p) => material(glb.json, p)).join() !== pb.map((p) => material(src.json, p)).join()) throw new Error(`${name}: materials differ`);
    pa.forEach((p, k) => {
      const q = pb[k], ep = p.extensions.KHR_draco_mesh_compression, eq = q.extensions.KHR_draco_mesh_compression;
      const view = src.json.bufferViews[eq.bufferView];
      views.set(ep.bufferView, src.bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength));
      ep.attributes = { ...eq.attributes };
      const copy = (i, j) => { const { bufferView, ...accessor } = src.json.accessors[j]; glb.json.accessors[i] = accessor; };
      copy(p.indices, q.indices);
      for (const key of Object.keys(p.attributes)) copy(p.attributes[key], q.attributes[key]);
    });
  }
  glb.bin = relayoutBuffer(glb.json, glb.bin, views);
  return true;
}

/**
 * Roughness map: every livery shares it, and the standard paint's markings stood in it (0.06 smoother), so the tail code and
 * the stars shone through each livery. textures.py no longer puts them there. The phone's copy is the same file without its
 * largest level, as tools/assets/textures.mjs makes it.
 */
const ormAt = argv.indexOf('--orm');
let fresh;
async function plainRoughness(glb, name) {
  if (ormAt < 0) return false;
  const { json, bin } = glb, view = json.images.find((m) => m.name === 'skin_orm').bufferView, { byteOffset = 0, byteLength } = json.bufferViews[view];
  fresh ||= loadRGBA(fs.readFileSync(argv[ormAt + 1])).then(async (px) => ({ px, ktx: await encodeKTX2(px, { mode: 'uastc', kind: 'data', rdo: .5 }) }));
  const { px, ktx } = await fresh, bytes = name.includes('.phone.') ? dropLevels(ktx, 1024) : ktx, old = await decodeKTX2(bin.subarray(byteOffset, byteOffset + byteLength)), now = await decodeKTX2(bytes);
  if (Buffer.compare(Buffer.from(old.data), Buffer.from(now.data)) === 0) return false;
  if (now.width === px.width) { const q = compare(px, now); if (q.psnr < 44) throw new Error(`roughness map: ${q.psnr.toFixed(1)} dB`); console.log(`  roughness map: ${q.psnr.toFixed(1)} dB, ${byteLength} -> ${bytes.length} bytes`); }
  glb.bin = relayoutBuffer(json, bin, new Map([[view, bytes]]));
  return true;
}

const STEPS = { 'f16.glb': [openNozzle, skinDoors, plainRoughness], 'f16.phone.glb': [openNozzle, skinDoors, plainRoughness], 'f16_lod.glb': [standInSkin, openNozzle] };

for (const [name, steps] of Object.entries(STEPS)) {
  const file = path.join(DIR, name);
  const glb = readGlb(fs.readFileSync(file));
  const done = [];
  for (const s of steps) if (await s(glb, name)) done.push(s.name);
  if (done.length) writeFileAtomic(file, writeGlb(glb.json, glb.bin));
  console.log(`${path.relative(ROOT, file)}: ${done.length ? done.join(', ') : 'up to date'}`);
}
