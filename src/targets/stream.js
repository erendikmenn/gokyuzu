// The targets of places.js in a flight over the World map. PICTURE ONLY: whole models on a platform at sea, a ship that lies there, a
// drone that flies its circle. Nothing can touch them and they tell nobody where they are.
//
//   const t = targetStream(group, utm, ctx)      → { update(point, dt), reproject(), dispose() }; point: x, z and altitudeM of the eye
//
// Nothing is asked for before a place is within LOAD metres; the model file leaves the memory again when the last one is DROP away.
// A place is one draw: everything that stands there in one geometry, coarse from NEAR on, the near one only built when it is needed, one
// thing a frame. Two more near by: the radar's dish and the drone, which move.
import * as THREE from 'three';
import { nightCoat } from '../aircraft/night-skin.js';
import { nextFrame } from '../core/slices.js';
import { TARGETS, TARGETS_URL, createTarget } from './index.js';
import { PLACES } from './places.js';

export const LOAD = 30000, DROP = 40000;
const SHOW = 15000;                    // m: a hangar is some 3 px wide there at 1080p
const NEAR = 1100, BACK = 1.15;        // the near models, from the nearest thing on; how much farther away they are left again
const SMALL = 4000;                    // the dish and the drone
const RETRY = 30000;                   // ms after a failed download
const CIRCLE = 900, SPEED = 70;        // the drone's circle (m, m/s)
const BANK = Math.atan(SPEED * SPEED / (9.81 * CIRCLE));
const RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), turn = new THREE.Quaternion(), normals = new THREE.Matrix3();

/** Where a thing stands in its place: x east, y up, z south; on the deck if there is one. */
function stand([kind, east, north, heading, up = 0], deck, out) {
  turn.setFromAxisAngle(UP, -heading * RAD);
  return out.compose(at.set(east, up || (TARGETS[kind].deck ? 0 : deck), -north), turn, ONE);
}

/** At the edge of a thin part a colour per corner can fall below nothing: a white dot that twinkles (at night night-skin.js sees to it). */
function dayCoat(m) {
  m.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = max( diffuseColor.rgb, 0.0 );'); };
  m.customProgramCacheKey = () => 'targets-day';
}

/** One geometry of many, `parts`: [[geometry, matrix]]. Every call of the function it returns adds one of them; the last call returns the whole. */
function merging(parts) {
  let n = 0, m = 0, v = 0, f = 0, done = 0;
  for (const [g] of parts) { n += g.attributes.position.count; m += g.index.count; }
  const out = { position: [new Float32Array(3 * n), 3], normal: [new Int8Array(3 * n), 3, true], uv: [new Uint16Array(2 * n), 2, true], color: [new Uint8Array(4 * n), 4, true] }, index = new Uint32Array(m);
  const round = new THREE.Sphere(), one = new THREE.Sphere();                          // (around the things' own: no last look at every point)
  const P = out.position[0], N = out.normal[0], T = out.uv[0], C = out.color[0];
  return () => {
    const [g, matrix] = parts[done++], { position, normal, uv, color } = g.attributes, count = position.count;
    if (!g.boundingSphere) g.computeBoundingSphere();
    round.union(one.copy(g.boundingSphere).applyMatrix4(matrix));
    normals.getNormalMatrix(matrix);
    for (let i = 0, o = v; i < count; i++, o++) {
      at.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(P, 3 * o);
      at.fromBufferAttribute(normal, i).applyMatrix3(normals).normalize();
      N[3 * o] = Math.round(at.x * 127); N[3 * o + 1] = Math.round(at.y * 127); N[3 * o + 2] = Math.round(at.z * 127);
      T[2 * o] = Math.round(uv.getX(i) * 65535); T[2 * o + 1] = Math.round(uv.getY(i) * 65535);
      C[4 * o] = Math.round(color.getX(i) * 255); C[4 * o + 1] = Math.round(color.getY(i) * 255); C[4 * o + 2] = Math.round(color.getZ(i) * 255); C[4 * o + 3] = 255;
    }
    for (let i = 0; i < g.index.count; i++) index[f + i] = g.index.getX(i) + v;
    v += count; f += g.index.count;
    if (done < parts.length) return null;
    const whole = new THREE.BufferGeometry();
    for (const k of Object.keys(out)) whole.setAttribute(k, new THREE.BufferAttribute(...out[k]));
    whole.setIndex(new THREE.BufferAttribute(index, 1)); whole.boundingSphere = round;
    return whole;
  };
}

