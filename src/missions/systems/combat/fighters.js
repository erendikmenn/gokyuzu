// The other fighter pilots: a brain (src/missions/systems/air/craft.js `want`) that turns, chases, breaks and runs. It sees the
// others a moment late, aims a little wide and tires; what its aircraft can do is the air system's business, so it never
// turns tighter than the same aircraft would in the player's hands. No allocation after it is made.
//
//   const brain = fighter(unit, encounter, { level: 'acemi' | 'kolay' | 'kirmizi' | 'takim' | 'orta' | 'usta' | 'zor', prey?, home?, key? })
//     prey  a unit it goes for first (the escorted aircraft) · home { x, z } where it turns to when it leaves
//     key { x, z }   where he is bound for while nobody bothers him (encounter.js 'press'); wavering he makes for home
//     regen { x, z, r }   beaten, it flies there and is back in the round (the exercise's regeneration area)
//   brain.skill(level)    from now on he flies like that · unit.pause s, unit.away craft: he lets go and opens the distance from it
//   brain.mode   'push' | 'join' | 'chase' | 'defend' | 'rest' | 'lapse' | 'waver' | 'leave'   (tests, tools)
//   unit.move    what he does about somebody behind him: 'sag' | 'sol' (a hard turn), 'makas' (scissors), 'asagi' (a spiral
//                down), 'yukari' (up and over), 'uzak' (burner and away); '' when nobody is there
import { Vector3 } from 'three';
import { DEG, KT, clamp } from '../../util.js';
import { geometry } from '../air/pilots.js';

// react s behind what happens · g, breakG what he pulls in a chase, in a break · kt his fighting speed · wander deg his aim
// strays · notice s until he sees somebody behind him · tire share of the g gone after 12 s of hard turning · lead how
// well he cuts the corner, 0..1 · low m above the ground he does not go under · slip s of hard turning between two mistakes,
// lapse s how long one lasts (all e: set by tests/missions-tr-savas.test.mjs)
export const LEVELS = {
  ders: { react: 1.3, g: 3.3, breakG: 4.5, kt: 400, wander: 6, notice: 3, tire: 0.4, lead: 0.1, low: 1500, slip: 9, lapse: 2.5 },     // a teacher who lets go of a good turn
  ders2: { react: 1.15, g: 4.3, breakG: 4.8, kt: 390, wander: 7, notice: 2.4, tire: 0.42, lead: 0.2, low: 1500, slip: 9, lapse: 3 },
  ders3: { react: 0.87, g: 5.3, breakG: 5.8, kt: 422, wander: 4.5, notice: 1.5, tire: 0.29, lead: 0.42, low: 1300, slip: 17, lapse: 2.25 },
  lider: { react: 0.6, g: 6.2, breakG: 7, kt: 422, wander: 3, notice: 1.5, tire: 0.29, lead: 0.65, low: 1500, slip: 17, lapse: 2.25 },      // the player's leader: the same whoever they meet
  acemi: { react: 0.87, g: 5.3, breakG: 6.04, kt: 416, wander: 4.92, notice: 1.72, tire: 0.31, lead: 0.44, low: 1260, slip: 14, lapse: 2.36 },
  kolay: { react: 0.74, g: 5.75, breakG: 6.6, kt: 428, wander: 3.98, notice: 1.41, tire: 0.26, lead: 0.55, low: 1152, slip: 15.8, lapse: 2.16 },
  kirmizi: { react: 0.69, g: 5.92, breakG: 6.82, kt: 432, wander: 3.62, notice: 1.29, tire: 0.24, lead: 0.59, low: 1110, slip: 16.5, lapse: 2.08 },      // the exercise's, one against one: he wins a round now and then, a beginner still gets his
  takim: { react: 0.65, g: 6.1, breakG: 7.03, kt: 437, wander: 3.26, notice: 1.18, tire: 0.23, lead: 0.63, low: 1068, slip: 17.2, lapse: 2.01 },        // the same with a wingman on each side
  orta: { react: 0.61, g: 6.22, breakG: 7.19, kt: 440, wander: 3.0, notice: 1.09, tire: 0.21, lead: 0.66, low: 1038, slip: 17.7, lapse: 1.95 },
  usta: { react: 0.39, g: 7, breakG: 8.15, kt: 460, wander: 1.38, notice: 0.56, tire: 0.13, lead: 0.85, low: 852, slip: 20.8, lapse: 1.61 },      // who comes for the reconnaissance aircraft
  zor: { react: 0.31, g: 7.3, breakG: 8.52, kt: 468, wander: 0.76, notice: 0.36, tire: 0.1, lead: 0.92, low: 780, slip: 22, lapse: 1.48 },
};
const SPENT = 25;      // s (e)
const ease = (dt, t) => 1 - Math.exp(-dt / t);
const los = new Vector3(), dir = new Vector3(), v = new Vector3(), gap = new Vector3(), A = { range: 0, off: 0, aspect: 0, closure: 0 }, B = { range: 0, off: 0, aspect: 0, closure: 0 };

