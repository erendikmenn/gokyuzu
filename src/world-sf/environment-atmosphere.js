// W1: physically based atmosphere shared by the sky dome, the environment map and the aerial perspective of every
// material. One model (Rayleigh + background aerosol + a low marine haze layer + ozone, single scattering with a cheap
// multiple-scattering term) is evaluated three ways:
//   - numerically on the GPU into a sky-view LUT (sky dome + PMREM environment),
//   - analytically per fragment in three's shared shader chunks (aerial perspective for terrain, city, aircraft ...),
//   - numerically on the CPU for the sun color at the ground and the ambient color used by the chunk.
import * as THREE from 'three';
import { nearFirst } from '../core/gpu-device.js';

export const ATMO = {
  Rg: 6360e3,
  Rt: 6440e3,
  betaR: [5.802e-6, 13.558e-6, 33.1e-6], HR: 8000,
  betaMs: 3.2e-6, betaMe: 3.6e-6, HM: 1200,             // background aerosol
  betaHs: 1.6e-5, betaHe: 1.8e-5, HH: 650,              // SF marine boundary-layer haze (~60 km visibility)
  betaO: [0.65e-6, 1.881e-6, 0.085e-6],                  // ozone absorption (tent 10..40 km)
  g: 0.70,
  sunE: 3.4,                                             // sun irradiance at the top of the atmosphere (three.js units)
  ms: 0.55,                                              // multiple scattering gain (isotropic)
};

// ---------------------------------------------------------------- CPU helpers
function density(h) {
  const A = ATMO;
  return {
    r: Math.exp(-h / A.HR),
    m: Math.exp(-h / A.HM),
    hz: Math.exp(-h / A.HH),
    o: Math.max(0, 1 - Math.abs(h - 25000) / 15000),
  };
}

/** Transmittance from altitude h (m) toward direction with elevation sine mu to the top of the atmosphere. */
export function sunTransmittance(h, mu, steps = 64) {
  const A = ATMO;
  const r = A.Rg + h;
  // ray-sphere distance to the top
  const b = r * mu;
  const c = r * r - A.Rt * A.Rt;
  const t = -b + Math.sqrt(Math.max(0, b * b - c));
  const out = [0, 0, 0];
  const dt = t / steps;
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) * dt;
    const px = s * Math.sqrt(Math.max(0, 1 - mu * mu));
    const py = r + s * mu;
    const hs = Math.hypot(px, py) - A.Rg;
    const d = density(hs);
    for (let k = 0; k < 3; k++) out[k] += (A.betaR[k] * d.r + A.betaMe * d.m + A.betaHe * d.hz + A.betaO[k] * d.o) * dt;
  }
  return out.map((v) => Math.exp(-v));
}

// ---------------------------------------------------------------- GLSL: shared model
export function atmoGLSL() {
  const A = ATMO;
  const v3 = (a) => `vec3(${a.map((x) => x.toExponential(6)).join(',')})`;
  const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : x.toExponential(6));
  return /* glsl */`
#define ATM_RG ${f(A.Rg)}
#define ATM_RT ${f(A.Rt)}
const vec3 ATM_BR = ${v3(A.betaR)};
const vec3 ATM_BO = ${v3(A.betaO)};
#define ATM_HR ${f(A.HR)}
#define ATM_BMS ${f(A.betaMs)}
#define ATM_BME ${f(A.betaMe)}
#define ATM_HM ${f(A.HM)}
#define ATM_BHS ${f(A.betaHs)}
#define ATM_BHE ${f(A.betaHe)}
#define ATM_HH ${f(A.HH)}
#define ATM_G ${f(A.g)}
#define ATM_PI 3.14159265
float atmPhaseR(float mu) { return 3.0 / (16.0 * ATM_PI) * (1.0 + mu * mu); }
float atmPhaseM(float mu) {
  float g = ATM_G, g2 = g * g;
  float x = max(1.0 + g2 - 2.0 * g * mu, 1e-4);
  return 3.0 / (8.0 * ATM_PI) * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * x * sqrt(x));   // (x^1.5 without pow)
}
`;
}

// ---------------------------------------------------------------- sky-view LUT pass
const LUT_W = 192, LUT_H = 128;

