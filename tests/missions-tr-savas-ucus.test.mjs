// The Aegean missions with the real F-16 at 60 steps a second in the real mission runtime (tests/tr-mission-flight.mjs), from
// the brakes at Çiğli to the result: a pilot with only stick, lever and gear, who steers his lift at the target box.
// Run: node tests/missions-tr-savas-ucus.test.mjs [tr-ege-onleme | tr-ege-it-dalasi | tr-ege-kesif]
import { Quaternion, Vector3 } from 'three';
import { trWorld, flyMission, liftOff, missing } from './tr-mission-flight.mjs';
import { DEG, clamp } from '../src/missions/util.js';

if (missing) { console.log(`skipped: ${missing}`); process.exit(0); }
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };

/** Hands `late` s behind, never more than `most` of the stick (three quarters is about 4 g, all of it 9), turning into whoever
 *  sits behind him; out of a dive in time, wings level first. */
function dogfighter({ late, most, fast }) {
  const q = new Quaternion(), d = new Vector3(), st = {}; let pitch = 0, roll = 0, behind = 0;
  return (f, inp, rt) => {
    const dt = 1 / 60;
    if (!liftOff(f, inp, st, { power: 1 })) return;
    const y = rt.systems.combat, me = y.enc.units[0];
    behind = me.held > 0.6 ? behind + dt : 0;
    const c = behind > 1.2 && me.holder ? me.holder.craft.pos : y.focus;
    if (c) d.copy(c).sub(f.position); else d.set(0, 0, -1).applyQuaternion(f.quaternion).setY(0);
    const R = d.length();
    if (R > 9000) d.y = clamp(5000 - f.position.y, -900, 900) * R / 9000;      // on the way: to 5,000 m, not down at him
    d.normalize();
    const V = f.velocity.length(), sink = -f.velocity.y, need = sink > 0 ? V * V * (1 - Math.sqrt(Math.max(0, 1 - (sink / V) ** 2))) / 35 + sink * 1.5 : 0;
    const pull = f.position.y < 400 + need + sink * late * 3 && f.velocity.y < -10;
    if (pull || f.position.y < 400) { d.set(0, 0, -1).applyQuaternion(f.quaternion); d.y = 0; d.normalize(); d.y = pull ? 0.5 : 0.2; d.normalize(); }
    d.applyQuaternion(q.copy(f.quaternion).invert());
    const off = Math.acos(clamp(-d.z, -1, 1)), side = Math.atan2(d.x, d.y);
    // far off: roll the lift onto him and pull; nearly on him: small corrections, wings as they are
    const wantR = off > 0.06 ? clamp(side * 0.5 / late, -1, 1) * Math.min(1, off * 5) : clamp(d.x * 5, -0.3, 0.3);
    const wantP = clamp((0.25 + off * 2.4) * Math.min(1, off * 12) * Math.max(0, Math.cos(side)), 0, pull ? 1 : most) - (off < 0.06 && d.y < 0 ? clamp(-d.y * 4, 0, 0.3) : 0);
    const g = 1 - Math.exp(-dt / late * 2);
    pitch += (wantP - pitch) * g; roll += (wantR - roll) * g;
    inp.pitch = pitch; inp.roll = roll; inp.yaw = 0; inp.brake = 0;
    const tail = c && R < 3000 && c === y.focus, want = tail ? 210 + (R - 900) * 0.05 : R > 6000 ? 300 : fast;
    inp.throttle = pull ? 0.2 : clamp(0.7 + (want - (f.airspeed || f.ias)) * 0.02, 0, 1);
  };
}

// the real aircraft in three pairs of hands: s late, most of the stick, m/s he likes to fight at
const HANDS = { yavas: { late: 0.7, most: 0.8, fast: 270 }, orta: { late: 0.45, most: 0.9, fast: 245 }, iyi: { late: 0.25, most: 1, fast: 225 } };
const DAYS = [null, '20261225', '20261226', '20261227', '20261228', '20261229', '20261230', '20261231', '20270101', '20270102'];
const world = trWorld({ fields: ['LTBL'] }), only = process.argv[2], who = process.argv[3], n = Number(process.argv[4]) || 3, all = process.argv.includes('--hepsi');
for (const id of ['tr-ege-onleme', 'tr-ege-it-dalasi', 'tr-ege-kesif'].filter((x) => !only || x === only)) for (const h of who ? [who] : ['orta']) {
  let won = 0, stars = 0, secs = 0; const why = {};
  for (const day of DAYS.slice(0, n)) {
    const r = (await flyMission(id, { world, day, pilot: dogfighter(HANDS[h]), secs: 560 })), q = r.result;
    if (q.ok) { won++; stars += q.stars; } else why[q.reason] = (why[q.reason] || 0) + 1;
    secs += q.time;
    if (all) console.log(`   ${day || 'asıl'}: ${q.ok ? `${q.stars}★ ${q.score}` : q.reason} ${Math.round(q.time)} sn · ${r.says.join(' | ')}`);
  }
  check(`${id}, ${h}: flown to its end with the real F-16`, won >= Math.ceil(n / 3), `${won}/${n} won, ${(stars / (won || 1)).toFixed(1)} stars, ${Math.round(secs / n)} s · ${Object.entries(why).map(([k, v]) => `${v}× ${k}`).join(', ')}`);
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
