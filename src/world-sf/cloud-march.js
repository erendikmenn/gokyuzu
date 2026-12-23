// The clouds' picture: a march along every ray through the volumes (cloud-volume.js) at a quarter of the pixels, a history that puts the
// quarters together over the frames, and the composite the stage draws. docs/visual/hava.md has the reasons for the numbers.
import * as THREE from 'three';
import { ATMO, atmoGLSL, SKY_LUT_SAMPLE, AIR_GLSL, dayAirGLSL, aerialParams } from './environment-atmosphere.js';
import { VOLUME_GLSL, FLOOR, SLICES, STEP_UP } from './cloud-volume.js';
import { LOG_DEPTH_GLSL } from './cloud-stage.js';
import { cloudAirGLSL, TO_SCREEN_GLSL } from './cloud-air.js';
import { STORM_GLSL } from './cloud-storm.js';

const SCREEN = 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const raw = (name, uniforms, fragmentShader, o = {}) => new THREE.RawShaderMaterial({ name, glslVersion: THREE.GLSL3, uniforms, vertexShader: SCREEN, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...o });

/** GLSL: density(p, body, footprint) of the visible cloud, and how it catches light. p = (x, altitude, z). */
const SHAPE_GLSL = /* glsl */`
uniform highp sampler3D tLobes, tFine; uniform vec2 uWind;
uniform vec4 uLobes;   // m: how deep lobes of about 900, 450, 225 m and the fine ones cut
uniform vec4 uThick;   // 1 / m in a lobe's middle, 1 / m in torn ice, m until a hard edge is full, the same for torn ice
/**
 * Distance to the cloud's visible skin (m, < 0 inside), from the distance to its body. Lobes only ever cut into the body, so outside it
 * the body's own distance is safe to step by. fp: metres one pixel covers there; finer lobes are left out. crease: 0 on a lobe .. 1 between two.
 */
float skin(vec3 p, vec4 m, float fp, out float crease, out float fibre, out float soft) {
  float lod = log2(max(fp, 0.01)) + 0.4, s = max(m.w, 0.2), torn = m.z;
  // no two parts of a cloud alike: a slow noise bends the lobes' pattern and says where the large ones rule and where the small ones do
  vec4 w = textureLod(tLobes, vec3(p.x, p.y * 1.4, p.z) / 13700.0, lod - 6.7);
  vec3 q = p + vec3(0.0, 0.0, p.y * 0.21) + (w.arg - 0.5) * vec3(900.0, 380.0, 340.0);
  vec4 a = textureLod(tLobes, q / 3650.0, lod - 4.8);
  float much = smoothstep(0.36, 0.66, w.a);
  vec3 r = a.rgb * a.rgb;
  float big = uLobes.x * s * r.r * mix(0.9, 2.3, much) + uLobes.y * s * r.g * mix(2.1, 0.9, much) + uLobes.z * mix(s, 1.0, 0.4) * r.b * mix(2.2, 0.8, much);
  vec3 along = vec3(dot(p.xz, uWind) * 0.17, p.y * 1.3, dot(p.xz, vec2(-uWind.y, uWind.x)));   // ice is drawn out along the wind
  fibre = 1.0;
  if (torn > 0.02) {
    float i = textureLod(tLobes, along / 5200.0, lod - 5.3).a, j = textureLod(tLobes, along / 1730.0 + 0.37, lod - 3.7).a;
    float wide = textureLod(tLobes, vec3(along.x * 1.6, p.y * 0.2, along.z) / 17000.0 + 0.13, lod - 7.0).a;   // (tears some kilometres wide: no rim is a clean curve)
    big = mix(big, uLobes.x * (0.5 * a.a + 1.8 * i + 2.0 * (1.0 - j) + 4.8 * torn * smoothstep(0.60, 0.30, wide) + 2.0 * torn * w.r * w.r), smoothstep(0.05, 0.62, torn)); fibre = mix(1.0, smoothstep(0.30, 0.70, i * 0.45 + j * 0.55), min(torn * 1.3, 0.95));
  }
  float d = m.x + big;
  crease = r.g * 0.45 + r.b * 0.55;
  soft = smoothstep(0.46, 0.72, 1.0 - w.a) * 0.8;   // where a cloud is dying its edge frays; where it grows it is hard
  if (d < 90.0 && fp < 60.0) {
    vec4 b = textureLod(tFine, (q + (a.gba - 0.5) * 60.0) / 470.0, lod - 1.9); vec3 f = b.rgb * b.rgb;
    vec2 keep = clamp(vec2(60.0 - fp, 26.0 - fp) / vec2(40.0, 18.0), 0.0, 1.0);
    d += uLobes.w * (1.0 - torn) * (1.5 * f.r * keep.x + 0.75 * f.g * keep.y);
    if (torn > 0.02) { float k = smoothstep(0.30, 0.62, textureLod(tFine, along / 610.0, lod - 2.2).a); fibre *= mix(1.0, k, torn * 0.7 * keep.x); d += 150.0 * torn * (1.0 - k) * keep.x; }
    crease = mix(crease, f.r, 0.35 * keep.x);
    float in_ = smoothstep(60.0, 220.0, -d) * keep.x; fibre *= mix(1.0, 0.10 + 1.7 * f.g * f.g, in_);   // deep inside thicker and thinner fog, so that one sees the cloud go by
    if (fp < 7.0) { vec4 c = textureLod(tFine, (q + (b.rgb - 0.5) * 9.0) / 97.0, lod + 0.4); d += uLobes.w * 0.2 * (c.r * c.r * 1.4 + c.g * 0.5 - 0.3) * clamp((7.0 - fp) / 4.0, 0.0, 1.0); crease = mix(crease, clamp(1.2 * (c.g * 0.6 + b.g * 0.7) - 0.32, 0.0, 1.0), 0.8 * in_ * clamp((7.0 - fp) / 4.0, 0.0, 1.0)); }
  }
  return d;
}
float dense(float torn) { return uThick.x * pow(uThick.y / uThick.x, torn); }
/** The same from the body alone, without lobes: for the long steps towards the light. */
float body(vec4 m) { return (1.0 - smoothstep(-230.0, -40.0, m.x + (uLobes.x + uLobes.y) * 0.5 * m.w)) * dense(m.z); }
float thickness(float d, vec4 m, float fp, float soft) { float w = mix(uThick.z * (0.45 + 1.7 * soft), uThick.w, m.z * (0.4 + 0.6 * m.z)) + fp * 1.2; return smoothstep(0.0, 1.0, -d / w) * dense(m.z); }
`;

