// Folding and sliding links of the landing gear (tools/assets/f16/gear.mjs): one end on the airframe, the other on a leg that
// swings. "fold": two arms of equal length that bend upwards at an elbow (drag brace of the main legs); "slide": a cylinder on the
// airframe and a rod on the leg that look at each other (retraction strut of the nose leg). The leg's node decides everything.
import * as THREE from 'three';

const d = new THREE.Vector3(), up = new THREE.Vector3(), end = new THREE.Vector3(), knee = new THREE.Vector3();

/**
 * @param {Object<string, THREE.Object3D>} nodes the aircraft's nodes by name; links and legs are children of the same node
 * @returns {{ nodes: THREE.Object3D[], update(): void }} update() after the legs have turned; does nothing while they rest
 */
export function gearLinks(nodes) {
  const links = [];
  for (const upper of Object.values(nodes)) {
    const u = upper.userData || {}, leg = u.link && nodes[u.leg], lower = u.link && nodes[upper.name.replace(/_upper$/, '_lower')];
    if (!leg || !lower) continue;
    const from = new THREE.Vector3(...u.from), to = new THREE.Vector3(...u.to), l = { upper, lower, leg, from, arm: u.arm || 0, turned: new THREE.Quaternion(9, 9, 9, 9) };
    l.eye = to.clone().sub(leg.position).applyQuaternion(leg.quaternion.clone().invert());   // the leg's end in the leg's own axes (built gear down)
    // directions the two halves were built in
    if (u.link === 'fold') { l.restUpper = lower.position.clone().sub(from).normalize(); l.restLower = to.clone().sub(lower.position).normalize(); }
    else { l.restUpper = to.clone().sub(from).normalize(); l.restLower = l.restUpper; }
    links.push(l);
  }
  return {
    nodes: links.flatMap((l) => [l.upper, l.lower]),
    update() {
      for (const l of links) {
        if (l.turned.equals(l.leg.quaternion)) continue;
        l.turned.copy(l.leg.quaternion);
        end.copy(l.eye).applyQuaternion(l.leg.quaternion).add(l.leg.position);
        d.subVectors(end, l.from);
        if (!l.arm) {
          d.normalize();
          l.upper.quaternion.setFromUnitVectors(l.restUpper, d);
          l.lower.quaternion.copy(l.upper.quaternion);
          l.lower.position.copy(end);
          continue;
        }
        const s = d.length();
        up.set(0, 1, 0).addScaledVector(d, -d.y / (s * s)).normalize();
        knee.copy(l.from).addScaledVector(d, .5).addScaledVector(up, Math.sqrt(Math.max(0, l.arm * l.arm - s * s / 4)));
        l.lower.position.copy(knee);
        l.upper.quaternion.setFromUnitVectors(l.restUpper, d.subVectors(knee, l.from).normalize());
        l.lower.quaternion.setFromUnitVectors(l.restLower, d.subVectors(end, knee).normalize());
      }
    },
  };
}
