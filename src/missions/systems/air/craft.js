// One other aircraft: a point mass with a wing, an engine and a pilot's hands (no DOM, no drawing; Node-testable). The
// player's flight model is far too dear for it. What it is asked for comes from its brain as `want`, once per step:
//   { x, y, z }        fly to this point                      { hdg, alt }    this heading (grid deg), this altitude (m)
//   { at, av, aa }     be at this moving place: position, velocity, acceleration (Vector3; formation, pilots.js)
//   kt true airspeed · g the most it may pull · bank deg added (wing rock) · ab false: no burner · hand 0.3..1.5 soft..brisk
//   gear 0/1, flaps 0..1 where they are sent · climb steepest path, deg · rate roll rate, deg/s (none: the type's) · p roll along at this rate, rad/s · floor false: do not mind the ground
//   (with it, whatever it was asked for: out of a dive it pulls in time, as hard as the type normally does)
// It then rolls its lift where it is needed and pulls, inside the type's limits (types.js): the g the wing and the pilot
// can take at this speed, g onset, roll rate and inertia, thrust against drag, no climb it has no energy for. So a tight turn
// costs speed, a slow aircraft turns wide, and nothing jumps: position, path, bank and g are all continuous.
// Placed with `ground: y` it stands on a runway of that height: want.kt > 0 is the take-off (brakes, power, the nose up at
// its speed, off when the wing carries it), and an aircraft that comes down on its wheels with want.land rolls out to a stop.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { TYPES } from './types.js';
import { DEG, KT, clamp, wrap180, wrap360, hashString, rng } from '../../util.js';

export const G = 9.80665;
const UP = new Vector3(0, 1, 0);
const f = new Vector3(), e = new Vector3(), lift = new Vector3(), side = new Vector3(), grav = new Vector3(), nose = new Vector3(), top = new Vector3(), back = new Vector3(), old = new Vector3();
const basis = new Matrix4();
const ease = (dt, t) => 1 - Math.exp(-dt / t);
const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** Air density (kg/m³) and speed of sound (m/s): standard atmosphere. */
export const density = (y) => (y < 11000 ? 1.225 * Math.pow(1 - 2.25577e-5 * Math.max(0, y), 4.2559) : 0.3639 * Math.exp(-(y - 11000) / 6341.6));
export const soundSpeed = (y) => 20.0468 * Math.sqrt(Math.max(216.65, 288.15 - 0.0065 * y));
/** How much of the wind at 10 m blows at a height over the ground (src/flight/weather.js windAt, the player's air). */
export const profile = (agl) => Math.pow(clamp(agl, 2, 300) / 10, 1 / 7);
/** Thrust (N) at full power without or with the burner. */
export function thrustOf(T, burner, y, mach) {
  return (burner ? T.ab : T.T) * Math.pow(density(y) / 1.225, T.lapse) * Math.max(0.3, 1 - T.ram * mach);
}

export class Craft {
  constructor(o) {
    const T = TYPES[o.type];
    if (!T) throw new Error(`unknown aircraft type ${o.type}`);
    this.id = o.id; this.type = o.type; this.paint = o.paint || ''; this.T = T; this.name = o.name || '';
    this.pos = new Vector3(); this.vel = new Vector3(); this.acc = new Vector3(); this.quat = new Quaternion();
    this.va = new Vector3(); this.up = new Vector3();          // through the air (the wind apart); the lift's direction
    this.random = rng(hashString(`air-${o.id}`));
    this.brain = o.brain || null; this.wind = o.wind || null;
    this.want = { x: null, y: null, z: null, hdg: null, alt: null, at: null, av: null, aa: null, kt: null, g: null, bank: 0, ab: true, hand: 1, climb: null, rate: null, p: 0, fix: null, floor: true, gear: 0, flaps: 0, land: false };
    this.lights = { nav: true, strobe: true, landing: false };
    this.data = {};                                            // the brain's own memory
    this.place(o);
  }

