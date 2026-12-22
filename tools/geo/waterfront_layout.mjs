// Layout of San Francisco's waterfront models: floating docks and the boats in their berths, container ships under the
// Oakland cranes, ships at anchor -> blender/landmarks/waterfront.json (read by blender/landmarks/waterfront.py).
// Docks, marinas, piers and museum ships: OpenStreetMap (tools/geo/waterfront_osm.py). Which berth is taken, by what boat and in
// which colour is random (fixed seed); ships at berths and at anchor are typical of the place, not a given day.
//   node tools/geo/waterfront_layout.mjs [--osm data/sf/cache/waterfront_osm.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waterMask } from './airport_refine.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const root = fileURLToPath(new URL('../../', import.meta.url));
const osm = JSON.parse(fs.readFileSync(path.resolve(root, arg('--osm', 'data/sf/cache/waterfront_osm.json')), 'utf8'));
const wet = waterMask(path.join(root, 'assets/sf/terrain'));

/** Model regions (one landmark each): [id, x0, z0, x1, z1]. The first that contains a point gets it. */
export const REGIONS = [
  ['wf_north', -6500, -21700, -2250, -20300], ['wf_east', -2250, -20800, 400, -15800], ['wf_treasure', -400, -23200, 1500, -20900],
  ['wf_sausalito', -11300, -28500, -8300, -23000], ['wf_berkeley', 4300, -28200, 6400, -23700],
  ['wf_estuary', 8050, -20200, 12800, -16900], ['wf_alameda', 5600, -18200, 8050, -15900], ['wf_peninsula', -2500, -6500, 6200, 4200], ['wf_leandro', 15300, -9500, 16700, -8200],
];
const regionOf = (x, z) => REGIONS.find((r) => x >= r[1] && x <= r[3] && z >= r[2] && z <= r[4])?.[0];

let seed = 20261222;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const len = (p) => p.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
const inPoly = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

/** Smallest-width box of a closed outline: { a, b, w } centre line and width (a pontoon drawn as an area). */
function boxLine(P) {
  let best = null;
  for (let i = 0; i + 1 < P.length; i++) {
    const L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); if (L < 0.5) continue;
    const d = [(P[i + 1][0] - P[i][0]) / L, (P[i + 1][1] - P[i][1]) / L], u = P.map((p) => p[0] * d[0] + p[1] * d[1]), v = P.map((p) => -p[0] * d[1] + p[1] * d[0]);
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) { const swap = v1 - v0 > u1 - u0, m = (u0 + u1) / 2, n = (v0 + v1) / 2, at = (s, t) => [s * d[0] - t * d[1], s * d[1] + t * d[0]]; best = { A, w: Math.min(u1 - u0, v1 - v0), a: swap ? at(m, v0) : at(u0, n), b: swap ? at(m, v1) : at(u1, n) }; }
  }
  return best;
}

const CELL = 0.6, taken = new Map(), cellOf = (x, z) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;
const rect = (cx, cz, dx, dz, L, B, visit) => { for (let u = -L / 2; u <= L / 2 + 0.01; u += Math.min(CELL * 0.8, L)) for (let v = -B / 2; v <= B / 2 + 0.01; v += Math.min(CELL * 0.8, B)) if (visit(cx + dx * u - dz * v, cz + dz * u + dx * v) === false) return false; return true; };

