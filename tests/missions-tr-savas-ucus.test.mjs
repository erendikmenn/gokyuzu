// The air combat missions with the real F-16 at 60 steps a second in the real mission runtime, flown by the common test pilot
// (tools/missions/rig.mjs: a head, hands and the game's own input code), good and clumsy.
//   gorev    every mission, start to end      zorluk   how hard the Aegean dogfight is at each level: the table the levels are set by
//   bos      nothing is won by a hand that does not touch the stick, by one that turns its back, by circling and waiting (--n days)
//   yer      the fields of the Aegean missions keep ten kilometres off foreign land
// Every flight is watched: is it true what the game says, does the clock take a victory back, does anybody of ours fly over foreign land.
// Run: node tests/missions-tr-savas-ucus.test.mjs [--n 3] [--part gorev|zorluk|bos|yer] [--id mission]
//      node tests/missions-tr-savas-zorluk.test.mjs      the part zorluk, with the twenty days its numbers need
import { MISSIONS } from '../src/missions/tr/combat.js';
import { buildMission } from '../src/missions/tr/catalog.js';
import { flyNode, missing } from '../tools/missions/rig.mjs';
import { overName } from '../src/maps/tr-names.js';
import { trWorld, flyMission } from './tr-mission-flight.mjs';

if (missing) { console.log(`skipped: ${missing}`); process.exit(0); }
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const N = Number(arg('--n')) || 3, PART = arg('--part'), ONLY = arg('--id');
// The script pilots fly the same day the same way every time, so three days are three flights, no more. Where the good one wins about 17 days of 20,
// the three he loses may be among the first three: after a change that left his 17 of 20 as they were (24 December), two of them were, and the test
// failed. So the two missions a good pilot does lose are flown on ten days, and the levels are compared over twenty.
const DAYS = { 'tr-ege-it-dalasi': 10, 'tr-ege-kesif': 10 }, daysOf = (id) => (arg('--n') ? N : DAYS[id] || N);
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const dayOf = (i) => (i ? new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, '') : null);

const sea = trWorld({ fields: ['LTBL'] }), lies = [], reds = {};      // (what was said and was not so; the points of the exercise's red side)
/** Sits beside the pilot and compares what the game says with what is there. */
function watch(id, day, after = null) {
  let t = 0, n = 0, over = '';
  return (head) => {
    const rt = globalThis.__game.mission, C = rt.systems.combat, E = C.enc, step = head.step.bind(head), says = globalThis.__says, push = says && says.push.bind(says), at = (k) => `${id} ${day || 'std'} ${t.toFixed(0)} sn: ${k}`;
    const foes = () => E.units.filter((u) => u.side === 'gr' && !u.out), lead = () => E.units.find((u) => u.id === 'lider');
    if (says) says.push = (x) => {
      const text = typeof x === 'string' ? x : x && (x.text || x[0]) || '';
      if (/: geri dön$/.test(text) && C.press && foes().some((u) => u.stage === 'waver' && C.focus === u.craft.pos && u.craft.pos.distanceTo(E.units[0].craft.pos) < 9000)) lies.push(at(`"${text}" kovalarken`));
      if (/^Lider yetişti/.test(text) && !foes().some((u) => u.pause > 0 && lead() && lead().craft.pos.distanceTo(E.units[0].craft.pos) < 9000)) lies.push(at(`"${text}", lider uzakta`));
      return push(x);
    };
    after?.(head, C);
    head.step = (w, dt) => {
      t += dt; const out = step(w, dt);
      if (C.lost && !over) { over = C.lost.text; if (/^Süre doldu/.test(over) && !foes().length) lies.push(at('süre doldu, sahada kimse yok')); }
      if (C.first && !over) reds[id] = Math.max(reds[id] || 0, C.hits);
      if (t > n * 4) { n++; if (id.startsWith('tr-ege-')) for (const u of E.units) if (u.side === 'tr' && t > 5 && !sea.isWater(u.craft.pos.x, u.craft.pos.z) && overName(u.craft.pos.x, u.craft.pos.z, false, []) === 'Yunanistan') lies.push(at(`${u.id} Yunanistan üstünde`)); }
      return out;
    };
  };
}

