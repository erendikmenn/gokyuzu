// A closed shell of glass (a canopy) is blended wall by wall: the far one first. three.js does that by turning the one material around twice in every
// frame, and each turn says "this material changed": its program is looked up from nothing (all parameters, the key, the lights) twice a frame. Here the
// far and the near wall have a material each, drawn in the same order from the same geometry: the same picture without the look-up. The far wall's
// material reads every value from the near one's (the rigs change opacity and shine with the view), except for its side.
import * as THREE from 'three';

/** The wall seen from inside, of a material that stays the one everybody knows. */
export function farWall(mat) {
  const far = Object.create(mat), blank = new THREE.Material();
  // own: the side; an identity (three tells materials apart by the id, our lists by the uuid: program-switch.js, near-instances.js); listeners (three's own, put there when it is first drawn)
  Object.defineProperty(far, 'id', { value: blank.id }); Object.defineProperty(far, 'uuid', { value: blank.uuid });
  Object.defineProperty(far, '_listeners', { value: undefined, writable: true });
  far.side = THREE.BackSide;
  mat.addEventListener('dispose', function gone() { mat.removeEventListener('dispose', gone); far.dispose(); });
  return far;
}

/** Is this a material three would turn around in every frame? */
export const turned = (m) => !!m && !Array.isArray(m) && m.transparent && m.side === THREE.DoubleSide && m.forceSinglePass === false;

/**
 * Splits such materials under `root`: mesh.material becomes [far, near] over the whole geometry. `which(material)` picks them.
 * Returns the number of meshes. (WebGL path; the node path builds its programs once anyway.)
 */
export function splitWalls(root, which = () => true) {
  const pair = new Map(); let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || o.geometry.groups.length || !(pair.has(o.material) || (turned(o.material) && which(o.material)))) return;
    const near = o.material;
    if (!pair.has(near)) { const far = farWall(near); near.side = THREE.FrontSide; pair.set(near, [far, near]); }
    o.geometry.addGroup(0, Infinity, 0); o.geometry.addGroup(0, Infinity, 1);
    o.material = pair.get(near); n++;
  });
  return n;
}
