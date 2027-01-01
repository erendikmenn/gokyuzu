// An opt-in range local to one flight. Only these fictional props can be selected or damaged.
// No lookup of aircraft, map buildings, traffic or players.
import * as THREE from 'three';
import { createTarget, TARGETS } from './index.js';

const DURABILITY = { drone: 1, radar: 2, ship: 3, hangar: 3, truck: 1 };
const front = new THREE.Vector3(), delta = new THREE.Vector3();
const ahead = (view, t, heat = false) => {
  if (heat && !t.hot) return false;
  delta.subVectors(t.point, view.position);
  return delta.lengthSq() < 6000 ** 2 && delta.dot(front) > (heat ? .92 : .15) * delta.length();
};

export function trainingRange({ scene, world, holy, gltf, worn, onHit, map }) {
  const targets = [];
  let lock = null, trackingHeat = false;
  let marked = null;
  // A chart edit or a fresh range must not remove a prop while a shot
  // still tracks it. Retire it from selection until the last shot ends.
  function remove(index, force = false) {
    const t = targets[index];
    if (lock === t) lock = null;
    if (!force && t.inFlight) { t.retired = true; return; }
    t.live = false;
    t.model.object.removeFromParent();
    targets.splice(index, 1);
  }
  function unmark() {
    if (marked) remove(targets.indexOf(marked));
    marked = null;
  }
  function clear(keepMark = false) {
    if (!keepMark) marked = null;
    for (let i = targets.length - 1; i >= 0; i--) {
      if (targets[i] !== marked) remove(i, !keepMark);
    }
    lock = null;
  }
  function add(kind, x, y, z, angle, speed = 0) {
    if (!Number.isFinite(y) || holy(x, z)) return;
    const model = createTarget(gltf, kind, worn), size = TARGETS[kind].size;
    model.object.position.set(x, y, z);
    model.object.rotation.y = angle;
    if (speed) model.object.scale.setScalar(2.5);  // readable silhouette at training distance
    scene.add(model.object);
    const point = new THREE.Vector3(x, y + (speed ? 0 : size[1] * .45), z);
    const motion = new THREE.Vector3(-Math.sin(angle) * speed, 0, -Math.cos(angle) * speed);
    const radius = speed ? 8 : Math.max(6, Math.min(25, Math.max(size[0], size[2]) / 2));
    const hp = DURABILITY[kind];
    targets.push({ kind, point, motion, model, radius, hp, max: hp, live: true, hot:kind === 'drone', fall: 0, inFlight: 0, retired: false });
  }
  function surfaceAt(x,z) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || holy(x,z) || world.isOnRunway?.(x,z)) return;
    const g = world.getGroundHeight(x,z);
    if (!Number.isFinite(g) || world.hitTest?.(x,g+10,z,40)) return;
    const sea = world.isWater?.(x,z);
    if (!sea) for (const dx of [-25,25]) for (const dz of [-25,25]) {
      const y = world.getGroundHeight(x+dx,z+dz);
      if (!Number.isFinite(y) || Math.abs(y-g)>3) return;
    }
    return {g,sea};
  }
  // The mark is an actual range prop. A rejected pick leaves the old one intact.
  function designate(x,z) {
    const site = surfaceAt(x,z);
    if (!site) return null;
    unmark();
    lock = null;
    add(site.sea ? 'ship' : 'radar',x,site.g,z,0);
    marked = targets.at(-1);
    if (map?.id === 'world') {
      marked.geo = map.utm.inv(x,-z);
      marked.revision = map.utm.revision;
    }
    return marked;
  }
  function start(view) {
    clear(true);
    const p = view.position, dir = Math.atan2(-front.x, -front.z);
    const point = (d, offset) => [p.x - d * Math.sin(dir) + offset * Math.cos(dir), p.z - d * Math.cos(dir) - offset * Math.sin(dir)];
    const [x, z] = point(1500, 61);
    const y = world.getGroundHeight(x, z);
    add('drone', x, Math.max(y + 150, p.y + 75), z, dir + .04, 72);
    // Mock surface props only in clear space, away from runways.
    const height = Math.max(0, p.y - world.getGroundHeight(p.x, p.z));
    const d = Math.min(3750, Math.max(1050, Math.hypot(front.x, front.z) * Math.sqrt(height / 5) * view.velocity.length()));
    for (const [offset, kind] of [[-120, 'radar'], [230, 'hangar']]) {
      const [sx, sz] = point(d + (offset > 0 ? 350 : 0), offset);
      const site = surfaceAt(sx,sz);
      if (site) add(site.sea ? 'ship' : kind,sx,site.g,sz,dir+.8);
    }
    const [xx, zz] = point(2310, -340);
    add('drone', xx, Math.max(world.getGroundHeight(xx, zz) + 150, p.y + 110), zz, dir - .12, 88);
  }
  function cycle(view, surface = false, heat = false) {
    trackingHeat = heat;
    if (view.onGround || holy(view.position.x, view.position.z)) return null;
    front.set(0, 0, -1).applyQuaternion(view.quaternion);
    const suitable = t => t !== marked && !t.retired && t.live && (!surface || t.kind !== 'drone') && ahead(view,t,heat);
    let options = targets.filter(suitable);
    if (!options.length) {
      start(view);
      options = targets.filter(suitable);
    }
    lock = options[options.indexOf(lock) + 1] || null;  // final press returns to free aim
    return lock;
  }
  function update(dt, view) {
    if (!targets.length || !(dt > 0)) return;
    if (holy(view.position.x, view.position.z)) return clear();
    front.set(0, 0, -1).applyQuaternion(view.quaternion);
    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i];
      if (t.retired && !t.inFlight) { remove(i); continue; }
      const o = t.model.object;
      // A distant mark may be set before the detailed terrain streams in.
      // Reproject only on a grid shift, then follow the actual ground nearby.
      if (t === marked && t.live) {
        const moved = t.geo && t.revision !== map.utm.revision;
        if (moved) {
          const [x,y] = map.utm.fwd(t.geo.lon,t.geo.lat);
          t.point.x = x;
          t.point.z = -y;
          t.revision = map.utm.revision;
        }
        const {x,z} = t.point;
        if (moved || (x-view.position.x)**2 + (z-view.position.z)**2 < 8000**2) {
          const g = world.getGroundHeight(x,z);
          if (moved || Number.isFinite(g) && Math.abs(g-o.position.y) > .25) {
            const site = surfaceAt(x,z);
            if (!site) { unmark(); continue; }
            o.position.set(x,site.g,z);
            t.point.y = site.g + TARGETS[t.kind].size[1]*.45;
          }
        }
      }
      if (!o.visible) continue;
      t.model.turn(dt);
      if (t.kind === 'drone') {
        if (!t.live) {
          t.fall += dt;
          t.motion.y -= 36 * dt;
          o.rotation.z += 4 * dt;
          if (t.fall > 4) o.visible = false;
        }
        t.point.addScaledVector(t.motion, dt);
        o.position.copy(t.point);
        if (t.point.y <= world.getGroundHeight(t.point.x, t.point.z)) t.live = o.visible = false;
      }
      if (holy(t.point.x, t.point.z) || (t !== marked && t.point.distanceToSquared(view.position) > 8000 ** 2)) t.live = o.visible = false;
    }
    if (lock && (!lock.live || view.onGround || !ahead(view, lock, trackingHeat))) lock = null;
  }
  // The flight samples the path at most four metres apart. Only one hit per round.
  function hit(point, strength) {
    if (holy(point.x, point.z)) return false;
    for (const t of targets) {
      if (!t.live || point.distanceToSquared(t.point) > t.radius ** 2) continue;
      t.hp = Math.max(0, t.hp - strength);
      t.model.hurt = true;
      if (!t.hp) {
        t.live = false;
        if (lock === t) lock = null;
      }
      onHit?.(t);
      return true;
    }
    return false;
  }
  return { designate, unmark, get marked() { return marked?.live ? marked : null; },
    get lock() { return lock; }, targets, cycle, update, hit, clear, unlock() { lock = null; } };
}
