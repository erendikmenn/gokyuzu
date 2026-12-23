// Air combat of the Türkiye missions (src/missions/systems/combat/): hundreds of engagements against the pilots of each level,
// won by sitting behind the other one. The player is a script with a person's hands: it steers at the pointer, sees things
// late, pulls less than the aircraft can; it shares no code with the pilots it meets. Prints the win rates.
// Then every mission is flown from start to end, on many days, through its own system and objectives.
// Run: node tests/missions-tr-savas.test.mjs [--n 100] [--part tek|cift|gorev]   (the parts do not need each other)
import { Quaternion, Vector3 } from 'three';
import { setContacts, ownContacts, traffic } from '../src/avionics/nav.js';
import { createAir } from '../src/missions/systems/air/index.js';
import { createEncounter, HOLD } from '../src/missions/systems/combat/encounter.js';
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
function person(unit, enc, kind, r) {
  const H = someone(kind, r);
  const d = new Vector3(), past = new Vector3(), G = {}; let tgt = null, t = 0, back = 0, ph = r() * 6, slip = H.slip * r(), lapse = 0;
  return (c, dt) => {
    t += dt;
    if (!tgt || tgt.out) { tgt = null; let best = 1e9; for (const u of enc.units) if (u.side !== unit.side && !u.out && !u.ward) { geometry(c, u.craft, G); const k = G.range + G.off * 40; if (k < best) { best = k; tgt = u; } } if (tgt) past.copy(tgt.craft.pos); }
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
    w.g = H.g; w.kt = G.range < 3000 && G.aspect < 80 ? clamp(tgt.craft.kt + (G.range - 900) * 0.07, 260, 500) : G.range > 15000 ? 560 : H.kt + 20;   // (far away: burner)
  };
}

