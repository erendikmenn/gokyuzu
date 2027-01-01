// Small fast things as lines of light: tracers, sparks; and the torn pieces that fly out of a burst, dark and tumbling. One draw;
// a row is written once when it is born, the vertex shader does the rest.
import { createPool, VS_HEAD, VS_TAIL, FS_OUT, QUAD } from './pool.js';

const VS = /* glsl */`${VS_HEAD}
  attribute vec4 aFrom, aVel, aHow, aCol;  // place, when; m/s, slowed (1/s); life (s), width (m), length (s of its flight), kind (0 light, 1 piece); colour, how it falls (m/s²)
  uniform vec3 uSun, uAmb, uSunDir;
  varying vec2 vUv; varying vec3 vC; varying vec4 vI;
  void main() {
    float t = uTime - aFrom.w, k = t / max(aHow.x, 1e-3), on = step(0.0, t) * step(k, 1.0) * step(1e-4, aHow.x), q = max(aVel.w, 1e-3), e = exp(-q * max(t, 0.0)), c = (1.0 - e) / q;
    vec3 p = aFrom.xyz + aVel.xyz * c - vec3(0.0, aCol.w * (t - c) / q, 0.0), v = aVel.xyz * e - vec3(0.0, aCol.w * c, 0.0);
    float sp = length(v), d = distance(fxEye(), p); vec3 way = v / max(sp, 1e-3), eye = (fxEye() - p) / max(d, 1e-3);
    float piece = aHow.w, own = fract(aFrom.w * 7.31 + aVel.x * 0.37), px = fxPixel(d), wide = max(aHow.y, px * mix(0.9, 0.7, piece));
    vec3 side = normalize(cross(way, eye) + vec3(0.0, 1e-4, 0.0));
    // a line as long as it flies while the picture is taken, never shorter than it is wide, never longer than it has flown
    float len = max(min(sp * aHow.z, sp * max(t, 0.0)) * 0.5, wide);
    vec3 line = side * position.x * wide + way * (position.y - 1.0) * len;
    float a = t * (9.0 + 14.0 * own), b = a * 0.71 + own * 6.0;
    vec3 u = vec3(cos(a), sin(a) * cos(b), sin(a) * sin(b)), w = normalize(cross(u, vec3(sin(b), 0.3, cos(b))));
    p += mix(line, (u * position.x * (0.5 + own) + w * position.y) * wide, piece) * on;
    vUv = position.xy;
    vC = mix(aCol.rgb * mix(vec3(1.0), vec3(1.0, 0.45, 0.2), k * (1.0 - step(200.0, sp))), aCol.rgb * (uSun * 0.32 * abs(dot(normalize(cross(u, w)), uSunDir)) + uAmb * 0.9), piece);
    vI = vec4(min(aHow.y / px, 1.0) * mix(0.8, 0.2, piece) + mix(0.2, 0.8, piece), 1.0 - k * k, piece, smoothstep(0.5, 3.0, d));
${VS_TAIL}
  }`;
const FS = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  varying vec2 vUv; varying vec3 vC; varying vec4 vI;
  void main() {
    #include <logdepthbuf_fragment>
    float x = 1.0 - vUv.x * vUv.x, y = vUv.y * 0.5 + 0.5, line = x * x * smoothstep(0.0, 0.85, y) * smoothstep(1.0, 0.93, y);
    float torn = step(abs(vUv.x) + 0.6 * abs(vUv.y - 0.3 * vUv.x), 0.95);
    float a = mix(line * vI.y, torn * smoothstep(0.0, 0.2, vI.y), vI.z) * vI.x * vI.w, add = 1.0 - vI.z;
    if (a < 0.01) discard;
    vec3 col = vC;
${FS_OUT}
  }`;

export function createStreaks({ n, light }) {
  const pool = createPool({
    name: 'weapon-streak', n, order: 9, places: [0], shape: QUAD, vs: VS, fs: FS,
    layout: [['aFrom', 4], ['aVel', 4], ['aHow', 4], ['aCol', 4]], uniforms: { ...light.U },
  });
  const { data, stride } = pool, o = pool.mesh.position; let next = 0, until = -1e9;
  return {
    pool,
    /** at: when it is born (the oldest makes room) */
    add(x, y, z, vx, vy, vz, at, slow, life, wide, len, piece, r, g, b, fall) {
      const i = next, j = i * stride; next = (next + 1) % n;
      data[j] = x - o.x; data[j + 1] = y - o.y; data[j + 2] = z - o.z; data[j + 3] = at;
      data[j + 4] = vx; data[j + 5] = vy; data[j + 6] = vz; data[j + 7] = slow;
      data[j + 8] = life; data[j + 9] = wide; data[j + 10] = len; data[j + 11] = piece;
      data[j + 12] = r; data[j + 13] = g; data[j + 14] = b; data[j + 15] = fall;
      pool.touch(i); if (at + life > until) until = at + life;
    },
    alive: (now) => now <= until,
    clear() { next = 0; until = -1e9; pool.clear(); },
    rewind() { until = -1e9; data.fill(0); for (let i = 0; i < n; i++) pool.touch(i); },
  };
}
