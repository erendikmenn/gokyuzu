// The air combat missions' endings, one by one: how each is lost, what the referee counts for whom, what is said to whom, the points.
// No pilot flies here: the aircraft are put where the rule needs them, step by step (the flights: missions-tr-savas, -ucus).
// Run: node tests/missions-tr-savas-kayip.test.mjs      (seconds)
import { readFileSync } from 'node:fs';
import { Euler, Vector3 } from 'three';
import { createAir } from '../src/missions/systems/air/index.js';
import { Craft } from '../src/missions/systems/air/craft.js';
import { createCombat, objectives as TYPES } from '../src/missions/systems/combat/index.js';
import { createEncounter, SHOT } from '../src/missions/systems/combat/encounter.js';
import { fighter } from '../src/missions/systems/combat/fighters.js';
import { level } from '../src/missions/systems/air/pilots.js';
import { createObjective } from '../src/missions/objectives.js';
import { buildMission, useRunways } from '../src/missions/tr/catalog.js';
import { KT, DEG, dirOf } from '../src/missions/util.js';

useRunways(JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url), 'utf8')));
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  [${detail}]` : ''}`); };
const E = new Euler(0, 0, 0, 'YXZ'), fwd = new Vector3();
/** Level, on a heading. */
function put(c, x, y, z, hdg, kt = 400) { const p = dirOf(hdg); c.pos.set(x, y, z); c.vel.set(p.dx, 0, p.dz).multiplyScalar(kt * KT); c.quat.setFromEuler(E.set(0, -hdg * DEG, 0)); c.hdg = hdg; c.kt = kt; }
/** a sits `m` behind b, on its tail, wings level like b. */
function behind(a, b, m = 700) { fwd.set(0, 0, -1).applyQuaternion(b.quat); put(a, b.pos.x - fwd.x * m, b.pos.y, b.pos.z - fwd.z * m, b.hdg, b.kt); }

/** A mission on a table: its system and its first objective, the aircraft wherever `place` puts them at every step. */
function stage(id, change = null) {
  const m = buildMission(id); if (change) change(m);
  const c = new Craft({ id: `ben-${id}`, type: 'f16', x: 0, y: 5000, z: 0, hdg: 0, kt: 400 }), says = [], warns = [], heard = [], A = m.combat.area;
  const view = { get position() { return c.pos; }, get velocity() { return c.vel; }, get quaternion() { return c.quat; }, get heading() { return c.hdg; }, get pitch() { return 0; }, get roll() { return 0; }, get gForce() { return 1; }, get mach() { return 0.6; }, get airspeed() { return c.kt * KT; }, onGround: false };
  const env = { ends: [], bridges: {}, score: m.score, sys: {} }, q = { fuel: 2500 };
  env.sys.air = createAir({ groundAt: () => 0, flight: () => view, playerType: 'f16' });
  const sight = { box() {}, lane() {}, friend() {}, warn(text) { if (text && warns.at(-1) !== text) warns.push(text); }, clear() {} };
  const sys = env.sys.combat = createCombat({ mission: m, env, say: (t) => says.push(t), sight, fuel: () => q.fuel });
  put(c, A.x, 5000, A.z, 0); env.sys.air.clear(); env.sys.air.step(1e-6); sys.reset({});
  const o = createObjective(m.objectives.find((x) => x.type !== 'altitude'), env, TYPES); o.start(); sys.radio.heard = (ev) => heard.push(ev);
  const T = { m, c, sys, o, env, says, warns, heard, q, A, t: 0, U: sys.enc.units, me: sys.enc.units[0], unit: (k) => sys.enc.units.find((u) => u.id === k) };
  const s = { t: 0, dt: 0.05, onGround: false, x: 0, y: 0, z: 0, px: 0, pz: 0 };
  // everybody far apart, high above the middle, side by side: nobody is behind anybody
  T.apart = () => { T.U.forEach((u, i) => put(u.player ? c : u.craft, A.x + (i - 1) * 6000, u.player ? 5000 : 6500, A.z, 0)); };
  T.run = (secs, place = T.apart) => { const end = T.t + secs; while (T.t < end - 1e-6 && o.status === 'active') { T.t += s.dt; s.t = T.t; place(T); env.sys.air.player.pos.copy(c.pos); env.sys.air.player.vel.copy(c.vel); env.sys.air.player.quat.copy(c.quat); env.sys.air.player.hdg = c.hdg; env.sys.air.player.kt = c.kt; s.x = c.pos.x; s.y = c.pos.y; s.z = c.pos.z; sys.update(s.dt, s, 'run'); o.update(s); } return T; };
  T.lost = () => (o.status === 'fail' ? o.failReason : ''); T.said = (re) => says.filter((x) => re.test(x)).length;
  return T;
}
const DOG = 'tr-ege-it-dalasi', ONE = 'tr-kartal-1e1', TWO = 'tr-kartal-2ye2', LOW = 'tr-alcak-hedef', LESSON = 'tr-kilitten-kurtul', UAV = 'tr-iha', RECCE = 'tr-ege-kesif';

