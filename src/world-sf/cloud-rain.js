// Rain (?hava=yagmur|firtina; docs/visual/hava.md): where it falls as a map around the camera, made from the same seeded list as the clouds
// (cloud-field.js rainAt), and the grey veils one sees of it from afar. The veil is worked out on a quarter of the frame's width and height, each
// of 4 x 4 rays with its steps shifted a sixteenth, and then averaged over them: no stripes. It has no edges of its own; where a ridge cuts it the
// triangle lays it in two parts, what falls in front of the ridge and what falls behind it. What happens close to the eye is in rain-near.js,
// what is wet in cloud-ground.js.
import * as THREE from 'three';
import { RAY_GLSL, MEET_GLSL } from './cloud-march.js';
import { LOG_DEPTH_GLSL } from './cloud-stage.js';
import { cloudAirGLSL, TO_SCREEN_GLSL } from './cloud-air.js';
import { ATMO } from './environment-atmosphere.js';
import { FLOOR } from './cloud-volume.js';
import { STORM_GLSL } from './cloud-storm.js';
import { MAP, HIGH, RAIN_MAP_GLSL } from './cloud-rain-map.js';

const VEIL = /* glsl */`
precision highp float; precision highp int; precision highp sampler3D;
layout(location = 0) out vec4 outLight; layout(location = 1) out vec4 outDepth;
uniform vec4 uSize; uniform float uTopOf, uOwn, uFar, uDense; uniform bool uDepth; uniform sampler2D tDepth, tSky, tShade; uniform highp sampler3D tFine;
uniform vec4 uShadeAt; uniform vec3 uShadeSun, uKeyDir, uKeyLow; uniform vec4 uRainLight; uniform vec3 uTint; uniform float uRainFlash, uStrands;   // sky, ground, sun, bow
${RAIN_MAP_GLSL}
${RAY_GLSL}
${MEET_GLSL}
${STORM_GLSL}
const float R2 = ${(2 * ATMO.Rg).toExponential(6)};
float shadeAt(vec3 p) { vec2 uv = (p.xz + uShadeSun.xz / max(uShadeSun.y, 0.08) * (${FLOOR.toFixed(1)} - p.y) - uShadeAt.xy) * uShadeAt.z; return mix(1.0, textureLod(tShade, uv, 0.0).r, uShadeAt.w); }
/** The rainbow: each colour turned back at its own angle round the point opposite the sun; the second one outside it, the other way about. */
vec3 bow(float mu) {
  float a = degrees(acos(clamp(-mu, -1.0, 1.0)));
  vec3 one = exp(-pow((a - vec3(42.2, 41.4, 40.5)) / 0.62, vec3(2.0))), two = exp(-pow((a - vec3(50.4, 51.6, 53.2)) / 1.0, vec3(2.0)));
  return one + two * 0.22 + 0.10 * (1.0 - smoothstep(38.0, 41.5, a));   // (inside the bow the rain is brighter)
}
void main() {
  outLight = vec4(0.0); outDepth = vec4(0.0, 1e6, 0.0, 0.0);
  vec2 ndc = gl_FragCoord.xy * uSize.zw * 2.0 - 1.0; vec3 ray = rayOf(ndc); float len = length(ray); vec3 dir = ray / len;
  float a = (1.0 - dir.y * dir.y) / R2, y = uCam.y, t0 = 0.0, end = 62000.0;
  vec2 lo = meet(a, dir.y, y), hi = meet(a, dir.y, y - uTopOf);
  if (y > uTopOf) { if (hi.y <= 0.0 || hi.x < 0.0) return; t0 = hi.x; end = min(end, hi.y); } else if (hi.y > 0.0) end = min(end, hi.y);
  if (lo.x > 0.0) end = min(end, lo.x);
  if (uDepth) { ivec2 px = ivec2((ndc * 0.5 + 0.5) * vec2(textureSize(tDepth, 0))); float w = exp2(texelFetch(tDepth, px, 0).r * log2(uFar + 1.0)) - 1.0; if (w > uOwn && w < uFar * 0.98) end = min(end, w * len); }
  outDepth.y = end / len;
  if (t0 >= end) return;
  vec3 sky = texelFetch(tSky, ivec2(0, 0), 0).rgb, ground = texelFetch(tSky, ivec2(1, 0), 0).rgb, L = vec3(0.0);
  sky = mix(sky, vec3(dot(sky, vec3(0.25, 0.5, 0.25))) * vec3(0.97, 1.0, 1.03), 0.75);   // (under the clouds there is no blue)
  float mu = dot(dir, uKeyDir), T = 1.0, tsum = 0.0, wsum = 0.0, was = 0.0; const float N = 44.0;
  ivec2 q = ivec2(gl_FragCoord.xy) & 3; float shift = (float(((q.x ^ q.y) & 1) * 8 + (q.y & 1) * 4 + (((q.x ^ q.y) >> 1) & 1) * 2 + ((q.y >> 1) & 1)) + 0.5) / 16.0;
  float forward = 0.10 + 0.34 * pow(max(mu, 0.0), 12.0) + 0.05 * pow(max(mu, 0.0), 2.0); vec3 rainbow = bow(mu) * uRainLight.w;
  for (float i = 0.0; i < N; i++) {
    float f = (i + 1.0) / N, at = f * mix(0.12, 1.0, f), ds = (at - was) * (end - t0), t = t0 + mix(was, at, shift) * (end - t0); was = at;   // (short steps near the eye, long ones far away, each reading the map as coarse as it is long)
    vec3 p = uCam + dir * t; p.y += a * t * t;
    float lod = max(0.0, log2(ds * 0.5 / ${(MAP.size / MAP.n).toFixed(1)}));
    vec2 at0 = p.xz; vec3 m = rainMap(at0, lod); float land = m.z; at0 = rainFrom(p, m); m = rainMap(at0, lod); m.z = land;
    if (!uDepth && p.y < m.z - 160.0) break;   // (the ground, as the map knows it)
    if (m.x < 0.004) continue;
    float up = clamp(p.y / max(m.y, 1.0), 0.0, 1.0), wide = t * uSize.w * 1.2;   // (wide: what one ray sees of the place, m)
    float n = textureLod(tFine, vec3(at0.x, p.y * 0.06, at0.y) / 6400.0, max(0.0, log2(wide / 50.0))).a * 0.6 + textureLod(tFine, vec3(at0.x, p.y * 0.08, at0.y) / 1900.0 + 0.4, max(0.0, log2(wide / 15.0))).a * 0.4;
    float strand = smoothstep(0.34, 0.68, n), core = smoothstep(0.02, 0.75, m.x * mix(0.55, 1.45, strand));
    // it begins inside the cloud and thickens on the way out of it; what is light dries up on its way down, only the heart of a shaft reaches the ground undiminished
    float begin = 1.0 - smoothstep(m.y - 650.0, m.y + 260.0, p.y + (n - 0.5) * 900.0 * uStrands), dry = mix(mix(0.12, 1.0, up * up), 1.0, smoothstep(0.35, 0.95, core));
    float k = uDense * core * m.x * begin * dry * mix(1.0, strand * 1.7 + 0.10, uStrands);
    float A = 1.0 - exp(-k * ds), w = T * A, s = shadeAt(p), deep = mix(1.0, 0.62, core) * mix(0.85, 1.0, up);
    s = smoothstep(0.40, 0.95, s);   // (the light a thick cloud lets through is in the sky's share already)
    L += w * ((sky * uRainLight.x + ground * uRainLight.y) * deep * uTint + uKeyLow * s * uRainLight.z * (forward + rainbow) + stormLight(p, 0.8e6) * uRainFlash); tsum += t * w; wsum += w; T *= 1.0 - A;
    if (T < 0.02) break;
  }
  if (wsum <= 0.0) return;
  outLight = vec4(L, 1.0 - T); outDepth.x = (t0 + 0.3 * (tsum / wsum - t0)) / len; outDepth.z = tsum / wsum / len;   // (x: nearer than its middle, so that a hill inside the shaft stands behind some of it; z: its middle, for the haze in front of it)
}`;

