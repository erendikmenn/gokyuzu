// What glows at a nozzle or a muzzle: the flame of a solid motor (white-hot core, a faint row of bright knots where the shocks
// stand, torn orange edges) and the flash of a gun, each with a round glare that stays a point of light far away. Two quads a
// source, one draw for all; the rows are written each frame from the places the caller gives.
import { createPool, VS_HEAD, VS_TAIL, QUAD } from './pool.js';
import { noiseTexture } from './textures.js';

const VS = /* glsl */`${VS_HEAD}
  attribute vec4 aAt, aWay, aHow;         // nozzle, how bright; way of the flame, its radius (m); kind (0 motor, 1 gun), part (0 flame, 1 glare), length (m), a number of its own
  varying vec2 vUv; varying vec4 vHow; varying float vI, vFar;
  void main() {
    vec3 p = aAt.xyz, eye = fxEye() - p; float d = length(eye), on = step(0.001, aAt.w); eye /= max(d, 1e-3);
    vec3 side = cross(aWay.xyz, eye); float sl = length(side); side = sl > 1e-3 ? side / sl : vec3(0.0, 1.0, 0.0);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // glare: at least a few pixels, at most a fifth of the picture
    float glare = clamp(aWay.w * mix(11.0, 7.0, aHow.x), fxPixel(d) * 3.5, fxPixel(d) * uView * 0.16) * mix(0.5, 1.0, clamp(fxPixel(d) * 2.5 / aWay.w, 0.0, 1.0));
    vec3 flame = side * position.x * aWay.w * 2.6 + aWay.xyz * (position.y * 0.5 + 0.5) * aHow.z;
    p += mix(flame, (right * position.x + up * position.y) * glare + eye * aWay.w * 1.5, aHow.y) * on;
    vFar = clamp(fxPixel(d) * 2.5 / aWay.w, 0.0, 1.0);                       // (0: the flame itself can be seen, 1: only its light)
    vUv = vec2(position.x, position.y * mix(0.5, 1.0, aHow.y) + 0.5 - 0.5 * aHow.y); vHow = aHow;
    // seen from the end the flame is all core; the flame's quad has no width there and the glare takes over
    vI = aAt.w * mix(smoothstep(0.03, 0.25, sl), 0.75 + 0.6 * smoothstep(0.5, 0.05, sl), aHow.y) * smoothstep(0.6, 2.5, d);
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
    // a motor: swells just behind the nozzle, then drawn out; a gun: a short torn ball with a tongue
    float x = vUv.x + (n.x * 0.9 + f.x * 0.5) * y, wide = mix(0.36 + 0.42 * smoothstep(0.0, 0.22, y) - 0.34 * smoothstep(0.4, 1.0, y), 0.22 + 0.66 * smoothstep(0.0, 0.3, y) * (1.0 - smoothstep(0.35, 1.0, y)), gun);
    float h = 1.0 - abs(x) / max(wide, 0.02) + (n.y * 0.9 + f.y * 0.8) * mix(y, 0.9, gun); h = smoothstep(0.0, 0.9, h) * (1.0 - smoothstep(0.55, 1.0, y + n.x * 0.5));
    float knots = (1.0 - gun) * exp(-y * 4.0) * pow(0.5 + 0.5 * cos(y * 46.0), 3.0) * smoothstep(0.35, 0.0, abs(vUv.x));
    float T = h * (1.15 - 0.75 * y) + knots * 0.35;
    vec3 flame = mix(vec3(1.6, 0.34, 0.04), vec3(4.6, 1.9, 0.5), smoothstep(0.15, 0.55, T)); flame = mix(flame, vec3(9.0, 7.4, 5.2), smoothstep(0.5, 1.0, T)); flame *= h * 1.1;
    float r2 = dot(vUv, vUv), g = max(1.0 - r2, 0.0);
    vec3 glare = vec3(1.0, 0.93, 0.80) * exp(-r2 * 70.0) * 7.0 + vec3(1.0, 0.62, 0.28) * (exp(-r2 * 16.0) * 0.55 + exp(-r2 * 4.0) * 0.13) * g;
    glare *= mix(1.0 / (1.0 + 2.2 * uSun.g), 1.0, vFar);                      // (close by in daylight a flame has hardly a halo)
    vec3 col = mix(flame, glare, vHow.y) * vI;
    if (col.r < 0.004) discard;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.a = clamp(h * vI, 0.0, 1.0) * 0.75 * (1.0 - vHow.y);        // (the flame hides what is behind it, the glare does not)
  }`;

export function createMotors({ slots, light }) {
  const pool = createPool({
    name: 'weapon-motor', n: slots * 2, order: 10, places: [0], shape: QUAD, vs: VS, fs: FS, fog: false,
    layout: [['aAt', 4], ['aWay', 4], ['aHow', 4]], uniforms: { uSun: light.U.uSun, tNoise: { value: noiseTexture() } },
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
