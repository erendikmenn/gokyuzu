// W2 city: shared building material. The 4K facade/roof atlas (Cycles-rendered cells, see blender/city/facade_atlas.py)
// is split into texture-array layers so every cell tiles with hardware REPEAT and proper mipmaps; a MeshStandardMaterial
// is patched (onBeforeCompile) to sample albedo / (tint mask, roughness, window mask) / (normal xy, metalness) by the
// per-vertex layer index, apply the per-building tint through the tint mask and light windows at night.
import * as THREE from 'three';
import { assetData, isNetworkError } from '../core/assets.js';
import { ktx2EntryAsync, ktx2Wanted, loadKTX2, releaseAfterUpload } from '../core/ktx2-textures.js';
import { compressedTexture, nextWrite, uploadPart, uploadPicture } from '../core/gpu-bc.js';
import { decodePicture } from '../core/bitmap.js';
import { detectDevice, hardwareD3D11 } from '../core/gpu-device.js';
import { switchedOff } from '../core/switches.js';

async function loadPixels(url, size) {
  const blob = await assetData(url, 'blob');
  const bmp = await decodePicture(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, size, size);
  bmp.close?.();
  return g.getImageData(0, 0, size, size).data;
}

/** The atlas cells in the order of the array's layers: each once, then the ones to repeat behind them (state.spare: layers
 *  whose content a map replaces later, src/maps/world/city-regional.js). */
const cellOrder = (meta, spare = []) => [...meta.layers.keys(), ...spare];

function toArrayTexture(pixels, meta, srgb, anisotropy, spare) {
  const { grid, cell, size } = meta;
  const order = cellOrder(meta, spare), n = order.length;
  const data = new Uint8Array(cell * cell * 4 * n);
  const rowBytes = cell * 4;
  for (let l = 0; l < n; l++) {
    const gx = order[l] % grid, gy = Math.floor(order[l] / grid);
    for (let r = 0; r < cell; r++) {
      const src = ((gy * cell + r) * size + gx * cell) * 4;
      data.set(pixels.subarray(src, src + rowBytes), (l * cell + r) * rowBytes);
    }
  }
  const tex = new THREE.DataArrayTexture(data, cell, cell, n);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  // release the ~37 MB CPU copy once uploaded (anisotropy changes go straight to GL, see setAnisotropy)
  tex.onUpdate = () => { tex.image.data = null; tex.onUpdate = null; };
  return tex;
}

/** Change the anisotropic filtering of already-uploaded textures (arrays or plain) without re-uploading them. */
export function setAnisotropy(renderer, textures, value) {
  if (!renderer) return;
  // node path (WebGPURenderer): no raw GL. The value is stored, but three r187 applies a texture's anisotropy only when
  // it (re)uploads it (Sampler.update reacts to texture.version), so a live change takes effect at the next upload only:
  // a seam (docs/perf/webgpu-port.md)
  if (renderer.isWebGPURenderer) { const v = Math.max(1, Math.min(value, renderer.getMaxAnisotropy())); for (const t of textures) t.anisotropy = v; return; }
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!ext) return;
  const v = Math.max(1, Math.min(value, renderer.capabilities.getMaxAnisotropy()));
  for (const t of textures) {
    t.anisotropy = v;
    const wt = renderer.properties.get(t).__webglTexture;
    if (!wt) continue;
    const T = t.isDataArrayTexture || t.isCompressedArrayTexture ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    gl.bindTexture(T, wt);
    gl.texParameterf(T, ext.TEXTURE_MAX_ANISOTROPY_EXT, v);
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  renderer.state.reset();
}

/**
 * ?tex=ktx2 (src/core/ktx2-textures.js): the atlas as a KTX2 array texture (one layer per cell, mips from the encoder,
 * tools/textures/encode_ktx2.py), sampled exactly like the DataArrayTexture (same layer order, rows top-down, no
 * flipY). null when not listed / not loadable, or when the file does not match atlas.json: the caller slices the WebP.
 */