  /** Put it somewhere, flying straight and level (spawn, "Tekrar dene"). */
  place({ x, y, z, hdg = 0, kt = null, ground = null, gear = ground == null ? 0 : 1, flaps = gear }) {
    const on = ground != null; if (kt == null) kt = on ? 0 : this.T.kt; if (on) y = ground + this.T.cg;
    const h = hdg * DEG, v = kt * KT, w = this.want;
    this.pos.set(x, y, z);
    this.va.set(Math.sin(h) * v, 0, -Math.cos(h) * v);
    this.up.copy(UP); this.acc.set(0, 0, 0);
    w.x = w.y = w.z = w.at = w.av = w.aa = w.g = w.climb = w.rate = w.fix = null; w.bank = w.p = 0; w.ab = true; w.hand = 1; w.floor = true;
    w.hdg = hdg; w.alt = y; w.kt = kt; w.gear = gear; w.flaps = flaps; w.land = false;
    this.rolling = on; this.course = hdg; this.deck = on ? ground : 0; this.nose = 0;
    this.n = this.ng = 1; this.p = 0; this.push = false; this.brake = 0; this.burner = 0; this.gear = gear; this.flaps = flaps; this.clm = this.T.clmax + (this.T.clflap - this.T.clmax) * flaps; this.smoke = 0;
    this.t = 0; this.alive = true; this.visible = true; this.hitT = -1; this.ground = 0; this.high = 0; this.lookT = 0; this.save = false; this.air = profile(y);
    const qS = 0.5 * density(y) * v * v * this.T.S, CL = this.T.mass * G / Math.max(1, qS);
    this.throttle = clamp((this.T.cd0 + this.T.k * CL * CL) * qS / thrustOf(this.T, false, y, v / soundSpeed(y)), 0.05, 1);
    if (on) this.throttle = 0.12;
    this.derive();
  }

  /** The numbers and the attitude everybody else reads. */
  derive() {
    const V = this.va.length(), T = this.T;
    this.vel.copy(this.va);
    if (this.wind) { this.vel.x += this.wind.x * this.air; this.vel.z += this.wind.z * this.air; }
    this.kt = V / KT;
    this.mach = V / soundSpeed(this.pos.y);
    this.g = this.n;
    if (V > 1) f.copy(this.va).multiplyScalar(1 / V); else f.set(0, 0, -1).applyQuaternion(this.quat);
    const CL = clamp(this.n * T.mass * G / (0.5 * density(this.pos.y) * Math.max(V, 20) ** 2 * T.S), -1, T.clflap);
    this.alpha = this.rolling ? this.nose * DEG : this.alive ? (CL - this.flaps * T.liftf) / T.cla + T.a0 * DEG : 0;
    const s = Math.sin(this.alpha), c = Math.cos(this.alpha), u = this.up;
    nose.copy(f).multiplyScalar(c).addScaledVector(u, s);
    top.copy(u).multiplyScalar(c).addScaledVector(f, -s);
    side.crossVectors(nose, top).normalize();
    back.copy(nose).negate();
    this.quat.setFromRotationMatrix(basis.makeBasis(side, top, back));
    this.hdg = wrap360(Math.atan2(nose.x, -nose.z) / DEG);
    this.pitch = Math.asin(clamp(nose.y, -1, 1)) / DEG;
    this.roll = Math.atan2(-side.y, top.y) / DEG;
  }

  /** The most g it can pull now: wing, structure, and what the pilot was asked to keep to. */
  limitG(qS) { const T = this.T, w = this.save && this.want.g != null ? Math.max(this.want.g, T.g) : this.want.g; return Math.max(0.2, Math.min(w == null ? T.g : w, T.gmax, 0.95 * this.clm * qS / (T.mass * G))); }

