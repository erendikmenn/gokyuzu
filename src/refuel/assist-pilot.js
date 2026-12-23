// The assisted refuelling's virtual pilot. It flies the player's fighter with the same stick, lever and air brake the
// player has (the inputs of the frame, before they reach the simulation), so every sim host flies it alike. It steers
// the receptacle to a point fixed to the tanker: matching the tanker's own motion, it closes with a speed that falls
// with the distance, and turns the acceleration that takes into bank, load factor and thrust.
//
//   const p = createAssistPilot(spec, port)
//   p.step(dt, view, target, out)   target: { position, velocity, acceleration } of the point, plus { close (m/s, how
//                                   fast it may approach), brake (m/s²), tight (formation gains) }
//   out: { pitch, roll, yaw, throttle, brake, airbrake }
import { Quaternion, Vector3 } from 'three';

const G = 9.80665, DEG = Math.PI / 180, KT = 0.514444;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const DEAD = 0.0302;                         // the stick's neutral zone in the control laws (fixedwing-fcs.js)

/** Inverse of the control laws' stick curve s·((1-e) + e·s²). */
function unshape(y, e) {
  const t = Math.min(1, Math.abs(y));
  let s = t;
  for (let i = 0; i < 6; i++) s -= (s * (1 - e + e * s * s) - t) / (1 - e + 3 * e * s * s);
  return Math.sign(y) * clamp(s, 0, 1);
}
/** Demands smaller than the neutral zone go out as a string of the smallest inputs with the right mean. */
function fine(expo) {
  const step = DEAD * (1 - expo + expo * DEAD * DEAD);
  let owed = 0;
  return (y) => {
    if (Math.abs(y) >= step) { owed = 0; return unshape(y, expo); }
    owed += y;
    const s = owed >= 0 ? 1 : -1;
    owed -= s * step;
    return s * DEAD;
  };
}

