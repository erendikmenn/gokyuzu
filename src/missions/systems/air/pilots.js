// The pilots of the other aircraft: brains that set `want` (craft.js) once per step. Each is made once and allocates
// nothing after that; what it remembers stays in its closure, so the same mission flies the same way every time.
//
//   level({ hdg, alt, kt })                       straight on
//   route([{ x, z, alt?, kt? }], { alt, kt, loop? })         from point to point, then on along the last leg
//   gentle(brain)                                 the same, flown by a leader with others on his wings
//   circle({ x, z, r, dir, alt, kt })             round a point (racetracks and holds: route with loop)
//   wing(lead, slot, o)                           a place in formation, kept the way people keep it; `lead` is a craft or air.player
//   slotOf(form, i, lead, wing, gap?)             the place of number i + 2 in 'fingertip' | 'echelon-right' | 'echelon-left' | 'route' | 'trail'
//   takeoff(go, then, { hdg })                     off a runway once go() says so (place it there with `ground`), then the next brain
//   land({ x, z, hdg, y })                         down the last kilometres to a runway end: gear, flaps, flare, roll-out
// Set on a brain: brain.done (a route's end reached), wing's brain.gap (m from its place), brain.set(slot) for another place.
import { Vector3 } from 'three';
import { DEG, clamp, bearing, wrap180 } from '../../util.js';

const ease = (dt, t) => 1 - Math.exp(-dt / t);
function goHeading(w, hdg, alt, kt) { w.x = w.y = w.z = null; w.at = null; w.hdg = hdg; w.alt = alt; if (kt != null) w.kt = kt; }

/** The heading that makes good a track in the wind (deg). */
export function crab(c, track) {
  const b = track * DEG, v = Math.max(20, c.kt * 0.514);
  return track - Math.asin(clamp(((c.vel.x - c.va.x) * Math.cos(b) + (c.vel.z - c.va.z) * Math.sin(b)) / v, -0.7, 0.7)) / DEG;
}

/** A leader with others on his wings flies like one: he rolls slowly, climbs gently. gentle(brain) → brain. */
export function gentle(brain, { rate = 18, hand = 0.6, climb = 10, g = 2 } = {}) {
  const b = (c, dt, s) => { brain(c, dt, s); const w = c.want; w.rate = rate; w.hand = hand; w.climb = climb; w.g = g; };
  b.inner = brain;
  return b;
}

export function level({ hdg, alt, kt }) {
  return (c) => goHeading(c.want, hdg, alt, kt);
}

export function route(points, { alt, kt, loop = false } = {}) {
  let i = 0;
  const next = () => (i < points.length - 1 ? i + 1 : loop ? 0 : -1);
  const brain = (c) => {
    if (brain.done) return;
    let p = points[i];
    const j = next(), q = j < 0 ? null : points[j], dx = p.x - c.pos.x, dz = p.z - c.pos.z, d = Math.hypot(dx, dz), v = Math.max(20, c.kt * 0.514);
    // the turn begins as early as its circle needs it; a point that lies behind counts as reached
    let r = v * 2;
    if (q) {
      const turn = Math.min(130, Math.abs(wrap180(bearing(p.x, p.z, q.x, q.z) - bearing(c.pos.x, c.pos.z, p.x, p.z)))) * DEG;
      r += v * v / (9.8 * Math.tan((c.T.bank || 65) * DEG)) * Math.tan(turn / 2) + (c.T.bank ? v * 3 : 0);
    }
    if (d < r || (d < Math.max(v * 30, v * v / 2.4) && dx * c.vel.x + dz * c.vel.z < 0)) {
      if (j < 0) { brain.done = true; return; }
      i = j; p = q;
    }
    goHeading(c.want, crab(c, bearing(c.pos.x, c.pos.z, p.x, p.z)), p.alt ?? alt ?? c.pos.y, p.kt ?? kt);
  };
  brain.done = false;
  brain.leg = () => i;
  return brain;
}

/** go(c) → true: the brakes are let go. Gear up at 20 m, then `then` from 150 m on (or 280 kt). */
export function takeoff(go, then, { hdg, alt = 1500 } = {}) {
  const b = (c, dt, s) => {
    const w = c.want;
    if (b.up) return then(c, dt, s);
    if (!b.go && !(b.go = go(c))) { w.kt = 0; w.hdg = hdg; return; }
    goHeading(w, hdg, c.deck + alt, 320); w.climb = 14; w.g = 2; w.hand = 0.6; w.floor = false; w.ab = true;
    if (c.rolling) return;
    const h = c.pos.y - c.deck;
    if (h > 20) { w.gear = 0; w.flaps = 0; }
    if (h > 150 || c.kt > 280) { b.up = true; w.climb = w.g = null; w.hand = 1; w.floor = true; }
  };
  b.go = b.up = false;
  return b;
}

