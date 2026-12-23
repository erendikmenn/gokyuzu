// Air combat of the Türkiye missions, won without a shot (interface: src/missions/systems/index.js): who sits behind whom
// (encounter.js), the pilots (fighters.js), the target box and the warning (sight.js), the contacts on the cockpit's displays.
//
//   mission.combat = { area: { x, z, r }, lives, units: [{ id, side: 'tr' | 'gr' | 'red', type, paint, x, y, z, hdg, kt,
//                      level?, prey?, wing?, ward?, route?, lives? }] }
//     wing: true   the player's wingman: overhead until he is up, beside him until an opponent is near
//     ward: true   the aircraft the player looks after; route [{ x, z }] is what it flies
//   objectives: chase { }   every opponent held for five seconds, or driven out of the area
//               guard { ward }   the ward finishes its route, or no opponent is left
import { Objective } from '../../objectives.js';
import { clamp, wrap180, bearing, KT } from '../../util.js';
import { fighter } from './fighters.js';
import { createEncounter, HOLD } from './encounter.js';
import { geometry, route, wing, circle, slotOf } from '../air/pilots.js';
import { setContacts } from '../../../avionics/nav.js';
import { createSight } from './sight.js';

const EDGE = 12;       // s the player may be outside the area
const G = { range: 0, off: 0, aspect: 0, closure: 0 };

/** The points of a clean fight: how little of it somebody sat behind the player. */
const clean = (sys, sc) => Math.round((sc.clean ?? 300) * clamp(1 - sys.heldTime / 12, 0, 1));

class Chase extends Objective {
  constructor(def, env) { super(def, env); this.n = -1; }
  start() { super.start(); this.n = -1; }
  update() {
    const y = this.env.sys.combat, sc = this.env.score || {};
    if (y.lost) { this.fail(y.lost.text, y.lost.code); return; }
    this.target = y.focus;
    if (y.beaten !== this.n) { this.n = y.beaten; this.progress = `${y.beaten}/${y.foes}`; }
    if (y.beaten < y.foes) return;
    const p = y.beaten * (sc.held ?? 500), c = clean(y, sc);
    this.parts = [['Rakipler', `${y.beaten} uçak ayrıldı`, p], ['Temiz uçuş', `${Math.round(y.heldTime)} sn arkandaydılar`, c]];
    this.done(p + c);
  }
}
class Guard extends Objective {
  constructor(def, env) { super(def, env); this.k = -1; }
  start() { super.start(); this.k = -1; }
  update() {
    const y = this.env.sys.combat, sc = this.env.score || {}, w = y.ward;
    if (y.lost) { this.fail(y.lost.text, y.lost.code); return; }
    this.target = y.focus;
    const k = w ? Math.floor(w.done * 20) * 5 : 0;
    if (k !== this.k) { this.k = k; this.progress = `Rota %${k}`; }
    if (!w || (w.done < 1 && y.beaten < y.foes)) return;
    const p = y.beaten * (sc.held ?? 300), s = Math.round((sc.ward ?? 600) * (w.unit.lives / w.lives)), c = clean(y, sc);
    this.parts = [['Keşif uçağı', w.unit.lives === w.lives ? 'hiç kilitlenmedi' : 'bir kez kilitlendi', s], ['Rakipler', `${y.beaten} uçak ayrıldı`, p], ['Temiz uçuş', `${Math.round(y.heldTime)} sn arkandaydılar`, c]];
    this.done(p + s + c);
  }
}
export const objectives = { chase: Chase, guard: Guard };
export const objectiveMax = {
  chase: (o, sc) => (o.foes ?? 2) * (sc.held ?? 500) + (sc.clean ?? 300),
  guard: (o, sc) => (o.foes ?? 2) * (sc.held ?? 300) + (sc.ward ?? 600) + (sc.clean ?? 300),
};

