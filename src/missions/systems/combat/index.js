// Air combat of the Türkiye missions, won without a shot (interface: src/missions/systems/index.js): who sits behind whom
// (encounter.js), the pilots (fighters.js), the target box and the warning (sight.js), the contacts on the cockpit's displays.
//
//   mission.combat = { area: { x, z, r }, lives, units: [{ id, side: 'tr' | 'gr' | 'red', type, paint, x, y, z, hdg, kt,
//                      level?, prey?, wing?, lead?, ward?, route?, lives?, low?, drift?, safe? }], first?, regen?, clock?, steps?,
//                      shots?: true, press?: true, key?: { x, z, r }, home?: { x, z, y }, exit?: { x, z }, rule? }
//     shots: true  the exercise's referee counts (encounter.js 'shot')
//     press: true  over the Aegean (encounter.js 'press'): the opponents make for `key`; worn down they go back over the line
//                  towards `exit`; all of them out for 20 s, and it is home to `home`
//     lead: true   the flight's leader, whom the player follows: he goes in first, takes one opponent, warns, needs help, helps once
//     wing: true   the player's wingman: overhead until he is up, beside him until an opponent is near
//     ward: true   the aircraft the player looks after; route [{ x, z }] is what it flies
//     low: true    a low flier along its route to a town: caught like everybody, lost when it gets there
//     drift: { alt, run, sink }   an unmanned aircraft nobody steers, down at its route's end
//     first: n     rounds: whoever is caught flies to `regen` { x, z, r } and is back; the first side with n has won, or the
//                  one that leads after `clock` s
//     steps: [{ level, tail }, …]   the teacher's, from one shaken lock to the next
//   objectives: aims.js
import { clamp, wrap180, bearing, KT } from '../../util.js';
import { objectives, objectiveMax } from './aims.js';
import { fighter } from './fighters.js';
import { lowFlier, drifter } from './targets.js';
import { createEncounter, HOLD, PRESS, SHOT } from './encounter.js';
import { geometry, route, wing, circle, slotOf } from '../air/pilots.js';
import { setContacts } from '../../../avionics/nav.js';
import { createSight } from './sight.js';
import { createRepel } from './repel.js';
import { createRadio } from './radio.js';
import { createMate } from './mate.js';
import { $t } from '../../../i18n/index.js';

const EDGE = 22;       // s the player may be outside the area: a gentle half turn at 370 kt takes 20
const TURN = 25;       // s to turn round in, once the one he followed is out (e)
const OVER = 60;       // s over the line where one has just driven somebody out: turn round, there is another one inside (e)
const AFTER = 5000, FAR = 10000;     // m outside: so far he may follow one who is on his way out, unasked; nobody goes farther (there is land beyond) (e)
const EXTRA = 100;     // s more when it is even at the end: the next one to score has won (e)
const FLARE = 2;       // s the flare key takes off a lock (its dispenser drops chaff too), once each time somebody is behind (a rule of the game, e)
const CHAFF = 12;      // s until it fools a radar again (e)
const APART = 11;      // s the other one keeps away after a round (e)
const AGAIN = 10;      // s before the teacher comes again (e)
const LOCKED = 0.8;    // s in a lock before getting out of it counts as shaken off (e)
const SEE = 3000, KNOW = 450, LOSE = 8000, GONE = 15, FIND = 75;     // m beside it · m to see what it is · m, s until it is lost, s to find it (e)
const G = { range: 0, off: 0, aspect: 0, closure: 0 };

export { objectives, objectiveMax };

