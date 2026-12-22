// Where it rains, as a map around the camera (made in cloud-rain.js, read there, by the ground and by the drops).
/** The map: n x n places over `size` m; R how hard it rains, G the cloud's base, B the ground's height (both / HIGH). */
export const MAP = { n: 192, size: 96000, snap: 8000 };
export const HIGH = 3200;
/** Metres sideways per metre of fall. */
export const SLANT = 0.35;

/** GLSL: rainMap(xz, lod) -> (rate 0 .. 1, base m, ground m). */
export const RAIN_MAP_GLSL = /* glsl */`
uniform sampler2D tRain; uniform vec4 uRainAt;   // x0, z0, 1 / size, on
vec3 rainMap(vec2 xz, float lod) {
  vec2 uv = (xz - uRainAt.xy) * uRainAt.z, e = min(uv, 1.0 - uv);
  return textureLod(tRain, uv, lod).rgb * vec3(uRainAt.w * smoothstep(0.0, 0.06, min(e.x, e.y)), ${HIGH.toFixed(1)}, ${HIGH.toFixed(1)});
}
`;
