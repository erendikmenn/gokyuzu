// Air combat of the Türkiye missions (src/missions/systems/combat/): hundreds of engagements against the pilots of each level.
// The player is a script with a person's hands: it steers at the pointer, sees things late, pulls less than the aircraft can; it
// shares no code with the pilots it meets. Prints the win rates. (How hard it is with the real F-16: missions-tr-savas-ucus --part zorluk.)
//   kural   the rules by themselves: what a lock does to a will, what the referee counts      tek   one against one, the referee's rule
//   ege     the Aegean dogfight against each level                                             gorev every mission, start to end, on many days
// Run: node tests/missions-tr-savas.test.mjs [--n 100] [--part kural|tek|ege|gorev]   (the parts do not need each other)
import { Quaternion, Vector3 } from 'three';
import { setContacts, ownContacts, traffic } from '../src/avionics/nav.js';
import { createAir } from '../src/missions/systems/air/index.js';
import { createEncounter, HOLD, PRESS, SHOT } from '../src/missions/systems/combat/encounter.js';
import { fighter, LEVELS } from '../src/missions/systems/combat/fighters.js';
import { geometry } from '../src/missions/systems/air/pilots.js';
import { rng, KT, DEG, clamp, dirOf, resolveStart } from '../src/missions/util.js';
import { readFileSync } from 'node:fs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { MISSIONS } from '../src/missions/tr/combat.js';
import { buildMission, useRunways } from '../src/missions/tr/catalog.js';
import { createCombat, objectives as TYPES } from '../src/missions/systems/combat/index.js';
import { createObjective } from '../src/missions/objectives.js';
import { Craft } from '../src/missions/systems/air/craft.js';
import { PAINTS, paintOf } from '../src/missions/systems/air/fleet.js';

const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const N = Number(arg('--n')) || 40, PART = arg('--part');
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  [${detail}]` : ''}`); };
const pct = (v) => `%${Math.round(v * 100)}`;

// ---- a person at the stick ----
export const HANDS = {
  acemi: { late: 1.4, g: 4.7, wander: 11, looks: 3, kt: 420, slip: 14, lapse: 2 },      // first flights: gentle, slow to notice who is behind
  normal: { late: 0.9, g: 5.6, wander: 7, looks: 1.6, kt: 430, slip: 18, lapse: 1.7 },
  usta: { late: 0.4, g: 7.6, wander: 2.5, looks: 0.8, kt: 450, slip: 40, lapse: 0.8 },
};
/** Nobody at the stick: straight on, level, round and round inside the area. */
const idle = (unit, enc) => (c) => { const w = c.want; w.x = null; w.alt = 5000; w.kt = 400; w.g = 2; w.hdg = enc.margin(c) < 8000 ? Math.atan2(enc.area.x - c.pos.x, -(enc.area.z - c.pos.z)) / DEG : w.hdg; };
/** No two people of the same experience fly alike: his own pull, reaction, aim and attention, around those of his kind. */
function someone(H, r) { const k = (x) => 1 + x * (2 * r() - 1); return { ...H, g: H.g * k(0.14), late: H.late * k(0.35), wander: H.wander * k(0.35), slip: H.slip * k(0.35), lapse: H.lapse * k(0.35) }; }
function person(unit, enc, kind, r, pointer = null) {
  const H = someone(kind, r);
  const d = new Vector3(), past = new Vector3(), G = {}; let tgt = null, t = 0, back = 0, look = 0, ph = r() * 6, slip = H.slip * r(), lapse = 0;
  return (c, dt) => {
    t += dt;
    if (!tgt || tgt.out) { tgt = null; let best = 1e9; for (const u of enc.units) if (u.side !== unit.side && !u.out && !u.ward) { geometry(c, u.craft, G); const k = G.range + G.off * 40; if (k < best) { best = k; tgt = u; } } if (tgt) past.copy(tgt.craft.pos); }
    if (pointer && (look -= dt) <= 0) { look = 1.5; const f = pointer(), u = f && enc.units.find((x) => x.craft.pos === f && !x.out); if (u && u !== tgt && unit.holds < 1) { tgt = u; past.copy(u.craft.pos); } }     // (the one the arrow shows)
    const w = c.want; w.hdg = null; w.ab = true;
    if (!tgt) { w.x = null; w.hdg = c.hdg; w.alt = 5000; w.kt = 400; return; }
    back = unit.held > 0.8 ? back + dt : 0;
    past.lerp(tgt.craft.pos, 1 - Math.exp(-dt / (H.late * 0.5)));
    geometry(c, tgt.craft, G);
    if (back > H.looks) d.copy(unit.holder ? unit.holder.craft.pos : past).sub(c.pos).normalize();   // somebody behind: turn into him
    else d.copy(past).sub(c.pos).normalize();
    const e = H.wander * DEG; d.x += e * Math.sin(t * 0.7 + ph); d.y += e * 0.6 * Math.sin(t * 0.9 + ph); d.z += e * Math.cos(t * 0.6 + ph);
    if (c.kt < 280) d.y -= 0.25;
    if ((slip -= dt) <= 0) { lapse = H.lapse * (0.6 + 0.8 * r()); slip = H.slip * (0.6 + 0.8 * r()) + lapse; }
    if (lapse > 0) { lapse -= dt; d.copy(c.vel).normalize(); d.y = clamp(d.y, -0.1, 0.1); }   // the stick let go: looking for him, looking at the instruments
    w.x = c.pos.x + d.x * 3000; w.y = Math.max(1200, c.pos.y + d.y * 3000); w.z = c.pos.z + d.z * 3000;
    w.g = H.g; w.kt = G.range < 3000 && G.aspect < 80 ? clamp(tgt.craft.kt + (G.range - 900) * 0.07, 260, 500) : G.range > 6000 ? 560 : H.kt + 20;   // (far away: burner)
  };
}

