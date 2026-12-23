// Air combat without a shot: who sits behind whom, and for how long (no DOM, no drawing; Node-testable). An aircraft that
// keeps another one ahead of its nose, close and from behind, holds it; five seconds of that and the other one has lost the
// round and leaves. The player and the other pilots live under the same rule.
//
//   const e = createEncounter({ area: { x, z, r }, on: { held(by, who), left(who), back(who) } })
//   const u = e.add({ id, side, craft, brain?, ward?, lives? })     craft: an aircraft of src/missions/systems/air or air.player
//     safe: true   nobody can hold it (a teacher, a machine that is only watched)      idle: true   it holds nobody
//   e.revive(u)  back in the round (the exercise's regeneration area)      e.ease(u, s)  s seconds taken off what anybody has on it
//   e.step(dt)   u.held s (the longest anybody has it) · u.holder · u.holds s (what it has on its own quarry) · u.quarry · u.out
import { clamp } from '../../util.js';
import { geometry } from '../air/pilots.js';

export const HOLD = {
  need: 5,                   // s behind the other one (the owner's list, section 4)
  near: 200, far: 3000,      // m: closer is a collision, farther is not "behind him" yet
  off: 20,                   // deg off the nose
  tail: 50,                  // deg off the other one's tail
  drain: 0.8,                // s lost per second outside the cone: a short slip costs little
  grace: 6,                  // s nobody can hold an aircraft that was just caught (lives)
  edge: 6,                   // s outside the area before an aircraft that has been in it counts as gone (once the player is there)
  anew: 25,                  // s, at most, that one who came back cannot be held while somebody waits behind him: he is won anew
};

const g = { range: 0, off: 0, aspect: 0, closure: 0 };

export function createEncounter({ area = null, on = {}, rule = HOLD } = {}) {
  const units = [];
  const e = {
    units, area, rule, t: 0,
    add(o) {
      const u = { lives: 1, side: 'red', brain: null, ward: false, player: false, safe: false, idle: false, pause: 0, away: null, ...o, out: false, held: 0, holder: null, holds: 0, quarry: null, free: 0, anew: 0, chased: false, outside: 0, on: [], index: units.length };
      units.push(u);
      return u;
    },
    clear() { units.length = 0; e.t = 0; },
    /** Is b in a's cone? A wider one for the player: he has no trigger to tell when it counts. */
    inCone(a, b, out = g) {
      geometry(a.craft, b.craft, out);
      const k = a.player ? 1.25 : 1;
      return out.range > rule.near && out.range < rule.far && out.off < rule.off * k && out.aspect < rule.tail * k;
    },
    /** Metres inside (+) or outside (−) the area's edge. */
    margin(c) { return area ? area.r - Math.hypot(c.pos.x - area.x, c.pos.z - area.z) : Infinity; },
    alive(side) { let n = 0; for (const u of units) if (u.side === side && !u.out && !u.ward) n++; return n; },
    /** Out of the round: it leaves, and nobody can hold it any more. */
    retire(u) { u.out = true; u.held = u.holds = 0; u.holder = u.quarry = null; u.on.fill(0); for (const x of units) { x.on[u.index] = 0; if (x.quarry === u) { x.quarry = null; x.holds = 0; } } },
    revive(u) { u.out = false; u.came = false; u.outside = 0; u.free = rule.grace; u.anew = rule.anew; if (on.back) on.back(u); },
    /** Time won, not the lock broken: half a second of it always stays. */
    ease(u, s) { for (const a of units) { const t = a.on[u.index] || 0; if (t > 0.5) a.on[u.index] = Math.max(0.5, t - s); } },
    step(dt) {
      if (!(dt > 0)) return;
      e.t += dt;
      for (const u of units) { u.held = 0; u.holder = null; u.holds = 0; u.quarry = null; if (u.anew > 0) u.anew -= dt; if (u.free > 0 && !(u.chased && u.anew > 0)) u.free -= dt; u.chased = false; }
      for (const a of units) {
        if (a.out || a.ward || a.idle || !a.craft.alive) continue;
        for (const b of units) {
          if (b.side === a.side || b.out || b.safe || !b.craft.alive) continue;
          const i = b.index, cone = e.inCone(a, b), inside = cone && b.free <= 0 && a.free <= 0;
          if (cone) b.chased = true;
          const t = a.on[i] = clamp((a.on[i] || 0) + (inside ? dt : -rule.drain * dt), 0, rule.need);
          if (t > a.holds) { a.holds = t; a.quarry = b; }
          if (t > b.held) { b.held = t; b.holder = a; }
        }
      }
      for (const b of units) {
        if (b.out) continue;
        if (b.held >= rule.need) {
          const by = b.holder;
          b.lives--;
          if (b.lives > 0) { b.free = rule.grace; b.held = 0; for (const a of units) a.on[b.index] = 0; } else e.retire(b);
          if (on.held) on.held(by, b);
          continue;
        }
        if (area && !b.ward) {
          if (e.margin(b.craft) >= 0) { b.outside = 0; b.came = true; } else if (b.came && (!units[0].player || units[0].came)) b.outside += dt;   // (not on his way in, nor before the player is there)
          if (b.outside > rule.edge && !b.player) { e.retire(b); if (on.left) on.left(b); }
        }
      }
    },
  };
  return e;
}
