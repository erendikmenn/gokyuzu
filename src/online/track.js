// One other player's path as it is drawn: the records that have arrived, read a moment behind the newest one.
//
//   track.push(state, now)      a record (protocol.js readState) and when it came, s
//   track.sample(now, out)      out.pos, out.vel, out.quat at the moment being shown → false while nothing is known
//   track.way                   how long a record is under way at the quickest, s (null: not known yet). Set it and the aircraft is
//                               drawn where it is now, not where it was
//   track.behind, track.uneven   s: how late it is drawn (null without `way`; an estimate that takes both directions of a line as
//                               equally long; below 0: ahead), and what nearly all records are late by
//   track.came, track.missed    records that came, and that never did (by their count)
//   track.wrong = (m) => …      told of each record: how far the picture was from what it says, m
//   track.again()               the line is a new one (theirs or this page's): what the old one was like says nothing any more
//   track.link                  'live' | 'weak' (nothing for a second) | 'lost' (three seconds)
//
// The moment shown is the present one of the sender's own flight clock, up to AHEAD_MAX past what its records can tell on this
// line. Without `way` it is an allowance behind the newest record: one record's interval plus what nearly all of them (98 %) are
// late by, 25 ms to 300 ms. It is changed by running the clock a little faster or slower,
// never by a jump. Between two records the path is a cubic through both places with both speeds; past the last one the
// aircraft goes on turning as it did, and when the next record says otherwise the difference fades out over a few frames.
//   const clock = createSendClock()                       the other end of it: what a player's own records are stamped with
//   clock.step(dt, at, still)   the flight moved by `dt` in the frame at `at` s, or stood still → true: it lost time, start a new epoch
import * as THREE from 'three';
import { FLAG, SEND_HZ } from './protocol.js';

export const DELAY_MIN = 0.025, DELAY_MAX = 0.3;
export const AHEAD_MAX = 0.15;             // s: no further past its newest records than this is an aircraft drawn to have it where it is now
const WINDOW = 8, EVERY = 8, KEEP = 64;     // s of records the lateness is judged by, records kept to draw from
const TURN_MAX = 1, GUESS_MAX = 3;         // s past the last record: turning on, and flying on at all
const EASE = 0.4;                          // s: how gently that clock changes its pace
const FADE = 0.12, SNAP = 250;             // s (time constant), m
const STALL = 0.2, AFTER = 0.05;           // s: a picture that stood still for longer, and how long what had piled up takes to be read
const EXTRA = 0.012;                       // s: the frame the record waits for

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), axis = new THREE.Vector3(), pose = () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }), before = pose(), after = pose();
const IDENTITY = new THREE.Quaternion();

const LOST = 0.005;                        // s: more, and the others would take the lost time for an earlier moment and draw this aircraft ahead (1 m at 250 m/s)

/**
 * The flight's own clock. A frame that took longer than the flight may move in one, a row of them, or a page that was hidden:
 * the flight has fallen behind the time by then, and records stamped with either clock would be seen flying backwards or ahead.
 */
export function createSendClock() {
  let last = -1, lost = 0;
  const clock = {
    t: 0,
    step(dt, at, still) {
      const passed = last < 0 ? dt : Math.max(0, at - last);
      last = at;
      if (still) { clock.t += passed; lost = 0; return false; }
      clock.t += dt; lost += passed - dt;
      if (lost < LOST) return false;
      lost = 0; return true;
    },
  };
  return clock;
}

