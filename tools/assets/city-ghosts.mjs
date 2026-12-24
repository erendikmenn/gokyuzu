#!/usr/bin/env node
// Things in the city that stop an aircraft and that nobody can see: solids of the collision rasters (assets/<map>/city/obst) where neither the near
// tiles (l0) nor a landmark model have anything half as high within six metres. --take lowers each to what is drawn in its own cells, or empties the
// cells where nothing is, and writes the raster beside the old one and over it (hard links elsewhere stay as they are); --check: exit 1 with any left.
// A solid that is seen in one place only (a tower on a wide podium) is looked at cell by cell: eight cells or more with twenty metres of nothing over
// what is drawn there become a solid of their own, as high as that. A tile or raster the index names and nobody can read stops the run (exit 2).
// Not looked for: solids lower than --min, those up to twice as high as what is drawn, smaller unseen parts (courtyards), and what stands beside a
// landmark model that is as high. Run it after city-leftovers.mjs, which takes blocks out of l0.
// usage: node tools/assets/city-ghosts.mjs --map ist|sf|tr [--assets <folder>] [--min 8] [--json <file>] [--take] [--check]
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readTile } from './lib/city-blocks.mjs';
import { terrainSurface } from '../geo/airport_refine.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), argv = process.argv.slice(2), option = (n, d = null) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const ASSETS = path.resolve(option('--assets', path.join(ROOT, 'assets'))), map = option('--map', 'ist'), MIN = Number(option('--min', '8'));
const REACH = 6, STEP = 2, EDGE = 16, SHARE = .5, LOW = 2, GAP = 20, MANY = 8;
const gone = [], stop = () => { if (gone.length) { console.error(`${map}: ${gone.length} files of the index are not here, for example ${gone.slice(0, 3).join(', ')}: nothing is judged without them`); process.exit(2); } };
const read = (f) => JSON.parse(fs.readFileSync(path.join(ASSETS, f), 'utf8'));
const index = read(`${map}/city/index.json`), l0 = index.levels.find((l) => l.level === 0), O = index.obstacles;

/** What the landmark models stop an aircraft with, in map metres: { id, far(x, z): metres beside it, top above the ground }. */
const named = [], ground = terrainSurface(path.join(ASSETS, map, 'terrain'));
for (const file of fs.readdirSync(path.join(ASSETS, map, 'landmarks')).filter((f) => /^index.*\.json$/.test(f))) for (const d of read(`${map}/landmarks/${file}`).landmarks || []) {
  const c = Math.cos(d.heading), s = Math.sin(d.heading), at = (x, z) => [d.origin.x + x * c - z * s, d.origin.z + x * s + z * c];      // (src/world-sf/landmarks.js placementY)
  for (const q of d.collision || []) {
    const mid = q.t === 'cap' ? at((q.a[0] + q.b[0]) / 2, (q.a[2] + q.b[2]) / 2) : at(q.c[0], q.c[2]), under = d.base === 'absolute' ? ground(...mid) : 0;
    if (q.t === 'cap') {
      const [ax, az] = at(q.a[0], q.a[2]), [bx, bz] = at(q.b[0], q.b[2]), dx = bx - ax, dz = bz - az;
      named.push({ id: d.id, top: Math.max(q.a[1], q.b[1]) + q.r - under, mid, reach: Math.hypot(dx, dz) / 2 + q.r, far: (x, z) => { const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - u * dx, z - az - u * dz) - q.r; } });
    } else {
      const u = Math.cos(q.yaw || 0), v = Math.sin(q.yaw || 0);
      named.push({ id: d.id, top: q.c[1] + q.h[1] - under, mid, reach: Math.hypot(q.h[0], q.h[2]), far: (x, z) => {
        const lx = (x - mid[0]) * c + (z - mid[1]) * s, lz = -(x - mid[0]) * s + (z - mid[1]) * c;
        return Math.hypot(Math.max(0, Math.abs(lx * u - lz * v) - q.h[0]), Math.max(0, Math.abs(lx * v + lz * u) - q.h[2]));
      } });
    }
  }
}
const bins = new Map(); for (const l0t of l0.tiles) { for (let i = Math.floor((l0t.minX - EDGE) / 1000); i <= Math.floor((l0t.maxX + EDGE) / 1000); i++) for (let j = Math.floor((l0t.minZ - EDGE) / 1000); j <= Math.floor((l0t.maxZ + EDGE) / 1000); j++) { const k = `${i}_${j}`; (bins.get(k) || bins.set(k, []).get(k)).push(l0t); } }
const kept = new Map();
const near = async (t) => { const k = `${t.i}_${t.j}`; if (!kept.has(k)) { const f = [`${map}/city/packs/meshopt/l0/${k}.glb`, `${map}/city/l0/${k}.glb`, `ist/city/l0/${k}.glb`].map((p) => path.join(ASSETS, p)).find((p) => fs.existsSync(p)); if (!f) { gone.push(`l0/${k}`); stop(); } const tile = await readTile(f); kept.set(k, { P: tile.P, index: tile.index }); if (kept.size > 40) kept.delete(kept.keys().next().value); return tile; } return kept.get(k); };