/** Without pictures: what the tests fly. */
export function createCombat({ mission, env, say = () => {}, sight = null, camera = null }) {
  const C = mission.combat, area = C.area;
  const enc = createEncounter({ area, on: { held, left } });
  const contacts = [];
  let me = null, entered = false, outT = 0, warned = false, tick = 0, lastTrack = 0, lastHold = 0, lastHeld = 0, boxed = null;
  const sound = () => env.sys.sound;
  const loop = (id, k, was) => { const q = Math.round(k * 20) / 20; if (q !== was && sound()?.loop) sound().loop(id, q); return q; };
  const play = (id, p) => { if (sound()?.play) sound().play(id, p); };

  const sys = {
    enc, foes: 0, beaten: 0, heldTime: 0, lost: null, focus: null, ward: null,
    reset() {
      const air = env.sys.air;
      enc.clear(); contacts.length = 0; sys.foes = sys.beaten = sys.heldTime = 0; sys.lost = null; sys.focus = null; sys.ward = null; boxed = null;
      entered = warned = false; outT = tick = 0;
      me = enc.add({ id: 'player', side: 'tr', craft: air.player, player: true, lives: C.lives || 1 });
      const pairs = [];
      for (const o of C.units) {
        const craft = air.spawn({ id: `${mission.id}-${o.id}`, type: o.type || 'f16', paint: o.paint, x: o.x, y: o.y, z: o.z, hdg: o.hdg, kt: o.kt });
        const u = enc.add({ id: o.id, side: o.side, craft, ward: !!o.ward, lives: o.lives || 1 });
        pairs.push([o, u]);
        if (o.side !== 'tr') { sys.foes++; contacts.push({ unit: u, id: o.id, kind: 'hostile', sym: '16', x: 0, z: 0, alt: 0, hdg: 0, gs: 0, vs: 0, sees: false, track: false, at: -99 }); }
        else contacts.push({ unit: u, id: o.id, kind: 'fighter', sym: '16', x: 0, z: 0, alt: 0, hdg: 0, gs: 0, vs: 0, sees: false, track: false, at: -99 });
      }
      for (const [o, u] of pairs) {
        const prey = o.prey ? enc.units.find((x) => x.id === o.prey) : null;
        if (o.route) {
          const fly = route(o.route, { alt: o.y, kt: o.kt });
          let L = 0; const at = o.route.map((p, i) => (L += i ? Math.hypot(p.x - o.route[i - 1].x, p.z - o.route[i - 1].z) : Math.hypot(p.x - o.x, p.z - o.z)));
          sys.ward = { unit: u, lives: u.lives, get done() { if (fly.done) return 1; const i = fly.leg(), p = o.route[i]; return clamp((at[i] - Math.hypot(p.x - u.craft.pos.x, p.z - u.craft.pos.z)) / L, 0, 0.999); } };
          u.craft.brain = fly;
        } else {
          const fight = fighter(u, enc, { level: o.level, prey, home: o.home });
          if (!o.wing) u.craft.brain = fight;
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
      setContacts(contacts);
      if (sight) sight.clear();
    },
    update(dt, s, phase) {
      const p = env.sys.air.player;
      if (dt > 0 && phase === 'run') {
        enc.step(dt);
        if (me.held > 0) sys.heldTime += dt;
        edge(dt, p);
        if ((tick -= dt) <= 0) { tick = 0.1; scan(p); }
      }
      if (!sight) return;
      const q = phase === 'run' && boxed ? boxed : null;
      sight.box(camera, q ? q.craft.pos : null, q && q === me.quarry ? me.holds / HOLD.need : 0);
      sight.warn(phase === 'run' && me.held > 0.5 && me.holder ? side(p, me.holder.craft) : '', me.held / HOLD.need);
    },
    finish() { quiet(); if (sight) sight.clear(); },
  };

  /** 'Arkanda, sağda: dön' (the same few strings: none is made in flight). */
  const LEFT = 'Arkanda, solda: sert dön', RIGHT = 'Arkanda, sağda: sert dön';
  function side(p, c) { return wrap180(bearing(p.pos.x, p.pos.z, c.pos.x, c.pos.z) - p.hdg) < 0 ? LEFT : RIGHT; }
  function quiet() { lastTrack = loop('rwr-track', 0, lastTrack); lastHold = loop('lock-hold', 0, lastHold); lastHeld = loop('lock-held', 0, lastHeld); }

  function held(by, who) {
    if (who.player) {
      if (who.out) { sys.lost = { text: 'Rakip beş saniye arkanda kaldı', code: 'held' }; return; }
      say(`Yakalandın: ${who.lives} hakkın kaldı`, 'warn');
    } else if (who.ward) {
      if (who.out) sys.lost = { text: 'Keşif uçağı iki kez kilitlendi', code: 'ward' }; else say('Keşif uçağı kilitlendi: rakibi uzaklaştır', 'warn');
    } else if (who.side === 'tr') say('Kol arkadaşın ayrıldı', 'warn');
    else { sys.beaten++; play('lock-won'); say(by && by.player ? 'Kilit tamam: rakip ayrılıyor' : 'Kol arkadaşın kilitledi: rakip ayrılıyor', 'go'); }
  }
  function left(u) { if (u.side !== 'tr') { sys.beaten++; say('Rakip görev sahasından çıktı', 'go'); } }

  function edge(dt, p) {
    const m = enc.margin(p);
    if (m > 0) { entered = true; outT = 0; if (m > 3000) warned = false; else if (!warned && entered) { warned = true; if (closingEdge(p)) say('Görev sahasının kenarı: geri dön', 'warn'); else warned = false; } return; }
    if (!entered) return;
    if (outT === 0) say('Görev sahasının dışındasın: geri dön', 'warn');
    if ((outT += dt) > EDGE) sys.lost = { text: 'Görev sahasından çıktın', code: 'bounds' };
  }
  const closingEdge = (p) => (p.pos.x - area.x) * p.vel.x + (p.pos.z - area.z) * p.vel.z > 0;

  /** Ten times a second: whom the pointer shows, whose radar sees the player, the contacts for the displays. */
  function scan(p) {
    let best = 1e9, f = null, track = 0;
    for (const o of contacts) {
      const u = o.unit, c = u.craft;
      o.x = c.pos.x; o.z = c.pos.z; o.alt = c.pos.y; o.hdg = c.hdg; o.gs = c.kt * KT; o.vs = c.vel.y;
      if (u.side === 'tr') continue;
      geometry(c, p, G);
      const sees = !u.out && c.alive && G.off < 55 && G.range < 60000;
      if (sees && !o.sees && o.at < 0) { o.at = enc.t; play('rwr-new'); }
      o.sees = sees; o.track = sees && ((G.off < 12 && G.range < 12000) || (u.on[me.index] || 0) > 0);
      if (o.track) track = 1;
      if (u.out) continue;
      geometry(p, c, G);
      const k = G.range + G.off * 45 - (u === me.quarry && me.holds > 0 ? 4000 : 0) - (u === boxed ? 600 : 0);
      if (k < best) { best = k; f = u; }
    }
    sys.focus = f ? f.craft.pos : null;
    const near = f && f.craft.pos.distanceTo(p.pos) < 9000 ? f : null;
    if (near && near !== boxed) play('radar-lock');
    boxed = near;
    lastTrack = loop('rwr-track', track, lastTrack); lastHold = loop('lock-hold', me.holds / HOLD.need, lastHold); lastHeld = loop('lock-held', me.held / HOLD.need, lastHeld);
  }
  return sys;
}

export function create(o) {
  if (!o.mission.combat) return {};
  return createCombat({ mission: o.mission, env: o.env, say: o.say, camera: o.camera, sight: typeof document === 'undefined' ? null : createSight(o.hud, { touch: o.touch }) });   // (Node: no box)
}