  /** A dive that has to end now: the height it takes to roll the lift upward and to pull level is all there is over the ground (f: the path). */
  steep(V, qS, groundAt) {
    const T = this.T, w = this.want;
    if (!groundAt || w.floor === false || w.land || f.y > (this.save ? -0.03 : -0.25)) return false;
    if (this.save) return true;
    const flat = Math.hypot(f.x, f.z), n = Math.min(T.g, T.gmax, 0.95 * this.clm * qS / (T.mass * G));
    const over = Math.acos(clamp((this.up.y) / Math.max(0.05, flat), -1, 1)) / (T.roll * DEG);      // s to bring the lift up
    return this.pos.y - this.high < V * V * (1 - flat) / (G * Math.max(0.5, n - 1)) - f.y * V * (over + 0.6);
  }

  /** One step of h seconds (≤ 1/30). groundAt(x, z): the terrain, looked at four times a second. */
  step(h, groundAt) {
    this.t += h;
    if (!this.alive) return this.fall(h, groundAt);
    const T = this.T, w = this.want, W = T.mass * G, hand = clamp(this.save ? Math.max(1, w.hand || 1) : w.hand || 1, 0.3, 1.5);
    const y = this.pos.y, V = Math.max(this.va.length(), 15), rho = density(y), M = V / soundSpeed(y), qS = 0.5 * rho * V * V * T.S;
    f.copy(this.va).multiplyScalar(1 / V);
    if (groundAt && (this.lookT -= h) <= 0) this.look(groundAt);
    if (w.gear != null && w.gear !== this.gear) this.gear = toward(this.gear, w.gear, h / T.gearT);
    if (w.flaps != null && w.flaps !== this.flaps) { this.flaps = toward(this.flaps, w.flaps, h * 0.12); this.clm = T.clmax + (T.clflap - T.clmax) * this.flaps; }
    if (this.rolling) { if (groundAt) { const g = groundAt(this.pos.x, this.pos.z); if (Math.abs(g - this.deck) < 3) this.deck = g; } return this.roll_(h, V, qS, M); }

    // --- what it may pull and how steeply it can climb without running out of speed
    this.save = this.steep(V, qS, groundAt);
    const nLim = this.limitG(qS), slow = Math.sqrt(2 * W / (rho * T.S * this.clm)) * 1.25;
    const full = thrustOf(T, T.ab > 0 && w.ab !== false, y, M), CLn = this.n * W / qS;
    let CD = T.cd0 + T.k * CLn * CLn + this.gear * 0.02 + this.flaps * 0.035;
    if (M > T.mcr) CD += T.cdw * Math.min(1, ((M - T.mcr) / 0.2) ** 2 * (3 - 2 * Math.min(1, (M - T.mcr) / 0.2)));
    const drag = CD * qS, Vw = w.kt != null ? w.kt * KT : V, hold = T.bank ? Math.max(slow, Math.min(V, Vw) * 0.97) : slow;
    const steep = Math.min(Math.sin((w.climb ?? T.climb) * DEG), (full - drag) / W + (V - hold) * 0.02), dive = Math.sin((w.climb ?? T.climb) * DEG);

    // --- the acceleration it wants (e): across the path for the wing, along it for the engine
    let along;
    if (this.save) {
      along = clamp(T.kv * (Vw - V), -6, 8);
      e.copy(UP).addScaledVector(f, -f.y).normalize().multiplyScalar(nLim * G);
    } else if (w.at) {
      this.toPlace(w, hand);
      along = e.dot(f);
      e.addScaledVector(f, -along);
      along = clamp(along, -6, 8);
    } else {
      let hdg = w.hdg, alt = w.alt;
      along = clamp(T.kv * (Vw - V), -6, 8);
      if (w.x != null) {
        side.set(w.x - this.pos.x, w.y - y, w.z - this.pos.z);
        if (!T.bank) {   // a fighter points its lift at it
          const d = side.length() || 1;
          side.multiplyScalar(1 / d);
          if (w.floor !== false && this.high > w.y) side.y = Math.max(side.y, (this.high - y) / Math.max(400, V * 4));
          side.y = clamp(side.y, -0.985, steep);
          side.normalize();
          const cos = clamp(side.dot(f), -1, 1), a = Math.acos(cos);
          e.copy(side).addScaledVector(f, -cos);
          if (e.lengthSq() < 1e-8) { if (cos < 0) e.set(-f.z, 0, f.x); else e.set(0, 0, 0); }
          if (e.lengthSq() > 0) e.normalize().multiplyScalar(V * 1.1 * hand * a);
          hdg = null;
        } else { hdg = Math.atan2(side.x, -side.z) / DEG; alt = w.y; }
      }
      if (hdg != null) {
        const vh = Math.max(1, Math.hypot(this.va.x, this.va.z)), turn = wrap180(hdg - Math.atan2(this.va.x, -this.va.z) / DEG) * DEG;
        if (w.floor !== false && this.high > alt) alt = this.high;
        // no faster than it can still level off
        const off = alt - y, fast = Math.min(T.kh * Math.abs(off), Math.sqrt(2 * T.level * G * Math.abs(off)));
        const vs = clamp(off < 0 ? -fast : fast, -dive * V, steep * V), av = clamp(T.kvs * hand * (vs - this.va.y), -Math.max(0.25, 2 * T.level) * G, (T.bank ? T.g - 1 : Math.max(0.3, nLim - 1)) * G);
        side.set(-this.va.z / vh, 0, this.va.x / vh);          // right of the path
        const most = Math.sqrt(Math.max(0, (nLim * G) ** 2 - (G + av) ** 2));
        e.copy(side).multiplyScalar(clamp(T.kturn * hand * turn * V, -most, most)).addScaledVector(UP, av / Math.max(0.15, Math.hypot(f.x, f.z)));      // (across a steep path only part of UP is left)
        e.addScaledVector(f, -e.dot(f));
      }
    }

    // --- the lift that gives it: with the weight carried, cut to the g there is
    grav.copy(UP).addScaledVector(f, -f.y).multiplyScalar(G);
    const cap = nLim * G, eg = e.dot(grav), ee = e.lengthSq(), gg = grav.lengthSq();
    if (ee > 1e-9 && ee + 2 * eg + gg > cap * cap) {
      const root = eg * eg - ee * (gg - cap * cap);
      e.multiplyScalar(root > 0 ? clamp((-eg + Math.sqrt(root)) / ee, 0, 1) : 0);
    }
    lift.copy(e).add(grav);
    if (T.bank) this.level(T);
    let need = lift.length() / G, want = 0;
    side.crossVectors(f, this.up);
    if (need > 0.02) {
      const a = lift.dot(side), b = lift.dot(this.up);
      // a small push is quicker than rolling over for it
      if (this.push ? need > 1 || b > 0 : need < 0.7 && b < -0.5 * need * G) this.push = !this.push;
      want = this.push ? Math.atan2(-a, -b) : Math.atan2(a, b);
      if (!this.push && need < 0.4) want *= need / 0.4;       // (almost weightless: no hurry to roll)
    }
    if (w.bank && !this.save) want += w.bank * DEG;
    want = Math.atan2(Math.sin(want), Math.cos(want));

    // --- hands: roll first, then the g
    const pmax = (this.save ? T.roll : w.rate ?? T.roll) * DEG * Math.min(1, hand) * Math.min(1, V / (slow * 1.4));
    this.p += clamp((clamp(T.kphi * hand * want + (w.p || 0), -pmax, pmax) - this.p) * ease(h, T.tp), -T.pacc * DEG * h, T.pacc * DEG * h);
    const pull = clamp(w.bank && !this.save ? need * Math.cos(want - w.bank * DEG) : lift.dot(this.up) / G, -1, nLim);
    this.ng = toward(this.ng, pull, T.gon * (pull < this.ng ? 1.6 : 1) * hand * h);
    this.n += (this.ng - this.n) * ease(h, T.tn);

    // --- engine and speedbrake
    const dry = thrustOf(T, false, y, M), wet = T.ab ? thrustOf(T, true, y, M) : dry, ask = T.mass * (along + G * f.y) + drag;
    const lit = T.ab > 0 && w.ab !== false && ask > dry * (this.burner > 0.05 ? 0.92 : 1.03);
    this.throttle += (clamp(ask / dry, 0.05, 1) - this.throttle) * ease(h, T.spool);
    this.burner = T.ab ? clamp(this.burner + ((lit ? clamp((ask - dry) / (wet - dry), 0.25, 1) : 0) - this.burner) * ease(h, 0.35), 0, 1) : 0;
    if (this.burner < 0.01 && !lit) this.burner = 0;
    this.brake = toward(this.brake, clamp((dry * 0.05 - ask) / (T.brake * qS), 0, 1), h * 0.8);
    const push = this.throttle * dry + this.burner * (wet - dry) - drag - this.brake * T.brake * qS;

    // --- the path
    this.acc.copy(this.up).multiplyScalar(this.n * G).addScaledVector(f, push / T.mass);
    this.acc.y -= G;
    this.move(h);
    if (w.land && this.pos.y <= this.deck + T.cg) return this.touch();
    // --- the wing turns with the roll, and stays across the path
    this.up.addScaledVector(side, Math.tan(clamp(this.p * h, -0.7, 0.7)));
    f.copy(this.va).normalize();
    this.up.addScaledVector(f, -this.up.dot(f)).normalize();
    this.derive();
  }

