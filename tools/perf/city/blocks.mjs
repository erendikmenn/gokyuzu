#!/usr/bin/env node
// blocks.mjs <archive dir> <cities.json> [--km 60] [--list <file>] [--have <dir>]: which blocks of the World archive (map.json + map/<hash>.bin) the tests of
// these cities read: everything map.json names itself, and what the survey and planet directories name within --km of the city and of its start (vectors, fine
// photos), and further out for the coarse layers. Prints the coverage; --list writes "map/<hash>.bin" lines for tar -T; --have: what a machine already holds.
// --check <file>: does this computer hold them all, each with the contents its name says (SHA-256)? Exit code 4 if not. The file remembers what was read before (size and time).
// --towns: is the centre of every city listed in the archive (with --check always).
// A city with `to: [lat, lon]` is a flight from its start: the great circle, a point every 25 km. Reads the archive only.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readSurveys } from '../../../src/maps/world/survey-index.js';
import { readPlanet } from '../../../src/maps/world/planet-index.js';
const [dir, file] = process.argv.slice(2), arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; }, km = Number(arg('--km', 60));
const index = JSON.parse(fs.readFileSync(path.join(dir, 'map.json'), 'utf8')), used = new Set(), check = arg('--check'), at = (h) => path.join(dir, 'map', h + '.bin');
const range = async ([h, lo, n]) => { used.add(h); if (check && !fs.existsSync(at(h))) verify(' (at least: a directory or a cell of the planet is not there, the search ends at the first)'); const b = Buffer.alloc(n), fd = fs.openSync(at(h), 'r'); try { if (fs.readSync(fd, b, 0, n, lo) !== n) throw new Error('short block ' + h); } finally { fs.closeSync(fd); } return b.buffer.slice(b.byteOffset, b.byteOffset + n); };
for (const r of Object.values(index)) used.add(r[0]);
const towns = [], bare = [], core = used.size, surveys = await readSurveys(await range(index.survey52)), planet = await readPlanet(await range(index.planet53), range);
const wrap = (x, n) => ((x % n) + n) % n, counts = {}, note = (c, k, ok) => { const v = (counts[c] ??= {})[k] ??= [0, 0]; v[1]++; if (ok) v[0]++; };
function* cells(lat, lon, r, n, row, step) {   // the cells of a grid within r km of a point: n columns round the world, row(lat) → row
  const dy = r / 111.2, dx = dy / Math.cos(lat * Math.PI / 180), x0 = Math.floor((lon - dx + 180) / 360 * n), x1 = Math.floor((lon + dx + 180) / 360 * n);
  for (let y = Math.floor(row(lat + dy)); y <= Math.floor(row(lat - dy)); y++) for (let x = x0; x <= x1; x++) yield [wrap(x, n), y];
}
function circle([a, b], [c, d]) {   // points on the great circle, both ends included
  const v = (la, lo) => { la *= Math.PI / 180; lo *= Math.PI / 180; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; }, p = v(a, b), q = v(c, d), w = Math.acos(p[0] * q[0] + p[1] * q[1] + p[2] * q[2]), n = Math.ceil(w * 6371 / 25);
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, m = p.map((x, k) => (Math.sin((1 - t) * w) * x + Math.sin(t * w) * q[k]) / Math.sin(w)); return [Math.asin(m[2]) * 180 / Math.PI, Math.atan2(m[1], m[0]) * 180 / Math.PI]; });
}
const merc = (n) => (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n, flat = (n) => (lat) => (90 - lat) * n;
for (const c of JSON.parse(fs.readFileSync(file, 'utf8'))) for (const [lat, lon] of [[c.lat, c.lon], ...(c.start ? [c.start] : []), ...(c.to ? circle(c.start, c.to) : [])]) {
  const key = async (kind, id) => { const own = index[id], s = own ? null : surveys.range(id); if (s) used.add(s[0]); note(c.id, kind, !!(own || s)); return own || s; };
  for (const [x, y] of cells(lat, lon, km, 16384, merc(16384))) { const id = `osm/${x}-${y}`; if (index[id]) { note(c.id, 'vector', true); continue; } const s = surveys.range(id); if (s) { used.add(s[0]); note(c.id, 'vector', true); continue; } note(c.id, 'vector', !!(await planet.bytes(id))); }
  for (const [n, r] of [[50, km], [20, km], [4, 200], [1, 400]]) for (const [x, y] of cells(lat, lon, r, 360 * n, flat(n))) await key(`photo${n}`, `s2/${n}/${x}/${y}.webp`);
  for (const [x, y] of cells(lat, lon, 300, 360, flat(1))) await key('height', `h52/${x}-${y}`);
  for (const [x, y] of cells(lat, lon, km + 60, 2048, merc(2048))) await key('skyline', `skyline52/${x}-${y}`);
}
// A cell the archive does not list at all is no missing block, and yet there is no town (1 Jan, Cannes: bare hills). The cell of the town's centre must be listed, unless the city says `open: true` (a border, a lake) or is a long flight.
const cell = async (id) => { const own = index[id] || surveys.range(id); return own ? own[2] : (await planet.bytes(id))?.byteLength || 0; };   // map.json, the surveys, then the planet's own directory
for (const c of JSON.parse(fs.readFileSync(file, 'utf8'))) {
  const near = []; for (const [x, y] of cells(c.lat, c.lon, 4, 16384, merc(16384))) near.push(await cell(`osm/${x}-${y}`));
  const own = await cell(`osm/${Math.floor((c.lon + 180) / 360 * 16384)}-${Math.floor(merc(16384)(c.lat))}`); towns.push(`${c.id} ${own ? Math.round(own / 1024) + ' KB' : 'NONE'}, around ${near.filter(Boolean).length}/${near.length}`); if (!own && !c.open && !c.to) bare.push(c.id);
}
if (check || process.argv.includes('--towns')) console.log(`town data at the centre: ${towns.join('; ')}`); if (check && bare.length) { console.log(`NO TOWN in the archive: ${bare.join(', ')}`); process.exitCode = 4; }
if (check) verify();
function verify(note = '') {
  let known = {}; try { known = JSON.parse(fs.readFileSync(check, 'utf8')); } catch { /* the first time */ }
  const gone = [], bad = [];
  for (const h of used) { let s; try { s = fs.statSync(at(h)); } catch { gone.push(h); continue; } const mark = `${s.size} ${Math.round(s.mtimeMs)}`; if (known[h] === mark) continue; if (createHash('sha256').update(fs.readFileSync(at(h))).digest('hex').startsWith(h)) known[h] = mark; else bad.push(h); }
  fs.writeFileSync(check, JSON.stringify(known)); console.log(`${used.size} blocks needed, ${gone.length} missing, ${bad.length} damaged${note} ${[...gone, ...bad].slice(0, 20).join(' ')}`); process.exit(gone.length || bad.length || bare.length ? 4 : 0);
}
const size = (h) => fs.statSync(at(h)).size, sum = (l) => (l.reduce((a, h) => a + size(h), 0) / 1e9).toFixed(2), have = arg('--have'), all = [...used].sort(), held = have ? new Set(fs.readFileSync(have, 'utf8').split('\n').map((l) => l.split('.')[0])) : new Set(), send = all.filter((h) => !held.has(h));
console.log(`${km} km: ${all.length} blocks ${sum(all)} GB (map.json itself ${core}), to send ${send.length}, ${sum(send)} GB`);
for (const [c, k] of Object.entries(counts)) console.log(c, Object.entries(k).map(([n, [a, b]]) => `${n} ${a}/${b}`).join('  '));
if (arg('--list')) fs.writeFileSync(arg('--list'), send.map((h) => `map/${h}.bin`).join('\n') + '\n');
