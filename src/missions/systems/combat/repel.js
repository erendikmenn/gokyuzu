// Over the Aegean: driving them out of the area (mission.combat.press; the rule itself: encounter.js 'press'). Here is what
// goes on around it: the flight's leader, whom the player follows and who fights for himself, the fuel, the point they must not
// reach, the aircraft to be looked after, and the way home once they are gone (no DOM; Node-testable).
//
//   const r = createRepel({ mission, env, enc, sys, say, radio, fuel })
//   r.reset(me) · r.leader(unit, o, fight) → his brain · r.step(dt, p) in every frame of the run · r.look(p, foe) ten times a second
//   r.waver(u) back(u) left(u) beaten(u, by)      what the encounter tells
//   sys.clear   they have been outside for 20 s, or the ward has done its work      sys.saved   the leader has had to help once
//   sys.dry     the tank ran empty on the way home: the fight stays won (aims.js Home)
import { clamp, bearing } from '../../util.js';
import { geometry, circle, wing, slotOf } from '../air/pilots.js';
import { clockOf } from './radio.js';
import { $t } from '../../../i18n/index.js';

const WAY = 900;       // s for the way home, once they are gone: enough to land (e)
const GRACE = 120;     // s beyond the limit at most, while the last ones are only on their way out (e)
const HELP = 9000;     // m: from so far the leader is there in time (e)
const REST = 25;       // s the leader stays away once he has been worn down himself (e)
const CLEAR = 20;      // s they must stay outside before the ground calls the flight home (the owner's rule)
const BINGO = 886;     // kg: as the F-16's own voice within 60 nm of a runway (src/audio/alertlogic.js)
const G = { range: 0, off: 0, aspect: 0, closure: 0 };
const FT = 0.3048;

