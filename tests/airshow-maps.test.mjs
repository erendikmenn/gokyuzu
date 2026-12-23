// Surface maps of the KAAN and F-35 skins: desktops get a normal and a roughness map, the
// phone copy keeps the plain factors and does not carry the images at all.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dropPhoneMaps, readGlb } from '../tools/assets/lib/glb.mjs';

const tex = index => ({ index });
const json = {
  images: [{ name: 'normal', bufferView: 0 }, { name: 'skin', bufferView: 1 }, { name: 'orm', bufferView: 2 }, { name: 'other', bufferView: 3 }],
  textures: [{ source: 0 }, { source: 1 }, { source: 2 }, { source: 3 }],
  materials: [
    { name: 'skin', extras: { phone: { roughnessFactor: .6, metallicFactor: .1 } }, normalTexture: tex(0),
      pbrMetallicRoughness: { baseColorTexture: tex(1), metallicRoughnessTexture: tex(2) } },
    { name: 'other', normalTexture: tex(3), pbrMetallicRoughness: {} },
  ],
};
assert.deepEqual([...dropPhoneMaps(json)].sort(), [0, 2]);
assert.deepEqual(json.images.map(i => i.name), ['skin', 'other']);
assert.deepEqual(json.textures.map(t => t.source), [0, 1]);
assert.deepEqual(json.materials[0], { name: 'skin', pbrMetallicRoughness: { baseColorTexture: tex(0), roughnessFactor: .6, metallicFactor: .1 } });
assert.deepEqual(json.materials[1].normalTexture, tex(1), 'a material without a phone rule keeps its maps');

for (const id of ['kaan', 'f35']) {
  const file = new URL(`../assets/aircraft/${id}/${id}.glb`, import.meta.url);
  if (!fs.existsSync(file)) continue;
  const skin = url => { const { json } = readGlb(fs.readFileSync(url)); return [json.materials.find(m => m.name === 'skin'), json.images.length]; };
  const [desktop, all] = skin(file), [phone, few] = skin(new URL(file.href.replace(/\.glb$/, '.phone.glb')));
  assert.ok(desktop.normalTexture && desktop.pbrMetallicRoughness.metallicRoughnessTexture, id);
  assert.ok(!phone.normalTexture && !phone.pbrMetallicRoughness.metallicRoughnessTexture, id + ' phone copy');
  assert.ok(phone.pbrMetallicRoughness.roughnessFactor < 1 && few === all - 2, id + ' phone copy');
}
console.log('PASS airshow skins carry surface maps on desktops only');
