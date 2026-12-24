// The word before the edge of a mission's area (src/missions/edge.js): in time to turn, once in a while, and not on the way the missions themselves go.
// Run: node tests/mission-edge.test.mjs
import { readFileSync } from 'node:fs';
import { createEdgeWatch } from '../src/missions/edge.js';
import { loadMissionCatalog } from '../src/missions/catalog.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { resolveStart } from '../src/missions/util.js';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')), KT = 0.514444, G = 9.80665, DT = 1 / 20;
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), CAT = { uh60: 'helicopter', a320neo: 'airliner', b737: 'airliner' }, BANK = { helicopter: 0.35, airliner: 0.44, fighter: 0.8 };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`); };
const inside = (b, s) => s.x > b.minX && s.x < b.maxX && s.z > b.minZ && s.z < b.maxZ;
const box = { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 };

/** A point at v m/s from (x, z) on heading h; steer(t, s, h) → bank, rad. The times of the words, and when it left the area. */
function fly(b, cat, v, x, z, h, { steer = () => 0, target = null, secs = 400, dt = DT } = {}) {
  const w = createEdgeWatch(b, cat), s = { x, z, onGround: false }, said = []; let out = null;
  for (let t = 0; t < secs; t += dt) {
    h += G * Math.tan(steer(t, s, h, said)) / v * dt; s.x += Math.sin(h) * v * dt; s.z -= Math.cos(h) * v * dt;
    if (w.step(s, dt, target)) said.push(t);
    if (!inside(b, s)) { out = t; break; }
  }
  return { said, out, s };
}

const KINDS = [['helicopter', 90 * KT], ['airliner', 140 * KT], ['airliner', 250 * KT], ['fighter', 250 * KT], ['fighter', 450 * KT]];
{
  const bad = [], lead = [];
  for (const [cat, v] of KINDS) for (let q = 0; q < 24; q++) for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    const h = q * Math.PI / 12 + 0.07, r = fly(box, cat, v, 0, 0, h, { dt, secs: 900 }), first = r.out - r.said[0]; if (!(first > 8 && first < 60)) bad.push(`${cat} ${(v / KT).toFixed(0)} kt ${q * 15}°: ${first}`); else lead.push(first);
  }
  check('Straight at an edge the word comes 8 to 60 s before it, whatever the frame rate', !bad.length, bad.slice(0, 5).join('; ') || `${Math.min(...lead).toFixed(0)}–${Math.max(...lead).toFixed(0)} s`);
}
{
  const bad = [];
  for (const [cat, v] of KINDS) for (let q = 0; q < 24; q++) {
    const h = q * Math.PI / 12 + 0.07, half = Math.PI * v / (G * Math.tan(BANK[cat]));
    const back = [-1, 1].map((side) => fly(box, cat, v, 0, 0, h, { secs: 900, steer: (t, s, k, said) => (said.length && t > said[0] + 5 && t < said[0] + 5 + half ? side * BANK[cat] * (cat === 'fighter' ? 1.25 : 1.1) : 0) }));
    if (!back.some((r) => r.said.length && (r.out === null || r.out > r.said[0] + 5 + half))) bad.push(`${cat} ${(v / KT).toFixed(0)} kt ${q * 15}°`);
  }
  check('… there is still room: who turns back 5 s after the word, to one side at least, stays inside', !bad.length, bad.slice(0, 6).join('; '));
}
{
  const a = fly(box, 'airliner', 120, 0, 0, Math.PI / 2, { secs: 155, target: { x: 19500, z: 0 } }), b = fly(box, 'airliner', 120, 0, 0, Math.PI / 2, { target: { x: -9000, z: 0 } }), c = fly(box, 'airliner', 120, 15500, 15000, 0.02, { secs: 250 });
  check('Nothing on the way to what the mission asks for before the edge; with it behind the aircraft the word comes; none along an edge', !a.said.length && b.said.length > 0 && !c.said.length, JSON.stringify([a.said, b.said, c.said]));
  const slow = fly({ ...box, maxX: 40000 }, 'helicopter', 20, 39000, 0, Math.PI / 2, { secs: 60 }), s = { x: 19000, z: 0, onGround: true }, w = createEdgeWatch(box, 'fighter'); let ground = 0; for (let t = 0; t < 8; t += DT) { s.x += 80 * DT; if (w.step(s, DT, null)) ground++; }
  check('Repeated every 12 s at most, and never on the ground', slow.said.every((t, i) => !i || t - slow.said[i - 1] > 11.9) && slow.said.length > 1 && !ground, JSON.stringify(slow.said.map((t) => +t.toFixed(1))));
}
{
  // a turn already begun that is enough: no word, where the same aircraft flying straight on gets it
  const start = [15000, 0, Math.PI / 2], turn = fly(box, 'airliner', 100, ...start, { secs: 60, steer: () => -0.55 }), on = fly(box, 'airliner', 100, ...start, { secs: 60 });
  check('No word to who is turning away already', !turn.said.length && turn.out === null && on.said.length > 0, JSON.stringify([turn.said, on.said]));
}
{
  // … and close to the edge, where 8 s straight on would be too late: only the turn already begun is enough, to either side; not a turn into the corner
  const say = [], at = (z, bank) => { const r = fly(box, 'airliner', 100, 17500, z, Math.PI / 2, { secs: 30, steer: () => bank }); say.push(`${r.said.length} ${r.out === null ? 'in' : 'out'}`); return r; };
  const left = at(0, -0.55), right = at(0, 0.55), straight = at(0, 0), corner = at(18000, 0.55), away = at(18000, -0.55), other = at(-18000, -0.55);
  check('… close to the edge too, to either side; a turn into the corner is not one', !left.said.length && !right.said.length && straight.said.length > 0 && corner.said.length > 0 && !away.said.length && other.said.length > 0 && left.out === null && right.out === null, say.join(' · '));
}
{
  const lead = [3.5, 5, 10, 14, 20].map((v) => { const r = fly(box, 'helicopter', v, 20000 - 40 * v, 0, Math.PI / 2, { secs: 60 }); return r.said.length ? r.out - r.said[0] : 0; });
  check('A slow helicopter hears it as well', lead.every((q) => q > 7 && q < 20), lead.map((q) => q.toFixed(0)).join(', '));
}
// ---- the missions of the two small maps, on every step's own way: a point with bank-limited turns --------------------------------------------------------
{
  let runs = 0; const bad = [], near = [];
  for (const map of ['sf', 'ist']) {
    const rws = json(`../data/${map}/runways.json`), b = json(`../data/${map}/region.json`).local, ends = runwayEnds(rws), C = await loadMissionCatalog(map, rws);
    for (const m0 of C.MISSIONS) for (const day of [null, ...(m0.daily ? Array.from({ length: 20 }, (_, i) => `202701${String(i + 1).padStart(2, '0')}`) : [])]) {
      const m = C.buildMission(m0.id, day), st = resolveStart(m.start, ends), cat = CAT[m.aircraft] || 'fighter', v = (m.start.kt || { helicopter: 90, airliner: 190, fighter: 330 }[cat]) * KT, ahead = cat === 'helicopter' ? 300 : 3000;
      const pts = [{ x: st.x + Math.sin(st.heading) * ahead, z: st.z - Math.cos(st.heading) * ahead }], route = (m.route || []).filter((q) => Number.isFinite(q.x)); pts.push(...route.map((q) => ({ x: q.x, z: q.z })));
      for (const o of m.objectives) {
        if (o.gates) { if (!route.length) pts.push(...o.gates.map((q) => ({ x: q.x, z: q.z, to: q }))); }
        else if (o.type === 'land' && o.target) { const e = ends.find((q) => q.name === o.target), l = pts.at(-1), d = Math.min(9000, Math.max(3000, Math.hypot(l.x - e.x, l.z - e.z) * 0.6)); if (!m.start.final) pts.push({ x: e.x - e.dx * d, z: e.z - e.dz * d, to: e }); pts.push({ x: e.x, z: e.z, to: e }); }
        else if (Number.isFinite(o.x) && Number.isFinite(o.z)) pts.push({ x: o.x, z: o.z, to: o });
      }
      const w = createEdgeWatch(b, cat), s = { x: st.x, z: st.z, onGround: false }, rate = G * Math.tan(BANK[cat]) / v; let k = st.heading, i = 0, t = 0, d = 1e9;
      for (; i < pts.length && t < 1500 && inside(b, s); t += DT) {
        const p = pts[i], e = wrap(Math.atan2(p.x - s.x, -(p.z - s.z)) - k), far = Math.hypot(p.x - s.x, p.z - s.z);
        k += Math.max(-rate, Math.min(rate, e * 0.8)) * DT; s.x += Math.sin(k) * v * DT; s.z -= Math.cos(k) * v * DT;
        if (far < Math.max(150, v * 2) || (Math.abs(e) > 1.4 && far < 1.2 * v / rate)) i++;
        d = Math.min(d, b.maxX - s.x, s.x - b.minX, b.maxZ - s.z, s.z - b.minZ);
        if (w.step(s, DT, p.to ?? null)) bad.push(`${m0.id} ${day || ''} at ${t.toFixed(0)} s`);
      }
      runs++; near.push(d); if (i < pts.length) bad.push(`${m0.id} ${day || ''}: not flown to its end`);
    }
  }
  check(`Not once on the way of the ${runs} missions of San Francisco and İstanbul (with their daily variations)`, runs > 300 && !bad.length, bad.slice(0, 8).join('; ') || `nearest to an edge ${Math.min(...near).toFixed(0)} m`);
}
console.log(failed ? `${failed} FAILED` : 'all passed'); process.exit(failed ? 1 : 0);