/** One engagement: `mates` friends and `foes` opponents, meeting at `gap` m. */
export function engage({ seed, hands, level, foes = 1, mates = 0, mate = 'orta', gap = 14000, limit = 240, lives = 1, rule = HOLD, trace = null }) {
  const r = rng(seed), air = createAir({ groundAt: () => 0 }), out = { won: false, lost: false, t: 0, gmax: 0, turn: 0, low: 1e9, near: 1e9, jump: 0 };
  let caught = 0;
  const enc = createEncounter({ area: { x: 0, z: 0, r: 22000 }, rule, on: { held: (by, who) => { if (who.player) out.lost = who.out; else caught++; }, left: () => caught++ } });
  const at = (side, i, n) => { const a = (r() - 0.5) * 50, h = side ? 180 + a : a, p = dirOf(h); const off = (i - (n - 1) / 2) * 1800; return { x: -p.dx * gap / 2 + off * -p.dz, z: -p.dz * gap / 2 + off * p.dx, y: 4500 + r() * 1500, hdg: (h + (r() - 0.5) * 30 + 360) % 360, kt: 420 }; };
  const me = air.spawn({ id: `ben-${seed}`, type: 'f16', ...at(0, 0, 1 + mates) }), P = enc.add({ id: 'player', side: 'tr', craft: me, player: true, lives });
  me.brain = person(P, enc, HANDS[hands], r);
  for (let i = 0; i < mates; i++) { const c = air.spawn({ id: `kol-${seed}`, type: 'f16', ...at(0, i + 1, 1 + mates) }); c.brain = fighter(enc.add({ id: 'kol', side: 'tr', craft: c }), enc, { level: mate }); }
  for (let i = 0; i < foes; i++) { const c = air.spawn({ id: `r${i}-${seed}`, type: 'f16', ...at(1, i, foes) }); c.brain = fighter(enc.add({ id: `r${i}`, side: 'gr', craft: c }), enc, { level }); }
  const dt = 1 / 30, v0 = new Vector3();
  while (out.t < limit) {
    out.t += dt;
    for (const c of air.crafts) c.data.v = (c.data.v || new Vector3()).copy(c.vel);
    air.step(dt); enc.step(dt);
    for (const u of enc.units) {
      const c = u.craft; if (u.player) continue;
      out.gmax = Math.max(out.gmax, c.g); if (!u.out) out.low = Math.min(out.low, c.pos.y);
      v0.copy(c.vel).sub(c.data.v); out.jump = Math.max(out.jump, v0.length() / dt / 9.80665);
      out.turn = Math.max(out.turn, c.vel.angleTo(c.data.v) / DEG / dt);
      for (const x of enc.units) if (x !== u && !x.out && !u.out) out.near = Math.min(out.near, x.craft.pos.distanceTo(c.pos));
    }
    if (trace) trace(out.t, enc);
    if (out.lost) break;
    if (!enc.alive('gr')) { out.won = true; break; }
  }
  return out;
}

