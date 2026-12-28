// Night ground light (docs/visual/gece.md "ground"): where the ground glows at night, from OpenStreetMap roads and
// buildings (tools/geo/night_lights.py → assets/<map>/terrain/night_lights.png + .json). The terrain adds
// emissive = (photo albedo + a floor) × (warm lamp × R + white LED × G) on land, so streets, avenues and built-up areas
// glow in the colours of their lamps (no procedural lamp points; the city's windows and the airports are their own
// layers). Night pages only (SF_NIGHT_LAND / SF_NIGHT_WATER defines on the terrain program); a missing map leaves a 1×1 black texture.
//
// GPU: the PNG's R and G only, as an RG8 texture with mipmaps (2048² ≈ 11 MB with mips; phones / tablets take a 1024²
// copy, scaled by the image decoder where it can, ≈ 2.8 MB). Values are sqrt-encoded (the shader squares them).
import * as THREE from 'three';
import { assetData, isNetworkError } from '../core/assets.js';
import { decodePicture } from '../core/bitmap.js';
import { coastRows, nightPairError } from './night_pair.js';
import { createNightRings } from './night_rings.js';

export function blackTexture() {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

export { nightPairError } from './night_pair.js';

// (what happened to the map, for tools/deploy/check_dist.mjs and perf records: state, uploaded texture size)
const report = (state, w = 0, h = 0, rings = null) => { globalThis.__gkNightGround = { state, w, h, rings }; };

/** The lamps on the ground at world x, z (linear, 0 on the sea and until the map is here): what lights an aircraft from below (src/aircraft/night-skin.js). */
let lamps = null;
export function groundLight(x, z) {
  if (!lamps) return 0;
  // Aircraft are in route metres, even over an active UTM survey. Use
  // the current transform, including rebases and distant arrivals.
  if (lamps.region) {
    if (!lamps.region.visible()) return 0;
    const e = lamps.region.matrix.elements, u = x;
    x = e[0]*u + e[8]*z + e[12];
    z = e[2]*u + e[10]*z + e[14];
  }
  const { data, side, w, h, box } = lamps.rings?.inset || lamps, i = Math.floor((x - box[0]) / (box[2] - box[0]) * w), j = Math.floor((z - box[1]) / (box[3] - box[1]) * h);
  if (!(i >= 0 && j >= 0 && i < w && j < h)) return 0;
  const o = (j * side + i) * 2, r = data[o] / 255, g = data[o + 1] / 255; return r * r + g * g;
}

/** Size and colour type from a PNG's first 26 bytes (signature + IHDR), or null when it is not a PNG. */
export async function pngHeader(blob) {
  const b = new Uint8Array(await blob.slice(0, 26).arrayBuffer());
  const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 26 || SIG.some((v, i) => b[i] !== v) || String.fromCharCode(b[12], b[13], b[14], b[15]) !== 'IHDR') return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(8) !== 13) return null;   // (a malformed header is 'missing', like any PNG that does not decode)
  return { w: dv.getUint32(16), h: dv.getUint32(20), colorType: b[25] };
}

