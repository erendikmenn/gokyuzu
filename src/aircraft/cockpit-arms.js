// The pilot's arms in the cockpit view. A hand is part of the control it holds (stick, throttle, yoke, thrust lever), so it
// moves with it; the forearm follows. In the cockpit GLB:
//   wrist_<tag>   empty at the cuff of the hand, anywhere below the moving control
//   sleeve_<tag>  forearm mesh beside the controls (not below a moving one): origin at the elbow, pointing to -Z, length
//                 as modelled with every control at rest
// The cuff slides along the sleeve: length only, so neither the hand nor the thickness of the arm stretches. No skinning,
// no allocations per frame, nothing to do while the control stands still.
import * as THREE from 'three';

const AXIS = new THREE.Vector3(0, 0, -1);
const step = new THREE.Vector3();

/** Ties one forearm to its wrist. Returns the per-frame update, or null when the GLB has no such pair. */
export function bindSleeve(cabin, tag) {
  const arm = cabin.getObjectByName('sleeve_' + tag), wrist = cabin.getObjectByName('wrist_' + tag);
  if (!arm || !wrist) return null;
  const chain = [];                     // wrist -> … -> the control's own hinge, in the space the forearm stands in
  let o = wrist;
  while (o && o !== arm.parent) { chain.push(o); o = o.parent; }
  if (!o || chain.length < 2) return null;
  const reach = (out) => {
    out.copy(chain[0].position);
    for (let i = 1; i < chain.length; i++) out.multiply(chain[i].scale).applyQuaternion(chain[i].quaternion).add(chain[i].position);
    return out.sub(arm.position);
  };
  const last = new THREE.Vector3(), length = reach(step).length(), size = arm.scale.z;
  if (length < 1e-4) return null;
  return () => {
    reach(step);
    if (last.equals(step)) return;
    last.copy(step);
    arm.scale.z = size * step.length() / length;
    arm.quaternion.setFromUnitVectors(AXIS, step.normalize());
  };
}

/** Every forearm of a cockpit, whatever its tags: one function to call after the controls have moved. */
export function bindArms(cabin) {
  const list = [];
  cabin.traverse((o) => { if (o.name.startsWith('sleeve_')) { const f = bindSleeve(cabin, o.name.slice(7)); if (f) list.push(f); } });
  return list.length ? () => { for (const f of list) f(); } : null;
}
