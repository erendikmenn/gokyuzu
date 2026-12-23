// The other fighter pilots: a brain (src/missions/systems/air/craft.js `want`) that turns, chases, breaks and runs. It sees the
// others a moment late, aims a little wide and tires; what its aircraft can do is the air system's business, so it never
// turns tighter than the same aircraft would in the player's hands. No allocation after it is made.
//
//   const brain = fighter(unit, encounter, { level: 'kolay' | 'orta' | 'zor', prey?, home? })
//     prey  a unit it goes for first (the escorted aircraft) · home { x, z } where it turns to when it leaves
//     regen { x, z, r }   beaten, it flies there and is back in the round (the exercise's regeneration area)
//   brain.skill(level)    from now on he flies like that · unit.pause s, unit.away craft: he lets go and opens the distance from it
//   brain.mode   'join' | 'chase' | 'defend' | 'rest' | 'lapse' | 'leave'   (tests, tools)
import { Vector3 } from 'three';
import { DEG, KT, clamp } from '../../util.js';
import { geometry } from '../air/pilots.js';

// react s behind what happens · g, breakG what he pulls in a chase, in a break · kt his fighting speed · wander deg his aim
// strays · notice s until he sees somebody behind him · tire share of the g gone after 12 s of hard turning · lead how
// well he cuts the corner, 0..1 · low m above the ground he does not go under · slip s of hard turning between two mistakes,
// lapse s how long one lasts (all e: set by tests/missions-tr-savas.test.mjs)
export const LEVELS = {
  ders: { react: 1.3, g: 3.3, breakG: 4.5, kt: 400, wander: 6, notice: 3, tire: 0.4, lead: 0.1, low: 1500, slip: 9, lapse: 2.5 },     // a teacher who lets go of a good turn
  kolay: { react: 1.15, g: 4.3, breakG: 4.8, kt: 390, wander: 7, notice: 2.4, tire: 0.42, lead: 0.2, low: 1500, slip: 9, lapse: 3 },
  orta: { react: 0.87, g: 5.3, breakG: 5.8, kt: 422, wander: 4.5, notice: 1.5, tire: 0.29, lead: 0.42, low: 1300, slip: 17, lapse: 2.25 },
  zor: { react: 0.5, g: 6.6, breakG: 7.6, kt: 450, wander: 2, notice: 0.8, tire: 0.17, lead: 0.75, low: 900, slip: 14, lapse: 2 },
};
const ease = (dt, t) => 1 - Math.exp(-dt / t);
const los = new Vector3(), dir = new Vector3(), v = new Vector3(), gap = new Vector3(), A = { range: 0, off: 0, aspect: 0, closure: 0 }, B = { range: 0, off: 0, aspect: 0, closure: 0 };

