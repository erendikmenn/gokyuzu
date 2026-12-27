import * as THREE from 'three';
import { airportFiles } from '../world-sf/airports_ground.js';
import { atStand } from './stands.js';

const ROOT = new URL('../../', import.meta.url).href;
const ease = (x) => x * x * (3 - 2 * x);
const rad = Math.PI / 180;

// The unoccupied bridge model stops 62% along the last straight arm
// (blender/airports/structures.py). Start the moving section inside that cab.
export function cabPosition(meta, stop) {
  if (!stop.cab) return null;
  const [ox, oz] = meta.origin;
  const j = meta.jetbridges.find(({ c }) => c.at(-1)[0] + ox === stop.cab.x && c.at(-1)[1] + oz === stop.cab.z);
  if (!j || j.fixed || j.c.length < 2) return null;
  const c = j.c, end = c.at(-1), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let i = c.length - 2, length = dist(c[i], end);
  while (i > 0) {
    length += dist(c[i], c[i - 1]);
    if (length > 1.06 * dist(c[i - 1], end)) break;
    i--;
  }
  return { x: ox + c[i][0] * 0.38 + end[0] * 0.62, z: oz + c[i][1] * 0.38 + end[1] * 0.62 };
}

/** Independent scene nodes. The library belongs to the airport loader, never mutate or dispose it. */
export function createRamp({ scene, loader, world, spec }, stop, cab) {
  const root = new THREE.Group(), gear = new THREE.Group();
  root.name = 'ground-ops';
  root.add(gear);
  const cube = new THREE.BoxGeometry(), mats = new Map();
  function box(parent, color, w, h, d, lit = true) {
    if (!mats.has(color)) mats.set(color, lit ? new THREE.MeshStandardMaterial({ color }) : new THREE.MeshBasicMaterial({ color }));
    const o = new THREE.Mesh(cube, mats.get(color));
    o.scale.set(w, h, d);
    o.castShadow = o.receiveShadow = lit;
    parent.add(o);
    return o;
  }
  const height = (p) => world.getGroundHeight(p.x, p.z);
  function place(o, p, h, y = 0) {
    o.position.set(p.x, height(p) + y, p.z);
    o.rotation.y = -h * rad;
  }
  const line = new THREE.Group();
  root.add(line);
  for (let i = 4; i <= 48; i += 4) {
    const mark = box(line, 0x62f5d0, 0.28, 0.035, 2.1, false);
    place(mark, atStand(stop, -i), stop.h, 0.11);
  }
  place(box(line, 0xffb550, 6.8, 0.05, 0.52, false), stop, stop.h, 0.12);
  const wide=spec?.id==='a350';
  const carts=wide?-40.81:-23.3;
  const vehicles = [];
  let disposed = false, requested = false;
  function fetchCarts() {
    requested = true;
    // Same absolute cache key as loadLibrary in airports_props.js.
    loader.loadGLTF(ROOT + airportFiles.props).then(({ scene }) => {
      if (disposed) return;
      function vehicle(name, factor, along, right, hdg, travel) {
        const o = scene.getObjectByName(name)?.clone();
        if (!o) return;
        o.visible = false;
        o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
        gear.add(o);
        vehicles.push({ o, factor, along, right, hdg, travel });
      }
      if (!cab) vehicle('stairs_truck', 'dock', wide?1.24:-.6, wide?-7.25:-6.1, -90, -10);
      vehicle('baggage_tractor', 'carts', carts+3.3, wide?6.4:5.2, 0, 11);
      vehicle('baggage_cart', 'carts', carts, wide?6.4:5.2, 0, 11);
      vehicle('baggage_cart', 'carts', carts-3.5, wide?6.4:5.2, 0, 11);
      vehicle('fuel_truck', 'tanker', -8, 12.5, 180, 15);
      vehicle('tug', 'tug', 5.4, 0, 180, 8);
    }).catch((e) => console.warn('[ground] props', e.message));
  }

  const extension = new THREE.Group();
  gear.add(extension);
  if (cab) {
    box(extension, 0xe5e8e6, 2.65, 2.65, 1);
    box(extension, 0x405569, 2.68, 0.83, 1).position.y = 0.23;
    box(extension, 0x89979c, 2.74, 0.18, 1).position.y = -1.31;
    for (let i = 0; i < 6; i++) box(extension, 0xe5e8e6, 2.7, 0.87, 0.018).position.set(0, 0.23, i / 6 - 0.42);
  }
  const seal = box(gear, 0x313e4c, 0.68, 2.65, 2.7);
  const bar = box(gear, 0xeab342, 0.16, 0.15, 2.55);
  const belt = box(gear, 0x434854, 1, 0.16, 3.8);
  const bag = box(gear, 0xe68936, 0.6, 0.42, 0.72);
  const hose = box(gear, 0x303641, 0.095, 0.095, 4);
  const vec = (p, y) => new THREE.Vector3(p.x, height(p) + y, p.z);
  function join(o, a, b) {
    o.position.lerpVectors(a, b, 0.5);
    o.scale.z = Math.max(0.01, a.distanceTo(b));
    o.lookAt(b);
  }
  scene.add(root);
  gear.visible = false;
  return {
    update(t, f) {
      line.visible = t.phase === 'taxi';
      if (!requested && t.phase !== 'taxi') fetchCarts();
      gear.visible = !!(t.dock || t.tug || t.tanker);
      if (!gear.visible) return;
      const p = t.guide.p, h = p.h;
      const at = (d, r) => atStand(p, d, r);
      for (const v of vehicles) {
        const k = ease(t[v.factor]);
        v.o.visible = k > 0;
        if (!v.o.visible) continue;
        const base = at(v.along, v.right);
        place(v.o, atStand({ ...base, h: h + v.hdg }, -v.travel * (1 - k)), h + v.hdg);
      }
      bar.visible = t.tug === 1;
      if (bar.visible) place(bar, at(1.2, 0), h, 0.42);
      extension.visible = seal.visible = !!cab && t.dock > 0;
      if (extension.visible) {
        const a = vec(cab, 5.05), door = vec(at(wide?1.24:-.6, -f.spec.fuselageRadius - 0.2), wide?6.2:f.spec.id === 'b737' ? 3.95 : 4.65);
        const end = a.clone().lerp(door, ease(t.dock));
        join(extension, a, end);
        seal.position.copy(end);
        seal.rotation.y = -h * rad;
      }
      belt.visible = t.carts === 1;
      bag.visible = t.phase === 'loading' || t.phase === 'unloading';
      if (belt.visible) {
        const a = vec(at(carts,wide?2.6:1.55),wide?3.31:1.85), b = vec(at(carts,wide?5.65:4.45),.8);
        join(belt, a, b);
        const k = t.progress * 9 % 1;
        bag.position.lerpVectors(a, b, t.phase === 'loading' ? 1 - k : k);
        bag.position.y += 0.29; bag.rotation.y = -h * rad;
      }
      hose.visible = t.tanker === 1;
      if (hose.visible) join(hose, vec(at(-8, 11.4), 1.5), vec(at(-13, 10), 2.9));
    },
    dispose() {
      disposed = true;
      root.removeFromParent();
      cube.dispose();
      for (const m of mats.values()) m.dispose();
    },
  };
}
