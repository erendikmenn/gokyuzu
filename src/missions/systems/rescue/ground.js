// What lies on the ground or stands on it round the fire: the burnt slope and the pines. The ground comes
// in finer tiles as one gets nearer, so everything here asks for its height again, a little every frame (settle()).
import * as THREE from 'three';
import { noiseTexture, lightUniforms, lights } from './fx.js';
import { rng } from '../../util.js';

const VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vN; varying vec2 vP; varying float vFar;
  void main() {
    vN = normal; vP = position.xz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vFar = length(mvPosition.xyz);
    mvPosition.xyz *= 0.9955;                              // (toward the eye: the ground under it is drawn a little differently)
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`;
const HEAD = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uSun, uAmb, uSunDir; uniform sampler2D tNoise;
  varying vec3 vN; varying vec2 vP; varying float vFar;
`;
const BURNT = HEAD + /* glsl */`
  uniform sampler2D tCells; uniform vec2 uU, uV; uniform float uCells, uCell, uBehind, uTime;
  void main() {
    #include <logdepthbuf_fragment>
    float u = dot(vP, uU), v = dot(vP, uV), H = uCells * uCell * 0.5, f = clamp((u + H) / uCell - 0.5, 0.0, uCells - 1.001); int i = int(f);
    vec4 A = texelFetch(tCells, ivec2(i, 0), 0), B = texelFetch(tCells, ivec2(i + 1, 0), 0), C = mix(A, B, fract(f)), D = mix(texelFetch(tCells, ivec2(i, 1), 0), texelFetch(tCells, ivec2(i + 1, 1), 0), fract(f));
    float front = dot(C.xz, uV), n = texture2D(tNoise, vP * 0.021).r, m = texture2D(tNoise, vP * 0.11).g, q = 1.0 - (u * u) / (H * H);
    float edge = (n - 0.5) * 16.0 + (m - 0.5) * 6.0;
    float mask = smoothstep(-1.0, 4.0, front - v + edge * 0.2) * smoothstep(0.0, 12.0, v - D.x + uBehind * max(q, 0.0) + edge) * smoothstep(0.25, 0.75, D.y + (n - 0.5) * 0.4);
    mask *= exp(-vFar * 0.00009);                                                          // (the haze between: blended by hand, the fog would lighten the glow)
    float burn = min(C.w, 1.0), d = front - v;
    float ember = burn * exp(-max(d, 0.0) * 0.11) * step(-3.0, d) * pow(m, 2.5) * (0.75 + 0.25 * sin(uTime * 3.0 + n * 40.0 + vP.x * 0.4));
    float wash = burn * exp(-abs(d) * 0.05);                                                // the flames' light on the ground
    float ndl = max(dot(normalize(vN), uSunDir), 0.0);
    vec3 char_ = mix(vec3(0.018, 0.016, 0.015), vec3(0.15, 0.14, 0.13), smoothstep(0.52, 0.85, m) * 0.7 * (1.0 - min(D.z * 1.5, 1.0)));
    vec3 col = char_ * (uSun * ndl * 0.32 + uAmb) * mask * 0.94 + vec3(3.4, 0.62, 0.05) * ember * mask + vec3(0.30, 0.085, 0.012) * wash;
    float a = mask * 0.94;
    if (a + wash < 0.01) discard;
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
/** A cloth over the ground, its corners measured from `base` (small numbers), sagging into shape as the ground sharpens. */
function drape({ x, z, base, w, d, step, rot = 0, groundAt, material, name }) {
  const nx = Math.round(w / step), nz = Math.round(d / step), g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).rotateY(rot).translate(x - base.x, 0, z - base.z), mesh = new THREE.Mesh(g, material), P = g.attributes.position, N = g.attributes.normal, W = nx + 1, count = P.count;
  mesh.name = name; mesh.position.copy(base); mesh.renderOrder = 1; mesh.receiveShadow = false; mesh.frustumCulled = false;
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

export function createBurnt({ fire, tex, origin, groundAt, step }) {
  const material = decal('rescue-burnt', BURNT, { tCells: { value: tex }, uU: { value: new THREE.Vector2(fire.U.dx, fire.U.dz) }, uV: { value: new THREE.Vector2(fire.V.dx, fire.V.dz) }, uCells: { value: fire.n }, uCell: { value: fire.cell }, uBehind: { value: fire.behind }, uTime: { value: 0 } },
    { fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const w = fire.half * 2 + 60, dep = fire.behind + 150, mid = (150 - fire.behind) / 2 - 10, cx = origin.x + fire.V.dx * mid, cz = origin.z + fire.V.dz * mid;
  const c = drape({ x: cx, z: cz, base: origin, w, d: dep, step, rot: Math.atan2(-fire.U.dz, fire.U.dx), groundAt, material, name: 'burnt_ground' });
  return { ...c, update(dt) { material.uniforms.uTime.value = (material.uniforms.uTime.value + dt) % 600; lights(material.uniforms); } };
}

// ------------------------------------------------------------------------------------------------------------ pines
/** How the canopy gives way under the rotor: uniform uWash = place from the mesh, strength (forest.wash()). */
function bend(mat, uniforms) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uWash; uniform float uTime;').replace('#include <project_vertex>', /* glsl */`
      #ifdef USE_INSTANCING
        vec3 base = instanceMatrix[3].xyz; vec2 away = base.xz - uWash.xz; float dd = length(away), hh = max(transformed.y - 2.0, 0.0) * 0.06;
        float k = uWash.w * smoothstep(34.0, 6.0, dd) * hh;
        transformed.xz += (away / max(dd, 1.0)) * k * 1.6 + vec2(sin(uTime * 9.0 + base.x), cos(uTime * 8.0 + base.z)) * (k * 0.55 + hh * 0.05);
      #endif
      #include <project_vertex>`);
  };
  mat.customProgramCacheKey = () => 'rescue-pine';
}