const TAKE = argv.includes('--take'), found = [], sum = { solids: 0, tiles: 0, written: 0 };
for (const key of [...O.tiles].sort((a, b) => { const [i, j] = a.split('_').map(Number), [k, l] = b.split('_').map(Number); return i - k || j - l; })) {
  const file = path.join(ASSETS, map, 'city', O.dir, `${key}.bin.gz`);
  if (!fs.existsSync(file)) { if (map !== 'tr' || !fs.existsSync(path.join(ASSETS, 'ist/city', O.dir, `${key}.bin.gz`))) { gone.push(`${O.dir}/${key}`); stop(); } continue; }       // (Türkiye: İstanbul's own ones are looked at with İstanbul)
  const raw = gunzipSync(fs.readFileSync(file)), b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), v = new DataView(b), more = [], n = v.getUint32(12, true), w = v.getUint16(20, true), h = v.getUint16(22, true);
  const S = new Float32Array(b, 24, n * 3), R = new Uint16Array(b.slice(24 + n * 12, 24 + n * 12 + w * h * 2)), [ti, tj] = key.split('_').map(Number), x0 = ti * O.size, z0 = tj * O.size;
  const G = (O.size + 2 * EDGE) / STEP, H = new Float32Array(G * G), put = (x, z, y) => { const c = Math.floor((x - x0 + EDGE) / STEP), r = Math.floor((z - z0 + EDGE) / STEP); if (c >= 0 && r >= 0 && c < G && r < G && y > H[r * G + c]) H[r * G + c] = y; };
  const about = []; for (const t of bins.get(key) || []) { const tile = await near(t); if (tile) about.push(tile); }
  for (const { P } of about) for (let q = 0; q < P.length; q += 3) put(P[q], P[q + 2], P[q + 1]);
  let whole = false;       // the corners show nearly every solid; only where one stays unseen its tiles' triangles are laid out whole
  const fill = () => {
    if (whole) return; whole = true;
    for (const { P, index: I } of about) for (let q = 0; q < I.length; q += 3) {
      const a = I[q] * 3, e = I[q + 1] * 3, c = I[q + 2] * 3, m = Math.max(1, Math.ceil(Math.max(Math.hypot(P[a] - P[e], P[a + 2] - P[e + 2]), Math.hypot(P[a] - P[c], P[a + 2] - P[c + 2]), Math.hypot(P[c] - P[e], P[c + 2] - P[e + 2])) / 3));
      if (m > 1) for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, y = j / m, z = 1 - u - y; put(P[a] * u + P[e] * y + P[c] * z, P[a + 2] * u + P[e + 2] * y + P[c + 2] * z, P[a + 1] * u + P[e + 1] * y + P[c + 1] * z); }
    }
  };
  const cellsOf = new Map(); for (let c = 0; c < R.length; c++) if (R[c]) (cellsOf.get(R[c]) || cellsOf.set(R[c], []).get(R[c])).push(c);
  const reach = Math.ceil(REACH / STEP), k = O.cell / STEP; let taken = 0;
  const cx = (c) => x0 + (c % w) * O.cell + O.cell / 2, cz = (c) => z0 + Math.floor(c / w) * O.cell + O.cell / 2, middle = (cells) => [cx, cz].map((f) => +(cells.reduce((s, c) => s + f(c), 0) / cells.length).toFixed(1));
  /** The landmark models as high as that over these cells. */
  const stands = (cells, top) => { const [x, z] = middle(cells); return [...new Set(named.filter((q) => q.top >= top * SHARE && Math.hypot(q.mid[0] - x, q.mid[1] - z) < q.reach + 60 && cells.some((c) => q.far(cx(c), cz(c)) < REACH)).map((q) => q.id))]; };
  for (const [id, list] of cellsOf) {
    const top = S[id * 3 - 1]; sum.solids++; if (top < MIN) continue;
    const drawn = (m, cells = list) => { let y = 0; for (const c of cells) { const cx = (c % w) * k + EDGE / STEP, cz = Math.floor(c / w) * k + EDGE / STEP; for (let r = cz - m; r < cz + k + m; r++) for (let q = cx - m; q < cx + k + m; q++) if (r >= 0 && q >= 0 && r < G && q < G && H[r * G + q] > y) y = H[r * G + q]; } return y; };
    let seen = drawn(reach); if (seen < top * SHARE) { fill(); seen = drawn(reach); }
    if (seen >= top * SHARE) {
      const bare = () => list.filter((c) => { const y = drawn(reach, [c]); return y < top * SHARE && top - y >= GAP; });
      if (top < GAP || list.length <= MANY || bare().length < MANY) continue;
      fill(); const part = bare(), by = part.length >= MANY ? stands(part, top) : []; if (part.length < MANY) continue;
      const here = drawn(0, part), [x, z] = middle(part); found.push({ tile: key, id, part: true, x, z, top: +top.toFixed(1), cells: part.length, seen: +here.toFixed(1), by });
      if (by.length || !TAKE) continue;
      taken++; if (here >= LOW) more.push([S[id * 3 - 3], S[id * 3 - 2], here]);
      for (const c of part) v.setUint16(24 + n * 12 + c * 2, here < LOW ? 0 : n + more.length, true);
      continue;
    }
    const [x, z] = middle(list), by = stands(list, top);
    found.push({ tile: key, id, x, z, top: +top.toFixed(1), cells: list.length, seen: +seen.toFixed(1), by });
    if (by.length || !TAKE) continue;
    const here = drawn(0); taken++; v.setFloat32(24 + id * 12 - 4, here < LOW ? 0 : here, true); if (here < LOW) for (const c of list) v.setUint16(24 + n * 12 + c * 2, 0, true);
  }
  if (taken) {
    const out = Buffer.concat([Buffer.from(b, 0, 24 + n * 12), Buffer.from(new Float32Array(more.flat()).buffer), Buffer.from(b, 24 + n * 12)]); out.writeUInt32LE(n + more.length, 12);
    fs.writeFileSync(`${file}.new`, gzipSync(out, { level: 9 })); fs.renameSync(`${file}.new`, file); sum.written++;
  }
  if (++sum.tiles % 200 === 0) console.error(sum.tiles, found.length);
}
for (const f of found.filter((f) => !f.by.length)) console.log(f.part ? 'partly' : 'invisible', map, f.tile, `(${f.x}, ${f.z})`, `${f.top} m high, ${f.cells} cells, seen there: ${f.seen} m`);
console.log(`${map}: ${sum.tiles} rasters, ${sum.solids} solids, ${found.filter((f) => !f.by.length && !f.part).length} invisible, ${found.filter((f) => !f.by.length && f.part).length} in part, ${found.filter((f) => f.by.length).length} more under a landmark model${TAKE ? `; ${sum.written} rasters written` : ''}`);
if (option('--json')) fs.writeFileSync(option('--json'), JSON.stringify(found));
if (argv.includes('--check') && found.some((f) => !f.by.length)) process.exitCode = 1;