export function createAssistPilot(spec) {
  const F = spec.fcs, pitchStick = fine(F.pitchExpo ?? 0), rollStick = fine(F.rollExpo ?? 0);
  const pMax = (F.rollRateMax ?? 300) * DEG;
  // a heavy jet (F-4E: 4.8 m/s² of dry thrust) needs more lever for the same push than the 6-7 m/s² of the others
  const E = spec.engine, push = Math.max(1, 6.3 * spec.mass.typical / (spec.engines * E.thrust * E.dry.v[0][0]));
  const ve = new Vector3(), vd = new Vector3(), a = new Vector3(), dir = new Vector3(), up = new Vector3(), right = new Vector3(), wing = new Vector3();
  const q = new Quaternion();
  let trim = null, lever = 0;
  const p = {
    brake: false, closing: 0, distance: 0,
    /** Take over from the lever where it stands. */
    engage(at) { lever = clamp(at, 0, 1); trim = clamp(at, 0.05, 0.85); p.brake = false; },
    step,
  };
  function step(dt, view, from, target, out) {
    const v = view.velocity, V = Math.max(v.length(), 40), ratio = clamp(view.ias / V, 0.2, 1.1);
    if (trim === null) p.engage(view.throttle ?? 0.6);
    // ---- the velocity to have: the point's own, and towards it as fast as it can still be stopped
    ve.copy(target.position).sub(from);
    const d = ve.length();
    p.distance = d;
    const gain = target.tight ? 0.55 : 0.32;
    const speed = Math.min(target.close, d * gain, Math.sqrt(2 * target.brake * d));
    vd.copy(ve).multiplyScalar(d > 1e-3 ? speed / d : 0);
    p.closing = speed;
    vd.add(target.velocity);
    // within what the aircraft flies well: 215 to 510 kt, gentle climbs when it is slow, never towards the ground
    if (!target.tight) {
      const lo = 215 * KT / ratio, hi = Math.min(510 * KT / ratio, 300);
      const s = vd.length(), k = clamp(s, lo, hi) / Math.max(s, 1);
      vd.multiplyScalar(k);
      const climb = clamp((view.ias - 100) / 90, 0.05, 0.62), sink = -0.55;
      vd.y = clamp(vd.y, V * sink, V * climb);
      if (view.agl < 700) vd.y = Math.max(vd.y, (700 - view.agl) * 0.12);
    }
    // ---- the acceleration that takes
    dir.copy(v).multiplyScalar(1 / V);
    const kv = target.tight ? 1.15 : 0.75;
    a.copy(vd).sub(v);
    const along = a.dot(dir);
    a.addScaledVector(dir, -along).multiplyScalar(kv);
    if (along < -V * 0.8 && a.length() < 6) a.addScaledVector(right.set(-dir.z, 0, dir.x).normalize(), 12);    // straight behind: turn right
    const flat = Math.hypot(dir.x, dir.z) || 1e-3;
    right.set(-dir.z / flat, 0, dir.x / flat);
    up.crossVectors(right, dir);
    a.add(target.acceleration);
    // ---- lift: bank and load factor
    const nMax = target.tight ? 2 : 4.2, bankMax = (target.tight ? 45 : 72) * DEG;
    let side = a.dot(right) / G, lift = a.dot(up) / G + up.y;
    if (!target.tight) lift = Math.max(lift, Math.abs(side) > 0.6 ? 0.25 : 0);
    else lift = Math.max(lift, 0.35);
    const most = Math.sqrt(Math.max(nMax * nMax - Math.min(lift, nMax) ** 2, 0));
    side = clamp(side, -Math.max(most, 0.3), Math.max(most, 0.3));
    let bank = clamp(Math.atan2(side, Math.max(lift, 0.05)), -bankMax, bankMax);
    // the bank flown now, about the flight path
    wing.set(1, 0, 0).applyQuaternion(q.copy(view.quaternion));
    const phi = Math.atan2(-wing.dot(up), wing.dot(right));
    const n = clamp(lift * Math.cos(phi) + side * Math.sin(phi), target.tight ? 0.2 : -0.5, nMax);
    const n0 = level(dir.y, phi);
    const top = F.nMax, low = F.nMin;
    const upset = Math.abs(phi) > 85 * DEG;               // rolled over: wings level first
    const k = upset ? 0 : n >= n0 ? (n - n0) / (top - n0) : (n - n0) / (n0 - low);
    out.pitch = clamp(pitchStick(clamp(k, -0.6, 0.8)), -1, 1);
    const rate = clamp(wrap(bank - phi) * (target.tight ? 2.4 : 2), -(target.tight ? 0.7 : 1.9), target.tight ? 0.7 : 1.9);
    out.roll = clamp(rollStick(rate / pMax), -1, 1);
    out.yaw = 0;
    // ---- thrust and air brake (0.9 of the lever is full dry thrust, about 6-7 m/s² of it)
    const want = along;
    const ff = target.acceleration.dot(dir) / 7 + dir.y * G / 7 * (target.tight ? 0 : 0.6);
    const limit = d > 1500 && want > 15 ? 1 : 0.88;
    const raw = trim + want * 0.085 * push + ff * push;
    if ((raw < limit || want < 0) && (raw > 0 || want > 0)) trim = clamp(trim + want * 0.016 * push * dt * (target.tight ? 1 : 0.6), 0.05, 0.85);
    lever += clamp(clamp(raw, 0, limit) - lever, -1.2 * dt, 1.2 * dt);     // a hand on the lever, not a switch
    out.throttle = lever;
    if (p.brake ? want > -(target.tight ? 0.8 : 4) : want < -(target.tight ? 2.5 : 10)) p.brake = !p.brake;
    out.airbrake = p.brake;
    out.brake = 0;
  }
  /** Load factor the control laws hold with the stick at rest (fixedwing-fcs.js nLevel). */
  function level(sinGamma, phi) {
    const c = Math.cos(phi);
    return clamp(Math.sqrt(Math.max(0, 1 - sinGamma * sinGamma)) * c / Math.max(c * c, 0.25), -1.5, 3);
  }
  return p;
}
