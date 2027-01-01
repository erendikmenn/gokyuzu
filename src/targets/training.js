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

export function trainingRange({ scene, world, holy, gltf, onHit }) {
  const targets = [];
  let lock = null, trackingHeat = false;
  function clear() {
    for (const t of targets) { t.live = false; t.model.object.removeFromParent(); }
    targets.length = 0;
    lock = null;
  }
  function add(kind, x, y, z, angle, speed = 0) {
    if (!Number.isFinite(y) || holy(x, z)) return;
    const model = createTarget(gltf, kind), size = TARGETS[kind].size;
    model.object.position.set(x, y, z);
    model.object.rotation.y = angle;
    if (speed) model.object.scale.setScalar(2.5);  // readable silhouette at training distance
    scene.add(model.object);
    const point = new THREE.Vector3(x, y + (speed ? 0 : size[1] * .45), z);
    const motion = new THREE.Vector3(-Math.sin(angle) * speed, 0, -Math.cos(angle) * speed);
    const radius = speed ? 8 : Math.max(6, Math.min(25, Math.max(size[0], size[2]) / 2));
    const hp = DURABILITY[kind];
    targets.push({ kind, point, motion, model, radius, hp, max: hp, live: true, hot:kind === 'drone', fall: 0 });
  }
  function start(view, surface) {
    clear();
    const p = view.position, dir = Math.atan2(-front.x, -front.z);
    const point = (d, offset) => [p.x - d * Math.sin(dir) + offset * Math.cos(dir), p.z - d * Math.cos(dir) - offset * Math.sin(dir)];
    const [x, z] = point(1500, 61);
    const y = world.getGroundHeight(x, z);
    add('drone', x, Math.max(y + 150, p.y + 75), z, dir + .04, 72);
    // Mock surface props only in clear space, away from runways. Keep an aerial option over built-up terrain.
    const height = Math.max(0, p.y - world.getGroundHeight(p.x, p.z));
    const d = Math.min(3750, Math.max(1050, Math.hypot(front.x, front.z) * Math.sqrt(height / 5) * view.velocity.length()));
    for (const [offset, kind] of [[-120, 'radar'], [230, 'hangar']]) {
      const [sx, sz] = point(d + (offset > 0 ? 350 : 0), offset);
      const g = world.getGroundHeight(sx, sz), sea = world.isWater?.(sx, sz);
      if (world.isOnRunway?.(sx, sz) || world.hitTest?.(sx, g + 10, sz, 40)) continue;
      if (!sea && [0, 1, 2, 3].some(i => Math.abs(world.getGroundHeight(sx + (i & 1 ? 25 : -25), sz + (i & 2 ? 25 : -25)) - g) > 3)) continue;
      add(sea ? 'ship' : kind, sx, g, sz, dir + .8);
    }
    const [xx, zz] = point(2310, -340);
    add('drone', xx, Math.max(world.getGroundHeight(xx, zz) + 150, p.y + 110), zz, dir - .12, 88);
    if (surface) targets.sort((a, b) => Number(a.kind === 'drone') - Number(b.kind === 'drone'));
  }
  function cycle(view, surface = false, heat = false) {
    trackingHeat = heat;
    if (view.onGround || holy(view.position.x, view.position.z)) return null;
    front.set(0, 0, -1).applyQuaternion(view.quaternion);
    let options = targets.filter(t => t.live && ahead(view, t, heat));
    if (!options.length) {
      start(view, surface);
      options = targets.filter(t => ahead(view, t, heat));
    }
    lock = options[options.indexOf(lock) + 1] || null;  // final press returns to free aim
    return lock;
  }
  function update(dt, view) {
    if (!targets.length || !(dt > 0)) return;
    if (holy(view.position.x, view.position.z)) return clear();
    front.set(0, 0, -1).applyQuaternion(view.quaternion);
    for (const t of targets) {
      const o = t.model.object;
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
      if (holy(t.point.x, t.point.z) || t.point.distanceToSquared(view.position) > 8000 ** 2) t.live = o.visible = false;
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
  return { get lock() { return lock; }, targets, cycle, update, hit, clear, unlock() { lock = null; } };
}