export const RAY_GLSL = /* glsl */`
uniform mat4 uInvProj; uniform mat3 uCamRot; uniform vec3 uCam;
vec3 rayOf(vec2 ndc) { vec4 v = uInvProj * vec4(ndc, 1.0, 1.0); return uCamRot * (v.xyz / -v.z); }   // length 1 along the view axis
`;

export const MEET_GLSL = /* glsl */`
/** Where a ray meets the height H over a round earth (a t^2 + b t + y = H): both t, or -1. */
vec2 meet(float a, float b, float c) {
  float disc = b * b - 4.0 * a * c; if (disc < 0.0) return vec2(-1.0);
  float s = sqrt(disc), q = -0.5 * (b + (b < 0.0 ? -s : s)); vec2 t = vec2(q / max(a, 1e-12), c / (abs(q) < 1e-9 ? 1e-9 : q)); return t.x < t.y ? t : t.yx;
}
`;

const MARCH = /* glsl */`
precision highp float; precision highp int;
layout(location = 0) out vec4 outLight; layout(location = 1) out vec4 outDepth;
uniform vec4 uSize;        // this picture's size, 1 / size
uniform vec2 uJitter;      // in its pixels, -0.5 .. 0.5
uniform float uFrame, uPixel, uOwn, uReach, uFar, uTop; uniform bool uDepth; uniform sampler2D tDepth, tSky;
uniform vec3 uKeyDir; uniform vec3 uKey[8];   // the sun's (or the moon's) light at 0, 2, .. 14 km
#ifdef NIGHT
uniform vec3 uGlowC[3];   // the cities that light the air most: x, z, weight (night_sky.js)
/** The light of the streets on the undersides of the clouds over them: warm there, and gone some kilometres on (a cloud at the horizon takes the haze's colour). */
vec3 cities(vec3 p) { float g = 0.0; for (int i = 0; i < 3; i++) { vec2 d = p.xz - uGlowC[i].xy; g += uGlowC[i].z * (0.85 * exp(-dot(d, d) / 1.3e8) + 0.15 * exp(-length(d) / 15000.0)); } return vec3(0.092, 0.068, 0.053) * g * exp(-max(p.y - 1500.0, 0.0) / 2400.0); }
#endif
uniform vec3 uCirrus;   // altitude (m), optical depth straight up, how much of the sky
uniform vec4 uPhase, uGain; uniform float uFill, uGrey;
${VOLUME_GLSL}
${RAY_GLSL}
${SHAPE_GLSL}
#ifdef STORM
${STORM_GLSL}
/** What of a discharge's light reaches p in the cloud: it comes through the gaps between the lobes, those that stand before it stay dark. */
vec3 boltLight(vec3 p, float fp, float dither, float open) {
  if (uBolt[0].w <= 0.0) return vec3(0.0);
  float sum = 0.0, thin = textureLod(tLobes, vec3(p.x, p.y * 1.3, p.z) / 9100.0 + 0.21, 0.0).a * 0.6 + textureLod(tLobes, p / 3300.0 + 0.57, 0.0).a * 0.4;
  thin = 0.16 + 1.25 * smoothstep(0.36, 0.68, thin);   // (no storm is equally thick everywhere: the glow from within shows in windows)
  for (int i = 0; i < 2; i++) {
    vec3 v = uBolt[i].xyz - p; float r = length(v), g = uBolt[i].w * 2.4 * exp(-r / 6000.0) / (1.0 + r * r / 1.8e6); if (g < 0.004) continue;
    v /= max(r, 1.0); int l = max(levelAt(p, 0.0), levelAt(p + v * min(r, 1500.0), 0.0));
    float od = 0.0, s = 40.0 + fp, u = s * (0.4 + 0.4 * dither), c, f, e;
    for (int j = 0; j < 4 && u < r; j++) { vec3 q = p + v * u; vec4 n = bodyOf(q, l); if (n.x < 0.0) od += (j < 1 ? thickness(skin(q, n, fp, c, f, e), n, fp, e) : body(n)) * s; u += s * 0.5; s *= 2.4; u += s * 0.5; }
    sum += open * (g * (0.75 * exp(-od * 0.30) + 0.25 * exp(-od * 0.04)) + uBolt[i].w * thin * open * (1.05 * exp(-r / 1150.0) + 0.05 * exp(-r / 4500.0)));
  }
  return uBoltTop * (1.0 - exp(-sum / uBoltTop)) * uBoltC;
}
#endif
const float FLOOR = ${FLOOR.toFixed(1)}; const float R2 = ${(2 * ATMO.Rg).toExponential(6)};
float hg(float mu, float g) { float g2 = g * g, x = 1.0 + g2 - 2.0 * g * mu; return (1.0 - g2) / (4.0 * 3.14159265 * x * sqrt(x)); }
vec3 keyAt(float h) { float f = clamp(h / 2000.0, 0.0, 6.999); int i = int(f); return mix(uKey[i], uKey[i + 1], f - float(i)); }
${MEET_GLSL}void main() {
  vec2 ndc = (gl_FragCoord.xy + uJitter) * uSize.zw * 2.0 - 1.0; vec3 ray = rayOf(ndc); float len = length(ray); vec3 dir = ray / len;
  float a = (1.0 - dir.y * dir.y) / R2, y = uCam.y;
  vec2 lo = meet(a, dir.y, y - FLOOR), hi = meet(a, dir.y, y - uTop);
  float t = 0.0, end = uReach;
  if (y > uTop) { if (hi.y <= 0.0 || hi.x < 0.0) { outLight = vec4(0.0); outDepth = vec4(0.0); return; } t = hi.x; end = min(end, hi.y); }
  else if (hi.y > 0.0) end = min(end, hi.y);
  if (y < FLOOR) t = max(t, lo.y); else if (lo.x > 0.0) end = min(end, lo.x);
  if (uDepth) {   // the ground ends the ray; the own aircraft does not
    // (at a ridge the farthest of the places around it counts: the frame's own depth test cuts there, and a ray that ended too early would leave a pale rim)
    ivec2 size = textureSize(tDepth, 0), px = ivec2((ndc * 0.5 + 0.5) * vec2(size)); float far = 0.0;
    for (int k = 0; k < 5; k++) far = max(far, texelFetch(tDepth, clamp(px + ivec2(k == 1 ? 2 : k == 2 ? -2 : 0, k == 3 ? 2 : k == 4 ? -2 : 0), ivec2(0), size - 1), 0).r);
    float w = exp2(far * log2(uFar + 1.0)) - 1.0;
    // (only ground that stands in a cloud: elsewhere the composite's own depth test cuts, sample by sample)
    if (w > uOwn && w < uFar * 0.98 && w * len < end) { float g = w * len; vec3 q = uCam + dir * g; q.y += a * g * g; if (bodyAt(q).x < 40.0) end = g; }
  }
  if (t >= end) { outLight = vec4(0.0); outDepth = vec4(0.0); return; }
  // noise that is even in space and over the frames
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803399);
  vec3 sky = texelFetch(tSky, ivec2(0, 0), 0).rgb, ground = texelFetch(tSky, ivec2(1, 0), 0).rgb;
  float mu = dot(dir, uKeyDir);
  // light that has been scattered 1, 2 - 3 and many times: weaker, but less forward and less shaded each time
  vec3 ph = vec3(mix(hg(mu, uPhase.x), hg(mu, uPhase.y), uPhase.z), mix(hg(mu, uPhase.x * 0.5), hg(mu, uPhase.y * 0.5), uPhase.z), 1.0 / (4.0 * 3.14159265));
  vec3 L = vec3(0.0), glow = vec3(0.0); float T = 1.0, wsum = 0.0, tsum = 0.0, afar = -1.0; bool fresh = true;
  t += dither * 12.0;
  for (int i = 0; i < STEPS; i++) {
    if (t >= end || T < 0.03) break;
    vec3 p = uCam + dir * t; p.y += a * t * t;
    vec4 m = bodyAt(p);
    float fp = t * uPixel, least = max(7.0, fp * 1.1), coarse = smoothstep(4.0, 9.0, fp);   // (coarse: 0 near, 1 from about 6 km on, where a longer step is not seen. Close by it shows as lines on the cloud)
    if (m.x > 0.0) {   // clear air: as far as nothing can be, and at least a little (the visible skin lies deeper in a body than that)
      t += max(max(m.x, min(m.y - 130.0, toDeck(p.y, dir.y + 2.0 * a * t))) * 0.95, max(40.0, t * 0.003)); fresh = true; afar = -1.0; continue;
    }
    float crease, fibre, soft, d = skin(p, m, fp, crease, fibre, soft);
    if (d > 0.0) { t += max(d * mix(0.5, 0.95, coarse), least * mix(1.5, 2.0, coarse)); continue; }   // (between the lobes the skin is nearer than d says: a full step jumps over the edge of one, a dark scratch close by)
    float ds = max(least, (mix(10.0, 12.0, coarse) + min(-d, 260.0) * mix(0.2, 0.28, coarse)) * (1.0 + 5.0 * m.z) + fp) * mix(1.0 + 1.4 * coarse, 1.0, smoothstep(0.1, 0.8, T));   // (ice is thin: a long step crosses no more of it than a short one of the rest; and what lies behind most of a cloud may be coarse)
    if (fresh) { fresh = false; t += ds * dither; continue; }   // (every ray enters the cloud at another depth: else the steps show as contour lines)
    float k = thickness(d, m, fp, soft) * fibre;
    if (k > 1e-5) {
      int l = max(levelAt(p, 0.0), levelAt(p + uKeyDir * 2600.0, 0.0));   // (the steps must not run out of the volume: it wraps around)
      // towards the light: the near lobes step by step, then the bodies in longer steps, what lies kilometres away from the volume
      float od = 0.0, s = 16.0 + fp * 0.7, u = s * (0.35 + 0.5 * dither), c2, f2, s2;
      int near = m.z > 0.4 || T < 0.35 * coarse ? 1 : T < 0.7 * coarse ? 2 : 3;   // (the less of it one sees, the less it needs)
      for (int j = 0; j < near; j++) { vec3 q = p + uKeyDir * u; vec4 n = bodyOf(q, l); if (n.x < 0.0) od += thickness(skin(q, n, j == 0 ? fp : 99.0, c2, f2, s2), n, fp, s2) * f2 * s; u += s * 0.5; s *= 2.1; u += s * 0.5; }
      // (the far part changes over hundreds of metres: every other step takes over what the one before it found, and a flash's light with it)
      bool anew = afar < 0.0 || coarse < 0.5;
      if (anew) { afar = 0.0; for (int j = 0; j < 4; j++) { vec3 q = p + uKeyDir * u; vec4 n = bodyOf(q, l); afar += body(n) * s; u += s * 0.5; s *= 1.5; u += s * 0.5; } afar += lightAt(p + uKeyDir * u).x; od += afar; }
      else { od += afar; afar = -1.0; }
      vec4 here = lightAt(p);
      // light that got in between the lobes has less chance to come out again: the creases are darker, on the lit side too
      float open = 1.0 - uGain.w * crease * (1.0 - m.z), deep = mix(0.55 + 0.45 * exp(d * 0.014), 1.0, m.z * 0.7);
      od *= 1.0 - 0.45 * m.z;   // (ice sends more of the light on, forwards)
      vec3 sun = keyAt(p.y), many = mix(sun, vec3(dot(sun, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.96, 1.0, 1.07), max(uGrey, 0.85 - 0.85 * exp(-od * 0.22)));   // (what has been scattered often, or came through a cloud, has lost the sun's warmth)
      vec3 key = sun * ph.x * exp(-od) * uGain.x + many * (ph.y * exp(-od * 0.34) * uGain.y + ph.z * (0.62 * exp(-od * 0.085) + 0.46 * exp(-od * 0.010)) * uGain.z) * open * (1.0 + 0.45 * m.z);
      vec3 S = key + (sky * here.y + ground * here.z) * open * deep * uFill;
      #ifdef NIGHT
        S += cities(p) * here.z * open * deep;
      #endif
      #ifdef STORM
        if (anew) glow = boltLight(p, fp, dither, open);
        S += glow;
      #endif
      float A = 1.0 - exp(-k * ds), w = T * A;
      L += S * w; tsum += t * w; wsum += w; T *= 1.0 - A;
    }
    t += ds;
  }
  // the high ice: a sheet so thin that one look is enough
  float tc = -1.0; if (uCirrus.y > 0.0) { vec2 c = meet(a, dir.y, y - uCirrus.x); tc = y < uCirrus.x ? c.y : c.x; }
  if (tc > 0.0 && tc < 240000.0 && (tc < lo.x || lo.x <= 0.0 || y < FLOOR) && (T > 0.035 || y > uCirrus.x)) {
    vec2 p = uCam.xz + dir.xz * tc, w = vec2(dot(p, uWind), dot(p, vec2(-uWind.y, uWind.x)));
    float bend = textureLod(tLobes, vec3(w / 41000.0, 0.13), 0.0).a - 0.5; w.y += bend * 5200.0;
    float much = textureLod(tFine, vec3(w.x / 150000.0, w.y / 83000.0, 0.61), 0.0).a, f = textureLod(tLobes, vec3(w.x / 47000.0, w.y / 9000.0, 0.31), 0.0).a, g = textureLod(tFine, vec3(w.x / 15000.0, w.y / 2300.0, 0.77), 0.0).a;
    float od = uCirrus.y * smoothstep(0.62 - 0.3 * uCirrus.z, 0.86 - 0.3 * uCirrus.z, much) * smoothstep(0.32, 0.75, f * 0.62 + g * 0.38) / max(abs(dir.y + 2.0 * a * tc), 0.12);
    float A = (1.0 - exp(-od)) * (1.0 - smoothstep(140000.0, 240000.0, tc));
    vec3 S = keyAt(uCirrus.x) * (ph.x * 0.8 + ph.y * 1.3 + ph.z * 1.6) + sky * 0.8;
    if (y < uCirrus.x) { L += S * A * T; tsum += tc * A * T; wsum += A * T; T *= 1.0 - A; }
    else { L = S * A + L * (1.0 - A); tsum = tsum * (1.0 - A) + tc * A; wsum = wsum * (1.0 - A) + A; T *= 1.0 - A; }
  }
  float alpha = T < 0.035 ? 1.0 : 1.0 - T;
  outLight = vec4(L * (T < 0.035 ? 1.0 / max(1.0 - T, 1e-3) : 1.0), alpha);
  outDepth = vec4(wsum > 0.0 ? tsum / wsum / len : 0.0, 0.0, 0.0, 1.0);
}`;