async function loadArrayKTX2(url, meta, srgb, anisotropy, ktx2Loader) {
  const entry = await ktx2EntryAsync(url);
  if (!entry) return null;
  const tex = await loadKTX2(entry, ktx2Loader, 'city');
  if (!tex) return null;
  if (!tex.isCompressedArrayTexture || tex.image.width !== meta.cell || tex.image.height !== meta.cell || tex.image.depth !== meta.layers.length || !!entry.srgb !== srgb) {
    console.warn('[city] KTX2 atlas does not match atlas.json, using the WebP', url);
    tex.dispose();
    return null;
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;   // (KTX2Loader leaves clamp)
  tex.minFilter = tex.mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return releaseAfterUpload(tex);
}

const PART = 2 ** 21;   // texels of a picture that are on the card at once in flight (11 MB with their mips)

/**
 * The atlas as block-compressed arrays (src/core/gpu-bc.js): the pictures go onto the card, whole or in flight by rows of cells, each
 * cell with its mip chain becomes a layer there (cells are powers of two on their own grid, so no mip mixes two of
 * them), and the uncompressed pictures are dropped: 59 instead of 235 MB for 44 cells, and no pixel passes through the page's
 * memory. Six channels are used (BC names; phones and tablets: ASTC / EAC): albedo (BC7), tint mask / roughness / window mask / metalness (BC7, four channels),
 * the normal's x and y (BC5). null: not possible, the caller slices the pictures as before.
 */
async function blockArrays(renderer, encoder, base, meta, anisotropy, gentle = false, spare = []) {
  const { grid, cell, size } = meta, order = cellOrder(meta, spare), n = order.length, levels = Math.log2(cell) + 1;
  if (!Number.isInteger(levels) || size > renderer.capabilities.maxTextureSize || (cell / 4) * n > renderer.capabilities.maxTextureSize) return null;
  const at = order.map((l) => [(l % grid) * cell, Math.floor(l / grid) * cell]);
  const load = (k) => assetData(base + meta.images[k], 'blob').then((b) => decodePicture(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const pictures = ['albedo', 'mat', 'nrm'].map(load);
  for (const p of pictures) p.catch(() => {});
  // A slow atlas requested under the loading screen can finish decoding
  // after takeoff. Check each picture when it is actually ready.
  const paced = typeof gentle === 'function' ? gentle : () => gentle;
  const whole = [], made = [];
  const up = async (p, srgb) => {
    const b = await p;
    if (b.width !== size || b.height !== size) throw new Error(`atlas picture is ${b.width} x ${b.height}, not ${size}`);
    const t = await uploadPicture(renderer, b, { colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace }, paced());
    whole.push(t);
    return t;
  };
  const array = (kind) => {
    const t = compressedTexture(kind, cell, cell, levels, n, encoder.family);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    made.push(t);
    return t;
  };
  const write = async (kind, from) => {
    const job = encoder.start(kind, from, { w: cell, h: cell, levels, at, gentle: paced() });
    await job.done;
    const t = array(kind);
    if (paced()) await job.copyPaced(t); else job.copyTo(t);   // (takeoff may have come during the encoding)
    job.free();
    return t;
  };
  // In flight a row of cells at a time: the uncompressed pictures are never on the card whole (171 MB for the last two), and the
  // arrays are written one after the other, level by level.
  const byRows = async (kinds, from, srgb) => {
    const images = await Promise.all(from), jobs = [];
    for (const b of images) if (b.width !== size || b.height !== size) throw new Error(`atlas picture is ${b.width} x ${b.height}, not ${size}`);
    try {
      for (const [kind] of kinds) jobs.push(encoder.collect(kind, { w: cell, h: cell, levels, count: n }));
      const high = Math.min(size, Math.max(1, Math.floor(PART / size / cell)) * cell);   // (small atlases: several rows, or all)
      for (let top = 0; top < size; top += high) {
        const cells = at.flatMap(([x, y], i) => (y >= top && y < top + high ? [[i, x, y - top]] : []));
        if (!cells.length) continue;
        const strips = [];
        try {
          for (const b of images) strips.push(await uploadPart(renderer, b, { colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace }, top, Math.min(high, size - top)));
          for (const [k, [, ...which]] of kinds.entries()) await jobs[k].add(which.map((i) => strips[i]), cells);
        } finally { for (const t of strips) t.dispose(); }
      }
      for (const b of images) b.close();
      const out = [];
      for (const [k, [kind]] of kinds.entries()) {
        await nextWrite(renderer);   // (the read is 17 MB: not in the frame of the last array's large level)
        jobs[k].close();
        await jobs[k].done;
        const t = array(kind);
        await jobs[k].copyPaced(t);
        jobs[k].free();
        out.push(t);
      }
      return out;
    } finally { for (const job of jobs) job.free(); }
  };
  try {
    let tAlbedo;
    await pictures[0];
    if (paced()) [tAlbedo] = await byRows([['bc7s', 0]], [pictures[0]], true);
    else {
      const albedo = await up(pictures[0], true);
      tAlbedo = await write('bc7s', [albedo]);
      albedo.dispose();
    }
    await Promise.all(pictures);
    if (paced()) return [tAlbedo, ...await byRows([['bc7two', 0, 1], ['bc5', 1]], pictures.slice(1), false)];
    const mat = await up(pictures[1], false), nrm = await up(pictures[2], false);
    const [tMat, tNrm] = await Promise.all([write('bc7two', [mat, nrm]), write('bc5', [nrm])]);
    return [tAlbedo, tMat, tNrm];
  } catch (e) {   // (a later picture did not come: what the earlier ones became goes again)
    for (const t of made) t.dispose();
    throw e;
  } finally {
    for (const t of whole) t.dispose();
    for (const p of pictures) p.then((b) => b.close(), () => {});
  }
}

// The cloth of a flag, told by what tools/geo/tr/towns/kit.py turkish() gives it and no other surface of the city tiles has: its red,
// or white on one spot (SNOW) of the plain panels, which is layer 43.
const FLAG = `bool cityFlag(vec3 tint, vec2 uv, float layer) {
  return (tint.r > 0.9 && tint.g < 0.03 && tint.b < 0.05) || (min(min(tint.r, tint.g), tint.b) > 0.99 && abs(layer - 43.0) < 0.5 && abs(uv.x - 0.125) + abs(uv.y - 0.0625) < 2e-4);
}`;

/** Is another atlas beside the one in use too much for this machine? (A better one in flight, only because the line was slow.) */
export const tightMemory = (quality) => quality?.deviceClass === 'entry' || globalThis.navigator?.deviceMemory <= 4;

/** Night windows (docs/visual/gece.md "city"): set by city.js before the materials are made, night pages only. */
/** litSpread (San Francisco: 150 office towers side by side): each building its own lit share (6-45 %, most of them dark),
 *  brightness and tone of light, and whole floors out or left on, instead of one even chequer. */
export const cityMaterialState = { nightWin: false, winGain: 1.6, litSpread: false };

/** The global stream can load an atlas beside a regional one. Give each
 * request its own window settings before any asynchronous texture work. */
export async function createCityMaterial(renderer, base, anisotropy = null, ktx2Loader = null, encoderP = null, state = cityMaterialState) {
  const { nightWin, litSpread, winGain, streetBounce = false, gentleUpload = false, spare = [] } = state;
  const meta = await assetData(base + 'atlas.json', 'json');
  const aniso = Math.min(anisotropy || 16, renderer?.capabilities?.getMaxAnisotropy?.() || 8);
  const ktx2 = ktx2Wanted() && !spare.length;   // (a finished KTX2 array has no spare layers)
  const encoder = !ktx2 && await encoderP;   // (tested block encoder or null: src/core/gpu-bc.js textureEncoder)
  const packed = encoder ? await blockArrays(renderer, encoder, base, meta, aniso, gentleUpload, spare).catch((e) => { if (isNetworkError(e)) throw e; console.warn('[city] atlas not compressed', e); return null; }) : null;
  const slices = (from, m, a) => Promise.all(['albedo', 'mat', 'nrm'].map(async (k) => {
    const url = from + m.images[k], srgb = k === 'albedo';
    return (ktx2 && await loadArrayKTX2(url, m, srgb, a, ktx2Loader)) || toArrayTexture(await loadPixels(url, m.size), m, srgb, a, spare);
  }));
  const textures = packed || await slices(base, meta, aniso);
  const layers = cityMaterialLayers(textures, { nightWin, litSpread, winGain, streetBounce }, !!packed);
  const { uniforms } = layers;
  /** Another size of the same atlas (the player leaves the low preset): the arrays change places once the new ones are there.
   *  gone(): the city was left meanwhile, nobody would dispose the new ones. */
  const swap = async (from, gone = () => false) => {
    const m = await assetData(from + 'atlas.json', 'json'), a = textures[0].anisotropy;
    const next = packed ? await blockArrays(renderer, encoder, from, m, a, true, spare) : await slices(from, m, a);
    if (!next) return;
    if (gone()) { for (const t of next) t.dispose(); return; }
    if (textures[0].anisotropy !== a) setAnisotropy(renderer, next, textures[0].anisotropy);   // (the quality changed meanwhile)
    const old = textures.splice(0, 3, ...next);
    [uniforms.tCityAlbedo.value, uniforms.tCityMat.value, uniforms.tCityNrm.value] = next;
    for (const t of old) t.dispose();
  };
  return { ...layers, meta, swap };
}

/** Build the same shader and per-city uniforms for any resolution of the atlas.
 * Every caller owns its texture arrays. No network or global settings here. */
export function cityMaterialLayers(textures, { nightWin, litSpread, winGain, streetBounce = false }, packed = false) {
  const [tAlbedo, tMat, tNrm] = textures;
  const uniforms = {
    tCityAlbedo: { value: tAlbedo },
    tCityMat: { value: tMat },
    tCityNrm: { value: tNrm },
    uCityNight: { value: 0 },            // 0 = day, 1 = night (window lights)
    uCityNormalScale: { value: 1.0 },
  };
  const make = (far) => {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0, envMapIntensity: 1.0 });
  material.name = far ? 'city_atlas_far' : 'city_atlas';
  const spread = nightWin && litSpread;
  if (nightWin) material.defines = { CITY_NIGHT_WIN: 1, CITY_WIN_GAIN: winGain.toFixed(3), ...(spread && { CITY_LIT_SPREAD: 1 }) };
  if (nightWin && streetBounce) material.defines.CITY_STREET_BOUNCE = 1;
  if (packed) material.defines = { ...material.defines, CITY_PACKED: 1 };   // (metalness: the material map's fourth channel)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aFacade;
attribute vec2 aLayer;
attribute vec4 aTint;
varying vec2 vFacade;
varying float vLayer;
varying float vSeed;
varying vec3 vTint;
varying vec3 vCityWorld;
${FLAG}
#ifdef CITY_NIGHT_WIN
flat varying uint vSeedU;
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef CITY_NIGHT_WIN
vSeedU = floatBitsToUint(aLayer.y);
#endif
vFacade = aFacade;
vLayer = aLayer.x;
vSeed = aLayer.y;
vTint = aTint.rgb;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
#ifdef USE_BATCHING
vCityWorld = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).xyz;   // (a batched tile: its own matrix too)
#else
vCityWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`)
      // (a flag: its shadow is looked up above it, or one side of the cloth lies in the shadow of the other)
      .replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
if (cityFlag(aTint.rgb, aFacade, aLayer.x)) vSunShadowWorldPosition.y += 16.0;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray tCityAlbedo;
uniform sampler2DArray tCityMat;
uniform sampler2DArray tCityNrm;
uniform float uCityNight;
uniform float uCityNormalScale;
varying vec2 vFacade;
varying float vLayer;
varying float vSeed;
varying vec3 vTint;
varying vec3 vCityWorld;
${FLAG}
vec4 cityMat;
vec4 cityNrm;
#ifdef CITY_NIGHT_WIN
flat varying uint vSeedU;
#endif
float cityHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
#ifdef CITY_NIGHT_WIN
float cityHashU(uint a, uint b, uint c) {   // (lowbias32 of a mixed key -> [0,1))
  uint h = a * 0x9e3779b9u ^ b * 0x85ebca6bu ^ c * 0xc2b2ae35u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return float(h >> 8) * (1.0 / 16777216.0);
}
vec3 cityWinCells(vec2 cc, float lvl, uint bs, float litShare) {
  uvec2 ci = uvec2(ivec2(floor(cc / exp2(lvl))) + 32768);
  uint k = ci.x * 65536u + ci.y, l = uint(lvl) * 4u;
  float h1 = cityHashU(bs, k, l + 1u), h2 = cityHashU(bs, k, l + 2u), h3 = cityHashU(bs, k, l + 3u);
  vec3 wc = h2 < 0.70 ? vec3(1.0, 0.62, 0.32) : h2 < 0.90 ? vec3(1.0, 0.84, 0.64) : vec3(0.78, 0.86, 1.0);
  return step(h1, litShare) * wc * mix(0.25, 1.6, h3 * h3);
}
#endif`)
      .replace('#include <map_fragment>', `
vec3 cityUV = vec3(vFacade.x, -vFacade.y, floor(vLayer + 0.5));
vec4 cityAlb = texture(tCityAlbedo, cityUV);
cityMat = texture(tCityMat, cityUV);
cityNrm = texture(tCityNrm, cityUV);
#ifdef CITY_PACKED
cityNrm.b = cityMat.a;
#endif
vec3 cityTint = mix(vec3(1.0), vTint, cityMat.r);
diffuseColor.rgb *= cityAlb.rgb * cityTint;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(cityMat.g, 0.04, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = cityNrm.b;`)
      // a flag: cloth without a sheen, which turned the red salmon beside a low sun; crescent and star as white on the side away from the sun
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
if (cityFlag(vTint, vFacade, vLayer)) {
  material.specularColor = material.specularColorBlended = vec3(0.0); material.specularF90 = 0.0;
#if NUM_SUN_LIGHTS > 0
  if (vTint.g > 0.5) normal = normalize(normal + sunLights[0].direction);
#endif
}`)
      .replace('#include <normal_fragment_maps>', far ? '' : `{
  vec2 nxy = cityNrm.rg * 2.0 - 1.0;
  float fade = uCityNormalScale * clamp(1.0 - length(vViewPosition) / 900.0, 0.0, 1.0);
  nxy *= fade;
  vec3 mapN = vec3(nxy, sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vFacade), st1 = dFdy(vFacade);
  vec3 N = normal;
  vec3 q1perp = cross(q1, N), q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
  if (fade > 0.001 && scale > 0.0) normal = normalize(mat3(T * scale, B * scale, N) * mapN);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef CITY_NIGHT_WIN
// night windows (docs/visual/gece.md "city"): per building a lit share of 25-35 %, per window cell ~70 % warm / 20 %
// neutral / 10 % cool and a brightness spread; integer hash (no sin() banding on phones). Distance: where a window cell
// gets smaller than a pixel the cells are merged 2x2 per level (log2 of the cell's pixel size, two levels blended) with
// the same lit share, so the lit area and its energy stay the same while the dots stay ~1 px and stable, instead of
// sparkling (a079b0f) or turning into an evenly lit beige facade (a pure average).
if (uCityNight > 0.0) {
  float win = smoothstep(0.05, 0.35, cityMat.b);
  uint bs = vSeedU;   // (flat: bit-exact per building)
  float litShare = 0.25 + 0.10 * cityHashU(bs, 0u, 7u);
  vec2 cc = vFacade * vec2(2.0, 4.0);
#ifdef CITY_LIT_SPREAD
  float own = cityHashU(bs, 0u, 7u);
  litShare = 0.06 + 0.39 * own * own;
  float fl = cityHashU(bs, uint(int(floor(cc.y)) + 32768), 11u), seen = clamp(1.5 - fwidth(cc.y), 0.0, 1.0);   // (floors: while they can be told apart)
  litShare *= mix(1.0, fl < 0.3 ? 0.15 : fl > 0.94 ? 2.6 : 1.18, seen);
  win *= mix(0.55, 1.15, cityHashU(bs, 1u, 7u));
#endif
  float lv = max(log2(max(fwidth(cc.x), fwidth(cc.y)) * 1.5), 0.0);
  float l0 = floor(lv);
  vec3 e = mix(cityWinCells(cc, l0, bs, litShare), cityWinCells(cc, l0 + 1.0, bs, litShare), fract(lv));
#ifdef CITY_LIT_SPREAD
  e *= mix(vec3(1.08, 0.94, 0.78), vec3(0.86, 1.0, 1.16), cityHashU(bs, 2u, 7u));
#endif
#ifdef CITY_STREET_BOUNCE
  // Keep the moonlit silhouette and the warm return on the lower floors.
  // Up is transformed into view space, as is the physical shading normal.
  float up = clamp(dot(normal, viewMatrix[1].xyz), 0.0, 1.0);
  float low = exp2(-0.74 * abs(vFacade.y));
  float wash = (1.0 - up) * (0.19 + 0.81 * low) * (0.4 + 0.6 * cityHashU(bs, 4u, 13u));
  vec3 sky = vec3(0.024, 0.032, 0.046) * (0.74 + 0.36 * up);
  vec3 bounce = vec3(0.157, 0.092, 0.045) * wash;
  totalEmissiveRadiance += (diffuseColor.rgb + 0.021) * (sky + bounce) * uCityNight;
  // Retain the SF window masks and per-floor variation. At a distance a
  // merged office cell should not turn into a single saturated yellow dot.
  float farWindow = smoothstep(0.5, 3.0, lv);
  e *= mix(vec3(1.0, 0.93, 0.91), vec3(0.68, 0.98, 1.36), cityHashU(bs, 9u, 21u));
  e = mix(e, litShare * vec3(0.47, 0.37, 0.26), 0.46 * farWindow);
#endif
  totalEmissiveRadiance += e * win * uCityNight * CITY_WIN_GAIN;
}
#else
if (uCityNight > 0.0 && cityMat.b > 0.05) {
  float cell = cityHash(floor(vFacade * vec2(2.0, 4.0)) + vSeed * 91.7);
  float on = step(cell, cityMat.b * 0.7) * uCityNight;
  totalEmissiveRadiance += on * vec3(1.0, 0.78, 0.5) * 1.6 * cityAlb.rgb * 4.0;
}
#endif`);
  };
  material.customProgramCacheKey = () => (far ? 'city_atlas_far_v1' : 'city_atlas_v1') + (nightWin ? '_nw' : '') + (spread ? '_sp' : '') + (packed ? '_bc' : '') + (nightWin && streetBounce ? '_lamps' : '');
  material.userData.uniforms = uniforms;   // (node path: src/world-sf/node/city.js)
  return material;
  };
  // near (L0): full shading incl. the atlas normal map; far (L1-L3, > 1.3 km): no normal-map TBN work
  // (materialFarBatch: the far shading for the far-tile BatchedMesh, src/world-sf/city.js; its own instance, as one
  // material drawn by batched and plain meshes alike would switch programs every object)
  const material = make(false), materialFar = make(true), materialFarBatch = make(true);
  return { material, materialFar, materialFarBatch, uniforms, textures };
}

