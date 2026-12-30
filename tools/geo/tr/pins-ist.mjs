// Türkiye's copy of İstanbul's full-depth heights (assets/tr/terrain/packs/pins/ist_*.bin): the last part of `tiles.py pins` alone.
// To run after every change of İstanbul's ground (terrain_patch.py, packs.mjs --maps ist --only pins): the map of the country draws
// İstanbul's own tiles, and what stands on them asks this copy first. A second run writes nothing.
//   node tools/geo/tr/pins-ist.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [LEVEL, I, J] = [3, 2, 2];   // İstanbul's root square in this tree (common.py IST)
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** { q, tiles: [[level, i, j]], body: one Buffer per tile } of a group file (tiles.py save_pins). */
export function readGroup(buf) {
  const raw = zlib.inflateSync(buf), n = raw.readUInt32LE(0), { q, tiles } = JSON.parse(raw.subarray(4, 4 + n).toString('utf8'));
  const size = tiles.length ? (raw.length - 4 - n) / tiles.length : 0;
  if (!Number.isInteger(size)) throw new Error('the tiles of the group are not of one size');
  return { q, tiles, body: tiles.map((_, k) => raw.subarray(4 + n + k * size, 4 + n + (k + 1) * size)) };
}

/** İstanbul's group in this tree's numbers. */
export const renumbered = (g) => ({ ...g, tiles: g.tiles.map(([l, i, j]) => [LEVEL + l, I * 2 ** l + i, J * 2 ** l + j]) });

/** İstanbul's tiles that the copy of their group does not have: new ones, or ground the country's map grades itself (own.json). Only `tiles.py pins` can tell. */
export const missing = (source, copy) => { const mine = new Set(copy.tiles.map(String)); return renumbered(source).tiles.filter((t) => !mine.has(String(t))); };

export const same = (a, b) => a.q === b.q && String(a.tiles) === String(b.tiles) && a.body.length === b.body.length && a.body.every((x, k) => x.equals(b.body[k]));

function main() {
  const src = path.join(ROOT, 'assets/ist/terrain/packs/pins'), dst = path.join(ROOT, 'assets/tr/terrain/packs/pins');
  const put = (f, data) => { fs.writeFileSync(f + '.part', data); fs.renameSync(f + '.part', f); };
  const index = read(path.join(dst, 'index.json')), rows = new Map(index.groups.map((g) => [g.key, g])), own = read(path.join(src, 'index.json')).groups;
  const lost = own.filter((g) => !rows.has('ist_' + g.key)), gone = index.groups.filter((g) => g.key.startsWith('ist_') && !own.some((o) => 'ist_' + o.key === g.key));
  if (lost.length || gone.length) throw new Error(`the groups are not the same any more (${lost.length} new, ${gone.length} gone): run tools/geo/tr/tiles.py pins`);
  const pairs = own.map((g) => ({ row: rows.get('ist_' + g.key), source: readGroup(fs.readFileSync(path.join(src, g.file))) }));
  for (const p of pairs) { p.data = fs.readFileSync(path.join(dst, p.row.file)); p.copy = readGroup(p.data); p.missing = missing(p.source, p.copy).length; }
  const more = pairs.reduce((s, p) => s + p.missing, 0);
  if (more) throw new Error(`${more} tiles of İstanbul are not in the copy: run tools/geo/tr/tiles.py pins`);
  let files = 0, tiles = 0, rowsNow = 0;
  for (const { row, source, copy, data: old } of pairs) {
    const next = renumbered(source);
    if (same(copy, next)) {   // (the row may still be the old one, when the last run was cut off before the index)
      if (row.tiles !== copy.tiles.length || row.bytes !== old.length) { row.tiles = copy.tiles.length; row.bytes = old.length; rowsNow++; }
      continue;
    }
    const head = Buffer.from(JSON.stringify({ q: next.q, tiles: next.tiles })), n = Buffer.alloc(4);
    n.writeUInt32LE(head.length);
    const data = zlib.deflateSync(Buffer.concat([n, head, ...next.body]), { level: 9 });
    put(path.join(dst, row.file), data);
    row.tiles = next.tiles.length; row.bytes = data.length;
    files++; tiles += next.body.filter((x, k) => !copy.body[k] || !x.equals(copy.body[k])).length;
  }
  if (files || rowsNow) put(path.join(dst, 'index.json'), JSON.stringify(index) + '\n');
  // Türkiye's list remembers the content of the index (package.py)
  const list = path.join(ROOT, 'assets/tr/packs.json'), p = read(list), key = 'assets/tr/terrain/packs/pins/index.json';
  const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, key))).digest('hex').slice(0, 16);
  if (p.sources[key] !== h || p.sourceParts.region[key] !== h) { p.sources[key] = p.sourceParts.region[key] = h; put(list, JSON.stringify(p, null, 1) + '\n'); }
  console.log(`[tr] ${files} of ${own.length} of İstanbul's pin groups written, ${tiles} tiles in them were old`);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