const HISTORY = /* glsl */`
precision highp float; layout(location = 0) out vec4 outLight; layout(location = 1) out vec4 outDepth;
uniform sampler2D tNow, tNowDepth, tOld; uniform vec4 uSize, uNowSize; uniform vec2 uJitter; uniform mat4 uWas; uniform vec3 uCamWas; uniform float uKeep; uniform bool uFresh;
${RAY_GLSL}
/** A sharp read of the last picture (Catmull-Rom in five bilinear reads): plain bilinear blurs it a little more every frame. */
vec4 sharp(sampler2D t, vec2 uv, vec2 size) {
  vec2 p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
  vec2 a = (c - 1.0) / size, b = (c + w2 / w12) / size, d = (c + 2.0) / size;
  vec4 s = textureLod(t, vec2(b.x, a.y), 0.0) * w12.x * w0.y + textureLod(t, vec2(a.x, b.y), 0.0) * w0.x * w12.y + textureLod(t, b, 0.0) * w12.x * w12.y + textureLod(t, vec2(d.x, b.y), 0.0) * w3.x * w12.y + textureLod(t, vec2(b.x, d.y), 0.0) * w12.x * w3.y;
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(s / w, vec4(0.0));
}
void main() {
  vec2 uv = gl_FragCoord.xy * uSize.zw, at = uv * uNowSize.xy - uJitter;   // where this pixel lies among the samples just taken
  ivec2 c = ivec2(floor(at)), top = ivec2(uNowSize.xy) - 1;
  vec4 now = vec4(0.0), lo = vec4(1e9), hi = vec4(-1e9), m1 = vec4(0.0), m2 = vec4(0.0); float wsum = 0.0, near = 0.0, depth = 0.0, dsum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 i = clamp(c + ivec2(x, y), ivec2(0), top); vec4 s = texelFetch(tNow, i, 0); float z = texelFetch(tNowDepth, i, 0).r;
    vec2 d = vec2(c + ivec2(x, y)) + 0.5 - at; float w = exp(-2.3 * dot(d, d));
    now += s * w; wsum += w; near = max(near, w); m1 += s; m2 += s * s; lo = min(lo, s); hi = max(hi, s);
    if (z > 0.0) { depth += z * w * (s.a + 1e-3); dsum += w * (s.a + 1e-3); }
  }
  now /= wsum; depth = dsum > 0.0 ? depth / dsum : 0.0;
  // where nothing is to be seen (in the fog, on a dark side) only the pattern of the steps is left; its mean over 3 x 3 rays is the same everywhere
  float even = 1.0 - smoothstep(0.05, 0.16, max((hi.g - lo.g) / max(hi.g, 1e-4), (hi.a - lo.a) * 4.0)); now = mix(now, m1 / 9.0, even); near = mix(near, 0.7, even);
  vec3 ray = rayOf(uv * 2.0 - 1.0), p = uCam - uCamWas + ray * (depth > 0.0 ? depth : 60000.0); vec4 q = uWas * vec4(p, 1.0); vec2 old = q.xy / q.w * 0.5 + 0.5;
  outDepth = vec4(depth, 0.0, 0.0, 1.0);
  if (uFresh || q.w <= 0.0 || any(lessThan(old, vec2(0.0))) || any(greaterThan(old, vec2(1.0)))) { outLight = now; return; }
  m1 /= 9.0; vec4 dev = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) * 1.25; lo = max(lo, m1 - dev); hi = min(hi, m1 + dev);
  vec4 h = clamp(sharp(tOld, old, uSize.xy), min(lo, now), max(hi, now));
  outLight = mix(h, now, clamp(near * near * uKeep + 0.02, 0.0, 1.0));
}`;