/** One engagement: `mates` friends and `foes` opponents, meeting at `gap` m. */
export function engage({ seed, hands, level, foes = 1, mates = 0, mate = 'orta', gap = 14000, limit = 240, lives = 1, trace = null }) {
  const r = rng(seed), air = createAir({ groundAt: () => 0 }), out = { won: false, lost: false, t: 0, gmax: 0, turn: 0, low: 1e9, near: 1e9, jump: 0 };
  let caught = 0;
  const enc = createEncounter({ area: { x: 0, z: 0, r: 22000 }, on: { held: (by, who) => { if (who.player) out.lost = who.out; else caught++; }, left: () => caught++ } });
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
export function flyMission({ id, day = null, hands, seed }) {
  const m = buildMission(id, day), st = resolveStart(m.start, ENDS), r = rng(seed), says = [], tones = [];
  const c = new Craft({ id: `oyuncu-${seed}`, type: m.aircraft, x: st.x, y: st.altitude ?? 300, z: st.z, hdg: st.heading / DEG, kt: st.altitude != null ? st.speed / KT : 280 });
  const view = { get position() { return c.pos; }, get velocity() { return c.vel; }, get quaternion() { return c.quat; }, get heading() { return c.hdg; }, get pitch() { return c.pitch; }, get roll() { return c.roll; }, get gForce() { return c.g; }, get mach() { return c.mach; }, get airspeed() { return c.kt * KT; }, onGround: false, crashed: false };
  const env = { ends: ENDS, bridges: {}, score: m.score, sys: {} };
  env.sys.air = createAir({ groundAt: () => 0, flight: () => view, playerType: m.aircraft });
  env.sys.sound = { play: (x) => tones.push(x), loop: (x, k) => { if (k > 0 && tones[tones.length - 1] !== x) tones.push(x); } };
  const sys = env.sys.combat = createCombat({ mission: m, env, say: (t) => says.push(t) });
  const objs = m.objectives.map((d) => createObjective(d, env, TYPES));
  env.sys.air.clear(); sys.reset(st); for (const o of objs) o.start();
  const me = sys.enc.units[0], brain = hands === 'yok' ? idle(me, sys.enc) : person(me, sys.enc, HANDS[hands], r), s = { t: st.altitude != null ? 0 : 35, dt: 1 / 30, onGround: false };
  let cur = 0;
  for (;;) {
    s.t += s.dt; brain(c, s.dt); c.step(s.dt, () => 0);
    env.sys.air.step(s.dt); sys.update(s.dt, s, 'run');
    s.x = c.pos.x; s.y = c.pos.y; s.z = c.pos.z;
    const o = objs[cur]; o.update(s);
    if (o.status === 'done') cur++;
    const over = cur >= objs.length;
    if (over || o.status === 'fail' || s.t > m.limit) {
      const score = !over ? 0 : Math.round(m.score.base + objs.reduce((a, x) => a + x.points, 0) + (m.score.par ? Math.max(0, m.score.par - s.t) * m.score.perSec : 0));
      return { ok: over, why: over ? '' : o.status === 'fail' ? o.failReason : 'süre', t: s.t, score, stars: over ? m.stars.filter((x) => score >= x).length : 0, says, tones, m, sys };
    }
  }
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

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!PART || PART === 'tek') {
    const T = {}, runs = [];
    for (const level of Object.keys(LEVELS)) for (const hands of Object.keys(HANDS)) { const x = T[`${level}/${hands}`] = rate({ level, hands }); runs.push(...x.all); line(`1'e 1  rakip ${level.padEnd(5)} oyuncu ${hands.padEnd(6)}`, x); }
    limits(runs);
    const w = (level, hands) => T[`${level}/${hands}`].won, within = (x, a, b) => x >= a && x <= b, all = (level) => ['acemi', 'normal', 'usta'].map((h) => pct(w(level, h))).join(' ');
    check('an easy opponent: a first-timer wins two of three or more', w('kolay', 'acemi') >= 0.67, all('kolay'));
    check('a good one: a first-timer about half, an ordinary pilot two of three or more, an old hand nearly always', within(w('orta', 'acemi'), 0.33, 0.65) && w('orta', 'normal') >= 0.67 && w('orta', 'usta') >= 0.85, all('orta'));
    check('a very good one: an ordinary pilot about one of three, an old hand more than half, a first-timer hardly ever', within(w('zor', 'normal'), 0.18, 0.5) && w('zor', 'usta') >= 0.55 && w('zor', 'acemi') <= 0.1, all('zor'));
    check('each level is harder than the one before, for everybody', Object.keys(HANDS).every((h) => w('kolay', h) >= w('orta', h) && w('orta', h) >= w('zor', h)));
    check('who flies better wins more, at every level', ['kolay', 'orta', 'zor'].every((l) => w(l, 'usta') >= w(l, 'normal') && w(l, 'normal') >= w(l, 'acemi')));
  }
  if (!PART || PART === 'cift') {
    const T = {}, runs = [];
    for (const level of Object.keys(LEVELS)) for (const hands of ['acemi', 'normal']) { const x = T[`${level}/${hands}`] = rate({ level, hands, foes: 2, mates: 1, lives: 2 }); runs.push(...x.all); line(`2'ye 2 rakip ${level.padEnd(5)} oyuncu ${hands.padEnd(6)}`, x); }
    limits(runs);
    check('two against two, level 1: a first-timer wins two of three', T['kolay/acemi'].won >= 0.67);
  }
  if (!PART || PART === 'gorev') {
    {   // the first frames are drawn behind the loading screen, before the first reset: with the box and the warning there
      const failed = [];
      for (const { id } of MISSIONS) {
        const m = buildMission(id), seen = [], sight = { box: (c, p) => seen.push(p), warn: (t) => seen.push(t), clear() {} }, env = { score: m.score, sys: { air: createAir({ groundAt: () => 0 }) } };
        const sys = createCombat({ mission: m, env, sight, camera: {} }), s = { t: 0, dt: 0 };
        try { for (const phase of ['brief', 'brief', 'run']) sys.update(0, s, phase); sys.control({ flare: true }); sys.reset(resolveStart(m.start, ENDS)); sys.update(0, s, 'brief'); if (seen.some(Boolean)) failed.push(`${id}: ${seen.find(Boolean)}`); } catch (e) { failed.push(`${id}: ${e.message}`); }
      }
      check('a frame before the first reset breaks nothing and shows nothing', !failed.length, failed.join(' · '));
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
    for (const def of MISSIONS.filter((m) => /^tr-(ege|kartal)-/.test(m.id))) {   // (the lesson, the low targets and the unmanned aircraft: missions-tr-savas-ucus.test.mjs)
      const res = {};
      for (const hands of ['acemi', 'normal']) {
        const a = []; for (let i = 0; i < N; i++) a.push(flyMission({ id: def.id, day: i ? dayOf(i) : null, hands, seed: 5000 + i * 11 }));
        const ok = a.filter((x) => x.ok), why = {}; for (const x of a) if (!x.ok) why[x.why] = (why[x.why] || 0) + 1;
        res[hands] = ok.length / N;
        const avg = (k) => ok.reduce((s, x) => s + x[k], 0) / (ok.length || 1);
        console.log(`${def.id.padEnd(16)} ${hands.padEnd(6)} başarı ${pct(res[hands]).padStart(4)}  süre ${avg('t').toFixed(0)} sn  puan ${avg('score').toFixed(0)}  yıldız ${avg('stars').toFixed(1)}  ${Object.entries(why).map(([k, n]) => `${k}: ${n}`).join(' · ')}`);
        for (const x of a) if (x.says.some((t) => /undefined|NaN/.test(t))) check(`${def.id}: its texts are whole`, false, x.says.join(' | '));
        if (hands === 'normal') check(`${def.id}: the warning comes with a new radar`, a.every((x) => x.tones.includes('rwr-new')));
      }
      check(`${def.id}: ${def.level === 1 ? 'two of three first tries succeed' : 'most tries of a practised hand succeed'}`, (def.level === 1 ? res.acemi : res.normal) >= 0.67, JSON.stringify(res));
    }
  }
  if (!PART || PART === 'gorev') {
    for (const id of ['tr-ege-it-dalasi', 'tr-ege-kesif']) {
      const a = []; for (let i = 0; i < N; i++) a.push(flyMission({ id, day: i ? dayOf(i) : null, hands: 'yok', seed: 9000 + i }));
      const why = {}; for (const x of a) why[x.ok ? 'başarı' : x.why] = (why[x.ok ? 'başarı' : x.why] || 0) + 1;
      console.log(`${id}: kimse uçurmazsa  ${Object.entries(why).map(([k, n]) => `${k}: ${n}`).join(' · ')}`);
      check(`${id}: nothing is won by doing nothing`, a.filter((x) => x.ok).length / N < 0.15);
    }
  }
  console.log(bad ? `${bad} FAILED` : 'all passed');
  process.exit(bad ? 1 : 0);
}