export function fighter(unit, enc, { level = 'orta', prey = null, home = null, regen = null } = {}) {
  let L = LEVELS[level]; const seen = new Vector3();
  let target = null, fresh = true, think = 0, threat = null, alarm = 0, hard = 0, rest = 0, slip = 0, lapse = 0, side = 1, last = -1, p1 = 0, p2 = 0;

  /** Somebody behind me, near enough to matter. */
  function danger(c) {
    let worst = null, best = 1e9;
    for (const u of enc.units) {
      if (u.side === unit.side || u.out || u.ward || !u.craft.alive) continue;
      geometry(u.craft, c, B);
      if (B.range > 4200 || B.off > 40 || B.aspect > 75) continue;
      if (B.range < best) { best = B.range; worst = u; }
    }
    return worst;
  }
  /** The one to go for: near, ahead, not a friend's already, one that sits behind a friend first. */
  function choose(c) {
    let pick = null, best = 1e9;
    for (const u of enc.units) {
      if (u.side === unit.side || u.out || !u.craft.alive || (u.ward && u !== prey)) continue;
      geometry(c, u.craft, A);
      let k = A.range / 1000 + A.off / 40 + (u === target ? -1.2 : 0) + (u === prey ? -9 : 0);
      for (const m of enc.units) {
        if (m === unit || m.side !== unit.side || m.out) continue;
        if (m.aim === u) k += 3;
        if (u.quarry === m && u.holds > 0.5) k -= 5;
      }
      if (k < best) { best = k; pick = u; }
    }
    return pick;
  }
  /** Nobody flies into anybody: when the paths would pass within 90 m in the next seconds, `dir` leans the other way. */
  function apart(c) {
    for (const u of enc.units) {
      if (u === unit || !u.craft.alive) continue;
      gap.copy(u.craft.pos).sub(c.pos);
      if (gap.lengthSq() > 1600 * 1600) continue;
      v.copy(u.craft.vel).sub(c.vel);
      const t = clamp(-gap.dot(v) / Math.max(1, v.lengthSq()), 0, 4);
      gap.addScaledVector(v, t);
      const m = gap.length();
      if (m > 90) continue;
      const k = (1 - m / 90) * (1.6 - t * 0.3);
      if (m > 3) dir.addScaledVector(gap, -k / m); else dir.y += u.index > unit.index ? k : -k;
    }
  }
  /** Fly along `dir` (a unit vector): a point ahead, never into the ground or out of the area. */
  function go(c, g, kt, ab = true) {
    const w = c.want, m = enc.area && !unit.out ? enc.margin(c) : Infinity;
    if (m < 4500) {   // turn back towards the middle, the harder the nearer the edge
      const k = clamp(1 - m / 4500, 0, 1), dx = enc.area.x - c.pos.x, dz = enc.area.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
      dir.x = dir.x * (1 - k) + dx / d * k * 1.4; dir.z = dir.z * (1 - k) + dz / d * k * 1.4;
    }
    apart(c);
    // the height he needs to come out of this dive, at the g he is ready to pull for it
    const V = c.vel.length() || 1, sink = -c.vel.y / V, pull = Math.max(g, L.breakG);
    const need = sink > 0 ? V * V * (1 - Math.sqrt(Math.max(0, 1 - sink * sink))) / (9.81 * (pull - 1)) + sink * V * 2 : 0;
    const over = c.pos.y - Math.max(c.ground || 0, (c.high || 0) - c.T.agl) - L.low - need;
    if (over < 700) {   // the turn waits: wings level first, then everything into the pull
      const k = clamp(1 - over / 700, 0, 1), vh = Math.hypot(c.vel.x, c.vel.z) || 1;
      dir.x += (c.vel.x / vh - dir.x) * k; dir.z += (c.vel.z / vh - dir.z) * k; dir.y = Math.max(dir.y, 0) * (1 - k) + 0.3 * k;
      if (over < 0) g = pull;
    }
    if (c.pos.y > 9000) dir.y = Math.min(dir.y, -0.05);
    dir.normalize();
    w.at = null; w.hdg = null; w.bank = 0; w.floor = true; w.hand = 1;
    w.x = c.pos.x + dir.x * 4000; w.y = c.pos.y + dir.y * 4000; w.z = c.pos.z + dir.z * 4000;
    w.g = g; w.kt = kt; w.ab = ab;
  }

  const brain = (c, dt) => {
    if (fresh || c.t < last) { fresh = false; p1 = c.random() * 6.3; p2 = c.random() * 6.3; side = c.random() < 0.5 ? -1 : 1; think = 0; threat = null; alarm = hard = rest = lapse = 0; slip = L.slip; target = null; unit.aim = null; seen.copy(c.vel); }
    last = c.t;
    const V = Math.max(60, c.vel.length());

    if (unit.out) {   // beaten or gone: straight home, nobody follows
      brain.mode = 'leave';
      if (regen) {
        const dx = regen.x - c.pos.x, dz = regen.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
        if (d < regen.r) { enc.revive(unit); think = 0; threat = target = null; alarm = hard = rest = 0; return; }
        dir.set(dx / d, clamp((5200 - c.pos.y) / 6000, -0.15, 0.15), dz / d); go(c, 4, 480, false); return;
      }
      const h = home || (enc.area ? { x: 2 * c.pos.x - enc.area.x, z: 2 * c.pos.z - enc.area.z } : null);
      if (h) dir.set(h.x - c.pos.x, 0, h.z - c.pos.z).normalize(); else dir.copy(c.vel).setY(0).normalize();
      dir.y = 0.06;
      go(c, 4, 480, false);
      return;
    }

    if (unit.pause > 0) {   // he has made his point: apart again, then from the start
      unit.pause -= dt; brain.mode = 'leave';
      const a = unit.away; if (a) dir.set(c.pos.x - a.pos.x, 0, c.pos.z - a.pos.z).normalize(); else dir.copy(c.vel).setY(0).normalize();
      dir.y = clamp((5000 - c.pos.y) / 6000, -0.15, 0.15);
      go(c, 4, L.kt, false); return;
    }

    if ((think -= dt) <= 0) {
      think = 0.25;
      const d = danger(c);
      if (d !== threat) { threat = d; alarm = d ? Math.min(alarm, 0) : 0; }
      const t = choose(c);
      if (t !== target) { target = t; unit.aim = t; if (t) seen.copy(t.craft.vel); }
    }
    if (threat) alarm += dt;
    hard = c.g > 3.5 ? Math.min(14, hard + dt) : Math.max(0, hard - 1.5 * dt);
    const tired = 1 - L.tire * clamp(hard / 12, 0, 1);

    // his mistakes: now and then he lets go of a hard turn to look round, the oftener the less he has flown (not a teacher)
    if (lapse > 0) {
      lapse -= dt; brain.mode = 'lapse';
      dir.copy(c.vel).multiplyScalar(1 / V); dir.y = clamp(dir.y, -0.12, 0.12);
      go(c, 1.6, L.kt); return;
    }
    if (!unit.safe && c.g > 2.5 && (slip -= dt) <= 0) { lapse = L.lapse * (0.7 + 0.6 * c.random()); slip = L.slip * (0.6 + 0.8 * c.random()); }

    if (threat && alarm > L.notice) {   // break into him; too slow for it: nose down and gather speed
      brain.mode = 'defend';
      los.copy(threat.craft.pos).sub(c.pos);
      const R = los.length() || 1;
      dir.copy(los).multiplyScalar(1 / R);
      v.copy(c.vel).multiplyScalar(1 / V);
      if (dir.dot(v) < -0.94) { dir.x += -v.z * side * 0.6; dir.z += v.x * side * 0.6; }   // dead astern: to one side
      dir.y = clamp(dir.y, -0.25, 0.3) - (c.kt < 330 ? 0.3 : 0.05);
      go(c, (c.kt < 290 ? 0.7 : 1) * L.breakG * tired, 480);
      return;
    }

    if (!target) { brain.mode = 'rest'; dir.copy(c.vel).setY(0).normalize(); if (enc.area) dir.y = clamp((5000 - c.pos.y) / 6000, -0.2, 0.2); go(c, 3, L.kt, false); return; }

    geometry(c, target.craft, A);
    if (rest > 0 || (c.kt < 270 && A.range > 900)) {   // too slow to turn: unload, burner, a shallow dive
      if (rest <= 0) rest = 3;
      rest -= dt;
      brain.mode = 'rest';
      dir.copy(c.vel).multiplyScalar(1 / V); dir.y = clamp(dir.y, -0.3, -0.12);
      go(c, 1.5, 480);
      return;
    }

    // where he was heading a moment ago, not where he is heading now
    seen.lerp(target.craft.vel, ease(dt, L.react));
    los.copy(target.craft.pos).addScaledVector(target.craft.vel, -L.react * 0.35);
    if (A.range > 5000) { brain.mode = 'join'; los.addScaledVector(seen, clamp(A.range / Math.max(150, A.closure), 0, 12) * L.lead); }
    else {
      brain.mode = 'chase';
      // behind him: a little inside his turn while far, his wake when near; meeting him: pass beside, then turn
      const t = A.aspect > 120 && A.range < 2200 ? 0 : A.range > 1500 ? L.lead * clamp((A.range - 1200) / 900, 0, 2) : -0.7 * clamp((1500 - A.range) / 800, 0, 1);
      los.addScaledVector(seen, t);
      if (A.aspect > 120 && A.range < 2200 && A.closure > 150) { los.x += -c.vel.z / V * 260 * side; los.z += c.vel.x / V * 260 * side; }
    }
    dir.copy(los).sub(c.pos).normalize();
    // his hands: the aim wanders slowly
    const k = L.wander * DEG;
    v.set(-dir.z, 0, dir.x);
    dir.addScaledVector(v, k * Math.sin(c.t * 0.53 + p1)); dir.y += k * 0.6 * Math.sin(c.t * 0.41 + p2);
    const tk = target.craft.kt, kt = A.range < 4000 && A.aspect < 90 ? clamp(tk + (A.range - 900) * 0.06, 250, clamp(tk + 50, 520, 620)) : A.range > 4000 && A.aspect < 90 ? clamp(tk + 90, L.kt + 40, 560) : A.range > 5000 ? L.kt + 40 : L.kt;   // (nobody runs away from him in a straight line)
    go(c, (c.kt < 320 ? 0.75 : 1) * L.g * tired, kt);
  };
  brain.mode = 'join';
  brain.skill = (id) => { L = LEVELS[id] || L; };
  return brain;
}
