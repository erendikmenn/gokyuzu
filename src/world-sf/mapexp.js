// İstanbul map experiment (comparison prototype, NOT the shipped look): only active with ?mapexp=b|c|d|e|f on ?map=ist.
// Staging also uses the road / coast shader on a single streamed region (setupLocalGround).
//   b: OSM ground classes + road distance overlay (2 m, test regions) + the 16 m landclass.png everywhere in the core
//   c: b + 2 m coast signed distance (sharp coastline, quay edge, foam line, shallow tint)
//   d: c + İstanbul facade / roof atlas (assets/ist/_exp/atlas/) + 2–4 storey heights on the historic peninsula
//   e: d + re-modelled Galata Kulesi (assets/ist/_exp/landmarks/)
//   f: e + denser street trees (if built)
//   g0 | g1 | g2 | g1z | g2z (map v2 sample, 2×2 km Sultanahmet / historic peninsula, tools/mapexp/v2_*.py): c (2 m coast) +
//      a 0.5 m ground image over the v2 rect (g0: rule-based draft, no AI; g1: AI-drawn stylized; g2: AI-drawn photo;
//      g1/g2 drawn by GPT Image, g1z/g2z by the local Z-Image-Turbo + ControlNet)
//      + rule-set building meshes there (roofs projected from the ground image); the live buildings in the rect hidden
// Prototype path: GLSL through onBeforeCompile like the rest of the terrain; the permanent version is meant to be
// written in TSL (see the comparison report).
import * as THREE from 'three';
import { assetData, reportLoadFailure, retryIn } from '../core/assets.js';
import { decodePicture } from '../core/bitmap.js';

const LEVELS = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g0: 2, g1: 2, g2: 2, g1z: 2, g2z: 2, g0s: 2, g2s: 2, g2c: 2 };
const param = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('mapexp');
/** 0 = off (the live game, variant A), 1 = b … 5 = f. */
export const MAPEXP = param && LEVELS[param.toLowerCase()] !== undefined ? LEVELS[param.toLowerCase()] : 0;
/** Map v2 sample style: 'g0' | 'g1' | 'g2' (GPT Image ground) | 'g1z' | 'g2z' (Z-Image ground, local model), else null. */
export const V2 = param && /^g(0|[12]z?|2c)$/i.test(param) ? param.toLowerCase() : null;
/** ?mapexp=g2c: G2 with the district facade classes (atlas_c + buildings_c, tools/mapexp/v2_buildings.py --classes). */
export const V2C = V2 === 'g2c';
// G3: Google Photorealistic 3D Tiles drawn alone (mapexp_g3.js); no overlay level, every other layer hidden
export const G3 = !!param && param.toLowerCase() === 'g3';
// map v2 vertical slice (?mapexp=g0s|g2s&slicefmt=webp|etc1s|uastc; docs/map/harita-v2.md step 3): the same ground cut into
// the terrain quadtree's own L8 imagery tiles (assets/ist/_exp/v2/l8/, tools/mapexp/v2_slice.py), loaded by terrain.js
// through the normal imagery path; no 4096² overlay. Buildings as in g0/g2, roof colour baked per building (roof.bin).
const SLICE_M = param && /^g([02])s$/i.exec(param);
const SLICE_FMT = typeof location === 'undefined' ? 'webp' : (new URLSearchParams(location.search).get('slicefmt') || 'webp').toLowerCase();
export const SLICE = SLICE_M ? { style: 'g' + SLICE_M[1], fmt: ['webp', 'etc1s', 'uastc'].includes(SLICE_FMT) ? SLICE_FMT : 'webp' } : null;
/** Style of the v2 buildings (g0 / g1 / g2 …, or the slice's), null when the experiment is off. */
export const V2B = V2 || (SLICE ? SLICE.style : null);
const V2_FLAT = !!V2 && V2.startsWith('g1');   // stylized look
/** The v2 rect (local m, tools/mapexp/regions.py 'v2'). */
export const v2Rect = { x0: -900, z0: 900, x1: 1148, z1: 2948 };
export const inV2 = (x, z) => !!V2B && x > v2Rect.x0 && x < v2Rect.x1 && z > v2Rect.z0 && z < v2Rect.z1;
export const mapExpOn = (map) => MAPEXP > 0 && !!map && map.id === 'ist';
export const mapExpStats = { bytes: 0, gpuBytes: 0, files: [] };

const EXP_ROOT = new URL('../../assets/ist/_exp/', import.meta.url).href;
export const expUrl = (p) => EXP_ROOT + p;

