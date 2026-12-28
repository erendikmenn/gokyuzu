// LNAV: lateral guidance along a Route (src/nav/route.js) for the fixed-wing autopilot and the helicopter AFCS.
//
//   const lnav = createLnav();
//   lnav.update(route, S, dt)   S: { x, z, vx, vz, alt, hdg (rad), category, bankMax (rad), rollTime (s to reach it), onGround }
//   lnav.out                     guidance (reused object, never reallocated):
//     valid        a leg is being followed           index / count / name   active waypoint (0-based) / total / label
//     dist, brg    direct distance (m) / true bearing (deg) to the active waypoint
//     course       true course of the active leg (deg)                        xtk  cross-track error (m, + = right)
//     trackCmd     commanded true track (rad): asymptotic intercept of the leg (≤ 45°), turns anticipated (fly-by)
//     alt          altitude target (m MSL) or NaN (keep)                      speed  speed target now (m/s CAS)
//     legSpeed     the leg's selected speed (m/s CAS; spdMach = Mach when it is a Mach leg, spdAuto = automatic)
//     phase        '' | 'enroute' | 'approach' | 'final' | 'hover' | 'done'
//     appArm       fixed wing: the ILS logic may capture `rw` (the selected runway end) now
//     hover        helicopter: fly to (hx, hz) and hover there at hAlt (m MSL)
//     seq          increments when a waypoint is sequenced (AP: new altitude target)
//
// Lateral law: the leg is intercepted with a lateral closure speed of −xtk/τ (τ per category, capped at 45° to the
// leg), and the next leg becomes active R·tan(Δψ/2) before the waypoint (R = turn radius at the bank limit), so the
// turn rolls out on the new leg. The host turns trackCmd into bank with its heading law. No allocations per update.
import { courseTo } from './route.js';
import { legSpeed, iasOf, clampHeli } from './speed.js';

const G = 9.81, DEG = Math.PI / 180;
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Per category: intercept time constant τ (s), default bank limit, helicopter deceleration and hover capture.
 *  (Speeds per leg: src/nav/speed.js.) */
export const LNAV = {
  airliner: { tau: 18, bank: 25, maxIntercept: 45 },
  fighter: { tau: 12, bank: 45, maxIntercept: 45 },
  helicopter: { tau: 10, bank: 20, maxIntercept: 50, decel: 0.75, hoverRange: 120 },
};