export function createSkyLUT(renderer) {
  const target = new THREE.WebGLRenderTarget(LUT_W, LUT_H, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uCamH: { value: 100 }, uSunE: { value: ATMO.sunE }, uHaze: { value: 1 }, uSteps: { value: 40 }, uSunSteps: { value: 12 } },   // (step counts as uniforms: Direct3D's compiler writes loops of known length out, 40 x 12 of them took it about 0.14 s)
    vertexShader: /* glsl */`
      in vec3 position; out vec2 vUv;
      void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      in vec2 vUv; out vec4 outColor;
      uniform vec3 uSunDir; uniform float uCamH; uniform float uSunE; uniform float uHaze; uniform int uSteps; uniform int uSunSteps;
      ${atmoGLSL()}
      vec3 extinction(float h) {
        float dr = exp(-h / ATM_HR), dm = exp(-h / ATM_HM), dh = exp(-h / ATM_HH) * uHaze;
        float dox = max(0.0, 1.0 - abs(h - 25000.0) / 15000.0);
        return ATM_BR * dr + vec3(ATM_BME * dm + ATM_BHE * dh) + ATM_BO * dox;
      }
      bool sphere(vec3 o, vec3 d, float R, out float t0, out float t1) {
        float b = dot(o, d), c = dot(o, o) - R * R, disc = b * b - c;
        if (disc < 0.0) return false;
        float s = sqrt(disc); t0 = -b - s; t1 = -b + s; return true;
      }
      vec3 sunT(vec3 p, vec3 s) {
        float t0, t1;
        if (sphere(p, s, ATM_RG, t0, t1) && t0 > 0.0) return vec3(0.0);
        sphere(p, s, ATM_RT, t0, t1);
        float dt = t1 / float(uSunSteps); vec3 od = vec3(0.0);
        for (int i = 0; i < uSunSteps; i++) { vec3 q = p + s * ((float(i) + 0.5) * dt); od += extinction(length(q) - ATM_RG) * dt; }
        return exp(-od);
      }
      void main() {
        float h = max(uCamH, 1.0);
        float r = ATM_RG + h;
        float horizon = -acos(clamp(ATM_RG / r, -1.0, 1.0));
        // v: 0..0.5 below the horizon, 0.5..1 above (squared toward the horizon for resolution)
        float el;
        if (vUv.y >= 0.5) { float c = (vUv.y - 0.5) * 2.0; el = horizon + c * c * (1.5707963 - horizon); }
        else { float c = (0.5 - vUv.y) * 2.0; el = horizon - c * c * (horizon + 1.5707963); }
        float az = vUv.x * ATM_PI;   // azimuth relative to the sun (symmetric)
        float sunEl = asin(clamp(uSunDir.y, -1.0, 1.0));
        vec3 sun = vec3(cos(sunEl), sin(sunEl), 0.0);
        vec3 dir = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
        vec3 o = vec3(0.0, r, 0.0);
        float t0, t1, tMax;
        sphere(o, dir, ATM_RT, t0, t1); tMax = t1;
        bool ground = false;
        if (sphere(o, dir, ATM_RG, t0, t1) && t0 > 0.0) { tMax = t0; ground = true; }
        tMax = min(tMax, 400000.0);
        float mu = dot(dir, sun);
        float pr = atmPhaseR(mu), pm = atmPhaseM(mu);
        vec3 L = vec3(0.0), T = vec3(1.0);
        float prevT = 0.0;
        for (int i = 0; i < uSteps; i++) {
          float f = (float(i) + 1.0) / float(uSteps);
          float tt = tMax * f * f;
          float dt = tt - prevT; float tm = (tt + prevT) * 0.5; prevT = tt;
          vec3 p = o + dir * tm;
          float hs = length(p) - ATM_RG;
          float dr = exp(-hs / ATM_HR), dm = exp(-hs / ATM_HM), dh = exp(-hs / ATM_HH) * uHaze;
          vec3 sR = ATM_BR * dr; float sM = ATM_BMS * dm + ATM_BHS * dh;
          vec3 ext = extinction(hs);
          vec3 up = normalize(p);
          vec3 Ts = sunT(p, sun);
          vec3 S = uSunE * Ts;
          // single scattering + isotropic multiple-scattering approximation (lit by sun and sky)
          vec3 scat = (sR * pr + sM * pm) * S + (sR + sM) * (S * ${ATMO.ms.toFixed(3)} * 0.25 / ATM_PI + uSunE * 0.012 * max(dot(up, sun) + 0.2, 0.0));
          vec3 Tstep = exp(-ext * dt);
          L += T * scat * (1.0 - Tstep) / max(ext, vec3(1e-9));
          T *= Tstep;
        }
        if (ground) {
          vec3 p = o + dir * tMax;
          vec3 n = normalize(p);
          vec3 Ts = sunT(p + n * 2.0, sun);
          vec3 albedo = vec3(0.075, 0.085, 0.08);
          L += T * albedo / ATM_PI * (uSunE * Ts * max(dot(n, sun), 0.0) + uSunE * 0.18);
        }
        outColor = vec4(L, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  mat.userData.nodeKey = 'sf-sky-lut';   // (node path: src/world-sf/node/environment.js)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    texture: target.texture,
    uniforms: mat.uniforms,
    render() {
      const prev = renderer.getRenderTarget();
      const xr = renderer.xr.enabled; renderer.xr.enabled = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev);
      renderer.xr.enabled = xr;
    },
  };
}

// GLSL to sample the LUT for a world direction (used by the sky dome)
export const SKY_LUT_SAMPLE = /* glsl */`
vec3 sampleSkyLUT(sampler2D lut, vec3 dir, vec3 sunDir, float camH) {
  float r = ATM_RG + max(camH, 1.0);
  float horizon = -acos(clamp(ATM_RG / r, -1.0, 1.0));
  float el = asin(clamp(dir.y, -1.0, 1.0));
  float v;
  if (el >= horizon) v = 0.5 + 0.5 * sqrt(clamp((el - horizon) / (1.5707963 - horizon), 0.0, 1.0));
  else v = 0.5 - 0.5 * sqrt(clamp((horizon - el) / (horizon + 1.5707963), 0.0, 1.0));
  vec2 a = normalize(dir.xz + vec2(1e-6, 0.0)), b = normalize(sunDir.xz + vec2(1e-6, 0.0));
  float u = acos(clamp(dot(a, b), -1.0, 1.0)) / 3.14159265;
  return texture(lut, vec2(u, v)).rgb;
}
`;

// ---------------------------------------------------------------- aerial perspective chunk patch
/**
 * Replace three's fog chunks so every material with fog:true gets physically based aerial perspective, applied in
 * linear HDR right before tone mapping. scene.fog is a THREE.Fog used as a parameter block: fog.near = marine haze
 * multiplier (1 = default), fog.far = animation time (s), fog.color = (camera-inside-fog-bank amount 0..1,
 * fog-bank top above the camera in km, the city's light at night: night_sky.js carryGlow).
 * p.grade (DAY_GRADE or null): the day look's colour of air; p.curve: the ground goes over into the horizon's haze where a
 * round earth would hide it (off on phones: a few operations per fragment); p.haze: fog.near, for the node path.
 * @param {{sunDir: THREE.Vector3, sunColor: number[], ambient: number[], haze?: number, grade?: object, curve?: boolean}} p
 */
/** The parameters of the last patchAerialPerspective() (the node path's aerial-perspective fog node reads them). */
export const aerialParams = { sunDir: null, sunColor: null, ambient: null, haze: 1, grade: null, curve: false };

/**
 * The day look's colour of air, one for the sky dome and for the haze over the ground (the two used to be graded apart:
 * a hard line at the horizon). The model has one bounce of light and a small constant for the rest, so its air is too
 * dark and too green next to the sky of photographs taken from aircraft. Shown air = model × gain + add × (1 - k) + glow × Mie
 * phase; gain = mix(low, high, k), k = smoothstep(0, top, direction.y), turning to `sun` toward the sun. The haze has k = 0,
 * and takes gain and add in proportion to its density (near ground: gain `near`, no add), so land close by keeps its colours
 * and contrast. Fitted at exposure 1.55 to fifteen colours read off such photographs, horizon to zenith at 0.5, 2 and 12 km
 * (rms 6 of 255).
 */
export const DAY_GRADE = {
  low: [1.250, 1.568, 2.221], high: [0.823, 1.279, 2.098], add: [0.0150, 0.0321, 0.0663], top: 2.066,
  near: [0.82, 0.86, 0.92], sun: [1.25, 1.35, 1.55], glow: [0.10, 0.065, 0.03],
};
/** The same for a low sun: the light is orange already, and the day's gain of blue would turn it lilac. */
const LOW_SUN = {
  low: [1.20, 1.25, 1.42], high: [0.80, 1.06, 1.46], add: [0.0110, 0.0130, 0.0184], top: 2.066,
  near: [0.80, 0.80, 0.84], sun: [1.34, 1.27, 1.02], glow: [0.10, 0.056, 0.018],
};
/** GLSL: how much of the grade beside the sun a direction takes, from pm = atmPhaseM: 0 .. 1 without an edge where it ends. */
const TOWARD_SUN = '(min(pm * 0.8, 1.0) * (2.0 - min(pm * 0.8, 1.0)))';
/** The grade for the sun's elevation (degrees): the day's from 16 up, the low sun's below 5. */
export function dayGrade(sunEl) {
  const x = Math.min(1, Math.max(0, (sunEl - 5) / 11)), k = x * x * (3 - 2 * x), mix = (a, b) => a + (b - a) * k;
  return Object.fromEntries(Object.keys(DAY_GRADE).map((n) => [n, Array.isArray(DAY_GRADE[n]) ? DAY_GRADE[n].map((v, i) => mix(LOW_SUN[n][i], v)) : mix(LOW_SUN[n], DAY_GRADE[n])]));
}
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(6)).join(',')})`;

/** GLSL: in-scattered light of a ray divided by (1 - transmittance), and its optical depth. Needs atmoGLSL(). */
export const AIR_GLSL = /* glsl */`
  // e0 = exp(-h0 / H) (per camera, from the vertex stage)
  float sfOD(float h0, float h1, float D, float dy, float H, float e0) {
    float x = D * dy;
    if (abs(x) < 1e-3 * H) return D * exp(-0.5 * (h0 + h1) / H);
    return (e0 - exp(-h1 / H)) * H / dy;
  }
  vec3 sfAir(float h0, float h1, float D, float dy, float haze, vec3 e0, vec3 sunE, vec3 amb, float pr, float pm, out vec3 tau) {
    float odR = sfOD(h0, h1, D, dy, ATM_HR, e0.x);
    float odM = sfOD(h0, h1, D, dy, ATM_HM, e0.y);
    float odH = sfOD(h0, h1, D, dy, ATM_HH, e0.z) * haze;
    tau = ATM_BR * odR + vec3(ATM_BME * odM + ATM_BHE * odH);
    vec3 sR = ATM_BR * odR;
    float sM = ATM_BMS * odM + ATM_BHS * odH;
    return ((sR * pr + sM * pm) * sunE + (sR + sM) * amb) / max(tau, vec3(1e-9));
  }
`;

/**
 * GLSL for the sky dome: dayAir(col, ...) = the graded sky. The last three degrees above the horizon run into the colour the
 * ground haze tends to there, so ground and sky meet without a line. Needs atmoGLSL() and AIR_GLSL.
 */
export const dayAirGLSL = (haze, G = DAY_GRADE) => /* glsl */`
  vec3 dayAir(vec3 col, vec3 dir, float el, float horizon, float h, vec3 sunDir, vec3 sunE, vec3 amb) {
    float up = el - horizon;
    if (up < 0.05) {
      float s = max(-sin(horizon), 1e-4);
      vec3 hd = vec3(normalize(dir.xz + vec2(1e-6, 0.0)) * cos(horizon), -s).xzy, tau;
      float mu = dot(hd, sunDir);
      col = mix(sfAir(h, 0.0, h / s, -s, ${haze.toFixed(4)}, exp(-h / vec3(ATM_HR, ATM_HM, ATM_HH)), sunE, amb, atmPhaseR(mu), atmPhaseM(mu), tau), col, smoothstep(0.0, 0.05, up));
    }
    float k = smoothstep(0.0, ${G.top.toFixed(4)}, dir.y), pm = atmPhaseM(dot(dir, sunDir));
    return col * mix(mix(${v3(G.low)}, ${v3(G.high)}, k), ${v3(G.sun)}, ${TOWARD_SUN}) + ${v3(G.add)} * (1.0 - k) + ${v3(G.glow)} * pm;
  }
`;

/**
 * WebGL draws what stands on the ground first, then the ground, then the sky (on the far plane, without gl_FragDepth): a card that
 * tests depth before it shades (reversed depth, gpu-device.js) then leaves out the ground behind houses and aircraft, half of
 * what it used to shade in a city, and the sky behind everything. The ground passes the depth test only where it is nearer
 * (groundPass), so a pixel at exactly the same depth stays with what stands there, as when the ground came first. All of
 * this needs every opaque part to write depth (city_trees.js prepareTreeMaterial). groundDepth: the log depth of a grazing triangle's edge can come out past 1, where the sky would take the pixel.
 */
export const GROUND_LAST = nearFirst(), GROUND_ORDER = GROUND_LAST ? 1000 : -1001, SKY_ORDER = GROUND_ORDER + 1;
export const groundRule = { on: GROUND_LAST };   // (environment.js: not on the node path, where the sky and the ground keep the old order)
export const groundPass = (m) => { if (groundRule.on) m.depthFunc = THREE.LessDepth; return m; };
export const groundDepth = (glsl) => glsl.replace('#include <logdepthbuf_fragment>', `#include <logdepthbuf_fragment>
  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    gl_FragDepth = min(gl_FragDepth, 0.9999998);
  #endif`);

/**
 * Far plane (m) for a camera h metres up: the flat ground has to reach the direction of the sky's horizon, sqrt(R h / 2) away, or
 * a band of sky shows below it. The usual 80 km do up to 2 km of height; at 12 km it takes 200.
 */
export const farPlane = (h, least = 80000, most = 320000) => Math.min(most, Math.max(least, 1.06 * Math.sqrt(ATMO.Rg * Math.max(h, 0) / 2)));

export function patchAerialPerspective(p) {
  Object.assign(aerialParams, { haze: 1, grade: null, curve: false, night: null, cover: null, rotating: false }, p);
  const S = p.sunDir, C = p.sunColor, Am = p.ambient;
  const G = p.grade;
  const C_ = THREE.ShaderChunk;
  // per vertex (the same values the fragments computed, moved where they are linear or constant): the camera → vertex
  // ray in world space (was a view → world rotation per fragment) and exp(-h0 / H) of the camera height for the three
  // scale heights (a per-camera constant; 3 of the ~12 exp / pow per fragment). Same picture, cheaper on every class.
  const H3 = `vec3(${[ATMO.HR, ATMO.HM, ATMO.HH].map((x) => x.toFixed(1)).join(',')})`;
  // The world is flat, the horizon of the sky is not (p.curve). u = 1 where the ground reaches the real horizon's direction; up to
  // there the ray over a round earth is up to twice as long (u -> 1: grazing), past it the ground would be out of sight:
  // it goes over into the horizon's haze. Heights + 30 m: nothing changes for a camera standing on the ground.
  // Per vertex: the ground's triangles are a few pixels wide. SF_FOG_PX: per fragment, for faces of many kilometres (the far ring)
  const BEND = p.curve ? /* glsl */`
  float sfBend(vec3 ray) {
    float s = sqrt(max(cameraPosition.y, 0.0) + 30.0) + sqrt(max(cameraPosition.y + ray.y, 0.0) + 30.0);
    float u = dot(ray, ray) * ${(2 / ATMO.Rg).toExponential(6)} / (s * s);
    return 2.0 / (1.0 + sqrt(max(1.0 - u, 0.0))) * (1.0 + 4.0 * max(u - 1.0, 0.0));
  }
  #ifndef SF_FOG_PX
    varying float vFogBend;
  #endif
` : '';
  C_.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
  varying vec3 vFogCamOD;
${BEND}#endif
`;
  C_.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = mvPosition.xyz * mat3(viewMatrix);
  vFogCamOD = exp(-max(cameraPosition.y, -5.0) / ${H3});
${p.curve ? `  #ifndef SF_FOG_PX
    vFogBend = sfBend(vFogRay);
  #endif
` : ''}#endif
`;
  C_.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  #define SF_AERIAL 1
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRay;
  varying vec3 vFogCamOD;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${atmoGLSL()}
  #ifdef FOG_EXP2
    #define SF_TIME 0.0
  #else
    #define SF_TIME fogFar
  #endif
  const vec3 SF_SUN_DIR = ${v3([S.x, S.y, S.z])};
  const vec3 SF_SUN_E = ${v3(C)};
  const vec3 SF_AMB = ${v3(Am)};
${AIR_GLSL}${BEND}
  vec3 sfAerial(vec3 col) {
    vec3 ray = vFogRay;
    float D = length(ray);
    if (D < 0.5) return col;
    vec3 dir = ray / D;
    float h0 = max(cameraPosition.y, -5.0);
    float h1 = max(h0 + ray.y, -5.0);
    float dy = dir.y;
    #ifdef FOG_EXP2
      float haze = fogDensity;
    #else
      float haze = fogNear;
    #endif
${p.rotating ? `    // In daytime World uses the spare night-glow channel for the
    // heading of the survey. Keep the forward haze in line with the disk.
    float sn = sin(fogColor.b), cs = cos(fogColor.b);
    vec3 sun = SF_SUN_DIR;
    sun.xz = mat2(cs, -sn, sn, cs) * sun.xz;
    float mu = dot(dir, sun);
` : '    float mu = dot(dir, SF_SUN_DIR);\n'}    float pm = atmPhaseM(mu);
    vec3 tau, air = sfAir(h0, h1, D, dy, haze, vFogCamOD, SF_SUN_E, SF_AMB, atmPhaseR(mu), pm, tau);
${p.curve ? `    #ifdef SF_FOG_PX
      tau *= sfBend(ray);
    #else
      tau *= vFogBend;
    #endif
` : ''}    vec3 T = exp(-tau);
    // inside the Golden Gate fog bank (fogColor.r = amount, fogColor.g = fog top above the camera in km)
    if (fogColor.r > 0.001) {
      float tExit = dir.y > 1e-3 ? fogColor.g * 1000.0 / dir.y : 1e9;
      float a = (1.0 - exp(-0.022 * min(D, tExit))) * fogColor.r;
      col = mix(col, SF_SUN_E * 0.06 + SF_AMB * 1.5, a);
    }
${p.night ? `    // (night: lit by the city, night_sky.js. Grey, and it grows with the square of its density: the ground halfway to the horizon stays
    // darker than the sky, at the horizon the two are one)
    float nw = 1.0 - T.g;
    air = (${v3(p.night.base)} + ${v3(p.night.glow)} * fogColor.b) * nw * nw / max(1.0 - T, vec3(1e-4));
` : ''}${G ? `    float w = 1.0 - T.g;
    air = air * (${v3(G.near)} + w * (${v3(G.low.map((x, k) => x - G.near[k]))} + ${TOWARD_SUN} * ${v3(G.sun.map((x, k) => x - G.low[k]))})) + w * (${v3(G.add)} + ${v3(G.glow)} * pm);
` : ''}${p.cover ? `    air = ${v3(p.cover)};   // (under a closed sky the haze is as bright as the cloud)
` : ''}    return col * T + (1.0 - T) * air;
  }
#endif
`;
  // applied in tonemapping_fragment (linear HDR, before tone mapping); fog_fragment is a fallback for custom shaders that
  // include the fog chunks but not tonemapping_fragment
  C_.fog_fragment = /* glsl */`
#if defined( USE_FOG ) && defined( SF_AERIAL ) && !defined( SF_AERIAL_DONE )
  gl_FragColor.rgb = sfAerial( gl_FragColor.rgb );
#endif
`;
  C_.tonemapping_fragment = /* glsl */`
#if defined( USE_FOG ) && defined( SF_AERIAL )
  gl_FragColor.rgb = sfAerial( gl_FragColor.rgb );
  #define SF_AERIAL_DONE 1
#endif
#if defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif
`;
}
