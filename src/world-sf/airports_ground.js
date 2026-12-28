// W4 airports: draped pavement surfaces (runway, blast pad, shoulder, taxiway, apron) and paint markings.
// Geometry comes from tools/geo/airports_build.py (<icao>.bin, x/z relative to the airport origin); heights are sampled
// from ctx.terrain.getHeight per vertex. Log-depth aware depth bias keeps the layers ordered without z-fighting.
import * as THREE from 'three';
import { NearInstances, standing, thinCaster } from '../core/near-instances.js';
import { viewCells } from '../core/view-cells.js';
import { fieldNight, fieldReceiver } from './airfield-night.js';
import { lightRamp } from './airfield-ramp.js';
import { holdInscriptions } from './airfield-inscriptions.js';
import { assetBitmap, isNetworkError, reportLoadFailure, retryDelay } from '../core/assets.js';
import { compressInto, textureEncoder } from '../core/gpu-bc.js';
import { ktx2EntryAsync, ktx2Wanted, loadKTX2, releaseAfterUpload } from '../core/ktx2-textures.js';

/** The active map's airport files (createAirports sets them): base = <assets>/airports/, tex = ground textures, props = props GLB. */
export const airportFiles = { base: 'assets/sf/airports/', tex: 'assets/sf/airports/tex/', props: 'assets/sf/airports/props.glb' };

// ---------------------------------------------------------------- shared helpers
export function readArrays(meta, buf) {
  const T = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, u8: Uint8Array, i16: Int16Array };
  const out = {};
  for (const [k, [off, n, t]] of Object.entries(meta.arrays)) out[k] = new T[t](buf, off, n);
  return out;
}

/** Metres of height a layer is given with reversed z. Paint gets 2 cm more: its long triangles cut through the bumps of the runway under them, and the
 *  first 30 to 150 m of the edge lines were missing at Istanbul Airport (more of them with log depth). */
export const liftOf = (layer) => 0.008 * layer + (layer > 4 ? 0.02 : 0);

/** Patch a built-in material so its fragments are pulled toward the camera by a relative amount and a few centimetres (log
 *  depth), by the same relative amount in clip z plus some height, liftOf (reversed z: keeps early z; a pull in metres along the
 *  view ray is not linear in clip space, a height is) or polygonOffset (linear depth; without effect in the other two, see
 *  src/core/float-depth-target.js). layer: 1 = lowest (shoulder) … 5 = paint. */
export function depthBias(mat, layer, onCompile) {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1 * layer;
  mat.polygonOffsetUnits = -4 * layer;
  const scale = 1 - 6e-5 * layer;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
#if defined( USE_REVERSED_DEPTH_BUFFER )
  gl_Position += projectionMatrix * vec4( viewMatrix[ 1 ].xyz * ${liftOf(layer).toFixed(3)}, 0.0 );   // (close by, 6e-5 of the distance is less than the rounding of far vertices)
  gl_Position.z /= ${scale.toFixed(7)};   // NDC z ≈ near / d (d ≪ far): ≈ d * scale, fading to 0 at far; linear in clip space (planar, any w sign)
#endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <logdepthbuf_fragment>', `
#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
  gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( max( 1.0, vFragDepth * ${scale.toFixed(7)} - ${(0.04 * layer).toFixed(3)} ) ) * logDepthBufFC * 0.5;
#endif`);
    if (onCompile) onCompile(shader);
  };
  mat.customProgramCacheKey = () => `apt-bias-${layer}-${mat.name}`;
  return mat;
}

let texCache = null;
let texOpts = null;
/** Fill `t` with the image at url (versioned, retried); after a lost connection it tries again later. Until then the
 *  texture has no image (three.js skips the upload), like a THREE.TextureLoader texture that is still loading.
 *  Decoded off the main thread (an <img> is decoded synchronously at upload: 2048² JPEGs, ~20-40 ms each, 4x that on
 *  a phone) and cut to the device class's size (groundTextures). */
