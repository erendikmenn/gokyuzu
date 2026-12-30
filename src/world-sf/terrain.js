// W1: streaming quadtree terrain of the San Francisco Bay Area (USGS 3DEP 2 m lidar/topobathy + USGS NAIP 1 m imagery).
// Format: assets/sf/terrain/README.md (built by tools/geo/terrain_build.py + imagery_build.py).
//  - chunked LOD: each node = 64x64 quads (+ skirts), refined by screen-space geometric error and imagery texel size
//  - streaming: heights as small deflated files of 4 sibling tiles (hz/, whole-file GETs the browser and CDN cache),
//    imagery as WebP, a few uploads per frame
//  - getHeight(x,z) samples exactly the triangles that are rendered near the camera (same data, same diagonal split)
import * as THREE from 'three';
import { terrainPicture } from './terrain-images.js';
import { startupTiles } from './terrain-start.js';
import { Q, NV, perimeter } from './terrain-grid.js';
import { createTerrainShared, createTerrainMaterial, setTerrainWaterQuality, applyWaterDefine, terrainMaterialState, SNOW_LINE } from './terrain-material.js';
import { NIGHTFX } from './night.js';
import { LOOKFX } from './lookfx.js';
import { coastInset, waterFile, depthTextures, replaceDepth } from './terrain-depth.js';
import { seaColours, seaLook } from './sea.js';
import { aerialParams, GROUND_ORDER } from './environment-atmosphere.js';
import { blackTexture, loadNightGround } from './night_ground.js';
import { createHorizonRing } from './terrain-horizon.js';
import { createTerrainBatch, terrainBatchSupported, tilePlacement, flatTile, halfGridEnough, halfGridError, halfGridUnseen, fieldHalfSink, blendTile, streamShare } from './terrain-batch.js';
import { detectDevice, smallTerrainArrays } from '../core/gpu-device.js';
import { switchedOff } from '../core/switches.js';
import { textureEncoder, uploadPicture } from '../core/gpu-bc.js';
import { MAPEXP, mapExpOn, setupTerrainExp, SLICE, expUrl, setupLocalGround, localGroundQuality } from './mapexp.js';
import { heightPackets, decodeTile, heightFileOf } from './terrain-heights.js';
import { terrainKey as key, imageryUrl, fileLevel, insetTile, pinDistance as boxDist, initialPin, pinCovers, fieldBoxes, fieldSurfaces, fieldNeedsFiner, fieldSink } from './terrain-address.js';
import { parseTree, treeFromRecords, setImageLevels, createNodes } from './terrain-tree.js';
import { sampleNode, createHeightSampler, exportNode, dropNode } from './terrain-sampler.js';
import { assetData, assetImage, assetUrl, isNetworkError, loadDeflated, reportLoadFailure, retryDelay, retryIn, releaseArrayBuffer, releaseGeometryArrays } from '../core/assets.js';
import { queryNumber } from '../core/url-params.js';
import { decodePicture } from '../core/bitmap.js';
import { loadCode } from '../core/load-code.js';
import { isFar, setAnchor } from './terrain-far.js';

const DEFAULT_BASE = new URL('../../assets/sf/terrain/', import.meta.url).href;   // the active map's (createTerrain: ctx.map.assets)
const NS = 67;          // quads, vertices per edge, samples per edge (1 border)
const PERIM = 4 * Q;
const VERT_COUNT = NV * NV + PERIM;
const UNLOADED = 0, LOADING = 1, LOADED = 2, READY = 3, FAILED = 4;

let sharedIndex = null;
function getSharedIndex() {
  if (sharedIndex) return sharedIndex;
  const idx = [];
  for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) {
    const a = j * NV + i, b = a + 1, c = a + NV, d = c + 1;   // a=(i,j) b=(i+1,j) c=(i,j+1) d=(i+1,j+1)
    idx.push(a, c, d, a, d, b);                               // diagonal a-d (matches sampleNode)
  }
  const perim = perimeter();
  for (let k = 0; k < PERIM; k++) {
    const p0 = perim[k], p1 = perim[(k + 1) % PERIM];
    const s0 = NV * NV + k, s1 = NV * NV + (k + 1) % PERIM;
    idx.push(p0, p1, s0, p1, s1, s0);
  }
  sharedIndex = new THREE.BufferAttribute(new Uint16Array(idx), 1);
  return sharedIndex;
}
/** Image file -> THREE.Texture (versioned URL, retried like every asset request). */
async function loadTexture(url, picture = assetImage) {
  const t = new THREE.Texture(await picture(url));
  t.needsUpdate = true;
  return t;
}

/** Compact index (tools/geo/terrain_pinpack.py, tools/geo/tr/treeindex.py) -> the tree (terrain-tree.js). */
const loadIndexBin = async (BASE, inputs) => parseTree(await (inputs ? inputs.index() : loadDeflated(BASE + 'index.bin')));
async function loadIndexJson(BASE) { const { nodes, ...header } = await assetData(BASE + 'index.json', 'json'); return treeFromRecords(header, nodes); }

function flatPlaceholder({ region }) {
  const b = region.local;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d7a5a, roughness: 1 }));
  mesh.position.set((b.minX + b.maxX) / 2, 4, (b.minZ + b.maxZ) / 2);
  mesh.receiveShadow = true;
  return { object: mesh, getHeight: () => 4, isWater: () => false, query: { kind: 'const', height: 4, water: false }, getNormal: (x, z, o = new THREE.Vector3()) => o.set(0, 1, 0), update() {}, ready: Promise.resolve(), stats: {}, dispose() {} };
}
/** The regional spring line and any winter mission override. The experimental shader is a separate, optional chunk. */
export async function terrainSeason(ctx, q, snowOn = LOOKFX.snow) {
  const tr = ctx.map?.id === 'tr';
  // ctx.daylight means the cinema/golden grade. The local classic day should also accept the switch by itself.
  const experiment = ctx.night || ctx.nightK ? null : q.get('terrainExp');
  if (experiment === 'atlas') {
    const { atlasSeason } = await loadCode(() => import('./terrain-atlas.js'));
    return atlasSeason(ctx, snowOn);
  }
  const alpine = experiment === 'alpine'
    ? (await loadCode(() => import('./terrain-alpine.js'))).alpineMaterial(tr) : null;
  const line = ctx.quality?.deviceClass === 'phone' ? 0 : tr ? SNOW_LINE : 2850;
  const snow = snowOn && ((ctx.daylight && tr) || alpine) ? ctx.air?.snowLine ?? line : 0;
  return { snow, alpine };
}

export function terrainLighting(ctx, shared) {
  if (ctx.daylight) {
    shared.uWaterDeep.value.setRGB(0.004, 0.037, 0.065);
    shared.uWaterOcean.value.setRGB(0.004, 0.024, 0.052);
    shared.uWaterShallow.value.setRGB(0.012, 0.13, 0.122);
    shared.uWaveScale.value = 0.68;
    shared.uLand.value.set(0.90, 0.98, 1.01, 1.23);
    shared.uLandSpec.value = 0.18;
  }
  // (sea.js: a colour for each sea instead of the one above, and what the water mirrors)
  const sea = ctx.daylight && LOOKFX.water ? seaLook(aerialParams.grade) : null;
  const sunXZ = aerialParams.sunDir ? new THREE.Vector2(aerialParams.sunDir.x, aerialParams.sunDir.z).normalize() : null, handheld = ctx.quality?.deviceClass === 'phone';
  const ground = ctx.daylight && LOOKFX.ground && sunXZ && !handheld ? [sunXZ.x, sunXZ.y] : null;
  return { sea, ground, handheld };
}

