// What hangs under the F-16's wings: missiles, bombs, racks and tanks, for the look only (nothing is fired or dropped, and the
// flight model does not feel them). One mesh and one draw for the whole load: the models (blender/weapons/, vertex colours, one
// material) are merged when a flight starts; from afar and in the shadow maps a coarser copy stands for them.
//
//   attachStores(rig, 'hava', gltf) → the group, or null when there is no such load
//
// Places in metres in the model's frame (x right, y up, nose −z), right side; the left one mirrors them. The stations' x are
// the published ones (blender/weapons/ref.json); heights and lengthwise places follow from the models' own hooks and rails.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const STORES_URL = new URL('../../weapons/models/stores.glb', import.meta.url).href;

const D = Math.PI / 180;
const TIP = [['aim120c', 4.855, -0.02, 0.73, 90]];                        // stations 1 and 9: on the side of the wingtip rail
const rail = (x, missile, r, z) => [['adapter', x, -0.225, z], ['launcher', x, -0.379, z], [missile, x, -0.379 - 0.02 - r, z]];
const HEAT = rail(3.988, 'aim9x', 0.0635, 0.86);                          // 2 and 8
const PYLON = 3.048, FOOT = -0.45, HOOK = 0.37;                            // 3 and 7: x, the pylon's foot, half way between its hooks
const pylon = (x) => ['pylon', x, FOOT, HOOK];
/** A bomb on one of the rack's shoulders, `roll` degrees out from straight down (its lugs look at the rack). */
const racked = (roll) => ['mk82', PYLON + Math.sin(roll * D) * 0.345, FOOT - 0.095 - Math.cos(roll * D) * 0.345, HOOK, roll];
const TANK = [['pylon', 1.803, FOOT, 0.22], ['tank370', 1.803, FOOT - 0.33, 0.12]];      // 4 and 6

/** id → what hangs on the right wing: [model, x, y, z, roll°]. */
export const LOADS = {
  hava: [...TIP, ...HEAT, ...rail(PYLON, 'aim120c', 0.089, 0.62)],
  mk82: [...TIP, ...HEAT, pylon(PYLON), ['ter', PYLON, FOOT, HOOK], racked(0), racked(60), ...TANK],
  gbu12: [...TIP, ...HEAT, pylon(PYLON), ['gbu12', PYLON, FOOT - 0.165, HOOK], ...TANK],
};
const FAR = 90;      // m from the eye: the coarse copy (a missile is 2 px thick there at 1080p)

/** Everything of a load in one geometry; coarse: each model's _lod where it has one. */
export function mergeLoad(load, scene, coarse = false) {
  const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), parts = [];
  for (const [name, x, y, z, roll = 0] of load) {
    const mesh = (coarse && scene.getObjectByName(name + '_lod')) || scene.getObjectByName(name);
    if (!mesh) throw new Error(`no store model ${name}`);
    for (const side of [1, -1]) parts.push(mesh.geometry.clone().applyMatrix4(at.makeTranslation(x * side, y, z).multiply(turn.makeRotationZ(roll * side * D))));
  }
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

export function attachStores(rig, id, gltf) {
  const load = LOADS[id];
  if (!rig || !load || !gltf) return null;
  let material = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !material) material = o.material; });
  const near = new THREE.Mesh(mergeLoad(load, gltf.scene), material), far = new THREE.Mesh(mergeLoad(load, gltf.scene, true), material);
  near.name = 'stores'; far.name = 'stores_far';
  const group = new THREE.LOD();
  group.name = 'stores_lod';
  group.addLevel(near, 0).addLevel(far, FAR, 0.05);
  rig.object.add(group);
  rig.stores = id;
  return group;
}
