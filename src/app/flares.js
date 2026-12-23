// Display flares (fighters: F-16, NF-5, F-22). Space in the air (B stays the wheel brake), the FLARE button on phones.
//
// Two parts:
//   createFlareLogic()  when salvos go (pure, no three.js: tests/flares.test.mjs). Two modes, chosen in the menu:
//     'limited' (default)  10 salvos, one per press; the load comes back full 2 minutes after the first one is used
//                          (the timer runs while the load is short, as a ground crew re-arming between passes would).
//     'unlimited'          a salvo on the press, then one every 0.75 s while the key / button is held. 0.75 s: a dense,
//                          even curtain behind a display pass (the display teams fire long strings, not single shots)
//                          while the pool (below) stays within budget: 2 pairs per salvo × a 4.5 s burn ≈ 24 burning.
//                          Phones: every 1.3 s (main.js), ≈ 14 burning, their pool.
//   createFlares(scene)  what they look like: each salvo is two left/right pairs 0.15 s apart, ejected down and out of
//     the aft fuselage with the aircraft's velocity, slowed hard by drag (they fall behind and arc down), burning 4.5 s.
//     - the burning head: an additive camera-facing glare (white-hot core, warm halo) that keeps a minimum on-screen
//       size, so a flare far away is still a point of light (one instanced draw, the pool's positions uploaded each frame);
//     - the trail: white smoke from src/app/smoke.js (its own instance, one emitter per pool slot), glowing warm for a
//       moment behind the head;
//     - light: one PointLight (desktop; created at startup by main.js so the scene's light count never changes) at the
//       burning flares' centre of brightness, so they light the aircraft, the smoke and the ground at night.
//     Phones: a smaller pool, no light.
import * as THREE from 'three';
import { createSmoke } from './smoke.js';

export const FLARE = {
  capacity: 10, refillSec: 120,   // limited mode: salvos, seconds to the full load again
  holdInterval: 0.75,             // unlimited mode: seconds between salvos while held
  pairs: 2, pairGap: 0.15,        // a salvo: left/right pairs and the time between them
  burn: 4.5,                      // s
  eject: 24,                      // m/s from the dispenser
  drag: 0.012,                    // 1/m: dv/dt = -k·|v|·v (≈ 29 m/s terminal fall)
};
export const FLARE_MODES = ['limited', 'unlimited'];

export { hasFlares } from '../aircraft/display-options.js';

/**
 * Salvo timing. update(dt, held) once per frame (held: the flare key / button is down) → number of salvos to fire now
 * (0 or 1); `empty` is true for the frame a press finds the limited load used up.
 */
export function createFlareLogic({ mode = 'limited', capacity = FLARE.capacity, refillSec = FLARE.refillSec, holdInterval = FLARE.holdInterval } = {}) {
  let m = FLARE_MODES.includes(mode) ? mode : 'limited';
  let count = capacity, refillT = 0, wasHeld = false, holdT = 0, empty = false;
  const api = {
    get mode() { return m; },
    setMode(v) { if (FLARE_MODES.includes(v) && v !== m) { m = v; api.reset(); } },
    get count() { return count; },
    get capacity() { return capacity; },
    /** Limited mode: seconds until the load is full again (0 when full or unlimited). */
    get refillLeft() { return m === 'limited' && count < capacity ? Math.max(0, refillSec - refillT) : 0; },
    get empty() { return empty; },
    reset() { count = capacity; refillT = 0; wasHeld = false; holdT = 0; empty = false; },
    /** Hold without firing (paused, landed, crashed): a key still down after it fires nothing; the next salvo needs a
     *  new press. */
    release() { wasHeld = true; holdT = 0; },
    update(dt, held) {
      dt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
      empty = false;
      let n = 0;
      const press = held && !wasHeld;
      wasHeld = !!held;
      if (m === 'limited') {
        if (count < capacity) {
          refillT += dt;
          if (refillT >= refillSec) { count = capacity; refillT = 0; }
        }
        if (press) {
          if (count > 0) { count--; n = 1; } else empty = true;
        }
      } else if (press) { n = 1; holdT = 0; }
      else if (held) {
        holdT += dt;
        if (holdT >= holdInterval) { holdT -= holdInterval; n = 1; }
      }
      return n;
    },
  };
  return api;
}

