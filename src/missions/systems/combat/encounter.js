// Air combat without a shot: who sits behind whom, for how long, and what that does to him (no DOM, no drawing; Node-testable).
// The player and the other pilots live under the same rule. Three of them (rule.kind):
//   'hold'    five seconds behind somebody and he has lost (the lock lesson, the low fliers)                              HOLD
//   'press'   over the Aegean: everybody has a will, 0 to 100. Whoever has kept one ahead of his nose, close and from behind,
//             for two seconds without a break wears it down, the faster the better he sits; left alone it slowly comes back.
//             An opponent at the end of it wavers: he makes for the line he came over. Let go, he is back (twice at most);
//             followed to the line and over it, he is gone                                                                PRESS
//   'shot'    the exercise's referee: near, on the nose and in the other one's plane of turn, all at the same time        SHOT
//
//   const e = createEncounter({ area: { x, z, r }, rule, on: { held(by, who), left(who), back(who), waver(who), beaten(who, by) } })
//   const u = e.add({ id, side, craft, brain?, ward?, lives?, weight?, fuel? })     craft: an aircraft of src/missions/systems/air or air.player
//     safe: true   nobody can hold it (a teacher, a machine that is only watched)      idle: true   it holds nobody
//   e.revive(u)  back in the round (the exercise's regeneration area)      e.ease(u, s)  s seconds taken off what anybody has on it
//   e.step(dt)   u.held s (the longest anybody has it) · u.holder · u.holds s (what it has on its own quarry) · u.quarry · u.out
//                u.shot s (the best aim it has now, 'shot') · u.will · u.stage 'push' | 'fight' | 'waver' · u.spent (he will not come back) · u.took (what it wore off the others) · u.least (the lowest his will has been)
import { Vector3 } from 'three';
import { clamp } from '../../util.js';
import { geometry } from '../air/pilots.js';

export const HOLD = {
  kind: 'hold',
  need: 5,                   // s behind the other one
  near: 200, far: 3000,      // m: closer is a collision, farther is not "behind him" yet
  off: 20,                   // deg off the nose
  tail: 50,                  // deg off the other one's tail
  drain: 0.8,                // s lost per second outside the cone: a short slip costs little
  grace: 6,                  // s nobody can hold an aircraft that was just caught (lives)
  edge: 6,                   // s outside the area before an aircraft that has been in it counts as gone (once the player is there)
  anew: 25,                  // s, at most, that one who came back cannot be held while somebody waits behind him: he is won anew
};
// (all e: what makes a fight of six to nine minutes, tests/missions-tr-savas.test.mjs)
export const PRESS = {
  ...HOLD, kind: 'press', drain: 3,
  settle: 2,                 // s without a break before it tells on him
  rate: 9,                   // of 100, per second, sitting as well as one can: five seconds in all take about a fifth
  rest: 3, heal: 1.2,        // left alone for so many s, so much comes back per second
  waver: 35,                 // below it he makes for the line
  alone: 11,                 // s nobody follows him before he thinks better of it
  again: [68, 54],           // with so much he comes back, the first and the second time; no third
  bingo: 1900,               // kg: with less he does not come back once he has turned, and gathers no new will
  own: 40,                   // so much the player has to have worn off them himself before one of his side can finish anybody
};
export const SHOT = {
  ...HOLD, kind: 'shot', drain: 2,
  aim: 2.2,                  // s with everything right at the same time (together, not in one piece: lose, below)
  reach: 1200, nose: 7, side: 60,   // m; deg off the nose; deg off the other one's tail
  plane: 45,                 // deg between his lift and the attacker's: turning the way he turns
  lose: 0.7,                 // s lost per second while something is wrong
  lone: 25, slow: 0.25,      // s the player has kept away from them all: from then on his wingman, one against two, gets there four times as slowly
};

const g = { range: 0, off: 0, aspect: 0, closure: 0 }, up = new Vector3(), at = new Vector3();