// Validate and pack the R/G texels once, also when a native city page
// will occupy a quarter of the country atlas rather than its own texture.
async function nightPage(base, deviceClass, io, notify) {
  const getAsset = io.assetData || assetData, decode = io.createImageBitmap || decodePicture;
  const Canvas = io.OffscreenCanvas || globalThis.OffscreenCanvas;
  // both files fetched in parallel (allSettled: a failure of one still waits for the other); the PNG is decoded only
  // once the sidecar is known, so phones can have it scaled down by the decoder
  const [rm, rb] = await Promise.allSettled([getAsset(base + 'night_lights.json', 'json'), getAsset(base + 'night_lights.png', 'blob')]);
  if (rm.status === 'rejected' || rb.status === 'rejected') {
    // (a network error from either file wins and is thrown: terrain.js reports it as 'error', nothing retries; a plain
    // 404 is 'missing')
    const errs = [rm, rb].filter((r) => r.status === 'rejected').map((r) => r.reason);
    const e = errs.find((x) => isNetworkError(x)) || errs[0];
    if (isNetworkError(e)) throw e;
    console.info('[night] no night_lights map: the ground stays dark', e && e.message);
    notify('missing');
    return null;
  }
  const meta = rm.value;
  if (io.closed?.()) return null;
  const N = meta && meta.size;
  const pre = nightPairError(meta, N, N);   // (box and size first; the image is checked against them below)
  if (pre) { console.warn('[night] night_lights pair rejected, the ground stays dark:', pre); notify('rejected'); return null; }
  // the image's own size from its header, against the sidecar, before any decode (a resized decode hides it)
  const hd = await pngHeader(rb.value).catch(() => null);
  if (!hd) { console.info('[night] night_lights.png is not a PNG: the ground stays dark'); notify('missing'); return null; }
  const preImg = nightPairError(meta, hd.w, hd.h);
  if (preImg) { console.warn('[night] night_lights pair rejected, the ground stays dark:', preImg); notify('rejected', hd.w, hd.h); return null; }
  // phones / tablets take half the size. Asked of the decoder (createImageBitmap resizeWidth / resizeHeight: decoded
  // and scaled off the main thread where supported, 4 MB of pixels read back instead of 16 MB), only for an opaque
  // PNG (grey / RGB: a scaled image with varying alpha has its colours weighted by it); a browser that ignores the
  // option returns the full image, and one whose resize throws gets a plain decode: both are box-filtered below
  const half = (deviceClass === 'phone' || deviceClass === 'tablet') && N >= 2048;
  const w = half ? N >> 1 : N, h = w;
  const opts = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let bmp = null;
  if (half && (hd.colorType === 0 || hd.colorType === 2)) {
    try { bmp = await decode(rb.value, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }); } catch { bmp = null; }
  }
  if (!bmp) {
    try {
      bmp = await decode(rb.value, opts);
    } catch (e) {
      console.info('[night] night_lights.png does not decode: the ground stays dark', e && e.message);
      notify('missing');
      return null;
    }
  }
  const scaled = half && bmp.width === w && bmp.height === h;
  const bad = scaled ? '' : nightPairError(meta, bmp.width, bmp.height);
  if (bad) {
    const bw = bmp.width, bh = bmp.height;
    if (bmp.close) bmp.close();
    console.warn('[night] night_lights pair rejected, the ground stays dark:', bad);
    notify('rejected', bw, bh);
    return null;
  }
  const W = bmp.width, H = bmp.height;
  let src;
  try {
    const cv = Canvas ? new Canvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });      // (Safari before 16.4 has only the page's own)
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    src = cx.getImageData(0, 0, W, H).data;
    cv.width = cv.height = 0;            // its memory back now
  } finally {
    if (bmp.close) bmp.close();
  }
  // R / G packed in slices of rows, yielding once a slice has taken 4 ms: a map that arrives during the flight costs a
  // few short tasks on a slow phone instead of one long one (a fast machine packs it in one go)
  // San Francisco's map is finer (18 m a texel, İstanbul 31): its blocks are not smeared over by the streets around them and fell under the contrast step of
  // the shader, so the same city light looked half as bright from 1 km up. More light on that map (the channels are square roots)
  const k = Math.sqrt(meta.gain || (/\/sf\//.test(base) ? 1.4 : 1)), lit = Uint8Array.from({ length: 256 }, (_, v) => Math.min(255, Math.round(v * k)));
  const rg = new Uint8Array(w * h * 2);
  const ROWS = 64, box = half && !scaled;
  let tY = performance.now();
  for (let y0 = 0; y0 < h; y0 += ROWS) {
    const y1 = Math.min(h, y0 + ROWS);
    if (box) {
      for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
        const i0 = ((2 * y) * W + 2 * x) * 4, i1 = i0 + W * 4, o = (y * w + x) * 2;
        // (box filter in the stored sqrt domain: fine for a glow map)
        rg[o] = lit[(src[i0] + src[i0 + 4] + src[i1] + src[i1 + 4] + 2) >> 2];
        rg[o + 1] = lit[(src[i0 + 1] + src[i0 + 5] + src[i1 + 1] + src[i1 + 5] + 2) >> 2];
      }
    } else {
      for (let i = y0 * w, n = y1 * w; i < n; i++) { rg[i * 2] = lit[src[i * 4]]; rg[i * 2 + 1] = lit[src[i * 4 + 1]]; }
    }
    if (y1 < h && performance.now() - tY > 4) { await new Promise((r) => setTimeout(r, 0)); tY = performance.now(); }
  }
  if (io.closed?.()) return null;
  return {data:rg, w, h, side:w, box:meta.box, meta};
}

