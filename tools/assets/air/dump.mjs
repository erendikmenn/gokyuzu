// A GLB's geometry and maps as raw files for the Python steps: node tools/assets/air/dump.mjs <glb> <stem> [maps only]
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { readGlb, imageBytes } from '../lib/glb.mjs';
import { decodeKTX2 } from '../lib/ktx2.mjs';
import { decodePrimitive } from '../lib/draco-edit.mjs';

const [,, file, stem, mapsOnly] = process.argv;
const { json, bin } = readGlb(readFileSync(file));
for (let i = 0; i < (json.images || []).length; i++) {
  const b = imageBytes(json, bin, i), name = json.images[i].name || `img${i}`;
  if (json.images[i].mimeType === 'image/ktx2') {
    const px = await decodeKTX2(b, 0);
    await sharp(Buffer.from(px.data), { raw: { width: px.width, height: px.height, channels: 4 } }).png().toFile(`${stem}_${name}.png`);
  } else writeFileSync(`${stem}_${name}.jpg`, b);
}
if (!mapsOnly) {
  const parts = [], chunks = []; let off = 0;
  const put = (a, T) => { const b = Buffer.from(new T(a).buffer), o = off; chunks.push(b); off += b.length; return [o, a.length]; };
  for (const [mi, m] of json.meshes.entries()) for (const p of m.primitives) {
    const g = await decodePrimitive(json, bin, p), A = g.attributes, node = json.nodes.find((n) => n.mesh === mi);
    parts.push({ node: node && node.name, mat: json.materials[p.material].name, tex: json.materials[p.material].pbrMetallicRoughness?.baseColorTexture?.index,
      pos: put(A.POSITION.array, Float32Array), nor: put(A.NORMAL.array, Float32Array), uv: A.TEXCOORD_0 ? put(A.TEXCOORD_0.array, Float32Array) : null, idx: put(g.index, Uint32Array) });
  }
  writeFileSync(`${stem}.bin`, Buffer.concat(chunks));
  writeFileSync(`${stem}.json`, JSON.stringify({ parts, materials: json.materials, textures: json.textures, images: (json.images || []).map((x) => x.name) }));
}