export function createRepel({ mission, env, enc, sys, radio, say = () => {}, fuel = () => null }) {
  const C = mission.combat, LIMIT = mission.limit, key = C.key || null, home = C.home || null;
  const near = new Set(), last = new Set();      // those called on their way to the key point, 11 km and 5 km before it
  let lead = null, ward = null, foes = [], t = 0, clearT = 0, contactT = -1, wardT = 0, up = false, took = false, joined = false, sorted = false, seen = false, bingo = false, held = false, done = false, weak = false, late = false;
  const inside = (u) => !u.out;
  /** The fight is over; from here the clock is the way home's. */
  const over = () => { sys.clear = true; mission.limit = Math.ceil(t) + WAY; };
  /** Is c in front of the player? */
  const ahead = (c, p) => (c.pos.x - p.pos.x) * p.vel.x + (c.pos.z - p.pos.z) * p.vel.z > 0;

  return {
    reset() {
      lead = null; ward = enc.units.find((u) => u.ward) || null; foes = enc.units.filter((u) => u.side !== 'tr'); t = clearT = wardT = 0; contactT = -1;
      near.clear(); last.clear(); up = took = joined = sorted = seen = bingo = held = done = weak = late = false; sys.clear = sys.saved = sys.dry = false; sys.keyDist = 1e9;
    },
    /** Whom the player follows: he waits overhead, goes in first, fights, and leads the way home. */
    leader(u, o, fight) {
      lead = u; u.weight = o.weight ?? 0.5;      // (half as good as the player's: the fight is won by the two of them)
      const p = env.sys.air.player, wait = circle({ x: o.x, z: o.z, r: 3200, dir: 'left', alt: o.y, kt: 330 });
      let go = false, back = null;
      const brain = (c, dt) => {
        const w = c.want;
        if (sys.clear && home) {      // ahead of the player, not too fast for him
          w.x = w.y = w.z = w.at = null; w.bank = 0; w.g = c.vel.y < -70 ? 7 : 3; w.hdg = bearing(c.pos.x, c.pos.z, home.x, home.z); w.alt = 4200;
          w.kt = c.pos.distanceTo(p.pos) > 2500 && ahead(c, p) ? 330 : 430; w.ab = false; return;
        }
        if (!go) {
          if (!up) { up = !p.onGround && p.kt > 250 && p.pos.y > 400; if (!up) { wait(c, dt); return; } }
          let best = 1e9, f = null;
          for (const x of foes) if (!x.out) { const q = x.craft.pos.distanceTo(c.pos); if (q < best) { best = q; f = x; } }
          if (best < 12500 || u.held > 0.5) go = true;
          else {
            const x = f ? f.craft.pos : enc.area; w.x = w.y = w.z = w.at = null; w.bank = 0; w.g = c.vel.y < -70 ? 7 : 3; w.hdg = bearing(c.pos.x, c.pos.z, x.x, x.z); w.alt = 5200;
            w.kt = ahead(c, p) ? clamp(520 - (c.pos.distanceTo(p.pos) - 600) * 0.06, 340, 520) : 610; w.ab = true; return;
          }
        }
        if (!foes.some(inside) && (c.vel.y < -90 || (c.pos.y < 1200 && c.vel.y < -15))) {      // out of the dive first, then to his place
          w.x = w.y = w.z = w.at = null; w.bank = 0; w.g = 7; w.hdg = c.hdg; w.alt = Math.max(2500, c.pos.y); w.kt = 430; w.ab = false; return;
        }
        if (!foes.some(inside)) { (back ||= wing(p, slotOf('route', 1, p, c, 250), { delay: 1 }))(c, dt); return; }
        fight(c, dt); brain.mode = fight.mode;
      };
      brain.mode = 'lead';
      return brain;
    },
    step(dt) {
      t += dt; wardT -= dt;
      if (sys.clear) return;
      const last = foes.some(inside) && foes.every((u) => u.out || u.spent);      // (nobody left who would come back: they are only on their way out)
      if (last && t < LIMIT + GRACE) mission.limit = Math.max(mission.limit, Math.min(LIMIT + GRACE, Math.ceil(t) + 30));
      if (!late && !ward && !last && LIMIT && t > LIMIT - 120) { late = true; say($t('Son iki dakika: sahayı boşalt'), 'warn'); }
      if (foes.some(inside)) { clearT = 0; if (LIMIT && t > (last ? mission.limit : LIMIT) - 0.2) sys.lost = ward ? { text: $t('Süre doldu'), code: 'time' } : { text: $t('Süre doldu: rakipler hâlâ sahada'), code: 'time' }; return; }
      mission.limit = Math.max(LIMIT, t + CLEAR + 5);      // (the last one is out: the clock does not take that back)
      if ((clearT += dt) > CLEAR) { over(); sys.play('job-done'); radio('recall', { who: 'bhm' }) || say($t('Saha boş: kapıdan geç ya da yanından geçip üsse in'), 'go'); }
    },
    /** Ten times a second: what comes up. foe: the one the pointer shows. */
    look(p, foe) {
      const c = foe ? foe.craft : null, far = c ? c.pos.distanceTo(p.pos) : 1e9;
      if (!took && t > 1.2) { took = true; if (p.onGround) radio('takeoff', { who: 'kule' }); else if (ward) radio('f4-start', { who: 'f4' }); }
      if (!joined && up && lead && lead.craft.pos.distanceTo(p.pos) < 2500 && t > 3) { joined = true; if (far > 5000) radio('join', { who: 'lider' }); }
      if (contactT < 0 && c && far < 60000 && p.pos.y > 900 && t > 1.5) {
        contactT = t; radio('contact', { who: 'bhm', brg: Math.round(bearing(p.pos.x, p.pos.z, c.pos.x, c.pos.z)), km: Math.round(far / 1000), ft: Math.round(c.pos.y / FT / 1000) * 1000, clock: clockOf(p, c), n: foes.filter(inside).length });
      }
      if (contactT >= 0 && !sorted && lead && foes.length > 1 && t > contactT + 5 && far < 17000) { sorted = true; radio('sort', { who: 'lider' }); }
      if (contactT >= 0 && !seen && c && far < 7000) { geometry(p, c, G); if (G.off < 60) { seen = true; radio('visual', { who: 'iki', clock: clockOf(p, c) }); } }
      const f = fuel();
      if (f != null) {
        if (!bingo && f < BINGO) { bingo = true; radio('bingo', { who: 'iki' }) || say($t('Bingo: yakıt azaldı, art yakıcıyı kapat'), 'warn'); }
        if (f <= 1 && sys.clear) sys.dry = true;
        else if (f <= 1 && foes.some((u) => inside(u) && !u.spent)) { sys.lost = { text: $t('Yakıtın bitti'), code: 'fuel' }; return; }
      }
      if (sys.clear) return;
      if (ward) {      // the aircraft they came for: what its pilot says, and the end of its route
        if (sys.ward.done >= 1) {
          if (!done) { done = true; over(); for (const u of foes) if (!u.out) { u.stage = 'waver'; u.spent = true; } sys.play('job-done'); radio('f4-done', { who: 'f4' }) || say($t('Rota bitti: kapıdan geç ya da yanından geçip üsse in'), 'go'); }
          return;
        }
        if (!held && ward.held > 2 && wardT <= 0) { held = true; wardT = 18; radio('f4-held', { who: 'f4', clock: clockOf(p, ward.craft) }) || say($t('Keşif uçağının arkasındalar: uzaklaştır'), 'warn'); }
        else if (held && ward.held === 0) { held = false; radio('f4-free', { who: 'f4' }); }
        if (!weak && ward.will < 45) { weak = true; say($t('Keşif uçağı bırakmak üzere: rakibi hemen uzaklaştır'), 'warn'); } else if (ward.will > 70) weak = false;
      }
      if (key) {      // the point they are bound for
        let best = 1e9, comes = false, soon = false;
        for (const u of foes) {      // (each is called when he comes near: the second one came with no word, the first had been called)
          if (u.out || u.stage === 'waver') { near.delete(u); last.delete(u); continue; }
          const d = Math.hypot(u.craft.pos.x - key.x, u.craft.pos.z - key.z); best = Math.min(best, d);
          if (d > key.r + 15000) { near.delete(u); last.delete(u); } else if (d < key.r + 11000 && !near.has(u)) { near.add(u); comes = true; }
          if (d < key.r + 5000 && !last.has(u)) { last.add(u); soon = true; }
        }
        sys.keyDist = best;
        if (best < key.r) sys.lost = { text: $t('Rakip hassas noktaya ulaştı'), code: 'through' };
        else if (soon) say($t('Rakip hassas noktaya 5 km uzakta: hemen önünü kes'), 'warn');
        else if (comes) radio('key-near', { who: 'bhm' }) || say($t('Rakip hassas noktaya yaklaşıyor: önünü kes'), 'warn');
      }
    },
    waver() { radio('turning', { who: 'lider' }) || say($t('Rakip çekiliyor: peşini bırakma'), 'go'); },
    back() { radio('back', { who: 'lider' }) || say($t('Rakip geri dönüyor'), 'warn'); },
    left() { const n = foes.filter(inside).length; if (sys.clear) return; radio('crossed', { who: 'lider', n }) || say(n ? $t('Rakip sahadan çıktı: bir tane daha var') : $t('Sahada rakip kalmadı'), 'go'); },
    /** Somebody of ours has lost his advantage. The player is helped out once; the leader takes a moment for himself. */
    beaten(u, by) {
      if (sys.clear) return;
      if (u.ward) sys.lost = { text: $t('Keşif uçağı rotasını bıraktı'), code: 'ward' };
      else if (u.player) {
        if (sys.saved || !lead || lead.out) { sys.lost = { text: $t('Rakip üstünlüğü aldı'), code: 'held' }; return; }
        sys.saved = true; u.will = u.cap = 80; u.free = 8; by.pause = 12; by.away = u.craft; for (const a of enc.units) a.on[u.index] = 0;
        const there = lead.craft.pos.distanceTo(u.craft.pos) < HELP; lead.order = by; lead.until = enc.t + 25; lead.pause = 0;      // (he goes for that one now)
        if (there) radio('saved', { who: 'iki' });
        say(there ? $t('Lider yetişti: ikinci kez kaptırırsan görev biter') : $t('Rakip bıraktı: ikinci kez kaptırırsan görev biter'), 'warn');
      } else if (u === lead) { u.will = 75; u.free = REST; u.pause = REST; u.away = by.craft; say($t('Lider toparlanmak için uzaklaştı: bir süre yalnızsın'), 'warn'); }
    },
  };
}
