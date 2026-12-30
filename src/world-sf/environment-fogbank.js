// W1: the Golden Gate fog bank ("Karl"): a low marine layer over the Pacific that pours through the Golden Gate.
// Rendered as the fog's top surface: a camera-centred polar grid displaced in the vertex shader (smooth octaves),
// shaded per fragment (billows from analytic noise gradients), depth-tested against the scene so hills, bridge towers
// and aircraft poke through naturally. Being inside the layer is handled cheaply by the aerial-perspective chunk
// (CPU evaluates the layer at the camera once per frame).
import * as THREE from 'three';
import { assetData, isNetworkError, reportLoadFailure, retryDelay } from '../core/assets.js';
const NOISE_GLSL = /* glsl */`
float sfHash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sfVNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sfHash2(i), sfHash2(i + vec2(1.0, 0.0)), u.x), mix(sfHash2(i + vec2(0.0, 1.0)), sfHash2(i + vec2(1.0, 1.0)), u.x), u.y);
}
float sfFbm3(vec2 p) { return 0.5 * sfVNoise(p) + 0.25 * sfVNoise(p * 2.07 + 5.3) + 0.125 * sfVNoise(p * 4.13 + 9.1); }
// value noise with analytic gradient: (value, d/dx, d/dy)
vec3 sfVNoiseD(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = sfHash2(i), b = sfHash2(i + vec2(1.0, 0.0)), c = sfHash2(i + vec2(0.0, 1.0)), d = sfHash2(i + vec2(1.0, 1.0));
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * vec2(k1 + k4 * u.y, k2 + k4 * u.x));
}
`;

export const BANK_GLSL = /* glsl */`
// cheap analytic footprint (no noise): offshore marine layer west of the coast + tongue through the Golden Gate
float sfBankFoot(vec2 p) {
  float edge = p.y > -22800.0 ? -12300.0 : -12300.0 + (p.y + 22800.0) * 1.55;
  edge += 2600.0 * (sfVNoise(vec2(p.y / 6500.0, p.x / 9000.0) + 21.7) - 0.5);
  float off = smoothstep(edge + 900.0, edge - 2600.0, p.x);
  vec2 a = vec2(-14500.0, -22750.0), b = vec2(-6900.0, -21900.0);
  vec2 ab = b - a; float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  float d = length(p - (a + ab * t));
  float w = mix(1350.0, 520.0, t);
  float tongue = smoothstep(w + 700.0, w * 0.3, d) * (1.0 - smoothstep(0.35, 1.0, t));
  float m = max(off, tongue);
  return m * smoothstep(-62000.0, -46000.0, p.x) * smoothstep(-54000.0, -40000.0, p.y) * smoothstep(18000.0, 5000.0, p.y);
}
float sfBankMask(vec2 p, float f) {
  if (f <= 0.001) return 0.0;
  if (f >= 0.97) return 1.0;
  float n = sfFbm3(p / 3900.0 + 3.0) + 0.3 * sfVNoise(p / 700.0);
  return smoothstep(0.3, 0.75, f + (n - 0.6) * 0.9);
}
// top height (+ gradient): broad swells + billows drifting east with the sea breeze; thins toward the edges.
// detail = 0 drops the smallest octave (vertex displacement), 1 = full (fragment shading)
vec3 sfBankTopD(vec2 p, float f, float t, float detail) {
  vec2 q = p - vec2(2.2, 0.4) * t;
  vec3 n1 = sfVNoiseD(q / 2100.0 + 11.0); n1.yz /= 2100.0;
  vec3 n2 = sfVNoiseD(q / 980.0 + 16.3); n2.yz /= 980.0;
  vec3 b1 = sfVNoiseD(q / 260.0); b1.yz /= 260.0;
  vec3 b2 = detail > 0.5 ? sfVNoiseD(q / 95.0 + 3.1) : vec3(0.5, 0.0, 0.0); b2.yz /= 95.0;
  vec3 big = 0.62 * n1 + 0.38 * n2;
  vec3 bil = 0.6 * b1 + 0.4 * b2;
  float thick = smoothstep(0.0, 0.85, f);
  float k = 0.25 + 0.75 * thick;
  float h = (40.0 + 230.0 * (big.x - 0.2) + 55.0 * bil.x * bil.x) * k - 30.0 * (1.0 - thick);
  vec2 g = (230.0 * big.yz + 110.0 * bil.x * bil.yz) * k;
  return vec3(h, g);
}
`;

