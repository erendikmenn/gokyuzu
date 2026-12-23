// The controls of the F-16 cockpit and the pilot who holds them (nodes made by blender/aircraft/f16/f16_ck_finish.py).
//  - side stick: a force sensor, the real one gives way by a few millimetres; here 15 mm at the grip, so that it can be seen
//  - throttle: slides along its slot, over a step outboard into the afterburner range (spec.abDetent)
//  - rudder pedals slide against each other, the boots stay on them, the shins follow
//  - gear handle: moves with the command, not with the legs
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts } from '../cockpit-parts.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const TRAVEL = { stick: .11, idle: .060, mil: -.040, burner: -.052, max: -.072, outboard: .007, pedal: .032, handle: 1.05 };

// A cockpit that was loaded with the stand-in moves over to the full model (src/app/main.js): its parts are joined only once.
// The arms are tied again: the app puts every node back as loaded in between, also when the hands stay where they were.
const living = new WeakMap();

/** Returns { update(dt, v) } for a cockpit with the moving controls, or null for one without. */
export function livingCockpit(cabin, detent) {
  if (living.has(cabin)) living.get(cabin)?.hold();
  else living.set(cabin, bring(cabin, detent));
  return living.get(cabin);
}

function bring(cabin, detent) {
  const part = (name) => { const node = cabin.getObjectByName(name); return node && { node, x: node.position.x, z: node.position.z }; };
  const stick = part('cockpit_stick'), lever = part('cockpit_throttle'), left = part('cockpit_pedal_L'), right = part('cockpit_pedal_R'), handle = part('cockpit_gear_handle');
  if (!stick || !lever) return null;
  let arms = bindArms(cabin);
  const parts = batchParts(cabin, movingParts(cabin, [stick, lever, left, right, handle].filter(Boolean).map((p) => p.node.name)));
  let along = null, out = 0, gear = null, up = 0;
  return {
    parts,
    hold() { arms = bindArms(cabin); },
    update(dt, v) {
      stick.node.rotation.set(TRAVEL.stick * clamp(v.elevator || 0, -1, 1), 0, -TRAVEL.stick * clamp(v.aileron || 0, -1, 1));
      const k = clamp(v.engines?.[0]?.throttle || 0, 0, 1), above = k > detent;
      const toZ = above ? TRAVEL.burner + (TRAVEL.max - TRAVEL.burner) * (k - detent) / (1 - detent) : TRAVEL.idle + (TRAVEL.mil - TRAVEL.idle) * k / detent;
      const ease = along === null ? 1 : Math.min(1, dt * 14);
      along = (along ?? 0) + (toZ - (along ?? 0)) * ease;
      out += ((above ? TRAVEL.outboard : 0) - out) * ease;
      lever.node.position.z = lever.z + along; lever.node.position.x = lever.x - out;
      const push = TRAVEL.pedal * clamp(v.rudder || 0, -1, 1);
      if (right) right.node.position.z = right.z - push;
      if (left) left.node.position.z = left.z + push;
      if (handle) {
        const g = clamp(v.gear ?? 1, 0, 1), want = g >= 1 ? 0 : g <= 0 ? 1 : gear === null || g === gear ? null : g < gear ? 1 : 0;
        if (want !== null) handle.want = want;
        up = gear === null ? handle.want ?? 0 : up + clamp((handle.want ?? 0) - up, -dt * 4, dt * 4);
        gear = g;
        handle.node.rotation.x = -TRAVEL.handle * up;
      }
      arms?.();
      parts?.update();
    },
  };
}
