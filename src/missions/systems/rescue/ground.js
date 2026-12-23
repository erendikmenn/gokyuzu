// What lies on the ground or stands on it round the fire: the burnt slope and the pines. The ground comes
// in finer tiles as one gets nearer, so everything here asks for its height again, a little every frame (settle()).
import * as THREE from 'three';
import { noiseTexture, lightUniforms, lights } from './fx.js';
import { rng } from '../../util.js';

const VS = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vN; varying vec3 vQ; varying float vFar;
  void main() {
    vN = normal; vQ = position;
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
  varying vec3 vN; varying vec3 vQ; varying float vFar;
  #define vP vQ.xz
`;
/** How far outside the wood a place is, 0 in its middle: u along the front, v up the slope, H half its length (m). */
const FAR = 'max(0.0, abs(u) - H + 20.0) / 150.0 + max(0.0, v - 80.0) / 190.0 + max(0.0, -v - 80.0) / 100.0';
const farOf = (u, v, H) => Math.max(0, Math.abs(u) - H + 20) / 150 + Math.max(0, v - 80) / 190 + Math.max(0, -v - 80) / 100;
const BURNT = HEAD + /* glsl */`
  uniform sampler2D tCells; uniform vec2 uU, uV; uniform float uCells, uCell, uBehind, uTime, uSea;
  void main() {
    #include <logdepthbuf_fragment>
    float u = dot(vP, uU), v = dot(vP, uV), H = uCells * uCell * 0.5, f = clamp((u + H) / uCell - 0.5, 0.0, uCells - 1.001); int i = int(f);
    vec4 A = texelFetch(tCells, ivec2(i, 0), 0), B = texelFetch(tCells, ivec2(i + 1, 0), 0), C = mix(A, B, fract(f)), D = mix(texelFetch(tCells, ivec2(i, 1), 0), texelFetch(tCells, ivec2(i + 1, 1), 0), fract(f));
    float front = dot(C.xz, uV), n = texture2D(tNoise, vP * 0.021).r, m = texture2D(tNoise, vP * 0.11).g, q = 1.0 - (u * u) / (H * H), hz = exp(-vFar * 0.00009);
    float edge = (n - 0.5) * 16.0 + (m - 0.5) * 6.0;
    float mask = smoothstep(-1.0, 4.0, front - v + edge * 0.2) * smoothstep(0.0, 12.0, v - D.x + uBehind * max(q, 0.0) + edge) * smoothstep(0.25, 0.75, D.y + (n - 0.5) * 0.4) * hz * 0.94;
    // the floor of the wood under the pines (the picture from the sky shows a meadow there), thinner toward its edge like they are
    float far = ${FAR}, floor_ = smoothstep(0.28, 0.85, exp(-far * far * 1.3) + (n - 0.5) * 0.9 + (m - 0.5) * 0.35) * 0.72 * hz * step(uSea, vQ.y) * (1.0 - mask);
    float burn = min(C.w, 1.0), d = front - v, day = 1.0 / (1.0 + 2.2 * uSun.g);
    // embers: thick at the front, single ones for a while behind it
    float e2 = texture2D(tNoise, vP.yx * 0.057 + vec2(vP.x, -vP.y) * 0.031).b, e3 = texture2D(tNoise, vP * 0.029 + 0.4).b;   // (turned against each other: no grid)
    float ember = burn * step(-3.0, d) * smoothstep(0.40 + 0.26 * (1.0 - exp(-max(d, 0.0) * 0.06)), 0.80, e2 * 0.5 + e3 * 0.3 + m * 0.2) * exp(-max(d, 0.0) * 0.045) * (0.75 + 0.25 * sin(uTime * 3.0 + n * 40.0 + vP.x * 0.4));
    float glow = burn * exp(-abs(d) * 0.07) * day;                                          // the flames' light on the ground
    vec3 light = uSun * max(dot(normalize(vN), uSunDir), 0.0) * 0.32 + uAmb;
    vec3 ash = mix(vec3(0.022, 0.020, 0.019), vec3(0.17, 0.165, 0.155), smoothstep(0.50, 0.85, m) * 0.7 * (1.0 - min(D.z * 1.5, 1.0)));
    vec3 wood = mix(vec3(0.020, 0.030, 0.012), vec3(0.085, 0.080, 0.040), smoothstep(0.35, 0.80, m * 0.6 + n * 0.4));
    vec3 col = light * (ash * mask + wood * floor_) + vec3(3.4, 0.62, 0.05) * ember * mask + vec3(0.42, 0.12, 0.016) * glow;
    float a = mask + floor_;
    if (a + glow < 0.01) discard;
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
  const material = decal('rescue-burnt', BURNT, { tCells: { value: tex }, uU: { value: new THREE.Vector2(fire.U.dx, fire.U.dz) }, uV: { value: new THREE.Vector2(fire.V.dx, fire.V.dz) }, uCells: { value: fire.n }, uCell: { value: fire.cell }, uBehind: { value: fire.behind }, uSea: { value: 1.5 - origin.y }, uTime: { value: 0 } },
    { fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const w = (fire.half + 170) * 2, back = -(fire.behind + 90), dep = 350 - back, mid = (350 + back) / 2, cx = origin.x + fire.V.dx * mid, cz = origin.z + fire.V.dz * mid;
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

/** A red pine from the tree pack's own far crown: `clumps` of it one over the other on the trunk, light on top and dark inside. */
function redPine(leaf, clumps) {
  const L = leaf.index ? leaf.toNonIndexed() : leaf, P = L.attributes.position, N = L.attributes.normal, T = L.attributes.uv, C = L.attributes.color, n = P.count;
  L.computeBoundingBox(); const c = L.boundingBox.getCenter(new THREE.Vector3()), h = L.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const AT = clumps > 3 ? [[1.6, 5.9, 0.7, 3.5, 1.7], [-1.9, 7.1, -0.9, 3.4, 1.7], [0.6, 8.8, -1.8, 3.2, 1.8], [-0.8, 10.8, 1.4, 3.0, 1.9], [0.7, 13.0, -0.2, 2.5, 2.0], [-0.1, 15.5, 0.1, 1.6, 2.1]]
    : [[0.4, 6.4, 0.2, 4.2, 2.5], [-0.5, 10.2, -0.3, 3.4, 2.7], [0.1, 14.2, 0.1, 2.2, 3.0]];
  const pos = [], nor = [], uv = [], col = [], r = rng(41), v = new THREE.Vector3(), m = new THREE.Vector3();
  AT.forEach(([x, y, z, w, t], k) => {
    const a = k * 2.4, ca = Math.cos(a), sa = Math.sin(a), out = new Map();
    for (let i = 0; i < n; i++) {
      const ax = (P.getX(i) - c.x) / h.x, ay = (P.getY(i) - c.y) / h.y, az = (P.getZ(i) - c.z) / h.z, key = `${ax.toFixed(2)},${ay.toFixed(2)},${az.toFixed(2)}`;
      if (!out.has(key)) out.set(key, 0.82 + 0.36 * r());                  // (corners in and out, the same for all faces that meet there)
      const j = out.get(key), X = (ax * ca + az * sa) * w * j, Z = (az * ca - ax * sa) * w * j, Y = ay * t * j;
      pos.push(x + X, y + Y, z + Z); uv.push(T.getX(i), T.getY(i));
      m.set(N.getX(i) * ca + N.getZ(i) * sa, N.getY(i), N.getZ(i) * ca - N.getX(i) * sa); v.set(x + X, (y + Y - 10) * 0.6, z + Z).normalize().lerp(m, 0.6).normalize(); nor.push(v.x, v.y, v.z);
      const s = (0.50 + 0.50 * clampTo((ay + 0.9) / 1.8)) * (0.72 + 0.28 * clampTo((y + Y - 4) / 12)); for (let q = 0; q < (C ? C.itemSize : 3); q++) col.push(q > 2 ? 1 : (C ? C.getComponent(i, q) : 1) * s);
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, C ? C.itemSize : 3));
  return g;
}
const clampTo = (v) => Math.min(1, Math.max(0, v));

/** Red pines round the fire: o.n of them, thinner with the distance; the burnt ones are black and bare (settle()). */
export function createForest({ scene, fire, origin, groundAt, isWater, n, clumps = 6, shadows }) {
  const parts = []; scene.traverse((q) => { if (q.isMesh) parts.push(q); });
  const r = rng(29), list = [], U = fire.U, V = fire.V, W = fire.half + 230;
  // an even scatter, denser near the front, single trees out in the open
  for (let i = 0; list.length < n && i < n * 12; i++) {
    const a = (i * 0.7548776662) % 1, b = (i * 0.5698402910) % 1, u = (a * 2 - 1) * W + (r() - 0.5) * 8, v = -270 + b * 720 + (r() - 0.5) * 8, far = farOf(u, v, fire.half);
    if (r() > Math.exp(-far * far * 1.3) + 0.03) continue;
    const x = U.dx * u + V.dx * v, z = U.dz * u + V.dz * v;
    if (isWater && isWater(origin.x + x, origin.z + z)) continue;
    list.push({ x, z, y: groundAt(origin.x + x, origin.z + z) - origin.y, s: 0.62 + 0.38 * r(), a: r() * 6.283, t: 0.78 + 0.3 * r(), k: 0 });
  }
  const uniforms = { uWash: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 } }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const place = (t) => { const w = t.s * (0.90 + 0.22 * t.t) * (1 - 0.52 * t.k); return m.compose(p.set(t.x, t.y - 0.4, t.z), q.setFromAxisAngle(up, t.a), s.set(w, t.s, w)); };   // (a burnt one has lost its needles)
  const group = new THREE.Group(); group.name = 'fire_pines'; group.position.copy(origin);
  const mats = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16), cols = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
  mats.setUsage(THREE.DynamicDrawUsage); cols.setUsage(THREE.DynamicDrawUsage);
  const meshes = parts.map((o) => {
    o.updateWorldMatrix(true, false);
    const own = o.geometry.clone().applyMatrix4(o.matrixWorld), geo = /leaves/.test(o.material.name) || parts.length === 1 ? redPine(own, clumps) : own, mat = o.material.clone();
    mat.vertexColors = !!geo.getAttribute('color'); if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.depthWrite = true; mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; }
    bend(mat, uniforms);
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.instanceMatrix = mats; im.instanceColor = cols; im.name = 'fire_pine'; im.receiveShadow = true; im.castShadow = !!shadows; im.frustumCulled = false;
    group.add(im); return im;
  });
  const colour = (i, t) => { const k = t.k; const g = (1 - k) * t.t; col.setRGB(g * 1.75 + k * 0.12, g * 1.62 + k * 0.095, g * 1.10 + k * 0.08); cols.setXYZ(i, col.r, col.g, col.b); };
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
        const b = fire.burntAt(x, z); if (b > t.k + 0.08) { t.k = Math.min(1, b); colour(at, t); place(t).toArray(mats.array, at * 16); moved = burnt = true; }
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