/** A straight 3° approach; the last metres as a pilot flies them. */
export function land({ x, z, hdg, y }, { kt = null } = {}) {
  const sx = Math.sin(hdg * DEG), sz = -Math.cos(hdg * DEG);
  return (c) => {
    const w = c.want, T = c.T, dx = c.pos.x - x, dz = c.pos.z - z, d = -(dx * sx + dz * sz), off = dx * -sz + dz * sx, h = c.pos.y - T.cg - y;
    const ref = kt ?? Math.sqrt(2 * T.mass * 9.80665 / (1.225 * T.S * T.clflap)) * 1.35 / 0.514444;
    c.deck = y; w.land = true; w.gear = d < 9000 ? 1 : 0; w.flaps = clamp((11000 - d) / 5000, 0, 1); w.floor = false; c.lights.landing = d < 9000;
    if (c.rolling) { w.hdg = hdg; w.kt = 0; return; }
    goHeading(w, crab(c, hdg - clamp(off * (d > 3000 ? 0.05 : 0.12), -35, 35)), null, d > 9000 ? Math.max(ref, 210) : ref);
    // on the slope to a point 300 m in; then hold it off
    const slope = y + T.cg + Math.max(0, d + 300) * 0.0524, flare = 12 + ref * 0.05;
    w.alt = h < flare ? c.pos.y - Math.max(1.0, h * 0.22) / T.kh : slope - 0.0524 * c.vel.length() / T.kh; w.climb = 6; w.g = null; w.hand = 1; w.ab = false; w.bank = 0;
  };
}

/** dir 'left' | 'right': the side the centre is on. */
export function circle({ x, z, r, dir = 'left', alt, kt }) {
  const s = dir === 'left' ? 1 : -1;
  return (c) => {
    const dx = c.pos.x - x, dz = c.pos.z - z, d = Math.hypot(dx, dz) || 1, v = Math.max(40, c.kt * 0.514);
    // the tangent, turned in or out by how far off the circle it is; a little ahead, for the turn takes time to begin
    const lead = Math.min(40, v * (c.T.bank ? 3 : 1) / r / DEG);
    goHeading(c.want, crab(c, bearing(x, z, c.pos.x, c.pos.z) - s * (90 + clamp((d - r) / r * 120, -50, 70) + lead * 0.5)), alt, kt);
  };
}

const HALF = (T) => T.span / 2;
/** back, right, up in metres from the leader (aircraft or types of types.js); close places hang on his wings, loose ones on the horizon. */
export function slotOf(form, i, lead, wing, gap = null) {
  const kind = (x) => (typeof x.T === 'object' ? x.T : x), L = kind(lead), W = kind(wing), wide = HALF(L) + HALF(W), deep = (L.length + W.length) / 2;
  if (form === 'trail') return { back: (deep + (gap ?? 25)) * (i + 1), right: 0, up: -3 * (i + 1), close: false };
  if (form === 'route') {   // two to four spans out, a little behind and below
    const side = i === 0 ? -1 : 1, n = i === 2 ? 2 : 1;
    return { back: (deep * 0.8 + 8) * n, right: side * (wide + (gap ?? 28)) * n, up: -2 * n, close: false };
  }
  const g = gap ?? 1.8, side = form === 'echelon-left' ? -1 : form === 'echelon-right' ? 1 : i === 0 ? -1 : 1;
  const n = form === 'fingertip' ? (i === 2 ? 2 : 1) : i + 1;   // fingertip: two on the left, three on the right, four outside three
  return { back: deep * 0.62 * n, right: side * (wide + g) * n, up: -1.1 * n, close: true };
}

const place = new Vector3(), rgt = new Vector3(), upv = new Vector3(), fwd = new Vector3(), now = new Vector3(), want = new Vector3();
/** Turn of `a` towards `b` about the axis f, rad (all unit, across f). */
const about = (f, a, b) => { rgt.crossVectors(f, a); return Math.atan2(b.dot(rgt), b.dot(a)); };
/**
 * A wingman. He watches his leader and answers a moment later: the leader's turn reaches his hands through two short lags,
 * so he slides out by a metre or two as a roll begins and comes back. He lets very small errors be, and drifts slowly within
 * them. In close formation his place hangs on the leader's wings and tilts with them (a formation loop too), as fast as he
 * can follow; a leader who rolls right round is waited for. Far away he joins: the overtake falls off with the distance.
 * o: { delay s, drift m, close m/s (greatest overtake), ab, hand, g }
 */
