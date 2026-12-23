// Everything soft in the rescue missions: smoke columns (fire, signal smoke, chimneys), flames with their sparks, the falling
// water. Each is one instanced draw whose pieces move in the vertex shader from their own phase; the CPU writes a few numbers
// when a piece is born again. No scene light is added (a light more would compile every material anew): the glow is in the colours.
import * as THREE from 'three';
import { aerialParams } from '../../../world-sf/environment-atmosphere.js';
import { rng } from '../../util.js';

const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
let noiseTex = null;
/** 64 px of tileable cloud noise (two octaves in r, three in g), made once. */
function noise() {
  if (noiseTex) return noiseTex;
  const N = 64, r = rng(5), out = new Uint8Array(N * N * 4);
  const layer = (c) => { const g = Array.from({ length: c * c }, r); return (x, y) => { const u = x / N * c, v = y / N * c, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, s = f * f * (3 - 2 * f), t = h * h * (3 - 2 * h), at = (a, b) => g[(a % c) + (b % c) * c]; return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; }; };
  const a = layer(4), b = layer(8), c = layer(16), d = layer(32);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, A = a(x, y), B = b(x, y), C = c(x, y), D = d(x, y);
    out[k] = 255 * (A * 0.62 + B * 0.38); out[k + 1] = 255 * (B * 0.5 + C * 0.32 + D * 0.18); out[k + 2] = 255 * D; out[k + 3] = 255;
  }
  noiseTex = new THREE.DataTexture(out, N, N);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping; noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}
export { noise as noiseTexture };

/** The day's light for these shaders (the values the air is drawn with), kept up to date by lights(). */
export const lightUniforms = () => ({ uSun: { value: new THREE.Vector3(2.6, 2.4, 2.1) }, uAmb: { value: new THREE.Vector3(0.32, 0.36, 0.42) }, uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.4) } });
export function lights(U) {
  if (!aerialParams.sunColor) return;
  U.uSun.value.fromArray(aerialParams.sunColor); U.uAmb.value.fromArray(aerialParams.ambient);
  const d = aerialParams.sunDir; if (d) { if (d.isVector3) U.uSunDir.value.copy(d); else U.uSunDir.value.fromArray(d); }
}

