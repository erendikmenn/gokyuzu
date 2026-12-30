// W1: terrain + water material. A MeshStandardMaterial per tile (so three's lights, SunLight cascades, environment
// map, log depth and the aerial-perspective chunk all apply) patched with onBeforeCompile:
//   - diffuse = aerial photo (alpha = land coverage); water where alpha -> 0 (bay, ocean, lakes)
//   - water: procedural multi-scale wave normals, low roughness (sun glitter + sky reflection with fresnel via the PMREM
//     environment), subsurface color from real bathymetry (assets/sf/terrain/water_depth.png), shore foam/turbidity
// All tiles share one GPU program (customProgramCacheKey).
import * as THREE from 'three';
import '../core/dark-lights.js';   // (before the chunk is copied below)
import { glintGLSL } from './sea.js';
import { groundDepth, groundPass } from './environment-atmosphere.js';
import { patchTerrainFragment } from './mapexp.js';
import { fadeDepth } from './terrain-handoff.js';
import { farGround } from './terrain-far.js';
import { NIGHT_GROUND_PARS, NIGHT_GROUND_FRAG } from './night_ground.js';

/**
 * Where the spring snow of Türkiye begins, above its lowest line (Uludağ, wet and near the sea: SF_SNOW): inland 700 m higher, half of
 * that along the wet Black Sea, toward Ağrı and the Cilo another 250 m. With one line for the whole country the plateau of
 * Erzurum and Kars (1 900 to 2 400 m) would be white. Never below 0: the shaders skip everything lower than SF_SNOW - 770.
 */
export const SNOW_LINE = 2130;
export const snowRise = {
  at: (x, z) => 700 * step3(60000, 200000, Math.hypot(x - 24000, z - 106000)) * (0.5 + 0.5 * step3(-70000, 10000, z)) + 250 * step3(700000, 1250000, x),
  glsl: (p) => `700.0 * smoothstep(60000.0, 200000.0, length(${p}.xz - vec2(24000.0, 106000.0))) * (0.5 + 0.5 * smoothstep(-70000.0, 10000.0, ${p}.z)) + 250.0 * smoothstep(700000.0, 1250000.0, ${p}.x)`,
};
function step3(a, b, v) { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }

/** Tileable wave slope texture (RG = d h/dx, d h/dz), from a sum of directional waves with integer wave numbers. */
export function createWaveTexture(size = 256, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const waves = [];
  const wind = -0.35;   // radians: dominant travel direction (roughly from the WNW)
  for (let k = 0; k < 42; k++) {
    const mag = 1 + Math.floor(Math.pow(rnd(), 1.6) * 22);
    const ang = wind + (rnd() - 0.5) * (k < 20 ? 1.3 : 3.2);
    const kx = Math.round(Math.cos(ang) * mag), ky = Math.round(Math.sin(ang) * mag);
    if (kx === 0 && ky === 0) continue;
    const len = Math.hypot(kx, ky);
    const amp = 1 / Math.pow(len, 1.25);
    waves.push({ kx, ky, amp, ph: rnd() * Math.PI * 2 });
  }
  const dx = new Float32Array(size * size), dy = new Float32Array(size * size);
  let maxs = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sx = 0, sy = 0;
    for (const w of waves) {
      const a = 2 * Math.PI * (w.kx * x + w.ky * y) / size + w.ph;
      // sharpened crests: derivative of a trochoid-ish profile
      const c = Math.cos(a);
      const d = c * (1 + 0.35 * Math.sin(a));
      sx += w.amp * w.kx * d;
      sy += w.amp * w.ky * d;
    }
    dx[y * size + x] = sx; dy[y * size + x] = sy;
    maxs = Math.max(maxs, Math.abs(sx), Math.abs(sy));
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round(127.5 + 127 * dx[i] / maxs);
    data[i * 4 + 1] = Math.round(127.5 + 127 * dy[i] / maxs);
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTerrainShared({ depthTex, waveTex, detailTex, rootMinX, rootMinZ, rootSize = 131072 }) {
  return {
    uDetailTex: { value: detailTex },
    uTime: { value: 0 },
    uWaveTex: { value: waveTex },
    uDepthTex: { value: depthTex },
    uDepthXform: { value: new THREE.Vector4(1 / rootSize, 1 / rootSize, -rootMinX / rootSize + 0.5 / 4096, -rootMinZ / rootSize + 0.5 / 4096) },
    uLand: { value: new THREE.Vector4(1.0, 1.0, 1.0, 1.1) },   // rgb gain, saturation
    uWaterDeep: { value: new THREE.Color(0.010, 0.027, 0.033) },
    uWaterShallow: { value: new THREE.Color(0.050, 0.066, 0.052) },
    uWaterOcean: { value: new THREE.Color(0.007, 0.024, 0.044) },
    uWaveScale: { value: 1.0 },
    uLandSpec: { value: 0.3 },
    uSunVisOn: { value: 0 },
    uDebug: { value: 0 },
  };
}

const VERT_PARS = /* glsl */`
uniform vec4 uImgXform;
uniform float uMorph;
attribute float parentY;
attribute float sunVis;
varying float vSunVis;
varying vec2 vSfUv;
varying vec3 vSfWorld;
`;
const VERT_MAIN = /* glsl */`
vSunVis = sunVis;
vSfUv = position.xz * uImgXform.xy + uImgXform.zw;
vSfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

// Batched tiles (terrain-batch.js, WebGL only): one instanced draw per imagery chunk. The shared grid carries
// (i, j, skirt) per vertex; a tile's heights, parent surface, normal and sun visibility come from the geometry atlases
// (texelFetch: no filtering), its per-tile values from instance attributes, its imagery from a texture array layer.
// Every value is the one the tile mesh uses (normal: int8 + 128, decoded like a normalized Int8 attribute).
const VERT_PARS_B = /* glsl */`
attribute vec3 aIJ;    // grid vertex (i, j) the vertex copies; z = 1 on the skirt
attribute vec4 iTile;  // x = vertex spacing (m), y = skirt depth (m), z = morph, w = geometry slot (below 0: -1 - slot, a half grid)
attribute vec4 iImg;   // uImgXform
attribute vec3 iTex;   // x = imagery texel size (m), y = imagery layer, z = fold: 1 = every second vertex lies between its neighbours
uniform highp sampler2D uGeoH;   // RG32F: height, parent surface height
uniform highp sampler2D uGeoN;   // RGBA8: normal, sun visibility
flat varying vec4 vSfTile;
flat varying float vSfLayer;
varying vec2 vSfGrid;
varying float vSunVis;
varying vec2 vSfUv;
varying vec3 vSfWorld;
`;
const NORMAL_B = /* glsl */`
int sfSlot = int((iTile.w < 0.0 ? -1.0 - iTile.w : iTile.w) + 0.5);
ivec2 sfTexel = ivec2((sfSlot % SF_GEO_ROW) * 65 + int(aIJ.x), (sfSlot / SF_GEO_ROW) * 65 + int(aIJ.y));
vec4 sfGeoN = texelFetch(uGeoN, sfTexel, 0);
vec3 objectNormal = max((floor(sfGeoN.xyz * 255.0 + 0.5) - 128.0) / 127.0, -1.0);
`;
const BEGIN_B = /* glsl */`
vec2 sfGeoH = texelFetch(uGeoH, sfTexel, 0).rg;
ivec2 sfOdd = ivec2(aIJ.xy) & 1;   // (the half grid leaves these out: the middle of an edge, or of its diagonal)
if (iTex.z > 0.0 && sfOdd.x + sfOdd.y > 0) sfGeoH.x = mix(sfGeoH.x, 0.5 * (texelFetch(uGeoH, sfTexel - sfOdd, 0).r + texelFetch(uGeoH, sfTexel + sfOdd, 0).r), iTex.z);
vec3 transformed = vec3(aIJ.x * iTile.x, mix(sfGeoH.y, sfGeoH.x, iTile.z) - aIJ.z * iTile.y, aIJ.y * iTile.x);
`;
const VERT_MAIN_B = /* glsl */`
vSunVis = sfGeoN.a;
vSfUv = transformed.xz * iImg.xy + iImg.zw;
vSfWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
vSfTile = vec4(iTile.x, iTex.x, iTile.w, 0.0);
vSfLayer = iTex.y;
vSfGrid = aIJ.xy;
`;
// A half grid (every second vertex: terrain-batch.js halfGridUnseen) takes its normal and baked sunlight from the atlas at every
// pixel: the light on the ground keeps the detail of the full grid. (clamp: at a tile's edge a multisampled pixel's centre may lie
// outside the tile, and the atlas holds another one there.)
const LIGHT_B = /* glsl */`
vec3 sfVertexN = vNormal;
float sfVertexSun = vSunVis;
if (vSfTile.z < 0.0) {
  int sfSlot = int(-0.5 - vSfTile.z);
  vec4 g = textureLod(uGeoN, (vec2(ivec2(sfSlot % SF_GEO_ROW, sfSlot / SF_GEO_ROW) * 65) + clamp(vSfGrid, 0.0, 64.0) + 0.5) / vec2(textureSize(uGeoN, 0)), 0.0);
  sfVertexN = (viewMatrix * vec4(g.xyz * 255.0 - 128.0, 0.0)).xyz;
  sfVertexSun = g.a;
}
`;

const FRAG_PARS = /* glsl */`
uniform sampler2D uImg;
uniform vec4 uTile;   // x = vertex spacing (m), y = imagery texel size (m)
uniform sampler2D uWaveTex;
uniform sampler2D uDepthTex;
uniform sampler2D uDetailTex;
uniform vec4 uDepthXform;
#ifdef SF_SHORE_INSET
uniform vec4 uShoreBox;
uniform vec4 uShoreXform;
uniform float uShoreSand;     // blue channel of the inset: 1 clear water over sand, 0 open sea like the whole map's
#endif
uniform vec4 uLand;
uniform vec3 uWaterDeep;
uniform vec3 uWaterShallow;
uniform vec3 uWaterOcean;
uniform float uTime;
uniform float uWaveScale;
uniform float uLandSpec;
uniform float uSunVisOn;
uniform float uDebug;
varying float vSunVis;
varying vec2 vSfUv;
varying vec3 vSfWorld;
float sfLandA;
float sfShore;
float sfDist;
float sfWind = 0.5;   // slow wind patches over the water, 0..1 (0.5: none)
vec3 sfWaterN;
float sfSnow = 0.0;     // how much of it is snow
const mat2 SF_R1 = mat2(0.8776, 0.4794, -0.4794, 0.8776);
const mat2 SF_R2 = mat2(0.4536, -0.8912, 0.8912, 0.4536);
const mat2 SF_R3 = mat2(-0.6663, 0.7457, -0.7457, -0.6663);
#ifndef SF_WATER
  #define SF_WATER 2
#endif
// The water maths runs only where water shows (FRAG_MAP: sfLandA < 1), i.e. in non-uniform control flow, where
// implicit texture derivatives are undefined (2x2 pixel quads that straddle a coastline). So the fetches in there take
// explicit gradients: gx, gy = dFdx / dFdy of the world position xz, taken outside the branch; every texture coordinate
// is linear in it, so its gradient is the same linear map of gx, gy (anisotropic filtering applies as before).
vec2 sfWaveSlope(vec2 p, float dist, vec2 gx, vec2 gy) {
  vec2 s = vec2(0.0);
#if SF_WATER >= 1
  // regional choppiness variation breaks up any visible repetition
  float region = textureGrad(uWaveTex, p / 2900.0, gx / 2900.0, gy / 2900.0).b;
  float region2 = textureGrad(uWaveTex, SF_R2 * p / 1100.0 + 0.37, SF_R2 * gx / 1100.0, SF_R2 * gy / 1100.0).b;
  sfWind = 0.5 * (region + region2);
#else
  float region = 0.5, region2 = 0.5;
#endif
  s += SF_R1 * (textureGrad(uWaveTex, SF_R1 * p / 67.0 + uTime * vec2(0.012, 0.007), SF_R1 * gx / 67.0, SF_R1 * gy / 67.0).xy - 0.5) * (0.6 + 0.8 * region);
  // (the short waves have no weight past 3.5 km and 350 m: not read there)
  if (dist < 3500.0) s += SF_R2 * (textureGrad(uWaveTex, SF_R2 * p / 23.3 + uTime * vec2(-0.021, 0.029), SF_R2 * gx / 23.3, SF_R2 * gy / 23.3).xy - 0.5) * (0.4 + 0.6 * region2) * (1.0 - smoothstep(900.0, 3500.0, dist));
#if SF_WATER >= 1
  s += SF_R3 * (textureGrad(uWaveTex, SF_R3 * p / 241.0 + uTime * vec2(0.0041, -0.0019), SF_R3 * gx / 241.0, SF_R3 * gy / 241.0).xy - 0.5) * 0.7;
#endif
#if SF_WATER >= 2
  if (dist < 350.0) s += (textureGrad(uWaveTex, p / 7.9 + uTime * vec2(0.06, 0.04), gx / 7.9, gy / 7.9).xy - 0.5) * 0.35 * (1.0 - smoothstep(60.0, 350.0, dist));
#endif
  return s * 0.6 * uWaveScale;
}
`;

// San Francisco's open sea (another map replaces these two lines, terrainMaterialState.ocean)
const PACIFIC = `    float coastX = vSfWorld.z > -21200.0 ? -11100.0 : -9700.0;
    float ocean = smoothstep(coastX + 500.0, coastX - 900.0, vSfWorld.x);`;
// replaces <map_fragment>
/** Between these the rock looks out of the snow: 1 - cos(slope), 32 to 39 degrees. */
export const ROCK = [0.15, 0.22];
const FRAG_PHOTO = /* glsl */`
{
  vec4 img = texture2D(uImg, vSfUv);
  // sharpen the 1 m coastline when magnified, keep coverage when minified
  float texels = length(fwidth(vSfUv * 512.0));
  float a = img.a;
  a = mix(a, smoothstep(0.25, 0.75, a), clamp(1.0 - texels, 0.0, 1.0));
  // water only on (near) flat faces: seawalls / banks between a water vertex and a land vertex are land. The allowed
  // slope grows with the tile's vertex spacing so coarse distant tiles keep the imagery coastline.
  if (a < 1.0) {   // (land stays land)
  vec3 fn = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);   // interpolated vertex normal, world space
  float faceSlope = length(fn.xz) / max(abs(fn.y), 1e-3);
  float maxSlope = 0.2 + uTile.x * 0.035;
  a = max(a, smoothstep(maxSlope, maxSlope * 1.8, faceSlope));
  // the foot of a seawall: 4 m down over one 5 m step, and where the shore runs across the grid every second triangle lies too flat for that rule and was
  // water up the wall, a row of teeth (KSFO, before 28R). On the finest tiles what is above the sea and not level is land
  if (uTile.x < 4.5 && vSfWorld.y < 6.0) a = max(a, smoothstep(0.03, 0.08, faceSlope) * smoothstep(0.05, 0.25, vSfWorld.y));
  }
  sfLandA = a;
  vec3 land = img.rgb * uLand.rgb;
  float l = dot(land, vec3(0.2126, 0.7152, 0.0722));
  land = max(mix(vec3(l), land, uLand.a), 0.0);
  sfDist = length(vSfWorld - cameraPosition);
  vec2 sfGx = dFdx(vSfWorld.xz), sfGy = dFdy(vSfWorld.xz);   // in uniform control flow (see sfWaveSlope)
`;
const FRAG_LAND = FRAG_PHOTO + /* glsl */`  // close-range ground detail: fine grain + metre-scale variation break up the magnified 1 m photo
  float dfade = 1.0 - smoothstep(80.0, 600.0, sfDist);
  if (SF_WATER >= 1 && dfade > 0.0 && a > 0.0) {   // (open water: none of it would show)
    float g1 = textureGrad(uDetailTex, vSfWorld.xz / 23.0, sfGx / 23.0, sfGy / 23.0).r;
    float g2 = textureGrad(uDetailTex, vSfWorld.xz / 97.0 + 0.31, sfGx / 97.0, sfGy / 97.0).g;
    land *= 1.0 + ((g1 - 0.5) * 0.45 + (g2 - 0.5) * 0.35) * dfade;
  }
#if defined(SF_GROUND_FAR) && SF_WATER >= 1
  // from 150 m to 7 km the photo is magnified or just sharp enough: woods are a flat green, fields a smear. Woods get crowns
  // (clumps of 8 to 16 m, lit from the sun's side: the difference of two samples toward the sun), open land soft patches.
  // World xz at one scale, so nothing jumps when a finer tile arrives; mipmaps take it out where it is below a pixel
  float mfade = smoothstep(120.0, 500.0, sfDist) * (1.0 - smoothstep(4000.0, 7000.0, sfDist));
  if (mfade > 0.0 && a > 0.0) {
    vec2 mUv = SF_R1 * vSfWorld.xz / 430.0;
    vec3 m1 = textureGrad(uDetailTex, mUv, SF_R1 * sfGx / 430.0, SF_R1 * sfGy / 430.0).rgb - 0.5;
    float woods = smoothstep(0.10, 0.45, (2.0 * land.g - land.r - land.b) / max(2.0 * l, 1e-3)) * (1.0 - smoothstep(0.10, 0.22, l));
    float m2 = 0.0;   // (the second sample only where there are trees)
    if (woods > 0.0) m2 = textureGrad(uDetailTex, mUv + SF_R1 * SF_GROUND_SUN * (7.0 / 430.0), SF_R1 * sfGx / 430.0, SF_R1 * sfGy / 430.0).g - 0.5;
    land *= 1.0 + mfade * mix(m1.g * 0.32 + m1.b * 0.20, (m1.g - m2) * 1.3 + m1.g * 0.5 + m1.b * 0.25, woods);
    land *= 1.0 + mfade * (1.0 - woods) * m1.b * vec3(0.05, 0.0, -0.06);
  }
#endif
`;
const SPRING_SNOW = /* glsl */`#ifdef SF_SNOW
  // spring snow on the summits: from its line up, in patches, less on dark rock and woods
  if (vSfWorld.y > SF_SNOW - 770.0) {   // (nothing can be left of it below: noise up to 590, brightness 90, the fade 90)
    float above = vSfWorld.y - (SF_SNOW + ${snowRise.glsl('vSfWorld')}) + min(l - 0.12, 0.1) * 900.0;
    if (above > -680.0) {
      vec2 sn = textureGrad(uDetailTex, vSfWorld.xz / 2300.0, sfGx / 2300.0, sfGy / 2300.0).bg - 0.5;
      float snow = smoothstep(-90.0, 170.0, above + sn.x * 800.0 + sn.y * 380.0);
      if (snow > 0.0) {   // (long low ripples of the wind near by)
        float rip = textureGrad(uDetailTex, vSfWorld.xz * vec2(0.021, 0.055), sfGx * vec2(0.021, 0.055), sfGy * vec2(0.021, 0.055)).g - 0.5;
        land = mix(land, vec3(0.87, 0.92, 0.98) * (1.0 + 0.16 * rip), snow * 0.94); sfSnow = snow;
        // steep ground sheds it: dark ribs of rock with snow lying in lines on their ledges (from 28 degrees on: the height model has
        // rounded the cliffs). Where they are says the slope and the noise of the snow, the ledges one more read, only there
        vec3 up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
        if (up.y < 0.88) {
          vec2 d = vec2(0.00066, 0.00050), q = vec2(dot(vSfWorld.xz, d), vSfWorld.y * 0.0046), qx = vec2(dot(sfGx, d), -dot(up.xz, sfGx) / up.y * 0.0046), qy = vec2(dot(sfGy, d), -dot(up.xz, sfGy) / up.y * 0.0046);
          vec3 st = textureGrad(uDetailTex, q, qx, qy).rgb - 0.5;
          float bare = smoothstep(${ROCK[0]}, ${ROCK[1]}, 1.0 - up.y + sn.y * 0.22 + st.g * 0.14 + rip * 0.16) * smoothstep(0.12, 0.17, 1.0 - up.y) * snow;
          land = mix(land, vec3(0.105, 0.103, 0.108) * (1.0 + 0.8 * st.b + 0.7 * st.g + 1.3 * rip), bare); sfSnow = snow * (1.0 - bare);
        }
      }
    }
  }
#endif
`;
const FRAG_WATER = /* glsl */`
  // water: skipped for pure-land fragments (sfLandA == 1: the colour below is mix(wcol, land, 1.0) = land, the normal,
  // roughness and specular mixes also take the land side), about 10 % of the GPU frame over land; debug views need it all
  vec3 wcol = vec3(0.0);
  float sfDbg = 0.0;
  sfShore = 0.0;
  sfWaterN = vec3(0.0, 1.0, 0.0);
  if (sfLandA < 1.0 || uDebug > 0.5) {
    vec4 depthXform = uDepthXform;
#ifdef SF_SHORE_INSET
    bool coastal = all(lessThan(abs(vSfWorld.xz - uShoreBox.xy), uShoreBox.zw));
    depthXform = coastal ? uShoreXform : depthXform;
#endif
    vec2 dUv = vSfWorld.xz * depthXform.xy + depthXform.zw;
    vec3 dEnc = textureGrad(uDepthTex, dUv, sfGx * depthXform.xy, sfGy * depthXform.xy).rgb;
    float depth = dEnc.r * dEnc.r * 60.0;
    float shoreDist = dEnc.g * dEnc.g * 2000.0;              // global distance to shore (m), smooth at 32 m/texel
    sfShore = smoothstep(160.0, 0.0, shoreDist) * (1.0 - a);
    // Pacific side: west of the SF/Peninsula coast south of Lands End, west of the bridge in the Golden Gate strait
    float coastX = vSfWorld.z > -21200.0 ? -11100.0 : -9700.0;
    float ocean = smoothstep(coastX + 500.0, coastX - 900.0, vSfWorld.x);
    vec3 deep = mix(uWaterDeep, uWaterOcean, ocean);
    wcol = mix(uWaterShallow, deep, smoothstep(0.5, 14.0, depth));
    wcol = mix(wcol, uWaterShallow * 1.35, sfShore * 0.6);
#ifdef SF_SHORE_INSET
    if (coastal) wcol = mix(wcol, vec3(0.022, 0.31, 0.32), dEnc.b * uShoreSand);
#endif
    vec2 slope = sfWaveSlope(vSfWorld.xz, sfDist, sfGx, sfGy);
    float fade = 1.0 - smoothstep(800.0, 12000.0, sfDist) * 0.6;
    slope *= fade * mix(0.55, 1.0, smoothstep(0.5, 6.0, depth)) * mix(0.35, 1.0, 1.0 - smoothstep(0.4, 1.2, abs(vSfWorld.y)));
    sfWaterN = normalize(vec3(-slope.x, 1.0, -slope.y));
    // keep the mirror direction above the horizon (a facet reflecting downward would see more water, not dark ground)
    vec3 Vw = normalize(cameraPosition - vSfWorld);
    float ry = reflect(-Vw, sfWaterN).y;
    sfWaterN = normalize(mix(sfWaterN, vec3(0.0, 1.0, 0.0), clamp((0.06 - ry) * 6.0, 0.0, 1.0)));
    // thin swash line at the waterline + breaking surf on the exposed Pacific beaches: bands follow the iso-lines of a
    // ~160 m blurred land coverage (parallel to the coast) and travel shoreward
    float seaLvl = 1.0 - smoothstep(0.4, 1.2, abs(vSfWorld.y));   // lakes/lagoons above sea level: calm, no surf
    float swash = smoothstep(0.45, 0.02, 1.0 - img.a) * (1.0 - a);
    float surfZone = ocean * smoothstep(280.0, 40.0, shoreDist) * smoothstep(11.0, 1.5, depth) * (1.0 - a);
    if (swash + surfZone > 0.0) {   // (off the shore there is no foam: its two textures are not read)
    float foamN = textureGrad(uWaveTex, vSfWorld.xz / 31.0 + uTime * vec2(0.013, 0.021), sfGx / 31.0, sfGy / 31.0).b;
#if SF_WATER >= 1
    float sets = textureGrad(uWaveTex, vSfWorld.xz / 610.0 + vec2(0.37, uTime * 0.0015), sfGx / 610.0, sfGy / 610.0).b;   // breaking sections vary along the shore
    float crest = smoothstep(0.74, 0.97, sin(shoreDist * 0.075 + uTime * 0.55 + foamN * 1.6 + sets * 4.0) * 0.5 + 0.5) * smoothstep(0.3, 0.62, sets);
    float surf = surfZone * (crest * 0.85 + 0.5 * smoothstep(100.0, 15.0, shoreDist)) * smoothstep(0.25, 0.7, foamN + 0.15);
#else
    float surf = surfZone * 0.35 * smoothstep(100.0, 15.0, shoreDist);
#endif
    float foam = (swash * 0.6 * smoothstep(0.3, 0.7, foamN) + surf) * seaLvl;
    wcol = mix(wcol, vec3(0.62), clamp(foam, 0.0, 1.0) * 0.85);
    }
    if (uDebug > 0.5) sfDbg = uDebug < 1.5 ? ocean : uDebug < 2.5 ? shoreDist / 500.0 : uDebug < 3.5 ? depth / 20.0 : uDebug < 4.5 ? surfZone : uDebug < 5.5 ? sfShore : uDebug < 6.5 ? vSunVis
        : uDebug < 7.5 ? sfLandA : uDebug < 8.5 ? uTile.x / 32.0 : uDebug < 9.5 ? img.a * 10.0 : abs(vSfWorld.y) * 0.5;
  }
  diffuseColor.rgb = mix(wcol, land, sfLandA);
  if (uDebug > 0.5) diffuseColor.rgb = vec3(sfDbg);
}
`;

const FRAG_MAP = FRAG_LAND + SPRING_SNOW + FRAG_WATER;

const FRAG_ROUGH = /* glsl */`
float roughnessFactor = roughness;
{
#ifdef SF_SEA_ROUGH
  // where the waves are smaller than a pixel they widen the reflection: slope variance of a 5 m/s breeze (Cox and Munk 1954),
  // in patches of more and less wind. A broad, broken glitter instead of a smooth white blob
  float wr = mix(0.05, SF_SEA_ROUGH + 0.30 * (sfWind - 0.5), smoothstep(150.0, 4500.0, sfDist));
#else
  float wr = mix(0.05, 0.24, smoothstep(200.0, 7000.0, sfDist));
#endif
  roughnessFactor = mix(wr, roughness, sfLandA);
}
`;

const FRAG_NORMAL = /* glsl */`
if (sfLandA < 1.0) {
  vec3 wn = normalize((viewMatrix * vec4(sfWaterN, 0.0)).xyz);
  normal = normalize(mix(wn, normal, sfLandA));
}
`;

// land: photo already contains the surface's look -> weak, non-fresnel-boosted specular; water: F0 = 0.02
const FRAG_SPEC = /* glsl */`
material.specularColor = mix(vec3(0.02), vec3(0.04 * uLandSpec), sfLandA);
material.specularColorBlended = material.specularColor;
material.specularF90 = mix(1.0, uLandSpec, sfLandA);
`;

/** Snow in the light is white and close to the brightest thing in the picture, as an eye or a camera set for a white land sees it: this
 *  much is added where it is lit; its shadows stay as blue and as dark as the sky makes them. */
export const SNOW_GAIN = [1.44, 1.60, 1.86], SNOW_LIT = [0.12, 0.52];
const FRAG_SNOW = `
#ifdef SF_SNOW
  if (sfSnow > 0.0) outgoingLight *= mix(vec3(1.0), vec3(${SNOW_GAIN}), sfSnow * smoothstep(${SNOW_LIT[0]}, ${SNOW_LIT[1]}, dot(outgoingLight, vec3(0.3, 0.6, 0.1))));