export function wing(lead, slot, o = {}) {
  const at = new Vector3(), av = new Vector3(), aa = new Vector3(), a1 = new Vector3(), was = new Vector3(), tip = new Vector3(0, 1, 0), lup = new Vector3();
  const m = { back: slot.back, right: slot.right, up: slot.up, fresh: true, last: -1, f1: 0, f2: 0, f3: 0, spin: 0, with: 1 };
  let s = slot;
  const brain = (c, dt) => {
    const w = c.want, V = lead.vel.length(), lag = (o.delay ?? (s.close ? 0.28 : 0.5)) / 2;
    if (V > 5) fwd.copy(lead.vel).multiplyScalar(1 / V); else fwd.set(Math.sin(lead.hdg * DEG), 0, -Math.cos(lead.hdg * DEG));
    // the leader's lift direction, across his path, and how fast he rolls
    want.set(0, 1, 0).applyQuaternion(lead.quat); want.addScaledVector(fwd, -want.dot(fwd)).normalize();
    if (m.fresh || c.t < m.last) {
      m.fresh = true; m.f1 = c.random() * 6.3; m.f2 = c.random() * 6.3; m.f3 = c.random() * 6.3; m.spin = 0; m.with = 1;
      a1.copy(lead.acc); aa.copy(lead.acc); lup.copy(want); tip.copy(want);
    }
    m.last = c.t;
    lup.addScaledVector(fwd, -lup.dot(fwd)).normalize();
    m.spin += (about(fwd, lup, want) / dt - m.spin) * ease(dt, 0.08);
    lup.copy(want);
    m.with += ((Math.abs(m.spin) > 1.5 ? 0 : 1) - m.with) * ease(dt, 0.15);
    // which way is up for his place: the leader's wings (close), the horizon (loose)
    if (!s.close) { if (Math.abs(fwd.y) < 0.9) { want.set(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize(); } else want.copy(tip); }
    tip.addScaledVector(fwd, -tip.dot(fwd)).normalize();
    const tilt = clamp(about(fwd, tip, want) * ease(dt, 0.12), -1.3 * dt, 1.3 * dt) * (s.close ? m.with : 1);
    rgt.crossVectors(fwd, tip); tip.addScaledVector(rgt, tilt).normalize();
    rgt.crossVectors(fwd, tip);
    // his place moves over, rather than jumps, when he is sent to another one
    const go = ease(dt, 1.6), drift = o.drift ?? (s.close ? 0.22 : 1.2), t = c.t * (s.close ? 1 : 0.5);
    m.back += (s.back - m.back) * go; m.right += (s.right - m.right) * go; m.up += (s.up - m.up) * go;
    place.copy(fwd).multiplyScalar(-m.back - drift * 1.4 * Math.sin(t * 0.43 + m.f2))
      .addScaledVector(rgt, m.right + drift * (Math.sin(t * 0.71 + m.f1) + 0.5 * Math.sin(t * 1.13 + m.f2)))
      .addScaledVector(tip, m.up + drift * (0.7 * Math.sin(t * 0.63 + m.f3) + 0.4 * Math.sin(t * 1.31 + m.f1)));
    // the place's own speed: the leader's, and what his turning adds out here
    if (m.fresh) { was.copy(place); av.copy(lead.vel); }
    now.copy(place).sub(was).multiplyScalar(1 / dt).clampLength(0, 40).add(lead.vel); was.copy(place);
    av.lerp(now, m.fresh ? 1 : ease(dt, 0.12));
    at.copy(lead.pos).add(place);
    // small errors are let be
    now.copy(at).sub(c.pos);
    const e = now.length(), quiet = s.close ? 0.25 : 1.2;
    brain.gap = e;
    if (e < quiet * 5) at.copy(c.pos).addScaledVector(now, e * e / (e * e + quiet * quiet));
    a1.lerp(now.copy(lead.acc).multiplyScalar(m.with), ease(dt, lag)); aa.lerp(a1, ease(dt, lag));
    w.x = w.y = w.z = null; w.hdg = null;
    w.at = at; w.av = av; w.aa = aa;
    w.p = s.close && e < 40 ? m.spin * m.with : 0;               // he rolls as his leader rolls
    w.kt = V / 0.514444; w.close = o.close ?? 60; w.g = o.g ?? (e > 200 ? null : c.T.gmax);
    w.ab = o.ab !== false; w.hand = o.hand ?? (e > 300 ? 0.8 : s.close ? 1.25 : 1); w.floor = true; w.bank = 0;
    w.fix = e > 60 ? 60 : s.close ? 2.5 + 6 * m.with : 6;           // (small corrections; the leader's own turn comes on top)
    m.fresh = false;
  };
  brain.gap = Infinity;
  brain.set = (x) => { s = x; };
  brain.lead = lead;
  return brain;
}

/** How far craft b is off c's nose: { range m, off deg, aspect deg (0 = b's tail towards c), closure m/s }, for brains and rules. */
export function geometry(c, b, out) {
  now.copy(b.pos).sub(c.pos);
  const d = out.range = now.length() || 1e-6;
  fwd.set(0, 0, -1).applyQuaternion(c.quat); out.off = Math.acos(clamp(fwd.dot(now) / d, -1, 1)) / DEG;
  fwd.set(0, 0, -1).applyQuaternion(b.quat); out.aspect = Math.acos(clamp(fwd.dot(now) / d, -1, 1)) / DEG;
  out.closure = (now.x * (c.vel.x - b.vel.x) + now.y * (c.vel.y - b.vel.y) + now.z * (c.vel.z - b.vel.z)) / d;
  return out;
}
export { bearing, wrap180 };
