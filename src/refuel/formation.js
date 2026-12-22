// "Destekli uçuş" beside the tanker, for a player who refuels by himself: once he has come alongside, stick and lever
// move his place in the formation instead of the aircraft. Let go and he stays where he is, through the tanker's turns
// too; the virtual pilot does the small corrections. Without the assisted-flight layer nothing here runs: raw controls.
import { Vector3 } from 'three';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const NEAR = 160, AWAY = 210;                // m from the contact point to take hold and to let go
const REACH = 5.5;                           // m of closing per full lever travel: about 1.3 m/s with the key held

/** contact: the boom's contact point; goal: the target the virtual pilot flies (assist-pilot.js). */
export function createFormation(contact) {
  const place = new Vector3(), move = new Vector3(), v = new Vector3();
  let on = false, push = 0;
  return {
    /** Where he is heading (rig frame): what the cues are measured from, without the aircraft's lag. */
    place,
    get on() { return on; },
    release() { on = false; },
    /** May it take hold now? port, speed: the receptacle in the rig frame. */
    ready: (port, speed) => port.distanceTo(contact) < NEAR && port.z > contact.z - 12 && speed.length() < 5 + port.distanceTo(contact) * 0.07,
    take(port, speed) { on = true; push = 0; move.copy(speed); place.copy(port); },
    /**
     * One frame: stick is the player's (pitch + nose up, roll + right), lever how far he moved the lever since the last
     * one. Writes goal.position and goal.velocity; false once he has left the formation.
     */
    step(dt, stick, lever, port, frame, goal) {
      const gone = port.distanceTo(contact), k = clamp(gone / 12, 1, 5), c = clamp(Math.hypot(place.x - contact.x, place.y - contact.y) / 6, 1, 5);
      const free = (x) => (Math.abs(x) < 0.06 ? 0 : x);
      const sx = free(stick.roll), sy = free(stick.pitch);
      push = clamp(push + lever * REACH * k, -4 * k, 2 * k);
      const forward = clamp(push * 2, -2 * k, 1.1 * k);
      push -= forward * dt;
      v.set(sx * 1.2 * c, sy * 1.1 * c, -forward);
      // hands off near the middle: the boom operator's "steady" draws him in the last metres
      if (place.distanceTo(contact) < 4) {
        if (!sx) v.x = clamp((contact.x - place.x) * 0.5, -0.4, 0.4);
        if (!sy) v.y = clamp((contact.y - place.y) * 0.5, -0.4, 0.4);
        if (Math.abs(push) < 0.05) v.z = clamp((contact.z - place.z) * 0.5, -0.4, 0.4);
      }
      // the place moves as the aircraft can: it never asks for more than the engine and the wing give at once
      move.x += clamp(v.x - move.x, -2 * dt, 2 * dt); move.y += clamp(v.y - move.y, -2 * dt, 2 * dt);
      move.z += clamp(v.z - move.z, -0.8 * dt, 0.8 * dt);
      place.addScaledVector(move, dt);
      // nor runs away from him, nor into the boom and the tanker
      const lead = v.copy(place).sub(port).length();
      if (lead > 9) place.copy(port).addScaledVector(v, 9 / lead);
      const top = contact.y + 1.5 - Math.max(0, contact.z - place.z) * 0.5, front = contact.z - 1.3;
      if (place.z < contact.z + 25 && place.y > top) { place.y = top; move.y = Math.min(move.y, 0); }
      if (place.z < front) { place.z = front; move.z = Math.max(move.z, 0); }
      frame.world(place, goal.position);
      frame.pointVelocity(place, goal.velocity).add(v.copy(move).applyQuaternion(frame.quaternion));
      goal.close = 2; goal.brake = 0.4; goal.tight = true;
      if (gone > AWAY) on = false;
      return on;
    },
  };
}
