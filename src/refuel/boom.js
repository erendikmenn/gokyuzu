// The flying boom and its operator, in the tanker rig's frame (kc135-rig.js: metres, nose -Z, up +Y, right +X). The boom
// is flown with its ruddevators: limited rates, always a little alive in the airflow. The operator lowers it for a
// receiver, follows the receptacle, extends the tube only while the receiver sits still inside the envelope, and lets
// go at the envelope's edge. In contact the tip is where the receptacle is.
//
//   boom.step(dt, port, speed)   port: receptacle in the rig frame (null: none near), speed: its velocity there (m/s)
//   boom.stage   'stowed' | 'ready' | 'track' | 'contact' | 'clear' (backing off after a disconnect)
//   boom.demand  what the receiver has to do, metres: { up, right, forward } (from the middle of the envelope)
import { Vector3 } from 'three';
import { BOOM_LIMITS as LIMIT } from './kc135-rig.js';

const DEG = Math.PI / 180;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const NOMINAL = { pitch: 30 * DEG, yaw: 0, extend: (LIMIT.extend[0] + LIMIT.extend[1]) / 2 };
export const SPEED_LIMIT = 2.2;              // m/s relative: faster than this the nozzle lets go
const READY = { pitch: 26 * DEG, yaw: 0, extend: 0.9 };
const STEADY = [0.8, 1.4], SETTLE = [0.7, 0.4];   // m/s and s: what the operator wants to see before he extends (easy: a player flies)
const SLACK = 2.5 * DEG;                     // and how much further the envelope reaches for him
const TOUCH = 0.1;                           // m: tip at the receptacle
const SHORT = 1.1;                           // m: the tip waits this far short of it

/** Damped follower with a speed and an acceleration limit: s = { x, v }; ahead: the target's own speed. */
function follow(s, to, w, vMax, aMax, dt, ahead = 0) {
  const v = clamp((to - s.x) * w * 0.5 + ahead, -vMax, vMax);
  s.v += clamp((v - s.v) * w * 2, -aMax, aMax) * dt;
  s.x += s.v * dt;
}

