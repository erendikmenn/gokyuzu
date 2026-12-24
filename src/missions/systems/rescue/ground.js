// What lies on the ground or stands on it round the fire: the burnt slope and the pines. The ground comes
// in finer tiles as one gets nearer, so everything here asks for its height again, a little every frame (settle()).
import * as THREE from 'three';
import { noiseTexture, lightUniforms, lights } from './fx.js';
import { rng } from '../../util.js';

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
/** How far outside the wood a place is, 0 in its middle: u along the front, v up the slope, H half its length (m). */
const farOf = (u, v, H) => Math.max(0, Math.abs(u) - H + 20) / 150 + Math.max(0, v - 80) / 190 + Math.max(0, -v - 80) / 100;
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
    vec3 col = (vLight + vec3(5.4, 1.55, 0.21) * (k.a * uDay)) * mix(mix(floor_, vec3(0.075, 0.090, 0.036), 0.28), ash, mask) + vec3(3.4, 0.62, 0.05) * (mask * hot * smoothstep(0.80 - 0.20 * hot, 0.90, spot) * (0.75 + 0.25 * sin(uTime * 3.0 + n.r * 60.0)));                    // (the flames light the ground too)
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

// ------------------------------------------------------------------------------------------------------------ pines
/** How the canopy gives way under the rotor: uniform uWash = place from the mesh, strength (forest.wash()). */
function bend(mat, uniforms, kind) {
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
  mat.customProgramCacheKey = () => `rescue-pine${kind}`;
}