const docks = [];   // { a, b, w, finger }
for (const p of osm.piers) {
  const inMarina = osm.marinas.some((m) => inPoly(p.pts[0][0], p.pts[0][1], m.pts) || inPoly(p.pts.at(-1)[0], p.pts.at(-1)[1], m.pts));
  if (!(p.floating || inMarina || /\bDock\b/.test(p.name)) || /Runway|Fishing|Berkeley Pier|Municipal/.test(p.name)) continue;
  const closed = p.pts.length > 3 && p.pts[0][0] === p.pts.at(-1)[0] && p.pts[0][1] === p.pts.at(-1)[1];
  const segs = closed ? [boxLine(p.pts)].filter((b) => b && b.w < 14) : p.pts.slice(1).map((b, i) => ({ a: p.pts[i], b, w: 0 }));
  const L = closed ? 0 : len(p.pts);
  for (const s of segs) {
    const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); if (l < 1.5) continue;
    const m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    if (!regionOf(...m) || !wet(...m)) continue;
    const finger = (closed ? l : L) < 24;
    docks.push({ a: s.a, b: s.b, w: Math.min(9, s.w || (finger ? 1.2 : 2.6)), finger, l });
  }
}
// Marinas that OpenStreetMap has without their docks: where they are is known, the docks' number and length are estimates.
// from … to: the shore, out: direction of the main walkways, n: how many, l: their length, L: the boats'.
const SKETCHED = [
  { name: 'Brisbane Marina, Sierra Point', from: [-1130, -5846], to: [-620, -5846], out: [0, 1], n: 9, l: 135, L: 11 },
  { name: 'Oyster Point Marina, west basin', from: [-655, -4852], to: [-395, -4848], out: [0, -1], n: 5, l: 92, L: 10 },
  { name: 'Oyster Point Marina, east basin', from: [-325, -4846], to: [-40, -4838], out: [0, -1], n: 5, l: 88, L: 11 },
];
for (const m of SKETCHED) for (let k = 0; k < m.n; k++) {
  const t = (k + 0.5) / m.n, x = m.from[0] + (m.to[0] - m.from[0]) * t, z = m.from[1] + (m.to[1] - m.from[1]) * t, [ox, oz] = m.out, at = (u, v) => [+(x + ox * u - oz * v).toFixed(2), +(z + oz * u + ox * v).toFixed(2)];
  let u0 = 0; while (u0 < 60 && !wet(...at(u0, 0))) u0 += 2;
  if (u0 >= 60) continue;
  docks.push({ a: at(u0 - 3, 0), b: at(u0 + m.l, 0), w: 2.6, finger: false, l: m.l + 3 });
  for (let u = u0 + 14; u <= u0 + m.l; u += m.L * 0.66 + 2.6) for (const s of [-1, 1]) docks.push({ a: at(u, s * 1.3), b: at(u, s * (1.3 + m.L)), w: 1.2, finger: true, l: m.L });
}
for (const d of docks) { const dx = (d.b[0] - d.a[0]) / d.l, dz = (d.b[1] - d.a[1]) / d.l; rect((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, dx, dz, d.l, d.w, (x, z) => { taken.set(cellOf(x, z), 1); }); }

const boats = [];   // [x, z, heading, length, kind 0 sail / 1 motor, tint]
function berth(x, z, dx, dz, L) {
  const kind = rnd() < 0.62 ? 0 : 1, B = L * (kind ? 0.33 : 0.29) + 0.3;
  let ok = !!regionOf(x, z); if (ok) ok = rect(x, z, dx, dz, L, B, (px, pz) => !taken.has(cellOf(px, pz)));
  if (!ok || !wet(x, z) || !wet(x + dx * L * 0.6, z + dz * L * 0.6) || !wet(x - dx * L * 0.6, z - dz * L * 0.6)) return false;
  rect(x, z, dx, dz, L, B, (px, pz) => { taken.set(cellOf(px, pz), 2); });
  const flip = rnd() < 0.35 ? -1 : 1;
  boats.push([+x.toFixed(1), +z.toFixed(1), +Math.atan2(dx * flip, -dz * flip).toFixed(3), +L.toFixed(1), kind, Math.floor(rnd() * 8)]);
  return true;
}
for (const d of docks.filter((q) => q.finger)) {   // a boat on each side of a finger pier
  const dx = (d.b[0] - d.a[0]) / d.l, dz = (d.b[1] - d.a[1]) / d.l;
  for (const s of [-1, 1]) { if (rnd() < 0.14) continue; const L = Math.min(17, Math.max(6.5, d.l * (0.8 + rnd() * 0.25))), off = d.w / 2 + L * 0.16 + 0.55; for (const k of [0, 1.5, -1.5, 3, -3]) if (berth((d.a[0] + d.b[0]) / 2 - dz * s * off + dx * k, (d.a[1] + d.b[1]) / 2 + dx * s * off + dz * k, dx, dz, L)) break; }
}
for (const d of docks.filter((q) => !q.finger && q.l > 12)) {   // elsewhere side by side, bows to the walkway
  const dx = (d.b[0] - d.a[0]) / d.l, dz = (d.b[1] - d.a[1]) / d.l;
  for (const s of [-1, 1]) for (let u = 3; u < d.l - 3;) { const L = 8.5 + rnd() * 5, step = L * 0.33 + 1.5; if (rnd() > 0.2) { const off = d.w / 2 + 0.8 + L / 2; berth(d.a[0] + dx * u - dz * s * off, d.a[1] + dz * u + dx * s * off, -dz * s, dx * s, L); } u += step; }
}

const out = { note: 'Generated by tools/geo/waterfront_layout.mjs; docks and ships (c) OpenStreetMap contributors, ODbL. x east, z south (map frame), headings in rad clockwise from north.', regions: {} };
for (const [id] of REGIONS) {
  const D = docks.filter((d) => regionOf((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2) === id).map((d) => [...d.a, ...d.b, +d.w.toFixed(1)]), B = boats.filter((b) => regionOf(b[0], b[1]) === id);
  out.regions[id] = { docks: D, boats: B };
  console.log(id.padEnd(14), 'docks', String(D.length).padStart(4), 'boats', String(B.length).padStart(4));
}
// Finger piers: deck polygons and street fronts (tools/geo/city_piers_osm.py)
const piers = path.join(root, 'data/sf/cache/piers.json');
if (fs.existsSync(piers)) Object.assign(out, { piers: JSON.parse(fs.readFileSync(piers, 'utf8')) });
out.ships = Object.fromEntries(osm.ships.map((s) => [s.name || s.id, s.pts]));
const dst = path.join(root, 'blender/landmarks/waterfront.json');
fs.writeFileSync(dst + '.tmp', JSON.stringify(out)); fs.renameSync(dst + '.tmp', dst);
console.log('boats', boats.length, 'docks', docks.length, fs.statSync(dst).size, 'bytes');