/** A mission from its start to its end: its own system and objectives, the player's aircraft flown by `person`. */
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url), 'utf8')), ENDS = runwayEnds(RUNWAYS);
useRunways(RUNWAYS);
const dayOf = (i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, '');
export function flyMission({ id, day = null, hands, seed, level = null, trace = false }) {
  const def = MISSIONS.find((x) => x.id === id), was = [def.params.level, def.daily];
  if (level) { def.params.level = level; def.daily = (r) => ({ ...was[1](r), level }); }
  const m = buildMission(id, day); [def.params.level, def.daily] = was;
  const st = resolveStart(m.start, ENDS), r = rng(seed), says = [], tones = [];
  const c = new Craft({ id: `oyuncu-${seed}`, type: m.aircraft, x: st.x, y: st.altitude ?? 300, z: st.z, hdg: st.heading / DEG, kt: st.altitude != null ? st.speed / KT : 280 });
  const view = { get position() { return c.pos; }, get velocity() { return c.vel; }, get quaternion() { return c.quat; }, get heading() { return c.hdg; }, get pitch() { return c.pitch; }, get roll() { return c.roll; }, get gForce() { return c.g; }, get mach() { return c.mach; }, get airspeed() { return c.kt * KT; }, onGround: false, crashed: false };
  const env = { ends: ENDS, bridges: {}, score: m.score, sys: {} };
  env.sys.air = createAir({ groundAt: () => 0, flight: () => view, playerType: m.aircraft });
  env.sys.sound = { play: (x) => tones.push(x), loop: (x, k) => { if (k > 0 && tones[tones.length - 1] !== x) tones.push(x); } };
  const sys = env.sys.combat = createCombat({ mission: m, env, say: (t) => says.push(t) });
  const objs = m.objectives.map((d) => createObjective(d, env, TYPES));
  env.sys.air.clear(); sys.reset(st); for (const o of objs) o.start();
  const me = sys.enc.units[0], brain = hands === 'yok' ? idle(me, sys.enc) : person(me, sys.enc, HANDS[hands], r, () => sys.focus), s = { t: st.altitude != null ? 0 : 35, dt: 1 / 30, onGround: false };
  const heard = [], track = watcher(sys, c); sys.radio.heard = (ev, d) => { heard.push([ev, s.t]); track.radio(ev, d); };
  let cur = 0;
  for (;;) {
    s.t += s.dt; brain(c, s.dt);
    if (objs[cur].def.type === 'home') { const g = objs[cur].target, w = c.want; w.x = w.y = w.z = null; w.hdg = Math.atan2(g.x - c.pos.x, -(g.z - c.pos.z)) / DEG; w.alt = g.y; w.kt = 430; }
    c.step(s.dt, () => 0);
    env.sys.air.step(s.dt); sys.update(s.dt, s, 'run'); track.step(s.dt, s.t);
    s.x = c.pos.x; s.y = c.pos.y; s.z = c.pos.z;
    s.px = s.x; s.pz = s.z;
    const o = objs[cur]; o.update(s);
    if (trace && Math.floor(s.t / 10) !== Math.floor((s.t - s.dt) / 10)) console.log(`${s.t.toFixed(0).padStart(4)} ${o.def.type} ben ${me.will.toFixed(0)} tut ${me.holds.toFixed(1)} ark ${me.held.toFixed(1)} | ` + sys.enc.units.slice(1).map((u) => `${u.id} ${u.aim ? '>' + u.aim.id : ''} ${u.holds.toFixed(0)} ${u.will.toFixed(0)} ${u.out ? 'DIŞ' : u.stage}/${u.craft.brain.mode || ''}/${u.move} ${(u.craft.pos.distanceTo(c.pos) / 1000).toFixed(1)}km k${(sys.enc.margin(u.craft) / 1000).toFixed(0)} ${u.craft.kt.toFixed(0)}kt ${(u.craft.pos.y / 1000).toFixed(1)} y${u.fuel === Infinity ? '' : u.fuel.toFixed(0)}`).join(' | '));
    if (o.status === 'done') cur++;
    const over = cur >= objs.length;
    if (over || o.status === 'fail' || s.t > m.limit) {
      const score = !over ? 0 : Math.round(m.score.base + objs.reduce((a, x) => a + x.points, 0) + (m.score.par ? Math.max(0, m.score.par - s.t) * m.score.perSec : 0));
      return { ok: over, why: over ? '' : o.status === 'fail' ? o.failReason : 'süre', t: s.t, score, stars: over ? m.stars.filter((x) => score >= x).length : 0, says, tones, m, sys, heard, track };
    }
  }
}

/** What must hold in every flight: the aircraft's limits, nobody into the sea or into anybody, nobody long in one direction while he
 *  is followed, two returns at most, and a warning about somebody behind is true. */
