#!/usr/bin/env node
// node tools/assets/gok01/build.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { Airframe } from '../lib/airframe.mjs';
import { bakeOcclusion } from '../lib/airframe-occlusion.mjs';
import { readGlb, writeGlb, writeFileAtomic, relayoutBuffer, imageBytes } from '../lib/glb.mjs';
import { encodeKTX2, loadRGBA } from '../lib/ktx2.mjs';
import { UASTC, PROFILES } from '../lib/policy.mjs';
import { shell } from './shell.mjs';
import { surfaces } from './surfaces.mjs';
import { fans } from './fans.mjs';
import { paint, nightSheet } from './livery.mjs';

const out = fileURLToPath(new URL('../../../assets/tr/support/', import.meta.url));

// Keep the small distance textures as indexed PNGs. Up close use prefiltered
// KTX2 maps for the painted shells and the baked cabin and tail lighting.
async function finish(file, far) {
  const { json, bin } = readGlb(readFileSync(file));
  const replace = new Map();
  const encode = async input => encodeKTX2(await loadRGBA(input), {
    ...UASTC, kind: 'color', rdo: PROFILES.hero.rdo, threads: 1,
  });
  const texture = (sampler, source) => far ? { sampler, source }
    : { sampler, extensions: { KHR_texture_basisu: { source } } };
  for (const m of json.materials) {
    const colour = m.pbrMetallicRoughness?.baseColorTexture;
    if (!colour) continue;
    const { sampler, source: index } = json.textures[colour.index];
    const image = json.images[index];
    let light = await nightSheet(m.name, far);
    if (!far) {
      replace.set(image.bufferView, await encode(imageBytes(json, bin, index)));
      image.mimeType = 'image/ktx2';
      json.textures[colour.index] = texture(sampler, index);
      light = await encode(light);
    }
    const bufferView = json.bufferViews.push({ buffer: 0, byteLength: light.byteLength }) - 1;
    replace.set(bufferView, light);
    const source = json.images.push({ name: m.name+'_light', bufferView, mimeType: image.mimeType }) - 1;
    m.emissiveTexture = { index: json.textures.push(texture(sampler, source)) - 1 };
    m.emissiveFactor = [.69, .73, .816];
  }
  if (!far) {
    json.extensionsUsed.push('KHR_texture_basisu');
    json.extensionsRequired.push('KHR_texture_basisu');
  }
  return writeGlb(json, relayoutBuffer(json, bin, replace));
}

async function build(dir, far) {
  const name = far ? 'gok01_lod' : 'gok01';
  const a = new Airframe(name);
  await paint(a, far);
  shell(a, far);
  surfaces(a, far);
  fans(a, far);
  if (!far) bakeOcclusion(a, { cell: .099, reach: 1.62, strength: .72 });
  const { triangles, draws, file } = await a.save(path.join(dir, name+'.glb'));
  const data = await finish(file, far);
  console.log(name, triangles, 'triangles,', draws, 'primitives,', data.length, 'bytes');
  if (draws > 9 || (far ? triangles > 2500 || data.length >= 120000 : triangles >= 38000 || data.length >= 1100000))
    throw new Error(name+' exceeds its render budget');
  return { name, data };
}

mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(path.join(out, '_build-'));
try {
  const pair = [await build(tmp, false), await build(tmp, true)];
  for (const { name, data } of pair) writeFileAtomic(path.join(out, name+'.glb'), data);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