/** pivot: rig frame; reach: pivot to tip with the tube fully in. Both are measured on the rig (runtime.js). */
export function createBoom({ pivot, reach }) {
  const P = { x: READY.pitch, v: 0 }, Y = { x: 0, v: 0 }, E = { x: 0, v: 0 };
  const off = { pitch: 0, yaw: 0, extend: 0 };
  let steady = 0, clear = 0, clock = 0, wanted = false, permit = true;
  const b = {
    stage: 'stowed', stowed: 1, pitch: P.x, yaw: 0, extend: 0, tip: new Vector3(), held: 0,
    demand: { up: 0, right: 0, forward: 0 }, aim: { pitch: 0, yaw: 0, extend: 0 }, inside: false, reason: null,
    spray: 0, easy: false,
    pivot, reach, step, disconnect,
    /** Pushed by something: up and out of its way. */
    shove() { if (b.stage !== 'stowed') { b.stage = 'clear'; clear = 0; b.reason = 'touch'; } },
    /** Lower it for a receiver, or put it away. */
    lower(on) { wanted = on; },
    /** The operator may connect (false: keeps the tip short, e.g. when the tanks are full). */
    allow(on) { permit = on; },
  };
  const n = reach + NOMINAL.extend;
  /** The middle of the contact envelope: where the receptacle belongs. */
  b.contact = new Vector3(0, pivot.y - Math.sin(NOMINAL.pitch) * n, pivot.z + Math.cos(NOMINAL.pitch) * n);

  function solve(p, out) {
    const x = p.x - pivot.x, y = p.y - pivot.y, z = p.z - pivot.z, flat = Math.hypot(x, z);
    out.yaw = Math.atan2(x, z); out.pitch = Math.atan2(-y, flat); out.extend = Math.hypot(flat, y) - reach;
    return out;
  }
  function limitAt(a) {
    const [lo, hi] = LIMIT.contactPitch, [near, far] = LIMIT.extend, more = b.easy ? SLACK : 0, side = LIMIT.contactYaw + more;
    return a.pitch < lo - more ? 'high' : a.pitch > hi + more ? 'low' : a.yaw > side ? 'right' : a.yaw < -side ? 'left'
      : a.extend < near - more * 8 ? 'close' : a.extend > far ? 'far' : null;
  }
  function disconnect(reason) {
    if (b.stage !== 'contact') return false;
    b.stage = 'clear'; b.reason = reason; clear = 0; b.spray = 1; steady = 0;
    P.v = Y.v = 0; E.v = -1.5;
    return true;
  }

  function step(dt, port, speed) {
    clock += dt;
    b.spray = Math.max(0, b.spray - dt / 1.1);
    let near = false;
    b.inside = false;
    if (port) {
      solve(port, b.aim);
      const d = b.demand, c = b.contact;
      d.up = c.y - port.y; d.right = c.x - port.x; d.forward = port.z - c.z;
      near = port.z > pivot.z && port.distanceTo(c) < 45 && b.aim.pitch > 0.12;
      b.inside = near && !limitAt(b.aim);
    }
    if (b.stage === 'contact') {
      b.held += dt;
      const bad = !port ? 'far' : speed.length() > SPEED_LIMIT ? 'speed' : limitAt(b.aim);
      if (bad) disconnect(bad);
      else {
        // the last centimetres close as the latches pull in
        const k = Math.exp(-dt / 0.12);
        off.pitch *= k; off.yaw *= k; off.extend *= k;
        P.x = b.aim.pitch + off.pitch; Y.x = b.aim.yaw + off.yaw; E.x = b.aim.extend + off.extend;
      }
    }
    if (b.stage !== 'contact') {
      let to = READY, tube = READY.extend, w = 1.6, rate = 5 * DEG, acc = 14 * DEG, up = 0, side = 0, out = 0;
      if (b.stage === 'clear') {
        // straight back into the tube and up, away from the receiver
        clear += dt; tube = 0.2; rate = 6 * DEG;
        to = { pitch: Math.max(0.3, READY.pitch - 5 * DEG), yaw: 0 };
        if (clear > 3.5) b.stage = 'ready';
      } else if (!wanted) b.stage = b.stowed >= 1 ? 'stowed' : 'ready';
      else b.stage = near && permit && b.stowed <= 0 ? 'track' : 'ready';
      if (b.stage === 'track') {
        const a = b.aim, k = +b.easy, calm = b.inside && speed.length() < STEADY[k];
        steady = calm ? steady + dt : Math.max(0, steady - dt * 3);
        to = { pitch: clamp(a.pitch, LIMIT.pitch[0], LIMIT.pitch[1]), yaw: clamp(a.yaw, -LIMIT.yaw, LIMIT.yaw) };
        w = 5; rate = 9 * DEG; acc = 45 * DEG;
        const L = reach + a.extend, cp = Math.cos(a.pitch), sp = Math.sin(a.pitch), cy = Math.cos(a.yaw), sy = Math.sin(a.yaw);
        const back = speed.x * sy + speed.z * cy;               // the receptacle's motion, along and across the boom
        side = (speed.x * cy - speed.z * sy) / (L * cp); up = (-speed.y * cp - back * sp) / L; out = back * cp - speed.y * sp;
        const lined = Math.hypot(P.x - a.pitch, Y.x - a.yaw) * L;
        tube = steady > SETTLE[k] && lined < 0.4 ? a.extend + 0.1 : clamp(a.extend - SHORT, 0.6, LIMIT.extend[1] - SHORT);
        if (steady > SETTLE[k] && lined < TOUCH * 2 && E.x > a.extend - TOUCH) {
          b.stage = 'contact'; b.held = 0; b.reason = null;
          off.pitch = P.x - a.pitch; off.yaw = Y.x - a.yaw; off.extend = E.x - a.extend;
        }
      } else steady = 0;
      if (b.stage !== 'contact') {
        // the airflow never leaves it quite alone
        const live = b.stage === 'track' ? 0.12 : 0.35;
        const sway = (Math.sin(clock * 0.9) + 0.5 * Math.sin(clock * 2.3 + 1)) * live * DEG, bob = (Math.sin(clock * 0.7 + 2) + 0.4 * Math.sin(clock * 1.9)) * live * DEG;
        follow(P, to.pitch + bob, w, rate, acc, dt, up); follow(Y, to.yaw + sway, w, rate, acc, dt, side);
        follow(E, tube, 3.2, b.stage === 'clear' ? 3 : 1.3, 6, dt, out);
        E.x = clamp(E.x, 0, LIMIT.extend[1] + 0.2);
      }
      b.stowed = clamp(b.stowed + (wanted || b.stage === 'clear' ? -dt : dt) / 9, 0, 1);
    }
    b.pitch = P.x; b.yaw = Y.x; b.extend = E.x;
    const L = reach + b.extend, c = Math.cos(b.pitch);
    b.tip.set(pivot.x + Math.sin(b.yaw) * c * L, pivot.y - Math.sin(b.pitch) * L, pivot.z + Math.cos(b.yaw) * c * L);
  }
  return b;
}
