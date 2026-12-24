#!/usr/bin/env node
// Old blocks that still stand in the city tiles where a named building took their place: a tower of tools/geo/city_towers_sf.json (its
// own outline is in the tiles) or a landmark model (assets/<map>/landmarks/index.json). Three ways they stayed behind:
//   far, San Francisco   a merged, simplified block whose height or outline lies a few metres off the building that was cleared (city_patch.mjs)
//   far, İstanbul        the minarets of a modelled mosque: single blocks beside its clearing zone (city_patch_ist.py)
//   near, İstanbul       a bent building (L-shaped bazaar, city wall): its middle, the anchor, lies outside its own outline = the zone
// A far block (l1 … l3) is a leftover when it stands on a named footprint, or is a tall piece without a roof or with open sides near one, and
// the near level has nothing half as high there. A named building that is not drawn at a level's distance keeps its block. A near one
// (l0) is a leftover when all its corners lie in a clearing zone. They are taken out, every other vertex keeps its bytes (Draco: its place on the grid).
// After a run on San Francisco: node tools/assets/city_meshopt.mjs --map sf --levels 2,3 (the files the game loads).
// usage: node tools/assets/city-leftovers.mjs [--map sf|ist|tr] [--assets <folder>] [--check] [--list]   --check: exit 1 when one is left; --list: with those that were kept
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeGlb, writeFileAtomic } from './lib/glb.mjs';
import { readTile, blocks, cells, withoutTriangles, Heights } from './lib/city-blocks.mjs';
import { TileMesh, addBuilding } from '../geo/city_shapes.mjs';
import { terrainSurface } from '../geo/airport_refine.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2), option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null), CHECK = argv.includes('--check'), LIST = argv.includes('--list'), only = option('--map');
const ASSETS = path.resolve(option('--assets') || path.join(ROOT, 'assets')), place = (file) => (file.startsWith('assets/') ? path.join(ASSETS, file.slice(7)) : path.join(ROOT, file));
const read = (file) => JSON.parse(fs.readFileSync(place(file), 'utf8'));
if (argv.includes('--map') && !['sf', 'ist', 'tr'].includes(only)) throw new Error(`no map ${only}`);
const FROM = [0, 1300, 3600, 8000];                              // metres from which a level is drawn (src/world-sf/city.js)
const KNOWN = .1, ON = .2, REACH = 4, TALL = 20, ROUND = 60;     // shares: known to the near level, on a footprint; metres: round a footprint, high, near one
const TOWERS = ['towers', 'sheds'].flatMap((k) => read(`tools/geo/city_${k}_sf.json`).towers), LAYERS = read('assets/sf/city/atlas/atlas.json').layers;
const shape = (tower, level) => { const m = new TileMesh(LAYERS); addBuilding(m, tower, level); return m; };
const off = ([ax, az], [bx, bz], x, z) => { const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - u * dx, z - az - u * dz); };
const boxOf = (points, by) => [Math.min(...points.map((p) => p[0])) - by, Math.min(...points.map((p) => p[1])) - by, Math.max(...points.map((p) => p[0])) + by, Math.max(...points.map((p) => p[1])) + by];
const meet = (a, b, by = 0) => a[0] < b[2] + by && a[2] > b[0] - by && a[1] < b[3] + by && a[3] > b[1] - by;

/** Is (x, z) in the ring, or at most `reach` beside it? */
function inRing(ring, x, z, reach) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    if (off(a, b, x, z) < reach) return true;
  }
  return hit;
}
const on = (o, x, z) => x > o.box[0] && z > o.box[1] && x < o.box[2] && z < o.box[3] && (o.cap ? off(o.cap[0], o.cap[1], x, z) < o.cap[2] + REACH : inRing(o.ring, x, z, REACH));