/** Without pictures: what the tests fly. */
export function createCombat({ mission, env, say = () => {}, sight = null, camera = null, fuel }) {
  const C = mission.combat, area = C.area, LIMIT = mission.limit;      // (the clock on the screen is the fight's: LIMIT here, more for the way home, repel.js)
  const enc = createEncounter({ area, on: { held, left, back, waver: (u) => repel.waver(u), beaten: (u, by) => repel.beaten(u, by) }, rule: { ...(C.press ? PRESS : C.shots ? SHOT : HOLD), ...C.rule } }), NEED = enc.rule.need, press = !!C.press, low = C.units.some((u) => u.low), talks = press || !!C.shots;
  const contacts = [], waits = C.regen ? { x: C.regen.x, y: 5200, z: C.regen.z } : null;
  let me = null, entered = false, outT = 0, warned = false, tick = 0, locked = false, heard = false, farT = 0, lastTrack = 0, lastScan = 0, lastHold = 0, lastHeld = 0, boxed = null, teacher = null, pressed = false, spent = false, chaffT = 0, seenOut = 0;
  const sound = () => env.sys.sound;
  const loop = (id, k, was) => { const q = Math.round(k * 20) / 20; if (q !== was && sound()?.loop) sound().loop(id, q); return q; };
  const play = (id, p) => { if (sound()?.play) sound().play(id, p); };

  const radio = createRadio(env), mate = createMate({ enc, radio, say, ground: (p) => (env.groundAt ? Math.max(0, env.groundAt(p.pos.x, p.pos.z)) : 0) }); let turn = 1, extra = false, held3 = false;

  const sys = {
    enc, radio, first: C.first || 0, time: 0, over: false, foes: 0, beaten: 0, own: 0, hits: 0, wardHeld: 0, broken: 0, nearest: 0, heldTime: 0, lost: null, focus: null, ward: null, shadow: null, clear: false, saved: false, press, home: C.home || null, share: 0, play, get saves() { return mate.saves; },
    reset() {
      const air = env.sys.air;
      enc.clear(); contacts.length = 0; sys.foes = sys.beaten = sys.own = sys.wardHeld = sys.hits = sys.broken = sys.heldTime = sys.time = 0; sys.over = extra = false; sys.nearest = 99000; sys.lost = null; sys.focus = null; sys.ward = null; sys.shadow = null; boxed = null;
      entered = warned = locked = heard = held3 = pressed = spent = false; chaffT = seenOut = 0; mission.limit = LIMIT; outT = tick = farT = lastTrack = lastScan = lastHold = lastHeld = 0;
      me = enc.add({ id: 'player', side: 'tr', craft: air.player, player: true, lives: C.first ? 99 : C.lives || 1 });
      const pairs = []; teacher = null; sys.share = 0;
      for (const o of C.units) {
        const craft = air.spawn({ id: `${mission.id}-${o.id}`, type: o.type || 'f16', paint: o.paint, x: o.x, y: o.y, z: o.z, hdg: o.hdg, kt: o.kt });
        const u = enc.add({ id: o.id, side: o.side, craft, ward: !!o.ward, lives: o.lives || 1, safe: !!(o.safe || o.drift), idle: !!(o.low || o.drift), low: !!o.low, fuel: press && o.side !== 'tr' ? o.fuel ?? 3000 : Infinity });
        pairs.push([o, u]);
        if (o.side !== 'tr') { sys.foes++; contacts.push({ unit: u, id: o.id, kind: 'hostile', sym: '16', x: 0, z: 0, alt: 0, hdg: 0, gs: 0, vs: 0, sees: false, track: false, at: -99 }); }
        else contacts.push({ unit: u, id: o.id, kind: 'fighter', sym: '16', x: 0, z: 0, alt: 0, hdg: 0, gs: 0, vs: 0, sees: false, track: false, at: -99 });
      }
      if (repel) repel.reset();
      mate.reset(me, enc.units.find((u) => u.side === 'tr' && !u.player && !u.ward) || null, enc.units.filter((u) => u.side !== 'tr'));
      for (const [o, u] of pairs) {
        const prey = o.prey ? enc.units.find((x) => x.id === o.prey) : null;
        if (o.route) {
          const fly = route(o.route, { alt: o.y, kt: o.kt });
          let L = 0; const at = o.route.map((p, i) => (L += i ? Math.hypot(p.x - o.route[i - 1].x, p.z - o.route[i - 1].z) : Math.hypot(p.x - o.x, p.z - o.z)));
          sys.ward = { unit: u, lives: u.lives, get done() { if (fly.done) return 1; const i = fly.leg(), p = o.route[i]; return clamp((at[i] - Math.hypot(p.x - u.craft.pos.x, p.z - u.craft.pos.z)) / L, 0, 0.999); } };
          u.craft.brain = (c) => {      // (its photographs taken it turns for home: straight on lies somebody else's land)
            if (!fly.done || !C.home) { fly(c); return; }
            if (Math.hypot(C.home.x - c.pos.x, C.home.z - c.pos.z) < 4000) return;
            const w = c.want; w.x = w.y = w.z = w.at = null; w.bank = 0; w.hdg = bearing(c.pos.x, c.pos.z, C.home.x, C.home.z); w.alt = o.y; w.kt = o.kt;
          };
        } else if (o.drift) {
          const b = u.craft.brain = drifter(u, o.path, { ...o.drift, kt: o.kt });
          sys.shadow = { unit: u, t: 0, near: 0, closest: 1e9, known: false, down: false, get k() { return b.k; }, get phase() { return b.phase; } };
        } else if (o.low) {
          u.craft.brain = lowFlier(u, o.path, { kt: o.kt, agl: o.agl });
        } else {
          const fight = fighter(u, enc, { level: o.level, prey, home: o.home || C.exit, regen: C.regen || null, key: press && o.side !== 'tr' && !prey ? C.key : null });
          if (o.safe) teacher = { unit: u, skill: fight.skill };
          if (o.lead) u.craft.brain = repel.leader(u, o, fight);
          else if (!o.wing && C.wait && o.side !== 'tr') {      // (they set out when he is up: nobody loses it on the runway)
            const hold = circle({ x: o.x, z: o.z, r: 4000, dir: 'left', alt: o.y, kt: 380 }); let go = false;
            u.craft.brain = (c, dt) => { go ||= !air.player.onGround && air.player.pos.y > 250; (go ? fight : hold)(c, dt); u.craft.brain.mode = go ? fight.mode : 'push'; }; u.craft.brain.mode = 'push';
          } else if (!o.wing) u.craft.brain = fight;
          else {
            const beside = wing(air.player, slotOf('route', 1, air.player, u.craft, o.gap ?? 120), { delay: 0.8 });
            const wait = circle({ x: o.x, z: o.z, r: 3500, dir: 'left', alt: o.y, kt: 330 });
            let free = false, up = false;
            u.craft.brain = (c, dt) => {
              if (!up) { up = !air.player.onGround && air.player.kt > 260 && air.player.pos.y > 400; if (!up) { wait(c, dt); return; } }
              if (!free) for (const x of enc.units) if (x.side !== 'tr' && !x.out && x.craft.pos.distanceTo(c.pos) < 11000) { free = true; break; }
              if (free) fight(c, dt); else beside(c, dt);
            };
          }
        }
      }
      if (sys.first) sys.foes = sys.first;
      if (teacher) { step(0); teacher.unit.pause = teacher.unit.free = AGAIN; teacher.unit.away = null; }      // (first he says what it is about)
      setContacts(contacts);
      if (sight) sight.clear();
    },
    update(dt, s, phase) {
      const p = env.sys.air.player;
      if (dt > 0 && phase === 'run') {
        enc.step(dt);
        if (repel) repel.step(dt);
        if (talks) mate.step(dt, p);
        if (enc.t < dt * 1.5) { if (C.shots) radio('fight-on', { who: 'hakem', n: turn = 1 }); else if (teacher) radio('lesson'); else if (low) next(p); else if (sys.shadow) radio('drone', whereIs(p, sys.shadow.unit.craft)); }
        if (C.clock && (sys.time += dt) > C.clock) {
          if (sys.beaten === sys.hits && sys.time < C.clock + EXTRA) { if (!extra) { extra = true; mission.limit = C.clock + EXTRA + 1; say($t('Berabere: sonraki sayı kazanır'), 'warn'); } } else { sys.over = true; radio('time-up', { who: 'hakem' }); radio('over', { who: sys.beaten > sys.hits ? 'mavi' : 'kirmizi', blue: sys.beaten, red: sys.hits }); }
          if (sys.over && sys.beaten <= sys.hits) sys.lost = { text: sys.beaten === sys.hits ? $t('Süre bitti: berabere') : $t('Süre bitti: kırmızı kuvvet önde'), code: 'time' };
        }
        if (me.held > 0) sys.heldTime += dt;
        if (sys.ward && sys.ward.unit.held > 0) sys.wardHeld += dt;
        if (teacher) lesson();
        if (sys.shadow) watch(dt, p, sys.shadow);
        edge(dt, p);
        if ((tick -= dt) <= 0) { tick = 0.1; scan(p); }
      }
      if (sight) sight.lane(phase === 'run');
      if (!sight || !me) return;            // (a frame is drawn behind the loading screen before the first reset)
      const q = phase === 'run' && boxed ? boxed : null, w = phase === 'run' && sys.ward && !sys.ward.unit.out ? sys.ward.unit : null;
      sight.friend(camera, w ? w.craft.pos : null, 'F-4');
      sight.box(camera, q ? q.craft.pos : null, !q ? 0 : press ? 1 - q.will / 100 : C.shots ? me.shot / enc.rule.aim : q === me.quarry ? me.holds / NEED : 0, !!q && (C.shots ? me.shot > 0 && q === me.quarry : (me.on[q.index] || 0) > 0 && enc.inCone(me, q)));
      sight.warn(phase === 'run' && me.held > 0.5 && me.holder ? side(p, me.holder.craft) : '', press ? 1 - me.will / 100 : C.shots ? (me.holder ? me.holder.at[me.index] || 0 : 0) / enc.rule.aim : me.held / NEED);      // (full: that was it)
    },
    /** The flare key, on its way past: the turn breaks a lock, the chaff gives a moment more for it. */
    control(inp) {
      const f = !!inp.flare;
      if (!me || me.held === 0) spent = false;
      if (f && !pressed && !spent && !C.shots && me && me.held > LOCKED && enc.t >= chaffT) { spent = true; chaffT = enc.t + CHAFF; enc.ease(me, FLARE); play('chaff'); say($t('Radar şaşırdı: zaman kazandın'), 'go'); }
      pressed = f;
      return inp;
    },
    finish() { quiet(); if (sight) sight.clear(); },
  };

  /** 'Arkanda, sağda: dön' (the same few strings: none is made in flight). */
  const LEFT = $t('Arkanda, solda: sert dön'), RIGHT = $t('Arkanda, sağda: sert dön');
  function side(p, c) { return wrap180(bearing(p.pos.x, p.pos.z, c.pos.x, c.pos.z) - p.hdg) < 0 ? LEFT : RIGHT; }
  function quiet() { lastTrack = loop('rwr-track', 0, lastTrack); lastScan = loop('rwr-scan', 0, lastScan); lastHold = loop('lock-hold', 0, lastHold); lastHeld = loop('lock-held', 0, lastHeld); }

  /** Where the control centre sees him from here. */
  const whereIs = (p, c) => ({ who: 'bhm', brg: Math.round(bearing(p.pos.x, p.pos.z, c.pos.x, c.pos.z)), km: Math.round(c.pos.distanceTo(p.pos) / 1000) });
  /** The low flier that is nearest to the town. */
  function next(p) { let u = null; for (const x of enc.units) if (x.low && !x.out && (!u || x.craft.brain.rest < u.craft.brain.rest)) u = x; return !!u && radio('target', whereIs(p, u.craft)); }

  /** The two of them (or the other side's one) keep apart before the next round. */
  function apart(u, from) { u.pause = u.free = APART; u.away = from; }

  /** Getting away from the one behind: a lock that was there and is gone counts. */
  function lesson() {
    if (me.held > LOCKED) { if (!locked && !heard) { heard = true; say($t('Kilit sesi: sert dön, burnunun önünden çık'), 'warn'); } locked = true; if (!held3 && me.held > 3.5) { held3 = true; radio('lesson-held'); } }
    else if (locked && me.held === 0 && me.free <= 0) {
      locked = held3 = false; sys.broken++; play('radar-lost');
      radio(sys.broken >= C.steps.length ? 'lesson-done' : 'lesson-free') || say($t('Kilit kırıldı'), 'go');
      teacher.unit.pause = teacher.unit.free = AGAIN; teacher.unit.away = null;
      step(sys.broken);
    }
  }

  /** The lesson's next lock: the teacher's skill, and how far he may be off the tail and still hold. */
  function step(i) { const q = C.steps && C.steps[i]; if (q) { teacher.skill(q.level); enc.rule.tail = q.tail; } }

  function watch(dt, p, s) {
    const c = s.unit.craft, d = c.pos.distanceTo(p.pos);
    if (s.down) return;
    if (d < SEE * 1.6 || s.t > 0) s.t += dt;              // (it counts from the first time he is there)
    if (d < SEE) s.near += dt;
    if (d < s.closest) s.closest = d;
    if (!s.known && d < KNOW) { s.known = true; play('step-done'); radio('drone-seen') || say($t('Teşhis: pilotu yok, kimse yönetmiyor'), 'go'); }
    if (d > LOSE && farT === 0 && s.t > 0) radio('drone-far');
    farT = d > LOSE ? farT + dt : 0;
    if (farT > (s.t > 0 ? GONE : FIND)) { sys.lost = { text: $t('İHA gözden kayboldu'), code: 'far' }; return; }
    if (s.phase === 'glide' && !locked) { locked = true; say($t('Motoru durdu, süzülüyor: yanından ayrılma'), 'warn'); }
    if (s.phase === 'down') { s.down = true; enc.retire(s.unit); env.sys.air.remove(c); if (s.known) radio('drone-down') || say($t('Boş araziye düştü'), 'go'); else sys.lost = { text: $t('Yakından bakamadan düştü'), code: 'unseen' }; }
  }

  function held(by, who) {
    if (by && by.player) sys.own++;
    if (who.player) { locked = held3 = false; if (teacher) { by.pause = by.free = AGAIN; by.away = null; } }
    if (sys.first) {
      if (who.side === 'tr') {
        sys.hits++;
        if (who.player) { apart(by, who.craft); me.free = APART; }
        say(who.player ? $t`Sayı kırmızının: ${sys.beaten}–${sys.hits}` : $t`Lider yakalandı: ${sys.beaten}–${sys.hits}`, 'warn');
        referee('kirmizi');
        if (sys.hits >= sys.first) sys.lost = { text: $t`Kırmızı kuvvet önce ${sys.first} sayı aldı`, code: 'score' };
      } else { sys.beaten++; referee('mavi'); play('lock-won'); say(`${by.player ? $t('Sayı senin') : $t('Sayı liderin')}: ${sys.beaten}–${sys.hits}`, 'go'); }
      return;
    }
    if (who.low) {
      sys.beaten++; sys.nearest = Math.min(sys.nearest, who.craft.brain.rest); play('lock-won');
      (sys.beaten < sys.foes ? next(env.sys.air.player) : radio('targets-done')) || say(sys.beaten < sys.foes ? $t('Yakaladın: sıradaki hedefe') : $t('Yakaladın'), 'go'); return;
    }
    if (who.player) {
      if (who.out) { sys.lost = { text: teacher ? $t('Liderin kilidi kırılmadı') : $t('Rakip beş saniye arkanda kaldı'), code: 'held' }; return; }
      if (!teacher) apart(by, who.craft);
      say($t`Yakalandın: ${who.lives} hakkın kaldı`, 'warn');
    } else if (who.ward) {
      if (who.out) sys.lost = { text: $t('Keşif uçağı iki kez kilitlendi'), code: 'ward' }; else say($t('Keşif uçağı kilitlendi: rakibi uzaklaştır'), 'warn');
    } else if (who.side === 'tr') say($t('Lider ayrıldı'), 'warn');
    else { sys.beaten++; play('lock-won'); say(by && by.player ? $t('Kilit tamam: rakip ayrılıyor') : $t('Lider kilitledi: rakip ayrılıyor'), 'go'); }
  }
  function left(u) { if (press && u.ward) return; if (repel) { seenOut = enc.t + TURN; sys.beaten++; play('lock-won'); share(); repel.left(u); return; } if (u.side !== 'tr') { sys.beaten++; say(C.shots ? $t`Kırmızı sahadan çıktı: sayı sizin, ${sys.beaten}–${sys.hits}` : $t('Rakip görev sahasından çıktı'), 'go'); referee('mavi'); } }

  /** The exercise's referee: whose the round was, and the end. */
  function referee(who) {
    if (!C.shots) return;
    radio('hit', { who, blue: sys.beaten, red: sys.hits });
    if (sys.beaten >= sys.first || sys.hits >= sys.first) radio('over', { who, blue: sys.beaten, red: sys.hits });
    else { turn++; if (who === 'mavi') radio('regen', { who: 'kirmizi' }); }
  }

  function back(u) { if (repel) { repel.back(u); return; } if (u.side !== 'tr') { play('regen'); (C.shots && radio('fight-on', { who: 'hakem', n: turn })) || say($t('Rakip geri döndü'), 'warn'); } }

  /** How much of the pressing was the player's own. */
  function share() { let all = 0; for (const u of enc.units) if (u.side === 'tr') all += u.took; sys.share = all > 0 ? me.took / all : 0; }

  function edge(dt, p) {
    if (sys.clear || (press && sys.beaten >= sys.foes)) return;      // (they are out: he may have followed the last one over the line)
    const m = enc.margin(p), after = press && ((boxed && !boxed.out && boxed.stage === 'waver') || enc.t < seenOut);      // (he is seeing somebody out, or just has: nobody calls him back)
    if (m > 0) { entered = true; outT = 0; if (m > 3000 || after) warned = false; else if (!warned && entered) { warned = true; if (closingEdge(p)) say($t('Görev sahasının kenarı: geri dön'), 'warn'); else warned = false; } return; }
    if (!entered || (after && m > -AFTER)) return;
    if (outT === 0) (talks && radio('edge', { who: C.shots ? 'hakem' : 'bhm' })) || say($t('Görev sahasının dışındasın: geri dön'), 'warn');
    if ((outT += dt) > (press ? OVER : EDGE) || (press && m < -FAR)) sys.lost = { text: $t('Görev sahasından çıktın'), code: 'bounds' };
  }
  /** The leader's own: the pointer shows the player the other one. */
  function taken(u) { for (const x of enc.units) if (x.side === 'tr' && !x.player && !x.ward && x.aim === u) return u === boxed ? 500 : 3000; return 0; }
  const closingEdge = (p) => (p.pos.x - area.x) * p.vel.x + (p.pos.z - area.z) * p.vel.z > 0;

  /** Ten times a second: whom the pointer shows, whose radar sees the player, the contacts for the displays. */
  function scan(p) {
    let best = 1e9, f = null, track = 0, scanned = 0;
    for (let i = contacts.length - 1; press && i >= 0; i--) { const u = contacts[i].unit; if (u.out && enc.margin(u.craft) < -22000) { env.sys.air.remove(u.craft); contacts.splice(i, 1); } }      // home, for all we know
    for (const o of contacts) {
      const u = o.unit, c = u.craft;
      o.x = c.pos.x; o.z = c.pos.z; o.alt = c.pos.y; o.hdg = c.hdg; o.gs = c.kt * KT; o.vs = c.vel.y;
      if (u.side === 'tr') continue;
      geometry(c, p, G);
      const sees = !u.out && !u.idle && c.alive && G.off < 55 && G.range < 60000;
      if (sees && !o.sees && o.at < 0) { o.at = enc.t; play('rwr-new'); }
      o.sees = sees; o.track = sees && ((G.off < 12 && G.range < 12000) || (u.on[me.index] || 0) > 0);
      if (o.track) track = 1; else if (sees) scanned = 1;
      if (u.low && !u.out && c.brain.done) {
        enc.retire(u); sys.lost = { text: $t('Hedef şehre ulaştı'), code: 'through' };
      }
      if (u.out) continue;
      geometry(p, c, G);
      let k = u.low ? c.brain.rest + G.range * 0.35 : G.range + G.off * 45 - (u === me.quarry && me.holds > 0 ? 4000 : 0) - (u === boxed ? 600 : 0);
      if (press) k += taken(u) - (C.key && Math.hypot(c.pos.x - C.key.x, c.pos.z - C.key.z) < C.key.r + 8000 && u.stage !== 'waver' ? (u.stage === 'push' ? 40000 : 6000) : 0);      // (on his way there more than any distance here: at 15-25 km he lost to the one already on his way out, and the point with him)
      if (k < best) { best = k; f = u; }
    }
    sys.focus = f ? f.craft.pos : waits;      // (nobody left to go for: where he comes back from)
    const near = f && !sys.clear && f.craft.pos.distanceTo(p.pos) < (f === boxed ? 9500 : 9000) ? f : null;      // (the fight is over: no box round one who is on his way out)
    if (near && near !== boxed) play('radar-lock');
    boxed = near; me.aim = near;
    if (repel) { if (!sys.clear) share(); repel.look(p, f); }      // (the route may end with some of them still here)
    if (talks && !sys.clear) mate.look(p, f);
    lastTrack = loop('rwr-track', track, lastTrack); lastScan = loop('rwr-scan', scanned, lastScan); lastHold = loop('lock-hold', me.holds / NEED, lastHold); lastHeld = loop('lock-held', me.held / NEED, lastHeld);
  }
  const repel = press ? createRepel({ mission, env, enc, sys, say, radio, fuel }) : null; sys.repel = repel;
  return sys;
}

export function create(o) {
  if (!o.mission.combat) return {};
  return createCombat({ mission: o.mission, env: o.env, say: o.say, fuel: () => { const f = o.flight && o.flight(); return f && Number.isFinite(f.fuel) ? f.fuel : null; }, camera: o.camera, sight: typeof document === 'undefined' ? null : createSight(o.hud, { touch: o.touch }) });   // (Node: no box)
}