/** Fills shared.uNightTex / uNightXform when the map has loaded. */
export async function loadNightGround(base, renderer, shared, deviceClass, io = {}) {
  const page = await nightPage(base, deviceClass, io, report);
  if (!page || io.closed?.()) return null;
  const {data:rg,w,h,meta} = page;
  // (with rings the map is a quarter of an atlas, night_rings.js fills the others)
  const rings = shared.uNightInsets && meta.rings, side = rings ? 2 * w : w;
  let data = rg;
  if (rings) { data = new Uint8Array(side * side * 2); for (let y = 0; y < h; y++) data.set(rg.subarray(y * w * 2, (y + 1) * w * 2), y * side * 2); }
  const t = new THREE.DataTexture(data, side, side, THREE.RGFormat, THREE.UnsignedByteType);
  t.flipY = false;   // row 0 = north (box minZ), like the other terrain textures
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 2;
  t.needsUpdate = true;
  try { renderer.initTexture(t); } catch { /* uploaded at first use */ }
  function transform(value, [x0, z0, x1, z1]) {
    value.set(1 / (x1 - x0), 1 / (z1 - z0), -x0 / (x1 - x0), -z0 / (z1 - z0));
  }
  transform(shared.uNightXform.value, meta.box);
  if (rings) {
    const u = shared.uNightInsets.value;
    u[2].set(0, 0, meta.rows / meta.size, 0);
    if (meta.coast) coastRows(meta.coast).forEach((row, i) => u[3 + i].set(...row));
    const inset = io.inset && {
      near:io.inset.near,
      load:()=>nightPage(io.inset.base, io.inset.device, io, ()=>{}),
    };
    if (io.inflated) t.userData.rings = createNightRings({ base: io.ringBase || base, meta, atlas: t, renderer, uniforms: u, load: io.inflated, inset });
  }
  const current = lamps = { data, side, w, h: rings ? Math.round(h * meta.rows / meta.size) : h, box: meta.box, region:io.region, rings:t.userData.rings };
  t.addEventListener('dispose', () => {
    if (lamps === current) lamps = null;
    if (current.rings && current.rings === globalThis.__gkNightGround?.rings) report('released');
    current.rings?.dispose();
  });
  shared.uNightTex.value = t;
  report('loaded', w, h, t.userData.rings || null);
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
  vec2 nGx = dFdx(vSfWorld.xz), nGy = dFdy(vSfWorld.xz);
  if (sfLandA > 0.0) {   // (open water has no lamps: the map is not read there)
  float nPx = max(sqrt(length(nGx) * length(nGy)), 0.25);
  vec2 nl = sfNightAt(vSfWorld.xz, nGx, nGy, nPx);
  nl *= nl;
#ifdef SF_NIGHT_STREETS
  // near: the same contrast. Where a pixel covers more than a street the mip levels have averaged lamps and dark blocks: the
  // threshold would put them out, and an even glow is no city either. There the light is broken up into points of about two
  // pixels: the detail texture's grain at the power of two next to the pixel's size on the ground, two octaves blended
  // (fixed to the ground, so the points stay where they are while the camera moves)
  // (close by, where the map is drawn smooth: as much light from narrow and from wide streets as the straight blend gave)
  float nf = smoothstep(1.5, 7.0, nPx);
  nl = mix(mix(smoothstep(0.10, 0.75, nl), pow(smoothstep(0.0, 0.70, nl), vec2(1.6)), sfNightNear), clamp((nl - 0.012) * 1.9, 0.0, 1.0), nf);
  if (nf > 0.0 && nl.r + nl.g > 0.004) {
    float nO = log2(nPx), nS = exp2(floor(nO)) * 512.0;
    vec2 nG = mix(textureGrad(uDetailTex, vSfWorld.xz / nS, nGx / nS, nGy / nS).rb, textureGrad(uDetailTex, vSfWorld.xz / (2.0 * nS), nGx / (2.0 * nS), nGy / (2.0 * nS)).rb, fract(nO));
    nl *= mix(1.0, 0.20 + 15.0 * smoothstep(0.58, 0.88, nG.x) * smoothstep(0.15, 0.85, nG.y), nf);
  }
#else
  nl = smoothstep(0.12, 0.9, nl);   // contrast: streets read as lines, empty hills go dark (Fable review)
#endif
  vec3 lamp = nl.r * vec3(1.0, 0.62, 0.28) + nl.g * vec3(1.0, 0.90, 0.78) * 0.5;
  totalEmissiveRadiance += (min(diffuseColor.rgb, vec3(0.20)) + 0.06) * lamp * SF_NIGHT_GAIN * sfLandA;   // (pale shore albedo capped: no milky band)
  }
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
#ifdef SF_NIGHT_ATLAS
uniform vec4 uNightInsets[6];
mat2 sfNightTurn;   // metres on the ground to the picture, in the square that was chosen
#endif
vec3 sfNightUV(vec2 xz) {
  vec2 uv = xz * uNightXform.xy + uNightXform.zw;
  float covered = sfNightIn(uv);
#ifdef SF_NIGHT_ATLAS
  // A country: its own small picture in the first quarter, two finer squares around the camera in others (night_rings.js).
  // Keep the last 1% as a mip gutter for low-resolution water reflections.
  if (uNightInsets[2].z > 0.0) {
    vec2 part = vec2(0.5, 0.5 * uNightInsets[2].z), size = uNightXform.xy * part;
    uv = clamp(uv, 0.0, 1.0) * part;
    vec2 p = xz * uNightInsets[1].xy + uNightInsets[1].zw;
    if (uNightInsets[2].y > 0.0 && all(lessThan(abs(p - 0.5), vec2(0.49)))) { uv = (p + vec2(mod(uNightInsets[2].y, 2.0), floor(uNightInsets[2].y * 0.5))) * 0.5; size = uNightInsets[1].xy * 0.5; }
    p = xz * uNightInsets[0].xy + uNightInsets[0].zw;
    if (uNightInsets[2].x > 0.0 && all(lessThan(abs(p - 0.5), vec2(0.49)))) { uv = (p + vec2(mod(uNightInsets[2].x, 2.0), floor(uNightInsets[2].x * 0.5))) * 0.5; size = uNightInsets[0].xy * 0.5; }
    sfNightTurn = mat2(size.x, 0.0, 0.0, size.y);
    // Menderes follows a diagonal strip in the unused margin of the country's quarter.
    vec3 w = vec3(xz, 1.0);
    vec2 coast = vec2(dot(w, uNightInsets[3].xyz), dot(w, uNightInsets[4].xyz));
    if (uNightInsets[5].z > 0.0 && all(lessThan(abs(coast - 0.5), vec2(0.48)))) {
      uv = coast * uNightInsets[5].zw + uNightInsets[5].xy;
      sfNightTurn = mat2(vec2(uNightInsets[3].x, uNightInsets[4].x) * uNightInsets[5].zw, vec2(uNightInsets[3].y, uNightInsets[4].y) * uNightInsets[5].zw);
    }
  } else sfNightTurn = mat2(uNightXform.x, 0.0, 0.0, uNightXform.y);
#endif
  return vec3(uv, covered);
}
// Where a texel (24 m in Turkey's fine square) covers many pixels, the card's straight blend between texels makes stairs of every street that
// is not along the grid: a cubic one (B-spline, four reads) in its place, and what that takes from a street of one texel given back, half of it
// by the difference to the next mip level (all of it that way brought the stairs of that level in), the rest by the curve above. sfNightNear: how much of it, 1 from about ten pixels a texel on.
float sfNightNear;
vec2 sfNightSoft(vec2 uv) {
  vec2 s = vec2(textureSize(uNightTex, 0)), t = uv * s - 0.5, f = fract(t), i = t - f, r = 1.0 - f;
  vec2 w0 = r * r * r / 6.0, w3 = f * f * f / 6.0, g0 = w0 + (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, g1 = 1.0 - g0;
  vec4 c = vec4(i + 0.5 - w0 / g0, i + 1.5 + w3 / g1) / s.xyxy;
  vec2 v = ((textureLod(uNightTex, c.xy, 0.0) * g0.x + textureLod(uNightTex, c.zy, 0.0) * g1.x) * g0.y + (textureLod(uNightTex, c.xw, 0.0) * g0.x + textureLod(uNightTex, c.zw, 0.0) * g1.x) * g1.y).rg;
  return clamp(1.5 * v - 0.5 * textureLod(uNightTex, uv, 1.0).rg, 0.0, 1.0);
}
vec2 sfNightAt(vec2 xz, vec2 gx, vec2 gy, float px) {   // gx, gy: dFdx / dFdy of xz; px: metres a pixel covers
  vec3 p = sfNightUV(xz);
#ifdef SF_NIGHT_ATLAS
  float texels = length(sfNightTurn[0]);
#else
  float texels = uNightXform.x;
#endif
  sfNightNear = 1.0 - smoothstep(0.1, 0.35, px * texels * float(textureSize(uNightTex, 0).x));
  if (sfNightNear >= 1.0) return sfNightSoft(p.xy) * p.z;
#ifdef SF_NIGHT_ATLAS
  // (the squares lie in other quarters of the picture: from the jump of the coordinate at their edges the card took the smallest level,
  // a line of one or two pixels across the lights. The size of a pixel comes from the ground)
  vec2 v = textureGrad(uNightTex, p.xy, sfNightTurn * gx, sfNightTurn * gy).rg;
#else
  vec2 v = textureGrad(uNightTex, p.xy, gx * uNightXform.xy, gy * uNightXform.xy).rg;
#endif
  if (sfNightNear > 0.0) v = mix(v, sfNightSoft(p.xy), sfNightNear);
  return v * p.z;
}
vec2 sfNightLod(vec2 xz, float lod) { vec3 p = sfNightUV(xz); return textureLod(uNightTex, p.xy, lod).rg * p.z; }
#endif
`;