/** Named footprints in map metres, heights above the ground: [{ id, y0, y1, ring | cap, box, drawn: levels at whose distance it is there, tower? }]. */
function named(map) {
  const out = [], ground = terrainSurface(place(`assets/${map}/terrain`));
  for (const t of map === 'sf' ? TOWERS : []) {
    const drawn = [1, 2, 3].filter((level) => shape(t, level).I.length);
    for (const p of t.parts) if (p.z0 < 1) out.push({ id: t.id, tower: t, y0: 0, y1: p.z1, ring: p.r.map((q) => [q[0] + t.x, q[1] + t.z]), drawn });
  }
  for (const d of read(`assets/${map}/landmarks/index.json`).landmarks) {
    if (/ships|^gemi_/.test(d.id)) continue;
    const c = Math.cos(d.heading), s = Math.sin(d.heading), drawn = [1, 2, 3].filter((level) => (d.hide || Infinity) > FROM[level]);
    const at = (x, z) => [d.origin.x + x * c - z * s, d.origin.z + x * s + z * c];                       // (src/world-sf/landmarks.js placementY)
    for (const q of d.collision || []) {
      const mid = q.t === 'cap' ? at((q.a[0] + q.b[0]) / 2, (q.a[2] + q.b[2]) / 2) : at(q.c[0], q.c[2]), under = d.base === 'absolute' ? ground(...mid) : 0;
      if (q.t === 'cap') { out.push({ id: d.id, y0: Math.min(q.a[1], q.b[1]) - q.r - under, y1: Math.max(q.a[1], q.b[1]) + q.r - under, cap: [at(q.a[0], q.a[2]), at(q.b[0], q.b[2]), q.r], drawn }); continue; }
      const u = Math.cos(q.yaw || 0), v = Math.sin(q.yaw || 0);
      out.push({ id: d.id, y0: q.c[1] - q.h[1] - under, y1: q.c[1] + q.h[1] - under, drawn, ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(q.c[0] + a * q.h[0] * u + b * q.h[2] * v, q.c[2] - a * q.h[0] * v + b * q.h[2] * u)) });
    }
  }
  for (const o of out) o.box = o.ring ? boxOf(o.ring, REACH) : boxOf(o.cap.slice(0, 2), o.cap[2] + REACH);
  return out;
}

/** The triangles of the named towers themselves: where city_shapes.mjs draws them, with the same layer. */
function ownTriangles(tile, towers, level) {
  const spots = new Map(), found = new Set();
  for (const t of towers) {
    const { P, I, L } = shape(t, level);
    for (let q = 0; q < I.length; q += 3) {
      const c = [0, 1, 2].map((k) => (P[I[q] * 3 + k] + P[I[q + 1] * 3 + k] + P[I[q + 2] * 3 + k]) / 3 + [t.x, 0, t.z][k]), key = c.map(Math.round).join();
      spots.set(key, [...(spots.get(key) || []), [...c, L[I[q] * 2]]]);
    }
  }
  for (let t = 0; t < tile.count && spots.size; t++) {
    const c = [0, 1, 2].map((k) => tile.corners(t).reduce((s, p) => s + p[k] / 3, 0)), [x, y, z] = c.map(Math.round), layer = tile.layer(t);
    for (let k = 0; k < 27; k++) if ((spots.get([x + (k % 3) - 1, y + (Math.floor(k / 3) % 3) - 1, z + Math.floor(k / 9) - 1].join()) || []).some((s) => s[3] === layer && Math.hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) < .15)) { found.add(t); break; }
  }
  return found;
}

/** Points of a block seen from above: every square metre of its roof and, for its walls, a line a metre and a half behind them. `open`: no roof, or a wall is missing. */
function measure(tile, block) {
  const spots = [], ends = new Map(), sum = { roof: 0, wall: 0, top: 0, open: false };
  for (const t of block) {
    const p = tile.corners(t);
    sum.top = Math.max(sum.top, ...p.map((q) => q[1]));
    if (tile.N[t * 3 + 1] > .5) { sum.roof += tile.S[t]; cells(tile, t, (x, z) => spots.push([x, z])); continue; }
    sum.wall += tile.S[t];
    const far = p.slice(1).reduce((m, q) => (Math.hypot(q[0] - p[0][0], q[2] - p[0][2]) > Math.hypot(m[0] - p[0][0], m[2] - p[0][2]) ? q : m)), a = p[0][0] === far[0] && p[0][2] === far[2] ? p[1] : p[0], l = Math.hypot(far[0] - a[0], far[2] - a[2]);
    for (const q of [a, far]) { const key = `${q[0].toFixed(1)},${q[2].toFixed(1)}`; ends.set(key, (ends.get(key) || 0) + 1); }
    for (let u = .5; u < l; u++) spots.push([a[0] + ((far[0] - a[0]) * u) / l - tile.N[t * 3] * 1.5, a[2] + ((far[2] - a[2]) * u) / l - tile.N[t * 3 + 2] * 1.5]);
  }
  sum.open = !sum.roof || [...ends.values()].some((n) => n < 4);   // (two walls of two triangles meet at a corner)
  return { ...sum, spots, box: boxOf(block.flatMap((t) => tile.corners(t).map((q) => [q[0], q[2]])), 0) };
}

