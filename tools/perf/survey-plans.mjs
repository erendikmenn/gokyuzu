#!/usr/bin/env node
// Plans for tools/perf/survey.mjs (docs/perf/windows-ve-mini-2026-12.md): which conditions are measured, for one card.
//   node tools/perf/survey-plans.mjs <kind> --gpu high|low|default|mini --base <url> --out <plan.json> [--profile <dir>] [--label <name>]
// kinds: full    ten places x four presets at 1920x1080, pixel ratio 1, no frame limit, the F-16 from behind, by day
//        size    seven sizes and four pixel ratios at two places
//        pairs   every value of every condition next to every value of the others at least once (all-pairs, greedy, fixed seed)
//        player  what a player gets who chooses nothing: the game's own preset, pacing and dynamic resolution, 40 s per place
import fs from 'node:fs';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const kind = process.argv[2], gpu = arg('--gpu', 'default'), weak = gpu === 'low' || (gpu === 'default' && arg('--weak'));

// place: map, the start that loads its surroundings, and where the aircraft flies (x, z in the map's metres, hdg in degrees; no height: on the ground)
export const PLACES = {
  sf_merkez: { map: 'sf', spawn: 'AIR-CITY', x: -1800, z: -16500, alt: 300, hdg: 345 },
  sf_ksfo: { map: 'sf', spawn: 'KSFO-28R', x: 1531.7, z: 573.4, hdg: 297.43 },
  sf_baybridge: { map: 'sf', spawn: 'AIR-CITY', x: -2300, z: -17400, alt: 140, hdg: 40 },
  ist_bogaz: { map: 'ist', spawn: 'IST-AIR-BOGAZ', x: 3842, z: -582, agl: 300, hdg: 20 },
  ist_eminonu: { map: 'ist', spawn: 'IST-AIR-BOGAZ', x: 975, z: 2817, agl: 300, hdg: 330 },
  ist_ltfm: { map: 'ist', spawn: 'LTFM-35L', x: -21448.8, z: -25839.4, hdg: 358.02 },
  ist_ltba: { map: 'ist', spawn: 'LTBA-05', x: -13626.6, z: 6925.2, hdg: 57.38 },
  tr_kizilay: { map: 'tr', spawn: 'TR-AIR-ANK', x: 334571, z: 109823, agl: 300, hdg: 0 },
  tr_ltac: { map: 'tr', spawn: 'TR-LTAC-03R', x: 344752.4, z: 87299.8, hdg: 32.17 },
  tr_konak: { map: 'tr', spawn: 'TR-AIR-IZM', x: -155057, z: 292712, agl: 300, hdg: 10 },
  tr_kucuk: { map: 'tr', spawn: 'TR-LTBD-09', x: -88508.6, z: 357755.2, hdg: 90.96 },     // Aydın Çıldır, 1,435 m of runway
  tr_ercan: { map: 'tr', spawn: 'TR-LCEN-29R', x: 427872.8, z: 634217.6, hdg: 288.04 },
  tr_arazi: { map: 'tr', spawn: 'TR-AIR-ANK', x: 290000, z: 200000, agl: 400, hdg: 200 },  // open steppe
  tr_yuksek: { map: 'tr', spawn: 'TR-AIR-ANK', x: 150000, z: 190000, alt: 10000, hdg: 245 },   // between the cities
};
export const TEN = ['sf_merkez', 'sf_ksfo', 'sf_baybridge', 'ist_bogaz', 'ist_eminonu', 'ist_ltfm', 'tr_kizilay', 'tr_ltac', 'tr_konak', 'tr_arazi'];
const PRESETS = ['low', 'medium', 'high', 'ultra'], AIRCRAFT = ['f16', 'f22', 'f35', 'kaan', 'nf5', 'f4', 'uh60', 'a320neo', 'b737'], CAMS = ['chase', 'cockpit', 'orbit', 'tower', 'birdseye', 'flyby', 'wing'];
const DAY = { gunduz: '&look=cinema', batis: '&look=golden', gece: '&night=1' };   // (a build for staging has the day look by itself, a local one the older evening light)
const SKY = { acik: '', parcali: '&hava=parcali&tohum=1', kapali: '&hava=kapali&tohum=1', yagmur: '&hava=yagmur&tohum=1', firtina: '&hava=firtina&tohum=1' };
const SIZES = [[1280, 720], [1366, 768], [1600, 900], [1920, 1080], ...(weak ? [] : [[2560, 1440], [3840, 2160]])], DPR = [1, 1.25, 1.5, 2];
const pose = (id, o = {}) => { const { map, spawn, ...p } = PLACES[id]; void map; void spawn; return { id, ...p, ...o }; };
const page = (id, place, o) => ({ id, map: PLACES[place].map, spawn: PLACES[place].spawn, aircraft: 'f16', w: 1920, h: 1080, dpr: 1, pr: 1, extra: `&fps=0${DAY.gunduz}`, ...o });
const pages = [];