function watcher(sys, me) {
  const w = { gmax: 0, low: 1e9, near: 1e9, nose: 1e9, straight: 0, backs: 0, false6: 0, six: 0, lastOut: 0, clearAt: 0, fuel: 1e9 }, S = new Map(), G = {};
  w.step = (dt, t) => {
    const U = sys.enc.units;
    for (let i = 1; i < U.length; i++) {
      const u = U[i], c = u.craft; if (u.low || u.idle || !c.alive) continue;
      w.gmax = Math.max(w.gmax, c.g); if (Number.isFinite(u.fuel)) w.fuel = Math.min(w.fuel, u.fuel); w.backs = Math.max(w.backs, u.backs);
      if (u.out) { S.delete(u); if (u.side !== 'tr') { if (!u.t0) { u.t0 = t; w.lastOut = t; } } continue; }
      if (!u.ward) w.low = Math.min(w.low, c.pos.y);
      for (const x of U) if (x !== u && !x.out) { const d = x.craft.pos.distanceTo(c.pos); if (x.player) w.nose = Math.min(w.nose, d); else w.near = Math.min(w.near, d); }
      if (sys.press && u.side !== 'tr' && !sys.clear) {      // (12° is a straight line for him who is behind)
        let q = S.get(u); if (!q) S.set(u, q = { v: c.vel.clone(), t: 0 });
        if (u.followed && c.vel.angleTo(q.v) < 12 * DEG) q.t += dt; else { q.v.copy(c.vel); q.t = 0; }
        if (q.t > w.straight) { w.straight = q.t; w.where = `${u.id} ${u.stage} ${c.brain.mode} ${t.toFixed(0)}`; }
      }
    }
    if (sys.clear && !w.clearAt) w.clearAt = t;
  };
  w.radio = (ev) => { if (ev !== 'check-six') return; w.six++; if (!sys.enc.units.some((u) => u.side !== 'tr' && !u.out && geometry(me, u.craft, G) && G.off > 90 && G.range < 3700)) w.false6++; };
  return w;
}

