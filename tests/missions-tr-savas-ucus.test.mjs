// The air combat missions with the real F-16 at 60 steps a second in the real mission runtime (tests/tr-mission-flight.mjs), from
// the start to the result: pilots with only stick, lever and gear, in three pairs of hands.
// Run: node tests/missions-tr-savas-ucus.test.mjs [mission | all] [yavas | orta | iyi] [days] [--hepsi]
import { Quaternion, Vector3 } from 'three';
import { MISSIONS } from '../src/missions/tr/combat.js';
import { trWorld, flyMission, liftOff, missing } from './tr-mission-flight.mjs';
import { DEG, KT, clamp, wrap180, bearing } from '../src/missions/util.js';

if (missing) { console.log(`skipped: ${missing}`); process.exit(0); }
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };

/** Hands `late` s behind, never more than `most` of the stick (three quarters is about 4 g, all of it 9), turning into whoever
 *  sits behind him; out of a dive in time, wings level first. */
function dogfighter({ late, most, fast }, low = false) {
  const q = new Quaternion(), d = new Vector3(), st = {}; let pitch = 0, roll = 0, behind = 0;
  return (f, inp, rt) => {
    const dt = 1 / 60;
    if (f.onGround && !liftOff(f, inp, st, { power: 1 })) return;
    const y = rt.systems.combat, me = y.enc.units[0];
    behind = me.held > 0.6 ? behind + dt : 0;
    const c = behind > 1.2 && me.holder ? me.holder.craft.pos : y.focus;
    if (c) d.copy(c).sub(f.position); else d.set(0, 0, -1).applyQuaternion(f.quaternion).setY(0);
    if (c && low) d.y += 260;                          // a low one is followed from a little above
    const R = d.length(), high = f.agl;
    if (R > 9000) d.y = clamp((low ? 2600 : 5000) - f.position.y, -900, 900) * R / 9000;      // on the way: to 5,000 m, not down at him
    d.normalize();
    const V = f.velocity.length(), sink = -f.velocity.y, need = sink > 0 ? V * V * (1 - Math.sqrt(Math.max(0, 1 - (sink / V) ** 2))) / 35 + sink * 1.5 : 0;
    const pull = high < (low ? 180 : 400) + need + sink * late * 3 && f.velocity.y < -10;
    if (pull || high < (low ? 180 : 400)) { d.set(0, 0, -1).applyQuaternion(f.quaternion); d.y = 0; d.normalize(); d.y = pull ? 0.5 : 0.2; d.normalize(); }
    d.applyQuaternion(q.copy(f.quaternion).invert());
    const off = Math.acos(clamp(-d.z, -1, 1)), side = Math.atan2(d.x, d.y);
    // far off: roll the lift onto him and pull; nearly on him: small corrections, wings as they are
    const wantR = off > 0.06 ? clamp(side * 0.5 / late, -1, 1) * Math.min(1, off * 5) : clamp(d.x * 5, -0.3, 0.3);
    const wantP = clamp((0.25 + off * 2.4) * Math.min(1, off * 12) * Math.max(0, Math.cos(side)), 0, pull ? 1 : most) - (off < 0.06 && d.y < 0 ? clamp(-d.y * 4, 0, 0.3) : 0);
    const g = 1 - Math.exp(-dt / late * 2);
    pitch += (wantP - pitch) * g; roll += (wantR - roll) * g;
    inp.pitch = pitch; inp.roll = roll; inp.yaw = 0; inp.brake = 0;
    const tail = c && R < (low ? 5000 : 3000) && c === y.focus, want = tail ? (low ? 225 : 210) + (R - 900) * 0.05 : R > 6000 ? 300 : fast;
    inp.throttle = pull ? 0.2 : clamp(0.7 + (want - (f.airspeed || f.ias)) * 0.02, 0, 1);
  };
}

