// Incoming snapshots live on the relay clock translated to this browser's
// monotonic time. Keep the render cursor slightly behind it, cap prediction
// over a lost tick, and never tween through a reset or reuse an old seat.
import { Quaternion } from 'three';
import { frame, FLAGS } from './protocol.js';

const DEPTH = 8;
const PAUSE = FLAGS.ground | FLAGS.paused | FLAGS.crashed;
const DELAY_MS = 100;
const PREDICT_MS = 150;
const STALE_MS = 2000;

// Cubic interpolation preserves the velocity at each end. During a pause the
// aircraft may have a non-zero stored velocity, which cannot be integrated.
function cubic(x, y, dx, dy, t, dt) {
  const u = 1 - t;
  return x + (y - x) * t * t * (3 - 2 * t) + t * u * dt * (u * dx - t * dy);
}

export class MotionTrack {
  constructor() {
    this.points = Array.from({ length: DEPTH }, frame);
    this.end = new Quaternion();
    this.reset();
  }

  reset() {
    this.head = -1;
    this.count = 0;
    this.received = -Infinity;
    this.latest = null;
  }

  push(pose, now) {
    const last = this.latest;
    const dt = last ? (pose.stamp - last.stamp) | 0 : 0; // u32 wraps every 49 days
    if ((pose.flags & FLAGS.reset) || !last || dt > 650 || now - this.received > 650) this.reset();
    else if (dt <= 0) return false;
    const head = this.head = (this.head + 1) % DEPTH;
    const p = this.points[head];
    Object.assign(p, pose);
    // Smoothing on receive prevents network jitter from becoming a jump.
    // Rebase if the relay clock and arrival times diverge by a whole tick.
    const expected = this.count ? last.at + dt : now;
    p.at = Math.abs(expected - now) > 85 ? now : expected + (now - expected) * 0.06;
    if (this.count && p.at <= last.at) p.at = last.at + 0.1;
    this.latest = p;
    this.count = Math.min(DEPTH, this.count + 1);
    this.received = now;
    return true;
  }

  // Target has reusable Three.js position and quaternion, e.g. a Group.
  sample(now, target) {
    if (!this.count || now - this.received >= STALE_MS) return false;
    const time = now - DELAY_MS;
    let b = this.latest, a = b;
    for (let i = 1; i < this.count && a.at > time; i++) {
      b = a;
      a = this.points[(this.head - i + DEPTH) % DEPTH];
    }
    const p = target.position, q = target.quaternion;
    q.set(a.qx, a.qy, a.qz, a.qw);
    if (a === b || time <= a.at) {
      const step = a.flags & PAUSE ? 0 : Math.max(0, Math.min(PREDICT_MS, time - a.at)) / 1000;
      p.set(a.x + a.vx * step, a.y + a.vy * step, a.z + a.vz * step);
    } else {
      const t = (time - a.at) / (b.at - a.at);
      const dt = (b.at - a.at) / 1000;
      const ka = a.flags & (FLAGS.paused | FLAGS.crashed) ? 0 : 1;
      const kb = b.flags & (FLAGS.paused | FLAGS.crashed) ? 0 : 1;
      p.set(cubic(a.x, b.x, a.vx * ka, b.vx * kb, t, dt),
        cubic(a.y, b.y, a.vy * ka, b.vy * kb, t, dt), cubic(a.z, b.z, a.vz * ka, b.vz * kb, t, dt));
      q.slerp(this.end.set(b.qx, b.qy, b.qz, b.qw), t);
    }
    return true;
  }
}