/** The sky's and the ground's mean light as the clouds see them, in two pixels: the average of the sky picture over many directions. */
function skyFragment(day) {
  const { grade, haze } = aerialParams;
  return /* glsl */`
precision highp float; uniform sampler2D uLut; uniform vec3 uSunDir, uSunE, uAmb, uNight; uniform float uCamH; out vec4 outColor;
${atmoGLSL()}
${SKY_LUT_SAMPLE}
${day && grade ? AIR_GLSL + dayAirGLSL(haze, grade) : ''}
void main() {
  vec3 sum = vec3(0.0); float w = 0.0; bool up = gl_FragCoord.x < 1.0;
  float horizon = -acos(clamp(ATM_RG / (ATM_RG + max(uCamH, 1.0)), -1.0, 1.0));
  for (int i = 0; i < 32; i++) {
    float z = (float(i) + 0.5) / 32.0, f = float(i) * 2.3999632, r = sqrt(1.0 - z * z); vec3 d = vec3(r * cos(f), up ? z : -z, r * sin(f));
    vec3 c = sampleSkyLUT(uLut, d, uSunDir, uCamH);
    ${day && grade ? 'if (up) c = dayAir(c, d, asin(d.y), horizon, max(uCamH, 1.0), uSunDir, uSunE, uAmb);' : ''}
    sum += min(c, vec3(4.0)) * z; w += z;
  }
  sum /= w; sum = mix(sum, vec3(dot(sum, vec3(0.25, 0.5, 0.25))), up ? 0.5 : 0.85);   // (inside a cloud the blue of the sky and the white of the sun mix)
  outColor = vec4(sum + uNight * (up ? 1.0 : 0.6), 1.0);
}`;
}

