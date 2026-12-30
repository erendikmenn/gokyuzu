// Images that several models of a map carry are one file (tools/assets/share-images.mjs): what a model asks for is there, and
// no two models that one device loads hold the same picture inside them. Also: the tool changes nothing but where they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { imageBytes, readGlb, writeGlb } from '../tools/assets/lib/glb.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), TOOL = path.join(ROOT, 'tools/assets/share-images.mjs');
const KTX2 = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex');

for (const dir of ['assets/ist/landmarks', 'assets/ist/airports']) {
  const abs = path.join(ROOT, dir);
  test(`${dir}: shared pictures are there, none is packed twice`, { skip: !fs.existsSync(abs) && 'assets not here' }, () => {
    const glbs = fs.readdirSync(abs).filter((f) => f.endsWith('.glb')), inside = new Map(), known = new Map(), shared = path.join(abs, 'shared');
    for (const f of fs.existsSync(shared) ? fs.readdirSync(shared) : []) if (f.endsWith('.ktx2')) inside.set(sha(fs.readFileSync(path.join(shared, f))), `shared/${f}`);
    for (const file of glbs) {
      const { json, bin } = readGlb(fs.readFileSync(path.join(abs, file)));
      (json.images || []).forEach((im, i) => {
        if (im.uri) {
          if (!known.has(im.uri)) known.set(im.uri, fs.readFileSync(path.join(abs, im.uri)).subarray(0, 12).equals(KTX2));
          assert.ok(known.get(im.uri), `${file}: ${im.uri} is not a KTX2 file`);
        } else if (im.mimeType === 'image/ktx2' && !file.endsWith('.phone.glb')) {
          const h = sha(imageBytes(json, bin, i));
          assert.ok(!inside.has(h), `${im.name} is in ${inside.get(h)} and in ${file}: run tools/assets/share-images.mjs ${dir}`);
          inside.set(h, file);
        }
      });
    }
  });
}

test('share-images: the same bytes go to one file, a different reading keeps them inside, geometry stays', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gk-share-')), dir = path.join(root, 'lm');
  try {
    fs.mkdirSync(dir);
    const ktx = (seed) => { const b = Buffer.alloc(64, seed); KTX2.copy(b); b.writeUInt32LE(256, 20); b.writeUInt32LE(256, 24); return b; };
    const glb = (images, sampler = {}) => {                                              // view 0: geometry, then the images
      const parts = [Buffer.from('geometry-geometry'.padEnd(32)), ...images.map(([, b]) => b)];
      let at = 0;
      const bufferViews = parts.map((b) => { const v = { buffer: 0, byteOffset: at, byteLength: b.length }; at += b.length; return v; });
      return writeGlb({ asset: { version: '2.0' }, buffers: [{ byteLength: at }], bufferViews, accessors: [{ bufferView: 0, componentType: 5126, count: 2, type: 'VEC3' }], samplers: [sampler],
        images: images.map(([name], i) => ({ name, mimeType: 'image/ktx2', bufferView: i + 1 })), textures: images.map((_, i) => ({ sampler: 0, extensions: { KHR_texture_basisu: { source: i } } })),
        materials: images.map((_, i) => ({ pbrMetallicRoughness: { baseColorTexture: { index: i } } })) }, Buffer.concat(parts));
    };
    const stone = ktx(1), lead = ktx(2), own = ktx(3), phone = ktx(4);
    fs.writeFileSync(path.join(dir, 'a.glb'), glb([['stone', stone], ['own', own], ['only a', phone]]));
    fs.writeFileSync(path.join(dir, 'a.phone.glb'), glb([['only a', phone]]));                // (a device takes a.glb or this one)
    fs.writeFileSync(path.join(dir, 'b.glb'), glb([['stone', stone], ['lead', lead]]));
    fs.writeFileSync(path.join(dir, 'c.glb'), glb([['lead', lead]], { wrapS: 33071 }));       // clamped: not the same texture
    const run = () => execFileSync(process.execPath, [TOOL, '--root', root, 'lm'], { stdio: ['ignore', 'pipe', 'ignore'] });
    run();
    const read = (f) => readGlb(fs.readFileSync(path.join(dir, f))), a = read('a.glb'), b = read('b.glb'), c = read('c.glb');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'shared')), ['stone.ktx2']);
    assert.ok(fs.readFileSync(path.join(dir, 'shared/stone.ktx2')).equals(stone));
    assert.deepEqual([a.json.images[0].uri, b.json.images[0].uri], ['shared/stone.ktx2', 'shared/stone.ktx2']);
    assert.ok(imageBytes(a.json, a.bin, 1).equals(own) && imageBytes(a.json, a.bin, 2).equals(phone) && imageBytes(b.json, b.bin, 1).equals(lead) && imageBytes(c.json, c.bin, 0).equals(lead));
    for (const g of [a, b, c]) assert.equal(g.bin.subarray(0, 17).toString(), 'geometry-geometry');
    const once = fs.readFileSync(path.join(dir, 'a.glb'));
    run();
    assert.ok(fs.readFileSync(path.join(dir, 'a.glb')).equals(once), 'a second run changes nothing');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
