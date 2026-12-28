// W4 airports: emissive light points (runway/taxiway/approach lights, PAPI, flashers, beacons, floodlights).
// One instanced camera-facing quad per light, custom shader (log depth, tone mapping), additive blending.
// Directional lights fade outside their beam; PAPI units switch red/white with the viewer's elevation angle.
import * as THREE from 'three';
import { ATMO } from './environment-atmosphere.js';
import { NIGHTFX } from './night.js';

// type table (index = light type id from tools/geo/airports_build.py)
// [r, g, b (linear HDR), glow size m, day intensity, beam half-angle deg (0 = omni), kind]
// kind: -1 taxi (night only), 0 steady, 1 sequenced flasher, 2 PAPI, 3 wig-wag, 4 rotating beacon, 5 slow flash (obstruction)
const W = [1.0, 0.93, 0.78], Y = [1.0, 0.72, 0.18], R = [1.0, 0.07, 0.04], G = [0.12, 1.0, 0.38], B = [0.1, 0.22, 1.0];
export const LIGHT_TYPES = [
  [...W, 1.1, 0.18, 0, 0],      // 0 EDGE_W (omni)
  [...Y, 1.1, 0.2, 75, 0],      // 1 EDGE_Y (directional)
  [...W, 0.75, 0.12, 70, 0],    // 2 CL_W
  [...R, 0.75, 0.12, 70, 0],    // 3 CL_R
  [...W, 0.8, 0.12, 60, 0],     // 4 TDZ
  [...G, 1.1, 0.16, 70, 0],     // 5 THR_G
  [...R, 1.1, 0.16, 70, 0],     // 6 END_R
  [...W.map((v) => v * 0.8), 1.3, 0.45, 40, 0],     // 7 APP_W
  [...R, 1.3, 0.40, 40, 0],     // 8 APP_R
  [1.0, 1.0, 1.0, 3.2, 1.4, 45, 1],  // 9 SFL (sequenced flasher)
  [...W, 1.6, 0.9, 30, 2],      // 10 PAPI
  [...B.map((v) => v * 0.6), 0.5, 0.10, 0, 0],     // 11 TWY_B
  [...G.map((v) => v * 0.55), 0.45, 0.08, 0, 0],      // 12 TWY_G
  [...Y, 1.0, 0.9, 50, 3],      // 13 RGL (wig-wag)
  [...R, 1.4, 0.35, 0, 0],      // 14 OBS (steady red)
  [0.3, 1.0, 0.5, 4.0, 0.7, 0, 4],   // 15 BEACON
  [1.0, 0.82, 0.55, 5.5, 0.0, 0, 0], // 16 FLOOD
  [...R, 0.6, 0.2, 60, 0],      // 17 STOP
  [...Y, 0.7, 0.3, 0, 0],       // 18 HELI_Y
  [...G, 0.7, 0.3, 0, 0],       // 19 HELI_G
  [...R, 1.8, 0.8, 0, 5],       // 20 OBS_FL
  [...W, 1.1, 0.18, 75, 0],     // 21 EDGE_WD (directional white)
  // portable ones (portableLights below; put out at night only)
  [...W, 0.7, 0, 0, 0],         // 22 EDGE_P
  [...G, 0.7, 0, 75, 0],        // 23 THR_P
  [...R, 0.7, 0, 75, 0],        // 24 END_P
];

// Night model (docs/visual/gece.md "apt"): luminous intensity in the main beam (cd) per type, ICAO Annex 14 / FAA
// AC 150/5340-30 orders of magnitude at the lowest night brightness step most airports use (≈ 10-30 % of full power:
// full power is for daytime fog). What the eye sees of a point light is its illuminance E = cd / d²: the night sprite's
// pixel radius and brightness follow log10(E) (the X-Plane / FlightGear approach: a disc that shrinks to a 1 px dot,
// then only its alpha falls), instead of a fixed pixel floor that turns every far light into a 7 px blob.
export const LIGHT_CD = [
  3000, 3000, 900, 300, 900, 1500, 500, 3000, 900, 6000, 3000, 8, 30, 600, 32, 1500, 800, 250, 30, 30, 1500, 3000, 200, 150, 60,
];

