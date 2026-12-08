// Night ground light (docs/visual/gece.md "ground"): where the ground glows at night, from OpenStreetMap roads and
// buildings (tools/geo/night_lights.py → assets/<map>/terrain/night_lights.png + .json). The terrain adds
// emissive = (photo albedo + a floor) × (warm lamp × R + white LED × G) on land, so streets, avenues and built-up areas
// glow in the colours of their lamps (no procedural lamp points; the city's windows and the airports are their own
// layers). Night pages only (SF_NIGHT_LAND / SF_NIGHT_WATER defines on the terrain program); a missing map leaves a 1×1 black texture.
//
// GPU: the PNG's R and G only, as an RG8 texture with mipmaps (2048² ≈ 11 MB with mips; phones / tablets take a 1024²
// box-filtered copy, ≈ 2.8 MB). Values are sqrt-encoded (the shader squares them).
import * as THREE from 'three';
import { assetData, isNetworkError } from '../core/assets.js';

export function blackTexture() {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

/**
 * The sidecar and image agree and make sense: 4 finite ordered bounds, a square power-of-two image of 256..4096 px
 * matching meta.size. Returns an error string or ''. (A bad pair must leave the black fallback, never NaN / Inf UVs.)
 */
export function nightPairError(meta, W, H) {
  const b = meta && meta.box;
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return 'box is not 4 finite numbers';
  if (!(b[2] > b[0] && b[3] > b[1])) return 'box is not ordered (minX, minZ, maxX, maxZ)';
  if (!(W === H && W >= 256 && W <= 4096 && (W & (W - 1)) === 0)) return `image ${W}x${H} is not a square power of two 256..4096`;
  if (meta.size !== undefined && meta.size !== W) return `image ${W} px does not match size ${meta.size}`;
  return '';
}

// (what happened to the map, for tools/deploy/check_dist.mjs and perf records: state, uploaded texture size)
const report = (state, w = 0, h = 0) => { globalThis.__gkNightGround = { state, w, h }; };

/** Fills shared.uNightTex / uNightXform when the map has loaded (never throws on a missing or bad map). */
export async function loadNightGround(base, renderer, shared, deviceClass) {
  let meta, bmp;
  try {
    [meta, bmp] = await Promise.all([
      assetData(base + 'night_lights.json', 'json'),
      assetData(base + 'night_lights.png', 'blob').then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })),
    ]);
  } catch (e) {
    if (bmp && bmp.close) bmp.close();
    if (isNetworkError(e)) throw e;
    console.info('[night] no night_lights map: the ground stays dark', e && e.message);
    report('missing');
    return null;
  }
  const W = bmp.width, H = bmp.height;
  const bad = nightPairError(meta, W, H);
  if (bad) {
    if (bmp.close) bmp.close();
    console.warn('[night] night_lights pair rejected, the ground stays dark:', bad);
    report('rejected', W, H);
    return null;
  }
  let src;
  try {
    const cv = new OffscreenCanvas(W, H), cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    src = cx.getImageData(0, 0, W, H).data;
  } finally {
    if (bmp.close) bmp.close();
  }
  const half = (deviceClass === 'phone' || deviceClass === 'tablet') && W >= 2048;
  const w = half ? W >> 1 : W, h = half ? H >> 1 : H;
  const rg = new Uint8Array(w * h * 2);
  if (half) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i0 = ((2 * y) * W + 2 * x) * 4, i1 = i0 + W * 4, o = (y * w + x) * 2;
      // (box filter in the stored sqrt domain: fine for a glow map)
      rg[o] = (src[i0] + src[i0 + 4] + src[i1] + src[i1 + 4] + 2) >> 2;
      rg[o + 1] = (src[i0 + 1] + src[i0 + 5] + src[i1 + 1] + src[i1 + 5] + 2) >> 2;
    }
  } else {
    for (let i = 0, n = w * h; i < n; i++) { rg[i * 2] = src[i * 4]; rg[i * 2 + 1] = src[i * 4 + 1]; }
  }
  const t = new THREE.DataTexture(rg, w, h, THREE.RGFormat, THREE.UnsignedByteType);
  t.flipY = false;   // row 0 = north (box minZ), like the other terrain textures
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 2;
  t.needsUpdate = true;
  try { renderer.initTexture(t); } catch { /* uploaded at first use */ }
  const [x0, z0, x1, z1] = meta.box;
  shared.uNightXform.value.set(1 / (x1 - x0), 1 / (z1 - z0), -x0 / (x1 - x0), -z0 / (z1 - z0));
  shared.uNightTex.value = t;
  report('loaded', w, h);
  return t;
}

