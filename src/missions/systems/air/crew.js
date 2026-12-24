// The people in the other aircraft of an alert mission: they fly their own way until a fighter is beside them, see his signals
// after a moment, answer as the rules of the air say, and follow him gently. (Signals: ICAO Annex 2, appendix 1, table 2.1 and
// attachment A; the same table in the AIPs, ENR 1.12. How late and how gently people answer is an estimate.)
//
//   brain = crew({ crew, hdg, y, kt, deaf?, turn? }, air)
//   brain.signal('ask')     he rocked his wings: after 3 to 6 s they rock theirs and flash their lights; brain.answered
//           'follow'        the same, and from then on they follow him
//           'go'            he broke away: they rock once, at once, and fly on
//           'land'          his wheels are down over the runway: theirs too, landing lights on
//   deaf: n      the first n signals are not seen      turn: { t, by }: after t s they turn by degrees, as planned (on('turn') says so 5 s before)
// kinds: airliner (late, gentle) · unknown (holds no steady course until somebody is beside it) · dark (its lights are off
// until it answers)
import { DEG, clamp, wrap180 } from '../../util.js';

const KINDS = {
  airliner: { delay: [3.5, 6], rock: 11, period: 5.6, swings: 2, wander: 0, sway: 0, climb: 3, hand: 0.5, rate: 6, kts: [205, 285] },
  unknown: { delay: [3, 5], rock: 17, period: 4.2, swings: 2.5, wander: 10, sway: 45, climb: 5, hand: 0.7, rate: 14, kts: [170, 270] },
  dark: { delay: [3, 5], rock: 15, period: 4.2, swings: 2.5, wander: 3, sway: 15, climb: 5, hand: 0.7, rate: 14, kts: [170, 270] },
};

/** Lights switched by hand as a signal: on or off at irregular intervals, t s after it began. */
export const irregular = (t) => Math.sin(t * 5.1) + Math.sin(t * 7.7) > 0.3;

export function crew({ crew: kind = 'airliner', hdg, y: alt, kt, deaf = 0, turn = null }, air, { groundAt = null, on = null } = {}) {
  const K = KINDS[kind];
  if (turn) turn = { ...turn };
  let told = false, mode = 'own', next = '', wait = 0, rocking = -1, blind = deaf, calm = 0, floor = 0, look = 0, f1 = null, f2 = 0;
  const b = (c, dt) => {
    const w = c.want, me = air.player, dx = me.pos.x - c.pos.x, dz = me.pos.z - c.pos.z, d = Math.hypot(dx, dz);
    if (f1 == null) { b.dice = c.random; f1 = c.random() * 6.3; f2 = c.random() * 6.3; if (kind === 'dark') c.lights.nav = c.lights.strobe = false; }
    if (wait > 0 && (wait -= dt) <= 0) {
      if (next === 'land') { w.gear = 1; w.flaps = 0.6; c.lights.landing = true; b.lowered = true; }
      else if (blind > 0 && next !== 'go') { blind--; b.missed++; }
      else { rocking = 0; c.lights.nav = c.lights.strobe = true; if (on) on('answer', c); }
    }
    let bank = 0, p = 0;
    if (rocking >= 0) {
      rocking += dt; const T = K.period * K.swings, o = 2 * Math.PI / K.period;
      bank = K.rock * Math.sin(rocking * o);
      p = K.rock * DEG * o * (Math.cos(rocking * o) - c.T.tp * o * Math.sin(rocking * o));          // (as fast as that takes, a little ahead of the ailerons' lag)
      if (rocking > K.period) b.answered = true;
      c.lights.landing = irregular(rocking);
      if (rocking >= T) { rocking = -1; bank = p = 0; c.lights.landing = false; b.answered = true; if (next === 'follow') mode = 'follow'; if (next === 'go') mode = 'own'; }
    }
    w.x = w.y = w.z = null; w.at = null; w.bank = bank; w.p = p; w.climb = K.climb; w.hand = bank ? 1 : K.hand; w.rate = bank ? 40 : K.rate; w.g = null; w.ab = false; w.floor = true;
    if (mode === 'follow') {
      // his track, a little towards it when he flies beside it, never more than 20° from the own nose: nothing sudden, and nothing
      // to swing back from. (Aiming at a place behind him, they turned away from him when they were level with it.)
      const h = Math.hypot(me.vel.x, me.vel.z) > 40 ? Math.atan2(me.vel.x, -me.vel.z) : me.hdg * DEG, sx = Math.sin(h), cx = Math.cos(h), along = dx * sx - dz * cx, right = dx * cx + dz * sx;
      if (groundAt && (look -= dt) <= 0) { look = 1; floor = (groundAt(c.pos.x + c.vel.x * 12, c.pos.z + c.vel.z * 12) || 0) + 280; }
      w.hdg = c.hdg + clamp(wrap180(h / DEG + clamp(right * 0.03, -30, 30) - c.hdg), -20, 20);
      w.alt = Math.max(me.pos.y - 15, floor); w.kt = clamp(me.kt + (along - 900) * 0.03, K.kts[0], K.kts[1]);
      return;
    }
    // somebody beside or before them: the hands get steady
    const near = d < 500 && Math.abs(me.pos.y - c.pos.y) < 200;
    calm += ((near ? 1 : 0) - calm) * (1 - Math.exp(-dt / 3));
    const loose = 1 - calm;
    if (turn && c.t > turn.t - 5 && !told) { told = true; if (on) on('turn', c, turn.by); }
    if (turn && c.t > turn.t) { const k = clamp(turn.by, -0.9 * dt, 0.9 * dt); hdg += k; turn.by -= k; if (!turn.by) turn = null; }      // (slowly: people are walking about)
    w.hdg = hdg + K.wander * loose * (0.7 * Math.sin(c.t * 0.13 + f1) + 0.3 * Math.sin(c.t * 0.31 + f2));
    w.alt = alt + K.sway * loose * Math.sin(c.t * 0.09 + f2); w.kt = kt;
  };
  b.answered = false; b.lowered = false; b.missed = 0; b.kind = kind;
  b.signal = (what) => { if (what === 'land' && (b.lowered || next === 'land')) return; next = what; b.answered = false; wait = what === 'go' ? 0.8 : K.delay[0] + (K.delay[1] - K.delay[0]) * (b.dice || Math.random)(); };
  /** What they are doing: 'own' | 'follow' (tests, sounds). */
  Object.defineProperty(b, 'mode', { get: () => mode });
  return b;
}
