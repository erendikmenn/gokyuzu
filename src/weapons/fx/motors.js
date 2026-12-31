// What glows at a nozzle or a muzzle: the flame of a solid motor (a nearly clear plume with a row of separate
// bright knots where the shocks cross) and the small flash of a gun, each with a round glare that stays a point of light far away. Two quads a
// source, one draw for all; the rows are written each frame from the places the caller gives.
import { createPool, VS_HEAD, VS_VEIL, VS_TAIL, QUAD } from './pool.js';
import { noiseTexture } from './textures.js';

const VS = /* glsl */`${VS_HEAD}${VS_VEIL}
  attribute vec4 aAt, aWay, aHow;         // nozzle, how bright; way of the flame, its radius (m); kind (0 motor, 1 gun), part (0 flame, 1 glare), length (m), a number of its own
  uniform vec3 uSun; varying vec2 vUv; varying vec4 vHow; varying float vI, vFar;
  void main() {
    vec3 p = aAt.xyz, eye = fxEye() - p; float d = length(eye), on = step(0.001, aAt.w); eye /= max(d, 1e-3);
    vec3 side = cross(aWay.xyz, eye); float sl = length(side); side = sl > 1e-3 ? side / sl : vec3(0.0, 1.0, 0.0);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // glare: at least a few pixels, at most a fifth of the picture
    float glare = clamp(aWay.w * mix(11.0, 7.0, aHow.x), fxPixel(d) * 3.5, fxPixel(d) * uView * 0.16) * mix(0.7, 1.0, smoothstep(0.35, 1.3, fxPixel(d) * 1.5 / aWay.w));
    vec3 flame = side * position.x * aWay.w * mix(5.0, 2.6, aHow.x) + aWay.xyz * ((position.y * 0.5 + 0.5) * aHow.z - aWay.w * 0.8 * (1.0 - aHow.x));      // (it begins inside the nozzle)
    p += mix(flame, (right * position.x + up * position.y) * glare + eye * aWay.w * 1.5, aHow.y) * on;
    vFar = smoothstep(0.35, 1.3, fxPixel(d) * 1.5 / aWay.w);                       // (0: the flame itself can be seen, 1: only its light)
    vUv = vec2(position.x, position.y * mix(0.5, 1.0, aHow.y) + 0.5 - 0.5 * aHow.y); vHow = vec4(aHow.xy, aHow.z / max(aWay.w, 1e-3), aHow.w);      // (z: how long in radii of the nozzle)
    // a point of light loses strength once it is smaller than the spot that stands for it, and to the haze (some 25 km of sight)
    float far = min(1.0, 3500.0 / max(d, 1.0)) * exp(-d / 25000.0), day = mix(1.0, 1.0 / (1.0 + 4.0 * uSun.g), aHow.x);      // (a gun's flash is lost in daylight)
    // seen from the end the flame is all core; the flame's quad has no width there and the glare takes over
    vI = aAt.w * mix(smoothstep(0.03, 0.25, sl), 0.75 + 0.6 * smoothstep(0.5, 0.05, sl), aHow.y) * smoothstep(0.6, 2.5, d) * (1.0 - 0.94 * fxBehind(aAt.xyz, fxEye(), 0.0)) * mix(1.0, far, aHow.y) * day;      // (smoke in front of it)
${VS_TAIL.replace('#include <fog_vertex>', '')}
  }`;
const FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tNoise; uniform float uTime; uniform vec3 uSun;
  varying vec2 vUv; varying vec4 vHow; varying float vI, vFar;
  void main() {
    #include <logdepthbuf_fragment>
    float y = clamp(vUv.y, 0.0, 1.0), gun = vHow.x, own = vHow.w;
    vec2 n = texture2D(tNoise, vec2(vUv.x * 0.16 + own, y * 0.34 - uTime * 3.7 + own)).rg - 0.5, f = texture2D(tNoise, vec2(vUv.x * 0.4 - own, y * 0.8 - uTime * 7.3)).gb - 0.5;
    // a gun: a short torn tongue that begins soft
    float x = vUv.x + (n.x * 0.9 + f.x * 0.5) * y, wide = 0.22 + 0.5 * smoothstep(0.0, 0.3, y) * (1.0 - smoothstep(0.35, 1.0, y));
    float h = smoothstep(0.0, 0.9, 1.0 - abs(x) / wide + (n.y * 0.9 + f.y * 0.8) * 0.9) * smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.45, 1.0, y + n.x * 0.5)), T = h * (1.0 - 0.8 * y);
    vec3 tongue = mix(vec3(1.6, 0.34, 0.04), vec3(6.0, 3.6, 1.5), smoothstep(0.2, 0.9, T)) * h;
    // a motor (an AIM-120 leaving an F-22, 8.6 radii from knot to knot): the gas itself is nearly clear; where the shocks cross it glows, the
    // first knot drawn out to a dart, each one weaker; and the nozzle's own bright end
    float R = y * vHow.z, X = vUv.x * 5.0 + (n.x * 1.4 + f.x * 0.7) * smoothstep(8.0, 50.0, R), k = (R - 4.4) / 8.6 + n.y * 0.05, i = max(floor(k), 0.0), c = (k - i - 0.5) * 8.6, dart = 1.0 - step(0.5, i), fade = exp(-i * 0.20) * (1.0 - smoothstep(0.72, 1.0, y));
    float back = smoothstep(0.4, -2.2, c), up = mix(0.80, mix(0.62, 0.42, dart), back), slim = mix(0.85, mix(0.85, 1.7, dart), back), open = smoothstep(4.3, 2.0, abs(c)), r = (c * c * up * up + X * X * slim * slim), knot = exp(-r) * fade * open * step(0.0, k), halo = exp(-r * 0.25) * fade * open * step(0.0, k);
    float edge = 0.9 + 3.0 * smoothstep(0.0, 9.0, R) * (1.0 - 0.12 * cos(k * 6.2832)), gas = smoothstep(1.0, 0.55, abs(X) / edge) * (0.75 + n.y + f.y * 0.8) * (1.0 - smoothstep(0.55, 1.0, y)), end = exp(-R * R * 0.10 - X * X * 2.2);
    vec3 flame = vec3(5.0, 3.6, 1.7) * (knot * knot * knot + end) + vec3(1.5, 0.62, 0.17) * knot + vec3(0.55, 0.19, 0.06) * halo * 0.5 + vec3(0.40, 0.25, 0.18) * max(gas, 0.0) * (0.12 + 0.34 * uSun.g / (0.6 + uSun.g));
    float body = mix(clamp(knot + end + 0.18 * max(gas, 0.0), 0.0, 1.0), h, gun); flame = mix(flame, tongue, gun);
    float r2 = dot(vUv, vUv), g = max(1.0 - r2, 0.0);
    vec3 glare = vec3(1.0, 0.93, 0.80) * exp(-r2 * 70.0) * 7.0 + vec3(1.0, 0.62, 0.28) * (exp(-r2 * 16.0) * 0.55 + exp(-r2 * 4.0) * 0.13) * g;
    // close by the flame itself is seen: no ball, only a thin shine round it, and that by night
    glare = mix(vec3(1.0, 0.62, 0.28) * exp(-r2 * 5.0) * g * 0.22 / (1.0 + 5.0 * uSun.g), glare, vFar * vFar);
    vec3 col = mix(flame, glare, vHow.y) * vI;
    if (col.r < 0.004) discard;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.a = clamp(body * vI, 0.0, 1.0) * 0.75 * (1.0 - vHow.y);        // (the flame hides what is behind it, the glare does not)
  }`;

export function createMotors({ slots, light, veil }) {
  const pool = createPool({
    name: 'weapon-motor', n: slots * 2, order: 10, places: [0], shape: QUAD, vs: VS, fs: FS, fog: false,
    layout: [['aAt', 4], ['aWay', 4], ['aHow', 4]], uniforms: { uSun: light.U.uSun, uVeil: veil, tNoise: { value: noiseTexture() } },
  });
  const { data, stride } = pool, o = pool.mesh.position;
  let lit = 0; const on = new Uint8Array(slots);
  return {
    pool, get lit() { return lit; },
    /** p: nozzle; d: unit, the way its carrier goes (the flame points the other way; for a gun it is the way of the barrel) */
    set(k, p, d, level, radius, length, gun, own) {
      const s = gun ? 1 : -1;
      if (!on[k]) { on[k] = 1; lit++; }
      for (let part = 0; part < 2; part++) {
        const j = (k * 2 + part) * stride;
        data[j] = p.x - o.x; data[j + 1] = p.y - o.y; data[j + 2] = p.z - o.z; data[j + 3] = level;
        data[j + 4] = d.x * s; data[j + 5] = d.y * s; data[j + 6] = d.z * s; data[j + 7] = radius;
        data[j + 8] = gun ? 1 : 0; data[j + 9] = part; data[j + 10] = length; data[j + 11] = own;
      }
      pool.touch(k * 2); pool.touch(k * 2 + 1);
    },
    off(k) { if (!on[k]) return; on[k] = 0; lit--; data[k * 2 * stride + 3] = data[(k * 2 + 1) * stride + 3] = 0; pool.touch(k * 2); pool.touch(k * 2 + 1); },
    clear() { on.fill(0); lit = 0; pool.clear(); },
  };
}
