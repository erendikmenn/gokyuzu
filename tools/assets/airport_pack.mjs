#!/usr/bin/env node
// Airport geometry for the line: assets/<map>/airports/<icao>.bin → airports/packs/<icao>.bin (src/world-sf/airport-pack.js,
// then deflate), listed in assets/<map>/packs.json as airports.geo = { <icao>: { file, source } } with the sha256 (16
// digits) of the original. Lossless: every file is unpacked again and compared. The originals stay (source and fallback).
// Türkiye's list also names Istanbul's fields, whose files it uses (airportBases in src/maps/tr.js).
//
// usage: node tools/assets/airport_pack.mjs            after a rebuild of the airports or of packs.json
//        node tools/assets/airport_pack.mjs --packs-only sf ist   private airport copies, leave map manifests alone
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { packArrays, unpackArrays } from '../../src/world-sf/airport-pack.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const write = (f, data) => { fs.writeFileSync(f + '.part', data); fs.renameSync(f + '.part', f); };
const deflate = (b) => zlib.deflateSync(b, { level: 9 });
const lists = {};
const maps = ['sf', 'ist', 'tr'], packsOnly = process.argv[2] === '--packs-only';
const selected = packsOnly ? process.argv.slice(3) : maps;
if (!selected.length || selected.some(m => !maps.includes(m)) || (process.argv[2] && !packsOnly))
  throw new Error('Usage: node tools/assets/airport_pack.mjs [--packs-only sf ist tr]');
for (const map of selected) {
  const dir = path.join(root, 'assets', map, 'airports');
  fs.mkdirSync(path.join(dir, 'packs'), { recursive: true });
  lists[map] = {};
  let before = 0, after = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.bin')).sort()) {
    const icao = f.slice(0, -4), raw = fs.readFileSync(path.join(dir, f));
    const meta = JSON.parse(fs.readFileSync(path.join(dir, `${icao}.json`), 'utf8'));
    if (!meta.arrays || meta.bin !== f) { console.log(`[${map}] ${f}: no layout, left`); continue; }
    const bin = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), names = Object.keys(meta.arrays);
    // each array with the stride that packs best on its own
    const strides = names.map((k) => {
      const one = { arrays: { [k]: meta.arrays[k] } };
      return [0, 1, 2, 3, 4].map((s) => [deflate(packArrays(one, bin, [s])).length, s]).sort((a, b) => a[0] - b[0])[0][1];
    });
    const packed = packArrays(meta, bin, strides), z = deflate(packed);
    const u = zlib.inflateSync(z), back = Buffer.from(unpackArrays(meta, u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)));
    if (!back.equals(raw)) {
      if (packsOnly) throw new Error(`[${map}] ${f}: pack differs from the original`);
      console.log(`[${map}] ${f}: does not come back the same, left`); continue;
    }
    write(path.join(dir, 'packs', f), z);
    lists[map][icao] = { file: `airports/packs/${f}`, source: crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16) };
    before += zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length; after += z.length;
  }
  console.log(`[${map}] ${Object.keys(lists[map]).length} airports: ${(before / 1e6).toFixed(2)} MB (brotli) → ${(after / 1e6).toFixed(2)} MB`);
}
if (packsOnly) {
  console.log(JSON.stringify(lists, null, 2));
} else {
  for (const icao of ['ltfm', 'ltfj', 'ltba']) if (lists.ist[icao] && !lists.tr[icao]) lists.tr[icao] = { ...lists.ist[icao], file: `../ist/${lists.ist[icao].file}` };
  for (const map of Object.keys(lists)) {
    const f = path.join(root, 'assets', map, 'packs.json'), text = fs.readFileSync(f, 'utf8'), packs = JSON.parse(text);
    (packs.airports ||= {}).geo = lists[map];
    write(f, JSON.stringify(packs, null, 1) + '\n');
  }
}