function loadInto(t, url, fails = 0, rank = 0) {
  return Promise.all([assetBitmap(url, { maxSize: texOpts.maxSize }), texOpts.encoder]).then(async ([{ image, flipY, from }, encoder]) => {
    if ((t.userData.gkRank ?? -1) > rank) { if (image.close) image.close(); return; }   // the full-size image came first
    t.userData.gkRank = rank;
    if (encoder && image.close && (image.width & 3) === 0 && (image.height & 3) === 0) {   // (in blocks: a quarter of the memory)
      if (from[0] !== image.width) t.userData.downscaledFrom = from;
      t.flipY = flipY;
      // (encoding takes a while: a small copy that ends after the full-size picture has come must not replace it)
      if (await compressInto(texOpts.renderer, encoder, t, image, texOpts.inFlight(), () => t.userData.gkRank === rank)) t.dispatchEvent({ type: 'groundready' });
      return;
    }
    // a bigger image than the one on the GPU: three.js allocated the texture's storage for the old size once
    // (texStorage2D) and would only sub-upload into it (INVALID_VALUE); dispose() drops the GL texture, the next draw
    // allocates it anew at the new size (the materials keep this Texture object). The size is remembered here: the GPU
    // guard's image release (src/core/gpu-textures.js) may have dropped the uploaded image by then.
    const size = `${image.width}x${image.height}`;
    if (t.userData.gkSize && t.userData.gkSize !== size) t.dispose();
    t.userData.gkSize = size;
    const old = t.image;
    t.image = image; t.flipY = flipY;
    if (old && old !== image && old.close) old.close();   // (the 1024² copy, if still held: nothing refers to it any more)
    if (from[0] !== image.width) t.userData.downscaledFrom = from;
    t.needsUpdate = true;
    t.dispatchEvent({ type: 'groundready' });
  }).catch((e) => {
    reportLoadFailure('airports', url, e);
    if (isNetworkError(e)) return new Promise((r) => setTimeout(r, retryDelay(fails + 1))).then(() => loadInto(t, url, fails + 1, rank));
  });
}
/**
 * ?tex=ktx2 (src/core/ktx2-textures.js): `t` is a CompressedTexture holder (the materials keep this object); once the
 * manifest has loaded, a listed file's KTX2 levels are moved into it. The encoder stored these files flipped (the JPEGs
 * upload with flipY, a compressed upload ignores it), so the same UV reads the same texel. Unlisted, too large for the
 * device's cap, or failed: the holder turns back into a plain texture and `fallback` loads the JPEG (the holder was never
 * uploaded as compressed: version 0 until then). Deciding after the manifest has loaded keeps the KTX2 / JPEG choice
 * independent of request timing.
 */
function loadIntoKTX2(t, url, max, loader, fallback) {
  const toPlain = () => {
    t.isCompressedTexture = false;
    t.generateMipmaps = true;
    t.mipmaps = [];
    t.image = null;
    fallback();
  };
  ktx2EntryAsync(url).then(async (entry) => {
    if (!entry || !entry.flipped || (max && Math.max(entry.width, entry.height) > max)) return toPlain();
    const k = await loadKTX2(entry, loader && loader.ktx2, 'airports');
    if (!k || k.isCompressedArrayTexture || k.image.width !== entry.width || k.image.height !== entry.height) {
      if (k) k.dispose();
      return toPlain();
    }
    t.mipmaps = k.mipmaps;
    t.image = k.image;
    t.format = k.format;
    t.type = k.type;
    t.minFilter = k.mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.userData.ktx2 = k.userData.ktx2;
    t.userData.gkSize = `${k.image.width}x${k.image.height}`;
    releaseAfterUpload(t);
    t.needsUpdate = true;
    t.dispatchEvent({ type: 'groundready' });
  }).catch((e) => {
    console.warn('[airports] KTX2', url, (e && e.message) || e);
    if (t.isCompressedTexture && !t.version) toPlain();
  });
}

/** The 2048² original of a ground texture that started with its 1024² copy (see groundTextures): requested once the
 *  game is playable, one texture at a time, so each re-upload (16 MB + mips) lands in a different frame. */
