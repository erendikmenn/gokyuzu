#!/usr/bin/env node
// KTX2 images that several built GLBs of a directory carry → <dir>/shared/<name>.ktx2, referenced by URI: one download, one
// copy on the graphics card (src/core/assets.js shareKTX2). For families with `share` in lib/policy.mjs, textures.mjs does
// this itself when it encodes from _orig/; this tool does it to files that are already encoded, where the originals are on
// another machine. Lossless: the image bytes move as they are, every other buffer view is copied byte for byte.
//
// An image moves when the same bytes are in two files one device loads (a phone takes <name>.phone.glb instead of
// <name>.glb), or when shared/ has them already. It stays where it is when its users read it differently (sampler, colour
// or data), as they would get one texture object. Repeatable.
//
// usage: node tools/assets/share-images.mjs [--root <repo>] [--out <dir>] [--dry] <dir> [<dir> …]
//        --out   write the changed files under this directory (same paths), not over the originals
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { imageBytes, materialSlots, readGlb, relayoutBuffer, textureSource, writeFileAtomic, writeGlb } from './lib/glb.mjs';

const argv = process.argv.slice(2), value = (name, or) => { const i = argv.indexOf(name); return i < 0 ? or : path.resolve(argv.splice(i, 2)[1]); };
const ROOT = value('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')), OUT = value('--out', ROOT);
const DRY = argv.includes('--dry'), dirs = argv.filter((a) => !a.startsWith('--'));
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex');
const write = (file, data) => { const to = path.join(OUT, path.relative(ROOT, file)); fs.mkdirSync(path.dirname(to), { recursive: true }); writeFileAtomic(to, data); };

for (const dir of dirs) {
  const abs = path.join(ROOT, dir), sharedDir = path.join(abs, 'shared');
  const glbs = fs.readdirSync(abs).filter((f) => f.endsWith('.glb')).sort();
  const images = new Map();                                            // hash → { bytes, name, users: [{ file, i }], reads: Set }
  const files = glbs.map((file) => {
    const glb = readGlb(fs.readFileSync(path.join(abs, file))), slots = (glb.json.materials || []).flatMap(materialSlots);
    (glb.json.images || []).forEach((im, i) => {
      const bytes = im.mimeType === 'image/ktx2' && imageBytes(glb.json, glb.bin, i);
      if (!bytes) return;
      const hash = sha(bytes), e = images.get(hash) || images.set(hash, { hash, bytes, name: im.name || 'image', users: [], reads: new Set() }).get(hash);
      e.users.push({ file, i });
      (glb.json.textures || []).forEach((t, k) => {
        if (textureSource(t) !== i) return;
        const { name, ...sampler } = (glb.json.samplers || [])[t.sampler] || {};
        for (const s of slots) if (s.index === k) e.reads.add(JSON.stringify([s.kind === 'color', Object.entries(sampler).sort()]));
      });
    });
    return { file, glb };
  });
  const have = new Map(fs.existsSync(sharedDir) ? fs.readdirSync(sharedDir).filter((f) => f.endsWith('.ktx2')).map((f) => [sha(fs.readFileSync(path.join(sharedDir, f))), f]) : []);
  const phones = new Set(glbs.filter((f) => f.endsWith('.phone.glb'))), hasPhone = (f) => phones.has(f.replace(/\.glb$/, '.phone.glb'));
  const uris = new Map(), names = new Set(have.values());
  let gpu = 0, download = 0;
  for (const e of images.values()) {
    const of = new Set(e.users.map((u) => u.file)), desktop = [...of].filter((f) => !phones.has(f)), phone = [...of].filter((f) => phones.has(f) || !hasPhone(f));
    if (!have.has(e.hash) && desktop.length < 2 && phone.length < 2) continue;
    if (e.reads.size > 1) { console.warn(`! ${e.name}: read in different ways by ${[...of].slice(0, 3).join(', ')}: stays`); continue; }
    let file = have.get(e.hash);
    if (!file) {
      const base = e.name.replace(/[^\w.-]+/g, '_');
      file = names.has(`${base}.ktx2`) ? `${base}_${e.hash.slice(0, 8)}.ktx2` : `${base}.ktx2`;
      names.add(file);
      if (!DRY) write(path.join(sharedDir, file), e.bytes);
    }
    uris.set(e.hash, `shared/${file}`);
    const copies = desktop.length - (have.has(e.hash) ? 0 : 1), w = e.bytes.readUInt32LE(20), h = e.bytes.readUInt32LE(24);
    gpu += Math.max(0, copies) * w * h * 4 / 3 / 1048576; download += Math.max(0, copies) * e.bytes.length;
  }
  let changed = 0, before = 0, after = 0;
  for (const { file, glb } of files) {
    const { json } = glb, drop = new Set();
    for (const e of images.values()) for (const u of e.users) {
      if (u.file !== file || !uris.has(e.hash)) continue;
      const im = json.images[u.i];
      if (json.images.filter((x) => x.bufferView === im.bufferView).length === 1) drop.add(im.bufferView);
      delete im.bufferView;
      im.uri = uris.get(e.hash);
    }
    if (!drop.size) continue;
    const bin = relayoutBuffer(json, glb.bin, new Map(), drop), out = writeGlb(json, bin);
    changed++; before += fs.statSync(path.join(abs, file)).size; after += out.length;
    if (!DRY) write(path.join(abs, file), out);
  }
  console.log(`${dir}: ${uris.size} images shared (${have.size} there before), ${changed} GLBs ${(before / 1e6).toFixed(2)} → ${(after / 1e6).toFixed(2)} MB; `
    + `with all of them loaded ${gpu.toFixed(1)} MB less on a card with 1 byte per texel (half of it for ETC1S on Apple and phones), ${(download / 1e6).toFixed(2)} MB less to download`);
}