/** How well one sits behind another, 0.25 to 1: best at 350 to 1,300 m, straight behind, on the nose. */
export function quality(o, rule = PRESS) {
  const near = o.range < 350 ? 0.6 + 0.4 * clamp((o.range - rule.near) / (350 - rule.near), 0, 1) : 1 - 0.6 * clamp((o.range - 1300) / (rule.far - 1300), 0, 1);
  return Math.max(0.25, near * (1 - 0.3 * clamp(o.off / rule.off, 0, 1)) * (1 - 0.35 * clamp(o.aspect / rule.tail, 0, 1)));
}
/** The lift of both leans the same way, seen along the line between them (deg between them). */
function planes(a, b) {
  at.copy(b.pos).sub(a.pos).normalize();
  up.set(0, 1, 0).applyQuaternion(a.quat); up.addScaledVector(at, -up.dot(at)).normalize();
  const x = up.x, y = up.y, z = up.z;
  up.set(0, 1, 0).applyQuaternion(b.quat); up.addScaledVector(at, -up.dot(at)).normalize();
  return Math.acos(clamp(up.x * x + up.y * y + up.z * z, -1, 1)) * 57.29578;
}

export function createEncounter({ area = null, on = {}, rule = HOLD } = {}) {
  const units = [], press = rule.kind === 'press', shot = rule.kind === 'shot';
  const e = {
    units, area, rule, t: 0, lone: 0, press, shots: shot,
    add(o) {
      const u = { lives: 1, side: 'red', brain: null, ward: false, player: false, safe: false, idle: false, pause: 0, away: null, weight: 1, fuel: Infinity, ...o,
        out: false, held: 0, holder: null, holds: 0, quarry: null, free: 0, anew: 0, chased: false, outside: 0, on: [], index: units.length,
        will: 100, cap: 100, least: 100, stage: 'push', spent: false, backs: 0, calm: 0, alone: 0, followed: false, took: 0, aim: null, move: '', at: [], shot: 0, by: null };
      units.push(u);
      return u;
    },
    clear() { units.length = 0; e.t = e.lone = 0; },
    /** Is b in a's cone? A wider one for the player: he has no trigger to tell when it counts. */
    inCone(a, b, out = g) {
      geometry(a.craft, b.craft, out);
      const k = a.player ? 1.25 : 1;
      return out.range > rule.near && out.range < rule.far && out.off < rule.off * k && out.aspect < rule.tail * k;
    },
    /** 'shot': near, on the nose, and turning with him (o: the geometry of a and b). */
    good(a, b, o = g) { const k = a.player ? 1.25 : 1; return o.range > rule.near && o.range < rule.reach && o.off < rule.nose * k && o.aspect < rule.side && planes(a.craft, b.craft) < rule.plane * k; },
    /** Metres inside (+) or outside (−) the area's edge. */
    margin(c) { return area ? area.r - Math.hypot(c.pos.x - area.x, c.pos.z - area.z) : Infinity; },
    alive(side) { let n = 0; for (const u of units) if (u.side === side && !u.out && !u.ward) n++; return n; },
    /** Out of the round: it leaves, and nobody can hold it any more. */
    retire(u) { u.out = true; u.held = u.holds = 0; u.holder = u.quarry = null; u.on.fill(0); u.at.fill(0); for (const x of units) { x.on[u.index] = x.at[u.index] = 0; if (x.quarry === u) { x.quarry = null; x.holds = 0; } } },
    revive(u) { u.out = false; u.came = false; u.outside = 0; u.free = rule.grace; u.anew = rule.anew; if (on.back) on.back(u); },
    /** Time won, not the lock broken: half a second of it always stays; 'press': he has to settle behind u again. */
    ease(u, s) { for (const a of units) { const t = a.on[u.index] || 0; if (t > 0.5) a.on[u.index] = press ? 0 : Math.max(0.5, t - s); } },
    step(dt) {
      if (!(dt > 0)) return;
      e.t += dt; e.lone += dt;
      for (const u of units) { u.held = 0; u.holder = null; u.holds = 0; u.quarry = null; u.shot = 0; u.followed = false; u.calm += dt; if (u.anew > 0) u.anew -= dt; if (u.free > 0 && !(u.chased && u.anew > 0)) u.free -= dt; u.chased = false; }
      for (const a of units) {
        if (a.out || a.ward || a.idle || !a.craft.alive) continue;
        for (const b of units) {
          if (b.side === a.side || b.out || b.safe || !b.craft.alive) continue;
          const i = b.index, cone = e.inCone(a, b), inside = cone && b.free <= 0 && a.free <= 0;
          if (cone) b.chased = true;
          if (g.range < 7500 && g.off < 55 && g.aspect < 105) b.followed = true;
          if ((a.player || b.player) && g.range < 5000 && g.off < 75) e.lone = 0;
          const t = a.on[i] = clamp((a.on[i] || 0) + (inside ? dt : -rule.drain * dt), 0, press || shot ? 5 : rule.need);
          if (shot) {
            const q = a.at[i] = clamp((a.at[i] || 0) + (inside && e.good(a, b) ? dt * (e.lone > rule.lone && a.side === 'tr' && !a.player ? rule.slow : 1) : -rule.lose * dt), 0, rule.aim);
            if (q > a.shot) a.shot = q;
            if (q >= rule.aim) b.by = a;
          }
          if (press && inside && t >= rule.settle) {
            let w = Math.max(0, Math.min(b.will, rule.rate * quality(g, rule) * a.weight * dt));
            if (!a.player && a.side === 'tr' && units[0].player && units[0].took < rule.own) w = Math.max(0, Math.min(w, b.will - rule.waver - 3));      // (nobody wins it for him)
            b.will -= w; b.calm = 0; a.took += w; if (b.will < b.least) b.least = b.will;
            if (b.will <= 0 && w > 0) { b.by = a; }
          }
          if (t > a.holds) { a.holds = t; a.quarry = b; }
          if (t > b.held) { b.held = t; b.holder = a; }
        }
      }
      for (const b of units) {
        if (b.out) continue;
        if (press) { minds(b, dt); continue; }
        if (shot ? b.by : b.held >= rule.need) {
          const by = b.by || b.holder; b.by = null;
          b.lives--;
          if (b.lives > 0) { b.free = rule.grace; b.held = 0; for (const a of units) a.on[b.index] = a.at[b.index] = 0; } else e.retire(b);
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

  /** 'press': what is left of his will, and what he makes of it. */
  function minds(b, dt) {
    if (b.calm > rule.rest && b.will < b.cap && !(b.fuel < rule.bingo)) b.will = Math.min(b.cap, b.will + rule.heal * dt);
    const c = b.craft, foe = !b.player && b.side !== 'tr';
    if (Number.isFinite(b.fuel) && !b.player) b.fuel -= (0.15 + 0.85 * (c.throttle || 0) + 3.4 * (c.burner || 0)) * dt;      // kg/s at about 5,000 m (F110: 0.75 and 2 lb/lbf/h)
    if (!foe) { if (b.will <= 0 && b.by) { const by = b.by; b.by = null; if (on.beaten) on.beaten(b, by); } return; }
    const m = e.margin(c);
    if (m >= 0) b.came = true;
    if (b.stage !== 'waver') {
      if (b.will <= rule.waver) { b.stage = 'waver'; b.alone = 0; if (b.fuel < rule.bingo) b.spent = true; if (on.waver) on.waver(b); }
      return;
    }
    if (b.will <= 0 || b.backs >= rule.again.length) b.spent = true;
    b.alone = b.followed ? 0 : b.alone + dt;
    if (!b.spent && b.alone > rule.alone && m > 1500) { b.cap = b.will = rule.again[b.backs++]; b.stage = 'fight'; if (on.back) on.back(b); return; }
    if (b.came && m < 0) { e.retire(b); if (on.left) on.left(b); }
  }
  return e;
}