#endif
#include <opaque_fragment>`;
// three's lights_fragment_begin with the baked terrain sun visibility applied to the sun (and directional) lights only
const LIGHTS_BEGIN_SUNVIS = THREE.ShaderChunk.lights_fragment_begin
  .replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight );\n\t\tdirectLight.color *= mix( 1.0, vSunVis, uSunVisOn );')
  .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= mix( 1.0, vSunVis, uSunVisOn );');

// the water mirrors the environment map, which holds the sky before the day grade: the grade's gain for the lower sky, on water only
const FRAG_SEA_SKY = `\nradiance *= mix(SF_SEA_SKY, vec3(1.0), sfLandA);\nif (sfLandA < 1.0) reflectedLight.directSpecular *= mix(${glintGLSL('sfDist')}, 1.0, sfLandA);\n`;

// land is as rough as the environment map gets: what it mirrors (weight 1 to 2 %) is the light it already gathered for its diffuse
// part, so the second look into the map is for water only
const LIGHTS_MAPS_LAND = THREE.ShaderChunk.lights_fragment_maps
  .replace('vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'vec3 iblRadiance = sfLandA < 1.0 ? getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) : iblIrradiance * RECIPROCAL_PI;');

let _id = 0;
/** One material per tile; `tile` = { uImg: {value}, uImgXform: {value: Vector4} }. */
const WATER_LEVEL = { simple: 0, medium: 1, high: 2 };
export const terrainMaterialState = { water: 2, clouds: null, ocean: null, exp: 0, night: 0, sea: null, ground: null, snow: 0, alpine: null };   // ground: [x, z] toward the sun = crowns and patches out to 7 km; snow: its line (m), 0 = none   // sea: { rough, sky } of the day look (sea.js), null = as before   // night: bits, 1 = the night ground light on land, 2 = the shore lights mirrored in the water 4 = brighter streets, 8 = far cities as points of light (night_ground.js; terrain.js sets it on night pages, WebGL only)   // exp: ?mapexp= level on İstanbul (mapexp.js), 0 = off   // ocean: another map's open-sea GLSL (src/maps/<id>.js oceanGLSL)
/** The SF_WATER of a quality's `water`. */
export const waterLevel = (w) => WATER_LEVEL[w] ?? 2;
/** 'simple' | 'medium' | 'high' → applied to materials created afterwards; returns true if it changed. */
export function setTerrainWaterQuality(w) {
  const v = waterLevel(w);
  if (v === terrainMaterialState.water) return false;
  terrainMaterialState.water = v;
  return true;
}
export function applyWaterDefine(m) {
  m.defines = m.defines || {};
  if (m.defines.SF_WATER !== terrainMaterialState.water) { m.defines.SF_WATER = terrainMaterialState.water; m.needsUpdate = true; }
}

