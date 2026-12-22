// Routes between any two airfields of the country: every pair and class of aircraft keeps clear of the ground, holds slopes
// the aircraft can fly and ends in an approach. Ground: the 256 m tiles of the shipped terrain (file level 6).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { parseTree } from '../src/world-sf/terrain-tree.js';
import { decodeTile, heightFileOf, parseHeightFile } from '../src/world-sf/terrain-heights.js';
import { insetTile } from '../src/world-sf/terrain-address.js';
import { terrainInset } from '../src/maps/tr-grid.js';
import { planFlight } from '../src/maps/tr-route.js';
import { createRoute } from '../src/nav/route.js';

const read = path => new URL('../' + path, import.meta.url), dir = 'assets/tr/terrain/';
if (!existsSync(read(dir + 'index.bin'))) { console.log('SKIP tr-routes: no terrain'); process.exit(0); }
const runways = JSON.parse(readFileSync(process.env.TR_RUNWAYS || read('data/tr/runways.json')));
const raw = inflateSync(readFileSync(read(dir + 'index.bin')));
const tree = parseTree(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), index = tree.header;
if (!tree.base) { console.log('SKIP tr-routes: the terrain is the old regional one'); process.exit(0); }

const files = new Map(), tiles = new Map(), N = 1 << 7, size = index.rootSize / N;
const known = new Map();
for (let k = 0; k < tree.count; k++) if (tree.L[k] <= 7) known.set(tree.L[k] * 1e6 + tree.i[k] * 1e3 + tree.j[k], k);
function tile(L, i, j) {
  const id = L * 1e6 + i * 1e3 + j;
  if (tiles.has(id)) return tiles.get(id);
  let t = null;
  if (known.has(id)) {
    const s = insetTile(terrainInset, L, i, j) || { L: L + tree.base, i, j, base: dir };
    const { path, key } = heightFileOf(index.heightFiles, s.L, s.i, s.j), href = s.base + path;
    if (!files.has(href)) {
      const b = inflateSync(readFileSync(read(href)));
      files.set(href, { b, at: parseHeightFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) });
    }
    const f = files.get(href), record = decodeTile(f.b, f.at.get(key)), [low, scale] = new Float32Array(record, 0, 2);
    t = Float32Array.from(new Uint16Array(record, 8, 67 * 67), v => low + v * scale);
  } else if (L > 0) t = { up: tile(L - 1, i >> 1, j >> 1) };
  tiles.set(id, t);
  return t;
}
function ground(x, z) {
  let L = 7;
  const u = (x - index.rootMinX) / size, v = (z - index.rootMinZ) / size;
  if (u < 0 || v < 0 || u >= N || v >= N) return 0;
  let t = tile(7, u | 0, v | 0);
  while (t?.up !== undefined) { t = t.up; L--; }
  if (!t) return 0;
  const s = 1 << 7 - L, p = (u / s) % 1 * 64, q = (v / s) % 1 * 64, a = p | 0, b = q | 0, f = p - a, g = q - b, o = (b + 1) * 67 + a + 1;
  return (t[o] * (1 - f) + t[o + 1] * f) * (1 - g) + (t[o + 67] * (1 - f) + t[o + 68] * f) * g;
}
const UP = { airliner: .052, fighter: .11, helicopter: .075 }, STEEP = { airliner: .067, fighter: .095, helicopter: .115 };
// the autopilot goes down as soon as it has passed a point, at its full rate (12 m/s, a fighter 60, a helicopter 6), and then flies level;
// on the final (also when joined on the glide slope: FAF right after the last point) it follows the slope
const DIVE = { airliner: 0.095, fighter: 0.3, helicopter: 0.11 };
const TIGHT = { LTFB: 20, LTFA: 45 };   // Selçuk Efes in its narrow valley, Kaklıç behind a ridge: visual approaches in the real world too

const env = { groundAt: ground, bounds: JSON.parse(readFileSync(read('data/tr/region.json'))).local };
const only = process.argv[2]?.split('-'), fields = runways.airports.filter(a => a.center), bad = [];
let count = 0, laps = 0, slowest = 0;
for (const a of fields) for (const b of fields) {
  if (a === b || only && !(only.includes(a.icao) && only.includes(b.icao)) || !only && (count++ % 5 !== +(process.env.PART || 0)) && !process.env.ALL) continue;
  for (const category of ['airliner', 'fighter', 'helicopter']) {
    const e = a.runways[0].ends[0], heading = e.headingTrue * Math.PI / 180, start = { x: e.x, z: e.z, heading, altitude: 0, airport: a.icao };
    const t0 = performance.now();
    const plan = planFlight({ tree, runways, start, to: { airport: b.icao }, category, ground: a.elevation, env });
    slowest = Math.max(slowest, performance.now() - t0);
    const name = `${a.icao}-${b.icao} ${category}`;
    if (!plan) { bad.push([name, 'no plan']); continue; }
    if (plan.points.length > 12) laps++;
    const route = createRoute();
    route.setPosition(e.x, e.z, heading);
    for (const p of plan.points) route.add(p.x, p.z, { alt: p.alt });
    route.setApproach(plan.runway, category, env);
    let h = a.elevation, x = e.x, z = e.z, flown = 0, worst = 1e9, where = '', steep = 0;
    const way = route.waypoints, last = way[way.length - 1];
    for (const [k, p] of way.entries()) {
      const d = Math.hypot(p.x - x, p.z - z), n = Math.max(1, Math.ceil(d / 400)), from = h;
      if (from > p.alt + 30 && k < plan.points.length - 1) steep = Math.max(steep, (from - p.alt) / Math.max(d, 1));
      for (let m = 1; m <= n; m++) {
        const s = d * m / n;
        h = p.alt >= from ? Math.min(p.alt, from + UP[category] * s) : p.kind === 'thr' || p.kind === 'faf' && way[k - 1].kind === 'wpt' ? from + (p.alt - from) * m / n : Math.max(p.alt, from - DIVE[category] * s);
        const px = x + (p.x - x) * m / n, pz = z + (p.z - z) * m / n;
        if (flown + s < (category === 'helicopter' ? 2500 : 6500) || Math.hypot(px - last.x, pz - last.z) < (category === 'helicopter' ? 3000 : 7000)) continue;
        const free = h - ground(px, pz);
        if (free < worst) { worst = free; where = `leg ${k}/${way.length} ${p.kind} (${Math.round(px / 1000)},${Math.round(pz / 1000)}) at ${Math.round(h)} m`; }
      }
      flown += d; x = p.x; z = p.z;
    }
    if (worst < Math.min(TIGHT[a.icao] ?? 50, TIGHT[b.icao] ?? 50)) bad.push([name, Math.round(worst), where]);
    if (steep > STEEP[category]) bad.push([name, 'steep', steep.toFixed(3)]);
    if (only) console.log(name, plan.runway.name, way.map(p => `${p.kind}(${Math.round(p.x / 1000)},${Math.round(p.z / 1000)},${Math.round(p.alt)})`).join(' '), 'clear', Math.round(worst), where);
  }
}
console.log(`${bad.length} of ${count} pairs x 3 with a fault; ${laps} with a racetrack; slowest plan ${slowest.toFixed(1)} ms`);
if (process.env.TR_ROUTES_OUT) writeFileSync(process.env.TR_ROUTES_OUT, bad.map(b => b.join(' | ')).join('\n') + '\n');
assert.equal(bad.length, 0, bad.slice(0, 8).map(b => b.join(' ')).join('\n'));
console.log('PASS routes between all airfields clear the ground');