  /** On its wheels: straight along the course, the nose up at take-off speed, off when the wing carries it. */
  roll_(h, V, qS, M) {
    const T = this.T, w = this.want, y = this.pos.y, W = T.mass * G, go = w.kt > 0 && !w.land, v0 = this.va.length();
    this.throttle += ((go ? 1 : 0.1) - this.throttle) * ease(h, T.spool * 1.5);
    this.burner = clamp(this.burner + ((go && T.ab && w.ab !== false && this.throttle > 0.85 ? 1 : 0) - this.burner) * ease(h, 0.7), 0, 1);
    const dry = thrustOf(T, false, y, M), wet = T.ab ? thrustOf(T, true, y, M) : dry, off = Math.sqrt(2 * W / (density(y) * T.S * this.clm)) * 1.13;
    const up = go ? v0 > off * 0.88 : T.ab > 0 && v0 > off * 0.7;
    this.nose = toward(this.nose, up ? T.nose * (go ? 1 : 0.6) : 0, h * (up ? 4.5 : 3));
    const drag = (T.cd0 + 0.045 + T.k * 0.3 + (this.nose / 10) ** 2 * 0.05) * qS * (v0 > 1 ? 1 : 0), roll = go ? 0.02 : this.nose > 1 ? 0.14 : 0.27;
    const a = (this.throttle * dry + this.burner * (wet - dry) - drag) / T.mass - (v0 > 0.05 || go ? roll * G : 0);
    const v = go ? v0 + a * h : Math.max(0, v0 + Math.min(a, 0) * h);
    this.course += clamp(wrap180(w.hdg - this.course), -3 * h, 3 * h) * Math.min(1, v / 20);
    const b = this.course * DEG;
    f.set(Math.sin(b), 0, -Math.cos(b)); this.acc.copy(f).multiplyScalar((v - v0) / h); this.va.copy(f).multiplyScalar(v); this.up.copy(UP);
    this.pos.addScaledVector(this.va, h); this.pos.y = this.deck + T.cg; this.n = this.ng = 1; this.p = 0; this.air = 0;
    if (go && v > off && this.nose > T.nose * 0.8) { this.rolling = false; this.va.y = v * 0.02; this.air = 0; }
    this.derive();
  }