async function bitmap(url) {
  const blob = await assetData(url, 'blob');
  mapExpStats.bytes += blob.size; mapExpStats.files.push([url.replace(/^.*\/assets\//, 'assets/'), blob.size]);
  return decodePicture(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
async function bitmapTexture(url, { mips = true, linear = true, aniso = 8 } = {}) {
  const bmp = await bitmap(url);
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : (linear ? THREE.LinearFilter : THREE.NearestFilter);
  t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  t.anisotropy = aniso;   // grazing cockpit angles: roads / coast stay sharp (Fable review)
  t.needsUpdate = true;
  mapExpStats.gpuBytes += bmp.width * bmp.height * 4 * (mips ? 4 / 3 : 1);
  return t;
}

// The daylight pack uses one region at a time, keeps tile instancing, and never touches the
// terrain height sampler. It is optional even on staging. Centres (local m) of the squares in
// tools/mapexp/regions.py: the old town and Beyoğlu, the three airports, and what is flown over between them.
export const LOCAL_GROUND = {
  core: [2048, 0], ltfm: [-21504, -24832], ltba: [-13312, 6144], bati: [-5120, 3072], levent: [5120, -8192],
  kadikoy: [7680, 5120], kuzey: [9216, -16384], anadolu: [12288, -1024], ltfj: [28672, 13312],
};
const LG_LOAD = 10500, LG_KEEP = 2000;   // m from the centre (Chebyshev); a loaded region is kept 2 km longer
const LG_AHEAD = 3000, LG_DWELL = 10;    // m looked ahead along the flight path (the old town is sharp before it is reached); s between two changes
/** The point the region is chosen for: 3 km ahead of the camera along its path. Turning the head does not move it; a camera
 *  that stands (parked) or has jumped (a new flight) looks at its own place, a paused one keeps what it had.
 *  `s`: {x, z, dx, dz}, kept between calls; jumped: true after a jump. */
export function localGroundTarget(s, {x, z}, dt) {
  const d = Math.hypot(x - s.x, z - s.z);
  s.jumped = !(d < 1000);   // (also the first call: NaN)
  if (s.jumped) s.dx = s.dz = 0;
  else if (dt > 0) {
    const go = d / dt > 30, k = Math.min(1, dt);   // m/s; the direction follows within a second or two
    s.dx += ((go ? (x - s.x) / d : 0) - s.dx) * k; s.dz += ((go ? (z - s.z) / d : 0) - s.dz) * k;
  }
  s.x = x; s.z = z;
  return { x: x + s.dx * LG_AHEAD, z: z + s.dz * LG_AHEAD };
}
/** Region to show at a position: the nearest one in reach. The loaded one stays until another is LG_KEEP nearer, so
 *  circling a boundary never thrashes. */
export function localGroundRegion({x,z}, current = '') {
  let best = '', d = LG_LOAD;
  for (const n in LOCAL_GROUND) {
    const c = LOCAL_GROUND[n], r = Math.max(Math.abs(x-c[0]), Math.abs(z-c[1])) - (n === current ? LG_KEEP : 0);
    if (r < d) { d = r; best = n; }
  }
  return best;
}
export function localGroundQuality(q) {
  return q?.deviceClass === 'desktop' && (q.id === 'high' || q.id === 'ultra');
}
/** upload(picture, like) → a promise of the texture, on the card and ready to draw. The picture is 4096²: 64 MB, 85 with its smaller sizes.
 *  Left to the first draw it went up in one frame, at the start of a flight and at every change of region; in flight it goes in strips over
 *  about half a second (gpu-bc.js uploadPicture). (Not in blocks like the other big pictures: its red channel holds two class numbers,
 *  which must stay exact.) */
export function setupLocalGround(shared, base, upload) {
  const empty = new THREE.DataTexture(new Uint8Array([0,128,255,0]), 1, 1);
  empty.needsUpdate = true;
  const tex = shared.uExpOv0 = { value: empty };
  const area = shared.uExpOv0X = { value: new THREE.Vector4(0,0,0,0) };
  let selected = '', generation = 0, held = Infinity;
  const path = { x: NaN, z: NaN, dx: 0, dz: 0 };
  function release(t) {
    if (t === empty) return;
    t.dispose();
    t.image?.close?.();
  }
  async function load(name, ticket, tries = {}) {
    try {
      // <name>_rgb: opaque (tools/mapexp/pack_local_ground.py). WebKit decodes images premultiplied, so data under a
      // near-zero alpha is lost there: the coast distance read 0 = open sea and Safari showed the city under water.
      const meta = await assetData(base + name + '_rgb.json', 'json');
      if (ticket !== generation) return;
      const picture = await bitmap(base + name + '_rgb.png');
      if (ticket !== generation) { picture.close(); return; }
      const t = await upload(picture, { anisotropy: 4 });
      if (ticket !== generation) { release(t); return; }
      release(tex.value);   // the region flown out of stays on the ground until this one is ready
      tex.value = t;
      area.value.set(meta.x0, meta.z0, 1/meta.sizeX, 1/meta.sizeZ);
    } catch (e) {   // connection lost: asked for again while it is still the region flown over (core/assets.js retryIn)
      const wait = retryIn(tries, e);
      reportLoadFailure('terrain', `road and coast layer ${name}`, e, wait !== null);
      if (wait !== null) setTimeout(() => { if (ticket === generation) load(name, ticket, tries); }, wait);
    }
  }
  return (position, active, dt = 0) => {
    held += dt;
    const next = active ? localGroundRegion(localGroundTarget(path, position, dt), selected) : '';
    if (path.jumped) held = Infinity;
    if (next === selected || (active && selected && held < LG_DWELL)) return;
    selected = next; held = 0;
    generation++;
    if (next) { load(next, generation); return; }
    release(tex.value);
    tex.value = empty;
    area.value.set(0,0,0,0);
  };
}

/** Adds the experiment uniforms to the terrain's shared uniforms (overlay textures load in the background). */
export async function setupTerrainExp(shared, base) {
  const empty = new THREE.DataTexture(new Uint8Array([0, 128, 255, 0]), 1, 1, THREE.RGBAFormat); empty.needsUpdate = true;
  Object.assign(shared, {
    uExpOv0: { value: empty }, uExpOv0X: { value: new THREE.Vector4(0, 0, 0, 0) },
    uExpOv1: { value: empty }, uExpOv1X: { value: new THREE.Vector4(0, 0, 0, 0) },
    uExpLc: { value: empty }, uExpLcX: { value: new THREE.Vector4(0, 0, 0, 0) },
    uExpV2: { value: empty }, uExpV2X: { value: new THREE.Vector4(0, 0, 0, 0) }, uExpV2Style: { value: V2_FLAT ? 1 : 0 },
  });
  const ov = async (name, slot) => {
    const meta = await assetData(expUrl(`overlay/${name}.json`), 'json');
    const t = await bitmapTexture(expUrl(`overlay/${name}.png`));
    shared[`uExpOv${slot}`].value = t;
    shared[`uExpOv${slot}X`].value.set(meta.x0, meta.z0, 1 / meta.sizeX, 1 / meta.sizeZ);
  };
  const lc = async () => {
    const meta = await assetData(base + 'landclass.json', 'json');
    // the published landclass.png is paletted (createImageBitmap expands it to colours): a grey copy whose value is
    // the class id (tools/mapexp/landclass_ids.py)
    const t = await bitmapTexture(expUrl('overlay/landclass_ids.png'), { mips: false, linear: false });
    shared.uExpLc.value = t;
    shared.uExpLcX.value.set(meta.x0, meta.z0, 1 / (meta.width * meta.res), 1 / (meta.height * meta.res));
  };
  // v2: the 0.5 m ground image (4096², phones / tablets 2048²); sRGB bytes, decoded in the shader
  const v2 = async () => {
    if (!V2) return;
    shared.uExpV2.value = await v2Ground();
    shared.uExpV2X.value.copy(v2X);
  };
  await Promise.all([ov('core', 0), ov('ltfm', 1), lc(), v2()].map((p) => p.catch((e) => console.warn('[mapexp] overlay', e))));
  if (typeof window !== 'undefined') window.__mapexpReady = true;   // tools/mapexp/capture.mjs waits for it
  console.info(`[mapexp] level ${MAPEXP}: overlays ${(mapExpStats.bytes / 1e6).toFixed(1)} MB download, ~${(mapExpStats.gpuBytes / 1048576).toFixed(0)} MB GPU`);
}

let v2GroundP = null;
const v2X = new THREE.Vector4(v2Rect.x0, v2Rect.z0, 1 / (v2Rect.x1 - v2Rect.x0), 1 / (v2Rect.z1 - v2Rect.z0));
/** The v2 ground image texture (one load, shared by the terrain and the building roofs). */
const v2Ground = () => (v2GroundP ||= bitmapTexture(expUrl(`v2/${V2C ? 'g2' : V2}_ground${v2Small() ? '_small' : ''}.webp`), { aniso: 16 }));
// phone / tablet ground image: from the ?device= override like tools/mapexp/capture.mjs (a real phone without the
// parameter still gets 4096²: known sample limitation, Fable review)
const v2Small = () => typeof location !== 'undefined' && /[?&]device=(phone|tablet)/.test(location.search);

const PARS = /* glsl */`
uniform sampler2D uExpV2; uniform vec4 uExpV2X; uniform float uExpV2Style;
uniform sampler2D uExpOv0; uniform vec4 uExpOv0X;
uniform sampler2D uExpOv1; uniform vec4 uExpOv1X;
uniform sampler2D uExpLc; uniform vec4 uExpLcX;
float sfExpIn;      // 0..1 inside a 2 m overlay (fades out over the last 150 m of its edge)
vec4 sfExpLin;      // linear sample (G road distance, B coast distance)
vec4 sfExpNear;     // nearest texel (R class, A road class; SF_LOCAL_GROUND: both packed in R)
float sfExpCls;     // ground class with the most weight among the four texels around (2 m squares would show their corners)
float sfExpSure;    // 1 inside a class, 0 on the border of two
float sfExpWay;     // highest road class of the four (5 and up: footways)
float sfExpPx;      // metres per screen pixel on the ground
vec2 sfEgx, sfEgy;  // world xz gradients (taken in uniform control flow)
void sfExpSample(sampler2D t, vec4 xf, vec2 gx, vec2 gy) {
  vec2 uv = (vSfWorld.xz - xf.xy) * xf.zw;
  vec2 e = min(uv, 1.0 - uv) / max(xf.zw, vec2(1e-9));   // metres to the edge
  float w = (xf.z > 0.0) ? clamp(min(e.x, e.y) / 150.0, 0.0, 1.0) : 0.0;
  if (w <= 0.0) return;
  vec4 l = textureGrad(t, uv, gx * xf.zw, gy * xf.zw);
  ivec2 sz = textureSize(t, 0);
  vec4 n = texelFetch(t, clamp(ivec2(uv * vec2(sz)), ivec2(0), sz - 1), 0);
  // distances are not blended toward a default (roads would narrow in the edge band); the effects scale with sfExpIn
  sfExpCls = floor(n.r * 255.0 + 0.5); sfExpSure = 1.0;
#ifdef SF_LOCAL_GROUND
  sfExpWay = floor(sfExpCls / 32.0); sfExpCls -= 32.0 * sfExpWay;
#else
  sfExpWay = floor(n.a * 255.0 + 0.5);
#endif
  if (sfExpPx < 1.5) {   // (further away a texel is hardly a pixel: its corners do not show)
    // the four texels a linear lookup would mix; where two classes meet, the border is that mix's half-way line: straight edges
    // stay straight and slanted ones lose their steps. What is left of the steps goes in a wander of under a metre
    vec2 tp = uv * vec2(sz) - 0.5 + (textureGrad(uDetailTex, vSfWorld.xz / 97.0, gx / 97.0, gy / 97.0).rg - 0.5) * 1.6, f = fract(tp);
    ivec2 p0 = ivec2(floor(tp)), hi = sz - 1;
    float one = texelFetch(t, clamp(ivec2(floor(tp + 0.5)), ivec2(0), hi), 0).r;
    if (abs(textureLod(t, (tp + 0.5) / vec2(sz), 0.0).r - one) < 0.2 / 255.0) {   // their mix is this one's own number: all the same, as nearly everywhere
      sfExpCls = floor(one * 255.0 + 0.5);
#ifdef SF_LOCAL_GROUND
      sfExpWay = floor(sfExpCls / 32.0); sfExpCls -= 32.0 * sfExpWay;
#endif
    } else {
      vec4 c = floor(vec4(texelFetch(t, clamp(p0, ivec2(0), hi), 0).r, texelFetch(t, clamp(p0 + ivec2(1, 0), ivec2(0), hi), 0).r,
        texelFetch(t, clamp(p0 + ivec2(0, 1), ivec2(0), hi), 0).r, texelFetch(t, clamp(p0 + ivec2(1), ivec2(0), hi), 0).r) * 255.0 + 0.5);
#ifdef SF_LOCAL_GROUND
      vec4 way = floor(c / 32.0);
      c -= 32.0 * way;
      sfExpWay = max(max(way.x, way.y), max(way.z, way.w));
#endif
      vec4 cw = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
      vec4 s = vec4(dot(cw, vec4(equal(c, c.xxxx))), dot(cw, vec4(equal(c, c.yyyy))), dot(cw, vec4(equal(c, c.zzzz))), dot(cw, vec4(equal(c, c.wwww))));
      vec2 m = s.x >= s.y ? vec2(s.x, c.x) : vec2(s.y, c.y), m2 = s.z >= s.w ? vec2(s.z, c.z) : vec2(s.w, c.w);
      sfExpCls = m.x >= m2.x ? m.y : m2.y; sfExpSure = mix(smoothstep(0.5, 0.8, max(m.x, m2.x)), 1.0, smoothstep(0.7, 1.5, sfExpPx));
    }
  }
  sfExpLin = l; sfExpNear = n; sfExpIn = max(sfExpIn, smoothstep(0.0, 1.0, w));
}
`;

// after the land coverage `a` (imagery alpha + slope rule) is known: 2 m coast distance replaces the imagery alpha
const COAST = /* glsl */`
  sfExpIn = 0.0; sfExpLin = vec4(0.0, 1.0, 0.5, 0.0); sfExpNear = vec4(0.0); sfExpCls = 0.0; sfExpSure = 1.0; sfExpWay = 0.0;
  sfEgx = dFdx(vSfWorld.xz); sfEgy = dFdy(vSfWorld.xz);
  sfExpPx = max(sqrt(length(sfEgx) * length(sfEgy)), 0.02);   // geometric mean of the two axes (anisotropic footprint)
  sfExpSample(uExpOv0, uExpOv0X, sfEgx, sfEgy);
#ifndef SF_LOCAL_GROUND
  sfExpSample(uExpOv1, uExpOv1X, sfEgx, sfEgy);
#endif
#if MAPEXP >= 2
  float sfCoastD = (sfExpLin.b * 255.0 - 128.0) / 4.0;   // m, > 0 land
  if (sfExpIn > 0.0) {
    float slopeLand = smoothstep(maxSlope, maxSlope * 1.8, faceSlope);
    float aC = smoothstep(-0.6 * sfExpPx - 0.15, 0.6 * sfExpPx + 0.15, sfCoastD);
    a = mix(a, max(aC, slopeLand), sfExpIn);
  }
#endif
`;

// after the Sentinel land colour + close detail: class-based ground detail (b) and the quay edge (c)
const LAND = /* glsl */`
  {
    float far = smoothstep(1500.0, 6000.0, sfDist);
    float gNear = 1.0 - smoothstep(40.0, 1200.0, sfDist);
    float n1 = 0.0, n2 = 0.0;
#ifdef SF_LOCAL_GROUND
    if (sfExpIn > 0.0)   // (nothing outside the loaded square uses them)
#endif
    {
      n1 = textureGrad(uDetailTex, vSfWorld.xz / 7.0, sfEgx / 7.0, sfEgy / 7.0).r - 0.5;
      n2 = textureGrad(uDetailTex, vSfWorld.xz / 29.0 + 0.17, sfEgx / 29.0, sfEgy / 29.0).g - 0.5;
    }
    // 16 m landclass everywhere in the core (outside the 2 m overlays): per-class grain so magnified 4 m photo pixels
    // read as canopy / roofs instead of beige blur
#ifndef SF_LOCAL_GROUND
    vec2 lcUv = (vSfWorld.xz - uExpLcX.xy) * uExpLcX.zw;
    if (uExpLcX.z > 0.0 && all(greaterThan(lcUv, vec2(0.0))) && all(lessThan(lcUv, vec2(1.0)))) {
      ivec2 lsz = textureSize(uExpLc, 0);
      float lc = texelFetch(uExpLc, ivec2(lcUv * vec2(lsz)), 0).r * 255.0;
      float w = (1.0 - sfExpIn) * (1.0 - far);
      if (lc > 6.5 && lc < 8.5) land *= 1.0 + w * (n1 * 0.9 + n2 * 0.6);                       // forest / scrub: canopy clumps
      else if (lc > 0.5 && lc < 3.5) land *= 1.0 + w * (n1 * 0.55 + n2 * 0.25) * (0.4 + 0.6 * gNear);   // built-up: roof speckle
      else if (lc > 3.5 && lc < 6.5 || lc > 8.5 && lc < 9.5) land = mix(land, land * vec3(0.92, 1.04, 0.9) * (1.0 + n2 * 0.35), w);
    }
#endif
    if (sfExpIn > 0.0) {
      float cls = sfExpCls;
#ifdef SF_LOCAL_GROUND
      float rcl = floor(floor(sfExpNear.r * 255.0 + 0.5) / 32.0);   // packed: ground class + 32 * road class (the image is opaque)
#else
      float rcl = floor(sfExpNear.a * 255.0 + 0.5);
#endif
      vec3 tgt = land; float keep = 1.0;
      if (cls == 4.0)       { tgt = vec3(0.060, 0.095, 0.035) * (1.0 + n2 * 0.5 + n1 * 0.3); keep = 0.35; }   // park / grass
      else if (cls == 5.0)  { tgt = vec3(0.025, 0.050, 0.022) * (1.0 + n1 * 1.1 + n2 * 0.6); keep = 0.35; }   // trees
      else if (cls == 6.0)  { tgt = mix(vec3(0.030, 0.050, 0.028), vec3(0.20, 0.20, 0.19), step(0.62, n1 + 0.5) * 0.7) * (1.0 + n2 * 0.6); keep = 0.3; }   // cemetery: cypress + stones
      else if (cls == 7.0)  { tgt = vec3(0.24, 0.215, 0.18) * (1.0 + n1 * 0.25); keep = 0.2; }   // square: stone paving
      else if (cls == 8.0)  { tgt = vec3(0.10, 0.10, 0.10) * (1.0 + n1 * 0.3); keep = 0.35; }   // parking
      else if (cls == 9.0)  { tgt = vec3(0.11, 0.095, 0.08) * (1.0 + n1 * 0.6); keep = 0.3; }   // rail ballast
      else if (cls == 10.0) { tgt = vec3(0.07, 0.13, 0.06); keep = 0.4; }                         // pitch
      else if (cls == 14.0) { tgt = vec3(0.22, 0.21, 0.20) * (1.0 + n1 * 0.2); keep = 0.25; }    // pier / quay deck
      else if (cls == 16.0) { tgt = land * (1.0 + n1 * 0.3); keep = 0.6; }                         // institutional grounds
      else if (cls != 15.0) { tgt = land * (1.0 + (n1 * 0.45 + n2 * 0.25) * (0.35 + 0.65 * gNear)); keep = 0.0; }   // urban fabric: roof / yard speckle
      land = mix(land, mix(tgt, land, keep), sfExpIn * sfExpSure * (1.0 - far * 0.5));   // (on a border: the photo, from both sides)
      // roads: asphalt with a sub-pixel edge, lighter kerb / sidewalk band; pedestrian ways = stone paving
      float rd = (sfExpLin.g * 255.0 - 128.0) / 8.0;   // m, < 0 on the carriageway
      float onRoad = 1.0 - smoothstep(-0.5 * sfExpPx - 0.1, 0.5 * sfExpPx + 0.1, rd);
      float kerb = (1.0 - smoothstep(1.2, 2.6 + sfExpPx, rd)) * (1.0 - onRoad) * gNear * step(sfExpWay, 4.5);   // no kerb along footways
      vec3 asph = rcl < 1.5 ? vec3(0.050) : rcl < 2.5 ? vec3(0.058) : rcl < 4.5 ? vec3(0.072, 0.070, 0.068) : vec3(0.20, 0.18, 0.15);
      asph *= 1.0 + n1 * 0.18 * gNear;
      land = mix(land, vec3(0.17, 0.165, 0.155), kerb * sfExpIn * 0.7);
      land = mix(land, asph, onRoad * sfExpIn * mix(0.92, 0.75, far));
#if MAPEXP >= 2
      // quay / sea wall: a light stone coping in the first metre of land, darker wet stone just above the water
      float cd = (sfExpLin.b * 255.0 - 128.0) / 4.0;
      float coping = smoothstep(0.0, 0.3, cd) * (1.0 - smoothstep(1.0, 1.6 + sfExpPx, cd));
      land = mix(land, vec3(0.30, 0.29, 0.27), coping * sfExpIn * 0.8 * (1.0 - far));
#endif
    }
    // map v2 sample: the 0.5 m ground image replaces the land colour inside the v2 rect (fades over the last 40 m)
#ifndef SF_LOCAL_GROUND
    if (uExpV2X.z > 0.0) {
      vec2 vuv = (vSfWorld.xz - uExpV2X.xy) * uExpV2X.zw;
      vec2 ve = min(vuv, 1.0 - vuv) / uExpV2X.zw;
      float vin = clamp(min(ve.x, ve.y) / 40.0, 0.0, 1.0);
      if (vin > 0.0) {
        vec3 g = textureGrad(uExpV2, vuv, sfEgx * uExpV2X.zw, sfEgy * uExpV2X.zw).rgb;
        g = pow(g, vec3(2.2));   // sRGB bytes -> linear
        // photo (g0/g2): the image already holds the detail, so only a faint 7 m grain while it is magnified
        if (uExpV2Style < 0.5) g *= 1.0 + n1 * 0.12 * smoothstep(0.25, 0.05, sfExpPx);
        land = mix(land, g, vin);
      }
    }
#endif
  }
`;

// inside the water branch, after the water colour: shallow tint + foam along the 2 m coastline
const WATER = /* glsl */`
#if MAPEXP >= 2
    if (sfExpIn > 0.0) {
      float cd = (sfExpLin.b * 255.0 - 128.0) / 4.0;   // m, < 0 in the water
      float shoreW = 1.0 - smoothstep(0.0, 22.0, -cd);
      wcol = mix(wcol, vec3(0.030, 0.068, 0.060), shoreW * 0.55 * sfExpIn);
      float lap = (1.0 - smoothstep(0.0, 4.5 + sfExpPx, -cd)) * (1.0 - smoothstep(-0.2, 0.4, cd));
      float fn2 = textureGrad(uWaveTex, vSfWorld.xz / 9.0 + uTime * vec2(0.05, 0.03), sfGx / 9.0, sfGy / 9.0).b;
      // the 2.9 m swash bands only while a texel is resolved (moiré beyond ~1 km otherwise)
      float foamC = lap * smoothstep(0.35, 0.75, fn2 + 0.25 * sin(-cd * 2.2 + uTime * 1.3) * (1.0 - smoothstep(0.5, 1.5, sfExpPx)));
      swash = mix(swash, 0.0, sfExpIn);
      wcol = mix(wcol, vec3(0.55), clamp(foamC, 0.0, 1.0) * 0.7 * sfExpIn * (1.0 - smoothstep(600.0, 2500.0, sfDist)));
    }
#endif
`;

/** Patch the terrain fragment source (FRAG_PARS + FRAG_MAP replacement already applied). */
export function patchTerrainFragment(src) {
  const anchorA = 'a = max(a, smoothstep(maxSlope, maxSlope * 1.8, faceSlope));';
  const anchorL = '  // water: skipped for pure-land fragments';
  const anchorW = '    if (swash + surfZone > 0.0) {';
  // the two shortcuts of the plain ground would leave this layer out: over full land (its roads and parks are there), off the photo's shore
  const skip = 'if (a < 1.0) {   // (land stays land)';
  if (![skip, anchorA, anchorL, anchorW].every((s) => src.includes(s))) { console.warn('[mapexp] terrain shader anchors not found'); return src; }
  return src
    .replace('void main() {', `${PARS}\nvoid main() {`)
    .replace(skip, '{')
    .replace(anchorA, `${anchorA}\n${COAST}`)
    .replace(anchorL, `${LAND}\n${anchorL}`)
    .replace(anchorW, `${WATER}\n${anchorW}`);
}

// ---------------- d: building heights on the historic peninsula ----------------
// Tarihi Yarımada inside the land walls (Fatih), local m: generic buildings there are estimated 6–8 storeys, real 2–4.
const PENINSULA = [[-5300, 2200], [-4700, -300], [-2600, -200], [-1200, 300], [-300, 650], [600, 900], [1300, 1000], [1500, 1600], [1200, 2500], [600, 2650], [-1500, 2950], [-3500, 3200], [-5300, 3100]];
function inPoly(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
/**
 * Height factor for one building (anchor = its ground anchor, tile-local + tile centre) at LOD0, or a per-vertex cap
 * for merged far blocks. Returns null outside the peninsula. wallTop = highest vertex of the building above its base.
 */
export function peninsulaScale(x, z, wallTop) {
  if (MAPEXP < 3 || !inPoly(x, z, PENINSULA)) return null;
  const storeys = 2 + Math.floor(hash(Math.round(x), Math.round(z)) * 3);   // 2–4
  const target = storeys * 3.2 + 1.2;
  return wallTop > target ? target / wallTop : 1;
}
/** Merged far blocks (LOD1+, per-vertex placement): no per-building anchor, so a height cap (≈ 4 storeys). */
export function peninsulaCap(x, z, y) {
  if (MAPEXP < 3 || y < 0.05 || !inPoly(x, z, PENINSULA)) return y;
  return Math.min(y, 14.0);
}
export const peninsulaBox = { x0: -5300, x1: 1500, z0: -300, z1: 3200 };

// ---------------- map v2 sample: rule-set buildings (tools/mapexp/v2_buildings.py) ----------------
/**
 * Loads assets/ist/_exp/v2/buildings.{json,bin} into one mesh on the city atlas material, patched so every upward face
 * (roofs, parapet tops, tanks) takes its colour from the v2 ground image at its world xz (the roofs the image model
 * drew), walls keep the atlas. g1: flat stylized walls (tint colour, windows from the atlas window mask, no normal map).
 * Returns the mesh (added by the caller) or null.
 */
export async function createV2Buildings(ctx, getH, cityMaterial, { shadows = false } = {}) {
  if (!V2B) return null;
  const [meta, bin, tex, roofBin] = await Promise.all([
    assetData(expUrl(`v2/buildings${V2C ? '_c' : ''}.json`), 'json'),
    assetData(expUrl(`v2/buildings${V2C ? '_c' : ''}.bin`), 'arrayBuffer'),
    SLICE ? null : v2Ground(),
    SLICE ? assetData(expUrl(`v2/l8/${SLICE.style}/roof.bin`), 'arrayBuffer') : null,
  ]);
  mapExpStats.bytes += bin.byteLength; mapExpStats.files.push([`assets/ist/_exp/v2/buildings${V2C ? '_c' : ''}.bin`, bin.byteLength]);
  const A = meta.attributes, T = { float32: Float32Array, int8: Int8Array, uint8: Uint8Array, uint32: Uint32Array };
  const arr = (k) => new T[A[k].type](bin, A[k].offset, A[k].count * A[k].size);
  const geo = new THREE.BufferGeometry();
  const P = arr('position');
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(arr('normal'), 4, true));
  geo.setAttribute('aFacade', new THREE.BufferAttribute(arr('aFacade'), 2));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(arr('aLayer'), 2));
  geo.setAttribute('aTint', new THREE.BufferAttribute(arr('aTint'), 4, true));
  geo.setIndex(new THREE.BufferAttribute(arr('index'), 1));
  if (roofBin) {
    // slice: one baked roof colour per building (mean of the ground under its footprint) instead of a ground texture
    const rb = new Uint8Array(roofBin), roof = new Uint8Array(P.length);
    if (rb.length !== meta.ranges.length * 3) console.warn(`[mapexp] roof.bin: ${rb.length / 3} colours for ${meta.ranges.length} buildings (stale file?)`);
    meta.ranges.forEach(([, , v0, v1], k) => { for (let v = v0; v < v1; v++) roof.set(rb.subarray(k * 3, k * 3 + 3), v * 3); });
    geo.setAttribute('aRoof', new THREE.BufferAttribute(roof, 3, true));
    mapExpStats.bytes += roofBin.byteLength;
  }
  // three reads normal.xyz of a 4-wide attribute (itemSize 4 → vec4 in GLSL is fine: the shader declares vec3 normal)
  const base = P.slice();
  const anchor = () => {
    for (const [cx, cz, v0, v1, pts] of meta.ranges) {
      let g = getH(cx, cz);
      for (let k = 0; k + 1 < pts.length; k += 2) g = Math.min(g, getH(pts[k], pts[k + 1]));   // slopes: lowest corner
      for (let v = v0; v < v1; v++) P[v * 3 + 1] = base[v * 3 + 1] + g;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeBoundingSphere(); geo.computeBoundingBox();
  };
  anchor();
  let reanchorId = 0;
  // finer terrain arrives after load (getHeight samples what is loaded): re-anchor while the sampled level changes
  const tr = ctx.terrain;
  if (tr && tr.levelAt) {
    const probe = meta.ranges.filter((_, k) => k % 97 === 0);
    let last = -2;
    reanchorId = setInterval(() => {   // no time cap: the player may reach the rect any time (Fable review)
      const lv = probe.reduce((s, r) => s + tr.levelAt(r[0], r[1]), 0);
      if (lv !== last) { last = lv; anchor(); }
    }, 1000);
  }
  // the city's own material program + uniforms (atlas textures, uCityNight) shared, so night lights and memory follow
  // the city (Fable review): a new MeshStandardMaterial whose onBeforeCompile runs the city's patch, then ours
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0, envMapIntensity: 1.0 });
  m.onBeforeCompile = (shader, r) => {
    cityMaterial.onBeforeCompile(shader, r);
    shader.uniforms.uExpV2 = { value: tex };
    shader.uniforms.uExpV2X = { value: v2X };
    if (roofBin) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aRoof;\nvarying vec3 vRoof;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoof = aRoof;');
      shader.fragmentShader = '#define V2_BAKED\nvarying vec3 vRoof;\n' + shader.fragmentShader;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform float uCityNight;', 'uniform float uCityNight;\nuniform sampler2D uExpV2; uniform vec4 uExpV2X;')
      .replace('diffuseColor.rgb *= cityAlb.rgb * cityTint;', `
#ifdef V2_BAKED
vec3 v2Roof = pow(vRoof, vec3(2.2));
#else
vec2 v2uv = (vCityWorld.xz - uExpV2X.xy) * uExpV2X.zw;
vec3 v2Roof = pow(texture(uExpV2, v2uv).rgb, vec3(2.2));
#endif
float v2Up = smoothstep(0.55, 0.7, (vec4(normalize(vNormal), 0.0) * viewMatrix).y);   // world-up faces only
#ifdef V2_FLAT
vec3 v2Wall = pow(vTint, vec3(2.2)) * (1.0 - 0.6 * smoothstep(0.1, 0.4, cityMat.b)) * mix(1.0, 0.8, step(21.5, vLayer) * step(vLayer, 26.5));
#else
vec3 v2Wall = cityAlb.rgb * cityTint;
#endif
diffuseColor.rgb *= mix(v2Wall, v2Roof, v2Up);
cityMat.g = mix(cityMat.g, 0.9, v2Up);`);
    if (V2_FLAT) {
      shader.fragmentShader = '#define V2_FLAT\n' + shader.fragmentShader;
      // flat look: no atlas normal map
      shader.fragmentShader = shader.fragmentShader.replace(/float fade = uCityNormalScale \* [^;]+;/, 'float fade = 0.0;');
    }
  };
  // the city program's variant defines (CITY_NIGHT_WIN on night pages) go with its patch, and into the cache key
  if (cityMaterial.defines) m.defines = { ...(m.defines || {}), ...cityMaterial.defines };
  const cityKey = cityMaterial.defines && cityMaterial.defines.CITY_NIGHT_WIN ? '_nw' : '';
  m.customProgramCacheKey = () => 'city_v2_' + V2B + (roofBin ? '_baked' : '') + cityKey;
  m.name = 'v2_buildings';
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'v2_buildings';
  mesh.castShadow = shadows; mesh.receiveShadow = true;
  mesh.userData.reanchor = anchor;
  mesh.userData.dispose = () => { clearInterval(reanchorId); geo.dispose(); m.dispose(); };
  mesh.userData.stats = meta.stats;
  if (typeof window !== 'undefined') window.__mapexpV2 = true;   // tools/mapexp/capture.mjs waits for it
  console.info(`[mapexp] v2 buildings: ${meta.stats.buildings} buildings, ${meta.stats.triangles} triangles, ${(bin.byteLength / 1e6).toFixed(1)} MB`);
  return mesh;
}