// ---------------------------------------------------------------- JS port (camera-in-fog test)
function fract(x) { return x - Math.floor(x); }
function hash2(x, y) {
  let qx = fract(x * 0.1031), qy = fract(y * 0.1031), qz = fract(x * 0.1031);
  const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx += d; qy += d; qz += d;
  return fract((qx + qy) * qz);
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const smooth = (e0, e1, x) => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
function fbm3(x, y) { return 0.5 * vnoise(x, y) + 0.25 * vnoise(x * 2.07 + 5.3, y * 2.07 + 5.3) + 0.125 * vnoise(x * 4.13 + 9.1, y * 4.13 + 9.1); }
export function bankFoot(x, z) {
  let edge = z > -22800 ? -12300 : -12300 + (z + 22800) * 1.55;
  edge += 2600 * (vnoise(z / 6500 + 21.7, x / 9000 + 21.7) - 0.5);
  const off = smooth(edge + 900, edge - 2600, x);
  const ax = -14500, az = -22750, bx = -6900, bz = -21900;
  const abx = bx - ax, abz = bz - az;
  const t = Math.min(Math.max(((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz), 0), 1);
  const d = Math.hypot(x - (ax + abx * t), z - (az + abz * t));
  const w = 1350 + (520 - 1350) * t;
  const tongue = smooth(w + 700, w * 0.3, d) * (1 - smooth(0.35, 1, t));
  return Math.max(off, tongue) * smooth(-62000, -46000, x) * smooth(-54000, -40000, z) * smooth(18000, 5000, z);
}
export function bankTop(x, z, time) {
  const f = bankFoot(x, z);
  if (f <= 0.001) return { f, h: -100, m: 0 };
  const qx = x - 2.2 * time, qz = z - 0.4 * time;
  const big = 0.62 * vnoise(qx / 2100 + 11, qz / 2100 + 11) + 0.38 * vnoise(qx / 980 + 16.3, qz / 980 + 16.3);
  const bil = 0.6 * vnoise(qx / 260, qz / 260) + 0.4 * vnoise(qx / 95 + 3.1, qz / 95 + 3.1);
  const thick = smooth(0, 0.85, f);
  const h = (40 + 230 * (big - 0.2) + 55 * bil * bil) * (0.25 + 0.75 * thick) - 30 * (1 - thick);
  let m = 1;
  if (f < 0.97) m = smooth(0.3, 0.75, f + (fbm3(x / 3900 + 3, z / 3900 + 3) + 0.3 * vnoise(x / 700, z / 700) - 0.6) * 0.9);
  return { f, h, m };
}

// ---------------------------------------------------------------- mesh
/** Terrain height map under the fog bank (64 m, built by tools/geo/terrain_fogmap.py); null if missing. */
export async function loadBankHeight() {
  const base = new URL('../../assets/sf/terrain/', import.meta.url).href;
  let meta, buf;
  for (let failures = 1; !buf; failures++) {
    try {
      [meta, buf] = await Promise.all([assetData(base + 'bank_height.json', 'json'), assetData(base + 'bank_height.bin', 'arrayBuffer')]);
    } catch (e) {
      if (!isNetworkError(e)) return null;   // not built
      reportLoadFailure('environment', 'fog bank height map', e);   // connection lost: try again later
      await new Promise((r) => setTimeout(r, retryDelay(failures)));
    }
  }
  try {
    const src = new Uint16Array(buf), n = meta.width * meta.height;
    const half = new Uint16Array(n);
    for (let k = 0; k < n; k++) half[k] = THREE.DataUtils.toHalfFloat(Math.max(src[k] / 10 - 100, 0));
    const tex = new THREE.DataTexture(half, meta.width, meta.height, THREE.RedFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    // uv = (xz - origin) / (size); texel i covers [x0 + i*res, +res]
    return { tex, xform: new THREE.Vector4(1 / (meta.width * meta.res), 1 / (meta.height * meta.res), -meta.x0 / (meta.width * meta.res), -meta.z0 / (meta.height * meta.res)) };
  } catch (e) {
    return null;
  }
}

// Until the real height map arrives (after the start), a 1×1 map "far below the fog": the ground fade is then a no-op,
// and the fog bank has its final program from the first frame (setGround only swaps the texture: no recompile in flight).
let neutralGround = null;
function neutralGroundMap() {
  if (!neutralGround) {
    const tex = new THREE.DataTexture(new Uint16Array([THREE.DataUtils.toHalfFloat(-1000)]), 1, 1, THREE.RedFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    neutralGround = { tex, xform: new THREE.Vector4(0, 0, 0.5, 0.5) };
  }
  return neutralGround;
}

/**
 * The camera-centred polar grid (outer radius ~81 km). step 1: 150 rings × 288 segments (86 k triangles); step 2 (fog detail
 * 'low': phones, integrated / software GPUs): every second ring and segment of the same grid, 22 k triangles — the fog
 * top keeps its broad swells, the shading (per-fragment billows) is unchanged.
 */
function bankGeometry(step) {
  const RINGS = 150, SEGS = 288;
  const g = 1.041, r0 = 8;
  const nr = Math.floor(RINGS / step), ns = SEGS / step;
  const polar = new Float32Array((nr + 1) * ns * 2);
  let k = 0;
  for (let i = 0; i <= nr; i++) {
    const ri = i * step, r = ri === 0 ? 0 : r0 * (Math.pow(g, ri) - 1) / (g - 1);
    for (let s = 0; s < ns; s++) { polar[k++] = r; polar[k++] = (s / ns) * Math.PI * 2; }
  }
  const idx = new ((nr + 1) * ns > 65535 ? Uint32Array : Uint16Array)(nr * ns * 6);
  k = 0;
  for (let i = 0; i < nr; i++) for (let s = 0; s < ns; s++) {
    const a = i * ns + s, b = i * ns + (s + 1) % ns, c = a + ns, d = b + ns;
    idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c;   // counter-clockwise seen from above (+Y)
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nr + 1) * ns * 3), 3));
  geo.setAttribute('polar', new THREE.BufferAttribute(polar, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);   // (frustumCulled is off; no bounds from zeroed positions)
  return geo;
}

/**
 * The bank is a white lid over the strait: from low in the west it hides the bridge. The owner wants no clouds at all (16 December
 * 2026), so the day look and the night (clear) fly without it; the classic day keeps it. ?fogbank=1 / 0 decide otherwise.
 */
export const wantsFogBank = (q, clear) => (q.has('fogbank') ? q.get('fogbank') !== '0' : !clear);

export function createFogBank({ sunDir, sunE, amb, ground }) {
  const geos = { 1: bankGeometry(1), 2: null };
  const geo = geos[1];
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uCamPos: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCoverage: { value: 1 },
    uSunDir: { value: sunDir.clone() }, uSunE: { value: new THREE.Vector3(...sunE) }, uAmb: { value: new THREE.Vector3(...amb) },
    uGround: { value: (ground || neutralGroundMap()).tex }, uGroundXf: { value: (ground || neutralGroundMap()).xform.clone() },
  }]);
  const mat = new THREE.ShaderMaterial({
    name: 'sf-fogbank',
    defines: { SF_GROUND: 1, SF_BANK_DETAIL: '1.0', SF_BANK_MG: '0.07' },
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      attribute vec2 polar;
      uniform vec3 uCamPos; uniform float uTime;
      varying vec3 vWorld;
      varying float vEdge;
      varying float vCull;
      ${NOISE_GLSL}
      ${BANK_GLSL}
      void main() {
        vEdge = 1.0 - smoothstep(55000.0, 80000.0, polar.x);
        vec2 xz = uCamPos.xz + polar.x * vec2(cos(polar.y), sin(polar.y));
        // cells that cannot hold fog, proved without noise (sfBankFoot > 0 needs x < -10100 m or < 2050 m from the Golden
        // Gate tongue, and -62 km < x, -54 km < z < 18 km), with a margin wider than any grid cell at this radius: a
        // triangle with such a vertex has no fog anywhere, so it is moved behind the far plane (clipped) and whatever is
        // left of it is discarded (vCull). Most of the 81 km grid was shaded only to be discarded (overdraw: half a screen
        // of fragments, 84–100 % thrown away, in every San Francisco view); the fog itself is unchanged.
        float mg = polar.x * SF_BANK_MG + 20.0;   // (grid cells: 0.04 × radius at step 1, 0.09 at step 2)
        vec2 ta = vec2(-14500.0, -22750.0), tab = vec2(7600.0, 850.0);
        float tt = clamp(dot(xz - ta, tab) / dot(tab, tab), 0.0, 1.0);
        bool maybe = (xz.x < -10100.0 + mg || length(xz - ta - tab * tt) < 2050.0 + mg) && xz.x > -62000.0 - mg && xz.y > -54000.0 - mg && xz.y < 18000.0 + mg;
        vCull = maybe ? 0.0 : 1.0;
#ifdef USE_REVERSED_DEPTH_BUFFER
        if (!maybe) { vWorld = vec3(xz.x, -80.0, xz.y); gl_Position = vec4(0.0, 0.0, -1.0, 1.0); return; }   // (clip z 0..w: outside)
#else
        if (!maybe) { vWorld = vec3(xz.x, -80.0, xz.y); gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
#endif
        float f = sfBankFoot(xz);
        float h = f > 0.001 ? sfBankTopD(xz, f, uTime, 0.0).x : -80.0;
        vWorld = vec3(xz.x, h, xz.y);
        vec4 mvPosition = modelViewMatrix * vec4(vWorld, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uCamPos; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunE; uniform vec3 uAmb;
      uniform sampler2D uGround; uniform vec4 uGroundXf; uniform float uCoverage;
      varying vec3 vWorld;
      varying float vEdge;
      varying float vCull;
      ${NOISE_GLSL}
      ${BANK_GLSL}
      void main() {
        if (vCull > 0.0) discard;
        #include <logdepthbuf_fragment>
        float f = sfBankFoot(vWorld.xz);
        if (f < 0.002 || vWorld.y < -1.0) discard;
        float m = sfBankMask(vWorld.xz, f);
        if (m < 0.01) discard;
        vec3 tg = sfBankTopD(vWorld.xz, f, uTime, SF_BANK_DETAIL);
        vec3 n = normalize(vec3(-tg.y * 1.7, 1.0, -tg.z * 1.7));
        float sunL = clamp(dot(n, uSunDir) * 0.75 + 0.3, 0.05, 1.0);   // wrapped: light scatters through the fog top
        float trough = clamp((tg.x - 40.0) / 240.0, 0.0, 1.0);
        vec3 col = uSunE * (0.27 * sunL * (0.6 + 0.4 * trough)) + uAmb * (1.6 + 0.4 * trough);
        if (!gl_FrontFacing) col = uSunE * 0.05 + uAmb * 1.3;   // seen from inside/below: grey ceiling
        float alpha = smoothstep(0.01, 0.45, m) * smoothstep(-1.0, 10.0, vWorld.y) * vEdge;
        #ifdef SF_GROUND
          // thin and wispy where the fog top is close to rising ground (headlands, hills)
          float gh = texture2D(uGround, vWorld.xz * uGroundXf.xy + uGroundXf.zw).r;
          alpha *= smoothstep(0.0, 40.0, vWorld.y - gh);
        #endif
        gl_FragColor = vec4(col, alpha * uCoverage);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // (defines are part of WebGL's program key; the node path's graph cache key has none: the variant is in this key)
  mat.customProgramCacheKey = () => `sf-fogbank-d${mat.defines.SF_BANK_DETAIL}-m${mat.defines.SF_BANK_MG}`;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sf-fogbank';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  let time = 0;
  return {
    mesh,
    uniforms,
    /** Terrain height map for soft fog edges on hills (loaded after start). */
    setGround(g) {
      if (!g) return;
      uniforms.uGround.value = g.tex; uniforms.uGroundXf.value.copy(g.xform);
    },
    /** Fog quality 'low' drops the finest billow octave and draws the coarser grid (bankGeometry) */
    setQuality(c) {
      const v = c === 'low' ? '0.0' : '1.0';
      if (mat.defines.SF_BANK_DETAIL !== v) { mat.defines.SF_BANK_DETAIL = v; mat.needsUpdate = true; }
      const step = c === 'low' ? 2 : 1, mg = step === 2 ? '0.14' : '0.07';
      if (!geos[step]) geos[step] = bankGeometry(step);
      if (mesh.geometry !== geos[step]) mesh.geometry = geos[step];
      if (mat.defines.SF_BANK_MG !== mg) { mat.defines.SF_BANK_MG = mg; mat.needsUpdate = true; }
    },
    /** returns { inside (0..1), topAbove (m above the camera) } */
    update(dt, camera) {
      time += dt;
      uniforms.uTime.value = time;
      uniforms.uCamPos.value.copy(camera.position);
      const b = bankTop(camera.position.x, camera.position.z, time);
      const inside = b.f > 0.001 ? b.m * smooth(0, -15, camera.position.y - b.h) : 0;
      return { inside, topAbove: Math.max(b.h - camera.position.y, 0), time };
    },
  };
}
