import * as THREE from 'three';

const { clamp, smoothstep, DEG2RAD } = THREE.MathUtils;
const reach = .77; // kingpin to vertical guide, as built by hull.plug_hinges

// Crank inboard to wrap around the forward jamb as the plug swings past 90°.
// One batch for all the upper and lower arms, only needed during service.
function swingArms(root, capacity) {
  const profile = new THREE.Shape([
    [-.04, -.052], [-.305, .16], [-.305, .44], [-.058, reach + .02],
    [-.024, reach + .054], [.038, reach + .054], [.059, reach + .02],
    [.059, reach - .035], [-.203, .407], [-.203, .205], [.057, .034],
    [.057, -.03], [.026, -.052],
  ].map(([x, z]) => new THREE.Vector2(x, z)));
  const geometry = new THREE.ExtrudeGeometry(profile, {
    depth: .09, bevelSize: .007, bevelThickness: .007, bevelSegments: 1,
  }).translate(0, 0, -.045).rotateX(Math.PI / 2);
  const arms = new THREE.InstancedMesh(geometry,
    new THREE.MeshStandardMaterial({ color: 0xbac6d2, metalness: .32, roughness: .41 }), capacity);
  arms.name = 'a350_swing_arms';
  arms.castShadow = arms.receiveShadow = true;
  arms.matrixAutoUpdate = false;
  root.add(arms);
  return arms;
}

export function bindDoors(root, panels, { prewarm = false } = {}) {
  const doors = panels.map((node) => {
    const key = node.name.slice(5);
    const side = key.endsWith('L') || key === 'BULK' ? -1 : 1;
    // The small aft hold wraps farther under the belly. Clear the whole sill.
    const tilt = key === 'BULK' ? -151 : key === 'FWD' || key === 'AFT' ? 136 : 0;
    return { node, key, side, tilt, rest: node.position.clone(), position: 0 };
  });
  const plugs = doors.filter((door) => !door.tilt);
  const matrix = new THREE.Matrix4();
  let arms, active = false;
  // A closed passenger door should contribute no draw calls. Register its
  // instanced material for the loading pass before a bridge opens the plug.
  if (prewarm && plugs.length) {
    arms = swingArms(root, plugs.length * 2);
    arms.visible = false;
    arms.count = 0;
  }
  return (dt, v, parked) => {
    const request = parked && v.doors;
    if (!request && !active) return;
    let changed = false;
    active = false;
    for (const door of doors) {
      const { node, key, side, tilt, rest } = door;
      const target = clamp(typeof request === 'number' ? request : request?.[key] ?? 0, 0, 1);
      const step = clamp(target - door.position, -dt / 3, dt / 3);
      door.position += step;
      if (door.position) active = true;
      if (!step) continue;
      const t = smoothstep(door.position, 0, 1);
      if (tilt) {
        node.rotation.z = t * tilt * DEG2RAD;
        continue;
      }
      // Lift on the guide, then sweep both arms about the same vertical axis.
      // The panel stays parallel to the fuselage throughout the circular arc.
      const angle = t * 136 * DEG2RAD;
      door.sin = Math.sin(angle);
      door.cos = Math.cos(angle);
      node.position.set(rest.x + side * reach * door.sin, rest.y + .078 * smoothstep(t, 0, .14),
        rest.z + reach * (door.cos - 1));
      changed = true;
    }
    if (!changed) return;
    arms ??= swingArms(root, plugs.length * 2);
    let count = 0;
    for (const { position, side, rest, sin, cos } of plugs) {
      if (!position) continue;
      // Rotate the left profile upside down to mirror it without flipping normals.
      matrix.set(side * cos, 0, side * sin, rest.x,
        0, side, 0, rest.y - .09,
        -sin, 0, cos, rest.z,
        0, 0, 0, 1);
      arms.setMatrixAt(count++, matrix);
      matrix.setPosition(rest.x, rest.y + .11, rest.z);
      arms.setMatrixAt(count++, matrix);
    }
    arms.visible = count > 0;
    arms.count = count;
    arms.boundingSphere = null;
    arms.instanceMatrix.needsUpdate = true;
  };
}