export async function createTerrain(ctx) {
  const { renderer, loader } = ctx;
  const focus = ctx.focus || { x: 0, z: 0 };
  const q = new URLSearchParams(location.search);
  const other = ctx.map && ctx.map.id !== 'sf';   // another map (src/maps/index.js): its own terrain directory
  const encoderP = textureEncoder(renderer, ctx.quality);   // (compiles while the index loads)
  const BASE = ctx.map ? new URL(`../../${ctx.map.assets}terrain/`, import.meta.url).href : DEFAULT_BASE;
  terrainMaterialState.ocean = other ? ctx.map.oceanGLSL || null : null;
  let tree;
  try {
    tree = await loadIndexBin(BASE, ctx.terrainInputs).catch((e) => { if (isNetworkError(e) || other) throw e; return loadIndexJson(BASE); });
  } catch (e) {
    if (isNetworkError(e)) throw e;   // connection lost: the game shows its connection error screen (not a flat world)
    if (other) { console.info(`[terrain] no ${ctx.map.assets}terrain yet: sea level + flat airport grounds`); return (await loadCode(() => import('./terrain-placeholder.js'))).seaPlaceholder(ctx); }
    console.error('[terrain] assets/sf/terrain missing - run tools/geo/terrain_build.py + imagery_build.py. Using a flat placeholder.', e);
    return flatPlaceholder(ctx);
  }
  const index = tree.header;
  const ROOT = index.rootSize, RX = index.rootMinX, RZ = index.rootMinZ;
  const TILE_BYTES = index.tileBytes;
  // heights: small cacheable files (tools/geo/terrain_heightfiles.py); an index without them reads the h/<L>.bin packs
  // with range requests (older data)
  const HF = index.heightFiles && index.heightFiles.format === 1 ? index.heightFiles : null;

  // ---------------- nodes ----------------
  const inset = ctx.map?.terrainInset;
  const levelOffset = Math.max(0, Math.round(Math.log2(ROOT / 131072)));
  const IMG_DEEPEST = index.imgLevels?.budget != null ? index.imgLevels.budget - tree.base
    : tree.L.reduce((level, L, k) => tree.img[k] ? Math.max(level, L) : level, 0);
  const qual = { geo: 1, tex: 1, imgCap: IMG_DEEPEST, maxTex: 520, maxTiles: 950, aniso: 8 };
  if (inset || index.imgLevels?.budget != null) setImageLevels(tree, IMG_DEEPEST, inset);
  // imagery at the current quality (tree.img 2: a ?mapexp slice tile, below the region's deepest level)
  const imgAt = (k) => tree.img[k] === 2 || (tree.img[k] === 1 && tree.imageLevel[k] <= qual.imgCap);
  const hasImg = (n) => imgAt(n.k);
  const childImg = (k) => { const f = tree.first[k]; return f >= 0 && (imgAt(f) || imgAt(f + 1) || imgAt(f + 2) || imgAt(f + 3)); };
  // tiles inside the inset whose ground is this map's own (a field graded there): pictures stay shared, heights do not
  const ownGround = new Set((index.ownGround || []).map(([L, i, j]) => key(L - tree.base, i, j)));
  const nodes = createNodes(tree, (k) => {
    const L = tree.L[k], i = tree.i[k], j = tree.j[k], size = ROOT / (1 << L);
    return {
      inset: insetTile(inset, L, i, j), imageLevel: tree.imageLevel[k], fileL: L + tree.base, ownGround: ownGround.has(key(L, i, j)),
      L, i, j, size, x0: RX + i * size, z0: RZ + j * size, err: tree.err[k], hmin: tree.hmin[k], hmax: tree.hmax[k], water: tree.water[k], img: !!tree.img[k],
      rank: tree.rank[k], state: UNLOADED, heights: null, wbits: null,
      mesh: null, tex: null, texNode: null, bslot: -1, bimgOwn: null, lastUsed: 0, selected: -1, field: undefined, prio: 0, childImg: childImg(k), fails: 0, broken: 0, retryAt: 0,
    };
  });
  const root = nodes.root;
  let querySink = null;   // sim worker's world mirror: tiles in / out (see the height queries)
  // map v2 vertical slice (?mapexp=g0s|g2s, mapexp.js SLICE): our own L8 imagery tiles (tools/mapexp/v2_slice.py) on the
  // existing L8 nodes, below the region's deepest imagery level; loaded like any other imagery tile
  if (SLICE && ctx.map && ctx.map.id === 'ist' && mapExpOn(ctx.map)) {
    try {
      const sl = await assetData(expUrl('v2/l8/slice.json'), 'json');
      let k = 0;
      for (const [i, j] of sl.tiles) { const n = nodes.get(key(8, i, j)); if (n) { tree.img[n.k] = 2; n.img = true; n.slice = true; k++; } }
      console.info(`[mapexp] slice ${SLICE.style} ${SLICE.fmt}: ${k} L8 imagery tiles`);
    } catch (e) { if (isNetworkError(e)) throw e; console.warn('[mapexp] slice.json', e && e.message); }
  }

  // ---------------- quality (CONTRACTS-SF.md §8) ----------------
  function refreshChildImg() { for (const n of nodes.values()) n.childImg = childImg(n.k); }
  function readQuality(q) {
    if (!q) return;
    qual.id = q.id;
    const te = q.terrainError ?? 1;
    qual.geo = te; qual.tex = te;
    qual.imgCap = IMG_DEEPEST + Math.min(0, q.imageryMaxLevel ?? 0);
    qual.maxTex = q.maxImageryTiles ?? (q.imageryMaxLevel <= -2 ? 200 : q.imageryMaxLevel === -1 ? 320 : 520);   // robustness: per-preset/device GPU budget
    // resident meshes (≈ 90 KB of vertex data + 14 KB of heights each) follow the imagery budget: a phone (90 imagery
    // tiles) keeps ≤ 270 instead of 950; the selection itself needs 30–120
    qual.maxTiles = q.maxTerrainTiles ?? Math.min(950, Math.max(260, Math.round(qual.maxTex * 3)));
    qual.release = !!q.releaseImages;
    qual.aniso = q.anisotropy ?? 8;
    setTerrainWaterQuality(q.water || 'high');
  }
  readQuality(ctx.quality);
  refreshChildImg();

  // ---------------- shared GPU resources ----------------
  // The ground detail / wave textures load right after the first playable frame (lateTextures), so they do not delay
  // the start; until then ground detail is flat and the waves come from waves_lo.png (64x64 = mip 3 of waves.png,
  // 10 KB). Sampler settings as before, so the settled image is the same.
  // The bathymetry (depth + shore distance) is part of the start: its upload (a 4096² texture is 64 MB, 84-160 ms in
  // one call) happens behind the loading screen instead of in flight. Per device class (packs.json): desktops the
  // 4096² original (32 m per texel), tablets and the low preset its 2048² mip, phones its 1024² mip (0.9 / 0.3 / 0.1 MB to
  // download; 85 / 21 / 5 MB of GPU memory, with a block encoder a quarter); all smooth fields sampled with mip-mapping.
  // On a slow line (ctx.slowLine) desktops start with the 2048² mip too, the original follows in flight (moreWater).
  const flat = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; };
  const depthTex = flat(150, 255, 0);   // ~20 m deep, far from shore
  const setupWaves = (t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;   // as uploaded before (setQuality's later anisotropy change never reached the GPU copy)
    return t;
  };
  const sharedImage = !other && ctx.surveyImages;
  const style = file => sharedImage ? loadTexture(file, sharedImage) : loadTexture(BASE + file);
  let lateStarted = false, sinceStart = 0, waterFails = 0;
  let waterAt = ctx.slowLine ? 12 : Infinity;   // (seconds of flight at which update() asks for the full depth map)
  const lateTextures = () => {
    lateStarted = true;
    // (asked for once each: a connection lost in that half minute left the ground flat and the waves coarse for the whole
    // flight, so they are asked for again like the tiles)
    const late = (file, use, tries = {}) => style(file).then(t => { if (disposed) t.dispose(); else use(t); }).catch((e) => {
      const wait = retryIn(tries, e);
      reportLoadFailure('terrain', file, e, wait !== null);
      if (wait !== null) setTimeout(() => { if (!disposed) late(file, use, tries); }, wait);
    });
    late('waves.png', (t) => { shared.uWaveTex.value = setupWaves(t); });   // the horizon ring shares this uniform
    late('detail.png', (t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(qual.aniso, maxAniso);
      shared.uDetailTex.value = t;
    });
  };
  // bathymetry: decoded off the main thread (an <img> is decoded again at upload: ~110 ms vs ~15 ms, same texels)
  const wcls = ctx.quality && ctx.quality.deviceClass, wp = (ctx.packs && ctx.packs.terrain) || {};
  let wsize = wcls === 'phone' ? 'tiny' : wcls === 'tablet' || ctx.quality?.id === 'low' ? 'small' : 'full';
  let waterDone = false, waterFull = wsize === 'full' || wcls === 'phone' || wcls === 'tablet';
  const coast = ctx.regionView && ctx.map?.includesIstanbul ? coastInset(index, inset) : null;
  let localWater = false, wantLocal = !!coast?.use(focus), coastPacks, adjusting = false;
  const attempts = [{}, {}];
  function waterRetry(local, error) {
    const record = attempts[+local], wait = retryIn(record, error);
    record.at = wait === null ? Infinity : performance.now() + wait;
  }
  const waterImage = async (size, local) => {
    if (local && !coastPacks) coastPacks = (await loader.loadJSON(coast.assets+'packs.json'))?.terrain || {};
    const url = local ? coast.assets + waterFile(coastPacks,size)
      : ctx.assets ? ctx.assets + waterFile(wp,size) : BASE + 'water_depth.png';
    const bmp = await decodePicture(await assetData(url,'blob'), {premultiplyAlpha:'none',colorSpaceConversion:'none'});
    return {bmp,local};
  };
  // A missing optional city file must not cost the full country coastline.
  const firstWater = async () => {
    if (wantLocal) {
      try { return await waterImage(wsize,true); }
      catch (error) { waterRetry(true,error); }
    }
    return waterImage(wsize,false);
  };
  // (a slow line starts with the small one where an encoder can take the full one in flight without a hitch)
  const waterP = (ctx.slowLine && wsize === 'full' ? encoderP.then((e) => { if (e) { wsize = 'small'; waterFull = false; } }) : Promise.resolve())
    .then(firstWater)
    .catch((e) => { if (isNetworkError(e)) throw e; console.warn('[terrain] water_depth', e); return null; });
  waterP.catch(() => {});
  let waveTex;
  try { waveTex = setupWaves(await loadTexture(BASE + 'waves_lo.png', ctx.terrainInputs?.waves)); } catch (e) {
    if (isNetworkError(e)) throw e;
    waveTex = setupWaves(await style('waves.png'));   // data built before waves_lo.png existed
  }
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const detailTex = flat(128, 128, 128);
  const shared = createTerrainShared({ depthTex, waveTex, detailTex, rootMinX: RX, rootMinZ: RZ, rootSize: ROOT });
  const encoder = await encoderP;
  if (encoder && (index.depthInset || index.depthInsets || /uDepthTex.*\.b\b/.test(terrainMaterialState.ocean || ''))) shared.uDepthB = { value: depthTex };   // (as flat as the depth until it is there)
  if (ctx.regionView) {
    shared.uRegionView = ctx.regionView;
    shared.uSurfaceFade = ctx.regionBlend ?? { value: 1 };
  }
  const nativeDetail = ctx.regionView && !renderer.isWebGPURenderer && ctx.nativeDetail;
  if (nativeDetail) Object.defineProperty(shared,'nativeDetail',{value:nativeDetail});
  else if (isFar(ctx.map?.region)) shared.uSfAnchor = { value: new THREE.Vector2() };   // (before any material is made)
  // Optional local shore inside an unused margin of the *same* depth atlas.
  // Pixel-centre offsets stay aligned when the phone texture is downsampled.
  // A country has several (index.depthInsets): the one nearest the camera is on. Its atlas also packs the whole-map view
  // tighter than the square root tile (index.depthBase).
  const depthPart = ({ box: [x, z, w, h], uv: [u, v, a, b], size }, xform) => xform.set(a/w/size, b/h/size, (u+.5-x*a/w)/size, (v+.5-z*b/h)/size);
  const depthInsets = index.depthInsets || (index.depthInset ? [index.depthInset] : []);
  let depthNear = null;
  function nearShore(x, z) {
    if (localWater && depthNear === coast) return;
    let best = localWater ? coast : null, d = Infinity;
    if (!localWater) for (const s of depthInsets) {
      const [bx, bz, w, h] = s.box, r = Math.hypot(Math.max(bx - x, 0, x - bx - w), Math.max(bz - z, 0, z - bz - h));
      if (r < d) { d = r; best = s; }
    }
    if (!best || best === depthNear) return;
    depthNear = best;
    const [bx, bz, w, h] = best.box;
    shared.uShoreBox.value.set(bx+w/2, bz+h/2, w/2, h/2);
    depthPart(best, shared.uShoreXform.value);
    shared.uShoreSand.value = best.sand ?? 1;
  }
  if (index.depthBase) depthPart(index.depthBase, shared.uDepthXform.value);
  if (depthInsets.length) {
    shared.uShoreBox = { value: new THREE.Vector4() };
    shared.uShoreXform = { value: new THREE.Vector4() };
    shared.uShoreSand = { value: 1 };
    nearShore(focus.x, focus.z);
  }
  const { sea, ground: groundLight, handheld } = terrainLighting(ctx, shared);
  terrainMaterialState.sea = sea;
  terrainMaterialState.ground = groundLight;
  Object.assign(terrainMaterialState, await terrainSeason(ctx, q));
  const writeShelter = terrainMaterialState.alpine?.writeShelter;
  const worldSurvey = ['1','local'].includes(q.get('worldSurface')) && terrainMaterialState.alpine?.atlas &&
    !renderer.isWebGPURenderer && !handheld && ctx.daylight
    ? await loadCode(() => import('./surface-overlay.js')) : null;
  const localSurvey = (q.get('lagoon') === '1' || worldSurvey) && ctx.map?.id === 'tr' && terrainMaterialState.alpine?.atlas &&
    !renderer.isWebGPURenderer && !handheld && ctx.daylight
    ? await loadCode(() => import('./lagoon.js')) : null;
  let seaZ = NaN, seaX = 0;
  const colourSea = (z, x) => {
    if (!sea || Math.abs(z - seaZ) < 1000 && Math.abs(x - seaX) < 1000) return;
    seaZ = z; seaX = x;
    const c = seaColours(ctx.map?.id || 'sf', z, x);
    shared.uWaterDeep.value.setRGB(...c.deep); shared.uWaterOcean.value.setRGB(...c.ocean); shared.uWaterShallow.value.setRGB(...c.shallow);
  };
  colourSea(0, 0);
  // ?mapexp= comparison prototype (İstanbul only, off by default): overlay uniforms before any tile material compiles
  terrainMaterialState.exp = mapExpOn(ctx.map) ? MAPEXP : 0;
  if (terrainMaterialState.exp) setupTerrainExp(shared, BASE);
  // Only use the packaged OSM detail if this build actually contains it. ?ground=1 enables local QA.
  const insetGround = ctx.regionView && ctx.map?.includesIstanbul;
  const localRoot = new URL(insetGround ? '../../ist/daylight/' : '../daylight/', BASE).href;
  // World streams one local region at a time. Integrated-fast machines
  // can opt into the same road and shoreline pass via the high preset.
  const withLocalGround = quality => localGroundQuality(quality) ||
    (ctx.regionView && quality?.deviceClass === 'integrated' &&
      quality.gpuBudgetMB >= 1600 && ['high','ultra'].includes(quality.id));
  let localActive = withLocalGround(ctx.quality);
  // (WebGL only: its patch has no node port)
  const ground = ctx.daylight && !renderer.isWebGPURenderer && (ctx.map?.id === 'ist' || insetGround) && !q.has('mapexp') && q.get('ground') !== '0'
    && localActive && (q.get('ground') === '1' || assetUrl(localRoot + 'core_rgb.json').includes('?v='))
    ? setupLocalGround(shared, localRoot, (picture, like) => uploadPicture(renderer, picture, like, ctx.playable)) : null;
  // night ground light (docs/visual/gece.md "ground"): night pages, WebGL only; the map streams in after the start
  // (bits: 1 land, 2 water: ?nightfx=ground / water each on its own; the map loads for either)
  let nightRings = null;
  terrainMaterialState.night = ctx.nightK > 0 && !renderer.isWebGPURenderer ? (NIGHTFX.ground ? 1 : 0) | (NIGHTFX.water ? 2 : 0) : 0;
  if (terrainMaterialState.night & 1 && NIGHTFX.streets) terrainMaterialState.night |= handheld ? 4 : 12;
  if (terrainMaterialState.night) {
    shared.uNightTex = { value: blackTexture() };
    shared.uNightXform = { value: new THREE.Vector4(0, 0, 0, 0) };
    if (ctx.map?.nightAtlas) shared.uNightInsets = { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) };
    const device = ctx.quality?.deviceClass;
    const mobile = (device === 'phone' || device === 'tablet') && ctx.packs?.terrain?.nightSmall;
    // The phone pack is already at the upload size. Decode it once without a
    // further reduction. A missing optional pair falls back to the main pair.
    const io = { inflated: loadDeflated, ringBase: BASE, region:ctx.regionFrame, closed:()=>ctx.closed };
    if (coast) io.inset = {
      base: new URL('../../'+inset.base, import.meta.url).href, device,
      near: (x,z) => coast.use({x,z}, true),
    };
    const lights = mobile
      ? loadNightGround(ctx.assets + mobile, renderer, shared, null, io).then(t => t || (!ctx.closed && loadNightGround(BASE, renderer, shared, device, io)))
      : loadNightGround(BASE, renderer, shared, device, io);
    lights.then((t) => { nightRings = t?.userData.rings || null; }).catch((e) => { globalThis.__gkNightGround = { state: 'error', w: 0, h: 0, message: String(e && e.message || e) }; });
  }
  const useWater = async (source) => {
    if (!source) return;
    const { bmp, local } = source;
    if (disposed) { bmp.close?.(); return; }
    const staged = await depthTextures(ctx, bmp, encoder, !!shared.uDepthB, !!coast);
    const keep = !disposed && !ctx.closed && (!waterDone || local === wantLocal || local === localWater);
    replaceDepth(shared, staged, depthTex, keep);
    if (!keep) return;
    attempts[+local] = {};
    if (local !== localWater) {
      localWater = local;
      depthPart(local ? coast : index.depthBase, shared.uDepthXform.value);
      nearShore(camPos.x, camPos.z);
    }
    return true;
  };
  waterP.then(useWater).catch(() => { /* connection lost: the start fails elsewhere; flat water depth meanwhile */ }).finally(() => { waterDone = true; });
  // Change sheet and/or texture resolution in a single upload. Keep the
  // current picture on failure and never start a second GPU transfer.
  const moreWater = () => {
    const upgrade = !waterFull && sinceStart >= waterAt && qual.id !== 'low';
    const switchSheet = wantLocal !== localWater && performance.now() >= (attempts[+wantLocal].at || 0);
    if (!waterDone || adjusting || (!upgrade && !switchSheet)) return;
    const local = switchSheet ? wantLocal : localWater;
    const size = upgrade ? 'full' : wsize;
    adjusting = true;
    waterImage(size,local).then(useWater).then(installed => {
      if (!installed) return;
      wsize = size;
      if (upgrade) waterFull = true;
    }).catch((e) => {
      if (switchSheet) waterRetry(local,e);
      else {
        console.warn('[terrain] water_depth', (e && e.message) || e);
        waterAt = isNetworkError(e) ? sinceStart + retryDelay(++waterFails) / 1000 : Infinity;
      }
    }).finally(() => { adjusting = false; });
  };
  // baked terrain shadows are valid only for the sun they were computed for
  if (index.bakedSun && ctx.sunDirection) {
    const el = index.bakedSun.elevationDeg * Math.PI / 180, az = index.bakedSun.azimuthDeg * Math.PI / 180;
    const b = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    shared.uSunVisOn.value = b.angleTo(ctx.sunDirection) < 0.035 && q.get('terrainShadows') !== '0' ? 1 : 0;
  }
  if (q.has('landSpec')) shared.uLandSpec.value = +q.get('landSpec');
  if (q.has('landGain')) { const g = +q.get('landGain'); shared.uLand.value.set(g, g, g, shared.uLand.value.w); }
  if (q.has('landSat')) shared.uLand.value.w = +q.get('landSat');
  if (q.has('terrainDebug')) shared.uDebug.value = +q.get('terrainDebug');   // 1 ocean, 2 coast blur, 3 depth, 4 surf zone, 5 shore, 6 sun vis
  const emptyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  emptyTex.needsUpdate = true;

  const object = new THREE.Group();
  const surface = worldSurvey?.createOverlay(renderer, shared);
  if (surface) terrainMaterialState.alpine.worldSurvey = surface;
  const lagoon = localSurvey?.createLagoon(shared, undefined, renderer);
  if (lagoon) terrainMaterialState.alpine.lagoon = lagoon;
  object.name = 'sf-terrain';
  const groundOrder = renderer.isWebGPURenderer ? 0 : GROUND_ORDER;   // (its meshes, not the group: ?deckmask puts the cockpit before them)
  const ring = createHorizonRing({ rootMinX: RX, rootMinZ: RZ, rootSize: ROOT, waveUniform: shared.uWaveTex, oceanGLSL: other ? ctx.map.horizonGLSL : null,
    sea: sea && { ...sea, uWaterOcean: shared.uWaterOcean } });
  ring.renderOrder = groundOrder;
  object.add(ring);
  // instanced tiles (terrain-batch.js): WebGL only, not with the ?mapexp prototype (its slice tiles and fragment patch);
  // ?terrainbatch=0 keeps one mesh per tile. (A tile mesh appears only when the imagery pool or the geometry atlas is
  // full: linkTileMeshes() links its programs before that.)
  const batch = terrainBatchSupported(renderer) && q.get('terrainbatch') !== '0' && !switchedOff('terrain', detectDevice()) && !terrainMaterialState.exp
    ? createTerrainBatch({
      renderer, encoder, writeShelter, perim: perimeter(), index: getSharedIndex(), maxTiles: qual.maxTiles, maxLayers: () => qual.maxTex,
      smallAllocations: smallTerrainArrays(detectDevice()) ? () => ctx.playable === true : null,
      maxSlots: Math.floor(queryNumber(q, 'terrainslots', Infinity, 1, 1e6)),   // (test switch: a small atlas, tile meshes when it is full)
      aniso: () => Math.min(qual.aniso, maxAniso), parent: object,
      makeMaterial: (u, b) => createTerrainMaterial(shared, u, b),
    }) : null;

  // ---------------- loading ----------------
  const MAX_INFLIGHT = 12;
  let inflight = 0;
  const pending = new Set();
  const built = [];                // loaded, waiting for GPU upload/build
  let loadedCount = 0, texCount = 0, meshLayer = 0;
  const loadedSet = new Set();

  function request(n, prio) {
    if (n.state !== UNLOADED) return;
    if (n.retryAt && n.retryAt > performance.now()) return;   // failed download: wait before asking again
    n.prio = prio;
    pending.add(n);
  }

  // Retain the lower cache and startup limits on phones, tablets and low quality.
  const smallCache = wcls === 'phone' || wcls === 'tablet' || ctx.quality?.id === 'low';
  const heightBytes = n => n.heights && !n.packed ? null : fetchHeights(n);
  const pictureBytes = n => terrainPicture(n, imageryUrl(BASE, n));
  const picture = blob => decodePicture(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  // On a direct World start there are often twelve slots for four siblings.
  // Fill only the spare ones with files for the next screen-error split.
  let opening = ctx.regionView && !ctx.playable && HF
    ? startupTiles(smallCache ? 4 : MAX_INFLIGHT, async n => Promise.all([heightBytes(n), hasImg(n) && pictureBytes(n)]))
    : null;
  const nextTiles = [];
  function endOpening() {
    opening?.clear();
    opening = null;
    nextTiles.length = 0;
  }
  async function loadNode(n) {
    n.state = LOADING;
    inflight++;
    try {
      const pair = opening?.take(n);
      const hp = pair ? pair.then(([buf]) => buf) : heightBytes(n);
      const ip = !hasImg(n) ? null : n.slice ? sliceImage(n) :
        (pair ? pair.then(([, blob]) => blob || pictureBytes(n)) : pictureBytes(n)).then(picture);
      const [buf, bmp] = await Promise.all([hp, ip]);
      // (the quality was raised meanwhile and this tile has its own picture now: asked for again, with it. The heights are
      // in the cache; built without, it kept its parent's blurred picture for as long as it stayed)
      if (!ip && hasImg(n)) { n.state = UNLOADED; return; }
      if (buf) decodeHeights(n, buf);
      n.bitmap = bmp;
      n.state = LOADED;
      n.retryAt = 0;
      built.push(n);
    } catch (e) {
      tileFailed(n, e);
    } finally {
      inflight--;
    }
  }

  /** A tile that could not be had: the coarser parent stays on screen, and it is asked for again later (connection, memory)
   *  or never (a file that is not there: core/assets.js retryIn). Before the start a second try comes at once: the start
   *  waits for these tiles. */
  function tileFailed(n, e) {
    let wait = retryIn(n, e);
    if (wait !== null && !isReady && !isNetworkError(e)) wait = Math.min(wait, 500);
    n.state = wait === null ? FAILED : UNLOADED;
    n.retryAt = wait === null ? 0 : performance.now() + wait;
    reportLoadFailure('terrain', `tile ${n.L}/${n.i}_${n.j}`, e, wait !== null);
  }

  /** Slice tile (mapexp SLICE): WebP -> ImageBitmap, or KTX2 (ETC1S / UASTC) -> a GPU-ready CompressedTexture through the
   *  game's shared KTX2 loader. Phones get the 512 px (1 m/px) files (UASTC has no 512 px file: ETC1S there). */
  function sliceImage(n) {
    const phone = ctx.quality && ctx.quality.deviceClass === 'phone';
    const fmt = phone && SLICE.fmt === 'uastc' ? 'etc1s' : SLICE.fmt;
    const base = expUrl(`v2/l8/${SLICE.style}/${n.i}_${n.j}${phone ? '.512' : ''}`);
    if (fmt === 'webp') return assetData(`${base}.webp`, 'blob').then((b) => decodePicture(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    // parse, not load: loader.ktx2.load is the page-lifetime shared cache (assets.js shareKTX2, keepData), which would
    // keep every visited tile's mips in memory; this path also gets the same retry / network-error handling as WebP
    return assetData(`${base}.${fmt}.ktx2`, 'arrayBuffer').then((buf) => new Promise((res, rej) => loader.ktx2.parse(buf, res, rej)));
  }

  const heightFiles = heightPackets(loadDeflated, smallCache ? 48 * (4 * TILE_BYTES + 12) : 10 * 1024 * 1024);
  /** Promise of the tile's TILE_BYTES record (the h/<L>.bin layout decodeHeights reads). */
  function fetchHeights(n) {
    if (!HF) {
      const start = n.rank * TILE_BYTES;
      return assetData(`${BASE}h/${n.L}.bin`, 'arrayBuffer', { headers: { Range: `bytes=${start}-${start + TILE_BYTES - 1}` } });
    }
    const t = n.ownGround ? n : n.inset || n;
    const { path, key } = heightFileOf(HF, fileLevel(t), t.i, t.j);
    return heightFiles.get((t.base || BASE) + path).then((f) => {
      const off = f.tiles.get(key);
      if (off === undefined) throw new Error(`tile ${n.L}/${n.i}_${n.j} missing in ${path}`);
      return decodeTile(f.bytes, off);
    });
  }
  function decodeHeights(n, buf) {
    let ab = buf;
    if (ab.byteLength > TILE_BYTES) ab = ab.slice(n.rank * TILE_BYTES, n.rank * TILE_BYTES + TILE_BYTES); // server ignored Range
    const hdr = new Float32Array(ab, 0, 2);
    n.hBase = hdr[0]; n.hScale = hdr[1];
    n.heights = new Uint16Array(ab, 8, NS * NS);   // quantized; h = hBase + v * hScale
    n.packed = false;
    const wOff = 8 + NS * NS * 2, wLen = (NS * NS + 7) >> 3;
    n.wbits = new Uint8Array(ab, wOff, wLen);
    n.sunVis = ab.byteLength >= wOff + wLen + NV * NV ? new Uint8Array(ab, wOff + wLen, NV * NV) : null;
    if (querySink) querySink(exportNode(n));   // sim worker's world mirror (src/sim/world-query.js)
  }

  /** Precomputed compressed height pack (tools/geo/terrain_pinpack.py): airports at full depth + landmarks.
   *  Tiles get heights + water bits (no baked sun visibility: the full tile is fetched when it is first rendered). */
  async function loadPinPack(url = BASE + 'pins.bin') {
    const buf = await loadDeflated(url);
    const dv = new DataView(buf);
    const hl = dv.getUint32(0, true);
    const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const q = hdr.q, WB = (NS * NS + 7) >> 3, TS = NS * NS * 2 + WB;
    let off = 4 + hl, count = 0;
    const acc = new Int32Array(NS * NS);
    for (const [L, i, j] of hdr.tiles) {
      const n = nodes.get(key(L - tree.base, i, j));
      if (n) n.pinned = true;   // (also tiles streamed meanwhile: an ancestor of pinned data must keep its heights)
      if (n && !n.heights) {
        // undo the 2D delta: c[y][x] = d[y][x] + c[y-1][x] + c[y][x-1] - c[y-1][x-1]
        const d = new Int16Array(buf.slice(off, off + NS * NS * 2));
        let cmin = Infinity;
        for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
          const k = y * NS + x;
          const up = y ? acc[k - NS] : 0, left = x ? acc[k - 1] : 0, ul = x && y ? acc[k - NS - 1] : 0;
          const c = d[k] + up + left - ul;
          acc[k] = c;
          if (c < cmin) cmin = c;
        }
        const u = new Uint16Array(NS * NS);
        for (let k = 0; k < u.length; k++) u[k] = acc[k] - cmin;
        n.heights = u; n.hBase = cmin * q; n.hScale = q;
        n.wbits = new Uint8Array(buf.slice(off + NS * NS * 2, off + TS));
        n.sunVis = null; n.packed = true; n.pinned = true;
        if (querySink) querySink(exportNode(n));   // (sim worker's world mirror)
        count++;
      }
      off += TS;
    }
    return count;
  }

  /** Height data (no mesh/texture) at full depth over areas other layers sample at build time (airports, landmarks).
   *  Tiles of one level with consecutive ranks are fetched with a single range request. */
  async function pinHeights(areas, maxLevel = 99) {
    const list = [];
    const hit = (n) => areas.some((a) => n.x0 < a.x1 && n.x0 + n.size > a.x0 && n.z0 < a.z1 && n.z0 + n.size > a.z0);
    const walk = (n) => {
      if (!hit(n) || n.L > maxLevel) return;
      n.pinned = true;
      if (!n.heights) list.push(n);
      if (n.children) for (const c of n.children) walk(c);
    };
    walk(root);
    list.sort((a, b) => a.L - b.L || a.rank - b.rank);
    if (HF) {   // height files: siblings share a download (fetchHeights dedupes), 16 tiles in flight
      let k = 0;
      const worker = async () => {
        while (k < list.length) {
          const n = list[k++];
          try { const buf = await fetchHeights(n); if (!n.heights) decodeHeights(n, buf); } catch (e) { reportLoadFailure('terrain', `height tile ${n.L}`, e); }
        }
      };
      await Promise.all(Array.from({ length: 16 }, worker));
      return list.length;
    }
    const runs = [];
    for (const n of list) {
      const r = runs[runs.length - 1];
      if (r && r.L === n.L && r.nodes[r.nodes.length - 1].rank + 1 === n.rank && r.nodes.length < 256) r.nodes.push(n);
      else runs.push({ L: n.L, nodes: [n] });
    }
    let k = 0;
    const worker = async () => {
      while (k < runs.length) {
        const run = runs[k++];
        const a = run.nodes[0].rank * TILE_BYTES, b = (run.nodes[run.nodes.length - 1].rank + 1) * TILE_BYTES - 1;
        try {
          const buf = await assetData(`${BASE}h/${run.L}.bin`, 'arrayBuffer', { headers: { Range: `bytes=${a}-${b}` } });
          const off0 = buf.byteLength > b - a + 1 ? a : 0;   // server ignored Range -> whole file
          run.nodes.forEach((n, t) => { if (!n.heights) decodeHeights(n, buf.slice(off0 + t * TILE_BYTES, off0 + (t + 1) * TILE_BYTES)); });
        } catch (e) { reportLoadFailure('terrain', `height run ${run.L}`, e); }   // streamed later like any tile
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    return list.length;
  }

  function pump() {
    if (!pending.size || inflight >= MAX_INFLIGHT) return;
    const arr = [...pending].sort((a, b) => a.prio - b.prio);
    for (const n of arr) {
      if (inflight >= MAX_INFLIGHT) break;
      if (opening && inflight + opening.active >= MAX_INFLIGHT && !opening.pending(n)) continue;
      pending.delete(n);
      if (n.state === UNLOADED) loadNode(n);
    }
    pending.clear();   // re-requested next selection if still needed
  }

  function texSourceOf(n) {
    let s = n;
    while (s && !(hasImg(s) && (s.tex || s.bimgOwn))) s = s.parent;
    return s;
  }

  /** BC7 imagery (terrain-batch.js): the tile's picture onto the card and into blocks; it is built once they are ready. */
  function encodeTile(n) {
    const b = n.bitmap, t = new THREE.Texture(b);
    if (b.isTexture || b.width !== 512 || b.height !== 512) return false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = t.premultiplyAlpha = false;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    const tt = performance.now();
    renderer.initTexture(t);
    n.enc = batch.encodeImagery(t);
    t.dispose();
    if (n.enc) { n.bitmap = null; if (b.close) b.close(); }
    prof.tex = Math.max(prof.tex || 0, performance.now() - tt);
    return !!n.enc;
  }

  function buildNode(n) {
    if (n.bitmap && !hasImg(n)) { if (n.bitmap.close) n.bitmap.close(); n.bitmap = null; }   // level dropped by quality
    if (n.enc && !hasImg(n)) { n.enc.free(); n.enc = null; }
    // texture
    if (n.enc) {   // (its picture was uploaded and written as blocks: encodeTile)
      const pooled = batch.addImagery(n.enc);
      if (pooled) n.bimgOwn = pooled; else n.tex = batch.ownTexture(n.enc);
      n.enc.free(); n.enc = null;
      texCount++;
    } else if (n.bitmap) {
      const ready = n.bitmap.isTexture;   // KTX2 slice tile: already a CompressedTexture with its mip chain
      const t = ready ? n.bitmap : new THREE.Texture(n.bitmap);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.premultiplyAlpha = false;
      t.generateMipmaps = !ready;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = Math.min(qual.aniso, maxAniso);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      const tt = performance.now();
      renderer.initTexture(t);
      // batch: the imagery goes into a texture array layer (all 10 levels copied on the GPU), the 2D texture goes
      const pooled = batch && !ready ? batch.addImagery(t) : null;
      if (pooled) { const b = t.image; t.dispose(); if (b && b.close) b.close(); n.bimgOwn = pooled; }
      else {
        if (qual.release && !ready) { const b = t.image; t.image = null; if (b && b.close) b.close(); }   // robustness: keep only the GPU copy (never re-uploaded)
        n.tex = t;
      }
      prof.tex = Math.max(prof.tex || 0, performance.now() - tt);
      texCount++;
    }
    const src = texSourceOf(n);
    n.texNode = src;
    // geometry
    const hq = n.heights, hb = n.hBase, hs = n.hScale;
    const h = new Float32Array(NS * NS);
    for (let k = 0; k < h.length; k++) h[k] = hb + hq[k] * hs;
    const d = n.size / Q;
    const pos = new Float32Array(VERT_COUNT * 3);
    const nor = new Int8Array(VERT_COUNT * 3);
    for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
      const k = j * NV + i;
      const s = (j + 1) * NS + (i + 1);
      pos[k * 3] = i * d; pos[k * 3 + 1] = h[s]; pos[k * 3 + 2] = j * d;
      const dx = h[s + 1] - h[s - 1], dz = h[s + NS] - h[s - NS];
      const nx = -dx, ny = 2 * d, nz = -dz;
      const il = 127 / Math.sqrt(nx * nx + ny * ny + nz * nz);   // (hypot: slower, and garbage for every vertex)
      nor[k * 3] = Math.round(nx * il); nor[k * 3 + 1] = Math.round(ny * il); nor[k * 3 + 2] = Math.round(nz * il);
    }
    const low = fieldSink(n, onField), dry = (s) => !(n.wbits[s >> 3] >> (7 - (s & 7)) & 1);   // (the sea stays level)
    if (low) for (let k = 0; k < NV * NV; k++) if (dry((Math.floor(k / NV) + 1) * NS + k % NV + 1)) pos[k * 3 + 1] -= low;
    const perim = perimeter();
    const skirt = Math.max(2, n.err * 2.5 + n.size * 0.004);
    for (let k = 0; k < PERIM; k++) {
      const p = perim[k], o = NV * NV + k;
      pos[o * 3] = pos[p * 3]; pos[o * 3 + 1] = pos[p * 3 + 1] - skirt; pos[o * 3 + 2] = pos[p * 3 + 2];
      nor[o * 3] = nor[p * 3]; nor[o * 3 + 1] = nor[p * 3 + 1]; nor[o * 3 + 2] = nor[p * 3 + 2];
    }
    // parent surface under each vertex (same triangle split) for geomorphing when this tile replaces its parent
    const py = new Float32Array(VERT_COUNT);
    const par = n.parent && n.parent.heights ? n.parent : null, parLow = fieldSink(par, onField);
    for (let k = 0; k < VERT_COUNT; k++) {
      const p = k < NV * NV ? k : perim[k - NV * NV];
      py[k] = !par ? pos[k * 3 + 1] : sampleNode(par, n.x0 + pos[k * 3], n.z0 + pos[k * 3 + 2]) - (k >= NV * NV ? skirt : 0)
        - (parLow && dry((Math.floor(p / NV) + 1) * NS + p % NV + 1) ? parLow : 0);
    }
    const xf = new THREE.Vector4(1, 1, 0, 0);
    let tex = emptyTex;
    if (src && (src.tex || src.bimgOwn)) {
      tex = src.tex || emptyTex;   // (pooled source: batched, or with no free slot a mesh sampling that layer)
      xf.set(1 / src.size, 1 / src.size, (n.x0 - src.x0) / src.size, (n.z0 - src.z0) / src.size);
    }
    const texel = (src ? src.size : n.size) / 512;
    n.uMorph = { value: 1 };
    const hmin = Math.min(n.hmin, n.hmax) - skirt - low, hmax = n.hmax;
    // batch: a geometry slot + the imagery source's layer (none: layer 0) instead of a mesh; a tile whose imagery source
    // kept a 2D texture (pool full) stays a mesh, and one that finds no free slot (atlas full) a mesh too, sampling its
    // source's array layer (terrain-batch.js tilePlacement: the build queue never waits for a slot)
    let place = tilePlacement(batch, src);
    if (place === 'batch') {
      const slot = batch.addGeometry(pos, py, nor, n.sunVis, h, d);
      if (slot >= 0) {
        n.bslot = slot; n.bskirt = skirt; n.bxf = xf; n.btexel = texel; n.bflat = flatTile(pos, py, n.sunVis); n.bhalf = n.bcoarse = n.bflat; n.berr = halfGridError(pos, (k) => dry((Math.floor(k / NV) + 1) * NS + k % NV + 1)); n.bsink = onPavement(n) ? fieldHalfSink(n.berr.over) : 0; n.bfine = false; n.bfold = 0;
        n.bimg = src ? src.bimgOwn : null;   // (its chunk / layer may move: terrain-batch.js trim)
        const dy = hmax - hmin;   // three's cull of a tile mesh: the bounding sphere of its bounding box
        n.bsphere = [n.x0 + n.size / 2, (hmin + hmax) / 2, n.z0 + n.size / 2, 0.5 * Math.sqrt(2 * n.size * n.size + dy * dy)];
        n.bshown = -1;
        n.bitmap = null;
        n.state = READY;
        loadedCount++;
        loadedSet.add(n);
        return;
      }
      place = src && src.bimgOwn ? 'mesh-layer' : 'mesh';   // (not reached: a slot was free)
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('parentY', new THREE.BufferAttribute(py, 1));
    // baked sun visibility per vertex (terrain cast shadows); skirts copy their edge vertex
    const sv = new Uint8Array(VERT_COUNT).fill(255);
    if (n.sunVis) {
      sv.set(n.sunVis);
      for (let k = 0; k < PERIM; k++) sv[NV * NV + k] = n.sunVis[perim[k]];
    }
    g.setAttribute('sunVis', new THREE.BufferAttribute(sv, 1, true));
    if (writeShelter) g.setAttribute('shelter', new THREE.BufferAttribute(writeShelter(h, d, new Uint8Array(VERT_COUNT), perim), 1, true));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setIndex(getSharedIndex());
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, hmin, 0), new THREE.Vector3(n.size, hmax, n.size));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    if (place === 'mesh-layer') meshLayer++;
    const img = place === 'mesh-layer' ? batch.layerUniforms(src.bimgOwn) : { uImg: { value: tex } };
    const mat = createTerrainMaterial(shared, { ...img, uImgXform: { value: xf }, uTile: { value: new THREE.Vector4(n.size / Q, texel, 0, 0) }, uMorph: n.uMorph });
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(n.x0, 0, n.z0);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.visible = false;
    mesh.name = `terrain ${n.L}/${n.i}/${n.j}`;
    mesh.renderOrder = groundOrder;
    mesh.userData.node = n;
    // only the selected tiles are in the scene graph (select()): three.js walks every child of the scene each frame
    // (matrix update, projection), and up to 950 hidden tiles were 7-13 % of the main thread with a slow CPU
    n.mesh = mesh;
    n.bitmap = null;
    n.state = READY;
    loadedCount++;
    loadedSet.add(n);
  }

  // A tile that finds no array layer or no geometry slot becomes a mesh (above): two programs of their own, linked in the
  // frame that first drew one (0.25 s each on a fast Mac, 0.9 s with a busy GPU). Linked behind the loading screen instead,
  // with every other program of the scene (main.js compiles hidden objects too): over a field in the mountains the pool is
  // half full within seconds. On phones and tablets, and where that did not happen, once half the pool or the atlas is in
  // use. Never drawn and never disposed (that would release the programs).
  let tileMeshes = null, tileMeshesLinked = false;
  function makeTileMeshes() {
    if (!tileMeshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      g.setAttribute('parentY', new THREE.BufferAttribute(new Float32Array(3), 1));
      g.setAttribute('sunVis', new THREE.BufferAttribute(new Uint8Array(3), 1, true));
      if (writeShelter) g.setAttribute('shelter', new THREE.BufferAttribute(new Uint8Array(3), 1, true));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(9), 3, true));
      const one = () => ({ value: new THREE.Vector4(1, 1, 0, 0) });
      tileMeshes = [{ uImg: { value: emptyTex } }, { uImgArr: { value: null }, uImgLayer: { value: 0 } }].map((img) => {
        const m = new THREE.Mesh(g, createTerrainMaterial(shared, { ...img, uImgXform: one(), uTile: one(), uMorph: { value: 1 } }));
        m.receiveShadow = true;
        m.visible = false;
        return m;
      });
    }
    return tileMeshes;
  }
  if (batch && wcls !== 'phone' && wcls !== 'tablet') object.add(...makeTileMeshes());   // (until the game is playable: step)
  function linkTileMeshes() {
    tileMeshesLinked = true;
    for (const m of makeTileMeshes()) ctx.precompile(m);   // (nothing to link if the loading screen did it)
  }
  const wantTileMeshes = () => {
    if (tileMeshesLinked || !batch || !ctx.playable || !ctx.precompile || !renderer.extensions?.has('KHR_parallel_shader_compile')) return false;
    const s = batch.stats();
    return s.layers > qual.maxTex / 2 || s.slots > batch.slots / 2;
  };

  function unloadNode(n) {
    loadedSet.delete(n);
    if (n.bslot >= 0) { batch.freeGeometry(n.bslot); n.bslot = -1; n.bimg = null; }
    if (n.bimgOwn) { batch.freeImagery(n.bimgOwn); n.bimgOwn = null; texCount--; }
    if (n.mesh) {
      object.remove(n.mesh);
      n.mesh.geometry.index = null;   // the index buffer is shared by all tiles: never delete it
      releaseGeometryArrays(n.mesh.geometry);   // the tile's own vertex arrays: memory back now, not at a full GC
      n.mesh.geometry.dispose();
      n.mesh.material.dispose();
      n.mesh = null;
    }
    if (n.tex) {
      if (n.tex.image && n.tex.image.close) n.tex.image.close();
      n.tex.dispose();
      n.tex = null;
      texCount--;
    }
    if (!n.pinned && n.heights && querySink) querySink(dropNode(n));   // sim worker's world mirror
    if (!n.pinned) { if (n.heights) releaseArrayBuffer(n.heights.buffer); n.heights = null; n.wbits = null; }   // (one buffer per tile: heights, water bits, sun visibility)
    n.state = UNLOADED; n.fails = 0; n.retryAt = 0; n.drawn = false;
    loadedCount--;
  }

  // ---------------- LOD selection ----------------
  const GEO_PX = queryNumber(q, 'geoPx', 3, 0.5, 64);     // max geometric error on screen (px, at <= 1200 px viewport height)
  const longView = LOOKFX.far && (ctx.daylight || ctx.nightK > 0);   // (environment.js: the far plane grows with height)
  const TEX_PX = queryNumber(q, 'texPx', 1.6, 0.25, 64);  // max imagery texel size on screen (px)
  const HALF_PX = queryNumber(q, 'halfPx', 2, 0, 64);     // px a tile drawn with every second vertex may be off at its worst one (terrain-batch.js halfGridUnseen)
  // resident tiles: qual.maxTiles meshes (950 on desktop presets) + qual.maxTex imagery tiles (520 x 1.4 MB with mips at high)
  let frame = 0;
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const box = new THREE.Box3();
  const camPos = new THREE.Vector3();
  let K = 1000;
  const visibleNow = [];
  const batchNow = [];
  let selectedCount = 0, pendingNear = 0;
  const stats = { selected: 0, loaded: 0, textures: 0, inflight: 0, pending: 0 };

  function distTo(n) {
    const dx = Math.max(n.x0 - camPos.x, 0, camPos.x - (n.x0 + n.size));
    const dz = Math.max(n.z0 - camPos.z, 0, camPos.z - (n.z0 + n.size));
    const dy = Math.max(n.hmin - camPos.y, 0, camPos.y - n.hmax);
    return Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1);
  }
  function inFrustum(n) {
    box.min.set(n.x0, n.hmin - 50, n.z0);
    box.max.set(n.x0 + n.size, n.hmax + 10, n.z0 + n.size);
    return frustum.intersectsBox(box);
  }

  // (the fields of San Francisco and İstanbul stand on ground flat enough for the coarse tiles; those of the big map do not)
  const {fields,paved} = fieldSurfaces(ctx.runways, levelOffset, ctx.regionView && ctx.map?.airportBases);
  const onField = (n) => n.field ??= n.size < 5000 && fields.some((a) => n.x0 < a.x1 && n.x0 + n.size > a.x0 && n.z0 < a.z1 && n.z0 + n.size > a.z0);
  const onPavement = (n) => n.paved ??= n.size < 5000 && paved.some((a) => n.x0 < a.x1 && n.x0 + n.size > a.x0 && n.z0 < a.z1 && n.z0 + n.size > a.z0);

  function refineTile(n, d, omni) {
    let refine = false;
    if (n.splits) {
      // (past 40 km the haze has taken the detail: that ground, in view since the far plane reaches the horizon, stays coarse)
      const k = longView && d > 40000 ? K * (40000 / d) ** 2 : K;
      const sseG = n.err * k / d;
      const sseT = n.childImg ? (n.size / 512) * k / d : 0;
      const relax = omni ? (isReady ? 4 : 3) : 1;   // pre-start omni selection: coarse view around the focus
      refine = sseG > GEO_PX * qual.geo * relax * (n.L >= 9 + levelOffset ? 2 : 1) || sseT > TEX_PX * qual.tex * relax
        || !omni && fieldNeedsFiner(qual.geo, n.err, d) && onField(n);
      if (refine && !omni && d > 1200 && !inFrustum(n)) refine = false;
    }
    return refine;
  }
  function nextSplit(n) {
    if (n.state === FAILED || !refineTile(n, distTo(n), true)) return;
    for (const child of n.children) {
      if (child.state === UNLOADED && !child.slice && !child.retryAt) nextTiles.push(child);
    }
  }
  function fillOpening() {
    if (opening.full || inflight + opening.active >= MAX_INFLIGHT) return;
    nextTiles.sort((a, b) => (a.L - b.L) * 500 + distTo(a) - distTo(b));
    for (const child of nextTiles) {
      if (opening.full || inflight + opening.active >= MAX_INFLIGHT) break;
      if (child.state === UNLOADED) opening.stage(child);
    }
  }
  function traverse(n, omni) {
    n.lastUsed = frame;
    const d = distTo(n);
    if (refineTile(n, d, omni)) {
      let ready = true, fresh = 0;
      for (const c of n.children) {
        if (c.state !== READY) {
          ready = false;
          if (c.state === UNLOADED) request(c, c.L * 0.5 + distTo(c) / 1000);
        } else if (!c.drawn) fresh++;
      }
      // GPU buffers of a tile are uploaded on its first draw: cap first-time activations per frame (no upload spikes)
      if (ready && fresh && !omni) {
        if (activations + fresh > maxActivations) ready = false;
        else activations += fresh;
      }
      if (ready) {
        for (const c of n.children) traverse(c, omni);
        return;
      }
      if (opening && omni) for (const c of n.children) nextSplit(c);
      if (d < 3000) pendingNear++;
    }
    n.selected = frame;
    selectedCount++;
    if (n.mesh) { visibleNow.push(n.mesh); n.drawn = true; }
    else if (n.bslot >= 0) {
      batchNow.push(n); n.drawn = true;
      const p = n.parent;
      n.bcoarse = halfGridEnough({ flat: n.bflat, geo: omni ? 1 : qual.geo, parentPx: p ? p.err * K / d : Infinity, limitPx: GEO_PX * qual.geo * (p && p.L >= 9 + levelOffset ? 2 : 1), was: n.bcoarse });
      n.bfine = !omni && halfGridUnseen({ err: n.berr, pxPerM: K / d, d, px: HALF_PX * qual.geo, sink: n.bsink, skirt: n.bskirt, was: n.bfine });
    }
  }

  const prevVisible = [];
  let morphStep = 0.05;
  const MAX_ACTIVATIONS = 8;   // ~8 x 90 KB of vertex data per 60 Hz frame (scaled with the frame time: step)
  let maxActivations = MAX_ACTIVATIONS;
  let activations = 0;
  function select(cam, omni = false) {
    activations = 0;
    frame++;
    cam.updateMatrixWorld();
    camPos.setFromMatrixPosition(cam.matrixWorld);
    const hPx = Math.min(renderer.domElement.clientHeight || renderer.domElement.height || 900, 1200);
    K = hPx / (2 * Math.tan((cam.fov || 60) * Math.PI / 360));
    projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen, cam.coordinateSystem, cam.reversedDepth);   // (?depth=rz: reversed z)
    visibleNow.length = 0;
    batchNow.length = 0;
    selectedCount = 0; pendingNear = 0;
    if (opening) nextTiles.length = 0;
    if (root.state !== READY) {
      request(root, 0);
      if (opening && omni) nextSplit(root);
      return;
    }
    traverse(root, omni);
    for (const m of prevVisible) m.visible = false;
    for (const m of visibleNow) {
      const n = m.userData.node;
      if (!m.visible && n.parent && n.parent.selected === frame - 1 && !omni) n.uMorph.value = 0;   // refined: rise from the parent
      m.visible = true;
      if (m.parent !== object) object.add(m);
      if (n.uMorph.value < 1) n.uMorph.value = Math.min(1, n.uMorph.value + morphStep);
    }
    for (const m of prevVisible) if (!m.visible && m.parent === object) object.remove(m);
    if (batch) {
      // (as the meshes above: a tile that refined its parent this frame rises from the parent surface)
      for (const n of batchNow) {
        blendTile(n, { appeared: n.bshown !== frame - 1, refined: !omni && !!n.parent && n.parent.selected === frame - 1, step: morphStep });
        n.bshown = frame;
      }
      batch.fill(batchNow, omni ? null : frustum, camPos);
    }
    prevVisible.length = 0;
    for (const m of visibleNow) prevVisible.push(m);
  }

  function processBuilt(budgetMs, maxTex) {
    const t0 = performance.now();
    // parents first so texture sources exist
    built.sort((a, b) => a.L - b.L);
    let k = 0, tex = 0;
    while (k < built.length && performance.now() - t0 < budgetMs) {
      const n = built[k];
      try {
        if (batch && batch.compressed && n.bitmap && hasImg(n) && tex < maxTex && encodeTile(n)) tex++;
        if (n.parent && n.parent.state !== READY || n.enc && !n.enc.ready()) { k++; continue; }
        if (n.bitmap && tex >= maxTex) { k++; continue; }
        if (n.bitmap) tex++;
        built.splice(k, 1);
        buildNode(n);
        n.broken = 0;   // (three failures in a row give a tile up, not three in a long flight)
      } catch (e) {   // no memory for its arrays: what it had got is given back (it stayed "loaded" for good, its parent coarse)
        if (built[k] === n) built.splice(k, 1);
        if (n.bitmap) { if (n.bitmap.close) n.bitmap.close(); else if (n.bitmap.dispose) n.bitmap.dispose(); n.bitmap = null; }
        if (n.enc) { n.enc.free(); n.enc = null; }
        loadedCount++; unloadNode(n);   // (which takes one off again)
        tileFailed(n, e);
      }
    }
  }

  function evict() {
    // (batch: never more resident tiles than its geometry slots minus a margin; they are fixed at creation, a live
    // quality change can raise maxTiles above them, and tiles beyond the slots are built as meshes: this keeps those few)
    const MAX_TEX = qual.maxTex, MAX_TILES = batch ? Math.min(qual.maxTiles, Math.max(0, batch.slots - 32)) : qual.maxTiles;   // (>= 0: ?terrainslots under 32)
    if (loadedCount <= MAX_TILES && texCount <= MAX_TEX) return;
    const cands = [];
    for (const n of loadedSet) {
      if (n.state !== READY || n.L <= 3 || n.lastUsed >= frame - 90) continue;
      if (n.kids && n.kids.some((c) => c.state !== UNLOADED && c.state !== FAILED)) continue;
      cands.push(n);
    }
    cands.sort((a, b) => a.lastUsed - b.lastUsed || b.L - a.L);
    let over = Math.max(loadedCount - MAX_TILES, 0) + 20;
    let overTex = texCount - MAX_TEX;
    let budget = 12;   // spread disposal over frames
    for (const n of cands) {
      if ((over <= 0 && overTex <= 0) || budget-- <= 0) break;
      if (n.tex || n.bimgOwn) overTex--;
      unloadNode(n);
      over--;
    }
  }

  // ---------------- height queries ----------------
  // (src/world-sf/terrain-sampler.js: the same code samples the sim worker's mirror of these tiles)
  const sampler = createHeightSampler(root, RX, RZ, ROOT);
  const nodeAt = sampler.nodeAt, getHeight = sampler.getHeight, isWater = sampler.isWater;
  // the same tiles for the sim worker's world mirror: a snapshot, then every tile in / out (copied at once: an evicted
  // tile's buffer is released)
  const query = { kind: 'tree', RX, RZ, ROOT, snapshot: () => [...nodes.values()].filter((n) => n.heights).map(exportNode), set sink(f) { querySink = f; }, get sink() { return querySink; } };

  // ---------------- update / ready ----------------
  let lastExternal = -1e9;
  let readyResolve;
  const ready = new Promise((r) => { readyResolve = r; });
  let isReady = false;
  const focusCam = new THREE.PerspectiveCamera(60, 16 / 9, 1, 80000);
  const t0 = performance.now();

  function focusLeafReady() {
    let n = root;
    const lx = (focus.x - RX) / ROOT, lz = (focus.z - RZ) / ROOT;
    while (n) {
      if (n.state !== READY) return false;
      if (!n.children) return true;
      const s = 1 << (n.L + 1);
      n = n.children[(Math.floor(lz * s) - 2 * n.j) * 2 + (Math.floor(lx * s) - 2 * n.i)];
    }
    return true;
  }

  const prof = { select: 0, pump: 0, build: 0, evict: 0 };
  const share = streamShare();
  function step(cam, omni, dt) {
    morphStep = Math.min(dt / 0.35, 1);
    // per-update budgets scaled to the usual time between two: a frame cap (phones draw 30 fps) keeps the throughput
    const usual = share(dt), rate = omni ? 1 : usual;
    if (ctx.playable && tileMeshes?.[0].parent) object.remove(...tileMeshes);   // (linked by now, never drawn)
    maxActivations = Math.round(MAX_ACTIVATIONS * rate);
    let t = performance.now(), t2;
    select(cam, omni);
    t2 = performance.now(); prof.select = Math.max(prof.select, t2 - t); t = t2;
    pump();
    if (opening && omni) fillOpening();
    t2 = performance.now(); prof.pump = Math.max(prof.pump, t2 - t); t = t2;
    processBuilt(omni ? 12 : 3 * rate, omni ? 16 : Math.round(2 * rate));
    t2 = performance.now(); prof.build = Math.max(prof.build, t2 - t); t = t2;
    if ((frame & 7) === 0) { evict(); if (batch) batch.trim(); if (wantTileMeshes()) linkTileMeshes(); }   // (trim: imagery chunks beyond a lowered budget)
    t2 = performance.now(); prof.evict = Math.max(prof.evict, t2 - t);
    if (nativeDetail && !omni) nativeDetail.update(cam.position);
    if (surface && !omni) surface.update(cam.position,dt);
    if (lagoon && !omni) lagoon.update(cam.position, dt);
    shared.uTime.value += dt;
    if (shared.uSfAnchor) setAnchor(shared.uSfAnchor.value, cam.position.x, cam.position.z);
    stats.selected = selectedCount; stats.loaded = loadedCount; stats.textures = texCount;
    stats.inflight = inflight + (opening?.active || 0); stats.pending = built.length;
  }

  function internalPump() {
    if (isReady && lastExternal < 0) {
      processBuilt(4, 2);   // started, but the game loop is not running yet: no new downloads before playable
    } else if (performance.now() - lastExternal > 400) {
      const g = getHeight(focus.x, focus.z);
      focusCam.position.set(focus.x, g + 40, focus.z);
      focusCam.lookAt(focus.x + 100, g + 30, focus.z);
      step(focusCam, true, 0.016);
      // (selectedCount: the root was there when this step chose its tiles; one that has only just come has asked for none yet)
      if (!isReady && ((selectedCount > 0 && pinsDone && waterDone && pendingNear === 0 && inflight === 0 && built.length === 0) || performance.now() - t0 > 25000)) {
        isReady = true;
        endOpening();
        readyResolve();
      }
    }
    if (!disposed) setTimeout(internalPump, isReady ? 100 : 8);
  }
  let disposed = false;
  // pin full-depth heights where other layers sample the terrain while they build (runways/aprons/taxiways, landmarks)
  const pinAreas = fieldBoxes(ctx.runways, 1500);
  for (const l of (ctx.landmarks && ctx.landmarks.landmarks) || []) {
    const m = l.kind === 'bridge' ? 1600 : 450;
    pinAreas.push({ x0: l.x - m, x1: l.x + m, z0: l.z - m, z1: l.z + m });
  }
  let pinsDone = false;
  request(root, 0);
  internalPump();   // start streaming the coarse focus view while the pinned heights load
  const tp = performance.now();
  let pinned = 0;
  // Pinned heights split by 2 km cell (packs.json terrain.pins, tools/assets/packs.mjs): the start loads the cells
  // around the spawn and every cell of the airport it is at (1.4 instead of 4.1 MB at SFO, 0.6 instead of 2.8 MB at
  // İstanbul Havalimanı); the other cells follow near the camera after the start (pinTick). Each cell file carries its
  // ancestor tiles, so height data along a root path stays a prefix.
  const pinIdx = ctx.packs && ctx.packs.terrain && ctx.packs.terrain.pins && ctx.assets ? ctx.assets + ctx.packs.terrain.pins : null;
  let pinGroups = null;
  const pinDir = pinIdx ? pinIdx.slice(0, pinIdx.lastIndexOf('/') + 1) : '';
  // The cells of an inset (İstanbul's on the map of Türkiye) begin at the inset's own root: the larger tiles above it are in none
  // of them. A height is looked up from the root down to the first tile without one, so until those came with their pictures its
  // airports stood on the ground of a 260 km tile, up to 39 m off, and an aircraft set down on it was not lifted when they did.
  const insetRoot = inset ? nodes.get(key(inset.level, inset.i, inset.j)) : null;
  const inInset = (b) => !!b && !!insetRoot && b[0] >= insetRoot.x0 && b[0] < insetRoot.x0 + insetRoot.size && b[1] >= insetRoot.z0 && b[1] < insetRoot.z0 + insetRoot.size;
  const parents = (n) => (n.parent ? [n.parent, ...parents(n.parent)] : []);
  let above = null;
  const pinAbove = () => (above ||= Promise.all(parents(insetRoot).map(async (n) => {
    try { if (!n.heights) { const buf = await fetchHeights(n); if (!n.heights) decodeHeights(n, buf); } n.pinned = true; } catch (e) {
      if (isNetworkError(e)) { above = null; throw e; }   // (asked for again with the cell)
      reportLoadFailure('terrain', `height tile ${n.L}/${n.i}_${n.j}`, e);
    }
  })));
  async function loadPinGroup(g) {
    g.state = 'loading';
    try { pinned += (await Promise.all([loadPinPack(pinDir + g.file), inInset(g.box) && pinAbove()]))[0]; g.state = 'done'; } catch (e) {
      g.error = e;
      g.state = isNetworkError(e) ? 'retry' : 'failed'; g.retryAt = performance.now() + retryDelay(++g.fails);
      reportLoadFailure('terrain', `pinned heights ${g.key}`, e);
    }
  }
  try {
    const idx = pinIdx ? await assetData(pinIdx, 'json').catch((e) => { if (isNetworkError(e)) throw e; console.warn('[terrain] pin cells unavailable, using pins.bin', e.message); return null; }) : null;
    if (idx) {
      pinGroups = idx.groups.map((g) => ({ ...g, state: 'none', fails: 0 }));
      // the spawn's surroundings (3 km) and every cell of a pinned area (airport / landmark) the spawn is in
      const home = pinAreas.filter((a) => focus.x > a.x0 - 2000 && focus.x < a.x1 + 2000 && focus.z > a.z0 - 2000 && focus.z < a.z1 + 2000);
      const first = pinGroups.filter((g) => initialPin(g, focus, home));
      await Promise.all(first.map(loadPinGroup));
      const lost = first.find((g) => g.state === 'retry');
      if (lost) throw lost.error;   // connection lost before the start (a missing cell file only costs its exactness)
    } else pinned = await loadPinPack();
  } catch (e) {
    if (isNetworkError(e)) { disposed = true; endOpening(); throw e; }   // connection lost before the start: connection error screen
    // fallback (no pack / no DecompressionStream): range-request the airport + landmark tiles
    console.warn('[terrain] pin pack unavailable, fetching tiles', e.message);
    pinned = await pinHeights(pinAreas, ctx.quality && (ctx.quality.imageryMaxLevel ?? 0) < 0 ? 9 + levelOffset : 99);
  }
  pinsDone = true;
  stats.pinned = pinned; stats.pinSeconds = +((performance.now() - tp) / 1000).toFixed(2);
  // after the start: the remaining cells near the camera, nearest first (desktop classes: all of them, in the
  // background; phones / tablets: within 8 km, so a flight loads what it passes; city tiles and landmarks closer than
  // that ask for their own cells first)
  const pinMobile = !!(ctx.quality && (ctx.quality.deviceClass === 'phone' || ctx.quality.deviceClass === 'tablet'));
  const pinRadius = pinMobile ? 8000 : ctx.map?.airportStreamRadius || Infinity;
  let pinTimer = 0, pinBusy = 0;
  function pinTick(dt, cam) {
    if (!pinGroups || (pinTimer -= dt) > 0) return;
    pinTimer = 1;
    const cx = cam.position.x, cz = cam.position.z, now = performance.now();
    // Short-range scenery pins can be much closer together than airports.
    // A local radius can only narrow the device's normal prefetch distance.
    const todo = pinGroups.filter((g) => (g.state === 'none' || (g.state === 'retry' && now >= g.retryAt))
      && g.box && boxDist(g.box, cx, cz) < Math.min(pinRadius, g.loadRadius ?? Infinity));
    if (!todo.length) { if (pinGroups.every((g) => g.state === 'done' || g.state === 'failed')) pinGroups = null; return; }
    todo.sort((a, b) => boxDist(a.box, cx, cz) - boxDist(b.box, cx, cz));
    for (const g of todo.slice(0, Math.max(0, (pinMobile ? 1 : 2) - pinBusy))) { pinBusy++; loadPinGroup(g).finally(() => { pinBusy--; }); }
  }

  return {
    object,
    getHeight,
    isWater,
    query,
    /** Level of the height data getHeight(x, z) samples (-1 outside / nothing loaded): tells placed objects whether
     *  finer terrain arrived since they were placed. */
    levelAt(x, z) { const n = nodeAt(x, z); return n ? Math.max(0, n.L - levelOffset) : -1; },
    /** The same in half levels: the pinned packs round heights to 10 cm, a tile's own file (one half more) does not. */
    exactLevelAt(x, z) { const n = nodeAt(x, z); return n ? 2 * Math.max(0, n.L - levelOffset) + (n.packed ? 0 : 1) : -1; },
    /** Loads the own files of the tiles under some points ([x, z]) that so far have a pack's rounded heights: pavement and
     *  paint 2 cm apart must not lie on 10 cm steps. A file that fails comes when its tile is drawn. */
    async exactHeights(points) {
      const todo = new Set();
      for (const [x, z] of points) { const n = nodeAt(x, z); if (n && n.packed) todo.add(n); }
      const list = [...todo];
      await Promise.all([0, 1, 2, 3].map(async () => {
        for (let n = list.pop(); n && !disposed; n = list.pop()) {
          const buf = await fetchHeights(n).catch(() => null);
          if (buf && n.heights && n.packed) decodeHeights(n, buf);
        }
      }));
    },
    /** True while pinned heights (packs) for a part of the box are still to come; asks for them first. */
    pinsPending(x0, z0, x1, z1, purpose) {
      if (!pinGroups) return false;
      let pending = false;
      for (const g of pinGroups) {
        if (g.state === 'done' || g.state === 'failed' || !pinCovers(g, x0, z0, x1, z1, purpose)) continue;
        pending = true;
        if (g.state === 'none' || (g.state === 'retry' && performance.now() >= g.retryAt)) loadPinGroup(g);
        else if (g.state === 'retry') return false;   // connection trouble: place on what is there rather than wait
      }
      return pending;
    },
    ready,
    stats,
    prof,
    nodes, tree,   // (tree: the whole index, for questions about ground that is not loaded, terrain-tree.js highGround)
    pinHeights,
    shared,
    /** Local terrain normal (for placing objects), from the rendered surface. */
    getNormal(x, z, out = new THREE.Vector3()) {
      const e = 1.0;
      const hx = getHeight(x + e, z) - getHeight(x - e, z), hz = getHeight(x, z + e) - getHeight(x, z - e);
      return out.set(-hx, 2 * e, -hz).normalize();
    },
    update(dt, camera) {
      if (ground && ctx.playable !== false) ground(camera.position, localActive, dt);
      if (ctx.playable !== false || ctx.early) { if (!lateStarted) lateTextures(); pinTick(dt, camera); }   // after the first playable frame, or while the start waits for the programs (world index.js)
      if (coast) wantLocal = coast.use(camera.position,wantLocal);
      if (ctx.playable !== false) {
        sinceStart += dt;
        if (wantLocal !== localWater || (!waterFull && sinceStart >= waterAt)) moreWater();
      }
      if (depthInsets.length > 1) nearShore(camera.position.x, camera.position.z);
      if (nightRings) nightRings.update(camera.position.x, camera.position.z);
      lastExternal = performance.now();
      colourSea(camera.position.z, camera.position.x);
      step(camera, false, dt);
    },
    /** Live quality change (CONTRACTS-SF.md §8): terrainError, imageryMaxLevel, water, anisotropy. */
    setQuality(q) {
      localActive = withLocalGround(q);
      const oldCap = qual.imgCap;
      const waterChanged = setTerrainWaterQuality(q.water || 'high');
      readQuality(q);
      if (qual.imgCap !== oldCap) {
        endOpening();
        // tiles finer than the lower cap reference / should reference different imagery: re-stream them
        refreshChildImg();
        const cut = Math.min(oldCap, qual.imgCap);
        for (const n of [...loadedSet]) if (n.imageLevel > cut) unloadNode(n);
        for (const n of built.splice(0)) { if (n.bitmap && n.bitmap.close) n.bitmap.close(); if (n.enc) n.enc.free(); n.bitmap = n.enc = null; n.state = UNLOADED; }
      }
      if (q.id !== 'low' && !ctx.slowLine) { waterAt=0; moreWater(); }   // (a slow line: update())
      if (waterChanged) { for (const n of loadedSet) if (n.mesh) applyWaterDefine(n.mesh.material); if (batch) for (const m of batch.materials()) applyWaterDefine(m); if (tileMeshes) { for (const m of tileMeshes) applyWaterDefine(m.material); linkTileMeshes(); } }
      shared.uWaveTex.value.anisotropy = shared.uDetailTex.value.anisotropy = Math.min(qual.aniso, maxAniso);
      if (batch) { batch.setAniso(Math.min(qual.aniso, maxAniso)); batch.trim(); }
    },
    get quality() { return { ...qual }; },
    dispose() {
      disposed = true;
      endOpening();
      heightFiles.clear();
      surface?.dispose();
      lagoon?.dispose();
      for (const n of nodes.values()) { if (n.state === READY) unloadNode(n); if (n.enc) { n.enc.free(); n.enc = null; } }
      if (batch) batch.dispose();
      if (ctx.regionView) {
        ground?.(null, false); // invalidate late uploads and release the current page
        const owned = ['uDepthTex','uDepthB','uWaveTex','uDetailTex','uExpOv0','uNightTex'];
        for (const tex of new Set(owned.map(k => shared[k]?.value))) tex?.dispose?.();
      }
    },
    /** Instanced tiles (terrain-batch.js): null with ?terrainbatch=0 / WebGPU. */
    batch: batch ? batch.stats : null,
    batchMeshLayer: () => meshLayer,   // tiles built as meshes on an array layer (no free batch slot), cumulative
  };
}
