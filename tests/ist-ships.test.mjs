// Ships of İstanbul (blender/landmarks_ist/layout_ships.json) against the missions: no ship stands in a low leg, a gate
// frame, an orbit ring, a hover point, a start or a rescue area, in the default missions and in 90 daily variations.
// Run: node tests/ist-ships.test.mjs (no browser, no network)
import { readFileSync } from 'node:fs';
import { ALL_MISSIONS, buildMission, SAR_BOATS } from '../src/missions/ist/catalog.js';

let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };
const lay = JSON.parse(readFileSync(new URL('../blender/landmarks_ist/layout_ships.json', import.meta.url), 'utf8'));
const ships = Object.entries(lay.sites).flatMap(([site, s]) => s.ships.map(([kind, x, z, hdg]) => {
  const [L, B] = lay.size[kind], a = hdg * Math.PI / 180, h = L / 2;
  return { site, kind, x, z, a: [x - Math.sin(a) * h, z + Math.cos(a) * h], b: [x + Math.sin(a) * h, z - Math.cos(a) * h], r: B / 2, top: lay.top[kind] };
}));

const toSeg = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], n = dx * dx + dz * dz;
  const t = n ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / n)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segSeg = (a, b, c, d) => (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 ? 0
  : Math.min(toSeg(a, c, d), toSeg(b, c, d), toSeg(c, a, b), toSeg(d, a, b)));

/** Volumes a mission flies through: segments with a half width and the lowest height the pilot may be at. */
function volumes(m) {
  const out = [];
  let prev = m.start && Number.isFinite(m.start.x) ? { p: [m.start.x, m.start.z], low: (m.start.alt ?? 0) - 15, ground: !m.start.alt } : null;
  if (prev) out.push({ a: prev.p, b: prev.p, w: 60, low: prev.low, n: 'start' });
  for (const o of m.objectives || []) {
    for (const g of o.gates || []) {
      const p = [g.x, g.z], w = g.hw || g.r || 60, low = g.y - (g.hh || Math.min(g.r || 15, 15));      // a frame is flown to its lower edge, a ring near its middle
      if (prev) out.push({ a: prev.p, b: p, w: w * 0.6, low: prev.ground ? low : Math.min(low, prev.low), n: `leg to ${g.x}, ${g.z}` });
      out.push({ a: p, b: p, w: w + 25, low, n: `gate ${g.x}, ${g.z}` });
      prev = { p, low };
    }
    if (o.type === 'orbit') out.push({ a: [o.x, o.z], b: [o.x, o.z], w: o.rmax, low: o.ymin - 5, n: 'orbit' });
    if (o.type === 'hover' || o.type === 'pad') out.push({ a: [o.x, o.z], b: [o.x, o.z], w: 90, low: 0, n: o.type });
    if (!o.gates && Number.isFinite(o.x)) prev = null;
  }
  return out;
}

const bad = new Set();
let n = 0;
for (const def of ALL_MISSIONS) {
  for (let i = -1; i < 90; i++) {
    const day = i < 0 ? null : new Date(Date.UTC(2026, 8, 1) + i * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
    const m = buildMission(def.id, day, { hidden: true });
    if (!m) continue;
    for (const v of volumes(m)) {
      n++;
      for (const s of ships) if (s.top + 4 > v.low && segSeg(v.a, v.b, s.a, s.b) < v.w + s.r) bad.add(`${def.id} ${v.n}: ${s.kind} (${s.site}) at ${s.x}, ${s.z}`);
    }
  }
}
check(`Missions: ${n} start points, gates, low legs, orbits and hover points keep clear of ${ships.length} ships`, n > 1000 && bad.size === 0, [...bad].slice(0, 12).join('; '));
const near = ships.filter((s) => SAR_BOATS.some((b) => Math.hypot(b.x - s.x, b.z - s.z) < 400));
check('Rescue: no ship within 400 m of a boat to be found', near.length === 0, near.map((s) => `${s.kind} ${s.x}, ${s.z}`).join('; '));
const twin = [];
for (let i = 0; i < ships.length; i++) for (let k = i + 1; k < ships.length; k++) if (segSeg(ships[i].a, ships[i].b, ships[k].a, ships[k].b) < (ships[i].r + ships[k].r) * 0.8) twin.push(`${ships[i].kind} ${ships[i].x}, ${ships[i].z}`);
check('Ships do not run into each other', twin.length === 0, twin.join('; '));
process.exit(failed ? 1 : 0);
