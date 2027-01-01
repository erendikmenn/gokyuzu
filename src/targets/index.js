// Things on the ground and at sea made to be targets: a hangar, a radar, a fuel depot, two trucks, a ship and a drone, each whole
// and damaged, and a floating platform that carries those of the land (whole only). PICTURE ONLY: whoever calls says which of the two is seen; nothing here knows why, or what is near. In a flight:
// stream.js. Models: models/targets.glb (blender/targets/), to look at: dev/targets.html. Where they could stand: places.js.
//
//   const gltf = await loader.loadAsync(TARGETS_URL)
//   const t = createTarget(gltf, 'radar')      → { object, kind, hurt, turn(dt), ... }; add t.object to the scene, x right, -z its front
//     t.hurt = true                            the damaged model instead of the whole one
//     t.turn(dt)                               the radar's dish goes round (whole only)
//
// Geometry and material belong to the file and are shared by all of them: one draw each, two for the whole radar. From afar a coarse copy
// is drawn (`far` below). The origin is on the ground, on the waterline of the ship, in the middle of the drone.
import * as THREE from 'three';

export const TARGETS_URL = new URL('./models/targets.glb', import.meta.url).href;

/** size: [width, height, length] in metres of the whole one; far: from there on the coarse copy (m); it keeps the outline and the damage;
 *  deck: the height things stand at on it. */
export const TARGETS = {
  hangar: { size: [32, 11.5, 44.1], far: 900 },
  radar: { size: [16, 11.05, 12], far: 700, dish: [0, 6.6, 0] },
  fuel: { size: [44.4, 10.5, 26.4], far: 900 },
  truck: { size: [3.1, 3.2, 7.8], far: 320 },
  tanker: { size: [3.1, 3.1, 8], far: 320 },
  ship: { size: [12.9, 17, 76], far: 1500 },
  drone: { size: [3.7, 1.4, 5.7], far: 250 },
  platform: { size: [76, 24.4, 130], far: 1500, deck: 12, wholeOnly: true },
};
const DISH = 2 * Math.PI / 10;          // rad/s: once round in ten seconds

/** kind: a key of TARGETS; gltf: what the loader made of TARGETS_URL. */
export function createTarget(gltf, kind) {
  const spec = Object.hasOwn(TARGETS, kind) && TARGETS[kind];
  if (!spec) throw new RangeError(`No target ${kind}`);
  const object = new THREE.Group(); object.name = `target-${kind}`;
  const level = (name) => {
    const lod = new THREE.LOD(); lod.name = name;
    for (const [end, at] of [['', 0], ['_lod', spec.far]]) {
      const found = gltf.scene.getObjectByName(name + end);
      if (!found) throw new Error(`targets.glb has no ${name + end}`);
      const mesh = new THREE.Mesh(found.geometry, found.material);
      mesh.castShadow = mesh.receiveShadow = true; lod.addLevel(mesh, at, 0.05);
    }
    return lod;
  };
  const whole = new THREE.Group(), damaged = spec.wholeOnly ? new THREE.Group() : level(`${kind}_hurt`), dish = spec.dish ? level(`${kind}_dish`) : null;
  whole.add(level(kind)); if (dish) { dish.position.fromArray(spec.dish); whole.add(dish); }
  damaged.visible = false; object.add(whole, damaged);
  return {
    object, kind,
    get hurt() { return damaged.visible; },
    set hurt(on) { if (spec.wholeOnly) return; damaged.visible = !!on; whole.visible = !on; },
    turn(dt) { if (dish && whole.visible) dish.rotation.y = (dish.rotation.y - DISH * dt) % (2 * Math.PI); },
  };
}