/** Red pines round the fire: o.n of them, thinner with the distance; the burnt ones are black (scorch()). */
export function createForest({ scene, fire, origin, groundAt, isWater, n, shadows }) {
  const parts = []; scene.traverse((q) => { if (q.isMesh) parts.push(q); });
  const r = rng(29), list = [], U = fire.U, V = fire.V, W = fire.half + 110;
  // a jittered grid, denser near the front; every tree keeps its number of tries
  for (let i = 0; list.length < n && i < n * 6; i++) {
    const a = (i * 0.7548776662) % 1, b = (i * 0.5698402910) % 1, u = (a * 2 - 1) * W + (r() - 0.5) * 8, v = -150 + b * 400 + (r() - 0.5) * 8;
    const far = Math.max(0, Math.abs(u) - fire.half + 20) / 130 + Math.max(0, v - 90) / 160 + Math.max(0, -v - 90) / 60;
    if (r() < far * 0.75) continue;
    const x = U.dx * u + V.dx * v, z = U.dz * u + V.dz * v;
    if (isWater && isWater(origin.x + x, origin.z + z)) continue;
    list.push({ x, z, y: groundAt(origin.x + x, origin.z + z) - origin.y, s: 0.62 + 0.34 * r(), a: r() * 6.283, t: 0.78 + 0.3 * r(), k: 0 });
  }
  const uniforms = { uWash: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 } }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const place = (t) => m.compose(p.set(t.x, t.y - 0.4, t.z), q.setFromAxisAngle(up, t.a), s.set(t.s * (0.92 + 0.16 * t.t), t.s, t.s * (0.92 + 0.16 * t.t)));
  const group = new THREE.Group(); group.name = 'fire_pines'; group.position.copy(origin);
  const mats = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16), cols = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
  mats.setUsage(THREE.DynamicDrawUsage); cols.setUsage(THREE.DynamicDrawUsage);
  const meshes = parts.map((o) => {
    o.updateWorldMatrix(true, false);
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld), mat = o.material.clone();
    mat.vertexColors = !!geo.getAttribute('color'); if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.depthWrite = true; mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; }
    bend(mat, uniforms);
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.instanceMatrix = mats; im.instanceColor = cols; im.name = 'fire_pine'; im.receiveShadow = true; im.castShadow = !!shadows; im.frustumCulled = false;
    group.add(im); return im;
  });
  const colour = (i, t) => { const k = t.k; col.setRGB((1 - k) * t.t + k * 0.10, (1 - k) * t.t + k * 0.075, (1 - k) * t.t * 0.92 + k * 0.06); cols.setXYZ(i, col.r, col.g, col.b); };
  let at = 0, moved = false, burnt = false, wait = 0;
  const f = {
    group, list, uniforms,
    reset() { list.forEach((t, i) => { t.k = 0; const b = fire.burntAt(origin.x + t.x, origin.z + t.z); if (b > 0) t.k = b * (0.75 + 0.25 * t.t); place(t).toArray(mats.array, i * 16); colour(i, t); }); mats.needsUpdate = cols.needsUpdate = true; },
    /** k trees a frame: do they stand on the ground, does the fire have them? */
    settle(k, dt) {
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 600;
      for (let j = 0; j < k; j++) {
        const t = list[at], x = origin.x + t.x, z = origin.z + t.z, y = groundAt(x, z) - origin.y;
        if (Math.abs(y - t.y) > 0.3) { t.y = y; place(t).toArray(mats.array, at * 16); moved = true; }
        const b = fire.burntAt(x, z); if (b > t.k + 0.08) { t.k = Math.min(1, b); colour(at, t); burnt = true; }
        at = (at + 1) % list.length;
      }
      if ((wait -= dt) <= 0) { wait = 0.4; if (moved) mats.needsUpdate = true; if (burnt) cols.needsUpdate = true; moved = burnt = false; }
    },
    wash(x, z, k) { uniforms.uWash.value.set(x - origin.x, 0, z - origin.z, k); },
    dispose() { for (const im of meshes) { im.geometry.dispose(); im.material.dispose(); im.dispose(); } },
  };
  f.reset();
  return f;
}
