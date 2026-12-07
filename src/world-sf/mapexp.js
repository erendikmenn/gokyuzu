// İstanbul map experiment (comparison prototype, NOT the shipped look): only active with ?mapexp=b|c|d|e|f on ?map=ist.
// Without the flag nothing here runs and every shader / asset path is the one the game ships.
//   b: OSM ground classes + road distance overlay (2 m, test regions) + the 16 m landclass.png everywhere in the core
//   c: b + 2 m coast signed distance (sharp coastline, quay edge, foam line, shallow tint)
//   d: c + İstanbul facade / roof atlas (assets/ist/_exp/atlas/) + 2–4 storey heights on the historic peninsula
//   e: d + re-modelled Galata Kulesi (assets/ist/_exp/landmarks/)
//   f: e + denser street trees (if built)
// Prototype path: GLSL through onBeforeCompile like the rest of the terrain; the permanent version is meant to be
// written in TSL (see the comparison report).
import * as THREE from 'three';
import { assetData } from '../core/assets.js';

const LEVELS = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5 };
const param = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('mapexp');
/** 0 = off (the live game, variant A), 1 = b … 5 = f. */
export const MAPEXP = param && LEVELS[param.toLowerCase()] !== undefined ? LEVELS[param.toLowerCase()] : 0;
export const mapExpOn = (map) => MAPEXP > 0 && !!map && map.id === 'ist';
export const mapExpStats = { bytes: 0, gpuBytes: 0, files: [] };

const EXP_ROOT = new URL('../../assets/ist/_exp/', import.meta.url).href;
export const expUrl = (p) => EXP_ROOT + p;

