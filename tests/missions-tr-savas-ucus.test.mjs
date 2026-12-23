// The air combat missions with the real F-16 at 60 steps a second in the real mission runtime (tests/tr-mission-flight.mjs), from
// the start to the result: pilots with only stick, lever and gear, in three pairs of hands.
// Run: node tests/missions-tr-savas-ucus.test.mjs [mission | all] [yavas | orta | iyi] [days] [--hepsi]
import { MISSIONS } from '../src/missions/tr/combat.js';
import { buildMission } from '../src/missions/tr/catalog.js';
import { trWorld, flyMission, missing } from './tr-mission-flight.mjs';
import { HANDS, pilotOf } from './savas-pilots.mjs';

if (missing) { console.log(`skipped: ${missing}`); process.exit(0); }
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };

const DAYS = [null, '20261225', '20261226', '20261227', '20261228', '20261229', '20261230', '20261231', '20270101', '20270102'];
const world = trWorld({ fields: ['LTBL'] }), only = process.argv[2], who = process.argv[3], n = Number(process.argv[4]) || 3, all = process.argv.includes('--hepsi');
const LEVEL1 = (id) => MISSIONS.find((m) => m.id === id).level === 1;
check('the assisted flight is off in every one (it banks 35° at most)', MISSIONS.every((m) => buildMission(m.id).manual === true));
for (const id of MISSIONS.map((m) => m.id).filter((x) => !only || only === 'all' || x === only)) for (const h of who ? [who] : LEVEL1(id) ? ['orta', 'yavas'] : ['orta']) {
  let won = 0, stars = 0, secs = 0; const why = {};
  for (const day of DAYS.slice(0, n)) {
    const r = (await flyMission(id, { world, day, pilot: pilotOf(id, HANDS[h]), secs: 560 })), q = r.result;
    if (q.ok) { won++; stars += q.stars; } else why[q.reason] = (why[q.reason] || 0) + 1;
    secs += q.time;
    if (all) console.log(`   ${day || 'asıl'}: ${q.ok ? `${q.stars}★ ${q.score}` : q.reason} ${Math.round(q.time)} sn · ${r.says.join(' | ')}`);
  }
  check(`${id}, ${h}: flown to its end with the real F-16`, won >= (LEVEL1(id) ? n * 2 / 3 : n / 3), `${won}/${n} won, ${(stars / (won || 1)).toFixed(1)} stars, ${Math.round(secs / n)} s · ${Object.entries(why).map(([k, v]) => `${v}× ${k}`).join(', ')}`);
}
if (!only) {   // nothing is won by a hand that does not touch the stick, nor by one that turns its back
  const idle = (f, inp) => { inp.pitch = inp.roll = inp.yaw = inp.brake = 0; inp.throttle = 0.8; };
  let turned = 0; const away = (f, inp) => { inp.yaw = inp.brake = 0; inp.throttle = 0.9; turned += f.pitch < 80 && turned < 1200 ? 1 : 0; inp.roll = Math.max(-0.6, Math.min(0.6, ((turned < 1200 ? 45 : 0) - f.roll) * 0.02)); inp.pitch = (3 - f.pitch) * 0.03 + (turned < 1200 ? 0.12 : 0); };
  const won = [];
  for (const { id } of MISSIONS) for (const [k, pilot] of [['idle', idle], ['away', away]]) { turned = 0; const r = await flyMission(id, { world, pilot, secs: 560 }); if (r.result.ok) won.push(`${id} ${k}: ${r.result.stars}★ ${r.result.score}`); }
  check('nothing is won by doing nothing or by flying away', !won.length, won.join(', '));
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