export function createTrack() {
  const list = [], late = [], when = [], sorted = [];
  const spin = new THREE.Vector3();            // rad/s about the world's axes, between the last two records
  const errP = new THREE.Vector3(), errQ = new THREE.Quaternion();
  let counted = -1;                            // the newest record's count (-1: the next one's says nothing about those before it)
  let epoch = -1, offset = null, target = 0, base = 0, most = 0, judged = 0, rate = 0, last = 0, heard = 0, looked = -1, piled = -1;

  /** Is `e` a later start than the one flown, or an earlier one whose record comes late? */
  const older = (e) => epoch >= 0 && ((e - epoch) & 255) >= 128;
  function clock(now) {
    if (offset === null) return 0;
    const dt = Math.max(0, now - last), d = target - offset;
    last = Math.max(last, now);
    if (Math.abs(d) > 0.5 || dt > 0.5) rate = 0, offset = target;                     // (a stall, or this page was hidden: catch up at once)
    else {
      // (falling behind shows sooner than being early; eased in and out, or an aircraft in formation would jerk by a step of speed)
      rate += (THREE.MathUtils.clamp(d, -0.04, 0.08) - rate) * (1 - Math.exp(-dt / EASE));
      offset += Math.abs(rate * dt) > Math.abs(d) ? d : rate * dt;
    }
    return track.shown = now - offset;
  }
  function judge(transit, now) {
    late.push(transit); when.push(now); while (now - when[0] > WINDOW) { late.shift(); when.shift(); }
    if (late.length < EVERY * 4 || ++judged >= EVERY || transit < base) {      // (sorting eight seconds of records for each one that comes would cost a frame its time)
      judged = 0; sorted.length = 0; for (const v of late) sorted.push(v);
      sorted.sort((a, b) => a - b);
      base = sorted[0]; most = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))] - base;
    }
    track.delay = THREE.MathUtils.clamp(1 / SEND_HZ + most + EXTRA, DELAY_MIN, DELAY_MAX);
    // (way: how long the quickest record was under way. So much less, and the moment shown is the present one.)
    target = base + (track.way === null ? track.delay : Math.max(-track.way, track.delay - AHEAD_MAX));
  }
  /** Where the records say it is at `t` (no fading). */
  function at(t, out) {
    let i = list.length - 1;
    const end = list[i];
    if (t >= end.t) {
      const h = end.flags & (FLAG.away | FLAG.crashed) ? 0 : Math.min(t - end.t, GUESS_MAX), turn = Math.min(h, TURN_MAX), w = spin.length();
      out.vel.copy(end.vel); out.quat.copy(end.quat); out.pos.copy(end.pos);
      if (h > 0 && w > 1e-3) {
        // the speed turns with the nose: its mean over the turn is the one at half of it
        axis.copy(spin).divideScalar(w);
        out.quat.premultiply(qa.setFromAxisAngle(axis, w * turn));
        out.pos.addScaledVector(out.vel.applyQuaternion(qa.setFromAxisAngle(axis, w * turn / 2)), turn * chord(w * turn / 2));
        out.vel.copy(end.vel).applyQuaternion(qa.setFromAxisAngle(axis, w * turn));
        out.pos.addScaledVector(out.vel, h - turn);
      } else out.pos.addScaledVector(out.vel, h);
      return h;
    }
    while (i > 0 && list[i - 1].t > t) i--;
    if (i === 0) {      // (before the first record of a start: on its way there, or an aircraft in the air would stand still until its second one is due)
      const a = list[0];
      out.vel.copy(a.vel); out.quat.copy(a.quat); out.pos.copy(a.pos).addScaledVector(a.vel, Math.max(t - a.t, -DELAY_MAX));
      return 0;
    }
    const a = list[i - 1], b = list[i], dt = b.t - a.t, u = (t - a.t) / dt, u2 = u * u, u3 = u2 * u;
    out.pos.set(0, 0, 0).addScaledVector(a.pos, 2 * u3 - 3 * u2 + 1).addScaledVector(a.vel, (u3 - 2 * u2 + u) * dt)
      .addScaledVector(b.pos, 3 * u2 - 2 * u3).addScaledVector(b.vel, (u3 - u2) * dt);
    out.vel.lerpVectors(a.vel, b.vel, u);
    out.quat.slerpQuaternions(a.quat, b.quat, u);
    return 0;
  }
  /** `before` was on the screen, `next` is true: the difference is taken along and fades. Too far: it is there at once. */
  function blend(next) {
    errP.add(before.pos).sub(next.pos);
    errQ.multiply(before.quat.multiply(qb.copy(next.quat).invert()));
    if (errP.length() > SNAP) { errP.set(0, 0, 0); errQ.identity(); }
  }
  const chord = (half) => (half > 1e-3 ? Math.sin(half) / half : 1);

  const track = {
    get behind() { return track.way === null || offset === null ? null : offset - base + track.way; },
    get uneven() { return most; },
    delay: DELAY_MIN, way: null, link: 'live', newest: null, guess: 0, shown: 0, came: 0, missed: 0, wrong: null,
    again() { late.length = when.length = 0; track.way = null; counted = -1; },
    push(s, now) {
      if (older(s.epoch) && now - heard < 1) return;                      // (long after: a page loaded again, its count starts anywhere)
      if (looked >= 0 && now - looked > STALL && now - heard > STALL) piled = now + AFTER;      // (a page at the back hears each as it comes)
      heard = now;
      const end = list.at(-1), fresh = s.epoch !== epoch || s.t < end.t - 2;      // (a page loaded again starts its clock over)
      if (!fresh && s.t <= end.t) return;
      const gone = counted < 0 || (end && s.t < end.t) ? 0 : (s.count - counted - 1) & 255;
      track.came++; if (gone < 128) track.missed += gone;
      counted = s.count ?? -1;
      const drawn = fresh && !!end;                                       // (a new clock: from where it is drawn now to where it is)
      if (drawn) { at(Math.max(now, last) - offset, before); before.pos.add(errP); before.quat.premultiply(errQ); }
      if (fresh) { epoch = s.epoch; list.length = late.length = when.length = 0; offset = null; spin.set(0, 0, 0); errP.set(0, 0, 0); errQ.identity(); }
      const r = { t: s.t, flags: s.flags, pos: new THREE.Vector3().copy(s.pos), vel: new THREE.Vector3().copy(s.vel), quat: new THREE.Quaternion().copy(s.quat) };
      track.newest = s;
      // (what waited here while this page stood still says nothing about the line)
      if (fresh || now > piled || !late.length) judge(now - s.t, now);
      if (fresh) {
        offset = target; rate = 0; last = now; list.push(r);
        if (drawn) { at(now - offset, after); blend(after); }
        return;
      }
      const t = Math.max(now, last) - offset, guessed = t > end.t;        // (drawn past the last record: this one changes the picture)
      if (guessed) at(t, before);
      const dt = r.t - end.t;
      qa.copy(r.quat).multiply(qb.copy(end.quat).invert()); if (qa.w < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w);
      const sin = Math.hypot(qa.x, qa.y, qa.z);
      if (dt < 0.5 && sin > 1e-6) spin.set(qa.x, qa.y, qa.z).multiplyScalar(2 * Math.atan2(sin, qa.w) / sin / dt); else spin.set(0, 0, 0);
      list.push(r); if (list.length > KEEP) list.shift();
      if (guessed) { at(t, after); track.wrong?.(before.pos.distanceTo(after.pos)); blend(after); } else track.wrong?.(0);
    },
    sample(now, out) {
      if (looked >= 0 && now - looked > STALL) piled = now + AFTER;
      looked = now;
      if (!list.length) return false;
      const dt = Math.max(0, now - last), t = clock(now);
      track.guess = at(t, out);
      const k = Math.exp(-dt / FADE);
      out.pos.add(errP.multiplyScalar(k));
      out.quat.premultiply(errQ.slerp(IDENTITY, 1 - k));
      const quiet = list.at(-1).flags & FLAG.away ? 0 : now - heard;
      track.link = quiet > 3 ? 'lost' : quiet > 1 ? 'weak' : 'live';
      return true;
    },
  };
  return track;
}