const upgrades = [];
let upgrading = false;
function upgradeLater(t, url, ctx) {
  upgrades.push([t, url]);
  if (upgrading) return;
  upgrading = true;
  const step = () => {
    if (!ctx.playable) { setTimeout(step, 500); return; }
    const next = upgrades.shift();
    if (!next) { upgrading = false; return; }
    loadInto(next[0], next[1], 0, 1).finally(() => setTimeout(step, 400));
  };
  setTimeout(step, 1500);
}
/** Ground textures, each loaded on first use (an airport only downloads what its pavements use). */
export function groundTextures(loader, renderer, quality = null, ctx = null) {
  if (texCache) return texCache;
  // phones, tablets and the low preset: 1024² (5.3 instead of 21 MB each, 8 mm per texel on an 8 m asphalt tile); others
  // the files' 2048² unless their texture cap is lower (software rendering)
  const cls = quality && quality.deviceClass, cap = quality && quality.textureMaxSize;
  const max = cls === 'phone' || cls === 'tablet' || (quality && quality.id === 'low' && !(cap < 1024)) ? 1024 : cap && cap < 2048 ? cap : 0;
  texOpts = { renderer, encoder: textureEncoder(renderer, quality), aniso: renderer ? renderer.capabilities.getMaxAnisotropy() : 8, maxSize: max, inFlight: () => !!(ctx && ctx.playable) };
  // phones / tablets download the 1024² copies of packs.json (tools/assets/packs.mjs) where the originals are larger
  const pack = ctx && ctx.assets && ctx.packs && ctx.packs.airports && ctx.packs.airports.groundMobile;
  const gm = max === 1024 && pack;
  const fromPack = new Set(gm ? gm.files : []);
  texOpts.full = cls !== 'phone' && cls !== 'tablet' && gm && !(cap && cap < 2048) ? (made) => {   // (fullGround)
    fromPack.clear();
    texOpts.maxSize = 0;
    for (const [name, t] of made) if (gm.files.includes(name)) upgradeLater(t, urlOf(name), ctx);
  } : null;
  const urlOf = (name) => (fromPack.has(name) ? ctx.assets + gm.dir + name : airportFiles.tex + name);
  // Other classes start with those 1024² copies too and load the 2048² originals once the game is playable: the ground
  // textures of the spawn airport were 3.1 MB of the start's 12–15 MB and shared the line with the airport's own
  // props.glb, which the start waits for (slow 4G: props.glb took 21 s); the copies are 0.9 MB. The first seconds show
  // the pavement at 8 instead of 4 mm per texel, then the same picture as before. ?groundfull=1: originals from the start.
  const later = !gm && max === 0 && pack && ctx.packs.airports.groundMobile.files && !/[?&]groundfull=1\b/.test((typeof location !== 'undefined' && location.search) || '')
    ? new Set(pack.files) : null;
  const firstUrl = (name) => (later && later.has(name) ? ctx.assets + pack.dir + name : urlOf(name));
  const FILES = {
    asphaltRwy: ['asphalt_rwy.jpg', true], asphaltTwy: ['asphalt_twy.jpg', true], shoulder: ['shoulder.jpg', true],
    concrete: ['concrete.jpg', true], concreteRwy: ['concrete_rwy.jpg', true],
    macro: ['macro.jpg', false], rubber: ['rubber.jpg', false], paint: ['paintwear.jpg', false], detailN: ['detail_n.jpg', false],
  };
  texCache = {};
  texOpts.made = new Map();
  for (const [key, [name, srgb]] of Object.entries(FILES)) {
    let t = null;
    Object.defineProperty(texCache, key, {
      enumerable: true,
      get() {
        if (!t) {
          const plain = (tex) => {
            loadInto(tex, firstUrl(name));
            if (later && later.has(name)) upgradeLater(tex, urlOf(name), ctx);
          };
          if (ktx2Wanted()) {   // the final size at once (no 1024² first view: a compressed upload costs no frame time)
            t = new THREE.CompressedTexture([], 0, 0);
            t.generateMipmaps = false;
            const holder = t;
            loadIntoKTX2(holder, urlOf(name), max, loader, () => plain(holder));
          } else {
            t = new THREE.Texture();
            plain(t);
          }
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          if (key === 'detailN') t.repeat.set(4, 4);      // one texture for every surface: 2 m on the runways (8 m tiles), whichever is built last
          t.anisotropy = texOpts.aniso;
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          texOpts.made.set(name, t);
        }
        return t;
      },
    });
  }
  return texCache;
}
/** The player leaves the low preset during a flight: the 2048² originals follow, one after the other. */
export function fullGround(quality) {
  const full = texOpts && texOpts.full;
  if (!full || !quality || quality.id === 'low') return;
  texOpts.full = null;
  full(texOpts.made);
}

// Pavement tone and paint wear are laid out in map coordinates. A field 1,400 km from the map's origin leaves a float
// only 12 cm there, so the shaders get the vertex relative to the field plus the field's place in the pattern: every
// texture they read repeats after 15,360 m (512, 512 / 7.3, 60 and 4 m), so the picture is the same.
const PATTERN = 15360;
const patternBase = ([x, z]) => new THREE.Vector2(x % PATTERN, z % PATTERN);

