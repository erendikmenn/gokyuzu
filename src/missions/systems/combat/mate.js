// The other pilot of the flight, the leader over the Aegean or the wingman in the exercise: what he sees around the player and says,
// his own trouble, and what the player says about his opponent (the words: radio.js, src/missions/systems/sound; no DOM).
//
//   const m = createMate({ enc, radio, say, ground })      ground(p) m above the sea under p
//   m.reset(me, mate | null, foes) · m.step(dt, p) in every frame of the run · m.look(p, foe) ten times a second, foe: the one the pointer shows
import { wrap180, bearing } from '../../util.js';
import { geometry } from '../air/pilots.js';
import { clockOf } from './radio.js';

const LOW = 500;       // m above the ground where somebody speaks up in a fight (e)
const NEAR = 14000;    // m: farther away he does not see who is behind the player (e)
const G = { range: 0, off: 0, aspect: 0, closure: 0 };

export function createMate({ enc, radio, say = () => {}, ground = () => 0 }) {
  let me = null, mate = null, foes = [], who = null, six = 0, sixT = 0, lowT = 0, helpT = 0, lockT = 0, mineT = 0, moveT = 0, redT = 0, gripT = 0, help = false, his = 0, mine = 0, told = false, move = '', helped = false;

  /** Somebody sits behind the player (who: him). */
  function behind(p) {
    for (const u of foes) { if (u.out || u.pause > 0) continue; geometry(u.craft, p, G); if (G.range < 3600 && G.off < 40 && G.aspect < 75) { who = u; return true; } }
    return false;
  }
  /** The exercise: the one behind the player has something to say as well, before he aims (his words are never over the lock warning) and when he slips off. */
  function red(dt) {
    redT -= dt;
    if (me.held > 0) { gripT += dt; return; }
    if (gripT > 1 && !(me.free > 0)) radio('lock-lost', { who: 'kirmizi' }); else if (six > 0.6 && redT <= 0 && !(me.free > 0)) { redT = 14; radio('lock', { who: 'kirmizi' }); }
    gripT = 0;
  }
  /** 0 nothing, 2 a lock that lasts; in between what it was. */
  const locked = (u, was) => (u.holds >= 2 ? 2 : u.holds > 0 ? was : 0);
  const m = {
    saves: 0,      // how often the player has taken somebody off his tail
    reset(player, other, against) { me = player; mate = other; foes = against; who = null; six = sixT = lowT = helpT = lockT = mineT = moveT = redT = gripT = his = mine = 0; help = told = helped = false; move = ''; m.saves = 0; },
    step(dt, p) { sixT -= dt; lowT -= dt; helpT -= dt; lockT -= dt; mineT -= dt; moveT -= dt; six = behind(p) ? six + dt : 0; if (enc.shots) red(dt); },
    look(p, foe) {
      const here = mate && !mate.out, c = foe ? foe.craft : null;
      if (six > 0.6 && sixT <= 0 && here && mate.craft.pos.distanceTo(p.pos) < NEAR) { sixT = 9; const k = who.craft; radio('check-six', { who: 'lider', dir: wrap180(bearing(p.pos.x, p.pos.z, k.pos.x, k.pos.z) - p.hdg) < 0 ? 'sol' : 'sag', clock: clockOf(p, k) }); }
      if (lowT <= 0 && p.vel.y < -15 && p.pos.y - ground(p) < LOW - p.vel.y * 3) { lowT = 14; radio('low', { who: enc.shots ? 'hakem' : 'lider' }); }
      if (here) {      // his own trouble, and the end of it
        if (!help && mate.held > 2.4 && helpT <= 0 && (!enc.press || mate.will < 78)) { help = true; helped = false; helpT = 40; radio('help', { who: 'lider', clock: clockOf(p, mate.craft) }) || say(enc.shots ? 'Kol arkadaşın sıkıştı: arkasındakini uzaklaştır' : 'Lider sıkıştı: arkasındakini uzaklaştır', 'warn'); }
        else if (help) {
          if (mate.holder && (me.on[mate.holder.index] || 0) > 0.8) helped = true;      // (behind the one who is behind him)
          if (mate.held === 0) { help = false; if (helped) { m.saves++; radio('saved', { who: 'lider' }) || say(enc.shots ? 'Kol arkadaşını kurtardın' : 'Lideri kurtardın', 'go'); } }
        }
        const q = locked(mate, his); if (q !== his) { if (q && lockT <= 0) { radio('lock', { who: 'lider' }); lockT = 20; } his = q; }
      }
      const k = locked(me, mine); if (k !== mine) { if (k && mineT <= 0) { radio('lock', { who: 'iki' }); mineT = 15; told = true; } else if (!k && told) { told = false; radio('lock-lost', { who: 'iki' }); } mine = k; }
      const w = foe && foe.followed && c.pos.distanceTo(p.pos) < 4500 ? foe.move : ''; if (w !== move) { move = w; if (moveT <= 0 && (w === 'sag' || w === 'sol' || w === 'asagi' || w === 'yukari')) { moveT = 11; radio('breaks', { who: 'iki', dir: w }); } }
    },
  };
  return m;
}