/** The triangle that lays a picture of clouds (or of rain) over the frame: haze, tone, and its own distance as depth. view: { uInvProj, uCamRot }; air: how much of the game's haze lies over it (it is the haze of a sunny day: under a sheet of cloud there is less light in it). */
export function createComposite(view, night = false) {
  return new THREE.ShaderMaterial({
    name: 'cloud-composite', transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uFar: { value: 1 }, uOwn: { value: 50 }, uInvProj: view.uInvProj, uCamRot: view.uCamRot, tLight: { value: null }, tFront: { value: null }, uScreen: { value: new THREE.Vector4() } },
    vertexShader: /* glsl */`uniform mat4 uInvProj; uniform mat3 uCamRot; varying vec3 vRay;
      void main() { vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0); vRay = uCamRot * (v.xyz / -v.z); gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D tLight, tFront; uniform float uOwn; uniform vec4 uScreen; varying vec3 vRay;
      ${LOG_DEPTH_GLSL}
      ${cloudAirGLSL(night)}
      ${TO_SCREEN_GLSL}
      void main() {
        vec2 uv = gl_FragCoord.xy * uScreen.zw; vec4 c = textureLod(tLight, uv, 0.0);
        if (c.a < 0.003) discard;
        float w = textureLod(tFront, uv, 0.0).r;
        gl_FragDepth = metresToDepth(max(w, uOwn));
        vec3 col = c.rgb / c.a;
        // (a grain of half a step of the canvas: in a dark cloud the eight bits show as rings)
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4((toScreen(cloudAir(col, vRay * w)) + grain / 255.0) * c.a, c.a);
      }`,
  });
}