if (kind === 'full') for (const q of arg('--presets', PRESETS.join()).split(',')) {
  const by = new Map(); for (const p of TEN) { const k = PLACES[p].map === 'tr' ? PLACES[p].spawn : PLACES[p].map; by.set(k, [...(by.get(k) || []), p]); }
  for (const list of by.values()) pages.push(page(`${q}-${list[0]}`, list[0], { quality: q, poses: list.map((p) => pose(p)) }));
} else if (kind === 'size') {
  for (const q of weak ? ['low', 'medium'] : ['high', 'ultra']) for (const p of ['sf_merkez', 'ist_bogaz']) {
    for (const [w, h] of SIZES) pages.push(page(`${q}-${w}x${h}@1`, p, { id: `${q}-${p}-${w}x${h}@1`, quality: q, w, h, poses: [pose(p, { min: 2500, ms: 6000 })] }));
    for (const d of DPR.slice(1)) pages.push(page('', p, { id: `${q}-${p}-1366x768@${d}`, quality: q, w: 1366, h: 768, dpr: d, pr: d, poses: [pose(p, { min: 2500, ms: 6000 })] }));   // (pr: the ratio itself, past the preset's cap)
  }
} else if (kind === 'player') {
  for (const p of TEN) pages.push(page(`auto-${p}`, p, { quality: 'auto', pr: null, extra: DAY.gunduz, poses: [pose(p, { ms: 40000 })] }));
} else if (kind === 'pairs') {
  const clouds = !weak, F = { place: Object.keys(PLACES), quality: PRESETS, size: SIZES.map((_, i) => i), dpr: DPR, day: Object.keys(DAY), sky: clouds ? Object.keys(SKY) : ['acik'], aircraft: AIRCRAFT, cam: CAMS }, N = Object.keys(F);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), need = new Set();
  const key = (a, x, b, y) => (N.indexOf(a) < N.indexOf(b) ? `${a}=${x}|${b}=${y}` : `${b}=${y}|${a}=${x}`);
  for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) for (const x of F[N[i]]) for (const y of F[N[j]]) need.add(key(N[i], x, N[j], y));
  const covers = (r) => { let n = 0; for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) if (need.has(key(N[i], r[N[i]], N[j], r[N[j]]))) n++; return n; };
  const rows = []; while (need.size) {
    let best = null, bn = -1; for (let t = 0; t < 400; t++) { const r = {}; if (t % 2) { const k = [...need][Math.floor(rnd() * need.size)].split('|').map((s) => s.split('=')); for (const [a, v] of k) r[a] = F[a].find((x) => String(x) === v); }
      for (const n of N) if (r[n] === undefined) r[n] = F[n][Math.floor(rnd() * F[n].length)]; const c = covers(r); if (c > bn) { bn = c; best = r; } }
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) need.delete(key(N[i], best[N[i]], N[j], best[N[j]])); rows.push(best);
  }
  rows.forEach((r, i) => { const [w, h] = SIZES[r.size]; if (w * h * r.dpr * r.dpr > 3840 * 2160 * 1.01) r.dpr = 1;   // (nobody has 4K at ratio 2 on these cards)
    pages.push(page('', r.place, { id: `cift-${String(i + 1).padStart(3, '0')}`, quality: r.quality, w, h, dpr: r.dpr, pr: r.dpr, aircraft: r.aircraft, extra: `&fps=0${DAY[r.day]}${SKY[r.sky]}`, tags: r, poses: [pose(r.place, { cam: r.cam, min: 2500, ms: 6000 })] })); });
} else throw Error('kind?');
const plan = { base: arg('--base'), label: arg('--label', kind), ...(gpu === 'mini' ? {} : { gpu }), browser: { ...(arg('--profile') ? { profile: arg('--profile') } : {}) }, pages };
fs.writeFileSync(arg('--out'), JSON.stringify(plan)); console.log(kind, gpu, pages.length, 'pages', pages.reduce((a, p) => a + p.poses.length, 0), 'conditions');
