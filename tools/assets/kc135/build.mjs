#!/usr/bin/env node
// Build the KC-135R tanker into assets/refuel/.
//
//   node tools/assets/kc135/build.mjs                    everything: Blender geometry + occlusion, painted sheets, packing
//   node tools/assets/kc135/build.mjs --from <dir>       pack only, from an existing work directory
//   node tools/assets/kc135/build.mjs --keep <dir>       leave the intermediate files there
//
// Needs Blender 5.3 (BLENDER, default /opt/homebrew/bin/blender), python3 with numpy, scipy and Pillow (PYTHON), and the
// packages of tools/assets (tools/assets/setup.mjs). Textures are KTX2: ETC1S for colour and roughness, UASTC for normals
// and light; phones get a copy of each file with half-size sheets.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { readGlb, relayoutBuffer, writeGlb, writeFileAtomic } from '../lib/glb.mjs';
import { encodeKTX2, loadRGBA } from '../lib/ktx2.mjs';
import { ETC1S, UASTC } from '../lib/policy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = fileURLToPath(new URL('../../../assets/refuel/', import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BLENDER = process.env.BLENDER || '/opt/homebrew/bin/blender', PYTHON = process.env.PYTHON || 'python3';

// file → materials → texture slots: [sheet file, side on the desktop, side on a phone]
const full = (k) => ({ base: [`${k}_base`, 4096, 2048], orm: [`${k}_orm`, 2048, 1024], nrm: [`${k}_nrm`, 2048, 1024], emi: [`${k}_emi`, 1024, 512] });
const FILES = {
  kc135: { kc_a: full('a'), kc_b: full('b') },
  kc135_lod: {},                                         // drawn with the near model's materials (same sheets, one program)
  kc135_operator: { kc_op: { base: ['op_base', 2048, 1024], orm: ['op_orm', 1024, 512], nrm: ['op_nrm', 2048, 1024], emi: ['op_emi', 2048, 1024] } },
};
const LIMIT = { kc135: 120000, kc135_lod: 6000, kc135_operator: 60000 };

const run = (cmd, args) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, OMP_NUM_THREADS: '1' } });
  let log = '';
  p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('close', (c) => (c || /Traceback/.test(log) ? no(new Error(`${path.basename(args.at(-2) || cmd)}: ${log.slice(-1500)}`)) : ok(log)));
});

async function raw(dir) {
  mkdirSync(dir, { recursive: true });
  const py = (f) => run(PYTHON, [path.join(HERE, f), dir]);
  await run(BLENDER, ['-b', '--factory-startup', '-P', path.join(HERE, 'model.py'), '--', dir, '--ao']);
  await Promise.all([py('paint_a.py'), py('paint_b.py')]);
  await py('paint_night.py');
  // the operator's station: geometry, paint, then the light baked over that paint, then the sheets that use the light
  for (const step of [[], ['--light']]) {
    await run(BLENDER, ['-b', '--factory-startup', '-P', path.join(HERE, 'operator.py'), '--', dir, ...step]);
    await run(PYTHON, [path.join(HERE, 'paint_op.py'), dir, ...step]);
  }
}

const cache = new Map();
function texture(dir, name, side, kind) {
  const key = `${name}@${side}`;
  if (!cache.has(key)) {
    const mode = kind === 'normal' || /_emi$/.test(name) ? { ...UASTC, rdo: .75 } : ETC1S;      // (dim gradients break up in ETC1S)
    cache.set(key, loadRGBA(readFileSync(path.join(dir, `${name}.png`)), side).then((px) => encodeKTX2(px, { ...mode, kind })).then(Buffer.from));
  }
  return cache.get(key);
}

let encoder;
async function pack(dir, name, phone) {
  encoder ??= await draco3d.createEncoderModule();
  const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({ 'draco3d.encoder': encoder });
  const doc = await io.read(path.join(dir, `${name}_raw.glb`));
  let tris = 0, draws = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { tris += p.getIndices().getCount() / 3; draws++; }
  if (tris > LIMIT[name]) throw new Error(`${name}: ${tris} triangles`);
  await doc.transform(draco({ quantizePosition: 16, quantizeNormal: 11, quantizeTexcoord: 14 }));
  const { json, bin } = readGlb(Buffer.from(await io.writeBinary(doc)));
  if (Object.keys(FILES[name]).length) { json.images = []; json.textures = []; }
  if (json.textures) json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
  const add = new Map();
  const slot = async (spec, kind) => {
    const data = await texture(dir, spec[0], phone ? spec[2] : spec[1], kind);
    const bufferView = json.bufferViews.push({ buffer: 0, byteLength: data.length }) - 1;
    add.set(bufferView, data);
    const source = json.images.push({ name: spec[0], bufferView, mimeType: 'image/ktx2' }) - 1;
    return { index: json.textures.push({ sampler: 0, extensions: { KHR_texture_basisu: { source } } }) - 1 };
  };
  let bytes = 0;
  for (const m of json.materials) {
    const s = FILES[name][m.name];
    if (!s) continue;
    const pbr = m.pbrMetallicRoughness = { baseColorFactor: [1, 1, 1, 1], metallicFactor: s.orm ? 1 : 0, roughnessFactor: s.orm ? 1 : .5 };
    pbr.baseColorTexture = await slot(s.base, 'color');
    if (s.orm) { pbr.metallicRoughnessTexture = await slot(s.orm, 'data'); m.occlusionTexture = { ...pbr.metallicRoughnessTexture, strength: .8 }; }
    if (s.nrm) m.normalTexture = await slot(s.nrm, 'normal');
    if (s.emi) { m.emissiveTexture = await slot(s.emi, 'color'); m.emissiveFactor = [1, 1, 1]; }
    delete m.doubleSided;
  }
  for (const b of add.values()) bytes += b.length;
  if (add.size) json.extensionsUsed = [...new Set([...(json.extensionsUsed || []), 'KHR_texture_basisu'])];
  if (add.size) json.extensionsRequired = [...new Set([...(json.extensionsRequired || []), 'KHR_texture_basisu'])];
  json.asset.copyright = 'Gokyuzu. Original model; sources in tools/assets/kc135/README.md';
  const glb = writeGlb(json, relayoutBuffer(json, bin, add));
  const file = `${name}${phone ? '.phone' : ''}.glb`;
  mkdirSync(OUT, { recursive: true });
  writeFileAtomic(path.join(OUT, file), glb);
  console.log(`${file.padEnd(24)} ${(glb.length / 1e6).toFixed(2)} MB (textures ${(bytes / 1e6).toFixed(2)}), ${tris} triangles, ${draws} primitives`);
}

const given = arg('--from'), keep = arg('--keep');
const dir = given || keep || mkdtempSync(path.join(os.tmpdir(), 'kc135-'));
try {
  if (!given) await raw(dir);
  const only = arg('--only')?.split(',');
  for (const name of Object.keys(FILES)) {
    if ((only && !only.includes(name)) || !existsSync(path.join(dir, `${name}_raw.glb`))) continue;
    for (const phone of Object.keys(FILES[name]).length ? [false, true] : [false]) await pack(dir, name, phone);
  }
} finally {
  if (!given && !keep) rmSync(dir, { recursive: true, force: true });
}