/**
 * Terrain fragment: after <emissivemap_fragment>. diffuseColor.rgb is the land photo (or the water colour, which the
 * land coverage sfLandA removes). Brightness: a lit residential street (R ≈ 0.45) on asphalt-grey photo ≈ 0.1 albedo
 * reaches ~0.15 linear, an LED arterial ~0.4; the floor term keeps dark-photo streets from going black.
 */
export const NIGHT_GROUND_FRAG = /* glsl */`
#if defined(SF_NIGHT_LAND) || defined(SF_NIGHT_WATER)
{
#ifdef SF_NIGHT_LAND
  vec2 nl = sfNightAt(vSfWorld.xz);
  nl *= nl;
  nl = smoothstep(0.12, 0.9, nl);   // contrast: streets read as lines, empty hills go dark (Fable review)
  vec3 lamp = nl.r * vec3(1.0, 0.62, 0.28) + nl.g * vec3(1.0, 0.90, 0.78) * 0.5;
  totalEmissiveRadiance += (min(diffuseColor.rgb, vec3(0.20)) + 0.06) * lamp * SF_NIGHT_GAIN * sfLandA;   // (pale shore albedo capped: no milky band)
#endif
#ifdef SF_NIGHT_WATER
  // water (docs/visual/gece.md "water" v2): the shore's lights mirrored in the waves. The light map is read where the
  // reflected ray passes the height of the street lamps (~12 m) and of the lit facades (~45 m): horizontally
  // h · |R.xz| / R.y away, so a steep view mirrors only the light right at the waterline and a grazing one reaches
  // far up the shore (long streaks toward the viewer). Blurred (fixed LOD: wave-distorted, and the branch is
  // non-uniform), weighted by Fresnel. Two fetches per water pixel.
  if (sfLandA < 1.0) {
    vec3 Vw = normalize(cameraPosition - vSfWorld);
    vec3 Rw = reflect(-Vw, sfWaterN);
    float rl = length(Rw.xz) + 1e-5;
    vec2 rd = Rw.xz / rl;
    float tq = rl / max(Rw.y, 0.02);
    float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(Vw, sfWaterN), 0.0, 1.0), 5.0);
    float d1 = min(12.0 * tq, 500.0), d2 = min(45.0 * tq, 1500.0);
    vec2 w1 = sfNightLod(vSfWorld.xz + rd * d1, 2.0);
    vec2 w2 = sfNightLod(vSfWorld.xz + rd * d2, 3.5);
    // (fade with the distance to the mirrored light: streaks near the shores, a dark mid-channel)
    vec2 wl = w1 * w1 * 0.6 * (1.0 - smoothstep(0.0, 400.0, d1)) + w2 * w2 * 0.4 * (1.0 - smoothstep(0.0, 900.0, d2));
    vec3 wlamp = wl.r * vec3(1.0, 0.62, 0.28) + wl.g * vec3(1.0, 0.90, 0.78) * 0.8;
    totalEmissiveRadiance += wlamp * fr * SF_NIGHT_WATER * (1.0 - sfLandA);
  }
#endif
}
#endif
`;
export const NIGHT_GROUND_PARS = /* glsl */`
#if defined(SF_NIGHT_LAND) || defined(SF_NIGHT_WATER)
uniform sampler2D uNightTex;
uniform vec4 uNightXform;
// the light map at a world xz; 0 outside its box (the texture clamps to its edge, the terrain root is ~2x the box)
float sfNightIn(vec2 uv) { return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0))) ? 1.0 : 0.0; }
vec2 sfNightAt(vec2 xz) { vec2 uv = xz * uNightXform.xy + uNightXform.zw; return texture2D(uNightTex, uv).rg * sfNightIn(uv); }
vec2 sfNightLod(vec2 xz, float lod) { vec2 uv = xz * uNightXform.xy + uNightXform.zw; return textureLod(uNightTex, uv, lod).rg * sfNightIn(uv); }
#endif
`;
