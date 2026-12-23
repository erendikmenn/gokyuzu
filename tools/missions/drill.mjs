// Drills for the test pilot (rig.mjs): every kind of objective with every kind of aircraft the missions use, over the Türkiye map's real ground.
// Not missions: they show whether the pilot can fly at all, so that a mission that fails says something about the mission.
//   node tools/missions/drill.mjs [name …] [--trace 2] [--skill good|clumsy] [--seed 1]
import { flyNode, missing } from './rig.mjs';
const { MISSIONS } = await import('../../src/missions/tr/catalog.js');
const { end, onFinal, from } = await import('../../src/missions/tr/geo.js');
const NM = 1852, KT = 0.514444;
const def = (id, aircraft, build, x = {}) => ({ id, title: id, aircraft, minutes: 3, level: 1, teaches: '', brief: '', goal: '', params: {}, build: () => ({ limit: 900, score: { base: 500 }, stars: [100, 300, 500], ...build() }), ...x });
const final = (name, d, kt, dh = 0) => { const p = onFinal(name, d); return { x: p.x, z: p.z, hdg: p.hdg, alt: p.y + dh, kt }; };
const LAND = [['f16', 'LTBI 27L', 9000, 230], ['nf5', 'LTBI 27L', 9000, 230], ['f4', 'LTBI 27L', 9000, 230], ['kaan', 'LTBI 27L', 9000, 230], ['a320neo', 'LTAI 36C', 14000, 180], ['b737', 'LTAI 36C', 14000, 180]];
export function drills(ends) {
  const out = [];
  for (const [ac, , d, kt] of LAND) {
    const rw = pick(ends, ac === 'a320neo' || ac === 'b737' ? 'LTAI' : 'LTBI');
    out.push(def(`land-${ac}`, ac, () => ({ start: final(rw, d, kt), objectives: [{ type: 'land', runways: [rw], minStars: 1, target: rw, label: '' }] })));
    out.push(def(`circuit-${ac}`, ac, () => { const p = onFinal(rw, 3000), q = from(p, p.hdg + 90, 9000); return { start: { x: q.x, z: q.z, hdg: p.hdg, alt: p.y + 700, kt }, objectives: [{ type: 'land', runways: [rw], minStars: 1, target: rw, label: '' }] }; }));
    out.push(def(`up-${ac}`, ac, () => ({ start: { runway: rw }, objectives: [{ type: 'altitude', min: 1500, label: '' }] })));
  }
  for (const [ac, kt, w, gap] of [['f16', 380, 60, 1500], ['f4', 380, 60, 1700], ['nf5', 320, 60, 1500], ['uh60', 90, 35, 500], ['a320neo', 230, 90, 5000]]) out.push(def(`gates-${ac}`, ac, () => {
    const s = { x: 20000, z: -90000 }, a0 = 214; let p = from(s, a0, gap * 2), h = a0; const gates = [];
    for (let i = 0; i < 6; i++) { gates.push({ x: p.x, z: p.z, y: 260 + (i % 2) * 60, hw: w, hh: w * 0.7, r: w }); h += (i % 2 ? -1 : 1) * 24; p = from(p, h, gap); }
    return { start: { x: s.x, z: s.z, hdg: a0, alt: 300, kt }, objectives: [{ type: 'gates', shape: 'ring', gates, tol: 0, label: '' }] };
  }));
  out.push(def('orbit-f16', 'f16', () => ({ start: { x: 20000, z: -90000, hdg: 214, alt: 600, kt: 330 }, objectives: [{ type: 'orbit', shape: 'ring', x: 17000, z: -85500, rmin: 1100, rmax: 2100, ymin: 400, ymax: 800, dir: 'left', label: '' }] })));
  out.push(def('orbit-uh60', 'uh60', () => ({ start: { x: 20000, z: -90000, hdg: 214, alt: 120, kt: 70 }, objectives: [{ type: 'orbit', shape: 'ring', x: 19500, z: -88500, rmin: 250, rmax: 450, ymin: 60, ymax: 160, dir: 'right', label: '' }] })));
  out.push(def('hover-uh60', 'uh60', () => ({ start: { x: 137500, z: 134000, hdg: 90, alt: 930, kt: 90 }, objectives: [{ type: 'hover', x: 140000, z: 133560, y: 787, r: 15, hmin: 12, hmax: 25, t: 10, maxKt: 6, label: '' }] })));
  out.push(def('pad-uh60', 'uh60', () => { const e = ends[pick(ends, 'LTBI')], p = { x: Math.round(e.x + e.dx * 600), z: Math.round(e.z + e.dz * 600) }, s = from(p, 250, 2500); return { start: { x: s.x, z: s.z, hdg: 70, alt: e.elevation + 150, kt: 90 }, objectives: [{ type: 'pad', ...p, y: e.elevation, r: 15, label: '' }] }; }));
  return out;
}
function pick(ends, icao) { return Object.values(ends).filter((e) => e.name.startsWith(icao) && e.landing !== false).sort((a, b) => b.length - a.length)[0].name; }
void NM; void KT; void end;
if (process.argv[1]?.endsWith('drill.mjs')) {
  if (missing) { console.log(`SKIP: ${missing}`); process.exit(0); }
  const { ENDS } = await import('../../src/missions/tr/geo.js'), { useRunways } = await import('../../src/missions/tr/geo.js'), { readFileSync } = await import('node:fs');
  useRunways(JSON.parse(readFileSync(new URL('../../data/tr/runways.json', import.meta.url))));
  const av = process.argv.slice(2), opt = (n, d) => { const i = av.indexOf(`--${n}`); return i < 0 ? d : av[i + 1]; };
  const names = av.filter((a, i) => !a.startsWith('--') && !(av[i - 1] || '').startsWith('--')), skill = opt('skill', null);
  let bad = 0; const list = drills(ENDS); MISSIONS.push(...list);
  for (const m of list) {
    if (names.length && !names.some((n) => m.id.includes(n))) continue;
    for (const s of skill ? [skill] : ['good', 'clumsy']) {
      let r; try { r = await flyNode(m.id, { skill: s, hands: opt('hands', undefined), seed: +opt('seed', 1), trace: +opt('trace', 0), secs: 900 }); } catch (e) { bad++; console.log(`ERROR ${m.id} ${s}: ${e.stack.split('\n').slice(0, 4).join(' ')}`); continue; }
      if (!r.result.ok) bad++;
      console.log(`${r.result.ok ? 'PASS' : 'FAIL'}  ${m.id} ${s} (${r.hands}): ${r.result.time} s${r.result.ok ? '' : ` — ${r.result.reason}`}${r.card ? ` · landing ${r.card.points} (${r.card.fpm} ft/min, ${r.card.runway})` : ''}${r.notes.length ? ` · notes: ${r.notes.join('; ')}` : ''} · low ${r.low.free} m`);
    }
  }
  console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
}
