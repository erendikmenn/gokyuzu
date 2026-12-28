import * as THREE from 'three';
import { nearFleet, tankerTrim } from './ramp-fleet.js';
import { rad } from './ramp-traffic.js';

// blender/airports/build_props.py wheels4: track envelope, tyre radius,
// tyre width, axle stations. The library bakes every wheel into one mesh.
const axles = {
  tug: [2.9, .55, .45, [2, -2]],
  baggage_tractor: [1.4, .32, .25, [1, -.9]],
  baggage_cart: [1.6, .22, .16, [1.1, -1.1]],
  fuel_truck: [2.5, .52, .4, [3.45, -2.6, -3.8]],
  stairs_truck: [2.2, .42, .32, [2.2, -2.2]],
};

// Keep the original vertices as an immutable bind pose. No extra draw per
// wheel, and neither the static apron nor the second trailer gets deformed.
function rig(body, name, near, trim) {
  const [width, r, w, stations] = axles[name];
  const source = body.geometry.attributes, original = source.position;
  const geometry = body.geometry = body.geometry.clone();
  const { position, normal } = geometry.attributes;
  position.setUsage(THREE.DynamicDrawUsage);
  normal?.setUsage(THREE.DynamicDrawUsage);
  const tyres = [], deck = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    // The low-detail truck has no vertices on its straight run from
    // z=-2.2 to +2.08. Translate the rear section of this private copy.
    if (trim && z > 0) position.setZ(i, z - trim);
    if (name === 'stairs_truck' && z >= 3.5 && y > 3.2) deck.push(i);
    const hub = Math.sign(x) * (width / 2 - w / 2 + .02);
    if (Math.abs(Math.abs(x - hub) - w / 2) > .008) continue;
    for (const d of stations) {
      const rho = Math.hypot(y - r, z + d);
      if (rho < .008 || Math.abs(rho - r) < .008) tyres.push({ i, d, hub });
    }
  }
  if (trim) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  const v = new THREE.Vector3(), front = new THREE.Euler(0, 0, 0, 'YXZ'), rear = front.clone();
  let lift = 0;
  function animate(ds, turn, floor) {
    if (ds || turn || front.y) {
      // Below half a millimetre a change in the parked pose is not a
      // steering arc. Dividing by that residual can snap to full lock.
      front.y = Math.abs(ds)>.0005
        ? -THREE.MathUtils.clamp(Math.atan((stations[0] - stations[1] - trim) * turn / ds), -.55, .55) : 0;
      front.x = rear.x = (rear.x - ds / r) % (2 * Math.PI);
      near.roll(front.x, front.y);
      for (const { i, d, hub } of tyres) {
        const angles = d === stations[0] ? front : rear;
        v.set(original.getX(i) - hub, original.getY(i) - r, original.getZ(i) + d).applyEuler(angles);
        position.setXYZ(i, v.x + hub, v.y + r, v.z - d - (d < 0 ? trim : 0));
        if (normal) {
          v.fromBufferAttribute(source.normal, i).applyEuler(angles);
          normal.setXYZ(i, v.x, v.y, v.z);
        }
      }
      position.needsUpdate = true;
      if (normal) normal.needsUpdate = true;
    }
    if (deck.length && lift !== floor - 3.56) {
      lift = floor - 3.56;
      for (const i of deck) position.setY(i, original.getY(i) + lift);
      position.needsUpdate = true;
      geometry.computeBoundingSphere();
    }
  }
  return { animate, dispose: () => geometry.dispose() };
}

export function vehicle(library, root, name, height, lamps, aircraft) {
  const o = library.getObjectByName(name)?.clone();
  if (!o) return null;
  const body = o.getObjectByName(name + '_body');
  const trim = name === 'fuel_truck' ? tankerTrim(aircraft) : 0;
  const near = nearFleet(name, axles[name], trim, aircraft);
  lamps?.apply(near.group);
  const wheels = body?.isMesh ? rig(body, name, near, trim) : null;
  const lod = new THREE.LOD(), far = new THREE.Group();
  if(o.children.length)far.add(...o.children);
  // The close model sets its own per-part flags, including transparent
  // glazing and markings that must not go into the shadow map.
  far.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  lod.addLevel(near.group, 0);
  lod.addLevel(far, 185, .12);
  o.add(lod);
  o.visible = true;
  root.add(o);
  let last;
  function move(p, floor = 3.56) {
    const h = p.h * rad;
    const ds = last ? (p.x - last.x) * Math.sin(h) - (p.z - last.z) * Math.cos(h) : 0;
    const delta = last ? (p.h - last.h) * rad : 0;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    wheels?.animate(ds, turn, floor);
    o.position.set(p.x, height(p), p.z);
    o.rotation.y = -h;
    last = p;
  }
  return { move, delivered:near.delivered, dispose() { o.removeFromParent(); near.dispose(); wheels?.dispose(); } };
}