/** To a heading and a height with an ordinary turn. */
function steer(f, inp, hdg, alt, kt, { bank: most = 55, up = 40 } = {}) {
  const vs = clamp((alt - f.position.y) * 0.12, -up, up), bank = clamp(wrap180(hdg - (f.track ?? f.heading)) * 2, -most, most);
  inp.pitch = clamp((vs - f.verticalSpeed) * 0.03 + (Math.abs(f.roll) > 20 ? 0.22 * (1 / Math.max(0.35, Math.cos(f.roll * DEG)) - 1) : 0), -0.5, 0.9);
  inp.roll = clamp((bank - f.roll) * 0.025, -0.6, 0.6); inp.yaw = 0; inp.brake = 0;
  inp.throttle = clamp(0.5 + (kt - f.airspeed / KT) * 0.02, 0, 1);
}
/** The lesson: straight on until the lock is heard, then a hard turn to one side, level, until it is quiet again. */
function pupil({ late, most }) {
  let t = 0, side = 1, hdg = null;
  return (f, inp, rt) => {
    const me = rt.systems.combat.enc.units[0]; hdg ??= f.heading;
    t = me.held > 0.3 ? t + 1 / 60 : 0;
    if (t < late + 0.5) { if (!t) side = Math.sin(f.position.x) > 0 ? 1 : -1; steer(f, inp, hdg, 5200, 420); return; }
    hdg = f.heading;
    const vs = clamp((5200 - f.position.y) * 0.1, -30, 30) - f.verticalSpeed;
    inp.roll = clamp((side * clamp(78 - vs * 0.6, 60, 88) - f.roll) * 0.02, -0.8, 0.8); inp.pitch = most * 0.95; inp.throttle = 1;
  };
}
/** Beside something much slower: to it, past it, then round it. */
function shadower({ late }) {
  let by = false;
  return (f, inp, rt) => {
    const s = rt.systems.combat.shadow, c = s.unit.craft.pos, R = Math.hypot(c.x - f.position.x, c.z - f.position.z), b = bearing(f.position.x, f.position.z, c.x, c.z);
    if (s.known) by = true;
    const ring = 1300 + late * 600, hdg = by ? b + clamp(90 - (R - ring) * 0.05, 15, 105) : b + (R < 1500 ? 8 : 0);
    steer(f, inp, hdg, Math.max(c.y + (by ? 250 : 60), f.position.y - f.agl + 450), by ? 235 : R > 4000 ? 330 : 240);
  };
}
// the real aircraft in three pairs of hands: s late, most of the stick, m/s he likes to fight at
const HANDS = { yavas: { late: 0.7, most: 0.8, fast: 270 }, orta: { late: 0.45, most: 0.9, fast: 245 }, iyi: { late: 0.25, most: 1, fast: 225 } };
const DAYS = [null, '20261225', '20261226', '20261227', '20261228', '20261229', '20261230', '20261231', '20270101', '20270102'];
const world = trWorld({ fields: ['LTBL'] }), only = process.argv[2], who = process.argv[3], n = Number(process.argv[4]) || 3, all = process.argv.includes('--hepsi');
const PILOT = { 'tr-kilitten-kurtul': pupil, 'tr-alcak-hedef': (h) => dogfighter(h, true), 'tr-iha': shadower };
for (const id of MISSIONS.map((m) => m.id).filter((x) => !only || only === 'all' || x === only)) for (const h of who ? [who] : ['orta']) {
  let won = 0, stars = 0, secs = 0; const why = {};
  for (const day of DAYS.slice(0, n)) {
    const r = (await flyMission(id, { world, day, pilot: (PILOT[id] || dogfighter)(HANDS[h]), secs: 560 })), q = r.result;
    if (q.ok) { won++; stars += q.stars; } else why[q.reason] = (why[q.reason] || 0) + 1;
    secs += q.time;
    if (all) console.log(`   ${day || 'asıl'}: ${q.ok ? `${q.stars}★ ${q.score}` : q.reason} ${Math.round(q.time)} sn · ${r.says.join(' | ')}`);
  }
  check(`${id}, ${h}: flown to its end with the real F-16`, won >= Math.ceil(n / 3), `${won}/${n} won, ${(stars / (won || 1)).toFixed(1)} stars, ${Math.round(secs / n)} s · ${Object.entries(why).map(([k, v]) => `${v}× ${k}`).join(', ')}`);
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
