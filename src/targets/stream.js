// The targets of places.js in a flight over the World map. PICTURE ONLY: whole models that stand there, a ship that lies there, a drone
// that flies its circle. Nothing can touch them and they tell nobody where they are.
//
//   const t = targetStream(group, utm, getHeight, ctx)      → { update(point, dt), reproject(), dispose() }; point: x, z and altitudeM of the eye
//
// Nothing is asked for before a place is within LOAD metres; the model file leaves the memory again when the last one is DROP away.
// A place is one draw: everything that stands there in one geometry, coarse from NEAR on, the near one only built when it is needed.
// Two more near by: the radar's dish and the drone, which move.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { nightCoat } from '../aircraft/night-skin.js';
import { TARGETS, TARGETS_URL, createTarget } from './index.js';
import { PLACES } from './places.js';

export const LOAD = 30000, DROP = 40000;
const SHOW = 15000;                    // m: a hangar is some 3 px wide there at 1080p
const NEAR = 1100, BACK = 1.15;        // the near models, and how much farther away they are left again
const SMALL = 4000;                    // the dish and the drone
const RETRY = 30000;                   // ms after a failed download
const LOOK = 2;                        // s between two looks at the ground below
const CIRCLE = 900, SPEED = 70;        // the drone's circle (m, m/s)
const BANK = Math.atan(SPEED * SPEED / (9.81 * CIRCLE));
const RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);

/** Where a thing stands, on the ground's slope: y up, about the middle of its place. */
function stand([kind, east, north, heading], place, height, out) {
  const { cos, sin, x, z } = place, px = cos * east - sin * north, pz = -sin * east - cos * north, [w, , l] = TARGETS[kind].size;
  const r = Math.max(w, l) / 2, h = (dx, dz) => height(x + px + dx, z + pz + dz);
  const normal = place.sea ? UP : new THREE.Vector3(h(-r, 0) - h(r, 0), 2 * r, h(0, -r) - h(0, r)).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, normal).multiply(new THREE.Quaternion().setFromAxisAngle(UP, place.angle - heading * RAD));
  return out.compose(new THREE.Vector3(px, place.sea ? 0 : h(0, 0), pz), turn, new THREE.Vector3(1, 1, 1));
}