/** @param {{stage, volume, noise, env, storm?: object}} o  storm: the uniforms of cloud-storm.js, where lightning strikes */
export function createCloudMarch({ stage, volume, noise, env, storm = null }) {
  const { renderer } = stage, night = env.night > 0, day = !night;
  const sunMu = env.lightDirection.y;
  // ---- the light over the height: the sun through the air above, or the moon ----
  const key = Array.from({ length: 8 }, (_, i) => env.keyAt(i * 2000));
  const view = { uInvProj: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() }, uCam: { value: new THREE.Vector3() } };
  const half = (w, h, filter) => {
    const t = new THREE.WebGLRenderTarget(w, h, { count: 2, depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, generateMipmaps: false });
    t.textures[1].type = THREE.FloatType; t.textures[1].format = THREE.RedFormat; t.textures[1].minFilter = t.textures[1].magFilter = THREE.NearestFilter;
    return t;
  };
  const sky = new THREE.WebGLRenderTarget(2, 1, { depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const su = env.skyUniforms;
  const skyMat = raw('cloud-sky', { uLut: su.uLut, uSunDir: su.uSunDir, uCamH: su.uCamH, uSunE: su.uSunE, uAmb: su.uAmb, uNight: { value: new THREE.Vector3() } }, skyFragment(day));
  if (night) skyMat.uniforms.uNight.value.set(0.0090, 0.0112, 0.0165);

  const shape = { tLobes: { value: noise.lobes }, tFine: { value: noise.fine }, uWind: { value: new THREE.Vector2(volume.wind.x, volume.wind.z) }, uLobes: { value: new THREE.Vector4(210, 120, 78, 60) }, uThick: { value: new THREE.Vector4(0.045, 0.0016, 58, 900) } };
  const march = raw('cloud-march', {
    ...view, ...volume.uniforms, ...shape, ...storm, uSize: { value: new THREE.Vector4() }, uJitter: { value: new THREE.Vector2() }, uFrame: { value: 0 }, uPixel: { value: 0.001 }, uOwn: { value: 50 }, uReach: { value: 105000 },
    uFar: { value: 1 }, uTop: { value: 12600 }, uDepth: { value: false }, tDepth: { value: null }, tSky: { value: sky.texture }, uKeyDir: { value: env.lightDirection }, uKey: { value: key },
    ...(night && su.uGlowC ? { uGlowC: su.uGlowC } : {}), uCirrus: { value: new THREE.Vector3(volume.cirrus.at, volume.cirrus.thick, volume.cirrus.cover) }, uPhase: { value: new THREE.Vector4(0.82, -0.25, 0.42, 0) }, uGain: { value: new THREE.Vector4(1.2, 1.55, 2.05, 0.7) }, uFill: { value: 1.5 }, uGrey: { value: night ? 0.3 : 0.2 + 0.65 * Math.min(1, Math.max(0, (sunMu - 0.08) / 0.2)) },
  }, MARCH, { defines: { STEPS: 200, ...(night && su.uGlowC ? { NIGHT: 1 } : {}), ...(storm ? { STORM: 1 } : {}) } });
  const history = raw('cloud-history', { ...view, tNow: { value: null }, tNowDepth: { value: null }, tOld: { value: null }, uSize: { value: new THREE.Vector4() }, uNowSize: { value: new THREE.Vector4() }, uJitter: { value: new THREE.Vector2() },
    uWas: { value: new THREE.Matrix4() }, uCamWas: { value: new THREE.Vector3() }, uKeep: { value: 0.35 }, uFresh: { value: true } }, HISTORY);
  const composite = createComposite(view, night);

  let now = null, old = null, next = null, was = null, frame = 0, skyH = -1e9;
  const vp = new THREE.Matrix4(), rotOnly = new THREE.Matrix4(), camWas = new THREE.Vector3();
  // the four places of a 2 x 2 block, each frame another; over 16 frames also finer places inside them
  const HALTON = Array.from({ length: 16 }, (_, i) => { const h = (n, b) => { let f = 1, r = 0; for (let k = n; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; }; return [h(i + 1, 2) - 0.5, h(i + 1, 3) - 0.5]; });
  const api = {
    composite, march, history, view, sky, uniforms: { ...shape, ...march.uniforms, ...history.uniforms }, scale: 1, divide: 2,
    /** One frame of clouds. depth: the scene's depth texture, or null. */
    render(camera, { depth, own }) {
      const W = Math.max(2, Math.round(stage.width * api.scale)), H = Math.max(2, Math.round(stage.height * api.scale)), w = Math.ceil(W / api.divide), h = Math.ceil(H / api.divide);
      if (!old || old.width !== W || old.height !== H || now.width !== w) {
        for (const t of [now, old, next]) if (t) t.dispose();
        now = half(w, h, THREE.NearestFilter); old = half(W, H, THREE.LinearFilter); next = half(W, H, THREE.LinearFilter); was = null;
      }
      if (Math.abs(su.uCamH.value - skyH) > 60) { skyH = su.uCamH.value; stage.pass(skyMat, sky); }
      view.uInvProj.value.copy(camera.projectionMatrixInverse); view.uCamRot.value.setFromMatrix4(camera.matrixWorld); view.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      const j = HALTON[frame % 16], u = march.uniforms, v = history.uniforms;
      u.uSize.value.set(w, h, 1 / w, 1 / h); u.uJitter.value.set(j[0], j[1]); u.uFrame.value = frame % 1024; u.uPixel.value = 2 * camera.projectionMatrixInverse.elements[5] / H * 1.4;
      u.uOwn.value = own; u.uFar.value = camera.far; u.uDepth.value = !!depth; u.tDepth.value = depth;
      stage.pass(march, now);
      v.tNow.value = now.textures[0]; v.tNowDepth.value = now.textures[1]; v.tOld.value = old.textures[0]; v.uSize.value.set(W, H, 1 / W, 1 / H); v.uNowSize.value.copy(u.uSize.value); v.uJitter.value.copy(u.uJitter.value);
      v.uFresh.value = !was; v.uCamWas.value.copy(camWas); v.uWas.value.copy(vp);
      stage.pass(history, next);
      [old, next] = [next, old];
      rotOnly.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); vp.multiplyMatrices(camera.projectionMatrix, rotOnly); camWas.copy(view.uCam.value); was = true; frame++;
      const c = composite.uniforms;
      c.tLight.value = old.textures[0]; c.tFront.value = old.textures[1]; c.uFar.value = camera.far; c.uOwn.value = own; c.uScreen.value.set(stage.width, stage.height, 1 / stage.width, 1 / stage.height);
    },
    /** The next frame starts without a past (a jump of the camera). */
    forget() { was = null; }, get now() { return now; },
    /** Gives the memory back; render() starts again. */
    release() { for (const t of [now, old, next, sky]) if (t) t.dispose(); now = old = next = was = null; skyH = -1e9; },
    dispose() { api.release(); for (const m of [march, history, composite, skyMat]) m.dispose(); },
  };
  return api;
}