// A fixed waypoint on a generated arrival is a sample of a curve. Aim at a
// point ahead on that same polyline, not at the next chord's heading. For a
// circle the bearing leads the tangent by L/(2R); with K times that error
// as bank command, L = 2V²/(gK) gives the bank needed for the arc. Keep a
// minimum preview for roll response at lower speeds. Mirrored by lnav.rs.
const isVector = (w) => w.kind === 'wpt' && w.fixedAlt && w.fixedSpd;
function vectorCourse(route, S, out, gs) {
  let d = Math.max(gs * 10, 2 * gs * gs / (G * (S.headingGain || 2))) + Math.max(0, out.along);
  let a = route.legFrom();
  const W = route.waypoints;
  for (let i = route.active; i < W.length; i++) {
    const b = W[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len >= d || !isVector(b) || i === W.length - 1) {
      const t = len > 0 ? Math.min(1, d / len) : 1;
      return courseTo(S.x, S.z, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
    }
    d -= len;
    a = b;
  }
  return out.course;
}

export function createLnav() {
  const out = {
    valid: false, index: 0, count: 0, name: '', kind: '', dist: 0, brg: 0, course: 0, xtk: 0, along: 0, legLength: 0,
    trackCmd: 0, alt: NaN, speed: NaN, phase: '', appArm: false, rw: null, hover: false, hx: 0, hz: 0, hAlt: NaN,
    remaining: 0, seq: 0, finished: false, route: null, turnRadius: 0, legSpeed: NaN, spdMach: NaN, spdAuto: true,
  };
  const spd = { ias: NaN, mach: NaN, auto: true, src: 'auto' };
  let lastSeq = -1, lastVersion = -1, legStartAlt = NaN;

  function computeLeg(route, S) {
    const B = route.waypoints[route.active];
    const A = route.legFrom();
    let c;
    const L = Math.hypot(B.x - A.x, B.z - A.z);
    if (L > 1) c = courseTo(A.x, A.z, B.x, B.z);
    else c = courseTo(S.x, S.z, B.x, B.z);
    const dx = Math.sin(c), dz = -Math.cos(c);
    const rx = S.x - A.x, rz = S.z - A.z;
    out.along = rx * dx + rz * dz;
    out.xtk = rx * -dz + rz * dx;
    out.legLength = L;
    out.course = c;
    return B;
  }

  function update(route, S, dt) {
    out.route = route;
    const cat = S.category || 'airliner';
    const P = LNAV[cat] || LNAV.airliner;
    const gs = Math.hypot(S.vx, S.vz);
    const track = gs > 3 ? Math.atan2(S.vx, -S.vz) : S.hdg;
    if (!route) { out.valid = false; out.phase = ''; return out; }
    route.setPosition(S.x, S.z, track);
    out.finished = route.finished;
    if (!route.hasActive) {
      out.valid = false; out.appArm = false; out.hover = false; out.count = route.length;
      out.phase = route.finished && route.length ? 'done' : '';
      return out;
    }
    const bankMax = S.bankMax || P.bank * DEG;
    const R = (Math.max(gs, cat === 'helicopter' ? 20 : 50) ** 2) / (G * Math.tan(bankMax));
    out.turnRadius = R;
    const W = route.waypoints;
    let B = computeLeg(route, S);
    // ---- sequencing (fly-by with turn anticipation; abeam passage; the helicopter's last point is a hover)
    for (let guard = 0; guard < 4 && route.hasActive; guard++) {
      const i = route.active, next = W[i + 1];
      const toGo = out.legLength - out.along;
      let dTA = 0;
      if (next && !B.flyover && !isVector(B)) {
        const c2 = courseTo(B.x, B.z, next.x, next.z);
        const d = Math.abs(wrapPi(c2 - out.course));
        // turn radius at the bank limit + the distance flown while rolling into the bank
        // plus the roll-out band of a proportional heading law (bank = K·Δψ below bankMax/K): the last part of the
        // turn widens, so the turn starts a little earlier (S.headingGain = K)
        let lead = d > 8 * DEG ? gs * (S.rollTime || 0) * 0.5 : 0;
        if (S.headingGain > 0) {
          const eb = Math.min(bankMax / S.headingGain, d);
          lead += Math.max(0, (gs * gs * eb) / (G * S.headingGain) - R * (1 - Math.cos(eb))) * Math.sin(Math.min(d, Math.PI / 2));
        }
        dTA = Math.min(R * Math.tan(Math.min(d, 120 * DEG) / 2) + lead, 0.9 * Math.hypot(next.x - B.x, next.z - B.z));
      }
      const lastHover = cat === 'helicopter' && !next;
      if (lastHover) break;
      const near = Math.abs(out.xtk) < 2.5 * R + 1500;
      // (legLength: two points on the same spot leave a leg without a direction, passed as soon as the aircraft is about there)
      if ((toGo <= dTA && near) || toGo <= 0 || (out.legLength <= 1 && toGo <= R)) {
        route.sequence();
        if (!route.hasActive) break;
        B = computeLeg(route, S);
      } else break;
    }
    if (!route.hasActive) {
      out.valid = false; out.appArm = false; out.hover = false; out.finished = true; out.phase = 'done'; out.seq = route.seq;
      return out;
    }
    if (route.seq !== lastSeq || route.version !== lastVersion) {
      if (route.seq !== lastSeq) legStartAlt = S.alt;
      if (!Number.isFinite(legStartAlt)) legStartAlt = S.alt;
      lastSeq = route.seq; lastVersion = route.version;
    }
    out.seq = route.seq;
    out.valid = true;
    out.index = route.active; out.count = W.length;
    out.name = B.name; out.kind = B.kind;
    out.dist = Math.hypot(B.x - S.x, B.z - S.z);
    out.brg = ((courseTo(S.x, S.z, B.x, B.z) / DEG) % 360 + 360) % 360;
    out.remaining = route.remaining();
    // ---- lateral: closure speed −xtk/τ, at most maxIntercept to the leg
    const gsRef = Math.max(gs, 20);
    const vMax = gsRef * Math.sin(P.maxIntercept * DEG);
    const vLat = clamp(-out.xtk / P.tau, -vMax, vMax);
    out.trackCmd = out.course + Math.asin(clamp(vLat / gsRef, -0.95, 0.95));
    if (isVector(B)) out.trackCmd = vectorCourse(route, S, out, gsRef);
    // ---- vertical / speed targets and phase
    out.alt = B.kind === 'thr' ? NaN : route.altFor(B) ?? NaN;   // the threshold: the glide slope takes over
    // leg speed: the waypoint's, the route default, or automatic (category, altitude, approach leg)
    legSpeed(route, B, cat, Number.isFinite(out.alt) ? out.alt : S.alt, spd);
    out.legSpeed = cat === 'helicopter' ? clampHeli(S.spec, iasOf(spd, S.alt)) : iasOf(spd, S.alt);
    out.spdMach = spd.mach; out.spdAuto = spd.auto;
    out.speed = out.legSpeed;
    out.appArm = false; out.rw = null; out.hover = false;
    const onApp = route.onApproach;
    out.phase = onApp ? 'approach' : 'enroute';
    if (cat === 'helicopter') {
      const last = !W[route.active + 1];
      const dEnd = out.remaining;
      // the route speed, braking toward the last point (hover)
      out.speed = Math.min(out.legSpeed, Math.max(2.5, Math.sqrt(2 * P.decel * Math.max(dEnd - 15, 0))));
      if (last) {
        // final leg: descend on a straight path toward the hover point, then hover there
        const Af = route.legFrom();
        const a0 = Number.isFinite(route.altFor(Af)) ? route.altFor(Af) : legStartAlt;
        const past = out.along > out.legLength;   // flown past the point
        if (B.kind === 'hov' && Number.isFinite(a0)) {
          const f = out.legLength > 1 ? clamp((past ? out.dist : out.legLength - out.along) / out.legLength, 0, 1) : 0;
          out.alt = B.alt + (a0 - B.alt) * f;
        }
        out.hover = out.dist < P.hoverRange || (out.dist < 400 && gs < 12);
        out.hx = B.x; out.hz = B.z; out.hAlt = route.altFor(B) ?? NaN;   // NaN: hover at the present altitude
        if (out.hover) out.phase = 'hover';
        else if (past) {
          // the leg's course leads away from the point: straight back to it, slow when near (at route speed the turn can circle it)
          out.trackCmd = courseTo(S.x, S.z, B.x, B.z);
          if (out.dist < 400) out.speed = Math.min(out.speed, 10);
        }
      }
    } else if (onApp && (B.kind === 'faf' || B.kind === 'thr')) {
      // final: the ILS logic of the selected runway may capture now (its deceleration has priority)
      out.appArm = true; out.rw = route.approach.rw; out.phase = 'final';
    }
    return out;
  }

  function reset() { lastSeq = -1; lastVersion = -1; legStartAlt = NaN; out.valid = false; out.phase = ''; }

  return { out, update, reset };
}