/** The depth map as two compressed textures (terrain.js, src/core/gpu-bc.js): depth and shore distance in one, the blue
 *  channel (open sea / clear water over sand) in uDepthB. */
export function depthInTwo(frag) {
  const out = frag
    .replace('uniform sampler2D uDepthTex;', 'uniform sampler2D uDepthTex;\nuniform sampler2D uDepthB;')
    .replace(/vec3 dEnc = textureGrad\(uDepthTex, ([^;]+)\)\.rgb;/, 'vec3 dEnc = vec3(textureGrad(uDepthTex, $1).rg, textureGrad(uDepthB, $1).r);')
    .replace(/textureGrad\(uDepthTex, [^;]+\)\.b;/, 'dEnc.b;');
  if (!out.includes('textureGrad(uDepthB') || /uDepthTex[^;]*\)\.b;/.test(out)) throw new Error('terrain: the depth map\'s blue channel is read somewhere else');
  return out;
}

export function createTerrainMaterial(shared, tile, batch = null, state = terrainMaterialState) {
  const arr = !batch && !!tile.uImgArr;   // (WebGL only: the batch exists only there)
  const ocean = shared.uShoreBox ? 'float ocean = coastal ? dEnc.b * mix(1.0, 0.064, uShoreSand) : dEnc.b;' : state.ocean;
  const m = groundPass(new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0.0, color: 0xffffff }));
  m.name = 'sf-terrain';
  m.defines = { SF_WATER: state.water };
  if (shared.uRegionView) m.defines.WORLD_REGION = 1;
  if (shared.uShoreBox) m.defines.SF_SHORE_INSET = 1;
  const local = !!shared.uExpOv0 && !shared.uExpOv1;
  if (local) m.defines.SF_LOCAL_GROUND = 1;
  const exp = local ? 2 : state.exp;
  if (exp) m.defines.MAPEXP = exp;
  const night = state.night;
  if (night & 1) { m.defines.SF_NIGHT_LAND = 1; m.defines.SF_NIGHT_GAIN = night & 4 ? '0.55' : '0.25'; }
  if ((night & 9) === 9) m.defines.SF_NIGHT_STREETS = 1;
  if (night & 2) m.defines.SF_NIGHT_WATER = '0.5';
  if (night && shared.uNightInsets) m.defines.SF_NIGHT_ATLAS = 1;
  const sea = state.sea;
  if (sea) { m.defines.SF_SEA_ROUGH = sea.rough.toFixed(3); m.defines.SF_SEA_SKY = `vec3(${sea.sky.map((x) => x.toFixed(3)).join(',')})`; }
  const { snow, alpine } = state;
  const ground = alpine?.atlas ? null : state.ground;
  if (ground) m.defines.SF_GROUND_FAR = 1;
  if (ground) m.defines.SF_GROUND_SUN = `vec2(${ground.map((x) => x.toFixed(4)).join(',')})`;
  if (snow) m.defines.SF_SNOW = snow.toFixed(1);
  if (alpine) m.defines.SF_ALPINE = alpine.region;
  if (alpine?.atlas) {
    m.userData.atlas = alpine.atlas;
    m.defines.SF_ATLAS = alpine.atlas.cap;
  }
  if (batch) m.defines.SF_GEO_ROW = batch.row;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, tile);
    sh.vertexShader = state.survey ? state.survey.vertex(sh.vertexShader) : batch ? sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS_B)
      .replace('#include <beginnormal_vertex>', NORMAL_B)
      .replace('#include <begin_vertex>', BEGIN_B)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN_B) : sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y = mix(parentY, transformed.y, uMorph);')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
    const map = alpine ? (alpine.atlas ? FRAG_PHOTO : FRAG_LAND) + alpine.land + FRAG_WATER : FRAG_MAP;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + (night ? NIGHT_GROUND_PARS : ''))
      .replace('#include <map_fragment>', ocean ? map.replace(PACIFIC, ocean) : map)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + FRAG_SPEC)
      .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN_SUNVIS);
    if (snow) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', FRAG_SNOW);
    if (sea) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', LIGHTS_MAPS_LAND + FRAG_SEA_SKY);
    if (shared.uDepthB) sh.fragmentShader = depthInTwo(sh.fragmentShader);
    if (night) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + NIGHT_GROUND_FRAG);
    sh.fragmentShader = groundDepth(sh.fragmentShader);
    if (state.clouds) state.clouds(sh);   // (the clouds' shade on the ground: cloud-ground.js; null = the text as it was)
    if (exp) sh.fragmentShader = patchTerrainFragment(sh.fragmentShader);
    if (arr) {   // a tile mesh whose imagery is a texture array layer (terrain.js: no free batch slot)
      sh.fragmentShader = sh.fragmentShader
        .replace('uniform sampler2D uImg;', 'uniform highp sampler2DArray uImgArr;\nuniform float uImgLayer;')
        .replace('texture2D(uImg, vSfUv)', 'texture(uImgArr, vec3(vSfUv, uImgLayer))')
        .replace('textureLod(uImg, vSfUv,', 'textureLod(uImgArr, vec3(vSfUv, uImgLayer),');
      if (/\buImg\b/.test(sh.fragmentShader)) throw new Error('terrain array-layer mesh: uImg left in the fragment shader');
    }
    if (batch) {
      const f = sh.fragmentShader;
      sh.fragmentShader = f
        .replace('uniform sampler2D uImg;', 'uniform highp sampler2DArray uImgArr;\nflat varying float vSfLayer;')
        .replace('uniform vec4 uTile;', 'flat varying vec4 vSfTile;\n#define uTile vSfTile\nvarying vec2 vSfGrid;\nuniform highp sampler2D uGeoN;')
        .replace('texture2D(uImg, vSfUv)', 'texture(uImgArr, vec3(vSfUv, vSfLayer))')
        .replace('textureLod(uImg, vSfUv,', 'textureLod(uImgArr, vec3(vSfUv, vSfLayer),')
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin)
        .replace(/void main\(\) \{([^]*)$/, (_, body) => 'void main() {' + LIGHT_B + body.replace(/\bvNormal\b/g, 'sfVertexN').replace(/\bvSunVis\b/g, 'sfVertexSun'));
      if (!sh.fragmentShader.includes(LIGHT_B)) throw new Error('terrain batch: no main() in the fragment shader');
      if (/\buImg\b/.test(sh.fragmentShader)) throw new Error('terrain batch: uImg left in the fragment shader');
    }
    if (state.survey) state.survey.fragment(sh);
    if (alpine) alpine.patch(sh, !!batch);
    alpine?.worldSurvey?.patch(sh);
    alpine?.lagoon?.patch(sh);
    shared.nativeDetail?.patch(sh);
    if (shared.uSfAnchor) farGround(sh, !!batch);
    // Regional imagery, coast distances and night maps are all in local
    // metres. mvPosition has already cancelled the long-route translation
    // in double precision. Recover the local point before sampling them.
    if (shared.uRegionView) {
      sh.vertexShader = 'uniform mat4 uRegionView;\nuniform float uSurfaceFade;\n' +
        sh.vertexShader.replace(/vSfWorld = [^;]+;/, 'vSfWorld = (uRegionView * mvPosition).xyz;')
          .replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\n' + fadeDepth);
      sh.fragmentShader = 'uniform mat4 uRegionView;\n' + sh.fragmentShader
        .replaceAll('cameraPosition - vSfWorld', 'uRegionView[3].xyz - vSfWorld')
        .replaceAll('vSfWorld - cameraPosition', 'vSfWorld - uRegionView[3].xyz')
        // Water, the half-grid normal atlas and the alpine relief are
        // defined in survey axes. uRegionView maps the eye to that grid,
        // so its transpose brings those normals back to the eye. Leave
        // lighting, cloud shadows and the PBR view matrix in scene space.
        .replace('viewMatrix * vec4(sfWaterN, 0.0)', 'vec4(sfWaterN, 0.0) * uRegionView')
        .replace('viewMatrix * vec4(g.xyz * 255.0 - 128.0, 0.0)', 'vec4(g.xyz * 255.0 - 128.0, 0.0) * uRegionView')
        .replace('mat3(viewMatrix) * sfRelief', 'sfRelief * mat3(uRegionView)')
        .replaceAll(/vec4\(normalize\((vNormal|sfVertexN)\), 0\.0\) \* viewMatrix/g, 'uRegionView * vec4(normalize($1), 0.0)');
    }
  };
  // defines (SF_WATER) are part of WebGL's program key; the node path's graph cache key has no defines, so the water
  // level is in this key too (same partition of programs on WebGL)
  // (?mapexp: MAPEXP is a define too, so its level is in the key: 'x' + exp)
  const nk = (night ? 'n' + night : '') + (sea ? 'e' : '') + (ground ? 'g' : '') + (snow ? 'k' : '') + (shared.uShoreBox ? 's' : '') + (shared.uDepthB ? 'd' : '');
  const sky = () => (state.clouds ? 'c' : '');
  // The node graph also bakes in the alpine region and the mission's snow line.
  const b = (batch ? 'b' + batch.row : arr ? 'a' : '') + (alpine ? 'h' + alpine.region + 'l' + snow : '') + (alpine?.atlas?.key || '') + (alpine?.lagoon ? 'lagoon1' : '') + (alpine?.worldSurvey ? 'world1' : '');
  m.customProgramCacheKey = ocean ? () => `sf-terrain-5o-w${m.defines.SF_WATER}` + (exp ? 'x' + exp : '') + nk + b + sky() : () => `sf-terrain-5-w${m.defines.SF_WATER}` + (exp ? 'x' + exp : '') + nk + b + sky();
  if (state.survey) {
    const key = m.customProgramCacheKey;
    m.customProgramCacheKey = () => key() + state.survey.key;
  }
  if (shared.nativeDetail) { const plain=m.customProgramCacheKey; m.customProgramCacheKey=()=>plain()+(shared.nativeDetail.night?'rn1':'rd1'); }
  m.userData.uniforms = { ...shared, ...tile };   // (the node path's port reads them per tile: src/world-sf/node/terrain.js)
  m.userData.sfId = _id++;
  if (shared.uSfAnchor) { const near = m.customProgramCacheKey; m.customProgramCacheKey = () => near() + 'f'; }   // (terrain-far.js: programs of their own)
  return m;
}