export function targetStream(group, utm, getHeight = () => 0, ctx = {}, places = PLACES) {
  const night = ctx.nightK > 0, sites = places.map((p) => ({ ...p, root: null, near: null, far: null, dish: [], drone: [], ground: null, look: 0, ready: false }));
  /** Into the flight's grid; its north is not the map's. */
  function locate() {
    for (const s of sites) {
      const [x, north] = utm.fwd(s.lon, s.lat), [a, n] = utm.fwd(s.lon - 1e-5, s.lat), [b, m] = utm.fwd(s.lon + 1e-5, s.lat), angle = Math.atan2(m - n, b - a);
      Object.assign(s, { x, z: -north, angle, cos: Math.cos(angle), sin: Math.sin(angle) });
    }
  }
  locate();
  const matrix = new THREE.Matrix4(), part = new THREE.Matrix4();
  let gltf = null, asked = null, again = 0, closed = false;

  const material = () => gltf.scene.getObjectByName('hangar').material;
  function free(model) {
    const seen = new Set();
    model.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); seen.add(o.material); } });
    for (const m of seen) { m.map?.dispose(); m.dispose(); }
  }
  function ask() {
    if (asked || gltf || !ctx.loader?.loadGLTF || performance.now() < again) return;
    const mine = asked = ctx.loader.loadGLTF(TARGETS_URL, { cache: false }).then((model) => {
      if (closed || asked !== mine) return free(model);
      gltf = model; asked = null;
      if (night) nightCoat(material());
    }).catch(() => { if (asked === mine) { asked = null; again = performance.now() + RETRY; } });
  }
  /** All that stands still, in one geometry; the dishes only in the coarse one, where they do not turn. */
  function merged(s, end) {
    const parts = [];
    for (const thing of s.things) {
      if (thing[4]) continue;
      stand(thing, s, getHeight, matrix);
      const add = (name, m) => parts.push(gltf.scene.getObjectByName(name + end).geometry.clone().applyMatrix4(m));
      const { dish } = TARGETS[thing[0]];
      add(thing[0], matrix);
      if (dish && end) add(`${thing[0]}_dish`, part.makeTranslation(...dish).premultiply(matrix));
    }
    const g = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    g.computeBoundingSphere();
    return g;
  }
  function mesh(s, end) {
    const m = new THREE.Mesh(merged(s, end), material());
    m.name = `targets-${s.id}${end}`; m.visible = false; m.receiveShadow = true;
    m.castShadow = !night && !end && !!ctx.quality?.cityShadows;
    s.root.add(m);
    return m;
  }
  /** The heights under the things: their places are mended when the finer relief has come in. */
  const heights = (s) => (s.sea ? [] : s.things.map(([, e, n]) => getHeight(s.x + s.cos * e - s.sin * n, s.z - s.sin * e - s.cos * n)));
  function build(s) {
    const ground = heights(s);
    if (!ground.every(Number.isFinite)) return;
    s.ground = ground; s.ready = false;
    s.root = new THREE.Group(); s.root.name = `targets-${s.id}`; s.root.position.set(s.x, 0, s.z);
    s.far = mesh(s, '_lod');
    for (const thing of s.things) {
      const [kind, , , , up] = thing, { dish } = TARGETS[kind];
      if (!up && !dish) continue;
      const t = createTarget(gltf, kind);
      stand(thing, s, getHeight, matrix).decompose(t.object.position, t.object.quaternion, t.object.scale);
      if (up) { s.drone.push({ t, x: t.object.position.x, y: t.object.position.y + up, z: t.object.position.z, turn: 0 }); } else {
        // (the radar's foot is in the merged geometry: only its dish is taken from here)
        t.object.traverse((o) => { if (o.isLOD && o.name === kind) o.visible = false; });
        s.dish.push({ t, thing });
      }
      t.object.traverse((o) => { if (o.isMesh) o.castShadow = !night && !!ctx.quality?.cityShadows; });
      t.object.visible = false; s.root.add(t.object);
    }
    const root = s.root, show = () => { if (!closed && s.root === root) { s.ready = true; group.add(root); } };
    // Its program is linked before the first picture that needs it.
    if (ctx.playable && ctx.precompile && ctx.renderer?.isWebGLRenderer) {
      let job; try { job = Promise.resolve(ctx.precompile(root, false)); } catch { job = Promise.resolve(); }
      job.catch(() => {}).then(show);
    } else show();
  }
  function settle(s) {
    const ground = heights(s);
    if (ground.every((h, i) => Number.isFinite(h) && Math.abs(h - s.ground[i]) < 0.05)) return;
    if (!ground.every(Number.isFinite)) return;
    s.ground = ground;
    for (const [m, end] of [[s.far, '_lod'], [s.near, '']]) if (m) { m.geometry.dispose(); m.geometry = merged(s, end); }
    for (const { t, thing } of s.dish) stand(thing, s, getHeight, matrix).decompose(t.object.position, t.object.quaternion, t.object.scale);
  }
  function clear(s) {
    if (!s.root) return;
    s.root.removeFromParent(); s.far.geometry.dispose(); s.near?.geometry.dispose();
    s.root = s.near = s.far = null; s.dish.length = s.drone.length = 0;
  }
  function move(s, dt) {
    for (const { t } of s.dish) t.turn(dt);
    for (const d of s.drone) {
      d.turn = (d.turn + dt * SPEED / CIRCLE) % (2 * Math.PI);
      const o = d.t.object; o.position.set(d.x + Math.cos(d.turn) * CIRCLE, d.y, d.z - Math.sin(d.turn) * CIRCLE);
      o.rotation.set(0, d.turn, BANK, 'YXZ');                                       // (to the left, its nose along the circle)
    }
  }

  return {
    update(point, dt = 0) {
      let within = false, built = false;
      for (const s of sites) {
        const d = Math.hypot(point.x - s.x, point.z - s.z);
        if (d < DROP) within = within || d < LOAD || !!gltf;
        if (!(d < DROP)) { clear(s); continue; }
        if (d < LOAD) ask();
        if (!gltf || d > LOAD) continue;
        if (!s.root) { if (!built && d < SHOW * 1.3) { build(s); built = true; } continue; }
        if (!s.ready) continue;
        if ((s.look += dt) > LOOK) { s.look = 0; if (!s.sea) settle(s); }
        const eye = Math.hypot(d, (point.altitudeM ?? 0) - (s.ground[0] ?? 0)), close = eye < NEAR * (s.near?.visible ? BACK : 1);
        if (close && !s.near) { if (built) continue; s.near = mesh(s, ''); built = true; }
        s.root.visible = eye < SHOW;
        if (!s.root.visible) continue;
        if (s.near) s.near.visible = close;
        s.far.visible = !close;
        for (const { t } of s.dish) t.object.visible = close;
        for (const v of s.drone) v.t.object.visible = eye < SMALL;
        if (eye < SMALL) move(s, dt);
      }
      if (gltf && !within) { free(gltf); gltf = null; }
    },
    /** The flight's grid has a new origin. */
    reproject() { for (const s of sites) clear(s); locate(); },
    dispose() { closed = true; for (const s of sites) clear(s); sites.length = 0; if (gltf) free(gltf); gltf = null; },
  };
}
