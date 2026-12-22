// Where the receiver is and where it belongs, seen from the tanker: the tanker rig's frame (kc135-rig.js) moving with
// the flight model, and the way in: behind and below, the pre-contact point some 15 m short, the boom's contact point,
// and back out the same way. The virtual pilot flies these points; the guidance shows them to a player who flies himself.
import { Quaternion, Vector3 } from 'three';
import { CG_Z } from './kc135-spec.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** The tanker rig's frame: update(flight, dt) each frame, then positions and velocities both ways. */
export function createFrame() {
  const position = new Vector3(), quaternion = new Quaternion(), inverse = new Quaternion(), velocity = new Vector3(), acceleration = new Vector3(), spin = new Vector3();
  const lastV = new Vector3(), lastQ = new Quaternion(), dq = new Quaternion(), t = new Vector3();
  let fresh = true;
  return {
    position, quaternion, velocity, acceleration, spin,
    reset() { fresh = true; },
    update(flight, dt) {
      quaternion.copy(flight.quaternion); inverse.copy(quaternion).invert();
      position.set(0, 0, -CG_Z).applyQuaternion(quaternion).add(flight.position);
      velocity.copy(flight.velocity);
      if (fresh) { fresh = false; acceleration.set(0, 0, 0); spin.set(0, 0, 0); } else if (dt > 1e-4) {
        const k = 1 - Math.exp(-dt / 0.25);
        acceleration.lerp(t.copy(velocity).sub(lastV).divideScalar(dt), k);
        dq.copy(quaternion).multiply(lastQ.invert());           // world rotation of the frame
        const s = dq.w < 0 ? -2 : 2;
        spin.lerp(t.set(dq.x, dq.y, dq.z).multiplyScalar(s / dt), k);
      }
      lastV.copy(velocity); lastQ.copy(quaternion);
    },
    /** World point → rig frame. */
    local: (p, out) => out.copy(p).sub(position).applyQuaternion(inverse),
    world: (p, out) => out.copy(p).applyQuaternion(quaternion).add(position),
    /** Velocity of a point fixed to the rig (rig coordinates), in the world. */
    pointVelocity: (p, out) => out.copy(p).applyQuaternion(quaternion).cross(t.copy(spin).negate()).add(velocity),
    /** Relative velocity of a world point at rig coordinates p moving with v, in the rig frame. */
    relative(p, v, out) {
      out.copy(p).applyQuaternion(quaternion).cross(t.copy(spin).negate()).add(velocity);
      return out.negate().add(v).applyQuaternion(inverse);
    },
  };
}

const BEHIND = 170, UNDER = 34;              // the point astern where the join ends (m from the contact point)
const PRE = new Vector3(0, -2.4, 15);        // pre-contact, from the contact point

/**
 * The way in and out. update(dt, port, speed, boom) takes the receptacle and its velocity in the rig frame and moves on
 * through the stages; `point` (rig frame), `close`, `brake` and `tight` are what the virtual pilot flies.
 */
export function createApproach(contact) {
  const a = {
    stage: 'join', point: new Vector3(), close: 60, brake: 2, tight: false, settled: 0, done: false,
    /** Off the boom and away: the refuelling is over (or the pilot wants out). */
    leave() { if (a.stage !== 'back') { a.stage = 'back'; a.settled = 0; } },
    /** Start over from where the receiver is now. */
    restart() { a.stage = 'join'; a.done = false; a.settled = 0; },
    update,
  };
  let clock = 0;
  const astern = new Vector3(contact.x, contact.y - UNDER, contact.z + BEHIND), pre = contact.clone().add(PRE), out = new Vector3(contact.x, contact.y - 16, contact.z + 75);
  function set(p, close, brake, tight) { a.point.copy(p); a.close = close; a.brake = brake; a.tight = tight; }
  const at = (port, p, r, speed, v) => port.distanceTo(p) < r && speed.length() < v;
  function update(dt, port, speed, boom) {
    const gone = port.distanceTo(contact);
    if (a.stage !== 'back' && a.stage !== 'join' && gone > 420) a.restart();
    switch (a.stage) {
      case 'join': {
        // never through the tanker's own air: from ahead or beside it the way leads well below and to one side
        const beside = port.z < 60;
        if (beside) {
          const near = Math.hypot(port.x, port.z) < 700 && port.y > -110;
          const side = port.x < 0 ? -1 : 1;
          a.point.set(near ? port.x + side * 30 : side * clamp(Math.abs(port.x), 120, 400), -190, near ? port.z : astern.z);
          a.close = near ? 40 : 75; a.brake = 1.6; a.tight = false;
        } else set(astern, clamp(gone * 0.05, 16, 110), 2.4, gone < 330 && speed.length() < 25);
        if (at(port, astern, 45, speed, 9)) { a.stage = 'pre'; a.settled = 0; }
        break;
      }
      case 'pre':
        set(pre, 9, 0.5, true);
        if (port.distanceTo(pre) < 6) a.close = 1.2;
        a.settled = at(port, pre, 1.6, speed, 0.6) ? a.settled + dt : 0;
        if (a.settled > 2 && boom.stage === 'track') { a.stage = 'contact'; a.settled = 0; }
        break;
      case 'contact':
        set(contact, 1.1, 0.12, true);
        // a hand on the stick is never quite still
        clock += dt;
        a.point.x += Math.sin(clock * 0.53) * 0.22 + Math.sin(clock * 1.31 + 1) * 0.08;
        a.point.y += Math.sin(clock * 0.71 + 2) * 0.16 + Math.sin(clock * 1.7) * 0.05;
        a.point.z += Math.sin(clock * 0.37 + 4) * 0.3;
        if (boom.stage === 'clear') { a.stage = 'pre'; a.settled = -2; }
        break;
      case 'back':
        set(out, 6, 0.35, true);
        if (gone < 14) a.close = 1.8;
        if (at(port, out, 12, speed, 4)) a.done = true;
        break;
      default:
    }
  }
  return a;
}