// The layers lie 3 to 9 cm above the ground they follow, so that no soil shows through from afar, where the ground is
// coarser. The wheels stand on the ground itself, and from close by that height hid the lower part of every tyre: near
// the camera, where the ground is drawn at full detail, a layer therefore sinks to 2 or 3 cm (LAYERS.near). The step is
// spread over 370 m, so a long triangle and the paint on it bend alike (tests/airport-ground.test.mjs). Only where the
// triangles were split along the ground for it (meta.fitted, tools/geo/tr/airfields-ground.mjs --fit): the aprons and
// taxiways of the older fields have bumps of a few centimetres between their vertices, so there just the even runways
// sink, with the paint on them (uSinkRw).
export const SINK = { from: 80, to: 450 };   // m from the camera: all the way down, as laid
const sinkVertex = (shader, amount = 'uSink') => {
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  transformed.y -= ${amount} * (1.0 - smoothstep(${SINK.from.toFixed(1)}, ${SINK.to.toFixed(1)}, length((modelViewMatrix * vec4(transformed, 1.0)).xyz)));`);
};

// GLSL shared by the pavement + paint shaders: rubber deposits in the touchdown zones, macro variation.
const RUBBER_GLSL = /* glsl */`
uniform sampler2D tMacro; uniform sampler2D tRubber; uniform float uMacroScale; uniform float uRubber;
varying vec4 vRw; varying vec2 vWxz;
float rubberAmount(vec4 rw) {
  vec2 gx = dFdx(rw.xy), gy = dFdy(rw.xy);
  if (rw.z < -1000.0 && rw.w < -1000.0) return 0.0;
  float at = abs(rw.x);
  float lat = 1.0 - smoothstep(4.0, 12.5, abs(at - 3.5) + 0.0 * at);
  lat = max(lat, 0.55 * (1.0 - smoothstep(0.0, 2.2, abs(at - 6.2))));
  float a = smoothstep(60.0, 260.0, rw.z) * (1.0 - smoothstep(550.0, 1250.0, rw.z));
  float b = smoothstep(60.0, 260.0, rw.w) * (1.0 - smoothstep(550.0, 1250.0, rw.w));
  float tail = 0.18 * (1.0 - smoothstep(1200.0, 2200.0, min(max(rw.z, 0.0), max(rw.w, 0.0))));
  float env = max(max(a, b), tail) * lat;
  if (env <= 0.0) return 0.0;   // (16 m from the centre line and beyond: half of a wide runway)
  float streak = textureGrad(tRubber, rw.xy / vec2(16.0, 128.0), gx / vec2(16.0, 128.0), gy / vec2(16.0, 128.0)).r;
  return clamp(env * (0.35 + 0.9 * streak), 0.0, 1.0) * uRubber;
}`;

function pavementMaterial({ name, map, tile, layer, rough, base, rubber = false, tint = 0xffffff, detailN, macroScale = 1 / 512, glow = 0 }) {
  const mat = new THREE.MeshStandardMaterial({ name, map, color: tint, roughness: rough, metalness: 0, emissive: glow, emissiveIntensity: 0 });
  if (detailN) { mat.normalMap = detailN; mat.normalScale = new THREE.Vector2(0.12, 0.12); }
  const t = groundTextures();
  const uniforms = { tMacro: { value: t.macro }, tRubber: { value: t.rubber }, uMacroScale: { value: macroScale }, uRubber: { value: rubber ? 1 : 0 }, uBase: { value: base }, uSink: { value: 0 } };
  depthBias(mat, layer, (shader) => {
    Object.assign(shader.uniforms, uniforms);
    sinkVertex(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aRw; uniform vec2 uBase; uniform float uSink; varying vec4 vRw; varying vec2 vWxz;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n vRw = aRw; vWxz = transformed.xz + uBase;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${RUBBER_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  float mac = texture2D(tMacro, vWxz * uMacroScale).r * 2.0 - 1.0;
  float mac2 = texture2D(tMacro, vWxz * uMacroScale * 7.3 + 0.37).r * 2.0 - 1.0;
  diffuseColor.rgb *= 1.0 + 0.30 * mac + 0.12 * mac2;
  float rub = ${rubber ? 'rubberAmount(vRw)' : '0.0'};
  ${rubber ? `// paving lanes (7.6 m wide, parallel to the runway): per-lane tone + thin joints; oily centre band
  float lane = floor((vRw.x + 60.0) / 7.62);
  float lh = fract(sin(lane * 12.9898 + floor(vRw.y / 400.0) * 3.1) * 43758.5453);
  diffuseColor.rgb *= 0.965 + 0.07 * lh;
  float lj = abs(fract((vRw.x + 60.0) / 7.62) - 0.5) * 7.62;
  diffuseColor.rgb *= 1.0 - 0.10 * (1.0 - smoothstep(3.70, 3.79, lj));
  float oil = 1.0 - smoothstep(0.6, 2.2, abs(vRw.x));
  vec2 oGx = dFdx(vRw.xy) / vec2(5.0, 60.0), oGy = dFdy(vRw.xy) / vec2(5.0, 60.0);
  if (oil > 0.0) oil *= 0.5 + 0.5 * textureGrad(tRubber, vRw.xy / vec2(5.0, 60.0), oGx, oGy).r;   // (a band of 4 m)
  diffuseColor.rgb *= 1.0 - 0.12 * oil;` : ''}
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.018, 0.02), rub * 0.85);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.62, rub * 0.8);`);
  });
  mat.userData.tile = tile;
  mat.userData.uniforms = uniforms;   // (node path: src/world-sf/node/airports.js)
  return mat;
}

