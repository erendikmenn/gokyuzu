// Local free-flight rounds. Free aim or a scripted arc to a training prop. The short motor burn, separation and lifetime
// are game timings, independent of the real store. Positions are in the same frame as the player's view.
import * as THREE from 'three';
import { placeOf } from './hang.js';
import { infrared } from './seeker.js';
import { storeOf } from './mounts.js';

const NOSE = new THREE.Vector3(0, 0, -1);
export const powered = id => /^(aim|som|bozdogan|gokdogan)/.test(id);

export function releasedStores({ scene, world, holy, fx, sound, hit: hitProp, obstructed }) {
  const live = [], nozzle = new THREE.Vector3(), direction = new THREE.Vector3(), offset = new THREE.Vector3();
  const turn = new THREE.Quaternion(), previous = new THREE.Vector3();
  let fallback, awake = false;
  function launch(piece, view, gltf, target) {
    awake = true;
    const data = storeOf(piece.model), rocket = powered(piece.model);
    const source = gltf?.scene.getObjectByName(piece.model);
    // The game allows take-off before stores.glb has finished downloading.
    let mesh;
    if (source) mesh = new THREE.Mesh(source.geometry, source.material);
    else {
      fallback ??= new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.5, 1, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
      mesh = fallback.clone();
      mesh.scale.set(data.diameter, data.diameter, data.length);
    }
    mesh.name = 'released_' + piece.model;
    mesh.applyMatrix4(placeOf(piece));
    mesh.position.applyQuaternion(view.quaternion).add(view.position);
    mesh.quaternion.premultiply(view.quaternion);
    const forward = NOSE.clone().applyQuaternion(mesh.quaternion);
    // Recessed weapons and heavy stores separate downwards before their motors light.
    const drop = !rocket || piece.bay || piece.sunk || piece.model.startsWith('som');
    const v = view.velocity.clone();
    if (drop) v.add(offset.set(0, -7, 0).applyQuaternion(view.quaternion));
    else v.addScaledVector(forward, 18);
    scene.add(mesh);
    sound?.clunk(mesh.position);
    // A short arcade animation bound to the prop picked at release. Cycling the sight cannot retarget it.
    const heat = infrared(piece.model);
    if (heat && !target?.hot) target = null;
    const duration = target && Math.min(6, Math.max(1.25, mesh.position.distanceTo(target.point) / (rocket ? 570 : 360)));
    const arc = target && { target, heat, duration, start: mesh.position.clone(),
      control: mesh.position.clone().addScaledVector(v, duration * .45) };
    if (arc) target.inFlight = (target.inFlight || 0) + 1;
    live.push({ mesh, v, forward, rocket, arc, strength: rocket && !piece.model.startsWith('som') ? 1 : 3, age: 0, ignition: drop ? 0.28 : 0,
      tail: data.length + data.noseZ, size: data.massKg > 500 ? 1.5 : 1 });
  }

  // The motor can stop before the arc ends. Only detach when guidance
  // is lost or the round itself is removed.
  function detach(r) {
    if (!r.arc) return;
    r.arc.target.inFlight--;
    r.arc = null;
  }
  function stop(r) {
    r.motor?.end(); r.voice?.end();
    r.motor = r.voice = null;
  }
  function clear() {
    for (const r of live) { detach(r); stop(r); r.mesh.removeFromParent(); }
    live.length = 0;
    awake = false;
    fx?.clear();
    sound?.clear();
  }
  function advance(r, dt) {
    const { mesh, v, forward } = r, p = mesh.position;
    // Sample along the segment even on a slow frame. No delayed hit beyond a protected area.
    const steps = Math.ceil(dt * Math.max(60, v.length() / 4)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      previous.copy(p);
      r.age += h;
      const t = r.age - r.ignition;
      if (r.arc?.target.live && (!r.arc.heat || r.arc.target.hot)) {
        const { duration, start, control, target } = r.arc;
        const u = Math.min(1, r.age / duration);
        p.copy(start).multiplyScalar((1 - u) ** 2).addScaledVector(control, 2 * u * (1 - u)).addScaledVector(target.point, u * u);
        v.subVectors(p, previous).divideScalar(h);
      } else {
        detach(r);
        if (r.rocket && t >= 0) {
          if (t < 3) v.addScaledVector(forward, 110 * h);
        } else v.y -= 9.81 * h;
        p.addScaledVector(v, h);
      }
      if (holy?.(p.x, p.z)) return 'stop';
      if (hitProp?.(p, r.strength)) return 'air';
      const g = world.getGroundHeight(p.x, p.z);
      if (Number.isFinite(g) && p.y <= g) {
        if (previous.y > g) p.lerp(previous, (g - p.y) / (previous.y - p.y));
        p.y = g;
        if (r.arc) obstructed?.(r.arc.target);
        return world.isWater?.(p.x, p.z) ? 'water' : 'land';
      }
      if (world.hitTest?.(p.x, p.y, p.z, 0.25)) {
        if (r.arc) obstructed?.(r.arc.target);
        return 'air';
      }
      if (r.age > (r.rocket ? 12 : 80)) return 'stop';
    }
    return null;
  }

  function update(dt, view, camera, cockpit) {
    if (!(dt > 0) || (!awake && !fx?.active && !sound?.active)) return;
    if (holy?.(view.position.x, view.position.z)) { clear(); return; }
    for (let i = live.length - 1; i >= 0; i--) {
      const r = live[i], p = r.mesh.position;
      const hit = advance(r, dt);
      if (hit) {
        detach(r);
        stop(r);
        r.mesh.removeFromParent();
        live.splice(i, 1);
        if (hit === 'stop' || holy?.(p.x, p.z)) continue;
        if (hit === 'land') fx?.groundBurst(p, r.size);
        else if (hit === 'water') fx?.waterBurst(p, r.size);
        else fx?.airBurst(p, null, r.size);
        sound?.explosion(p, r.size);
        continue;
      }
      if ((!r.rocket || r.arc) && r.v.lengthSq() > 0) {
        direction.copy(r.v).normalize();
        turn.setFromUnitVectors(r.forward, direction);
        r.mesh.quaternion.premultiply(turn);
        r.forward.copy(direction);
      }
      if (!r.rocket) continue;
      const t = r.age - r.ignition;
      if (t < 0) continue;
      if (t >= 3) { stop(r); continue; }
      if (!r.lit) {
        r.lit = true;
        r.motor = fx?.motor();
        r.voice = sound?.motor();
      }
      nozzle.copy(p).addScaledVector(r.forward, -r.tail);
      const level = Math.min(1, (3 - t) * 4);
      r.motor?.move(nozzle, r.forward, level);
      r.voice?.move(nozzle, r.v, level);
    }
    fx?.update(dt, view.position);
    sound?.update(camera, view.velocity, cockpit, dt);
    if (!live.length && !fx?.active && !sound?.active) awake = false;
  }
  return { launch, update, clear, setSound(next) { sound = next; }, get count() { return live.length; },
    dispose() { clear(); fallback?.geometry.dispose(); fallback?.material.dispose(); fx?.dispose(); sound?.dispose(); } };
}