let left = 0;
for (const map of ['sf', 'ist', 'tr']) {
  if (only && only !== map) continue;
  const city = `assets/${map}/city`, index = read(`${city}/index.json`), packs = read(`assets/${map}/packs.json`).city?.tiles || {}, all = named(map), near = new Map(), changed = [];
  const file = (level, t, packed) => [packed && packs[`l${level}`] && `assets/${map}/${packs[`l${level}`]}`, `${city}/l${level}`, `assets/ist/city/l${level}`].filter(Boolean).map((d) => place(`${d}/${t.i}_${t.j}.glb`)).find((f) => fs.existsSync(f));
  let last = [];
  const isTower = (tile, t) => {                                        // (a building's triangles follow each other: one search is enough)
    const [x, z] = tile.anchor(t);
    if (x !== last[0] || z !== last[1]) last = [x, z, all.some((o) => o.tower && Math.hypot(o.tower.x - x, o.tower.z - z) < .3)];
    return last[2];
  };
  const zones = map === 'ist' ? ['landmarks-exclude', 'landmarks-exclude-hundred'].flatMap((f) => Object.entries(read(`data/ist/${f}.json`).landmarks)).flatMap(([id, l]) => (l.zones || []).map((ring) => ({ id, ring, box: boxOf(ring, 1) }))) : [];
  for (const { level, dir, size, placement, tiles } of index.levels) {
    const sum = { tiles: 0, leftovers: 0, triangles: 0 };
    for (const row of tiles) {
      const source = file(level, row), box = [row.minX, row.minZ, row.maxX, row.maxZ], out = [], found = (text, block) => { console.log('leftover', `${map} ${dir} ${row.i}_${row.j}`, text, `${block.length} triangles`); out.push(block); };
      if (map === 'tr' && !source.startsWith(place('assets/tr/'))) continue;                                       // (İstanbul's tiles: with İstanbul)
      if (placement === 'anchor') {
        const here = level ? [] : zones.filter((o) => meet(o.box, box));
        if (!here.length) continue;
        const tile = await readTile(source), buildings = new Map();
        for (let t = 0; t < tile.count; t++) { const key = tile.anchor(t).map((v) => v.toFixed(1)).join(); (buildings.get(key) || buildings.set(key, []).get(key)).push(t); }
        for (const [key, block] of buildings) {
          const corners = [...new Set(block.flatMap((t) => tile.corners(t).map((p) => `${p[0].toFixed(1)},${p[2].toFixed(1)}`)))].map((p) => p.split(',').map(Number));
          const zone = here.find((o) => corners.every(([x, z]) => inRing(o.ring, x, z, .6)));
          if (zone) found(`${zone.id}: ${key} its ${corners.length} corners lie in the clearing zone,`, block);
        }
        sum.tiles++;
        if (out.length && !CHECK && !LIST) await take(tile, out, source, row, level);
        sum.leftovers += out.length; sum.triangles += out.flat().length;
        continue;
      }
      const here = all.filter((o) => o.drawn.includes(level) && meet(o.box, box, ROUND));
      if (!here.length) continue;
      const tile = await readTile(source), own = ownTriangles(tile, new Set(here.filter((o) => o.tower).map((o) => o.tower)), level);
      let heights = null;
      for (const block of blocks(tile, (t) => own.has(t))) {
        const m = measure(tile, block), by = m.top < 3 ? [] : here.filter((o) => meet(o.box, m.box, ROUND) && o.y0 < m.top - 1 && o.y1 > 2.5);   // (not a bridge's deck above it)
        if (!by.length) continue;
        const count = new Map();
        for (const [x, z] of m.spots) for (const id of new Set(by.filter((o) => on(o, x, z)).map((o) => o.id))) count.set(id, (count.get(id) || 0) + 1);
        const [id, hits] = [...count].sort((a, b) => b[1] - a[1])[0] || [`near ${by[0].id}`, 0];
        if (hits < ON * m.spots.length && !(m.open && m.top >= TALL)) continue;
        if (!heights) {
          heights = new Heights(row.i * size - 400, row.j * size - 400, size + 800);
          for (const t of index.levels[0].tiles) {
            if (!meet([t.minX, t.minZ, t.maxX, t.maxZ], [heights.x, heights.z, heights.x + heights.size, heights.z + heights.size])) continue;
            const key = `${t.i}_${t.j}`;
            if (!near.has(key)) { near.set(key, await readTile(file(0, t, true))); if (near.size > 80) near.delete(near.keys().next().value); }
            const tile0 = near.get(key);
            heights.add(tile0, map === 'sf' ? (q) => isTower(tile0, q) : undefined);
          }
        }
        const known = m.spots.filter(([x, z]) => heights.at(x, z) > m.top / 2).length / m.spots.length;
        const text = `${id}: ${Math.round((m.box[0] + m.box[2]) / 2)},${Math.round((m.box[1] + m.box[3]) / 2)} ${m.top.toFixed(1)} m high, roof ${m.roof.toFixed(0)} m², walls ${m.wall.toFixed(0)} m², ${Math.round((hits / m.spots.length) * 100)} % on it, the near level knows ${Math.round(known * 100)} %,`;
        if (known < KNOWN) found(text, block); else if (LIST && known < .7) console.log('kept    ', `${map} ${dir} ${row.i}_${row.j}`, text);
      }
      sum.tiles++; sum.leftovers += out.length; sum.triangles += out.flat().length;
      if (out.length && !CHECK && !LIST) await take(tile, out, source, row, level);
    }
    left += sum.leftovers;
    console.log(map, dir, JSON.stringify(sum));
  }
  if (changed.length) for (const of of map === 'ist' ? ['ist', 'tr'] : [map]) saveIndex(place(`assets/${of}/city/index.json`), changed);   // (Türkiye's index lists İstanbul's tiles)

  async function take(tile, out, source, row, level) {
    const { json, bin, box } = await withoutTriangles(tile, new Set(out.flat())), bytes = writeGlb(json, bin), meta = source.replace(/\.glb$/, '.json');
    const now = { bytes: bytes.length, tris: tile.count - out.flat().length, buildings: row.buildings };
    if (map === 'sf') now.buildings -= out.length;
    for (const [k, v] of Object.entries(box)) now[k] = Math.abs(row[k] - v) < .26 ? row[k] : Math.round(v * 10) / 10;
    writeFileAtomic(source, bytes);
    changed.push({ level, i: row.i, j: row.j, old: { ...row }, now });
    if (fs.existsSync(meta)) writeFileAtomic(meta, edited(fs.readFileSync(meta, 'utf8'), row, now));
  }
}
if (CHECK && left) process.exit(1);

/** The text of one flat JSON object with new numbers; everything else stays as it is written. */
function edited(text, old, now) {
  for (const [k, v] of Object.entries(now)) if (v !== old[k]) text = text.replace(new RegExp(`("${k}":\\s*)-?[\\d.]+`), `$1${v}`);
  return text;
}

function saveIndex(file, changed) {
  let text = fs.readFileSync(file, 'utf8');
  const rows = JSON.parse(text).levels.flatMap((l) => l.tiles.map((t) => ({ level: l.level, ...t })));
  let k = 0;
  text = text.replace(/\{[^{}[\]]*"i":[^{}[\]]*\}/g, (row) => {
    const t = rows[k++], c = changed.find((q) => q.level === t.level && q.i === t.i && q.j === t.j);
    if (JSON.parse(row).i !== t.i || JSON.parse(row).j !== t.j) throw new Error(`${file}: rows out of order`);
    return c ? edited(row, c.old, c.now) : row;
  });
  if (k !== rows.length) throw new Error(`${file}: ${k} rows of ${rows.length}`);
  writeFileAtomic(file, text);
}