let halves = null;   // whole number → the same as a half float
/**
 * Whole numbers of 16 bits as half floats: the same bytes, the same numbers (up to 2,048), written over the old ones. Direct3D 11 reads unscaled
 * whole numbers with another vertex shader than the one linked ahead, and Chrome compiles that at the first draw, on the thread every drawing
 * command waits for (17-35 ms on a Radeon, per program). Half floats it reads as they are.
 */
export function asHalves(a) {
  if (!a || !(a.array instanceof Uint16Array) || a.normalized || a.isFloat16BufferAttribute || a.isInterleavedBufferAttribute) return a;
  const A = a.array;
  for (let i = 0; i < A.length; i++) if (A[i] > 2048) return a;
  halves ??= Uint16Array.from({ length: 2049 }, (_, i) => THREE.DataUtils.toHalfFloat(i));
  for (let i = 0; i < A.length; i++) A[i] = halves[A[i]];
  a.isFloat16BufferAttribute = true;   // (three's word for it)
  return a;
}

/** Rename the glTF attributes of a city tile geometry to the material's custom names. */
export function prepareCityGeometry(geo, device = detectDevice()) {
  const ren = (from, to) => { const a = geo.getAttribute(from); if (a) { geo.setAttribute(to, a); geo.deleteAttribute(from); } };
  ren('uv', 'aFacade');
  ren('uv2', 'aLayer');
  if (hardwareD3D11(device) && !switchedOff('halves', device)) asHalves(geo.getAttribute('aLayer'));   // (layer up to 43, seed up to 255 on the maps of İstanbul and Türkiye)
  ren('color', 'aTint');   // COLOR_0: normalized RGBA8 tint multiplier
  for (const k of Object.keys(geo.attributes)) if (/^color_\d|^_/.test(k)) geo.deleteAttribute(k);
}