/** The mean of the 4 x 4 rays around a place, of those that end at the same ground. */
const SMOOTH = /* glsl */`
precision highp float; layout(location = 0) out vec4 outLight; layout(location = 1) out vec4 outDepth; uniform sampler2D tNow, tNowDepth;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), top = textureSize(tNow, 0) - 1; float end = texelFetch(tNowDepth, c, 0).g, sum = 0.0, fs = 0.0; vec2 f = vec2(0.0); vec4 l = vec4(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    ivec2 i = clamp(c + ivec2(x, y), ivec2(0), top); vec4 d = texelFetch(tNowDepth, i, 0), s = texelFetch(tNow, i, 0);
    float e = (d.g - end) / (0.12 * end + 150.0), w = (abs(x) == 2 ? 0.5 : 1.0) * (abs(y) == 2 ? 0.5 : 1.0) * exp(-e * e);   // (5 x 5 with halved edges: each of the sixteen shifts counts the same)
    l += s * w; sum += w; f += d.rb * s.a * w; fs += s.a * w;
  }
  outLight = l / sum; f = fs > 0.0 ? f / fs : vec2(0.0); outDepth = vec4(f.x, end, f.y, 1.0);
}`;

/** Two triangles over the frame, the far part first. Where the four rays around a pixel end at different grounds (a ridge), the rain behind the nearer one is laid only on what lies behind it. */
function createRainComposite(view, air, night) {
  return new THREE.ShaderMaterial({
    name: 'cloud-rain-composite', transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uFar: { value: 1 }, uOwn: { value: 50 }, uInvProj: view.uInvProj, uCamRot: view.uCamRot, tLight: { value: null }, tFront: { value: null }, uScreen: { value: new THREE.Vector4() } },
    vertexShader: /* glsl */`uniform mat4 uInvProj; uniform mat3 uCamRot; varying vec3 vRay; flat varying float vFar;
      void main() { vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0); vRay = uCamRot * (v.xyz / -v.z); vFar = position.z; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D tLight, tFront; uniform float uOwn; uniform vec4 uScreen; varying vec3 vRay; flat varying float vFar;
      ${LOG_DEPTH_GLSL}
      ${cloudAirGLSL(night)}
      ${TO_SCREEN_GLSL}
      void main() {
        ivec2 size = textureSize(tLight, 0), top = size - 1; vec2 q = gl_FragCoord.xy * uScreen.zw * vec2(size) - 0.5, f = fract(q); ivec2 b = ivec2(floor(q));
        vec4 c[4]; vec3 d[4]; float lo = 1e9, hi = 0.0;
        for (int i = 0; i < 4; i++) { ivec2 at = clamp(b + ivec2(i & 1, i >> 1), ivec2(0), top); c[i] = texelFetch(tLight, at, 0); d[i] = texelFetch(tFront, at, 0).rgb; lo = min(lo, d[i].y); hi = max(hi, d[i].y); }
        bool cut = hi > lo * 1.2 + 200.0; if (vFar > 0.5 && !cut) discard;
        float mid = cut ? sqrt(lo * hi) : 1e9, wn = 0.0, wf = 0.0; vec2 zn = vec2(0.0), zf = zn; vec4 n = vec4(0.0), r = vec4(0.0);
        for (int i = 0; i < 4; i++) { float w = ((i & 1) == 1 ? f.x : 1.0 - f.x) * (i > 1 ? f.y : 1.0 - f.y) + 1e-3; if (d[i].y < mid) { n += c[i] * w; zn += d[i].xz * w; wn += w; } else { r += c[i] * w; zf += d[i].xz * w; wf += w; } }
        n /= wn; vec2 z = zn / wn;   // where it begins, where its middle is
        if (vFar > 0.5) { r /= wf; float through = max(1.0 - n.a, 1e-3); n = vec4(max(r.rgb - n.rgb, vec3(0.0)), max(r.a - n.a, 0.0)) / through; z = max(zf / wf, vec2(lo * 1.08 + 60.0)); }
        if (n.a < 0.003) discard;
        gl_FragDepth = metresToDepth(max(z.x, uOwn));
        vec3 col = n.rgb / n.a;
        gl_FragColor = vec4(toScreen(mix(col, cloudAir(col, vRay * z.y), ${air.toFixed(2)})) * n.a, n.a);
      }`,
  });
}
/** The two triangles: z = 1 the far part. */
export function rainTriangles() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1, -1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g;
}

