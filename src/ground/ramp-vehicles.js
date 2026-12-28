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
function tugBed(height,{hubs,poseWheels},sink) {
  const [,radius,,[front,rear]]=axles.tug,track=hubs[1].x;
  const up=new THREE.Vector3(0,1,0), normal=new THREE.Vector3(), tilt=new THREE.Quaternion();
  const previous=hubs.map(()=>new THREE.Vector3()),mid=new THREE.Quaternion();
  const point=new THREE.Vector3(),step=new THREE.Vector3();
  let base;
  return (o,p,last)=>{
    const drop=sink?.()??0;
    const y=height(p)-drop,moved=!last || p.x!==last.x || p.z!==last.z || p.h!==last.h;
    if(!moved && base===y)return false;
    base=y;
    const fl=height(station(p,front,-track)),fr=height(station(p,front,track));
    const rl=height(station(p,rear,-track)),rr=height(station(p,rear,track));
    const right=(fr-fl+rr-rl)/(4*track), aft=(rl-fl+rr-fr)/(2*(front-rear));
    normal.set(-right,1,-aft).normalize();
    tilt.setFromUnitVectors(up,normal);
    const twist=(fl-fr-rl+rr)*.25*normal.y;
    mid.copy(o.quaternion);
    o.position.set(p.x,(fl+fr+rl+rr)/4-drop,p.z);
    o.quaternion.setFromAxisAngle(up,-p.h*rad).multiply(tilt);
    // Resolve each hub's travel in the frame halfway through the bend.
    // This preserves reverse rotation across north, includes road grade
    // and excludes suspension travel and sideways scrub at full lock.
    mid.slerp(o.quaternion,.5).invert();
    for(let i=0;i<hubs.length;i++){
      const hub=hubs[i];
      point.set(hub.x,radius,-hub.d).applyQuaternion(o.quaternion).add(o.position);
      if(last && moved){
        step.subVectors(point,previous[i]).applyQuaternion(mid);
        hub.steer=hub.d===front && Math.abs(step.z)>.0005
          ? THREE.MathUtils.clamp(Math.atan(step.x/step.z),-.55,.55) : 0;
        const travel=step.z*Math.cos(hub.steer)+step.x*Math.sin(hub.steer);
        hub.angle=(hub.angle+travel/radius)%(2*Math.PI);
      }
      previous[i].copy(point);
    }
    poseWheels(twist);
    return true;
  };
}

// Keep the original vertices as an immutable bind pose. No extra draw per
// wheel, and neither the static apron nor the second trailer gets deformed.
function rig(body, name, trim, hubs) {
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
    for (let j=0;j<stations.length;j++) {
      const d=stations[j];
      const rho = Math.hypot(y - r, z + d);
      if (rho < .008 || Math.abs(rho - r) < .008) tyres.push({ i,d,hub,wheel:hubs[2*j+Number(x>0)] });
    }
  }
  if (trim) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  const v = new THREE.Vector3();
  let lift = 0;
  function animate(floor, rolling) {
    if (rolling) {
      for (const { i, d, hub, wheel } of tyres) {
        v.set(original.getX(i) - hub, original.getY(i) - r, original.getZ(i) + d).applyQuaternion(wheel.rotation);
        position.setXYZ(i, v.x + hub, v.y + r + wheel.lift, v.z - d - (d < 0 ? trim : 0));
        if (normal) {
          v.fromBufferAttribute(source.normal, i).applyQuaternion(wheel.rotation);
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
  const bed=name==='tug' ? tugBed(height,near,mounts?.sink) : null;
  if(bed)mounts?.bindTug?.(o);
  const wheels = body?.isMesh ? rig(body, name, trim, near.hubs) : null;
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
  let last,angle=0,steer=0;
  function drive(p) {
    const h = p.h * rad;
    const ds = last ? (p.x - last.x) * Math.sin(h) - (p.z - last.z) * Math.cos(h) : 0;
    const delta = last ? (p.h - last.h) * rad : 0;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    const drop=name==='fuel_truck' ? mounts?.sink?.()??0 : 0;
    o.position.set(p.x, height(p)-drop, p.z);
    o.rotation.set(0,-h,0);
    const rolling=ds!==0 || turn!==0 || steer!==0;
    if(rolling){
      // Below half a millimetre a change in the parked pose is not a
      // steering arc. Dividing by that residual can snap to full lock.
      steer=Math.abs(ds)>.0005
        ? -THREE.MathUtils.clamp(Math.atan((stations[0]-stations[1]-trim)*turn/ds),-.55,.55) : 0;
      angle=(angle-ds/r)%(2*Math.PI);
      near.roll(angle,steer);
    }
    return rolling;
  }
  function move(p, floor = 3.56) {
    const rolling=bed ? bed(o,p,last) : drive(p);
    wheels?.animate(floor,rolling);
    last ??= {};
    last.x=p.x;last.z=p.z;last.h=p.h;
  }
  return { move, delivered:near.delivered, dispose() {
    if(bed)mounts?.bindTug?.(null);
    o.removeFromParent(); near.dispose(); wheels?.dispose();
  } };
}