{ // the Aegean: the point in the east, the fuel, the clock, the edge
  const T = stage(DOG).run(5), K = T.m.combat.key; check('nothing is lost while nothing happens', !T.lost());
  T.run(1, () => { T.apart(); put(T.unit('r1').craft, K.x + 4000, 5000, K.z, 90); }); check('four kilometres from the point: a warning, not the end', !T.lost() && T.said(/hassas noktaya 5 km uzakta/) > 0, `${T.lost()} ${T.says}`);
  T.run(1, () => { T.apart(); put(T.unit('r1').craft, K.x + 500, 5000, K.z, 90); }); check('an opponent at the point ends it', T.lost() === 'Rakip hassas noktaya ulaştı', T.lost());
  const F = stage(DOG).run(3); F.q.fuel = 0; F.run(1); check('no fuel ends it', F.lost() === 'Yakıtın bitti', F.lost());
  const W = stage(DOG).run(3); for (const k of ['r1', 'r2']) { const u = W.unit(k); u.will = 0; u.stage = 'waver'; u.spent = true; } W.q.fuel = 0; W.run(3); check('but not when they have all given up', !W.lost(), W.lost());
  const way = (fuel, agl) => { const H = stage(DOG).run(1), h = createObjective({ type: 'home' }, H.env, TYPES); H.sys.clear = true; H.q.fuel = fuel; h.start();
    for (let t = 0; t < 2 && h.status === 'active'; t += 0.05) { H.sys.update(0.05, { t: H.t + t, dt: 0.05 }, 'run'); h.update({ t: H.t + t, x: H.c.pos.x, y: H.c.pos.y, z: H.c.pos.z, agl }); } return `${h.status}${H.lost() || H.sys.lost?.text || ''}`; };
  const dry = way(0, 4000), low = way(0, 60), full = way(900, 4000); check('an empty tank on the way home: won, but who is low over the runway may land', dry === 'done' && low === 'active' && full === 'active', `${dry} ${low} ${full}`);
  const L = stage(DOG), lim = L.m.limit; L.run(lim - 1); check('two minutes before the end he is told', L.said(/^Son iki dakika/) === 1 && !L.lost(), `${L.lost()} ${L.says}`);
  L.run(3); check('they are still there when the time is up: lost', L.lost() === 'Süre doldu: rakipler hâlâ sahada' && Math.abs(L.t - lim) < 1, `${L.lost()} ${L.t}`);
  const S = stage(DOG).run(lim - 5); for (const k of ['r1', 'r2']) { const u = S.unit(k); u.will = 0; u.stage = 'waver'; u.spent = true; }
  S.run(60); check('who is only on his way out does not cost the fight', !S.lost(), S.lost()); S.run(90); check('but not for ever', /^Süre doldu/.test(S.lost()), S.lost());
  const O = stage(DOG).run(2), out = (T) => { T.apart(); put(T.c, T.A.x + T.A.r + 2000, 5000, T.A.z, 90); }; O.run(50, () => out(O)); check('outside: told once, not lost at once', !O.lost() && O.said(/dışındasın|geri dön$/) <= 2 && O.heard.includes('edge'), `${O.lost()} ${O.says}`);
  O.run(15, () => out(O)); check('a minute outside ends it', O.lost() === 'Görev sahasından çıktın', O.lost());
  const X = stage(ONE).run(2); X.run(15, () => out(X)); const x1 = X.lost(); X.run(10, () => out(X)); check('in the exercise after twenty-two seconds', !x1 && X.lost() === 'Görev sahasından çıktın', `${x1} ${X.lost()}`);
}
{ // one is on his way out near the player, the other goes for the point 20 km away: the pointer goes to that one, and he is called as the first was
  const T = stage(DOG), K = T.m.combat.key, a = T.unit('r1'), b = T.unit('r2'), far = () => { T.apart(); put(a.craft, K.x - 34000, 6000, K.z, 0); put(b.craft, K.x - 30000, 5000, K.z, 0); };
  T.run(2, far); check('far from the point nobody is called', !T.said(/hassas/) && !T.heard.includes('key-near'), `${T.says} ${T.heard}`);
  T.run(1, () => { far(); put(a.craft, K.x + K.r + 9000, 5000, K.z, 90); }); check('the first one near the point is called', T.said(/hassas noktaya yaklaşıyor/) + T.heard.filter((e) => e === 'key-near').length > 0, `${T.says} ${T.heard}`);
  const said = () => T.said(/hassas noktaya yaklaşıyor/) + T.heard.filter((e) => e === 'key-near').length, one = said();
  T.run(20, () => { far(); put(a.craft, K.x + K.r + 12000, 5000, K.z, 90); }); check('not again while he stays there', said() === one);
  T.run(1, () => { T.apart(); put(a.craft, K.x + K.r + 12000, 5000, K.z, 90); put(b.craft, K.x + K.r + 9000, 5000, K.z, 90); }); check('the second one is called too', said() > one && !T.said(/5 km uzakta/), `${T.says} ${T.heard}`);
  T.run(3, () => { T.apart(); put(a.craft, K.x + K.r + 12000, 5000, K.z, 90); put(b.craft, K.x + K.r + 4500, 5000, K.z, 90); }); check('and once more 5 km before it', T.said(/hassas noktaya 5 km uzakta/) === 1, `${T.says}`);
  // (one who only fights there is no reason to leave the one in front of the nose)
  a.stage = b.stage = 'fight'; const fights = () => { T.apart(); put(b.craft, K.x + K.r + 7000, 5000, K.z, 90); put(T.c, b.craft.pos.x - 26000, 5000, K.z, 0); put(a.craft, T.c.pos.x, 5000, K.z - 1500, 0); };
  T.run(1, fights); check('two who fight, one of them near the point 26 km away: the pointer stays with the one in front', T.sys.focus === a.craft.pos && !T.lost(), T.lost());
  a.will = 0; a.stage = 'waver'; a.spent = a.came = true; b.stage = 'push';
  T.run(1, () => { T.apart(); put(b.craft, K.x + K.r + 7000, 5000, K.z, 90); put(T.c, b.craft.pos.x - 20000, 5000, K.z, 0); put(a.craft, T.c.pos.x, 5000, K.z - 3000, 0); });
  check('the pointer shows him, not the one on his way out', T.sys.focus === b.craft.pos && !T.lost(), T.lost());
}
{ // "Sağa kırdı" / "Sola kırdı": he goes the way the radio says, with somebody dead astern too
  const wrap = (d) => ((d % 360) + 540) % 360 - 180;
  for (const off of [0, 5, 15]) { let right = 0, wrong = 0;
    for (let k = 0; k < 160; k++) {
      const s = k % 2 ? 1 : -1, a = off * s * DEG, air = createAir({}), enc = createEncounter({ area: { x: 0, z: 0, r: 60000 }, rule: { ...SHOT } });
      const foe = enc.add({ id: 'foe', side: 'red', craft: air.spawn({ id: `f${k}`, type: 'f16', paint: 'tr', x: 0, y: 6000, z: 0, hdg: 0, kt: 360 }) }), me = enc.add({ id: 'me', side: 'tr', craft: air.spawn({ id: `m${k}`, type: 'f16', paint: 'tr', x: Math.sin(a) * 1600, y: 6000, z: Math.cos(a) * 1600, hdg: 0, kt: 360 }) });
      foe.craft.brain = fighter(foe, enc, { level: 'kirmizi' }); me.craft.brain = level({ hdg: -off * s, alt: 6000, kt: 360 }); let said = '', from = 0, at = 0;
      for (let t = 0; t < 8; t += 1 / 60) { air.step(1 / 60); enc.step(1 / 60); if (!said && foe.move) { said = foe.move; from = foe.craft.hdg; at = t; } if (said && (t > at + 2 || foe.move !== said)) break; }
      const d = wrap(foe.craft.hdg - from); if (!/^(sag|sol)$/.test(said) || foe.move !== said || Math.abs(d) < 5) continue; if (Math.sign(d) === (said === 'sag' ? 1 : -1)) right++; else wrong++;
    }
    check(`${off}° off his tail: he breaks the way the radio says`, right > 20 && !wrong, `${right} right, ${wrong} wrong`);
  }
}
{ // one opponent has been driven out: time to turn round before anybody calls him back
  const T = stage(DOG).run(2), r = T.unit('r1'), A = T.A; r.will = 0; r.stage = 'waver'; r.spent = r.came = true;
  T.run(2, () => { T.apart(); put(r.craft, A.x - A.r - 200, 5000, A.z, 270); put(T.c, A.x - A.r + 1500, 5000, A.z, 270); });
  check('he is out', r.out && T.heard.includes('crossed')); T.run(15, () => { T.apart(); put(T.c, A.x - A.r - 800, 5000, A.z, 270); });
  check('nobody calls back who has just seen somebody out', !T.said(/geri dön/) && !T.heard.includes('edge'), `${T.says} ${T.heard}`);
  T.run(20, () => { T.apart(); put(T.c, A.x - A.r - 800, 5000, A.z, 270); }); check('half a minute later they do', T.heard.includes('edge'), `${T.heard}`);
}
{ // the player held: helped once, not twice; the flares; the side of the warning
  const T = stage(DOG).run(2), r = T.unit('r1'), on = () => { T.apart(); behind(r.craft, T.c); }; T.run(1); let was = 0;
  while (!T.sys.saved && T.t < 200) T.run(1, on); check('worn down once: helped out', T.sys.saved && !T.lost() && T.said(/ikinci kez kaptırırsan görev biter/) === 1, `${T.lost()} ${T.says}`); was = T.t;
  T.run(200, on); check('the second time ends it', T.lost() === 'Rakip üstünlüğü aldı' && T.t > was + 8, `${T.lost()} ${T.t - was}`);
  for (const [k, s, text] of [['right', 1, 'Arkanda, sağda: sert dön'], ['left', -1, 'Arkanda, solda: sert dön']]) {
    const W = stage(DOG).run(1); W.run(3, () => { W.apart(); put(W.c, W.A.x, 5000, W.A.z, 0); put(W.unit('r1').craft, W.A.x + s * 250, 5000, W.A.z + 900, 0); }); check(`behind, to the ${k}: that is what he reads`, W.warns.length === 1 && W.warns[0] === text, `${W.warns}`);
  }
  const F = stage(DOG).run(1), f = F.unit('r1'), sit = () => { F.apart(); behind(f.craft, F.c); }; F.run(3, sit); const h0 = F.me.held; F.sys.control({ flare: true }, 0.05); F.run(0.05, sit);
  check('flares: he has to settle behind the player again', h0 > 2.5 && F.me.held < 0.2 && F.said(/^Radar şaşırdı/) === 1, `${h0} ${F.me.held}`); F.sys.control({ flare: false }); F.run(3, sit); F.sys.control({ flare: true }); F.run(0.05, sit); check('and not again at once', F.me.held > 2.5, `${F.me.held}`);
}
{ // the aircraft they came for
  const T = stage(RECCE).run(1), k = T.unit('kesif'), r = T.unit('r1'); T.run(200, () => { T.apart(); behind(r.craft, k.craft); }); check('the reconnaissance aircraft gives up: lost', T.lost() === 'Keşif uçağı rotasını bıraktı', T.lost());
}
{ // the exercise: whose the point is, the end, the clock, extra time
  const T = stage(ONE).run(1), r = T.unit('kirmizi'), free = (u) => { u.free = u.anew = u.pause = 0; if (u.out) T.sys.enc.revive(u); u.free = u.anew = 0; };
  const shot = (X, a, b) => { const n = X.sys.beaten + X.sys.hits; for (let i = 0; i < 200 && X.sys.beaten + X.sys.hits === n && !X.lost() && X.o.status === 'active'; i++) X.run(0.05, () => { X.apart(); behind(a.player ? X.c : a.craft, b.player ? X.c : b.craft, 600); a.free = b.free = a.anew = b.anew = 0; }); };
  const t0 = T.t; shot(T, T.me, r); check('two seconds and a bit behind him with everything right: the player\'s point', T.sys.beaten === 1 && T.sys.own === 1 && T.says.includes('Sayı senin: 1–0') && T.t - t0 > 2 && T.t - t0 < 3, `${T.t - t0} ${T.says}`);
  free(r); shot(T, r, T.me); check('and the red one\'s, just so', T.says.includes('Sayı kırmızının: 1–1'), `${T.says}`);
  shot(T, r, T.me); check('two are not the end', !T.lost() && T.sys.hits === 2); shot(T, r, T.me); check('red has three: lost', T.lost() === 'Kırmızı kuvvet önce 3 sayı aldı', T.lost());
  const M = stage(TWO).run(1), kol = M.unit('kol'), k1 = M.unit('k1'); shot(M, kol, k1); check('his leader\'s point is called his leader\'s', M.says.includes('Sayı liderin: 1–0') && M.sys.own === 0, `${M.says}`);
  const Z = stage(TWO).run(30), z0 = Z.t; shot(Z, Z.unit('kol'), Z.unit('k1')); check('one who keeps away from the fight waits longer for it', Z.t - z0 > 6, `${Z.t - z0}`);
  const C = ONE, clock = stage(C).m.combat.clock, D = stage(C).run(clock + 2); check('even at the end: extra time', !D.lost() && D.said(/^Berabere: sonraki sayı kazanır/) === 1, `${D.lost()} ${D.says}`);
  D.run(60); check('for more than a minute', !D.lost()); D.run(45); check('then it is a draw, which is not enough', D.lost() === 'Süre bitti: berabere', D.lost());
  const V = stage(C).run(clock + 2); shot(V, V.me, V.unit('kirmizi')); check('the next point wins it', V.o.status === 'done', `${V.o.status} ${V.lost()}`);
  const B = stage(C).run(1); shot(B, B.unit('kirmizi'), B.me); B.run(clock); check('behind when the time is up: lost', B.lost() === 'Süre bitti: kırmızı kuvvet önde', B.lost());
}
{ // the lesson, the low fliers, the unmanned aircraft
  const T = stage(LESSON).run(1), r = T.U[1], on = () => { T.apart(); behind(r.craft, T.c); r.free = r.pause = 0; }; T.run(7.5, on); const early = T.said(/hakkın kaldı/); T.run(1.5, on); check('eight seconds in the lock cost one of three', !early && T.said(/^Yakalandın: 2 hakkın kaldı/) === 1, `${early} ${T.says}`);
  T.run(120, on); check('the third time ends the lesson', T.lost() === 'Liderin kilidi kırılmadı', T.lost());
  const H = stage(LOW).run(1); H.unit('h1').craft.brain = { done: true, rest: 0 }; H.run(0.3); check('one of them over the town: lost', H.lost() === 'Hedef şehre ulaştı', H.lost());
  const U = stage(UAV), u = U.U[1]; U.run(5, () => { put(u.craft, U.A.x, 2500, U.A.z, 0, 105); put(U.c, U.A.x + 1500, 2500, U.A.z, 0); }); const far = () => { put(u.craft, U.A.x, 2500, U.A.z, 0, 105); put(U.c, U.A.x + 12000, 2500, U.A.z, 0); };
  U.run(10, far); const u1 = U.lost(); U.run(10, far); check('out of sight for a quarter of a minute: gone', !u1 && U.lost() === 'İHA gözden kayboldu', `${u1} ${U.lost()}`);
}
{ // the points: whoever let them sit behind him has fewer, and whoever left the work to the leader
  const points = (y) => { const env = { score: buildMission(DOG).score, sys: { combat: { enc: { units: [] }, foes: 2, beaten: 2, clear: true, saved: false, saves: 0, share: 0.8, heldTime: 0, lost: null, focus: null, ...y } } }, o = createObjective({ type: 'repel', foes: 2 }, env, TYPES); o.start(); o.update({ t: 1 }); return o.status === 'done' ? o.points : NaN; };
  const best = points({}), sat = points({ heldTime: 20 }), saved = points({ saved: true }), idle = points({ share: 0.1 });
  check('points: 20 s behind him, helped out, or the leader\'s work cost something', best > sat && sat > saved && idle < best - 250, `${best} ${sat} ${saved} ${idle}`);
}
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