  touch() {
    const v = Math.hypot(this.va.x, this.va.z);
    this.rolling = true; this.course = Math.atan2(this.va.x, -this.va.z) / DEG; this.nose = clamp(this.alpha / DEG, 0, this.T.nose);
    this.sink = -this.va.y; this.va.y = 0; this.va.setLength(v); this.pos.y = this.deck + this.T.cg; this.derive();
  }

  move(h) {
    old.copy(this.va);
    this.va.addScaledVector(this.acc, h);
    this.pos.addScaledVector(old.add(this.va), h / 2);
    if (this.wind) {
      const k = profile(this.pos.y - this.ground);
      this.air += (k - this.air) * ease(h, 1);
      this.pos.x += this.wind.x * this.air * h; this.pos.z += this.wind.z * this.air * h;
    }
  }

  /** Formation: the velocity that closes the gap gently, the acceleration that gets there (e). */
  toPlace(w, hand) {
    e.copy(w.at).sub(this.pos);
    const d = e.length(), near = Math.min(1, 60 / Math.max(60, d)), rate = 0.42 * hand;
    const close = Math.min(w.close ?? 60, rate * d, Math.sqrt(4 * d + 0.01));
    e.multiplyScalar(d > 1e-6 ? close / d : 0).add(w.av).sub(this.vel).multiplyScalar(1.15 * hand).clampLength(0, w.fix ?? 60);
    if (w.aa) e.addScaledVector(w.aa, near);
  }