/** A red pine from the tree pack's own far crown: `clumps` of it one over the other on the trunk, light on top and dark inside. */
function redPine(leaf, clumps) {
  const L = leaf.index ? leaf.toNonIndexed() : leaf, P = L.attributes.position, N = L.attributes.normal, T = L.attributes.uv, C = L.attributes.color, n = P.count;
  L.computeBoundingBox(); const c = L.boundingBox.getCenter(new THREE.Vector3()), h = L.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const AT = clumps === 1 ? [[0, 9.6, 0, 3.5, 6.6]] : clumps > 3 ? [[1.6, 5.9, 0.7, 3.5, 1.7], [-1.9, 7.1, -0.9, 3.4, 1.7], [0.6, 8.8, -1.8, 3.2, 1.8], [-0.8, 10.8, 1.4, 3.0, 1.9], [0.7, 13.0, -0.2, 2.5, 2.0], [-0.1, 15.5, 0.1, 1.6, 2.1]]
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
export function createForest({ scene, fire, origin, groundAt, isWater, n, clumps = 6, near = 130, mid = 420, shadows, camera }) {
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
  const M = new Float32Array(list.length * 16), C = new Float32Array(list.length * 3), leafy = (o) => parts.length === 1 || /leaves/.test(o.material.name);
  const own = parts.map((o) => { o.updateWorldMatrix(true, false); return o.geometry.clone().applyMatrix4(o.matrixWorld); });
  // three kinds by the distance from the eye: whole ones, that alone cast a shadow; three crowns; one crown
  const LOD = [{ to: near, clumps }, { to: mid, clumps: 3 }, { to: Infinity, clumps: 1 }].map(({ to, clumps: k }, l) => {
    const mats = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16), cols = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); mats.setUsage(THREE.DynamicDrawUsage); cols.setUsage(THREE.DynamicDrawUsage);
    const meshes = parts.filter((o) => !l || leafy(o)).map((o) => {
      const geo = leafy(o) ? redPine(own[parts.indexOf(o)], k) : own[parts.indexOf(o)], mat = o.material.clone(), holes = mat.alphaTest > 0 || mat.transparent; if (l) { mat.normalMap = null; if (mat.color) mat.color.multiplyScalar(l > 1 ? 1.3 : 1.1); }   // (no light falls into a crown that is one piece)
      mat.vertexColors = !!geo.getAttribute('color'); if (holes) { mat.transparent = false; mat.depthWrite = true; mat.alphaTest = l ? 0 : 0.45; } mat.side = THREE.FrontSide;
      bend(mat, uniforms, l ? 'far' : '');
      const im = new THREE.InstancedMesh(geo, mat, list.length); im.instanceMatrix = mats; im.instanceColor = cols; im.name = 'fire_pine'; im.receiveShadow = !l; im.castShadow = !!shadows && !l; im.frustumCulled = false; im.renderOrder = -3 + l;
      group.add(im); return im;
    });
    return { to: to * to, mats, cols, meshes, n: 0 };
  });
  const eye = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3();
  /** Who is near and who is far now: the lists the card draws from. */
  const sort = (first) => {
    look.copy(camera ? camera.position : origin).sub(origin); eye.copy(look); for (const L of LOD) L.n = 0;
    for (let i = 0; i < list.length; i++) {
      const t = list[i], d = (t.x - eye.x) ** 2 + (t.y - eye.y) ** 2 + (t.z - eye.z) ** 2, L = LOD[d < LOD[0].to ? 0 : d < LOD[1].to ? 1 : 2], a = L.mats.array, c = L.cols.array, o = L.n * 16, k = i * 16; for (let j = 0; j < 16; j++) a[o + j] = M[k + j];
      c[L.n * 3] = C[i * 3]; c[L.n * 3 + 1] = C[i * 3 + 1]; c[L.n * 3 + 2] = C[i * 3 + 2]; L.n++;
    }
    if (first) for (const L of LOD) if (!L.n) { L.mats.array.set(M.subarray(0, 16)); L.cols.array.set(C.subarray(0, 3)); L.n = 1; }   // (each kind drawn once before the flight)
    for (const L of LOD) { for (const im of L.meshes) { im.count = L.n; im.visible = L.n > 0; } for (const b of [L.mats, L.cols]) { b.clearUpdateRanges(); b.addUpdateRange(0, L.n * b.itemSize); b.needsUpdate = L.n > 0; } }
  };
  const colour = (i, t) => { const k = t.k, g = (1 - k) * t.t; C[i * 3] = g * 1.75 + k * 0.12; C[i * 3 + 1] = g * 1.62 + k * 0.095; C[i * 3 + 2] = g * 1.10 + k * 0.08; };
  let at = 0, moved = false, wait = 0;
  const f = {
    group, list, uniforms,
    reset() { list.forEach((t, i) => { t.k = 0; const b = fire.burntAt(origin.x + t.x, origin.z + t.z); if (b > 0) t.k = b * (0.75 + 0.25 * t.t); place(t).toArray(M, i * 16); colour(i, t); }); sort(true); wait = 0.4; },
    /** k trees a frame: do they stand on the ground, does the fire have them? */
    settle(k, dt) {
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 600;
      for (let j = 0; j < k; j++) {
        const t = list[at], x = origin.x + t.x, z = origin.z + t.z, y = groundAt(x, z) - origin.y;
        if (Math.abs(y - t.y) > 0.3) { t.y = y; place(t).toArray(M, at * 16); moved = true; }
        const b = fire.burntAt(x, z); if (b > t.k + 0.08) { t.k = Math.min(1, b); colour(at, t); place(t).toArray(M, at * 16); moved = true; }
        at = (at + 1) % list.length;
      }
      wait -= dt || 0.016; if (wait <= 0 && (moved || camera && look.copy(camera.position).sub(origin).distanceToSquared(eye) > 220)) { wait = 0.4; moved = false; sort(!(dt > 0)); }
    },
    wash(x, z, k) { uniforms.uWash.value.set(x - origin.x, 0, z - origin.z, k); },
    dispose() { for (const L of LOD) for (const im of L.meshes) { im.geometry.dispose(); im.material.dispose(); im.dispose(); } },
  };
  f.reset();
  return f;
}