export function fighter(unit, enc, { level = 'orta', prey = null, home = null, regen = null, key = null } = {}) {
  let L = LEVELS[level], line = 0, jink = 0, idle = 0, set = 0, gone = 0;      // (gone: s since he gave it up for good; idle: s nobody has been behind anybody; set: s he is bound for the key, whoever is near)
  const seen = new Vector3(), way = new Vector3();      // (line: s in one direction, along `way`)
  let man = '', manT = 0, manS = 1, manA = 0, bold = 0, straight = 0, run = 0;      // the manoeuvre, its rest, its side, its age; how long nobody bothers him; how long he has flown straight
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
    if (unit.order && !unit.order.out && enc.t < unit.until) return unit.order;      // (somebody needs him there)
    for (const u of enc.units) {
      if (u.side === unit.side || u.out || !u.craft.alive || (u.ward && u !== prey)) continue;
      geometry(c, u.craft, A);
      let k = A.range / 1000 + A.off / 40 + (u === target ? -1.2 : 0) + (u === prey ? -9 : 0);
      for (const m of enc.units) {
        if (m === unit || m.side !== unit.side || m.out) continue;
        if (m.aim === u) k += 3;
        if (u.quarry === m && u.holds > 0.5) k -= m.will < 55 ? 9 : 5;
      }
      if (enc.press && unit.side === 'tr') k += u.stage === 'push' ? -8 : u.stage === 'waver' ? -4 : 0;      // the leader: the one nobody holds up; his own one he sees out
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
  /** Nobody goes under it: over the exercise ground the referee's floor counts for everybody. */
  const bottom = () => (enc.shots ? Math.max(L.low, 1500) : L.low);
  /** Fly along `dir` (a unit vector): a point ahead, never into the ground or out of the area. */
  function go(c, g, kt, ab = true) {
    const w = c.want, m = enc.area && !unit.out && unit.stage !== 'waver' ? enc.margin(c) : Infinity;
    if (m < 4500) {   // turn back towards the middle, the harder the nearer the edge
      const k = clamp(1 - m / 4500, 0, 1), dx = enc.area.x - c.pos.x, dz = enc.area.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
      dir.x = dir.x * (1 - k) + dx / d * k * 1.4; dir.z = dir.z * (1 - k) + dz / d * k * 1.4;
    }
    apart(c);
    // the height he needs to come out of this dive, at the g he is ready to pull for it
    const V = c.vel.length() || 1, sink = -c.vel.y / V, pull = Math.max(g, L.breakG);
    const need = sink > 0 ? V * V * (1 - Math.sqrt(Math.max(0, 1 - sink * sink))) / (9.81 * (pull - 1)) + sink * V * 2 : 0;
    const over = c.pos.y - Math.max(c.ground || 0, (c.high || 0) - c.T.agl) - bottom() - need;
    if (over < 700) {   // the turn waits: wings level first, then everything into the pull
      const k = clamp(1 - over / 700, 0, 1), vh = Math.hypot(c.vel.x, c.vel.z) || 1;
      dir.x += (c.vel.x / vh - dir.x) * k; dir.z += (c.vel.z / vh - dir.z) * k; dir.y = Math.max(dir.y, 0) * (1 - k) + 0.3 * k;
      if (over < 0) g = pull;
    }
    if (c.pos.y > (enc.press ? 7000 : 9000)) dir.y = Math.min(dir.y, -0.05);
    dir.normalize();
    w.at = null; w.hdg = null; w.bank = 0; w.floor = true; w.hand = 1;
    w.x = c.pos.x + dir.x * 4000; w.y = c.pos.y + dir.y * 4000; w.z = c.pos.z + dir.z * 4000;
    w.g = g; w.kt = kt; w.ab = ab;
  }

  /** Nobody of his side is left in the area: he thinks twice before he goes on. */
  function alone() { for (const m of enc.units) if (m !== unit && m.side === unit.side && !m.out && m.stage !== 'waver') return false; return true; }
  /** Break into the one behind; too slow for it: nose down and gather speed. s: the side when he is dead astern (the one the radio called). */
  function into(c, V, tired, s = side) {
    los.copy(threat.craft.pos).sub(c.pos);
    dir.copy(los).multiplyScalar(1 / (los.length() || 1));
    v.copy(c.vel).multiplyScalar(1 / V);
    if (dir.dot(v) < -0.94) { dir.x += -v.z * s * 0.6; dir.z += v.x * s * 0.6; }   // dead astern: to one side
    dir.y = clamp(dir.y, -0.25, 0.3) - (c.kt < 330 ? 0.3 : 0.05);
    go(c, (c.kt < 290 ? 0.7 : 1) * L.breakG * tired, 480);
  }
  /** What to do about him: depends on how near he is, on the speed and the height there are, and on the pilot's mood. */
  function plan(c, V) {
    const r = c.random(), R = los.copy(threat.craft.pos).sub(c.pos).length(), high = c.pos.y - (c.ground || 0) - bottom();
    v.copy(c.vel).multiplyScalar(1 / V);
    manS = -v.z * los.x + v.x * los.z > 0 ? 1 : -1; if (Math.abs(-v.z * los.x + v.x * los.z) < R * 0.12) manS = c.random() < 0.5 ? -1 : 1;     // to his side; dead astern: either
    manA = 0;
    if (R > 2300 && c.kt > 330 && r < 0.45) { man = 'uzak'; manT = 6 + 5 * c.random(); }
    else if (R < 1400 && r < 0.38) { man = 'makas'; manT = 6 + 4 * c.random(); }
    else if (high > 2200 && (r < 0.68 || c.kt < 330)) { man = 'asagi'; manT = 6 + 4 * c.random(); }
    else if (c.kt > 385 && r < 0.84) { man = 'yukari'; manT = 8; }
    else { man = manS > 0 ? 'sag' : 'sol'; manT = 5 + 4 * c.random(); }
    unit.move = man;
  }
  function evade(c, dt, V, tired) {
    brain.mode = 'defend'; straight = bold = 0; if (unit.stage === 'push') unit.stage = 'fight';
    if ((manT -= dt) <= 0) plan(c, V);
    manA += dt;
    v.copy(c.vel).multiplyScalar(1 / V);
    const h = Math.hypot(v.x, v.z) || 1, rx = -v.z / h, rz = v.x / h, g = L.breakG * tired;      // (right of his path)
    if (man === 'makas') {      // one way, then the other, slow: whoever is faster ends up in front
      const s = Math.floor(manA / 2.6) % 2 ? -manS : manS;
      dir.set(v.x / h * 0.5 + rx * s, 0.12, v.z / h * 0.5 + rz * s).normalize(); go(c, g, 300, c.kt < 270);
    } else if (man === 'asagi') {      // round and down: height is speed
      dir.set(v.x / h * 0.25 + rx * manS, -0.55, v.z / h * 0.25 + rz * manS).normalize(); go(c, g, 450);
    } else if (man === 'yukari') {      // up, then over the top and down behind him
      if (manA < 3.2) dir.set(v.x / h * 0.75, 0.8, v.z / h * 0.75).normalize();
      else { los.copy(threat.craft.pos).sub(c.pos).normalize(); dir.set(los.x + rx * manS * 0.3, Math.min(los.y, 0) - 0.15, los.z + rz * manS * 0.3).normalize(); }
      go(c, g, 480);
    } else if (man === 'uzak') {      // burner, nose a little down, then into him
      if (manT > 3) { dir.set(v.x / h + rx * manS * 0.25, -0.1, v.z / h + rz * manS * 0.25).normalize(); go(c, 3, 540); } else into(c, V, tired, manS);
    } else into(c, V, tired, manS);
  }
  /** The fight has gone out of him: towards the line; never long in one direction while he is followed. */
  function away(c, dt, V, tired) {
    brain.mode = 'waver';
    if (home) dir.set(home.x - c.pos.x, 0, home.z - c.pos.z).normalize(); else dir.set(c.pos.x - enc.area.x, 0, c.pos.z - enc.area.z).normalize();
    straight += dt;
    const T = 11 + 5 * (p1 % 1), k = straight % (T + 5);
    if (k > T) { const s = Math.floor(straight / (T + 5)) % 2 ? -1 : 1, x = dir.x; dir.x += -dir.z * s * 1.3; dir.z += x * s * 1.3; dir.normalize(); }      // a look over the shoulder
    dir.y = clamp((4200 - c.pos.y) / 7000, -0.12, 0.12);
    go(c, k > T ? 4.5 * tired : 3, unit.followed ? 530 : 440, unit.followed);
  }

  const brain = (c, dt) => {
    if (fresh || c.t < last) { fresh = false; p1 = c.random() * 6.3; p2 = c.random() * 6.3; side = c.random() < 0.5 ? -1 : 1; think = 0; threat = null; alarm = hard = rest = lapse = manT = bold = straight = run = line = jink = idle = set = gone = 0; way.copy(c.vel); man = unit.move = ''; slip = L.slip; target = null; unit.aim = null; seen.copy(c.vel); }
    last = c.t;
    const V = Math.max(60, c.vel.length());

    if (unit.out) {   // beaten or gone: straight home, nobody follows
      brain.mode = 'leave';
      if (regen) {
        const dx = regen.x - c.pos.x, dz = regen.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
        if (d < regen.r) { enc.revive(unit); think = 0; threat = target = null; alarm = hard = rest = 0; return; }
        dir.set(dx / d, clamp((5200 - c.pos.y) / 6000, -0.15, 0.15), dz / d); go(c, 4, 480, false); return;
      }
      if (home) dir.set(home.x - c.pos.x, 0, home.z - c.pos.z); else if (enc.area) dir.set(c.pos.x - enc.area.x, 0, c.pos.z - enc.area.z); else dir.copy(c.vel).setY(0);
      dir.normalize();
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

    if (enc.press) {
      // nobody keeps one direction for long with somebody behind him, however far (12° is a straight line to look at)
      if (unit.followed && c.vel.angleTo(way) < 0.21) line += dt; else { line = 0; way.copy(c.vel); }
      if (line > 26) { line = 0; jink = 4; side = -side; }
      if (jink > 0 && !threat) { jink -= dt; dir.copy(c.vel).multiplyScalar(1 / V); const x = dir.x; dir.x += -dir.z * side * 1.3; dir.z += x * side * 1.3; dir.y = clamp(dir.y, -0.1, 0.1); go(c, 4.5 * tired, L.kt + 30); return; }
      const waver = unit.stage === 'waver';
      if (waver) run -= dt; gone = waver && unit.spent ? gone + dt : 0;
      if (threat && alarm > L.notice && !(waver && (run > 0 || gone > SPENT))) {      // (wavering: one turn, then on towards the line; who will not come back soon has had enough of turning)
        evade(c, dt, V, tired);
        if (waver && manT < dt * 1.5) { run = 14 + 6 * c.random(); manT = 0; man = unit.move = ''; }
        return;
      }
      if (man) { man = unit.move = ''; manT = 0; }
      if (waver) { away(c, dt, V, tired); return; }
      straight = 0;
      if (key) {   // on his way; whoever is near and ahead is met, whoever has let go of him is forgotten
        const near = target ? target.craft.pos.distanceTo(c.pos) : 1e9;
        if (target) geometry(c, target.craft, A);
        // he has not come to fly circles below somebody who stays out of reach: after a while without a fight he goes where he was going
        idle = threat || unit.held > 0 || unit.holds > 0 ? 0 : idle + dt; if (idle > 90) { idle = 0; set = 40; unit.stage = 'push'; }
        if (set > 0) set = threat ? 0 : set - dt;
        bold = threat || (near < 5200 && A.off < 75) || near < 2600 ? 0 : bold + dt;
        if (unit.stage === 'fight' && bold > (alone() ? 28 : 15)) unit.stage = 'push';
        if (unit.stage === 'push' && set <= 0 && (threat || (near < 6500 && A.off < 60))) { unit.stage = 'fight'; bold = 0; }
        if (unit.stage === 'push') {
          brain.mode = 'push';
          dir.set(key.x - c.pos.x, 0, key.z - c.pos.z).normalize(); dir.y = clamp((5000 - c.pos.y) / 6000, -0.15, 0.15);
          go(c, 4, L.kt + 15); return;
        }
      }
    } else if (threat && alarm > L.notice) { if (enc.shots) evade(c, dt, V, tired); else { brain.mode = 'defend'; into(c, V, tired); } return; } else if (man) { man = unit.move = ''; manT = 0; }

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
    los.copy(target.craft.pos).addScaledVector(target.craft.vel, enc.shots ? 0.1 : -L.react * 0.35);
    if (A.range > 5000) { brain.mode = 'join'; los.addScaledVector(seen, clamp(A.range / Math.max(150, A.closure), 0, 12) * L.lead); }
    else {
      brain.mode = 'chase';
      // behind him: a little inside his turn while far, his wake when near; meeting him: pass beside, then turn
      const t = (A.aspect > 120 && A.range < 2200) || (enc.shots && A.range < 1500 && A.aspect < 75) ? 0 : A.range > 1500 ? L.lead * clamp((A.range - 1200) / 900, 0, 2) : -0.7 * clamp((1500 - A.range) / 800, 0, 1);
      los.addScaledVector(seen, t);
      if (A.aspect > 120 && A.range < 2200 && A.closure > 150) { los.x += -c.vel.z / V * 260 * side; los.z += c.vel.x / V * 260 * side; }
    }
    dir.copy(los).sub(c.pos).normalize();
    // his hands: the aim wanders slowly
    const k = L.wander * DEG * (enc.shots && A.range < 1800 && A.aspect < 90 ? 0.4 : 1);      // (for the referee's shot he takes care)
    v.set(-dir.z, 0, dir.x);
    dir.addScaledVector(v, k * Math.sin(c.t * 0.53 + p1)); dir.y += k * 0.6 * Math.sin(c.t * 0.41 + p2);
    const tk = target.craft.kt, kt = enc.shots && A.range < 2600 && A.aspect < 100 && A.off > 18 ? clamp(tk - 45, 300, 450) : A.range < 4000 && A.aspect < 90 ? clamp(tk + (A.range - (enc.shots ? 550 : 900)) * 0.06, 250, clamp(tk + (enc.shots ? 90 : 50), 520, 620)) : A.range > 4000 && A.aspect < 90 ? clamp(tk + 110, L.kt + 40, 580) : A.range > 5000 ? (enc.press && A.aspect < 90 ? 560 : L.kt + 40) : L.kt;   // (the exercise: slower he turns inside · nobody runs away from him in a straight line)
    go(c, (c.kt < 320 ? 0.75 : 1) * L.g * tired, kt);
  };
  brain.mode = 'join';
  brain.skill = (id) => { L = LEVELS[id] || L; };
  return brain;
}
