import { SLANT } from './cloud-field.js';
// Where it rains, as a map around the camera (made in cloud-rain.js, read there, by the ground and by the drops).
/** The map: n x n places over `size` m; R how hard it rains, G the cloud's base, B the ground's height (both / HIGH). */
export const MAP = { n: 192, size: 96000, snap: 8000 };
export const HIGH = 3200;

/** GLSL: rainMap(xz, lod) -> (rate 0 .. 1 out of the cloud over the place, base m, ground m). */
export const RAIN_MAP_GLSL = /* glsl */`
uniform sampler2D tRain; uniform vec4 uRainAt; uniform vec2 uRainWind;   // x0, z0, 1 / size, on; where the wind blows to
vec3 rainMap(vec2 xz, float lod) {
  vec2 uv = (xz - uRainAt.xy) * uRainAt.z, e = min(uv, 1.0 - uv);
  return textureLod(tRain, uv, lod).rgb * vec3(uRainAt.w * smoothstep(0.0, 0.06, min(e.x, e.y)), ${HIGH.toFixed(1)}, ${HIGH.toFixed(1)});
}
/** The place under the cloud where the rain that is at p now came out of it. */
vec2 rainFrom(vec3 p, vec3 m) { return p.xz - uRainWind * max(m.y - p.y, 0.0) * ${SLANT.toFixed(2)}; }
`;