const VS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 iPos;
attribute vec4 iCol;      // rgb, size
attribute vec4 iDir;      // dir xyz (unit, horizontal-ish), cos(beam)  (w <= -1: omni)
attribute vec4 iPar;      // kind, phase, papi angle (deg), day intensity
uniform float uTime, uDay, uPxScale, uMinPx, uGain, uFogDensity, uFarFade;
#ifdef APT_NIGHT
attribute float iCd;      // main-beam candela (night model)
#endif
#ifdef APT_REGION
uniform mat4 uRegionView;
#endif
uniform vec2 uViewport;
varying vec3 vCol; varying vec2 vQ;
void main() {
  // relative to the camera (the matrix is made in doubles): map coordinates of a far field leave a float 12 cm
  vec3 eye = (modelViewMatrix * vec4(iPos, 1.0)).xyz;
#ifdef APT_REGION
  // Beam headings and PAPI slopes belong to the airport survey. At the
  // opposite end of a route the flight grid can point behind the lights.
  // Use the local camera basis and keep both ends in camera-relative metres.
  vec3 toCam = -(mat3(uRegionView) * eye);
  float dist0 = max(length(toCam), 0.1);
  toCam /= dist0;
#else
  float dist0 = max(length(eye), 0.1);
  vec3 toCam = -(transpose(mat3(viewMatrix)) * eye) / dist0;
#endif
  // pull the sprite toward the camera by ~its world radius so the quad does not cut into the pavement
  float rw = max(iCol.w, uMinPx * 3.0 * dist0 / uPxScale);
#ifdef APT_NIGHT
  // (night: a few metres plus 0.4 % of the distance; 8 % put a light 400 m in front of a terminal at 5 km)
  vec4 mv = vec4(eye - eye / dist0 * min(rw + 2.0 + 0.004 * dist0, dist0 * 0.5), 1.0);
#else
  vec4 mv = vec4(eye - eye / dist0 * min(rw + 0.08 * dist0, dist0 * 0.5), 1.0);
#endif
  float dist = max(-mv.z, 0.1);
  float I = mix(1.0, iPar.w * 0.55, uDay);
  vec3 col = iCol.rgb;
  float kind = iPar.x;
  if (iDir.w > -1.0) {
    vec3 d = iDir.xyz;
#ifdef APT_NIGHT
    // (straight above the lamp the horizontal direction is undefined: treat it as on the beam axis, not NaN)
    float hl = length(toCam.xz);
    float c = hl > 1e-4 ? dot(vec3(toCam.x, 0.0, toCam.z) / hl, d) : 1.0;
#else
    float c = dot(normalize(vec3(toCam.x, 0.0, toCam.z)), d);
#endif
    I *= smoothstep(iDir.w - 0.15, iDir.w + 0.2, c);
    // vertical beam: most lights visible from 0..25 deg above
    I *= smoothstep(-0.05, 0.02, toCam.y) * (1.0 - smoothstep(0.55, 0.9, toCam.y) * 0.8);
  }
  if (kind > 0.5 && kind < 1.5) {            // sequenced flasher: 2 sweeps / s, 40 ms flash
    float t = fract(uTime * 2.0 - iPar.y * 0.5);
#ifdef APT_NIGHT
    // a ~110 ms flash with a short decay: 40 ms is about one frame at 30 fps (the rabbit skipped or stuttered)
    I *= t < 0.055 ? 3.0 : 3.0 * exp(-(t - 0.055) * 60.0);
#else
    I *= (t < 0.08 ? mix(6.0, 3.0, uDay) : 0.0);
#endif
  } else if (kind > 1.5 && kind < 2.5) {     // PAPI
    float el = degrees(asin(clamp(toCam.y, -1.0, 1.0)));
    float w = smoothstep(iPar.z - 0.06, iPar.z + 0.06, el);
    col = mix(vec3(1.0, 0.03, 0.02), vec3(1.0, 0.95, 0.85), w);
  } else if (kind > 2.5 && kind < 3.5) {     // wig-wag
    float activeHalf = step(0.5, fract(uTime * 0.8 + iPar.y));
#ifdef APT_NIGHT
    // Apply the dark half outside the logarithmic candela response, or
    // both lamps look continuously lit to a pilot waiting at the line.
    col *= mix(.027, 1., activeHalf);
#else
    I *= 0.08 + 1.1 * activeHalf;
#endif
  } else if (kind > 3.5 && kind < 4.5) {     // rotating beacon: green / white alternating, ~12 rpm, 2 beams
    float a = atan(toCam.x, toCam.z) / 6.2831853;
    float ph = fract(uTime * 0.2 + a);
    float beam = exp(-pow((ph - 0.25) * 18.0, 2.0)) + exp(-pow((ph - 0.75) * 18.0, 2.0));
    col = ph < 0.5 ? vec3(0.2, 1.0, 0.45) : vec3(1.0, 0.95, 0.9);
    I *= 0.15 + 3.0 * beam;
  } else if (kind > 4.5) {                   // obstruction flash 40/min
    I *= 0.05 + 1.2 * step(0.65, fract(uTime * 0.667 + iPar.y));
  }
  float natural = iCol.w * uPxScale / dist * mix(1.3, 0.5, uDay);
  float px;
#ifdef APT_NIGHT
  {
    // illuminance at the eye (lux) -> s = decades above a faint naked-eye point (1e-6 lx ≈ a 2nd-magnitude star)
    float E = iCd * I * exp(-uFogDensity * dist) / (dist0 * dist0);
    float s = log2(max(E, 1e-12) / 1e-6) * 0.30103;
    // radius: a 0.75 px dot at the threshold growing ~0.55 px per decade (uMinPx = 1.5 px at 900 px height), the lamp's
    // own glow size when that is larger (near); brightness: alpha ramp below the threshold, then slow growth
    // (an absolute floor of 0.9 px: uMinPx scales with the drawing-buffer height, 0.65 px on a 390 px phone canvas)
    px = max(max(uMinPx * (0.5 + 0.30 * clamp(s, 0.0, 6.0)), 1.2 + 0.2 * clamp(s, 0.0, 6.0)), natural * 0.6);   // (Fable: 1.2 px floor, slower growth: far rows no longer merge into a bar)
    px = min(px, uMinPx * 40.0);   // (near field: a floodlight 20 m away stays a glow, not a quarter of the screen)
    I = clamp(s * 0.8 + 0.6, 0.0, 1.0) * (0.55 + 0.18 * clamp(s, 0.0, 6.0));
    // The lens core occupies only a quarter of the glow. Keep it sampled
    // along the closest few taxi lights, even on a reduced drawing buffer.
    if (kind < -.5) {
      float nearLane = 1. - smoothstep(90., 380., dist0);
      float floorPx = max(3.6, 3.2*uMinPx);
      px = mix(px, clamp(px, floorPx, 2.*floorPx), nearLane);
      I *= 1. + .28*nearLane;
    }
    if (kind == 3.) px = min(px, max(7., 7.*uMinPx));
    I *= 1.0 - smoothstep(uFarFade * 0.7, uFarFade, dist);
  }
#else
  px = clamp(natural, uMinPx * mix(2.1, 1.6, uDay), uMinPx * mix(12.0, 5.0, uDay));
  I *= mix(0.35, 1.0, clamp(natural / uMinPx, 0.0, 1.0));
  I *= exp(-uFogDensity * dist) * (1.0 - smoothstep(uFarFade * 0.7, uFarFade, dist));
#endif
  vCol = col * I * uGain;
  vec2 corner = position.xy;
  vQ = corner;
  // lower half of the glow squashed (light sits on / spills onto the pavement instead of being cut by it)
  if (corner.y < 0.0) corner.y *= 0.35;
  gl_Position = projectionMatrix * mv;
  gl_Position.xy += corner * px / uViewport * 2.0 * gl_Position.w;
  if (I < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <logdepthbuf_vertex>
}`;

const FS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vCol; varying vec2 vQ;
void main() {
  float r2 = dot(vQ, vQ);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 18.0);
  float halo = exp(-r2 * 4.5) * 0.16;
  vec3 c = vCol * (core * 2.0 + halo);
  gl_FragColor = vec4(c, 1.0);
  #include <logdepthbuf_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Lamps for the runways that have none at night. Twelve runways of small fields are unlit in the published tables (closed after dark):
 * whoever starts there at night saw nothing at all. Battery lamps are what such a field puts out for a night flight: white along the
 * edges every 90 m, green at the threshold, red at the end, a fifteenth of a fixed runway light.
 * @returns {{x, z, type, heading}[]} metres from the airport's origin
 */
export function portableLights(meta, A, runways) {
  const [ox, oz] = meta.origin, P = A['lights.pos'], T = A['lights.type'], out = [];
  for (const { ends, width } of runways?.airports?.find((a) => a.icao === meta.icao)?.runways || []) {
    const [p, q] = ends, L = Math.hypot(q.x - p.x, q.z - p.z), ux = (q.x - p.x) / L, uz = (q.z - p.z) / L, half = width / 2;
    if (!(L > 0)) continue;
    let lit = false;
    for (let i = 0; T && i < T.length && !lit; i++) {
      if (T[i] !== 0 && T[i] !== 1 && T[i] !== 21) continue;
      const x = P[3 * i] + ox - p.x, z = P[3 * i + 1] + oz - p.z, along = x * ux + z * uz;
      lit = along > -80 && along < L + 80 && Math.abs(x * uz - z * ux) < half + 8;
    }
    if (lit) continue;
    const at = (s, off, type, heading = -1) => out.push({ x: p.x + ux * s - uz * off - ox, z: p.z + uz * s + ux * off - oz, type, heading });
    const n = Math.max(2, Math.round(L / 90)), there = (Math.atan2(ux, -uz) * 180 / Math.PI + 360) % 360, back = (there + 180) % 360;
    for (let k = 0; k <= n; k++) for (const side of [-1, 1]) at(L * k / n, side * (half + 1), 22);
    for (let k = 0; k < 6; k++) for (const [s, out_, in_] of [[-1, back, there], [L + 1, there, back]]) {   // (green for who comes in over this end, red for who rolls towards it)
      at(s, (k / 5 - 0.5) * width, 23, out_); at(s - Math.sign(s) * 0.5, (k / 5 - 0.5) * width, 24, in_);
    }
  }
  return out;
}

/** Create the light sprites of one airport. A = arrays from <icao>.bin. */
export function buildLights(meta, A, ctx) {
  const { terrain } = ctx;
  const [ox, oz] = meta.origin;
  let P = A['lights.pos'], T = A['lights.type'], H = A['lights.hdg'], PR = A['lights.param'], M = A['lights.mode'];
  const own = ctx.nightK > 0 ? portableLights(meta, A, ctx.runways) : [];
  if (own.length) {
    const more = (a, C, f) => { const b = new C((a ? a.length : 0) + f.length); if (a) b.set(a); b.set(f, b.length - f.length); return b; };
    P = more(P, Float32Array, own.flatMap((l) => [l.x, l.z, 0.3])); T = more(T, Uint8Array, own.map((l) => l.type)); H = more(H, Float32Array, own.map((l) => l.heading));
    PR = more(PR, Float32Array, own.map(() => 0)); M = more(M, Uint8Array, own.map(() => 0));
  }
  if (!P) return null;
  const n = T.length;
  const iPos = new Float32Array(n * 3), iCol = new Float32Array(n * 4), iDir = new Float32Array(n * 4), iPar = new Float32Array(n * 4);
  // the night candela model (docs/visual/gece.md "apt"): night pages, WebGL only (the node backends port 'apt-lights')
  const night = ctx.nightK > 0 && NIGHTFX.apt && !(ctx.renderer && ctx.renderer.isWebGPURenderer);
  const iCd = night ? new Float32Array(n) : null;
  for (let i = 0; i < n; i++) {
    const x = P[3 * i], zz = P[3 * i + 1], h = P[3 * i + 2];
    const g = terrain.getHeight(x + ox, zz + oz);
    const water = terrain.isWater && terrain.isWater(x + ox, zz + oz);
    const mode = M[i];
    const y = mode === 0 ? g + h : mode === 1 ? h : Math.max(h, (water ? 0 : g) + 0.1);
    iPos[3 * i] = x; iPos[3 * i + 1] = y; iPos[3 * i + 2] = zz;
    const t = LIGHT_TYPES[T[i]] || LIGHT_TYPES[0];
    iCol.set([t[0], t[1], t[2], t[3]], 4 * i);
    const hd = H[i];
    if (hd >= 0 && t[5] > 0) {
      const r = hd * Math.PI / 180;
      iDir.set([Math.sin(r), 0, -Math.cos(r), Math.cos(t[5] * Math.PI / 180)], 4 * i);
    } else iDir.set([0, 0, 0, -2], 4 * i);
    const kind = night && (T[i] === 11 || T[i] === 12) ? -1 : t[6];
    iPar.set([kind, PR[i], PR[i], t[4]], 4 * i);
    if (iCd) iCd[i] = LIGHT_CD[T[i]] ?? LIGHT_CD[0];
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
  geo.setAttribute('iCol', new THREE.InstancedBufferAttribute(iCol, 4));
  geo.setAttribute('iDir', new THREE.InstancedBufferAttribute(iDir, 4));
  geo.setAttribute('iPar', new THREE.InstancedBufferAttribute(iPar, 4));
  if (iCd) geo.setAttribute('iCd', new THREE.InstancedBufferAttribute(iCd, 1));
  geo.instanceCount = n;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), (meta.radius || 3000) + 1500);
  const mat = new THREE.ShaderMaterial({
    name: 'apt-lights',
    vertexShader: VS, fragmentShader: FS,
    uniforms: {
      uTime: { value: 0 }, uDay: { value: 1 }, uPxScale: { value: 800 }, uMinPx: { value: 1.6 }, uGain: { value: 1 },
      uViewport: { value: new THREE.Vector2(1440, 900) }, uFogDensity: { value: 0 }, uFarFade: { value: 30000 },
    },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: true,
  });
  if (night) { mat.defines = { APT_NIGHT: 1 }; mat.customProgramCacheKey = () => 'apt-lights-night'; }
  if (ctx.regionView && !ctx.renderer?.isWebGPURenderer) {
    mat.defines.APT_REGION = 1;
    mat.uniforms.uRegionView = ctx.regionView;
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `apt-lights-${meta.icao}`;
  const hs = new Float32Array(n), ms = new Uint8Array(n);
  for (let i = 0; i < n; i++) { hs[i] = P[3 * i + 2]; ms[i] = M[i]; }
  mesh.userData.heights = hs;
  mesh.userData.elevation = n ? iPos[1] : 0;   // (above the sea; heights: above the ground)
  mesh.userData.modes = ms;
  mesh.position.set(ox, 0, oz);
  mesh.renderOrder = 10;
  mesh.frustumCulled = true;
  return mesh;
}

/** How fast the air dims a lamp (per metre): about 70 km of visibility, whatever scene.fog says (its meaning differs between the environments).
 *  Under a mission's closed sky (`air.cover`) it is the mission's own haze at the field's height, `y`: 3 / visibility (Koschmieder), 1.4 times
 *  what the ground gets. The flashers and the approach lights are the strongest lamps, so they come through first, then the edges, then the runway. */
export const CLEAR_AIR = 4.5e-5;
export const lightAir = (air, y = 0) => (air?.cover ? Math.max(CLEAR_AIR, 1.4 * air.haze * ATMO.betaHe * Math.exp(-y / ATMO.HH)) : CLEAR_AIR);

const _v2 = new THREE.Vector2();
/** Per-frame uniforms shared by every light mesh. */
export function updateLights(meshes, { time, day, camera, renderer, air = null }) {
  if (!meshes.length) return;
  renderer.getDrawingBufferSize(_v2);
  const pxScale = _v2.y * (camera.zoom || 1) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  for (const m of meshes) {
    const u = m.material.uniforms;
    u.uTime.value = time;
    u.uDay.value = day;
    u.uPxScale.value = pxScale;
    u.uMinPx.value = 1.5 * _v2.y / 900;
    u.uViewport.value.copy(_v2);
    u.uFogDensity.value = lightAir(air, m.userData.elevation);
  }
}