const rate = (o) => { const a = []; for (let i = 0; i < N; i++) a.push(engage({ ...o, seed: 1000 + i * 7 })); const won = a.filter((x) => x.won); return { won: won.length / N, lost: a.filter((x) => x.lost).length / N, t: won.reduce((s, x) => s + x.t, 0) / (won.length || 1), all: a }; };
const line = (name, x) => console.log(`${name} kazandı ${pct(x.won).padStart(4)}  kaybetti ${pct(x.lost).padStart(4)}  süre ${x.won ? `${x.t.toFixed(0)} sn` : '-'}`);
/** What nobody may do, whatever his level: the aircraft's limits, the ground, each other. */
function limits(runs) {
  const max = (k) => Math.max(...runs.map((x) => x[k])), min = (k) => Math.min(...runs.map((x) => x[k]));
  console.log(`en çok ${max('gmax').toFixed(1)} g · en hızlı dönüş ${max('turn').toFixed(1)}°/sn · en alçak ${min('low').toFixed(0)} m · en yakın ${min('near').toFixed(0)} m`);
  check('no pilot pulls more than the aircraft can', max('gmax') <= 9 && max('turn') < 26, `${max('gmax')} g, ${max('turn')}`);
  check('nobody flies into the ground', min('low') > 300, `${min('low')} m`);
  check('nobody flies into anybody', min('near') > 15, `${min('near')} m`);
}
/** The Aegean flights: what the watcher saw, and what was said on the radio. */
function flights(a) {
  const max = (k) => Math.max(...a.map((x) => x.track[k])), min = (k) => Math.min(...a.map((x) => x.track[k])), sum = (k) => a.reduce((n, x) => n + x.track[k], 0), won = a.filter((x) => x.ok);
  console.log(`${a.length} uçuş: en çok ${max('gmax').toFixed(1)} g · en alçak ${min('low').toFixed(0)} m · en yakın ${min('near').toFixed(0)} m · en uzun düz kaçış ${max('straight').toFixed(0)} sn (${a.find((x) => x.track.straight === max('straight')).track.where}) · en çok ${max('backs')} geri dönüş · "arkanda" ${sum('six')} kez, ${sum('false6')} yanlış`);
  check('nobody pulls more than the aircraft can, nor flies into the sea or into anybody', max('gmax') <= 9 && min('low') > 300 && min('near') > 12 && min('nose') > 3, `${max('gmax')} ${min('low')} ${min('near')} ${min('nose')}`);
  check('nobody runs in a straight line for forty seconds; nobody comes back a third time; nobody flies without fuel', max('straight') < 40 && max('backs') <= 2 && min('fuel') > 0, `${max('straight')} ${max('backs')} ${min('fuel')}`);
  check('"behind you" is said when somebody is there', sum('six') > 0 && sum('false6') === 0, `${sum('false6')} of ${sum('six')}`);
  const need = (x) => (x.m.id === 'tr-ege-kesif' ? ['contact', 'home'] : ['contact', 'turning', 'crossed', 'recall', 'home']), order = (x) => { let i = -1; return need(x).every((e) => { const k = x.heard.findIndex(([ev], n) => n > i && ev === e); if (k < 0) return false; i = k; return true; }); };
  const wrong = won.filter((x) => !order(x)); check('the radio tells the fight in its order', !wrong.length, wrong.slice(0, 2).map((x) => `${x.m.id}: ${x.heard.map(([e]) => e)}`).join(' · '));
  check('the ground calls them home when the area has been empty for twenty seconds', won.every((x) => x.m.id === 'tr-ege-kesif' || (x.track.clearAt - x.track.lastOut > 19 && x.track.clearAt - x.track.lastOut < 22)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const REAL = ['kolay', 'orta', 'zor'], RED = ['acemi', 'kirmizi', 'zor'], KINDS = Object.keys(HANDS);
  if (!PART || PART === 'kural') {
    const c = (id, z, x = 0) => ({ id, alive: true, pos: new Vector3(x, 3000, z), vel: new Vector3(0, 0, -200), quat: new Quaternion(), throttle: 0.5, burner: 0 });
    const pair = (rule, gap = 800, o = {}) => { const calls = [], on = {}; for (const k of ['held', 'left', 'back', 'waver', 'beaten']) on[k] = (u) => calls.push(k); const e = createEncounter({ area: { x: 0, z: 0, r: 20000 }, rule, on }), me = e.add({ id: 'player', side: 'tr', craft: c('a', 0), player: true }), he = e.add({ id: 'r', side: 'gr', craft: c('b', -gap), ...o }); return { e, me, he, calls, run: (s) => { for (let i = 0; i < s * 20; i++) e.step(0.05); } }; };
    {
      const p = pair(PRESS); p.run(1.9); const none = p.he.will; p.run(3.1); const one = 100 - p.he.will;
      check('under two seconds nothing happens to him; one lock of five seconds takes about a fifth', none === 100 && one > 15 && one < 28, `${none} ${one.toFixed(1)}`);
      p.he.craft.pos.x = 9000; p.run(2.5); const low = p.he.will; p.run(12); check('left alone it slowly comes back', low < 85 && p.he.will > low + 8 && p.he.will <= 100, `${low} → ${p.he.will}`);
      const far = pair(PRESS, 2700); far.run(5); check('the farther behind, the less it tells on him', 100 - far.he.will < one * 0.6 && far.he.will < 100, `${100 - far.he.will}`);
    }
    {
      const p = pair(PRESS); let n = 0, spent = false;
      for (let i = 0; i < 3; i++) { p.he.craft.pos.x = 0; let t = 0; while (p.he.stage !== 'waver' && t < 60) { p.run(0.5); t += 0.5; } p.he.craft.pos.x = 9000; p.run(14); if (p.he.stage === 'fight') n++; else spent = p.he.spent; }
      check('let go he is back, twice at most', n === 2 && spent && p.calls.filter((x) => x === 'back').length === 2 && p.calls.filter((x) => x === 'waver').length === 3, `${n} ${p.calls}`);
      p.he.craft.pos.z = -21000; p.run(0.2); check('over the line he is gone', p.he.out && p.calls.at(-1) === 'left', `${p.calls}`);
      const f = pair(PRESS, 800, { fuel: PRESS.bingo + 5 }); f.he.craft.pos.x = 9000; f.he.craft.burner = 1; f.run(4); const stays = f.he.stage !== 'waver', low = f.he.will; f.run(12); f.he.craft.pos.x = 0; const kept = f.he.will <= low; f.run(40); check('short of fuel he stays, gathers no new will, and does not come back once he has turned', stays && kept && f.he.stage === 'waver' && f.he.spent, `${stays} ${low} ${f.he.will} ${f.he.stage}`);
      const w = pair(PRESS); w.he.side = 'tr'; w.me.side = 'gr'; w.me.player = false; w.he.ward = true; w.run(20); check('the aircraft he looks after gives up its route when its will is gone', w.calls.includes('beaten') && !w.he.out);
    }
    {
      const p = pair(SHOT); p.run(SHOT.aim + 0.3); const got = p.calls.length; const q = pair(SHOT); q.he.craft.quat.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2); q.run(20); const f = pair(SHOT, 1400); f.run(20); const o = pair(SHOT); o.he.craft.pos.x = 140; o.run(20);
      check('the referee counts near, on the nose and in the other one\'s plane of turn, all at once', got === 1 && !q.calls.length && !f.calls.length && !o.calls.length, `${got} ${q.calls.length} ${f.calls.length} ${o.calls.length}`);
    }
  }
  if (!PART || PART === 'tek') {
    const T = {}, runs = [];
    for (const level of RED) for (const hands of KINDS) { const x = T[`${level}/${hands}`] = rate({ level, hands, rule: SHOT }); runs.push(...x.all); line(`1'e 1  rakip ${level.padEnd(7)} oyuncu ${hands.padEnd(6)}`, x); }
    limits(runs);
    const w = (level, hands) => T[`${level}/${hands}`].won;
    check('an easy opponent is beaten more often than he wins, by everybody', KINDS.every((h) => w('acemi', h) > T[`acemi/${h}`].lost));
    check('each level is harder than the one before, for everybody', KINDS.every((h) => w('acemi', h) >= w('kirmizi', h) && w('kirmizi', h) >= w('zor', h) - 0.05), JSON.stringify(KINDS.map((h) => RED.map((l) => w(l, h)))));
    check('who flies better wins more, at every level', RED.every((l) => w(l, 'usta') >= w(l, 'normal') - 0.05 && w(l, 'normal') >= w(l, 'acemi') - 0.05));
  }
  if (!PART || PART === 'ege') {
    const T = {}, all = [];
    for (const level of REAL) for (const hands of KINDS) {
      const a = []; for (let i = 0; i < N; i++) a.push(flyMission({ id: 'tr-ege-it-dalasi', level, day: i ? dayOf(i) : null, hands, seed: 5000 + i * 11 }));
      const ok = a.filter((x) => x.ok), why = {}; for (const x of a) if (!x.ok) why[x.why] = (why[x.why] || 0) + 1; all.push(...a); T[`${level}/${hands}`] = ok.length / N;
      const ts = ok.map((x) => x.t).sort((p, q) => p - q);
      console.log(`Ege, rakip ${level.padEnd(5)} oyuncu ${hands.padEnd(6)} başarı ${pct(ok.length / N).padStart(4)}  süre ${ts.length ? `${ts[0].toFixed(0)}–${ts[ts.length >> 1].toFixed(0)}–${ts.at(-1).toFixed(0)} sn` : '-'}  ${Object.entries(why).map(([k, n]) => `${k}: ${n}`).join(' · ')}`);
    }
    flights(all);
    const w = (l, h) => T[`${l}/${h}`];
    check('each level is harder than the one before, for everybody', KINDS.every((h) => w('kolay', h) >= w('orta', h) - 0.05 && w('orta', h) >= w('zor', h) - 0.05));
    check('who flies better wins more, at every level', REAL.every((l) => w(l, 'usta') >= w(l, 'normal') - 0.05 && w(l, 'normal') >= w(l, 'acemi') - 0.05));
    check('a fight takes its time: none is over in three minutes', all.every((x) => !x.ok || x.t > 180), `${Math.min(...all.filter((x) => x.ok).map((x) => x.t))}`);
  }
  if (!PART || PART === 'gorev') {
    {   // the first frames are drawn behind the loading screen, before the first reset: with the box and the warning there
      const failed = [];
      for (const { id } of MISSIONS) {
        const m = buildMission(id), seen = [], sight = { box: (c, p) => seen.push(p), warn: (t) => seen.push(t), lane() {}, friend: (c, p) => { if (p) seen.push(p); }, clear() {} }, env = { score: m.score, sys: { air: createAir({ groundAt: () => 0 }) } };
        const sys = createCombat({ mission: m, env, sight, camera: {} }), s = { t: 0, dt: 0 };
        try { for (const phase of ['brief', 'brief', 'run']) sys.update(0, s, phase); sys.control({ flare: true }); sys.reset(resolveStart(m.start, ENDS)); sys.update(0, s, 'brief'); if (seen.some(Boolean)) failed.push(`${id}: ${seen.find(Boolean)}`); } catch (e) { failed.push(`${id}: ${e.message}`); }
      }
      check('a frame before the first reset breaks nothing and shows nothing', !failed.length, failed.join(' · '));
    }
    {   // the way home: a gate ahead, one more for who flew past it, the base; it always ends, and begins anew
      const m = buildMission('tr-ege-it-dalasi'), h = m.combat.home, A = m.combat.area, fly = (side, stop = 0) => {
        const p = { pos: new Vector3(A.x - 15000, 5000, A.z) }, D = Math.hypot(h.x - p.pos.x, h.z - p.pos.z), ux = (h.x - p.pos.x) / D, uz = (h.z - p.pos.z) / D, o = fly.o, s = { t: 500, x: p.pos.x, y: 5000, z: p.pos.z }, seen = new Set();
        env.sys.air.player = p; o.start(); void o.gates; const first = Math.hypot(o.gate.x - s.x, o.gate.z - s.z), aim0 = o.target === o.gate; let had = 0;
        for (let i = 0; i < 1200 * 20 && o.status === 'active'; i++) { s.t += 0.05; const k = stop && Math.hypot(s.x - A.x + 15000, s.z - A.z) > stop ? 0 : 1; if (i > 200 && o.placed > had) { had = o.placed; s.x -= uz * side; s.z += ux * side; } s.x += ux * 205 * 0.05 * k; s.z += uz * 205 * 0.05 * k; p.pos.set(s.x, s.y, s.z); seen.add(o.target === h ? 'üs' : `kapı ${Math.round(Math.hypot(o.gate.x - h.x, o.gate.z - h.z) / 1000)}`); o.update(s); }
        return { first, aim0, t: s.t - 500, ok: o.status === 'done', seen: [...seen] };
      }, env = { score: m.score, sys: { air: {}, combat: { home: h } } }; fly.o = createObjective(m.objectives.at(-1), env, TYPES);
      const circle = () => {      // too fast to turn into the gate: round and round it
        const o = fly.o, p = { pos: new Vector3(A.x - 15000, 5000, A.z) }, s = { t: 0, x: p.pos.x, y: 5000, z: p.pos.z }, V = 257, R = 3900; env.sys.air.player = p; o.start(); void o.gates;
        const g = o.gate, cx = g.x - g.nx * 2500, cz = g.z - g.nz * 2500;      // (never far enough beyond it to have passed it)
        for (; s.t < 300 && o.target === g && o.placed < 2; s.t += 0.05) { const a = s.t * V / R; s.x = cx + Math.cos(a) * R; s.z = cz + Math.sin(a) * R; o.update(s); }
        return s.t;
      };
      const on = fly(0), by = fly(1500), slow = fly(1500, 30000), again = fly(0);
      check('the way home: through the gate, or past it to the next, three in all, and over the base, or in its own time; it never fails', on.ok && on.t < 60 && on.first < 8500 && by.ok && by.seen.length === 4 && by.seen[3] === 'üs' && slow.ok && slow.t < 895 && again.ok && again.aim0 && again.t === on.t, JSON.stringify([on, by, slow, again]));
      const c = circle(); check('nobody circles round a gate he cannot turn into: he is given the next one', c < 120, `${c.toFixed(0)} sn`);
    }
    {   // a salvo of flares gives two seconds and breaks nothing
      const c = (id, z) => ({ id, alive: true, pos: new Vector3(0, 3000, z), vel: new Vector3(0, 0, -200), quat: new Quaternion() }), e = createEncounter();
      const me = e.add({ id: 'player', side: 'tr', craft: c('a', 0), player: true }), he = e.add({ id: 'r', side: 'gr', craft: c('b', 900) });
      he.on[me.index] = 4; e.ease(me, 2); const once = he.on[me.index]; e.ease(me, 2); e.ease(me, 2);
      check('flares take two seconds off a lock and never break it', once === 2 && he.on[me.index] === 0.5, `${once} ${he.on[me.index]}`);
      const f = createEncounter({ area: { x: 0, z: 0, r: 5000 } }), you = f.add({ id: 'player', side: 'tr', craft: c('p', 60000), player: true }), it = f.add({ id: 'r', side: 'gr', craft: c('q', 0) });
      f.step(0.1); it.craft.pos.z = 6000; for (let i = 0; i < 600; i++) f.step(0.1); const early = it.out;
      you.craft.pos.z = 0; f.step(0.1); for (let i = 0; i < 80; i++) f.step(0.1);
      check('an opponent outside the area is gone only once the player has been in it', !early && it.out);
      const h = createEncounter(), I = h.add({ id: 'player', side: 'tr', craft: c('p', 900), player: true }), B = h.add({ id: 'r', side: 'red', craft: c('q', 0) }); h.retire(B); h.revive(B);
      let t = 0; while (!B.held && t < 60) { h.step(0.1); t += 0.1; } const wait = t;
      B.held = 0; I.on.fill(0); h.revive(B); I.craft.pos.x = 9000; t = 0; while (B.free > 0 && t < 60) { h.step(0.1); t += 0.1; }
      check('one who came back is not held by somebody who waited behind him', wait > 24 && wait < 33 && t < 7, `${wait.toFixed(1)} ${t.toFixed(1)}`);
      setContacts([]); const own = ownContacts() && traffic(0).length === 0; setContacts(null);
      check('a mission with nobody left in the air has an empty receiver, free flight its made-up traffic', own && !ownContacts() && traffic(0).length > 0);
    }
    // whose marks: every aircraft of every mission on every day of a year, and everything the loading screen prepares
    const wrong = new Set(), days = [null, ...Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, ''))];
    const FLAG = { tr: 'tr', red: 'tr', gr: 'gr' };      // (the exercise's red side is Turkish too)
    for (const def of MISSIONS) for (const day of days) {
      const m = buildMission(def.id, day), room = {}, say = (t) => wrong.add(`${def.id}: ${t}`);
      for (const f of m.fleet) room[`${f.type} ${paintOf(f.type, f.paint)}`] = f.n;
      for (const u of m.combat.units) {
        const type = u.type || 'f16', paint = paintOf(type, u.paint), nation = PAINTS[type][paint].nation;
        if (type === 'f16' || type === 'f4' ? nation !== FLAG[u.side] : nation !== '') say(`${u.id} of side ${u.side} in ${type} ${paint}`);
        if (!(room[`${type} ${paint}`]-- > 0)) say(`${type} ${paint} is not prepared`);
      }
      if (m.combat.units.length > 4) say(`${m.combat.units.length} other aircraft`);
      const greek = m.combat.units.some((u) => u.side === 'gr');
      if (greek !== def.id.startsWith('tr-ege-')) say('Greek aircraft belong over the Aegean only');
    }
    check('Greek aircraft carry Greek marks, Turkish ones Turkish marks, the rest none; all are prepared, four at most, on every day of a year', wrong.size === 0, [...wrong].join(' · '));
    const flown = [];
    for (const def of MISSIONS.filter((m) => /^tr-(ege|kartal)-/.test(m.id))) {   // (the lesson, the low targets and the unmanned aircraft: missions-tr-savas-ucus.test.mjs)
      const res = {};
      for (const hands of ['acemi', 'normal']) {
        const a = []; for (let i = 0; i < N; i++) a.push(flyMission({ id: def.id, day: i ? dayOf(i) : null, hands, seed: 5000 + i * 11 }));
        const ok = a.filter((x) => x.ok), why = {}; for (const x of a) if (!x.ok) why[x.why] = (why[x.why] || 0) + 1;
        res[hands] = ok.length / N; if (def.id.startsWith('tr-ege-')) flown.push(...a);
        const avg = (k) => ok.reduce((s, x) => s + x[k], 0) / (ok.length || 1);
        console.log(`${def.id.padEnd(16)} ${hands.padEnd(6)} başarı ${pct(res[hands]).padStart(4)}  süre ${avg('t').toFixed(0)} sn  puan ${avg('score').toFixed(0)}  yıldız ${avg('stars').toFixed(1)}  ${Object.entries(why).map(([k, n]) => `${k}: ${n}`).join(' · ')}`);
        for (const x of a) if (x.says.some((t) => /undefined|NaN/.test(t))) check(`${def.id}: its texts are whole`, false, x.says.join(' | '));
        if (hands === 'normal') check(`${def.id}: the warning comes with a new radar`, a.every((x) => x.tones.includes('rwr-new')));
      }
      check(`${def.id}: ${def.level === 1 ? 'more than half of the first tries succeed' : 'an ordinary pilot wins it about every second time, or oftener'}`, def.level === 1 ? res.acemi >= 0.5 : res.normal >= 0.4, JSON.stringify(res));
    }
    flights(flown);
  }
  if (!PART || PART === 'gorev') {
    for (const id of ['tr-ege-onleme', 'tr-ege-it-dalasi', 'tr-ege-kesif']) {
      const a = []; for (let i = 0; i < N; i++) a.push(flyMission({ id, day: i ? dayOf(i) : null, hands: 'yok', seed: 9000 + i }));
      const why = {}; for (const x of a) why[x.ok ? 'başarı' : x.why] = (why[x.ok ? 'başarı' : x.why] || 0) + 1;
      console.log(`${id}: kimse uçurmazsa  ${Object.entries(why).map(([k, n]) => `${k}: ${n}`).join(' · ')}`);
      check(`${id}: nothing is won by doing nothing`, a.filter((x) => x.ok).length / N < 0.15);
    }
  }
  console.log(bad ? `${bad} FAILED` : 'all passed');
  process.exit(bad ? 1 : 0);
}
