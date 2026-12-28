import * as THREE from 'three';
import { nearFleet, tankerTrim } from './ramp-fleet.js';
import { rad, station } from './ramp-traffic.js';

// blender/airports/build_props.py wheels4: track envelope, tyre radius,
// tyre width, axle stations. The library bakes every wheel into one mesh.
const axles = {
  tug: [2.9, .55, .45, [2, -2]],
  baggage_tractor: [1.4, .32, .25, [1, -.9]],
  baggage_cart: [1.6, .22, .16, [1.1, -1.1]],
  fuel_truck: [2.5, .52, .4, [3.45, -2.6, -3.8]],
  stairs_truck: [2.2, .42, .32, [2.2, -2.2]],
};

// Fit the rigid tractor to all four contact patches, in its own heading
// frame. On a twisted slab the remaining diagonal displacement belongs to
// the suspension. Keep the same frame for both LODs and the draw pin.
function tugBed(height) {
  const [width,,w,[front,rear]]=axles.tug, track=(width-w)/2+.012;
  const up=new THREE.Vector3(0,1,0), normal=new THREE.Vector3(), tilt=new THREE.Quaternion();
  let base,centre,twist;
  return (o,p,y,moved)=>{
    if(moved || y!==base){
      base=y;
      const fl=height(station(p,front,-track)),fr=height(station(p,front,track));
      const rl=height(station(p,rear,-track)),rr=height(station(p,rear,track));
      const right=(fr-fl+rr-rl)/(4*track), aft=(rl-fl+rr-fr)/(2*(front-rear));
      normal.set(-right,1,-aft).normalize();
      tilt.setFromUnitVectors(up,normal);
      centre=(fl+fr+rl+rr)/4;
      twist=(fl-fr-rl+rr)*.25*normal.y;
    }
    o.position.y=centre;
    o.quaternion.multiply(tilt);
    return twist;
  };
}

// Keep the original vertices as an immutable bind pose. No extra draw per
// wheel, and neither the static apron nor the second trailer gets deformed.
function rig(body, name, trim) {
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
  function animate(angle, steer, floor, twist, rolling) {
    if (rolling) {
      front.y=steer;
      front.x=rear.x=angle;
      for (const { i, d, hub } of tyres) {
        const angles = d === stations[0] ? front : rear;
        v.set(original.getX(i) - hub, original.getY(i) - r, original.getZ(i) + d).applyEuler(angles);
        const offset=hub*d<0 ? twist : -twist;
        position.setXYZ(i, v.x + hub, v.y + r + offset, v.z - d - (d < 0 ? trim : 0));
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

export function vehicle(library, root, name, height, mounts, aircraft) {
  const o = library.getObjectByName(name)?.clone();
  if (!o) return null;
  const body = o.getObjectByName(name + '_body');
  const trim = name === 'fuel_truck' ? tankerTrim(aircraft) : 0;
  const near = nearFleet(name, axles[name], trim, aircraft);
  mounts?.apply(near.group);
  const bed=name==='tug' ? tugBed(height) : null;
  if(bed)mounts?.bindTug?.(o);
  const wheels = body?.isMesh ? rig(body, name, trim) : null;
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
  const [,r,,stations]=axles[name];
  let last,angle=0,steer=0,twist=0;
  function move(p, floor = 3.56) {
    const h = p.h * rad;
    const ds = last ? (p.x - last.x) * Math.sin(h) - (p.z - last.z) * Math.cos(h) : 0;
    const delta = last ? (p.h - last.h) * rad : 0;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    o.position.set(p.x, height(p), p.z);
    o.rotation.set(0,-h,0);
    const offset=bed ? bed(o,p,o.position.y,!last || p.x!==last.x || p.z!==last.z || p.h!==last.h) : 0;
    const rolling=ds!==0 || turn!==0 || steer!==0 || offset!==twist;
    if(rolling){
      // Below half a millimetre a change in the parked pose is not a
      // steering arc. Dividing by that residual can snap to full lock.
      steer=Math.abs(ds)>.0005
        ? -THREE.MathUtils.clamp(Math.atan((stations[0]-stations[1]-trim)*turn/ds),-.55,.55) : 0;
      angle=(angle-ds/r)%(2*Math.PI);
      twist=offset;
      near.roll(angle,steer,twist);
    }
    wheels?.animate(angle,steer,floor,twist,rolling);
    last ??= {};
    last.x=p.x;last.z=p.z;last.h=p.h;
  }
  return { move, delivered:near.delivered, dispose() {
    if(bed)mounts?.bindTug?.(null);
    o.removeFromParent(); near.dispose(); wheels?.dispose();
  } };
}