/** N days of a mission, at one level if asked for → share won, times, reasons. */
async function days(id, skill, level = null, N = daysOf(id)) {
  const def = MISSIONS.find((m) => m.id === id), was = [def.params.level, def.daily], T = [], why = {}; let stars = 0;
  if (level) { def.params.level = level; def.daily = (r) => ({ ...was[1](r), level }); }
  for (let i = 0; i < N; i++) { const { result: q } = await flyNode(id, { skill, day: dayOf(i), seed: i + 1, log: () => {}, more: watch(id, dayOf(i)) }); if (q.ok) { T.push(q.time); stars += q.stars; } else why[q.reason] = (why[q.reason] || 0) + 1; }
  [def.params.level, def.daily] = was; T.sort((a, b) => a - b);
  const won = T.length / N, text = `${T.length}/${N}${T.length ? ` · ${T[0].toFixed(0)}–${T[T.length >> 1].toFixed(0)}–${T.at(-1).toFixed(0)} sn · ${(stars / T.length).toFixed(1)}★` : ''}${Object.entries(why).map(([k, n]) => ` · ${n}× ${k}`).join('')}`;
  return { won, T, text };
}

if (!PART || PART === 'gorev') {
  check('the assisted flight is off in every one (it banks 35° at most)', MISSIONS.every((m) => buildMission(m.id).manual === true));
  for (const { id, level } of MISSIONS.filter((m) => !ONLY || m.id === ONLY)) {
    const good = await days(id, 'good'), clumsy = await days(id, 'clumsy');
    check(`${id}: a good pilot wins it on most days${level === 1 ? ', a beginner on two of three' : ''}`, good.won >= 0.6 && (level > 1 || clumsy.won >= 0.6), `iyi ${good.text} | acemi ${clumsy.text}`);
  }
}
if (!PART) console.log('(how hard each level is: missions-tr-savas-zorluk)');
if (PART === 'zorluk') {
  const W = {}, all = [];
  for (const level of ['kolay', 'orta', 'zor']) for (const skill of ['clumsy', 'good']) { const q = W[`${level}/${skill}`] = await days('tr-ege-it-dalasi', skill, level, N); all.push(...q.T); console.log(`it dalaşı, ${level.padEnd(5)} ${skill === 'good' ? 'iyi  ' : 'acemi'} ${q.text}`); }
  // Twenty days are twenty coins: the good pilot wins easy and medium almost alike (55 and 53 of sixty days on 24 December), and changes that left that so (56
  // and 54, 54 and 53 of sixty) made 17 and 17 of these twenty 17 and 19, then 15 and 19. Two shares of about 0.9 over twenty days each are 0.1 apart by chance
  // alone; twice that is LUCK, and one share of 0.9 comes out as 0.7 or less once in a hundred. After a change that moves them: --n 60.
  const LUCK = 0.201, w = (k) => W[k].won, in_ = (k, a, b) => w(k) >= a && w(k) <= b;
  check('each level is harder than the one before; who flies better wins more', ['clumsy', 'good'].every((s) => w(`kolay/${s}`) >= w(`orta/${s}`) - LUCK && w(`orta/${s}`) >= w(`zor/${s}`)) && ['kolay', 'orta', 'zor'].every((l) => w(`${l}/good`) >= w(`${l}/clumsy`)));
  // (the fight ends by its clock at 660 s; the longest of 360 won days was a beginner's 1017 s, the way home and the landing with it)
  check('it is a fight, not five seconds: never over in four minutes, never longer than eighteen', all.every((t) => t > 240 && t < 1080), `${Math.min(...all).toFixed(0)}–${Math.max(...all).toFixed(0)} sn`);
  if (N >= 20) check('the levels are what they were set for (beginner 60, 25, – · good 95, 70, 35 of a hundred)', in_('kolay/clumsy', 0.45, 0.8) && w('kolay/good') > 0.7 && in_('orta/clumsy', 0.08, 0.4) && in_('orta/good', 0.55, 0.96) && w('zor/clumsy') <= 0.2 && in_('zor/good', 0.2, 0.55));
}
if (!PART || PART === 'bos') {
  const world = trWorld({ fields: ['LTBL'] }), idle = (f, inp) => { inp.pitch = inp.roll = inp.yaw = inp.brake = 0; inp.throttle = 0.8; };
  let turned = 0; const away = (f, inp) => { inp.yaw = inp.brake = 0; inp.throttle = 0.9; turned += f.pitch < 80 && turned < 1200 ? 1 : 0; inp.roll = Math.max(-0.6, Math.min(0.6, ((turned < 1200 ? 45 : 0) - f.roll) * 0.02)); inp.pitch = (3 - f.pitch) * 0.03 + (turned < 1200 ? 0.12 : 0); };
  const won = [];
  for (const { id } of MISSIONS) for (const [k, pilot] of [['idle', idle], ['away', away]]) { turned = 0; const r = await flyMission(id, { world, pilot, secs: 900 }); if (r.result.ok) won.push(`${id} ${k}: ${r.result.stars}★ ${r.result.score}`); }
  check('nothing is won by doing nothing or by flying away', !won.length, won.join(', '));
  // nor by waiting: round and round over the middle, high above everybody, at sea level, along the edge, beside an opponent without ever turning in
  const round = (T, w, a, r, alt, o = {}) => { const d = Math.hypot(w.x - a.x, w.z - a.z), b = T.bearing(a.x, a.z, w.x, w.z); T.wing(w, { hdg: b + (d > r ? 90 + Math.min(80, (d - r) / 30) : 90 - Math.min(60, (r - d) / 60)), alt, kt: 400, low: 500, bank: 60, ...o }, 1 / 60); };
  const WAIT = {
    orta: (T, w, C) => round(T, w, C.enc.area, 4000, 5000), yüksek: (T, w, C) => round(T, w, C.enc.area, 6000, 9500, { kt: 300, climb: 20 }),
    deniz: (T, w, C) => round(T, w, C.enc.area, 6000, 70, { kt: 480, low: 35 }), kenar: (T, w, C) => round(T, w, C.enc.area, C.enc.area.r - 900, 5000),
    gevşek: (T, w, C) => { const f = C.focus; if (!f) return round(T, w, C.enc.area, 5000, 5000); T.wing(w, { hdg: T.bearing(w.x, w.z, f.x, f.z), alt: Math.max(1000, f.y), kt: 420, low: 500, bank: 50, g: 3 }, 1 / 60); if (T.out.lever != null) T.out.lever = Math.min(T.out.lever, 0.88); },
  }, idleWins = []; let flown = 0;
  for (const id of ['tr-ege-onleme', 'tr-ege-it-dalasi', 'tr-ege-kesif']) for (const [k, how] of Object.entries(WAIT)) for (let i = 0; i < N; i++) {
    const { result: q } = await flyNode(id, { skill: 'good', day: dayOf(i), seed: i + 1, log: () => {}, more: watch(id, dayOf(i), (head, C) => { for (const type of ['repel', 'guard']) head.more[type] = (T, w) => how(T, w, C); }) });
    flown++; if (q.ok) idleWins.push(`${id} ${k} gün ${i}`);
  }
  check('nor by waiting: whoever does not press wins less than one time in twenty', idleWins.length <= flown * 0.05, `${idleWins.length}/${flown} ${idleWins.join(', ')}`);
}
if (!PART || PART === 'yer') {
  const world = trWorld({ fields: ['LTBL'] }), near = [];
  for (const { id } of MISSIONS.filter((m) => m.id.startsWith('tr-ege-'))) {
    const { area } = buildMission(id).combat; let best = 1e9;
    for (let x = -area.r - 15000; x <= area.r + 15000; x += 1000) for (let z = -area.r - 15000; z <= area.r + 15000; z += 1000) { const d = Math.hypot(x, z); if (d < best && !world.isWater(area.x + x, area.z + z) && overName(area.x + x, area.z + z, false, []) === 'Yunanistan') best = d; }
    near.push([id, best - area.r]);
  }
  check('the Aegean fields keep ten kilometres off foreign land', near.every(([, d]) => d > 10000), near.map(([id, d]) => `${id} ${d > 1e8 ? '> 15' : (d / 1000).toFixed(0)} km`).join(', '));
}
if (!PART || PART === 'gorev' || PART === 'zorluk') check('what the game says is so, the clock takes no victory back, nobody of ours flies over foreign land', !lies.length, `${lies.length} ${lies.slice(0, 4).join(' · ')}`);
// (one against one he gets few: a round in every six flights or so)
if (!PART || PART === 'gorev') for (const [id, n] of [['tr-kartal-1e1', 20], ['tr-kartal-2ye2', 5]]) {
  if (ONLY && ONLY !== id) continue;
  if (N < n) console.log(`(${id}: whether the red side scores is looked at from --n ${n} on)`); else check(`${id}: the red side scores too`, reds[id] > 0, `${reds[id]}`);
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