function paintMaterial(layer, base, sink, sinkRw) {
  const t = groundTextures();
  const mat = new THREE.MeshStandardMaterial({ name: 'apt-paint', vertexColors: true, roughness: 0.58, metalness: 0 });
  const uniforms = { tMacro: { value: t.macro }, tRubber: { value: t.rubber }, uMacroScale: { value: 1 / 512 }, uRubber: { value: 1 }, uBase: { value: base }, tPaint: { value: t.paint }, uSink: { value: sink }, uSinkRw: { value: sinkRw } };
  depthBias(mat, layer, (shader) => {
    Object.assign(shader.uniforms, uniforms);
    sinkVertex(shader, '(max(aRw.z, aRw.w) > -1000.0 ? uSinkRw : uSink)');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aRw; uniform vec2 uBase; uniform float uSink; uniform float uSinkRw; varying vec4 vRw; varying vec2 vWxz;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n vRw = aRw; vWxz = transformed.xz + uBase;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${RUBBER_GLSL}\nuniform sampler2D tPaint;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float wear = texture2D(tPaint, vWxz / 4.0).r;
  float wear2 = texture2D(tMacro, vWxz / 60.0).r;
  float cover = clamp(wear * (0.75 + 0.5 * wear2), 0.0, 1.0);
  diffuseColor.rgb = mix(vec3(0.075, 0.075, 0.078), diffuseColor.rgb, 0.35 + 0.65 * cover);
  float rub = rubberAmount(vRw);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), rub * 0.8);`);
  });
  mat.userData.uniforms = uniforms;   // (node path: src/world-sf/node/airports.js)
  return mat;
}

// marking colour classes (see airports_lib.py): white, yellow, black, red, rubber, orange, green
const PAINT = [[0.74, 0.74, 0.72], [0.92, 0.55, 0.035], [0.012, 0.012, 0.012], [0.50, 0.018, 0.02], [0.03, 0.03, 0.03], [0.9, 0.25, 0.02], [0.03, 0.35, 0.08]];

// off: metres above the ground as laid; near: close to the camera (SINK)
export const LAYERS = {
  shoulder: { layer: 1, off: 0.03, near: 0.025 }, road: { layer: 1, off: 0.04, near: 0.03 },
  apron: { layer: 2, off: 0.05, near: 0.022 }, taxiway: { layer: 2, off: 0.05, near: 0.022 }, pad: { layer: 3, off: 0.06, near: 0.024 },
  blast: { layer: 3, off: 0.06, near: 0.024 }, runway: { layer: 4, off: 0.07, near: 0.027 }, runway2: { layer: 4, off: 0.07, near: 0.027 },
  marks: { layer: 5, off: 0.09, near: 0.047 },          // (2 cm above the runway near and far: their triangles differ, with less the paint has gaps)
};
const sinkOf = (key, fitted) => (fitted || key.startsWith('runway') ? LAYERS[key].off - LAYERS[key].near : 0);

/** Is a place (from the airport's origin) on one of its runways? */
function runwayTest(meta, ctx) {
  const list = (ctx.runways?.airports?.find((a) => a.icao === meta.icao)?.runways || []).map(({ ends: [p, q], width }) => {
    const L = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    return [p.x - meta.origin[0], p.z - meta.origin[1], (q.x - p.x) / L, (q.z - p.z) / L, L, width / 2];
  });
  return (x, z) => list.some(([px, pz, ux, uz, L, w]) => {
    const along = (x - px) * ux + (z - pz) * uz;
    return along > 0 && along < L && Math.abs((z - pz) * ux - (x - px) * uz) < w;
  });
}

/** Build all ground meshes of one airport. Returns { group, meshes } (group positioned at the airport origin). */
export async function buildGround(meta, A, ctx, opts = {}) {
  const { terrain } = ctx;
  // A single airport can have over 200,000 height samples. Only consult
  // the clock once per block, keeping the same vertex and triangle order.
  const { checkpoint } = opts;
  const [ox, oz] = meta.origin;
  const tex = groundTextures(ctx.loader, ctx.renderer, ctx.quality, ctx);
  const group = new THREE.Group();
  group.name = `apt-ground-${meta.icao}`;
  group.position.set(ox, 0, oz);
  const mil = meta.military;
  // Pavement cut to the finest ground lies as laid on the coarser ground of the light presets.
  const fitted = meta.fitted && !((ctx.quality?.terrainError ?? 1) > 1.2);
  // Fields with a published surface say so per layer (runway2: the runways whose surface differs from the main one);
  // the older ones are asphalt, concrete on the military base.
  const base = patternBase(meta.origin);
  const concrete = (key) => (meta.surface ? meta.surface[key] === 'concrete' : mil);
  const runway = (key) => {
    const c = concrete(key);
    return pavementMaterial({ name: 'apt-runway', map: c ? tex.concreteRwy : tex.asphaltRwy, tile: c ? 15.24 : 8, layer: 4, rough: 0.9, base, rubber: true, detailN: tex.detailN });
  };
  const gridRot = opts.gridRot || 0;
  const cr = Math.cos(gridRot), sr = Math.sin(gridRot);
  const MAT = {
    shoulder: () => pavementMaterial({ name: 'apt-shoulder', map: tex.shoulder, tile: 8, layer: 1, rough: 0.95, base, tint: 0xf2efe8 }),
    road: () => pavementMaterial({ name: 'apt-shoulder', map: tex.asphaltTwy, tile: 8, layer: 1, rough: 0.92, base, tint: 0xc4c6ca, glow: 0xffc27a }),   // (the shoulder's shader)
    apron: () => pavementMaterial({ name: 'apt-apron', map: tex.concrete, tile: 30.48, layer: 2, rough: 0.86, base, tint: mil ? 0xe8e8e2 : 0xffffff }),
    taxiway: () => pavementMaterial({ name: 'apt-taxiway', map: concrete('taxiway') ? tex.concrete : tex.asphaltTwy, tile: concrete('taxiway') ? 30.48 : 8, layer: 2, rough: 0.9, base }),
    pad: () => pavementMaterial({ name: 'apt-pad', map: tex.concrete, tile: 30.48, layer: 3, rough: 0.86, base, tint: 0xf4f2ec }),
    blast: () => pavementMaterial({ name: 'apt-blast', map: tex.asphaltTwy, tile: 8, layer: 3, rough: 0.93, base, tint: 0xd8d8d8 }),
    runway: () => runway('runway'),
    runway2: () => runway('runway2'),
  };
  const mats = {};
  for (const key of Object.keys(MAT)) if (A[`surf.${key}.p`]) { mats[key] = MAT[key](); mats[key].userData.uniforms.uSink.value = sinkOf(key, fitted); }
  const meshes = {};
  const height = (x, z) => terrain.getHeight(x, z);
  for (const key of ['shoulder', 'road', 'apron', 'taxiway', 'pad', 'blast', 'runway', 'runway2']) {
    const p = A[`surf.${key}.p`];
    if (!p) continue;
    const idx = A[`surf.${key}.i`];
    const n = p.length / 2;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), rw = new Float32Array(n * 4);
    const e = A[`surf.${key}.e`];
    if (e) rw.set(e);
    const tile = mats[key].userData.tile;
    const off = LAYERS[key].off;
    // whole tiles only: the joints stay where they are, the numbers stay small
    const u0 = Math.floor((ox * cr - oz * sr) / tile), v0 = Math.floor((ox * sr + oz * cr) / tile);
    for (let i = 0; i < n; i++) {
      if (checkpoint && (i & 4095) === 0) await checkpoint();
      const x = p[2 * i], z = p[2 * i + 1];
      pos[3 * i] = x; pos[3 * i + 1] = height(x + ox, z + oz) + off; pos[3 * i + 2] = z;
      if (e) {
        uv[2 * i] = e[4 * i] / tile; uv[2 * i + 1] = e[4 * i + 1] / tile;
      } else {
        rw[4 * i + 1] = -1;
        rw[4 * i + 2] = rw[4 * i + 3] = -5000;
        const wx = x + ox, wz = z + oz;
        uv[2 * i] = (wx * cr - wz * sr) / tile - u0; uv[2 * i + 1] = (wx * sr + wz * cr) / tile - v0;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aRw', new THREE.BufferAttribute(rw, 4));
    g.setIndex(new THREE.BufferAttribute(idx.length > 65535 * 3 || n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    if (checkpoint) await checkpoint();
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[key]);
    m.name = `apt-${key}`;
    m.userData.off = off;
    m.receiveShadow = true;
    m.renderOrder = -10 + LAYERS[key].layer;
    group.add(m);
    meshes[key] = m;
  }
  // ---- markings
  if (A['marks.p']) {
    if (checkpoint) await checkpoint();
    const c = A['marks.c'], n = A['marks.p'].length / 2;
    const indices = n > 65535 ? new Uint32Array(A['marks.i']) : new Uint16Array(A['marks.i']);
    const { p, idx } = holdInscriptions(meta.signs, A['marks.p'], c, indices);
    // Decode the quantised runway coordinates directly into the final attribute.
    const q = A['marks.e16'], k = meta.e16Scale || [0.01, 0.125, 0.2, 0.2];
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), rw = new Float32Array(n * 4);
    const normal = new Float32Array(n * 3);
    if (A['marks.e']) rw.set(A['marks.e']);
    else for (let i = 0; i < rw.length; i++) rw[i] = q[i] * k[i & 3];
    const onRunway = fitted ? null : runwayTest(meta, ctx);
    for (let i = 0; i < n; i++) {
      if (checkpoint && (i & 4095) === 0) await checkpoint();
      const x = p[2 * i], z = p[2 * i + 1];
      pos[3 * i] = x; pos[3 * i + 1] = height(x + ox, z + oz) + LAYERS.marks.off; pos[3 * i + 2] = z;
      // a taxi line that runs on over a runway sinks with the runway's paint, or it would lie on top of the stripes (no rubber there: x)
      if (onRunway && Math.max(rw[4 * i + 2], rw[4 * i + 3]) <= -1000 && onRunway(x, z)) { rw[4 * i] = 999; rw[4 * i + 2] = -999; }
      const pc = PAINT[c[i]] || PAINT[0];
      col[3 * i] = pc[0]; col[3 * i + 1] = pc[1]; col[3 * i + 2] = pc[2];
      normal[3 * i + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRw', new THREE.BufferAttribute(rw, 4));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    if (checkpoint) await checkpoint();
    g.computeBoundingSphere();
    const m = viewCells(ctx.renderer, g, paintMaterial(LAYERS.marks.layer, base, sinkOf('marks', fitted), sinkOf('marks', true)));
    m.name = 'apt-marks';
    if (m.cut) { const kinds = Uint8Array.from(c, (v, i) => v + (Math.max(rw[4 * i + 2], rw[4 * i + 3]) > -1000 ? 8 : 0)); m.userData.cut = (pause) => { delete m.userData.cut; return m.cut((v) => kinds[v], pause); }; }
    m.userData.off = LAYERS.marks.off;
    m.receiveShadow = true;
    m.renderOrder = -4;
    group.add(m);
    meshes.marks = m;
  }
  if (fieldNight(ctx)) {
    for (const m of Object.values(meshes)) fieldReceiver(m.material, m === meshes.marks);
    group.userData.rampLit = lightRamp(meta.floods, [meshes.apron, meshes.taxiway, meshes.pad, meshes.marks],
      (x, z) => terrain.getHeight(x + ox, z + oz));
  }
  return { group, meshes };
}

// ---------------------------------------------------------------- approach light structures, fixtures, PAPI boxes
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

/** The pieces ([x, z, height above the ground, over water]) of an approach light row that have a walkway: lights that stand
 *  in the water are reached over a pier, from the shore on; on land each light has a mast of its own, however low the ground. */
export const walkway = (along) => along.some((p) => p[3] && p[2] >= 0.6) ? along.filter(([, , h, water]) => h >= 0.6 && (water || h < 2.5)) : [];

export function buildStructures(meta, A, ctx) {
  const { terrain } = ctx;
  const [ox, oz] = meta.origin;
  const group = new THREE.Group();
  group.name = `apt-structures-${meta.icao}`;
  group.position.set(ox, 0, oz);
  const ground = (x, z) => (terrain.isWater && terrain.isWater(x + ox, z + oz) ? 0 : terrain.getHeight(x + ox, z + oz));
  // --- ALS: poles, crossbars, pier over the water
  const poles = [], bars = [], decks = [];
  for (const als of meta.als || []) {
    for (const st of als.stations) {
      if (st.pave) continue;
      const g = ground(st.x, st.z);
      const top = st.y - 0.12;
      if (top - g > 0.2) poles.push([st.x, g - 1, st.z, top - g + 1]);
      const h = st.h * Math.PI / 180;
      bars.push([st.x, top, st.z, st.w, h]);
    }
    const [ax, az, bx, bz] = als.walk;
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(L / 15));
    const hdg = Math.atan2(bx - ax, -(bz - az));
    const along = Array.from({ length: n }, (_, k) => {
      const x = ax + (bx - ax) * (k + 0.5) / n, z = az + (bz - az) * (k + 0.5) / n;
      return [x, z, als.y - ground(x, z), !!terrain.isWater?.(x + ox, z + oz)];
    });
    for (const [x, z, h] of walkway(along)) {
      decks.push([x, als.y, z, L / n, hdg]);
      poles.push([x, als.y - h - 1, z, h + 1]);
    }
  }
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.55, metalness: 0.6 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xc8551e, roughness: 0.6, metalness: 0.3 });
  if (poles.length) {
    const geo = new THREE.CylinderGeometry(0.09, 0.12, 1, 6).translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(geo, steel, poles.length);
    poles.forEach(([x, y, z, h], i) => { im.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.identity(), _s.set(1, h, 1))); });
    im.castShadow = true; im.receiveShadow = true; thinCaster(im, 0.21);
    im.computeBoundingSphere();
    group.add(im);
  }
  if (bars.length) {
    const geo = new THREE.BoxGeometry(1, 0.14, 0.14);
    const im = new THREE.InstancedMesh(geo, orange, bars.length);
    bars.forEach(([x, y, z, w, h], i) => { _q.setFromAxisAngle(UP, -h); im.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(w, 1, 1))); });
    im.castShadow = true; thinCaster(im, 0.14);
    im.computeBoundingSphere();
    group.add(im);
  }
  if (decks.length) {
    const geo = new THREE.BoxGeometry(1.2, 0.25, 1);
    const im = new THREE.InstancedMesh(geo, steel, decks.length);
    decks.forEach(([x, y, z, len, h], i) => { _q.setFromAxisAngle(UP, -h); im.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(1, 1, len))); });
    im.castShadow = true; im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  // --- light fixtures: 0 runway edge (elevated), 1 taxiway edge (blue globe), 2 runway guard light housing
  const F = A.fixtures;
  if (F) {
    const kinds = [[], [], []];
    for (let i = 0; i < F.length; i += 3) kinds[F[i + 2]].push([F[i], F[i + 1]]);
    const specs = [
      [standing(0.07, 0.09, 0.36, 6), new THREE.MeshStandardMaterial({ color: 0xd8c23a, roughness: 0.5 })],
      [standing(0.05, 0.07, 0.36, 6), new THREE.MeshStandardMaterial({ color: 0x2a4fb8, roughness: 0.4 })],
      [new THREE.BoxGeometry(0.9, 0.45, 0.35).translate(0, 0.6, 0), new THREE.MeshStandardMaterial({ color: 0xe0b020, roughness: 0.5 })],
    ];
    kinds.forEach((list, k) => {
      if (!list.length) return;
      // (a lamp 36 cm high: past 900 m a twentieth of a pixel; its light is a sprite of its own, airports_lights.js)
      const im = new NearInstances(specs[k][0], specs[k][1], list.length, k === 2 ? 2500 : 900);
      list.forEach(([x, z], i) => im.setMatrixAt(i, _m.makeTranslation(x, terrain.getHeight(x + ox, z + oz) + 0.05, z)));
      im.userData.lodDist = im.reach;
      im.userData.drapeDy = 0.05;
      group.add(im);
    });
  }
  // --- PAPI boxes
  if (meta.papi && meta.papi.length) {
    const geo = new THREE.BoxGeometry(1.4, 0.7, 0.9).translate(0, 0.75, 0);
    const legs = new THREE.MeshStandardMaterial({ color: 0x6a6c6e, roughness: 0.6, metalness: 0.3 });
    const im = new THREE.InstancedMesh(geo, legs, meta.papi.length);
    meta.papi.forEach(([x, z, h], i) => {
      _q.setFromAxisAngle(UP, -h * Math.PI / 180);
      im.setMatrixAt(i, _m.compose(_p.set(x, terrain.getHeight(x + ox, z + oz), z), _q, _s.set(1, 1, 1)));
    });
    im.castShadow = true;
    im.computeBoundingSphere();
    im.userData.drapeDy = 0;
    group.add(im);
  }
  return group;
}
