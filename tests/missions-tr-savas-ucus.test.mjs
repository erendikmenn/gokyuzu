// The air combat missions with the real F-16 at 60 steps a second in the real mission runtime, flown by the common test pilot
// (tools/missions/rig.mjs: a head, hands and the game's own input code), good and clumsy.
//   gorev    every mission, start to end      zorluk   how hard the Aegean dogfight is at each level: the table the levels are set by
//   bos      nothing is won by a hand that does not touch the stick, nor by one that turns its back
// Run: node tests/missions-tr-savas-ucus.test.mjs [--n 3] [--part gorev|zorluk|bos] [--id mission]      (--n 20: the levels' own numbers)
import { MISSIONS } from '../src/missions/tr/combat.js';
import { buildMission } from '../src/missions/tr/catalog.js';
import { flyNode, missing } from '../tools/missions/rig.mjs';
import { trWorld, flyMission } from './tr-mission-flight.mjs';

if (missing) { console.log(`skipped: ${missing}`); process.exit(0); }
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const N = Number(arg('--n')) || 3, PART = arg('--part'), ONLY = arg('--id');
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const dayOf = (i) => (i ? new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, '') : null);

/** N days of a mission, at one level if asked for → share won, times, reasons. */
async function days(id, skill, level = null) {
  const def = MISSIONS.find((m) => m.id === id), was = [def.params.level, def.daily], T = [], why = {}; let stars = 0;
  if (level) { def.params.level = level; def.daily = (r) => ({ ...was[1](r), level }); }
  for (let i = 0; i < N; i++) { const { result: q } = await flyNode(id, { skill, day: dayOf(i), seed: i + 1, log: () => {} }); if (q.ok) { T.push(q.time); stars += q.stars; } else why[q.reason] = (why[q.reason] || 0) + 1; }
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
if (!PART || PART === 'zorluk') {
  const W = {}, all = [];
  for (const level of ['kolay', 'orta', 'zor']) for (const skill of ['clumsy', 'good']) { const q = W[`${level}/${skill}`] = await days('tr-ege-it-dalasi', skill, level); all.push(...q.T); console.log(`it dalaşı, ${level.padEnd(5)} ${skill === 'good' ? 'iyi  ' : 'acemi'} ${q.text}`); }
  const w = (k) => W[k].won, in_ = (k, a, b) => w(k) >= a && w(k) <= b;
  check('each level is harder than the one before; who flies better wins more', ['clumsy', 'good'].every((s) => w(`kolay/${s}`) >= w(`orta/${s}`) && w(`orta/${s}`) >= w(`zor/${s}`)) && ['kolay', 'orta', 'zor'].every((l) => w(`${l}/good`) >= w(`${l}/clumsy`)));
  check('it is a fight, not five seconds: never over in four minutes, never longer than fourteen', all.every((t) => t > 240 && t < 840), `${Math.min(...all).toFixed(0)}–${Math.max(...all).toFixed(0)} sn`);
  if (N >= 20) check('the levels are what they were set for (beginner 60, 25, – · good 95, 70, 35 of a hundred)', in_('kolay/clumsy', 0.45, 0.8) && w('kolay/good') >= 0.9 && in_('orta/clumsy', 0.08, 0.4) && in_('orta/good', 0.55, 0.9) && w('zor/clumsy') <= 0.2 && in_('zor/good', 0.2, 0.55));
}
if (!PART || PART === 'bos') {
  const world = trWorld({ fields: ['LTBL'] }), idle = (f, inp) => { inp.pitch = inp.roll = inp.yaw = inp.brake = 0; inp.throttle = 0.8; };
  let turned = 0; const away = (f, inp) => { inp.yaw = inp.brake = 0; inp.throttle = 0.9; turned += f.pitch < 80 && turned < 1200 ? 1 : 0; inp.roll = Math.max(-0.6, Math.min(0.6, ((turned < 1200 ? 45 : 0) - f.roll) * 0.02)); inp.pitch = (3 - f.pitch) * 0.03 + (turned < 1200 ? 0.12 : 0); };
  const won = [];
  for (const { id } of MISSIONS) for (const [k, pilot] of [['idle', idle], ['away', away]]) { turned = 0; const r = await flyMission(id, { world, pilot, secs: 900 }); if (r.result.ok) won.push(`${id} ${k}: ${r.result.stars}★ ${r.result.score}`); }
  check('nothing is won by doing nothing or by flying away', !won.length, won.join(', '));
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