export function targetStream(group, utm, ctx = {}, places = PLACES) {
  const night = ctx.nightK > 0, sites = places.map((p) => ({
    ...p, deck: TARGETS[p.things[0][0]].deck ?? 0, reach: Math.max(...p.things.map(([, e, n, , up]) => (up ? 0 : Math.hypot(e, n)))), root: null, near: null, far: null, dish: [], drone: [], ready: false,
  }));
  function put(s) { if (s.root) { s.root.position.set(s.x, 0, s.z); s.root.rotation.y = s.angle; } }
  /** Into the flight's grid; its north is not the map's. */
  function locate() {
    for (const s of sites) {
      const [x, north] = utm.fwd(s.lon, s.lat), [a, n] = utm.fwd(s.lon - 1e-5, s.lat), [b, m] = utm.fwd(s.lon + 1e-5, s.lat), angle = Math.atan2(m - n, b - a);
      Object.assign(s, { x, z: -north, angle }); put(s);
    }
  }
  locate();
  const matrix = new THREE.Matrix4();
  let gltf = null, asked = null, again = 0, closed = false, job = null;     // job: { s, end, step }, the geometry that is being put together

  const material = () => gltf.scene.getObjectByName('hangar').material;
  function free(model) {
    const seen = new Set();
    model.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); seen.add(o.material); } });
    for (const m of seen) { m.map?.dispose(); m.dispose(); }
  }
  function ask() {
    if (asked || gltf || !ctx.loader?.loadGLTF || performance.now() < again) return;
    const mine = asked = ctx.loader.loadGLTF(TARGETS_URL, { cache: false, pause: nextFrame }).then((model) => {
      if (closed || asked !== mine) return free(model);
      gltf = model; asked = null;
      if (night) nightCoat(material()); else dayCoat(material());
    }).catch(() => { if (asked === mine) { asked = null; again = performance.now() + RETRY; } });
  }
  /** All that stands still, in one geometry; without the dishes, which turn. */
  function start(s, end) {
    job = { s, end, step: () => (job.step = merging(list(s, end)))() };
  }
  function list(s, end) {
    const parts = [];
    for (const thing of s.things) {
      if (thing[4]) continue;
      parts.push([gltf.scene.getObjectByName(thing[0] + end).geometry, stand(thing, s.deck, new THREE.Matrix4())]);
    }
    return parts;
  }
  function work() {
    const { s, end, step } = job, geometry = step();
    if (!geometry) return;
    job = null;
    const m = new THREE.Mesh(geometry, material());
    m.name = `targets-${s.id}${end}`; m.visible = false; m.receiveShadow = true;
    m.castShadow = !night && !end && !!ctx.quality?.cityShadows;
    if (end) build(s, m); else { s.near = m; s.root.add(m); }
  }
  /** A model that is missing or cannot be read: said once, not tried again every frame. What is there already stays. */
  function tryWork() {
    const { s, end } = job;
    try { work(); } catch (e) { job = null; if (end) clear(s); s.broken = true; console.warn(`targets: ${s.id}${end} cannot be drawn`, e); }
  }
  function build(s, far) {
    s.ready = false;
    s.root = new THREE.Group(); s.root.name = `targets-${s.id}`; put(s);
    s.far = far; s.root.add(far);
    for (const thing of s.things) {
      const [kind, , , , up] = thing, { dish } = TARGETS[kind];
      if (!up && !dish) continue;
      const t = createTarget(gltf, kind);
      stand(thing, s.deck, matrix).decompose(t.object.position, t.object.quaternion, t.object.scale);
      if (up) { s.drone.push({ t, x: t.object.position.x, y: t.object.position.y, z: t.object.position.z, turn: 0 }); } else {
        // (the radar's foot is in the merged geometry: only its dish is taken from here)
        t.object.traverse((o) => { if (o.isLOD && o.name === kind) o.visible = false; });
        s.dish.push(t);
      }
      t.object.traverse((o) => { if (o.isMesh) o.castShadow = !night && !!ctx.quality?.cityShadows; });
      t.object.visible = false; s.root.add(t.object);
    }
    const root = s.root, show = () => { if (!closed && s.root === root) { s.ready = true; group.add(root); } };
    // Its program is linked before the first picture that needs it.
    if (ctx.playable && ctx.precompile && ctx.renderer?.isWebGLRenderer) {
      let linked; try { linked = Promise.resolve(ctx.precompile(root, false)); } catch { linked = Promise.resolve(); }
      linked.catch(() => {}).then(show);
    } else show();
  }
  function clear(s) {
    if (job?.s === s) job = null;
    s.broken = false;
    if (!s.root) return;
    s.root.removeFromParent(); s.far.geometry.dispose(); s.near?.geometry.dispose();
    s.root = s.near = s.far = null; s.dish.length = s.drone.length = 0;
  }
  function move(s, dt) {
    for (const t of s.dish) t.turn(dt);
    for (const d of s.drone) {
      d.turn = (d.turn + dt * SPEED / CIRCLE) % (2 * Math.PI);
      const o = d.t.object; o.position.set(d.x + Math.cos(d.turn) * CIRCLE, d.y, d.z - Math.sin(d.turn) * CIRCLE);
      o.rotation.set(0, d.turn, BANK, 'YXZ');                                       // (to the left, its nose along the circle)
    }
  }

  return {
    update(point, dt = 0) {
      let within = false;
      for (const s of sites) {
        const d = Math.hypot(point.x - s.x, point.z - s.z);
        if (d < DROP) within = within || d < LOAD || !!gltf;
        if (!(d < DROP)) { clear(s); continue; }
        if (d < LOAD) ask();
        if (!gltf || d > LOAD) { if (s.root) s.root.visible = false; continue; }
        if (!s.root) { if (!job && !s.broken && d < SHOW * 1.3) start(s, '_lod'); continue; }
        if (!s.ready) continue;
        const eye = Math.hypot(d, point.altitudeM ?? 0), close = eye < NEAR * (s.near?.visible ? BACK : 1) + s.reach;
        if (close && !s.near && !job && !s.broken) start(s, '');
        s.root.visible = eye < SHOW;
        if (!s.root.visible) continue;
        const fine = close && !!s.near;                                             // (the coarse one until the near one is there)
        if (s.near) s.near.visible = fine;
        s.far.visible = !fine;
        for (const t of s.dish) t.object.visible = eye < SMALL;
        for (const v of s.drone) v.t.object.visible = eye < SMALL;
        if (eye < SMALL) move(s, dt);
      }
      if (job) tryWork();
      if (gltf && !within) { free(gltf); gltf = null; }
    },
    /** The flight's grid has a new origin: what stands there is moved along. */
    reproject() { locate(); },
    dispose() { closed = true; for (const s of sites) clear(s); sites.length = 0; if (gltf) free(gltf); gltf = null; },
  };
}