// ------------------------------------------------------------------------------------------------ the look
const HEAD_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aPos;            // xyz from the mesh (smoke.js: 32-bit positions), w brightness 0..1 (0: hidden)
  uniform float uCore; uniform float uMinAng;
  varying vec2 vUv; varying float vI;
  void main() {
    vI = aPos.w;
    vec3 p = aPos.xyz;
    float d = length(cameraPosition - modelMatrix[3].xyz - p);
    // world size, but never below uMinAng (rad) on screen: a far flare stays a visible point of light
    float s = max(uCore, d * uMinAng) * step(0.001, aPos.w);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    mv.xy += position.xy * s;
    vUv = position.xy;
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
const HEAD_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uGain;
  varying vec2 vUv; varying float vI;
  void main() {
    #include <logdepthbuf_fragment>
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0 || vI <= 0.0) discard;
    float core = exp(-r2 * 60.0), halo = exp(-r2 * 7.0) * 0.45, rim = exp(-r2 * 2.2) * 0.12;
    // magnesium: white-hot centre, a warm glare round it
    vec3 col = vec3(1.0, 0.97, 0.92) * core * 6.0 + vec3(1.0, 0.72, 0.42) * (halo + rim);
    gl_FragColor = vec4(col * vI * uGain, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const FLARE_PRESETS = {
  desktop: { pool: 28 },
  phone: { pool: 14 },
};
const LIGHT_CD = 9000;   // candela per burning flare (three.js physical lights), at most six counted

/**
 * @param {THREE.Scene} scene
 * @param {{ preset?: 'desktop'|'phone', light?: THREE.PointLight|null }} opts  light: main.js's flare light (desktop)
 * Use: const fx = createFlares(scene, { preset, light }); fx.salvo(aircraftObject, velocity, dispensers) on a salvo;
 * fx.update(dt, time) every frame (dt 0 while paused; time monotonic, s).
 */
export function createFlares(scene, { preset = 'desktop', light = null } = {}) {
  const P = FLARE_PRESETS[preset] || FLARE_PRESETS.desktop;
  const N = P.pool;
  // heads: one instanced quad
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  aPos.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPos', aPos);
  geo.instanceCount = N;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const material = new THREE.ShaderMaterial({
    name: 'flare-head', vertexShader: HEAD_VS, fragmentShader: HEAD_FS,
    uniforms: { uCore: { value: 2.6 }, uMinAng: { value: 0.0045 }, uGain: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  material.customProgramCacheKey = () => 'flare-head';
  const heads = new THREE.Mesh(geo, material);
  heads.name = 'flare_heads';
  heads.frustumCulled = false;
  heads.renderOrder = 9;   // after the smoke (8): the glare over its own trail
  heads.visible = false;
  scene.add(heads);

  // trails: display smoke, thinner, glowing for a moment behind the head
  const smoke = createSmoke(scene, { preset, maxEmitters: N });
  smoke.mesh.name = 'flare_trails';
  const su = smoke.material.uniforms;
  su.uW0.value = 0.22; su.uGrow.value = 0.75; su.uSink.value = 0.25; su.uOpacity.value = 0.8; su.uGlow.value = 1;

  const flares = [];
  for (let i = 0; i < N; i++) flares.push({ on: false, t: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), seed: i * 1.7, em: smoke.emitter() });
  const queue = [];   // pairs still to go: { at, obj, vel, points }
  let time = 0, next = 0, active = 0;
  const tmp = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion();

  function launch(at, vel, ejectDir) {
    let f = null;
    for (let k = 0; k < N; k++) { const c = flares[(next + k) % N]; if (!c.on) { f = c; next = (next + k + 1) % N; break; } }
    if (!f) { f = flares[next]; next = (next + 1) % N; f.em.emit(f.p, false); }   // pool full: the oldest goes out
    f.on = true; f.t = 0;
    f.p.copy(at);
    f.v.copy(vel).addScaledVector(ejectDir, FLARE.eject);
  }

  function firePair(e) {
    e.obj.updateMatrixWorld();
    q.setFromRotationMatrix(e.obj.matrixWorld);
    for (const pt of e.points) {
      tmp.set(pt[0], pt[1], pt[2]).applyMatrix4(e.obj.matrixWorld);
      // down and out, a little aft (model frame: x right, y up, nose −z), a few degrees of scatter per flare
      const side = Math.sign(pt[0]) || 1;
      dir.set(side * (0.55 + 0.1 * Math.random()), -0.8 - 0.1 * Math.random(), 0.2).normalize().applyQuaternion(q);
      launch(tmp, e.vel, dir);
    }
  }

  /**
   * A salvo from the aircraft: `obj` its scene object (world matrix: position and attitude), `vel` its velocity (world,
   * m/s), `points` the dispensers in the model frame ([[x, y, z], …]). The pairs follow the aircraft as it flies on.
   */
  function salvo(obj, vel, points) {
    for (let k = 0; k < FLARE.pairs; k++) queue.push({ at: time + k * FLARE.pairGap, obj, vel: vel.clone(), points });
  }

  const G = 9.81;
  function update(dt, t) {
    time = t;
    for (let k = 0; k < queue.length;) {
      if (queue[k].at <= time) { firePair(queue[k]); queue.splice(k, 1); } else k++;
    }
    active = 0;
    let lx = 0, ly = 0, lz = 0, lw = 0;
    const a = aPos.array, o = heads.position, lit = flares.find((f) => f.on);
    if (lit) o.copy(lit.p);
    for (let i = 0; i < N; i++) {
      const f = flares[i];
      if (!f.on) { a[i * 4 + 3] = 0; continue; }
      if (dt > 0) {
        f.t += dt;
        const sp = f.v.length();
        f.v.multiplyScalar(1 / (1 + FLARE.drag * sp * dt));   // (implicit: stable at 250 m/s and 30 Hz)
        f.v.y -= G * dt;
        f.p.addScaledVector(f.v, dt);
      }
      const k = f.t / FLARE.burn;
      if (k >= 1) { f.on = false; a[i * 4 + 3] = 0; f.em.emit(f.p, false); continue; }
      // ignition flash, a steady burn with a magnesium flicker, then it dies down over the last 30 %
      const fl = 0.85 + 0.15 * Math.sin(f.t * 37 + f.seed) * Math.sin(f.t * 23.1 + f.seed * 2.3);
      const bright = Math.min(1, f.t / 0.06 + 0.05) * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1) * fl * (f.t < 0.25 ? 1.35 : 1);
      a[i * 4] = f.p.x - o.x; a[i * 4 + 1] = f.p.y - o.y; a[i * 4 + 2] = f.p.z - o.z; a[i * 4 + 3] = bright;
      f.em.emit(f.p, k < 0.92);   // the smoke stops just before the flare goes out
      active++;
      lx += f.p.x * bright; ly += f.p.y * bright; lz += f.p.z * bright; lw += bright;
    }
    aPos.needsUpdate = true;
    heads.visible = active > 0;
    smoke.update(t);
    if (light) {
      if (lw > 0.01) { light.position.set(lx / lw, ly / lw, lz / lw); light.intensity = LIGHT_CD * Math.min(lw, 6); }
      else light.intensity = 0;
    }
  }

  return {
    heads, smoke, salvo, update,
    get active() { return active; },
    get pending() { return queue.length; },
    setLighting(o) { smoke.setLighting(o); },
    setWind(v) { smoke.setWind(v); },
    clear() {
      queue.length = 0;
      for (const f of flares) f.on = false;
      aPos.array.fill(0); aPos.needsUpdate = true;
      heads.visible = false; smoke.clear(); active = 0;
      if (light) light.intensity = 0;
    },
    dispose() { scene.remove(heads); geo.dispose(); material.dispose(); smoke.dispose(); },
  };
}

/** Flare light for main.js (desktop): in the scene from the start (a fixed light count), dark until a flare burns. */
export function createFlareLight() {
  const l = new THREE.PointLight(0xffe4bc, 0, 600, 2);
  l.name = 'flare_light';
  l.castShadow = false;
  return l;
}

/** Dispensers in the model frame (x right, y up, nose −z): under the aft fuselage, from the model's bounds. */
export function dispenserPoints(bounds) {
  const L = (bounds && bounds.length) || 15, H = (bounds && bounds.height) || 4.5;
  return [[-0.55, -0.16 * H, 0.3 * L], [0.55, -0.16 * H, 0.3 * L]];
}
