// Routes between any two airfields of the country: every pair and class of aircraft keeps clear of the ground, holds slopes
// the aircraft can fly and ends in an approach. Ground: the 256 m tiles of the shipped terrain (file level 6).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { parseTree } from '../src/world-sf/terrain-tree.js';
import { decodeTile, heightFileOf, parseHeightFile } from '../src/world-sf/terrain-heights.js';
import { insetTile } from '../src/world-sf/terrain-address.js';
import { terrainInset } from '../src/maps/tr-grid.js';
import { planFlight, turned } from '../src/maps/tr-route.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { loadRegionalTerrain } from './tr-data.mjs';
import { buildSpawns } from '../src/maps/tr.js';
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
const only = process.argv[2]?.split('-')   /* LTFM-LTCT, TR-AIR-CILO-LTBI */, fields = runways.airports.filter(a => a.center), bad = [];
const landed = new Map();
let count = 0, flights = 0, warned = 0, laps = 0, slowest = 0, planned = 0;
function check(name, start, b, category, free0, tight) {
  const t0 = performance.now(), base = fields.find(f => f.icao === start.airport)?.elevation || 0;
  const plan = planFlight({ tree, runways, start, to: { airport: b.icao }, category, ground: base, env });
  slowest = Math.max(slowest, performance.now() - t0); planned++;
  if (!plan) { bad.push([name, 'no plan']); return; }
  const rw = plan.runway;
  landed.set(rw.name, rw);
  if (category === 'airliner') { flights++; if (plan.warned) warned++; }
  if (plan.points.length > 12) laps++;
  const route = createRoute();
  route.setPosition(start.x, start.z, start.heading);
  for (const p of plan.points) route.add(p.x, p.z, { alt: p.alt });
  route.setApproach(plan.runway, category, env);
  let h = start.airborne ? start.altitude : base, x = start.x, z = start.z, flown = 0, worst = 1e9, where = '', steep = 0;
  const way = route.waypoints, last = way[way.length - 1];
  for (const [k, p] of way.entries()) {
    const d = Math.hypot(p.x - x, p.z - z), n = Math.max(1, Math.ceil(d / 400)), from = h;
    if (from > p.alt + 30 && k < plan.points.length - 1 && (k || !start.airborne)) steep = Math.max(steep, (from - p.alt) / Math.max(d, 1));   // (from the air the first leg starts wherever the aircraft is)
    for (let m = 1; m <= n; m++) {
      const s = d * m / n;
      h = p.alt >= from ? Math.min(p.alt, from + UP[category] * s) : p.kind === 'thr' || p.kind === 'faf' && way[k - 1]?.kind === 'wpt' ? from + (p.alt - from) * m / n : Math.max(p.alt, from - DIVE[category] * s);
      const px = x + (p.x - x) * m / n, pz = z + (p.z - z) * m / n;
      if (flown + s < free0 || Math.hypot(px - last.x, pz - last.z) < (category === 'helicopter' ? 3000 : 7000)) continue;
      const free = h - ground(px, pz);
      if (free < worst) { worst = free; where = `leg ${k}/${way.length} ${p.kind} (${Math.round(px / 1000)},${Math.round(pz / 1000)}) at ${Math.round(h)} m`; }
    }
    if (category === 'airliner' && way[k + 1] && Math.hypot(p.x - last.x, p.z - last.z) > 9000 && turned({ x, z }, p, way[k + 1], flown + d, (a, b, s) => Math.max(h, Math.min(way[k + 1].alt, h + UP[category] * s)) - ground(a, b) < (flown + d < 20000 ? 0 : 50))) bad.push([name, `leg ${k}/${way.length}`, 'swings into the ground in the turn']);
    flown += d; x = p.x; z = p.z;
  }
  if (worst < tight) bad.push([name, Math.round(worst), where]);
  if (steep > STEEP[category]) bad.push([name, 'steep', steep.toFixed(3)]);
  if (only) console.log(name, plan.runway.name, way.map(p => `${p.kind}(${Math.round(p.x / 1000)},${Math.round(p.z / 1000)},${Math.round(p.alt)})`).join(' '), 'clear', Math.round(worst), where);
}
const CLASSES = ['airliner', 'fighter', 'helicopter'], mine = () => process.env.ALL || count % 5 === +(process.env.PART || 0);
for (const a of fields) for (const b of fields) {
  if (a === b || only && !(only.includes(a.icao) && only.includes(b.icao))) continue;
  if (only || mine()) {
    const e = a.runways[0].ends[0], start = { x: e.x, z: e.z, heading: e.headingTrue * Math.PI / 180, altitude: 0, airport: a.icao };
    for (const category of CLASSES) check(`${a.icao}-${b.icao} ${category}`, start, b, category, category === 'helicopter' ? 2500 : 6500, Math.min(TIGHT[a.icao] ?? 50, TIGHT[b.icao] ?? 50));
  }
  count++;
}
// the starts in the air (over cities, sights, near every field), each to every seventh field
const pairs = count, onGround = planned;
for (const [k, start] of buildSpawns(runways).filter(s => s.airborne && !s.final).entries()) for (const [n, b] of fields.entries()) {
  if (only ? !(process.argv[2] === `${start.id}-${b.icao}`) : (n + k) % 7) continue;
  if (only || mine()) for (const category of CLASSES) check(`${start.id}-${b.icao} ${category}`, start, b, category, 0, TIGHT[b.icao] ?? 50);
  count++;
}
console.log(`${bad.length} faults in ${planned} plans to ${landed.size} runway ends (${onGround} from ${pairs} pairs of fields, ${planned - onGround} from the air${process.env.ALL || only ? '' : '; a fifth, PART=0…4 or ALL=1 for the rest'}); ${laps} with a racetrack; slowest plan ${slowest.toFixed(1)} ms`);
if (process.env.TR_ROUTES_OUT) writeFileSync(process.env.TR_ROUTES_OUT, bad.map(b => b.join(' | ')).join('\n') + '\n');
// an end that is offered for landing (also on the map in flight) has no hill in the straight way down, on the finest ground
if (!only) {
  buildSpawns(runways);
  const table = { airports: runways.airports }, { fly } = loadRegionalTerrain(), ends = runwayEnds(table), closed = ends.filter(e => !e.landing);
  let least = [1e9];
  for (const e of ends) {
    if (!e.landing) continue;
    let low = [1e9];
    for (let d = 600; d <= 9300; d += 100) for (const w of [-75, 0, 75]) {
      const free = e.elevation + (d + 300) * e.gsTan - fly(e.x - e.dx * d - e.dz * w, e.z - e.dz * d + e.dx * w);
      if (free < low[0]) low = [free, e.name, `${d} m before the runway`];
    }
    if (low[0] < least[0]) least = low;
    if (low[0] < 8) bad.push([low[1], Math.round(low[0]), 'on the way down, ' + low[2]]);
  }
  for (const f of runways.airports) if (!ends.some(e => e.airport === f.icao && e.landing)) bad.push([f.icao, 'no end to land on']);
  for (const [name] of landed) if (closed.some(e => e.name === name)) bad.push([name, 'the planner lands on a closed end']);
  console.log(`${ends.length - closed.length} ends to land on, the lowest way down ${Math.round(least[0])} m above the ground (${least[1]}, ${least[2]}); closed: ${closed.map(e => e.name).join(', ') || 'none'}`);
}
if (flights > 500) assert.ok(warned < flights * .25, `${warned} of ${flights} airliner ways set off the terrain warning`);
assert.equal(bad.length, 0, bad.slice(0, 8).map(b => b.join(' ')).join('\n'));
console.log('PASS the planned routes clear the ground, from the runways and from the air');
