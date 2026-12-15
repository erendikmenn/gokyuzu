// Private light-tag rounds use one server clock and one simultaneous scoring
// decision. Browsers provide poses and button states, never scores or hit claims.
// This is a casual game. Flight physics are still client-owned, never ranked.
import { LIMIT, GOAL, EXTRA, RECOVERY, SHIELD_REST, RANGE } from '../../src/duel/rules.js';
import { TAG_ARC, FLAGS } from '../../src/online/protocol.js';

const COUNTDOWN = 3000;
const CONE = Math.cos(TAG_ARC * Math.PI / 180);
const CHARGE = 650;
const BOOST = 2400;
const MAIN = LIMIT * 1000, OVERTIME = EXTRA * 1000;
const THRESHOLD = 450;

function inside(p, other) {
  const dx = other.x - p.x, dy = other.y - p.y, dz = other.z - p.z;
  const r = Math.hypot(dx, dy, dz);
  if (r < 18 || r > RANGE) return false;
  // The game's forward axis is -z. The camera is free to look elsewhere.
  const fx = -2 * (p.qx * p.qz + p.qw * p.qy);
  const fy = 2 * (p.qw * p.qx - p.qy * p.qz);
  const fz = 2 * (p.qx * p.qx + p.qy * p.qy) - 1;
  return (dx * fx + dy * fy + dz * fz) > r * CONE;
}

export class Round {
  constructor() {
    this.number = 0;
    this.wait();
  }

  wait() {
    this.phase = 'waiting';
    this.ready = [false, false];
    this.charges = [0, 0];
    this.guards = [0, 0];
    this.reload = [0, 0];
    this.score = [0, 0];
    this.aligned = [false, false];
    this.cooldown = 0;
    this.extra = false;
    this.result = null;
    this.remaining = MAIN;
    this.runLeft = MAIN;
    this.lastStep = 0;
    this.deadline = 0;
    this.sentAt = -Infinity;
    this.dirty = true;
  }

  markReady(id, now) {
    if (this.phase !== 'waiting' && this.phase !== 'result') return;
    if (this.ready[id]) return;
    this.ready[id] = true;
    this.dirty = true;
    if (!this.ready[0] || !this.ready[1]) return;
    this.wait();
    this.number++;
    this.phase = 'countdown';
    this.deadline = now + COUNTDOWN;
    this.remaining = COUNTDOWN;
  }

  shield(id, now) {
    if (this.phase !== 'run' || now < this.reload[id] || now >= this.deadline) return;
    this.guards[id] = now + BOOST;
    this.reload[id] = now + SHIELD_REST * 1000;
    this.charges[1 - id] = 0;
    this.dirty = true;
  }

  finish(winner, reason) {
    this.phase = 'result';
    this.result = { winner, reason };
    this.charges.fill(0);
    this.aligned.fill(false);
    this.ready.fill(false);
    this.dirty = true;
  }

  // A dropped connection puts both players on hold. Reconnect to the same
  // seat within the room's grace interval to continue the same round.
  tick(now, a, b) {
    if (this.phase === 'waiting' || this.phase === 'result') return;
    if (!a?.flying || !b?.flying || !a.connected || !b.connected || a.away || b.away) {
      if (this.phase !== 'hold') {
        this.phase = 'hold';
        this.heldAt = now;
        this.dirty = true;
      }
      return;
    }
    if (this.phase === 'hold') {
      const delay = now - this.heldAt;
      this.phase = 'countdown';
      this.deadline = now + COUNTDOWN;
      this.guards[0] += delay + COUNTDOWN; this.guards[1] += delay + COUNTDOWN;
      this.reload[0] += delay + COUNTDOWN; this.reload[1] += delay + COUNTDOWN;
      this.cooldown += delay + COUNTDOWN;
      this.dirty = true;
    }
    if (this.phase === 'countdown') {
      this.remaining = Math.max(0, this.deadline - now);
      if (now < this.deadline) return;
      this.phase = 'run';
      this.lastStep = this.deadline;
      this.deadline += (this.runLeft ?? MAIN);
      this.dirty = true;
    }

    // Resolve elapsed-time boundaries before accepting a new point. No
    // receipt after a deadline can change the result retroactively.
    if (now >= this.deadline) {
      if (this.score[0] !== this.score[1] || this.extra) {
        this.remaining = 0;
        const leader = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : -1;
        this.finish(leader, this.extra ? 'draw' : 'time');
        return;
      }
      this.extra = true;
      this.deadline += OVERTIME;
      this.lastStep = now;
      this.dirty = true;
    }
    this.remaining = this.runLeft = Math.max(0, this.deadline - now);
    const elapsed = Math.max(0, Math.min(100, now - this.lastStep));
    this.lastStep = now;
    if (now < this.cooldown || !a.pose || !b.pose ||
        now - a.pose.at > THRESHOLD || now - b.pose.at > THRESHOLD) {
      this.aligned.fill(false);
      this.charges.fill(0);
      return;
    }
    const pa = a.pose, pb = b.pose;
    const ca = !!(pa.flags & FLAGS.crashed), cb = !!(pb.flags & FLAGS.crashed);
    if (ca || cb) { this.finish(ca && cb ? -1 : ca ? 1 : 0, 'crash'); return; }
    this.aligned[0] = now >= this.guards[1] && inside(pa, pb);
    this.aligned[1] = now >= this.guards[0] && inside(pb, pa);
    for (let i = 0; i < 2; i++) {
      const pose = i ? pb : pa;
      const active = this.aligned[i] && (pose.flags & FLAGS.light) && !(pose.flags & FLAGS.paused);
      this.charges[i] = Math.max(0, this.charges[i] + (active ? elapsed : -elapsed * 1.25));
    }
    const pointA = this.charges[0] >= CHARGE, pointB = this.charges[1] >= CHARGE;
    if (!pointA && !pointB) return;
    this.cooldown = now + RECOVERY * 1000;
    this.aligned.fill(false);
    this.charges.fill(0);
    this.dirty = true;
    if (pointA && pointB) return; // simultaneous full meters cancel, independent of message order
    const id = pointA ? 0 : 1;
    this.score[id]++;
    if (this.score[id] >= GOAL || this.extra) this.finish(id, this.extra ? 'golden' : 'points');
  }

  // Send immediately after state changes. Limit continuous UI updates to
  // 10 Hz (4 Hz in the countdown), even if one client spams requests.
  snapshot(now, force = false) {
    if (!force && !this.dirty) {
      if (this.phase !== 'run' && this.phase !== 'countdown') return null;
      if (now - this.sentAt < (this.phase === 'run' ? 100 : 250)) return null;
    }
    this.dirty = false;
    this.sentAt = now;
    return { t: 'round', phase: this.phase, round: this.number, ready: this.ready, score: this.score,
      time: this.remaining, extra: this.extra, aligned: this.aligned, meter: this.charges.map((n) => Math.round(n * 100 / CHARGE)),
      cooldown: Math.max(0, this.cooldown - now), shield: this.guards.map((t) => Math.max(0, t - now)),
      rest: this.reload.map((t) => Math.max(0, t - now)), result: this.result };
  }
}