/** The map as a shader reads it: dry, until createCloudRain has filled it in. */
export const rainUniforms = () => ({ tRain: { value: null }, uRainAt: { value: new THREE.Vector4(0, 0, 1 / MAP.size, 0) }, uRainWind: { value: new THREE.Vector2() } });

/**
 * @param {{stage, field, march, volume, noise, env, terrain: ({getHeight: (x: number, z: number) => number}|null), closed?: number}} o  closed: how much of the sky sheets of cloud cover
 * One object for the whole of the rain: `mesh` for the stage, update(cam, all) once a frame before the clouds, render(cam, …) after them.
 */
export function createCloudRain({ stage, field, march, volume, noise, env, terrain, storm, closed = 0, map = rainUniforms() }) {
  const { n, size, snap } = MAP, bytes = [0, 1].map(() => new Uint8Array(n * n * 4)), night = env.night > 0;
  const textures = bytes.map((b) => { const t = new THREE.DataTexture(b, n, n, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; });
  map.tRain.value = textures[0]; map.uRainWind.value.set(field.wind.x, field.wind.z);
  let front = 0, at = null, goal = null, row = 0, wet = 0, count = 0;
  const step = size / n;
  /** The map again, some rows a frame, when the camera has moved on. */
  function follow(cam, rows) {
    const x0 = Math.round(cam.x / snap) * snap - size / 2, z0 = Math.round(cam.z / snap) * snap - size / 2;
    if (!goal) { if (at && at.x0 === x0 && at.z0 === z0) return; goal = { x0, z0, shafts: field.shafts(x0, z0, x0 + size, z0 + size) }; row = 0; count = 0; }
    const out = bytes[1 - front];
    for (const end = Math.min(n, row + rows); row < end; row++) {
      const z = goal.z0 + (row + 0.5) * step, near = goal.shafts.filter((s) => Math.abs(s.z - z) < s.r);
      for (let i = 0; i < n; i++) {
        const x = goal.x0 + (i + 0.5) * step, r = field.rainAt(x, z, near), k = (row * n + i) * 4;
        if (r.rate > 0.02) count++;
        out[k] = Math.round(r.rate * 255); out[k + 1] = Math.round((r.base || 1700) / HIGH * 255); out[k + 2] = terrain ? Math.max(0, Math.min(255, Math.round(terrain.getHeight(x, z) / HIGH * 255))) : 0; out[k + 3] = 255;
      }
    }
    if (row < n) return;
    front = 1 - front; at = goal; goal = null; wet = count;
    textures[front].needsUpdate = true; map.tRain.value = textures[front]; map.uRainAt.value.set(at.x0, at.z0, 1 / size, 1);
  }

  const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true;
  const { view } = march, low = env.keyAt(1200);
  const veil = new THREE.RawShaderMaterial({
    name: 'cloud-rain', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: VEIL,
    uniforms: { ...view, ...map, ...storm, uSize: { value: new THREE.Vector4() }, uTopOf: { value: 2600 }, uOwn: { value: 50 }, uFar: { value: 1 }, uDense: { value: 0.00075 + 0.00015 * (1 - closed) }, uStrands: { value: 0.75 + 0.2 * (1 - closed) }, uDepth: { value: false }, tDepth: { value: null }, tSky: { value: march.sky.texture },
      tShade: { value: null }, uShadeAt: { value: volume.shade.at }, uShadeSun: { value: volume.shade.sun }, tFine: { value: noise.fine }, uKeyDir: { value: env.lightDirection }, uKeyLow: { value: low },
      uRainFlash: { value: night ? 0.42 : 0.8 }, uTint: { value: new THREE.Vector3(0.93, 1.0, 1.10).lerp(night ? new THREE.Vector3(0.98, 1.0, 1.04) : new THREE.Vector3(0.84, 1.0, 1.22), 1 - closed) }, uRainLight: { value: new THREE.Vector4(0.78 - 0.16 * (1 - closed), 0.74 - 0.14 * (1 - closed), 0.5, night ? 0 : 0.16) } },
  });
  const smooth = new THREE.RawShaderMaterial({ name: 'cloud-rain-smooth', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: veil.vertexShader, fragmentShader: SMOOTH, uniforms: { tNow: { value: null }, tNowDepth: { value: null } } });
  const composite = createRainComposite(view, 0.85 - 0.6 * closed, night); composite.uniforms.tLight.value = composite.uniforms.tFront.value = none;
  const make = (w, h) => {
    const t = new THREE.WebGLRenderTarget(w, h, { count: 2, depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    t.textures[1].type = THREE.FloatType; return t;
  };
  let target = null, calm = null;
  const api = {
    map, veil, composite, enabled: true,
    get wet() { return wet; },
    /** Before the frame. all: the whole map at once (a start, a jump). */
    update(cam, all) { if (field.rains) { follow(cam, all ? n : 3); if (at) map.uRainAt.value.w = 1; } return field.rains && wet > 0 && api.enabled; },
    render(camera, { depth, own }) {
      const w = Math.ceil(stage.width / 4), h = Math.ceil(stage.height / 4);
      if (!target || target.width !== w || target.height !== h) {
        api.release(); target = make(w, h); calm = make(w, h);
      }
      const u = veil.uniforms, c = composite.uniforms;
      u.uSize.value.set(w, h, 1 / w, 1 / h); u.uOwn.value = own; u.uFar.value = camera.far; u.uDepth.value = !!depth; u.tDepth.value = depth; u.tShade.value = volume.shade.texture; u.uShadeAt.value = volume.shade.at;
      stage.pass(veil, target);
      smooth.uniforms.tNow.value = target.textures[0]; smooth.uniforms.tNowDepth.value = target.textures[1]; stage.pass(smooth, calm);
      c.tLight.value = calm.textures[0]; c.tFront.value = calm.textures[1]; c.uFar.value = camera.far; c.uOwn.value = own; c.uScreen.value.set(stage.width, stage.height, 1 / stage.width, 1 / stage.height);
    },
    /** While the clouds are off nothing is wet; update() wets it again. */
    dry() { map.uRainAt.value.w = 0; },
    /** Nothing falls: the triangle, if it is drawn at all, shows nothing. */
    clear() { composite.uniforms.tLight.value = composite.uniforms.tFront.value = none; },
    release() { for (const t of [target, calm]) if (t) t.dispose(); target = calm = null; api.clear(); },
    dispose() { for (const t of [...textures, none]) t.dispose(); api.release(); veil.dispose(); smooth.dispose(); composite.dispose(); },
  };
  return api;
}