function quads(n, name, uniforms, vs, fs, { order = 6, ...opt } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const m = new THREE.ShaderMaterial({ name, uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...opt });
  m.customProgramCacheKey = () => name;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = order;
  return { g, m, mesh };
}
const inst = (g, name, size, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
/** Only what changed goes to the card. */
const send = (a, lo, hi) => { a.clearUpdateRanges(); a.addUpdateRange(lo * a.itemSize, (hi - lo + 1) * a.itemSize); a.needsUpdate = true; };

// ------------------------------------------------------------------------------------------------------------ smoke
const PUFF_VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed; attribute vec4 aBorn;             // phase and three random numbers; where it began, how thick
  uniform float uTime, uLife, uRise, uS0, uS1, uNear, uLean; uniform vec3 uWind; uniform vec3 uSunDir;
  varying vec2 vUv; varying float vA, vT, vSeed; varying vec3 vL;
  void main() {
    float t = fract(uTime / uLife + aSeed.x), age = t * uLife;
    float up = uRise * (1.0 - exp(-2.4 * t)) * 1.1 * (0.82 + 0.36 * aSeed.y);
    float size = mix(uS0, uS1, pow(t, 0.72)) * (0.72 + 0.56 * aSeed.z);
    vec3 p = aBorn.xyz + vec3(0.0, up, 0.0) + uWind * age * (uLean + (1.0 - uLean) * t);
    float w = age * 0.11 + aSeed.w * 6.28;
    p += vec3(sin(w), 0.25 * sin(w * 1.7 + aSeed.z * 9.0), cos(w * 0.8)) * size * 0.32;
    float d = length(cameraPosition - modelMatrix[3].xyz - p);
    vA = aBorn.w * smoothstep(0.0, 0.035, t) * (1.0 - smoothstep(0.55, 1.0, t)) * smoothstep(uNear, uNear * 4.0 + size * 0.7, d);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upV = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float a = aSeed.w * 6.28 + age * 0.02 * (aSeed.y - 0.5), c = cos(a), s = sin(a); vec2 q = position.xy;
    p += (right * q.x + upV * q.y) * size * step(0.004, vA);
    vUv = q; vT = t; vSeed = aSeed.w;
    vL = (viewMatrix * vec4(uSunDir, 0.0)).xyz; vL.xy = vec2(vL.x, vL.y);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;
const PUFF_FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uSun, uAmb, uC0, uC1, uGlow; uniform float uDense, uTime, uCool; uniform sampler2D tNoise;
  varying vec2 vUv; varying float vA, vT, vSeed; varying vec3 vL;
  void main() {
    #include <logdepthbuf_fragment>
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0 || vA < 0.004) discard;
    vec2 q = vUv * 0.33 + vec2(vSeed * 7.13, vSeed * 3.7 - uTime * 0.012);
    vec4 n = texture2D(tNoise, q); float m = n.r * 0.6 + texture2D(tNoise, q * 2.3 + 0.31).g * 0.4;
    float body = 1.0 - sqrt(r2);
    float a = smoothstep(0.0, 0.55, body + (m - 0.5) * 1.05) * vA * uDense;
    if (a < 0.004) discard;
    vec3 N = normalize(vec3(vUv + (n.gr - 0.5) * 1.1, sqrt(max(1.0 - r2, 0.0)) + 0.25));
    float l = dot(N, vL), lit = 0.42 + 0.58 * smoothstep(-0.7, 0.9, l);
    float back = pow(max(-vL.z, 0.0), 4.0) * (1.0 - body) * 0.5;               // the sun behind it: bright edges
    vec3 col = mix(uC0, uC1, smoothstep(0.0, 0.45, vT)) * (uSun * (0.30 * lit * lit + 0.03 + back * 0.3) + uAmb * (0.75 + 0.35 * N.y));
    col += uGlow * exp(-vT * uCool) * (0.35 + 0.65 * m) * vA / (1.0 + 2.2 * uSun.g);         // (by day the sun outshines the flames' light on it)
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/**
 * A column of smoke. o: { n, life (s), rise (m), s0, s1 (size at birth and at the end, m), from, to (colours, linear), glow, cool (how fast that goes, per life),
 * dense, wind {x, z} m/s, lean 0..1 (how much of the wind it has at the ground) }
 * birth(i, out): out.set(x, y, z, strength 0..1) from the mesh, whenever a puff is born again
 */
export function createPuffs(o, birth) {
  const n = o.n, U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lightUniforms(), uTime: { value: 0 }, uLife: { value: o.life }, uRise: { value: o.rise }, uS0: { value: o.s0 }, uS1: { value: o.s1 }, uNear: { value: o.near ?? 9 }, uLean: { value: o.lean ?? 0.3 },
    uWind: { value: new THREE.Vector3(o.wind ? o.wind.x : 0, 0, o.wind ? o.wind.z : 0) }, uC0: { value: new THREE.Vector3(...o.from) }, uC1: { value: new THREE.Vector3(...o.to) }, uGlow: { value: new THREE.Vector3(...(o.glow || [0, 0, 0])) }, uDense: { value: o.dense ?? 0.6 }, uCool: { value: o.cool ?? 26 }, tNoise: { value: noise() } };
  const { g, m, mesh } = quads(n, 'rescue-puffs', U, PUFF_VS, PUFF_FS, { fog: true, order: 6 });
  const seed = inst(g, 'aSeed', 4, n), born = inst(g, 'aBorn', 4, n), cycle = new Int32Array(n), v = new THREE.Vector4(), r = rng(o.seed || 3), START = 40;
  // (in the order they are drawn: old ones, high up and far, before the young: phases fall with the index)
  for (let i = 0; i < n; i++) seed.setXYZW(i, 1 - (i + 0.6 * r()) / n, r(), r(), r());
  const again = (i) => { birth(i, v); born.setXYZW(i, v.x, v.y, v.z, v.w); };
  return {
    mesh, uniforms: U,
    /** full: the column stands already. */
    reset(full = true) { U.uTime.value = START * o.life; for (let i = 0; i < n; i++) { cycle[i] = Math.floor(START + seed.getX(i)); again(i); if (!full) born.setW(i, 0); } send(born, 0, n - 1); },
    update(dt) {
      lights(U);
      if (!(dt > 0)) return;
      U.uTime.value += dt;
      let lo = n, hi = -1; const T = U.uTime.value / o.life;
      for (let i = 0; i < n; i++) { const c = Math.floor(T + seed.getX(i)); if (c !== cycle[i]) { cycle[i] = c; again(i); if (i < lo) lo = i; if (i > hi) hi = i; } }
      if (hi >= 0) send(born, lo, hi);
    },
    dispose() { g.dispose(); m.dispose(); },
  };
}

// ------------------------------------------------------------------------------------------------------------ flames
const FLAME_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed; attribute vec2 aKind;              // place along the front 0..1, phase, two random numbers; spark?, rate
  uniform sampler2D tCells; uniform float uTime, uCells, uHigh; uniform vec3 uBack, uWind;
  varying vec2 vUv; varying float vHeat, vSpark, vSeed, vS;
  void main() {
    float f = aSeed.x * (uCells - 1.0); int i = int(f);
    vec4 A = texelFetch(tCells, ivec2(i, 0), 0), B = texelFetch(tCells, ivec2(i + 1, 0), 0), C = mix(A, B, fract(f));
    float s = min(C.w, 1.0), t = fract(uTime * aKind.y + aSeed.y);
    vec3 p = C.xyz + uBack * (aSeed.z * aSeed.z * 9.0 - 1.5), right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(0.0, 1.0, 0.0);
    float far = length(cameraPosition - modelMatrix[3].xyz - p), hgt = mix(2.6, uHigh, aSeed.w * aSeed.w) * sqrt(s) * (1.0 - 0.55 * aSeed.z);
    vec2 q = position.xy, size;
    if (aKind.x > 0.5) {
      p += up * (2.0 + t * (12.0 + 30.0 * aSeed.w)) + uWind * t * 3.4 + vec3(sin(uTime * 2.1 + aSeed.y * 40.0), 0.0, cos(uTime * 1.7 + aSeed.w * 40.0)) * (0.6 + 2.6 * t);
      size = vec2(max(0.10, far * 0.0011)); vHeat = (1.0 - t) * step(0.1, s);
    } else {
      float w = mix(2.4, 5.4, aSeed.w) * (0.55 + 0.45 * s);
      p += up * (hgt * 0.42 + t * hgt * 0.55) + uWind * t * 0.55 * hgt * 0.12;
      size = vec2(w * (1.0 - 0.45 * t), hgt * (0.62 - 0.18 * t)); vHeat = smoothstep(0.0, 0.16, t) * (1.0 - t * t) * smoothstep(0.02, 0.2, s);
    }
    p += (right * q.x * size.x + up * q.y * size.y) * step(0.004, vHeat);
    vUv = q; vSpark = aKind.x; vSeed = aSeed.y * 9.0 + aSeed.w; vS = s;
    vHeat *= smoothstep(1.0, 9.0, far) * exp(-far * 0.00007);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
  }`;
const FLAME_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uTime; uniform sampler2D tNoise;
  varying vec2 vUv; varying float vHeat, vSpark, vSeed, vS;
  void main() {
    #include <logdepthbuf_fragment>
    if (vHeat < 0.004) discard;
    if (vSpark > 0.5) { float d = 1.0 - length(vUv); if (d <= 0.0) discard; gl_FragColor = vec4(vec3(7.0, 2.6, 0.5) * d * vHeat, 0.0); }
    else {
      float y = vUv.y * 0.5 + 0.5;
      vec2 n = vec2(texture2D(tNoise, vec2(vUv.x * 0.22 + vSeed, y * 0.34 - uTime * 0.62 + vSeed)).g, texture2D(tNoise, vec2(vUv.x * 0.5 - vSeed, y * 0.7 - uTime * 1.15)).g) - 0.5;
      float x = vUv.x + n.x * 1.5 * y, wide = (1.0 - y) * (0.55 + 0.6 * y) + 0.16;           // broad at the foot, torn to a tip
      float h = clamp(1.0 - abs(x) / max(wide, 0.05), 0.0, 1.0) * smoothstep(0.0, 0.14, y) + n.y * 0.95 * y;
      h = clamp(h * 1.25 - y * 0.42, 0.0, 1.0) * vHeat;
      if (h < 0.01) discard;
      vec3 c = mix(vec3(1.5, 0.16, 0.012), vec3(4.6, 1.35, 0.13), smoothstep(0.08, 0.5, h)); c = mix(c, vec3(6.0, 3.1, 0.75), smoothstep(0.55, 1.0, h));
      float a = smoothstep(0.0, 0.35, h);
      gl_FragColor = vec4(c * a, a * 0.72);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** The burning front: flames and sparks over the cells of `fire` (fire-sim.js), read from one small texture: a row with place and
 *  heat, a row with where the front began, whether it burnt there and how wet it is. The burnt ground reads it too. */
export function createFlames({ fire, flames, sparks, high = 24, origin }) {
  const n = flames + sparks, N = fire.n, data = new Float32Array(N * 8), tex = new THREE.DataTexture(data, N, 2, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const U = { tCells: { value: tex }, tNoise: { value: noise() }, uTime: { value: 0 }, uCells: { value: N }, uHigh: { value: high }, uBack: { value: new THREE.Vector3(-fire.V.dx, 0, -fire.V.dz) }, uWind: { value: new THREE.Vector3(fire.wind.x * fire.wind.speed, 0, fire.wind.z * fire.wind.speed) } };
  const { g, m, mesh } = quads(n, 'rescue-flames', U, FLAME_VS, FLAME_FS, { order: 7, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const seed = inst(g, 'aSeed', 4, n), kind = inst(g, 'aKind', 2, n), r = rng(11);
  for (let i = 0; i < n; i++) { const sp = i >= flames; seed.setXYZW(i, ((i * 0.6180339887) % 1), r(), r(), r()); kind.setXY(i, sp ? 1 : 0, sp ? 0.22 + 0.16 * r() : 0.75 + 0.75 * r()); }
  let wait = 0;
  return {
    mesh, tex,
    cells(force) {
      for (let i = 0; i < N; i++) { data[i * 4] = fire.x[i] - origin.x; data[i * 4 + 1] = fire.y[i] - origin.y; data[i * 4 + 2] = fire.z[i] - origin.z; data[i * 4 + 3] = fire.s[i]; const k = (N + i) * 4; data[k] = fire.v0[i]; data[k + 1] = fire.v[i] - fire.v0[i] > 0.05 || fire.s[i] > 0 ? 1 : 0; data[k + 2] = fire.wet[i]; }
      tex.needsUpdate = true; if (force) wait = 0;
    },
    update(dt) { U.uTime.value += dt; if (U.uTime.value > 600) U.uTime.value -= 600; if ((wait -= dt) <= 0) { wait = 0.12; this.cells(); } },
    dispose() { g.dispose(); m.dispose(); tex.dispose(); },
  };
}

// ------------------------------------------------------------------------------------------------------------ falling water
const SHEET_VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aFrom, aVel; attribute vec2 aFall;        // place and time let go; velocity, a random number; fall time, share of the tank
  uniform float uTime; uniform vec3 uWind;
  varying vec2 vUv; varying float vA, vSeed, vAge, vK;
  void main() {
    float age = uTime - aFrom.w, tf = aFall.x, k = age / max(tf, 0.1), on = step(0.0, age) * step(k, 1.55);
    float a = min(age, tf), carry = 1.15 * (1.0 - exp(-a / 1.15)), over = max(k - 1.0, 0.0);
    vec3 drop = vec3(0.0, -aVel.y, 0.0);
    float h = aFall.y;                                     // (height it falls)
    vec3 p = aFrom.xyz + vec3(aVel.x, 0.0, aVel.z) * carry + uWind * (a - carry) * 0.8 - vec3(0.0, h * pow(min(k, 1.0), 1.75), 0.0);
    float wide = mix(0.9, 7.0, pow(min(k, 1.0), 0.8)) * (0.7 + 0.6 * aVel.w) * (1.0 + over * 1.8);
    vec3 dir = normalize(vec3(aVel.x, 0.0, aVel.z) * exp(-a / 1.15) - vec3(0.0, 4.0 + 9.0 * a, 0.0));
    vec3 eye = normalize(cameraPosition - modelMatrix[3].xyz - p), side = normalize(cross(dir, eye) + 1e-4);
    float len = wide * mix(1.7, 1.0, min(over * 3.0, 1.0));
    vA = on * smoothstep(0.0, 0.08, k) * (k < 1.0 ? mix(0.95, 0.60, k) : 0.5 * (1.0 - over / 0.55));
    vec2 q = position.xy; float fl = aVel.w > 0.5 ? 1.0 : -1.0;
    p += (side * q.x * fl * wide + dir * q.y * len) * step(0.004, vA);
    p.y += over * 2.0;
    vUv = q; vSeed = aVel.w; vAge = age; vK = min(k, 1.0);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;
const SHEET_FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uSun, uAmb; uniform sampler2D tNoise;
  varying vec2 vUv; varying float vA, vSeed, vAge, vK;
  void main() {
    #include <logdepthbuf_fragment>
    if (vA < 0.004) discard;
    // ropes of water at the doors, torn into drops and spray on the way down
    vec2 q = vec2(vUv.x * mix(0.55, 0.95, vK) + vSeed * 5.0, vUv.y * mix(0.20, 0.62, vK) + vSeed * 3.0 + vAge * 0.35);
    float n = texture2D(tNoise, q).g, f = texture2D(tNoise, q * 3.1 + 0.37).b, m = texture2D(tNoise, vUv * 0.30 + vSeed * 2.0).r;
    float e = (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y * vUv.y), body = e * 0.95 + (n - 0.5) * 1.15 + (m - 0.5) * 0.7 + (f - 0.5) * 0.45 * vK;
    float a = vA * smoothstep(0.34, 1.05, body) * mix(0.85, 0.62, vK);
    if (a < 0.01) discard;
    vec3 col = vec3(0.74, 0.80, 0.84) * (uSun * mix(0.12, 0.27, smoothstep(0.35, 0.95, body)) + uAmb * 0.95) * (0.72 + 0.5 * n);
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** The tank's water on its way down: emit() lets a piece go. */
export function createSheet(n) {
  const U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lightUniforms(), uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, tNoise: { value: noise() } };
  const { g, m, mesh } = quads(n, 'rescue-sheet', U, SHEET_VS, SHEET_FS, { fog: true, order: 8 });
  const from = inst(g, 'aFrom', 4, n), vel = inst(g, 'aVel', 4, n), fall = inst(g, 'aFall', 2, n), r = rng(17), o = mesh.position;
  let at = 0, last = -99, lo = n, hi = -1;
  for (let i = 0; i < n; i++) from.setW(i, -999);
  return {
    mesh, uniforms: U,
    emit(x, y, z, vx, vz, h, tf) {
      if (U.uTime.value - last > 6) { o.set(x, y, z); mesh.updateMatrixWorld(); }     // (small numbers in the shader: a new home for each drop)
      const i = at; at = (at + 1) % n; last = U.uTime.value;
      from.setXYZW(i, x - o.x + (r() - 0.5) * 1.6, y - o.y, z - o.z + (r() - 0.5) * 1.6, last - r() * 0.03);
      vel.setXYZW(i, vx * (0.88 + 0.2 * r()) + (r() - 0.5) * 3, 0, vz * (0.88 + 0.2 * r()) + (r() - 0.5) * 3, r()); fall.setXY(i, tf, h);
      if (i < lo) lo = i; if (i > hi) hi = i;
    },
    update(dt) {
      U.uTime.value += dt; mesh.visible = U.uTime.value - last < 8; if (mesh.visible) lights(U);
      if (hi >= 0) { send(from, lo, hi); send(vel, lo, hi); send(fall, lo, hi); lo = n; hi = -1; }
    },
    reset() { for (let i = 0; i < n; i++) from.setW(i, -999); from.clearUpdateRanges(); from.needsUpdate = true; last = -99; },
    dispose() { g.dispose(); m.dispose(); },
  };
}
