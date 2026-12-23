// Display smoke (SoloTürk F-16, Türk Yıldızları NF-5): every trail of every emitter is ONE InstancedMesh, one draw call.
//
// Each instance is one ribbon segment between two emitted points (p0 → p1, with their birth times). The vertex shader
// turns the unit quad into a camera-facing strip whose width grows with age (√age: a diffusing puff) and whose points sink
// and drift slowly; the fragment shader fades it with age and across the strip (soft edges). So the CPU writes only the
// segment it closes and the one still growing from the last point to the nozzle (two instances per emitter per frame,
// uploaded with addUpdateRange), and an expired segment collapses to a point in the vertex stage (no fill cost).
//
// Phone budget: few, longer segments (the ring per emitter is smaller, the life shorter), segments within a few metres of
// the camera fade out (a strip passing through the camera would fill the screen: the expensive case is looking along the
// trail from the cockpit or chase view). Points are kept relative to the mesh, which stands near the aircraft: a card counts in 32
// bits, 6-12 cm a step 1,000 km from a map's origin, and the trail shook against the aircraft by up to 25 cm (Van). Lighting: the sun and sky colour of the environment (aerialParams) on a white
// albedo with a little forward scattering; the aerial perspective of the scene applies through the fog chunks.
import * as THREE from 'three';

const VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 aP0; attribute vec3 aP1; attribute vec2 aT; attribute vec4 aCol;
  uniform float uTime; uniform float uLife; uniform float uW0; uniform float uGrow; uniform float uSink; uniform vec3 uDrift;
  uniform float uNear;
  varying vec2 vUv; varying float vA; varying vec3 vCol; varying vec3 vWDir; varying float vBorn; varying float vAge;
  void main() {
    float x = position.x;                       // 0 at p0, 1 at p1
    float born = mix(aT.x, aT.y, x);
    float age = max(uTime - born, 0.0);
    float live = step(age, uLife) * step(0.0, aT.y - aT.x + 1e-6) * aCol.a;
    vec3 p = mix(aP0, aP1, x);
    p += uDrift * age;
    p.y -= uSink * age;
    // spread with age (capped), ±12 % width wobble over the birth time so the trail is no ruler-straight strip
    float w = min(uW0 + uGrow * sqrt(age), 4.0) * (1.0 + 0.12 * sin(born * 5.1 + 1.3)) * live;
    vec3 seg = aP1 - aP0;
    float L = length(seg);
    vec3 dir = L > 1e-4 ? seg / L : vec3(0.0, 0.0, 1.0);
    vec3 cam = cameraPosition - modelMatrix[3].xyz;
    vec3 toCam = cam - p;
    float dCam = length(toCam);
    vec3 side = cross(dir, toCam / max(dCam, 1e-3));
    float sl = length(side);
    side = sl > 1e-3 ? side / sl : vec3(0.0, 1.0, 0.0);
    p += side * position.y * w;
    // age fade (a short gap behind the nozzle, then a soft fade-in: no hard start edge; long fade-out),
    // near-camera fade (no screen-filling strips; the chase camera sits on a centreline trail)
    float k = age / uLife;
    vA = smoothstep(0.012, 0.045, age) * (1.0 - k) * (1.0 - k) * smoothstep(uNear, uNear * 3.0, dCam) * live;
    // thinner as it spreads: the same amount of smoke over a wider strip
    vA *= clamp(0.6 / max(w, 1e-3), 0.25, 1.0);
    vBorn = born;
    vAge = age;
    vUv = vec2(x, position.y);
    vCol = aCol.rgb;
    vWDir = normalize(p - cam);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;

const FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uSun; uniform vec3 uSunDir; uniform vec3 uAmb; uniform float uOpacity; uniform float uGlow;
  varying vec2 vUv; varying float vA; varying vec3 vCol; varying vec3 vWDir; varying float vBorn; varying float vAge;
  void main() {
    #include <logdepthbuf_fragment>
    // puffs: two slow waves over the birth time ragged the edges and the density (no texture fetch)
    float n = sin(vBorn * 7.3 + vUv.y * 2.1) * sin(vBorn * 3.1 - vUv.y * 4.7);
    float y = vUv.y * (1.0 + 0.22 * n);
    float e = 1.0 - min(y * y, 1.0);              // soft edges across the strip
    float a = vA * e * e * uOpacity * (0.8 + 0.2 * n);
    if (a < 0.004) discard;
    float mu = dot(vWDir, uSunDir);
    float fwd = 0.55 + 0.45 * pow(max(mu, 0.0), 4.0);   // brighter looking toward the sun (forward scattering)
    vec3 col = vCol * (uSun * fwd * 0.55 + uAmb * 1.2);
    col += uGlow * vec3(1.0, 0.7, 0.4) * 2.5 * exp(-vAge * 4.0);   // (flare trails: lit by the burning head just ahead)
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

const REANCHOR = 4000;   // m (a 32-bit step of 0.5 mm)

/** Quality presets: segments per emitter, metres / seconds between emitted points, life (s). */
export const SMOKE_PRESETS = {
  desktop: { perEmitter: 256, segLen: 9, segTime: 0.12, life: 26, near: 5 },
  phone: { perEmitter: 96, segLen: 16, segTime: 0.22, life: 14, near: 6 },
};

// linear RGB (the shader writes them through the output colour-space conversion): red ≈ sRGB (200, 30, 40), a smoke red,
// not the salmon a linear 0.86 / 0.1 turns into
export const SMOKE_COLORS = {
  white: [0.92, 0.92, 0.9],
  red: [0.58, 0.013, 0.021],
  blue: [0.12, 0.28, 0.8],
  yellow: [0.95, 0.78, 0.1],
  green: [0.1, 0.6, 0.25],
};

/**
 * @param {{ preset?: 'desktop'|'phone', maxEmitters?: number }} opts
 * Use: const smoke = createSmoke(scene, { preset }); const e = smoke.emitter(); every frame e.emit(worldPos, on, rgb);
 * smoke.update(time) once per frame (time in s, monotonic).
 */
export function createSmoke(scene, { preset = 'desktop', maxEmitters = 4 } = {}) {
  const P = SMOKE_PRESETS[preset] || SMOKE_PRESETS.desktop;
  const cap = P.perEmitter * maxEmitters;
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const aP0 = mk(3), aP1 = mk(3), aT = mk(2), aCol = mk(4);
  quad.setAttribute('aP0', aP0); quad.setAttribute('aP1', aP1); quad.setAttribute('aT', aT); quad.setAttribute('aCol', aCol);
  quad.instanceCount = cap;
  // three.js culls by the base geometry's bounds: the strips live anywhere in the world
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);

  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uLife: { value: P.life }, uW0: { value: 0.15 }, uGrow: { value: 0.9 }, uSink: { value: 0.35 },
    uDrift: { value: new THREE.Vector3() }, uNear: { value: P.near }, uOpacity: { value: 0.85 }, uGlow: { value: 0 },
    uSun: { value: new THREE.Vector3(2.6, 2.4, 2.1) }, uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
    uAmb: { value: new THREE.Vector3(0.32, 0.36, 0.42) },
  }]);   // (fog: true needs three's fog uniforms)
  const material = new THREE.ShaderMaterial({
    name: 'smoke-trail', uniforms, vertexShader: VS, fragmentShader: FS,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });
  material.customProgramCacheKey = () => 'smoke-trail';   // (the node path's port key, docs/perf/webgpu-port.md)
  const mesh = new THREE.Mesh(quad, material);
  mesh.name = 'smoke_trails';
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.visible = false;   // until the first segment
  scene.add(mesh);

  // dirty instance range per emitter ring (rings are far apart in the buffer: one span each, not one across them)
  const dLo = new Int32Array(maxEmitters).fill(0x7fffffff), dHi = new Int32Array(maxEmitters).fill(-1);
  const touch = (i) => { const k = (i / P.perEmitter) | 0; if (i < dLo[k]) dLo[k] = i; if (i > dHi[k]) dHi[k] = i; };
  const p0a = aP0.array, p1a = aP1.array, at = mesh.position;
  /** The mesh to the aircraft once it is REANCHOR m away; what is in the air stays where it is. */
  const anchor = (p) => {
    if (!(Math.max(Math.abs(p.x - at.x), Math.abs(p.y - at.y), Math.abs(p.z - at.z)) >= REANCHOR)) return;   // (not a number: no)
    const x = Math.round(p.x) - at.x, y = Math.round(p.y) - at.y, z = Math.round(p.z) - at.z;
    for (const a of [p0a, p1a]) for (let i = 0; i < a.length; i += 3) { a[i] -= x; a[i + 1] -= y; a[i + 2] -= z; }
    at.x += x; at.y += y; at.z += z;
    for (let k = 0; k < nEmitters; k++) { touch(k * P.perEmitter); touch((k + 1) * P.perEmitter - 1); }
  };
  const write = (i, p0, p1, t0, t1, c, alive) => {
    p0a[i * 3] = p0.x - at.x; p0a[i * 3 + 1] = p0.y - at.y; p0a[i * 3 + 2] = p0.z - at.z;
    p1a[i * 3] = p1.x - at.x; p1a[i * 3 + 1] = p1.y - at.y; p1a[i * 3 + 2] = p1.z - at.z;
    aT.array[i * 2] = t0; aT.array[i * 2 + 1] = t1;
    aCol.array[i * 4] = c[0]; aCol.array[i * 4 + 1] = c[1]; aCol.array[i * 4 + 2] = c[2]; aCol.array[i * 4 + 3] = alive ? c[3] ?? 1 : 0;
    touch(i);
  };

  let now = 0, nEmitters = 0, anyAlive = 0;
  const emitters = [];
  function emitter() {
    if (nEmitters >= maxEmitters) throw new Error('smoke: too many emitters');
    const base = nEmitters++ * P.perEmitter;
    const e = {
      base, next: 0, last: new THREE.Vector3(), lastT: 0, had: false, head: -1, color: SMOKE_COLORS.white, lastOn: 0,
      /** Call once per frame: world position of the nozzle, smoke on/off, colour (rgb 0..1; a fourth number thins it, 0..1). */
      emit(pos, on, rgb = SMOKE_COLORS.white) {
        if (!on) {
          if (e.had && e.head >= 0) {   // close the strip at the nozzle where it stopped
            write(base + e.head, e.last, pos, e.lastT, now, e.color, true);
            e.next = (e.next + 1) % P.perEmitter;
          }
          e.had = false; e.head = -1;
          return;
        }
        e.lastOn = now;
        anchor(pos);
        if (!e.had) { e.last.copy(pos); e.lastT = now; e.had = true; e.color = rgb; e.head = e.next; }
        const d = pos.distanceTo(e.last);
        if (d > 200) { e.last.copy(pos); e.lastT = now; }   // teleport (reset, respawn): no strip across the map
        if (d >= P.segLen || now - e.lastT >= P.segTime * 8 || (d > 0.5 && now - e.lastT >= P.segTime)) {
          // close the growing segment at this point, start the next one here
          write(base + e.head, e.last, pos, e.lastT, now, e.color, true);
          e.next = (e.next + 1) % P.perEmitter;
          e.head = e.next;
          e.last.copy(pos); e.lastT = now; e.color = rgb;
        }
        // the growing head: last point → nozzle
        write(base + e.head, e.last, pos, e.lastT, now, e.color, true);
      },
      /** Drop the whole trail (reset / aircraft change). */
      clear() {
        for (let i = 0; i < P.perEmitter; i++) aCol.array[(base + i) * 4 + 3] = 0;
        touch(base); touch(base + P.perEmitter - 1);
        e.had = false; e.head = -1; e.next = 0;
      },
    };
    emitters.push(e);
    return e;
  }

  // the update ranges stay until the mesh is drawn (a frame that updates without rendering would otherwise drop them),
  // cleared after the draw; when they pile up (many updates without a draw, or a renderer that never calls
  // onAfterRender) the list is emptied and stays empty until the next draw: an empty list is a full upload
  const ATTRS = [[aP0, 3], [aP1, 3], [aT, 2], [aCol, 4]];
  const MAX_RANGES = 4 * maxEmitters;
  let drawn = false, full = false;
  mesh.onAfterRender = () => { drawn = true; };
  function upload() {
    let any = 0;
    for (let k = 0; k < maxEmitters; k++) if (dHi[k] >= dLo[k]) any++;
    if (!any) return;
    if (drawn) { for (const [a] of ATTRS) a.clearUpdateRanges(); full = false; }
    else if (!full && aP0.updateRanges.length + any > MAX_RANGES) { for (const [a] of ATTRS) a.clearUpdateRanges(); full = true; }
    for (const [a, n] of ATTRS) {
      if (!full) for (let k = 0; k < maxEmitters; k++) if (dHi[k] >= dLo[k]) a.addUpdateRange(dLo[k] * n, (dHi[k] - dLo[k] + 1) * n);
      a.needsUpdate = true;
    }
    drawn = false;
    dLo.fill(0x7fffffff); dHi.fill(-1);
  }

  return {
    mesh, material, preset: P, emitter,
    /** Once per frame after the emitters: time (s, monotonic), optional environment colours. */
    update(time) {
      now = time;
      uniforms.uTime.value = time;
      upload();
      for (const e of emitters) if (e.had) anyAlive = time;
      mesh.visible = time - anyAlive < P.life + 1 && anyAlive > 0;
    },
    /** Sun / sky colour (linear, three.js units) and the sun direction of the environment. */
    setLighting({ sunColor, sunDir, ambient } = {}) {
      if (sunColor) uniforms.uSun.value.set(sunColor[0], sunColor[1], sunColor[2]);
      if (ambient) uniforms.uAmb.value.set(ambient[0], ambient[1], ambient[2]);
      if (sunDir) uniforms.uSunDir.value.copy(sunDir).normalize();
    },
    /** Wind (m/s, world): the smoke drifts with the air mass. */
    setWind(v) { if (v) uniforms.uDrift.value.copy(v); },
    clear() { for (const e of emitters) e.clear(); upload(); anyAlive = 0; mesh.visible = false; },
    dispose() { scene.remove(mesh); quad.dispose(); material.dispose(); },
  };
}
