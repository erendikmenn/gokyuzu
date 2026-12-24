// What lies on the ground round the fire: the burnt slope. The ground comes
// in finer tiles as one gets nearer, so everything here asks for its height again, a little every frame (settle()).
import * as THREE from 'three';
import { noiseTexture, lightUniforms, lights } from './fx.js';
import { farOf } from './pines.js';

const VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  uniform vec3 uSun, uAmb, uSunDir; uniform vec2 uU, uV; uniform vec4 uBox; uniform float uSea;
  varying vec4 vP; varying vec3 vM, vLight;
  void main() {
    float u = dot(position.xz, uU), v = dot(position.xz, uV);
    vP = vec4(position.xz * 0.021, vec2(0.8 * position.x - 0.6 * position.z, 0.6 * position.x + 0.8 * position.z) * 0.11);   // (the fine grain turned against the coarse: no grid)
    vLight = uSun * max(dot(normal, uSunDir), 0.0) * 0.32 + uAmb;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vM = vec3((v - uBox.z) / uBox.w, (u - uBox.x) / uBox.y, step(uSea, position.y));
    mvPosition.xyz *= 0.9955;                              // (toward the eye: the ground under it is drawn a little differently)
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;
/** The map of the fire is made by the processor (createBurnt), so that a pixel of the slope costs three reads and little else:
 *  r how far inside the burnt ground (m), g how much of a wood it is, b below the half: wet, above it: glowing, a the flames' light. */
const BURNT = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tNoise, tMap; uniform float uTime, uDay;
  varying vec4 vP; varying vec3 vM, vLight;
  void main() {
    vec4 k = texture2D(tMap, vM.xy), n = texture2D(tNoise, vP.xy), m = texture2D(tNoise, vP.zw);
    float in_ = (k.r - 0.5) * 64.0 + (n.r - 0.5) * 11.0 + (m.g - 0.5) * 6.0, mask = smoothstep(-2.0, 6.0, in_);
    // the edge runs where the noise says, sharp and smoothed over one pixel: solid inside, so the terrain under it is never shaded
    float c = min(max(min(k.g + (n.r - 0.5) * 0.9 + (m.g - 0.5) * 0.35 - 0.56, (k.g - 0.2) * 2.0), (in_ - 1.0) * 0.12), vM.z - 0.5), a = c / max(fwidth(c), 1e-4) + 0.5;
    #ifdef SMOOTH
      if (a < 0.25) discard;
    #else
      if (a < 0.5) discard; a = 1.0;                        // (no samples to spread it over)
    #endif
    #include <logdepthbuf_fragment>
    float hot = max(k.b * 2.0 - 1.0, 0.0), dry = min(k.b * 2.0, 1.0), spot = n.b * 0.45 + m.b * 0.35 + m.g * 0.2;
    vec3 ash = mix(vec3(0.022, 0.020, 0.019), vec3(0.13, 0.125, 0.118), smoothstep(0.42, 0.80, m.g * 0.4 + n.g * 0.6) * 0.75 * dry);
    vec3 floor_ = mix(vec3(0.020, 0.030, 0.012), vec3(0.085, 0.080, 0.040), smoothstep(0.35, 0.80, m.g * 0.6 + n.r * 0.4));
    vec3 col = (vLight + vec3(5.4, 1.55, 0.21) * (k.a * uDay)) * mix(mix(floor_, vec3(0.070, 0.095, 0.036), 0.42), ash, mask) + vec3(3.4, 0.62, 0.05) * (mask * hot * smoothstep(0.80 - 0.20 * hot, 0.90, spot) * (0.75 + 0.25 * sin(uTime * 3.0 + n.r * 60.0)));                    // (the flames light the ground too)
    gl_FragColor = vec4(col, min(a, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;
/** A cloth over the ground, its corners measured from `base` (small numbers), sagging into shape as the ground sharpens. */
function drape({ x, z, base, w, d, step, rot = 0, groundAt, material, name, keep }) {
  const nx = Math.round(w / step), nz = Math.round(d / step), g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).rotateY(rot).translate(x - base.x, 0, z - base.z), mesh = new THREE.Mesh(g, material), P = g.attributes.position, N = g.attributes.normal, W = nx + 1, count = P.count;
  mesh.name = name; mesh.position.copy(base); mesh.renderOrder = 1; mesh.receiveShadow = false; mesh.frustumCulled = false;
  if (keep) {                                                                                       // (cells with nothing to show are not drawn)
    const I = g.index.array, on = Array.from({ length: count }, (_, i) => keep(P.getX(i), P.getZ(i))), left = [];
    for (let i = 0; i < I.length; i += 6) if (on[I[i]] || on[I[i + 1]] || on[I[i + 2]] || on[I[i + 4]]) for (let j = 0; j < 6; j++) left.push(I[i + j]);
    g.setIndex(left);
  }
  let at = 0, moved = false;
  const nrm = (i) => { const c = i % W, r = (i / W) | 0, a = P, l = c ? i - 1 : i, R = c < nx ? i + 1 : i, t = r ? i - W : i, b = r < nz ? i + W : i; _a.set(a.getX(R) - a.getX(l), a.getY(R) - a.getY(l), a.getZ(R) - a.getZ(l)); _b.set(a.getX(b) - a.getX(t), a.getY(b) - a.getY(t), a.getZ(b) - a.getZ(t)); _b.cross(_a).normalize(); N.setXYZ(i, _b.x, _b.y, _b.z); };
  return {
    mesh,
    settle(k) {
      for (let j = 0; j < k; j++) {
        const h = groundAt(base.x + P.getX(at), base.z + P.getZ(at)) - base.y; if (Math.abs(h - P.getY(at)) > 0.12) { P.setY(at, h); moved = true; }
        if (++at === count) { at = 0; if (moved) { for (let i = 0; i < count; i++) nrm(i); P.needsUpdate = N.needsUpdate = true; moved = false; } }
      }
    },
    all() { this.settle(count - at); this.settle(count); },
    dispose() { g.dispose(); material.dispose(); },
  };
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const decal = (name, fs, uniforms, extra = {}) => { const m = new THREE.ShaderMaterial({ name, vertexShader: VS, fragmentShader: fs, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lightUniforms(), tNoise: { value: noiseTexture() }, ...uniforms }, transparent: true, depthWrite: false, fog: true, ...extra }); m.customProgramCacheKey = () => name; return m; };

export function createBurnt({ fire, tex, origin, groundAt, step, smooth }) {
  const w = (fire.half + 170) * 2, back = -(fire.behind + 90), dep = 350 - back, mid = (350 + back) / 2, cx = origin.x + fire.V.dx * mid, cz = origin.z + fire.V.dz * mid;
  const N = 128, px = new Uint8Array(N * N * 4), map = new THREE.DataTexture(px, N, N), T = tex.image.data, n = fire.n; map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const f = farOf(((i + 0.5) / N - 0.5) * w, back + (j + 0.5) / N * dep, fire.half); px[(i * N + j) * 4 + 1] = 255 * Math.exp(-f * f * 1.3); }
  const sat = (v) => Math.min(1, Math.max(0, v));
  /** One line of the map, up the slope at a place along the front, from the cells of the fire. */
  const line = (i) => {
    const u = ((i + 0.5) / N - 0.5) * w, f = Math.min(n - 1.001, Math.max(0, (u + fire.half) / fire.cell - 0.5)), c = Math.floor(f), t = f - c, g = (row, q) => T[(row * n + c) * 4 + q] * (1 - t) + T[(row * n + c + 1) * 4 + q] * t;
    const front = g(0, 0) * fire.V.dx + g(0, 2) * fire.V.dz, burn = Math.min(1, g(0, 3)) * sat((fire.half + 14 - Math.abs(u)) / 14), from = g(1, 0) - fire.behind * Math.max(0, 1 - (u * u) / (fire.half * fire.half)), been = (g(1, 1) - 0.5) * 40, wet = sat(g(1, 2) * 1.5), side = fire.half + 4 - Math.abs(u);
    for (let j = 0, o = i * N * 4; j < N; j++, o += 4) {
      const v = back + (j + 0.5) / N * dep, d = front - v;
      px[o] = 255 * sat(0.5 + Math.min(d + 1, v - from - 2, been, side) / 64);
      px[o + 2] = 127.5 * (wet > 0.02 && burn < 0.05 ? 1 - wet : d > -5 ? 1 + burn * Math.exp(-Math.max(0, d) * 0.045) : 1); px[o + 3] = 255 * burn * Math.exp(-Math.abs(d) * 0.07) * sat((48 - Math.abs(d)) / 16);
    }
  };
  const material = decal('rescue-burnt', BURNT, { tMap: { value: map }, uU: { value: new THREE.Vector2(fire.U.dx, fire.U.dz) }, uV: { value: new THREE.Vector2(fire.V.dx, fire.V.dz) }, uBox: { value: new THREE.Vector4(-w / 2, w, back, dep) }, uSea: { value: 1.5 - origin.y }, uTime: { value: 0 }, uDay: { value: 0.3 } },
    { transparent: false, depthWrite: true, alphaToCoverage: smooth, defines: smooth ? { SMOOTH: 1 } : {} });                              // (drawn before the terrain, which comes last: environment-atmosphere.js)
  const c = drape({ x: cx, z: cz, base: origin, w, d: dep, step, rot: Math.atan2(-fire.U.dz, fire.U.dx), groundAt, material, name: 'burnt_ground', keep: (a, b) => farOf(a * fire.U.dx + b * fire.U.dz, a * fire.V.dx + b * fire.V.dz, fire.half) < 1.34 });
  let at = 0;
  return {
    ...c,
    all() { c.all(); for (let i = 0; i < N; i++) line(i); map.needsUpdate = true; at = 0; },
    update(dt) {
      const U = material.uniforms; U.uTime.value = (U.uTime.value + dt) % 600; lights(U); U.uDay.value = 1 / (1 + 2.2 * U.uSun.value.y);
      if (dt > 0) { line(at); line(at + 1); at += 2; if (at >= N) { at = 0; map.needsUpdate = true; } }        // (the whole map once a second)
    },
    dispose() { c.dispose(); map.dispose(); },
  };
}