async function bitmapTexture(url, { mips = true, linear = true } = {}) {
  const blob = await assetData(url, 'blob');
  mapExpStats.bytes += blob.size; mapExpStats.files.push([url.replace(/^.*\/assets\//, 'assets/'), blob.size]);
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : (linear ? THREE.LinearFilter : THREE.NearestFilter);
  t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  t.anisotropy = 8;   // grazing cockpit angles: roads / coast stay sharp (Fable review)
  t.needsUpdate = true;
  mapExpStats.gpuBytes += bmp.width * bmp.height * 4 * (mips ? 4 / 3 : 1);
  return t;
}

/** Adds the experiment uniforms to the terrain's shared uniforms (overlay textures load in the background). */
export async function setupTerrainExp(shared, base) {
  const empty = new THREE.DataTexture(new Uint8Array([0, 128, 255, 0]), 1, 1, THREE.RGBAFormat); empty.needsUpdate = true;
  Object.assign(shared, {
    uExpOv0: { value: empty }, uExpOv0X: { value: new THREE.Vector4(0, 0, 0, 0) },
    uExpOv1: { value: empty }, uExpOv1X: { value: new THREE.Vector4(0, 0, 0, 0) },
    uExpLc: { value: empty }, uExpLcX: { value: new THREE.Vector4(0, 0, 0, 0) },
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
  await Promise.all([ov('core', 0), ov('ltfm', 1), lc()].map((p) => p.catch((e) => console.warn('[mapexp] overlay', e))));
  if (typeof window !== 'undefined') window.__mapexpReady = true;   // tools/mapexp/capture.mjs waits for it
  console.info(`[mapexp] level ${MAPEXP}: overlays ${(mapExpStats.bytes / 1e6).toFixed(1)} MB download, ~${(mapExpStats.gpuBytes / 1048576).toFixed(0)} MB GPU`);
}

const PARS = /* glsl */`
uniform sampler2D uExpOv0; uniform vec4 uExpOv0X;
uniform sampler2D uExpOv1; uniform vec4 uExpOv1X;
uniform sampler2D uExpLc; uniform vec4 uExpLcX;
float sfExpIn;      // 0..1 inside a 2 m overlay (fades out over the last 150 m of its edge)
vec4 sfExpLin;      // linear sample (G road distance, B coast distance)
vec4 sfExpNear;     // nearest texel (R class, A road class)
float sfExpPx;      // metres per screen pixel on the ground
void sfExpSample(sampler2D t, vec4 xf, vec2 gx, vec2 gy) {
  vec2 uv = (vSfWorld.xz - xf.xy) * xf.zw;
  vec2 e = min(uv, 1.0 - uv) / max(xf.zw, vec2(1e-9));   // metres to the edge
  float w = (xf.z > 0.0) ? clamp(min(e.x, e.y) / 150.0, 0.0, 1.0) : 0.0;
  if (w <= 0.0) return;
  vec4 l = textureGrad(t, uv, gx * xf.zw, gy * xf.zw);
  ivec2 sz = textureSize(t, 0);
  vec4 n = texelFetch(t, clamp(ivec2(uv * vec2(sz)), ivec2(0), sz - 1), 0);
  // distances are not blended toward a default (roads would narrow in the edge band); the effects scale with sfExpIn
  sfExpLin = l; sfExpNear = n; sfExpIn = max(sfExpIn, smoothstep(0.0, 1.0, w));
}
`;

// after the land coverage `a` (imagery alpha + slope rule) is known: 2 m coast distance replaces the imagery alpha
const COAST = /* glsl */`
  sfExpIn = 0.0; sfExpLin = vec4(0.0, 1.0, 0.5, 0.0); sfExpNear = vec4(0.0);
  vec2 sfEgx = dFdx(vSfWorld.xz), sfEgy = dFdy(vSfWorld.xz);
  sfExpPx = max(sqrt(length(sfEgx) * length(sfEgy)), 0.02);   // geometric mean of the two axes (anisotropic footprint)
  sfExpSample(uExpOv0, uExpOv0X, sfEgx, sfEgy);
  sfExpSample(uExpOv1, uExpOv1X, sfEgx, sfEgy);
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
    float n1 = texture2D(uDetailTex, vSfWorld.xz / 7.0).r - 0.5;
    float n2 = texture2D(uDetailTex, vSfWorld.xz / 29.0 + 0.17).g - 0.5;
    // 16 m landclass everywhere in the core (outside the 2 m overlays): per-class grain so magnified 4 m photo pixels
    // read as canopy / roofs instead of beige blur
    vec2 lcUv = (vSfWorld.xz - uExpLcX.xy) * uExpLcX.zw;
    if (uExpLcX.z > 0.0 && all(greaterThan(lcUv, vec2(0.0))) && all(lessThan(lcUv, vec2(1.0)))) {
      ivec2 lsz = textureSize(uExpLc, 0);
      float lc = texelFetch(uExpLc, ivec2(lcUv * vec2(lsz)), 0).r * 255.0;
      float w = (1.0 - sfExpIn) * (1.0 - far);
      if (lc > 6.5 && lc < 8.5) land *= 1.0 + w * (n1 * 0.9 + n2 * 0.6);                       // forest / scrub: canopy clumps
      else if (lc > 0.5 && lc < 3.5) land *= 1.0 + w * (n1 * 0.55 + n2 * 0.25) * (0.4 + 0.6 * gNear);   // built-up: roof speckle
      else if (lc > 3.5 && lc < 6.5 || lc > 8.5 && lc < 9.5) land = mix(land, land * vec3(0.92, 1.04, 0.9) * (1.0 + n2 * 0.35), w);
    }
    if (sfExpIn > 0.0) {
      float cls = floor(sfExpNear.r * 255.0 + 0.5);
      float rcl = floor(sfExpNear.a * 255.0 + 0.5);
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
      land = mix(land, mix(tgt, land, keep), sfExpIn * (1.0 - far * 0.5));
      // roads: asphalt with a sub-pixel edge, lighter kerb / sidewalk band; pedestrian ways = stone paving
      float rd = (sfExpLin.g * 255.0 - 128.0) / 8.0;   // m, < 0 on the carriageway
      float onRoad = 1.0 - smoothstep(-0.5 * sfExpPx - 0.1, 0.5 * sfExpPx + 0.1, rd);
      float kerb = (1.0 - smoothstep(1.2, 2.6 + sfExpPx, rd)) * (1.0 - onRoad) * gNear * step(rcl, 4.5);   // no kerb along footways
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
  }
`;

// inside the water branch, after the water colour: shallow tint + foam along the 2 m coastline
const WATER = /* glsl */`
#if MAPEXP >= 2
    if (sfExpIn > 0.0) {
      float cd = (sfExpLin.b * 255.0 - 128.0) / 4.0;   // m, < 0 in the water
      float shoreW = 1.0 - smoothstep(0.0, 22.0, -cd);
      wcol = mix(wcol, vec3(0.030, 0.068, 0.060), shoreW * 0.55 * sfExpIn);
      float lap = smoothstep(4.5 + sfExpPx, 0.0, -cd) * (1.0 - smoothstep(-0.2, 0.4, cd));
      float fn2 = textureGrad(uWaveTex, vSfWorld.xz / 9.0 + uTime * vec2(0.05, 0.03), sfGx / 9.0, sfGy / 9.0).b;
      // the 2.9 m swash bands only while a texel is resolved (moiré beyond ~1 km otherwise)
      float foamC = lap * smoothstep(0.35, 0.75, fn2 + 0.25 * sin(-cd * 2.2 + uTime * 1.3) * smoothstep(1.5, 0.5, sfExpPx));
      swash = mix(swash, 0.0, sfExpIn);
      wcol = mix(wcol, vec3(0.55), clamp(foamC, 0.0, 1.0) * 0.7 * sfExpIn * (1.0 - smoothstep(600.0, 2500.0, sfDist)));
    }
#endif
`;

/** Patch the terrain fragment source (FRAG_PARS + FRAG_MAP replacement already applied). */
export function patchTerrainFragment(src) {
  const anchorA = 'a = max(a, smoothstep(maxSlope, maxSlope * 1.8, faceSlope));';
  const anchorL = '  // water: skipped for pure-land fragments';
  const anchorW = '    float foam = (swash';
  if (!src.includes(anchorA) || !src.includes(anchorL) || !src.includes(anchorW)) { console.warn('[mapexp] terrain shader anchors not found'); return src; }
  return src
    .replace('void main() {', `${PARS}\nvoid main() {`)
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
