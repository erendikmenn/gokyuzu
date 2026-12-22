#!/usr/bin/env node
// Fixes applied to the built F-16 files in place, for a machine without the Blender 5.2 bakes they came from: a rebuild
// (blender/aircraft/f16/make_all.sh, which carries the same fixes) would re-bake the cockpit atlas and re-encode every
// texture. Only what a step names changes; every other buffer (Draco meshes, KTX2 textures) is copied byte for byte.
// Idempotent: a file that already has a fix is left alone.
//
// usage: node tools/assets/f16/patch.mjs [--root <repo>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeGlb, writeFileAtomic } from '../lib/glb.mjs';

const argv = process.argv.slice(2);
const i = argv.indexOf('--root');
const ROOT = path.resolve(i >= 0 ? argv[i + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
const DIR = path.join(ROOT, 'assets/aircraft/f16');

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

const STEPS = { 'f16_lod.glb': [standInSkin] };

for (const [name, steps] of Object.entries(STEPS)) {
  const file = path.join(DIR, name);
  const glb = readGlb(fs.readFileSync(file));
  const done = [];
  for (const s of steps) if (await s(glb, name)) done.push(s.name);
  if (done.length) writeFileAtomic(file, writeGlb(glb.json, glb.bin));
  console.log(`${path.relative(ROOT, file)}: ${done.length ? done.join(', ') : 'up to date'}`);
}