  /** An airliner keeps its lift within its bank, and always upward. */
  level(T) {
    const vh = Math.hypot(f.x, f.z) || 1;
    side.set(-f.z / vh, 0, f.x / vh);
    top.crossVectors(side, f);
    const v = Math.max(lift.dot(top), 0.5 * G), b = clamp(Math.atan2(lift.dot(side), v), -T.bank * DEG, T.bank * DEG);
    lift.copy(top).multiplyScalar(v).addScaledVector(side, v * Math.tan(b));
  }

  /** The highest ground under the next seconds. */
  look(groundAt) {
    this.lookT = 0.25;
    this.ground = groundAt(this.pos.x, this.pos.z) || 0;
    let hi = this.ground;
    for (let t = 2; t <= 14; t += 4) hi = Math.max(hi, groundAt(this.pos.x + this.vel.x * t, this.pos.z + this.vel.z * t) || 0);
    this.high = hi + (this.want.agl ?? this.T.agl);
  }

  /** Hit: no thrust, the nose drops, it rolls ever faster; gone when it reaches the ground. */
  fall(h, groundAt) {
    if (!this.visible) return;
    const V = Math.max(this.va.length(), 1), k = Math.min(1, (this.t - this.hitT) / 6), T = this.T;
    f.copy(this.va).multiplyScalar(1 / V);
    this.throttle = 0; this.burner = 0;
    this.n += (0.25 - this.n) * ease(h, 1.2);
    this.p += ((this.random0 || 1) * (30 + 110 * k) * DEG - this.p) * ease(h, 1.5);
    side.crossVectors(f, this.up);
    this.acc.copy(this.up).multiplyScalar(this.n * G).addScaledVector(f, -(T.cd0 * 2 + 0.05) * 0.5 * density(this.pos.y) * V * V * T.S / T.mass);
    this.acc.y -= G;
    this.move(h);
    this.up.addScaledVector(side, Math.tan(clamp(this.p * h, -0.7, 0.7)));
    f.copy(this.va).normalize();
    this.up.addScaledVector(f, -this.up.dot(f)).normalize();
    this.derive();
    if (groundAt && this.pos.y <= (groundAt(this.pos.x, this.pos.z) || 0) + 1) { this.visible = false; this.vel.set(0, 0, 0); this.va.set(0, 0, 0); }
  }
}
