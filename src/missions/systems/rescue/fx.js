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
/** What level snow under this sun and sky sends back (albedo 0.85): into `out`. */
const day = lightUniforms();
export function snowLight(out) { lights(day); return out.copy(day.uSun.value).multiplyScalar(0.32 * Math.max(0, day.uSunDir.value.y)).add(day.uAmb.value).multiplyScalar(0.85); }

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

// ------------------------------------------------------------------------------------------------------------ winter sky
/** The thin high white that stays in the sky after snowfall: one even sheet, no clouds in it. It lies on the far plane like the
 *  sky's own dome (environment.js), so the ground covers it; brighter round the sun, thicker toward the horizon, where it goes
 *  over into the haze. how: 0..1, what it takes of the blue overhead. */
export function createVeil(how) {
  const U = { ...lightUniforms(), uHow: { value: how } };
  const m = new THREE.ShaderMaterial({
    name: 'rescue-veil', uniforms: U, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z = 0.0;
        #else
          gl_Position.z = gl_Position.w;
        #endif
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir, uSun, uAmb; uniform float uHow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float y = max(d.y, 0.0), s = max(dot(d, uSunDir), 0.0), s4 = s * s * s * s;
        float a = 1.0 - pow(1.0 - uHow, 1.0 / (0.30 + 0.70 * y)); a *= smoothstep(-0.03, 0.05, d.y);
        vec3 c = uSun * (0.066 + 0.05 * s4 + 0.16 * s4 * s4 * s4 * s4) + uAmb * 0.95;
        gl_FragColor = vec4(c * vec3(1.0, 0.975, 1.07), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  m.customProgramCacheKey = () => 'rescue-veil';
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
  mesh.name = 'rescue-veil'; mesh.frustumCulled = false; mesh.renderOrder = -10;                   // (before everything else that is seen through)
  mesh.onBeforeRender = (r, s, cam) => { lights(U); mesh.position.copy(cam.position); mesh.scale.setScalar(Math.min(60000, cam.far * 0.9)); mesh.updateMatrixWorld(); mesh.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, mesh.matrixWorld); };
  return mesh;
}

// ------------------------------------------------------------------------------------------------------------ smoke
// A puff is one read of a picture made once: heaps of round lobes like a cauliflower, which way they face in rgb, how thick in a.
// The light is turned into the picture's own frame at the corners, so a covered pixel costs one read and one dot product: smoke
// lies in many layers over half the screen, and that is what it costs.
let puffTex = null;
function puffs4() {
  if (puffTex) return puffTex;
  const N = 128, S = N * 2, out = new Uint8Array(S * S * 4), r = rng(17), no = noise().image.data, H = new Float32Array(N * N), D = new Float32Array(N * N), W = new Float32Array(N * N);
  const nz = (x, y, q, f, c) => no[(((y * f + q * 13) & 63) * 64 + ((x * f + q * 29) & 63)) * 4 + c] / 255 - 0.5, at = (x, y) => H[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
  for (let q = 0; q < 4; q++) {
    H.fill(0); D.fill(0); W.fill(1e-6);
    // lobes on a lumpy ball, big ones in its middle, small ones at its edge; each is drawn into its own square only
    for (let i = 0; i < 64; i++) {
      const f = (i + 0.5) / 64, a = i * 2.39996 + q * 1.7 + r() * 0.8, d = 0.70 * Math.sqrt(f) * (0.86 + 0.2 * r()), w = Math.min(0.97 - d, (0.34 - 0.15 * f) * (0.75 + 0.5 * r())), cx = Math.cos(a) * d, cy = Math.sin(a) * d * 0.94, cz = 0.62 * Math.sqrt(Math.max(0, 1 - d * d * 1.5)) * (0.75 + 0.35 * r());
      const px = (cx * 0.92 + 1) * N / 2, py = (cy * 0.92 + 1) * N / 2, R = w * 0.92 * N / 2;
      for (let y = Math.max(0, Math.floor(py - R)); y < Math.min(N, py + R); y++) for (let x = Math.max(0, Math.floor(px - R)); x < Math.min(N, px + R); x++) {
        const dx = (x + 0.5 - px) / R, dy = (y + 0.5 - py) / R, h2 = 1 - dx * dx - dy * dy; if (h2 <= 0) continue;
        const h = Math.sqrt(h2) * w, z = cz + h, e = Math.exp(z * 13) * h2, k = y * N + x; H[k] += z * e; W[k] += e; D[k] += h2 * w * 2.6;
      }
    }
    for (let k = 0; k < H.length; k++) H[k] = H[k] / W[k] + nz(k % N, (k / N) | 0, q, 1.3, 1) * 0.022;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = ((x + 0.5) / N * 2 - 1) / 0.92, v = ((y + 0.5) / N * 2 - 1) / 0.92, o = (((q >> 1) * N + y) * S + (q & 1) * N + x) * 4, k = N * 0.46 / 2;
      let a = -(at(x + 1, y) - at(x - 1, y)) * k * 0.8 + u * 0.4, b = -(at(x, y + 1) - at(x, y - 1)) * k * 0.8 + v * 0.4; const m = Math.sqrt(a * a + b * b), g = m > 1.6 ? 1.6 / m : 1, l = 1 / Math.sqrt((a * a + b * b) * g * g + 1); a *= g; b *= g;
      const thick = 1 - Math.exp(-D[y * N + x] * 0.95), edge = Math.min(1, Math.max(0, 1 - u * u - v * v) * 3.2);
      out[o] = 127.5 + 127.5 * a * l; out[o + 1] = 127.5 + 127.5 * b * l; out[o + 2] = 127.5 + 127.5 * l; out[o + 3] = 255 * Math.min(1, Math.max(0, thick * (0.55 + 0.45 * edge) * Math.sqrt(edge) + nz(x, y, q, 0.9, 1) * 0.34 * (1 - thick * 0.7)));
      if (u * u + v * v > 1) out[o + 3] = 0;
    }
  }
  puffTex = new THREE.DataTexture(out, S, S); puffTex.magFilter = THREE.LinearFilter; puffTex.minFilter = THREE.LinearMipmapLinearFilter; puffTex.generateMipmaps = true; puffTex.needsUpdate = true;
  return puffTex;
}
const PUFF_VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed; attribute vec4 aBorn;             // phase and three random numbers; where it began, how thick
  uniform float uTime, uLife, uRise, uQuick, uSlow, uS0, uS1, uNear, uLean, uCool, uDense; uniform vec4 uWash; uniform vec3 uWind, uSunDir, uSun, uAmb, uC0, uC1, uGlow;
  varying vec2 vUv; varying vec4 vL; varying vec3 vSun, vAmb, vA, vGlow; varying float vThin;
  void main() {
    float t = fract(uTime / uLife + aSeed.x), go = t * t / (t + uSlow + 1e-5), age = go * uLife;      // (go: how far on its way; a small source lets it out slowly)
    float up = uRise * mix(go, (1.0 - exp(-2.4 * go)) * 1.1, uQuick) * (0.92 + 0.16 * aSeed.y);
    float size = mix(uS0, uS1, pow(t, 0.72)) * (0.90 + 0.35 * aSeed.z);   // (no small ones: alone they look like balls)
    vec3 p = aBorn.xyz + vec3(0.0, up, 0.0) + uWind * age * (uLean + (1.0 - uLean) * t);
    float w = age * 0.11 + aSeed.w * 6.28;
    p += vec3(sin(w), 0.25 * sin(w * 1.7 + aSeed.z * 9.0), cos(w * 0.8)) * size * 0.32;
    // the rotor over it (place from the mesh, strength): what is under the disc goes down and out along the ground, and tears
    vec2 off = p.xz - uWash.xz; float dd = length(off), blown = uWash.w * smoothstep(30.0, 9.0, dd) * smoothstep(-1.0, 5.0, uWash.y - p.y);
    p.xz += off / max(dd, 0.5) * blown * (5.0 + 9.0 * t) * (0.7 + 0.6 * aSeed.y); p.y = mix(p.y, min(p.y, aBorn.y + size * 0.55), blown * 0.85); size *= 1.0 + 0.35 * blown;
    float d = length(cameraPosition - modelMatrix[3].xyz - p);
    float a = (1.0 - 0.55 * blown) * aBorn.w * smoothstep(0.0, 0.035 * min(uS0, 1.0), t) * (1.0 - smoothstep(0.55, 1.0, t)) * smoothstep(uNear + size * 0.25, uNear * 4.0 + size, d) * uDense;
    // turned its own way, slowly turning on; every other one mirrored
    float g = aSeed.w * 6.28 + age * 0.05 * (aSeed.y - 0.5), c = cos(g), s = sin(g); vec2 q = position.xy, f = vec2(fract(aSeed.w * 37.0) < 0.5 ? -1.0 : 1.0, 1.0);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upV = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec2 o = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    p += (right * o.x + upV * o.y) * size * step(0.02, a);                     // (one that hardly shows covers nothing)
    float k = floor(fract(aSeed.w * 91.7) * 4.0);
    vUv = (q * f * 0.92 * 0.5 + 0.5 + vec2(mod(k, 2.0), floor(k * 0.5))) * 0.5;
    vec3 l = (viewMatrix * vec4(uSunDir, 0.0)).xyz, h = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vL = vec4(vec2(c * l.x + s * l.y, c * l.y - s * l.x) * f, l.z, pow(max(-l.z, 0.0), 4.0) * 0.5);    // (light in the picture's frame; the sun behind it: bright edges)
    vThin = 0.05 + 0.30 * smoothstep(0.25, 1.0, t);                                            // (old smoke frays)
    vec3 C = mix(uC0, uC1, smoothstep(0.0, 0.45, t));
    vSun = C * uSun; vAmb = C * uAmb * (0.88 + 0.12 * h.y);
    float e = exp(-up / uCool); vGlow = uGlow * vec3(1.0, 0.45 + 0.55 * e, 0.2 + 0.8 * e * e) * e * aBorn.w / (1.0 + 7.0 * uSun.g);   // (the flames' light on it, redder and weaker higher up; by day the sun outshines it)
    vA = vec3(a, vec2(-s, c) * f * 0.35);                                                      // (how thick; which way is up in the picture)
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;
const PUFF_FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tPuff; uniform float uDeep;
  varying vec2 vUv; varying vec4 vL; varying vec3 vSun, vAmb, vA, vGlow; varying float vThin;
  void main() {
    vec4 t = texture2D(tPuff, vUv);
    float a = clamp((t.a - vThin) * 1.35, 0.0, 1.0) * vA.x;
    if (a < 0.006) discard;
    #include <logdepthbuf_fragment>
    vec3 N = t.rgb * 2.0 - 1.0; float lit = clamp(dot(N, vL.xyz) * 0.62 + 0.52, 0.12, 1.0); lit *= mix(1.0, lit, uDeep);
    gl_FragColor = vec4(vSun * (0.30 * lit * lit + 0.02 + vL.w * (1.0 - t.a) * 0.5) + vAmb * (0.86 + dot(N.xy, vA.yz)), a);
    float under = clamp(0.30 - 2.3 * dot(N.xy, vA.yz), 0.0, 1.0); gl_FragColor.rgb += vGlow * (under * under);   // (only what faces down sees the fire)
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;
/** An eight-sided piece just round the picture: a fifth less to cover than a square. */
const OCT = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; OCT.push(Math.cos(a) * 1.0824, Math.sin(a) * 1.0824, 0); }

/**
 * A column of smoke. o: { n, life (s), rise (m), quick (1: fast at first, as over a fire; 0: evenly, a small source whose puffs must touch), s0, s1 (size at birth and at the end, m), from, to (colours, linear), glow, cool (m over the source where a third of it is left),
 * slow (0: at full speed at once; 0.05: it hangs at its source for that part of its life, and the column has no gap there), dense, deep 0..1 (how dark the folds are that the sun does not reach), wind {x, z} m/s, lean 0..1 (how much of the wind it has at the ground) }
 * birth(i, out): out.set(x, y, z, strength 0..1) from the mesh, whenever a puff is born again
 */
export function createPuffs(o, birth) {
  const n = o.n, U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lightUniforms(), uTime: { value: 0 }, uLife: { value: o.life }, uRise: { value: o.rise }, uQuick: { value: o.quick ?? 1 }, uSlow: { value: o.slow ?? 0 }, uS0: { value: o.s0 }, uS1: { value: o.s1 }, uNear: { value: o.near ?? 9 }, uLean: { value: o.lean ?? 0.3 },
    uWind: { value: new THREE.Vector3(o.wind ? o.wind.x : 0, 0, o.wind ? o.wind.z : 0) }, uC0: { value: new THREE.Vector3(...o.from) }, uC1: { value: new THREE.Vector3(...o.to) }, uGlow: { value: new THREE.Vector3(...(o.glow || [0, 0, 0])) }, uDense: { value: o.dense ?? 0.6 }, uDeep: { value: o.deep ?? 0 }, uCool: { value: o.cool ?? 26 }, tPuff: { value: puffs4() }, uWash: { value: new THREE.Vector4() } };
  const { g, m, mesh } = quads(n, 'rescue-puffs', U, PUFF_VS, PUFF_FS, { fog: true, order: 6 });
  g.setAttribute('position', new THREE.Float32BufferAttribute(OCT, 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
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

// A chimney's smoke is one thread that widens and frays, not a row of puffs: a strip along its way, turned to the eye.
const WISP_VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aAt;                                      // the chimney's mouth; a random number (below 0: none)
  uniform float uTime, uLife, uRise, uS0, uS1, uNear, uDense; uniform vec3 uWind, uSunDir, uSun, uAmb, uC0, uC1;
  varying vec4 vS; varying vec3 vL, vSun, vAmb; varying float vA;
  vec3 way(float t) {
    float age = t * uLife, k = (uTime - age) * 0.55 + aAt.w * 6.28;                            // (what left the chimney together stays together)
    return aAt.xyz + vec3(0.0, uRise * (1.0 - exp(-1.9 * t)) * 1.17, 0.0) + uWind * age * mix(0.45, 1.0, t) + vec3(sin(k), 0.2 * sin(k * 1.7), cos(k * 0.83)) * t * uS1 * 0.42;
  }
  void main() {
    float t = position.y, w = mix(uS0, uS1, pow(t, 0.75)); vec3 p = way(t), T = way(t + 0.015) - way(t - 0.015), E = cameraPosition - modelMatrix[3].xyz - p; float d = length(E);
    vec3 side = cross(T, E); side /= max(length(side), 1e-4); p += side * position.x * w;
    vA = step(0.0, aAt.w) * uDense * smoothstep(0.0, 0.03, t) * pow(1.0 - t, 1.3) * smoothstep(uNear, uNear * 4.0, d);
    vS = vec4(position.x, aAt.w * 7.0 + position.x * (0.05 + 0.13 * t), (uTime - t * uLife) * 0.085, t);
    vL = vec3(dot(side, uSunDir), dot(E / d, uSunDir), side.y);
    vec3 C = mix(uC0, uC1, t); vSun = C * uSun; vAmb = C * uAmb;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;
const WISP_FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tNoise;
  varying vec4 vS; varying vec3 vL, vSun, vAmb; varying float vA;
  void main() {
    vec3 n = texture2D(tNoise, vS.yz).rgb; float x = vS.x + (n.r - 0.5) * 0.7, round = 1.0 - x * x;
    float a = smoothstep(0.0, 0.75, round - (0.15 + 0.75 * vS.w) * (1.0 - n.g)) * vA;
    if (a < 0.006) discard;
    #include <logdepthbuf_fragment>
    float lit = clamp((x * vL.x + sqrt(max(round, 0.0)) * vL.y) * 0.55 + 0.55 + (n.g - 0.5) * 0.5, 0.12, 1.0);
    gl_FragColor = vec4(vSun * (0.30 * lit * lit + 0.02) + vAmb * (0.86 + 0.14 * x * vL.z), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;
/** Threads of smoke, one draw for all of them. o: { n, life (s), rise (m), s0, s1 (half its width at the mouth and at the end, m), from, to, dense, near, wind {x, z} };
 *  at(i, out): out.set(x, y, z, a random number | -1: none), read again on every update */
export function createWisps(o, at) {
  const K = 20, n = o.n, U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lightUniforms(), uTime: { value: 0 }, uLife: { value: o.life }, uRise: { value: o.rise }, uS0: { value: o.s0 }, uS1: { value: o.s1 }, uNear: { value: o.near ?? 6 }, uDense: { value: o.dense ?? 0.6 },
    uWind: { value: new THREE.Vector3(o.wind ? o.wind.x : 0, 0, o.wind ? o.wind.z : 0) }, uC0: { value: new THREE.Vector3(...o.from) }, uC1: { value: new THREE.Vector3(...o.to) }, tNoise: { value: noise() } };
  const { g, m, mesh } = quads(n, 'rescue-wisps', U, WISP_VS, WISP_FS, { fog: true, order: 6 }), p = [], ix = [], v = new THREE.Vector4();
  for (let i = 0; i <= K; i++) { const t = (i / K) ** 1.4; p.push(-1, t, 0, 1, t, 0); if (i < K) { const a = i * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  const A = inst(g, 'aAt', 4, n);
  const put = () => { let new_ = false; for (let i = 0; i < n; i++) { at(i, v); if (A.getY(i) !== Math.fround(v.y) || A.getW(i) !== Math.fround(v.w)) { A.setXYZW(i, v.x, v.y, v.z, v.w); new_ = true; } } if (new_) send(A, 0, n - 1); };
  return { mesh, uniforms: U, reset() { U.uTime.value = 40; put(); }, update(dt) { lights(U); if (dt > 0) { U.uTime.value += dt; put(); } }, dispose() { g.dispose(); m.dispose(); } };
}

// ------------------------------------------------------------------------------------------------------------ flames
const FLAME_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aSeed; attribute vec2 aKind;              // place along the front 0..1, phase, two random numbers; spark?, rate
  uniform sampler2D tCells; uniform float uTime, uCells, uHigh; uniform vec3 uBack, uWind;
  varying vec2 vUv; varying float vHeat, vSpark, vSeed, vAge;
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
      float w = mix(3.0, 6.6, aSeed.w) * (0.55 + 0.45 * s);
      // (it stands on the ground: nothing cuts its foot off; old it lets go)
      size = vec2(w * (1.0 - 0.35 * t), hgt * (0.50 + 0.16 * t));
      p += up * (size.y * 0.94 + t * t * hgt * 0.30) + uWind * t * 0.55 * hgt * 0.12; vHeat = smoothstep(0.0, 0.16, t) * (1.0 - t * t) * smoothstep(0.02, 0.2, s);
    }
    p += (right * q.x * size.x + up * q.y * size.y) * step(0.004, vHeat);
    vUv = q; vSpark = aKind.x; vSeed = aSeed.y * 9.0 + aSeed.w; vAge = t;
    vHeat *= smoothstep(1.0, 9.0, far) * exp(-far * 0.00007);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
  }`;
const FLAME_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uTime; uniform sampler2D tNoise;
  varying vec2 vUv; varying float vHeat, vSpark, vSeed, vAge;
  void main() {
    #include <logdepthbuf_fragment>
    if (vHeat < 0.004) discard;
    if (vSpark > 0.5) { float d = 1.0 - length(vUv); if (d <= 0.0) discard; gl_FragColor = vec4(vec3(7.0, 2.6, 0.5) * d * vHeat, 0.0); }
    else {
      float y = vUv.y * 0.5 + 0.5;
      vec2 n = texture2D(tNoise, vec2(vUv.x * 0.17 + vSeed, y * 0.30 - uTime * 0.50 + vSeed)).rg - 0.5, q = texture2D(tNoise, vec2(vUv.x * 0.42 - vSeed, y * 0.80 - uTime * 1.05)).rg - 0.5;
      float x = vUv.x + n.x * 1.7 * y + q.y * 0.6 * y;
      float wide = mix(0.30, 0.64, smoothstep(0.0, 0.30, y)) * (1.0 - 0.78 * smoothstep(0.30, 1.0, y));      // a drop: narrow at the foot, drawn out to a tip
      float h = 1.0 - abs(x) / wide + q.y * (0.6 + 2.2 * y) + n.y * 0.9 * y - 0.45 * y * y;                    // (the noise eats into it, the more the higher)
      h = smoothstep(-0.10, 1.0, h) * smoothstep(0.0, 0.26, y + n.x * 0.22) * (1.0 - smoothstep(0.80, 1.0, y)) * smoothstep(0.0, 0.05, y) * vHeat;
      if (h < 0.01) discard;
      // hot and bright low in the middle, orange, then a dark red that goes over into the smoke
      float T = h * 1.2 - y * 0.60 - vAge * 0.20 + 0.10;
      vec3 c = mix(vec3(0.42, 0.030, 0.004), vec3(2.1, 0.36, 0.022), smoothstep(0.0, 0.40, T));
      c = mix(c, vec3(2.9, 0.86, 0.085), smoothstep(0.36, 0.74, T)); c = mix(c, vec3(3.9, 1.75, 0.40), smoothstep(0.74, 1.05, T));
      gl_FragColor = vec4(c * h, h * (0.80 - 0.25 * y));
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
  uniform float uTime; uniform vec3 uWind; uniform vec2 uWay;      // uWay: the machine's velocity as this drop began, one for all its pieces
  varying vec2 vUv; varying float vA, vSeed, vAge, vK; varying vec3 vP;
  void main() {
    float age = uTime - aFrom.w, tf = aFall.x, k = age / max(tf, 0.1), on = step(0.0, age) * step(k, 1.55);
    float a = min(age, tf), carry = 1.15 * (1.0 - exp(-a / 1.15)), over = max(k - 1.0, 0.0);
    vec3 drop = vec3(0.0, -aVel.y, 0.0);
    float h = aFall.y;                                     // (height it falls)
    vec3 p = aFrom.xyz + vec3(aVel.x, 0.0, aVel.z) * carry + uWind * (a - carry) * 0.8 - vec3(0.0, h * pow(min(k, 1.0), 1.75), 0.0);
    float wide = mix(0.8, (7.0 + 0.15 * h) * 1.15, pow(min(k, 1.0), 0.9)) * (0.7 + 0.6 * aVel.w) * (1.0 + over * 1.2);      // (where it lands as wide as what it puts out: water.js, spread)
    vec3 dir = normalize(vec3(aVel.x, 0.0, aVel.z) * exp(-a / 1.15) - vec3(0.0, 4.0 + 9.0 * a, 0.0));
    vec3 eye = normalize(cameraPosition - modelMatrix[3].xyz - p), side = normalize(cross(dir, eye) + 1e-4);
    float len = wide * mix(2.3, 1.0, min(over * 3.0, 1.0));
    float first = smoothstep(-6.0, 20.0, dot(aFrom.xz, normalize(uWay)) + aVel.w * 12.0 - 6.0);      // (the first of it is thin; let go in the hover, all of it falls in one place)
    vA = on * mix(1.0, first, smoothstep(8.0, 20.0, length(uWay))) * smoothstep(0.0, 0.08, k) * (k < 1.0 ? mix(0.95, 0.60, k) : 0.5 * (1.0 - over / 0.55));
    vec2 q = position.xy; float fl = aVel.w > 0.5 ? 1.0 : -1.0;
    p += (side * q.x * fl * wide + dir * q.y * len) * step(0.004, vA);
    p.y += over * 2.0;
    vUv = q; vSeed = aVel.w;
    vec3 way = normalize(vec3(uWay.x * 0.36, -14.5, uWay.y * 0.36)), across = normalize(vec3(-uWay.y, 0.0, uWay.x)); vP = vec3(dot(p, across), dot(p, cross(way, across)), dot(p, way));      // (metres across the fall, and along it) vAge = age; vK = min(k, 1.0);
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
  varying vec2 vUv; varying float vA, vSeed, vAge, vK; varying vec3 vP;
  void main() {
    #include <logdepthbuf_fragment>
    if (vA < 0.004) discard;
    // a rope of water at the valve, torn into drops and spray on the way down
    vec2 q = vec2(vUv.x * mix(1.1, 2.2, vK) + vSeed * 5.0, vUv.y * mix(0.13, 0.34, vK) + vSeed * 3.0 + vAge * 0.35);
    float n = texture2D(tNoise, q).g, f = texture2D(tNoise, q * 3.1 + 0.37).b, m = texture2D(tNoise, vUv * 0.30 + vSeed * 2.0).r;
    float e = (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y * vUv.y), body = e * 0.95 + (n - 0.5) * 1.15 + (m - 0.5) * 0.7 + (f - 0.5) * 0.45 * vK;
    // a hundred of them lie over each other: the tears are the same in all, or the veil would close to a white wall
    float tear = texture2D(tNoise, vP.xy * 0.045 + vP.z * 0.006).g * 0.6 + texture2D(tNoise, vP.yx * 0.12 - vP.z * 0.013).b * 0.4;
    float a = vA * smoothstep(0.42, 1.30, body) * mix(0.40, 0.012, pow(vK, 0.3)) * mix(1.0, smoothstep(0.42, 0.62, tear), smoothstep(0.02, 0.2, vK));
    if (a < 0.01) discard;
    vec3 col = vec3(0.74, 0.80, 0.84) * (uSun * mix(0.12, 0.27, smoothstep(0.35, 0.95, body)) + uAmb * 0.95) * (0.72 + 0.5 * n) * mix(0.9, 0.45 + 0.8 * tear, vK);
    col += vec3(1.0, 0.40, 0.11) * (0.10 + 0.34 * vK) * (0.55 + 0.9 * n) / (1.0 + 7.0 * uSun.g);      // (by night the flames light it from below)
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** The bucket's water on its way down: emit() lets a piece go. */
export function createSheet(n) {
  const U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lightUniforms(), uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uWay: { value: new THREE.Vector2(0, -1) }, tNoise: { value: noise() } };
  const { g, m, mesh } = quads(n, 'rescue-sheet', U, SHEET_VS, SHEET_FS, { fog: true, order: 8 });
  const from = inst(g, 'aFrom', 4, n), vel = inst(g, 'aVel', 4, n), fall = inst(g, 'aFall', 2, n), r = rng(17), o = mesh.position;
  let at = 0, last = -99, lo = n, hi = -1;
  for (let i = 0; i < n; i++) from.setW(i, -999);
  return {
    mesh, uniforms: U,
    emit(x, y, z, vx, vz, h, tf) {
      if (U.uTime.value - last > 6) { o.set(x, y, z); mesh.updateMatrixWorld(); U.uWay.value.set(vx, vz - 1e-3); }     // (small numbers in the shader: a new home for each drop)
      const i = at; at = (at + 1) % n; last = U.uTime.value;
      from.setXYZW(i, x - o.x + (r() - 0.5) * 1.6, y - o.y, z - o.z + (r() - 0.5) * 1.6, last - r() * 0.03);
      vel.setXYZW(i, vx * (0.88 + 0.2 * r()) + (r() - 0.5) * 3, 0, vz * (0.88 + 0.2 * r()) + (r() - 0.5) * 3, r()); fall.setXY(i, tf, h);
      if (i < lo) lo = i; if (i > hi) hi = i;
    },
    /** shown: drawn although nothing falls (behind the card, so that its first draw is not in the flight). */
    update(dt, shown) {
      U.uTime.value += dt; mesh.visible = !!shown || U.uTime.value - last < 8; if (mesh.visible) lights(U);
      if (hi >= 0) { send(from, lo, hi); send(vel, lo, hi); send(fall, lo, hi); lo = n; hi = -1; }
    },
    reset() { for (let i = 0; i < n; i++) from.setW(i, -999); from.clearUpdateRanges(); from.needsUpdate = true; last = -99; },
    dispose() { g.dispose(); m.dispose(); },
  };
}
