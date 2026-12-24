// W2 city layer: San Francisco + Bay Area buildings (DataSF LiDAR footprints + OSM, meshes built in Blender) and trees.
// Streams four LOD levels (L0 500 m tiles with full detail < 1.3 km, L1 1 km simplified < 3.6 km, L2 2 km merged
// blocks < 8 km, L3 2 km tall blocks only beyond) chosen per 2 km cell by camera distance, swaps a cell's level only
// once every tile of the new level is loaded (no holes), drops every building onto the live terrain
// (ctx.terrain.getHeight) and answers heightAt / hitTest from 4 m building obstacle rasters (trees are not obstacles).
import * as THREE from 'three';
import { assetData, isNetworkError, reportLoadFailure, retryDelay, retryIn, releaseArrayBuffer, releaseGeometryArrays } from '../core/assets.js';
import { createCityMaterial, prepareCityGeometry, setAnisotropy, cityMaterialState } from './city_material.js';
import { textureEncoder } from '../core/gpu-bc.js';
import { NIGHTFX } from './night.js';
import { createCityObstacles } from './city_obstacles.js';
import { shadowOnly, shadowSideOf } from '../core/shadow-proxy.js';
import { CasterBatch, cutCasters } from '../core/caster-batch.js';
import { createCityTrees } from './city_trees.js';
import { streamShare } from './terrain-batch.js';
import { boundsInSlices } from '../core/bounds-slices.js';
import { landmarkGroups } from './landmark-groups.js';
import { builtUp } from '../core/place-kind.js';
import { MAPEXP, V2B, V2C, mapExpOn, expUrl, peninsulaScale, peninsulaCap, peninsulaBox, inV2, v2Rect, createV2Buildings } from './mapexp.js';

const BASE = 'assets/sf/city/';
function freeArray() { this.array = null; }
const DEFAULTS = { r0: 1300, r1: 3600, r2: 8000, rMax: 26000, maxLoads: 4, unloadAfter: 20, frameBudgetMs: 3, uploadsPerFrame: 1, warmUpload: true, lodScale: 1, shadows: true, readyRadius: 900 };
// Streaming at speed (a fighter at 500 kt crosses a 1 km L0 tile in 4 s): the camera's smoothed ground speed shrinks the
// L0 and L1 rings (s = 0 below ~230 kt, 1 above ~500 kt; phones and tablets more), requests are ordered by the distance
// from where the camera will be in LOOKAHEAD s, tiles behind the view last, and downloads nobody wants any more are
// cancelled. Paused / slow flight (every reference pose) is unchanged.
const SPEED_LO = 120, SPEED_HI = 260, LOOKAHEAD = 2.5;
// far tiles (L2 blocks, L3 towers) are small but were never unloaded: a long flight kept every one it passed (a 10-min
// İstanbul flight: +37 geometries a minute, +75 MB of buffers on a phone); they go after FAR_UNLOAD_S unused seconds
const FAR_UNLOAD_S = { phone: 30, tablet: 45, default: 120 };

// A tile is placed once, on the ground that is loaded then. The terrain loads its heights level by level where the camera looks: after a jump (a
// flight begun elsewhere, a replay, a camera far away) the city was there first, and its houses stood up to 16 m above the ground or in it for as
// long as the tile stayed. GROUND_OFF: how wrong (m) the ground under a tile of level 0-3 may be, about what the terrain itself allows at the
// distance where that level begins, so that in ordinary flight nearly every tile finds its ground there.
const GROUND_OFF = [4, 10, 20, 40];
/** Ground tiles (terrain nodes from `n` down) still to load before no part of the ground under box b is more than `off` metres wrong. */
export function groundToLoad(n, b, off, out = []) {
  if (!(n.x0 < b.maxX && n.x0 + n.size > b.minX && n.z0 < b.maxZ && n.z0 + n.size > b.minZ)) return out;
  if (n.err > off && n.splits) for (const c of n.children) groundToLoad(c, b, off, out);
  else if (!n.heights) out.push(n);
  return out;
}

/** ?lm=<g>[,<g>…] only: the exclusion zones of the preview landmark groups ([{ x0, z0, x1, z1, poly }], or null). */
async function loadLmZones(map) {
  if (typeof location === 'undefined' || !map || !map.data) return null;
  // only the groups named in ?lm= (no map id → no default groups: the default 'ty' mosques stand on the live sites and
  // carry no zones of their own; 'old' is dropped)
  const groups = landmarkGroups(new URLSearchParams(location.search));
  const zones = [];
  for (const g of groups) {
    try {
      const r = await fetch(`${map.data}landmarks-exclude-${g}.json`);
      if (!r.ok) continue;
      for (const lm of Object.values((await r.json()).landmarks || {})) {
        for (const poly of lm.zones || []) {
          const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
          zones.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), poly });
        }
      }
    } catch (e) { console.info(`[city] lm=${g}: no exclusion zones`, e && e.message); }
  }
  if (zones.length) console.info(`[city] lm: ${zones.length} landmark zones sink the city buildings in them`);
  return zones.length ? zones : null;
}

/** The zones overlapping a tile (its vertices' x/z range, tile-local + cx/cz), or null. */
function zonesInTile(zones, P, n, cx, cz) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let v = 0; v < n; v++) {
    const x = P[v * 3], z = P[v * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const hit = zones.filter((q) => q.x1 >= x0 + cx && q.x0 <= x1 + cx && q.z1 >= z0 + cz && q.z0 <= z1 + cz);
  return hit.length ? hit : null;
}

function inLmZones(zones, x, z) {
  for (const q of zones) {
    if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
    let inside = false;
    const P = q.poly;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

export async function createCity(ctx, options = {}) {
  const opt = { ...DEFAULTS, ...options };
  const q0 = ctx.quality;
  if (q0) {   // CONTRACTS-SF §8: pick the LOD scale before the first request so low never loads tiles it won't show
    if (q0.cityLodScale != null && options.lodScale == null) opt.lodScale = q0.cityLodScale;
    if (q0.cityShadows != null) opt.shadows = !!q0.cityShadows;
    if (q0.cityUnloadAfter != null && options.unloadAfter == null) opt.unloadAfter = q0.cityUnloadAfter;   // robustness: memory-limited devices drop passed tiles sooner
  }
  const base = options.base || (ctx.map ? `${ctx.map.assets}city/` : BASE);   // the active map's (src/maps/index.js)
  const { terrain, focus = { x: 0, z: 0 } } = ctx;
  const getH = (x, z) => (terrain ? terrain.getHeight(x, z) : 0);
  // facade atlas per device class (packs.json): tablets and the low preset 256² cells (the 512² cells' mip 1), phones
  // 128² (mip 2): a quarter / a sixteenth of the memory and of the decode work at start; loaded in parallel with the
  // tile index. It is kept in compressed arrays (city_material.js blockArrays: a quarter again); desktop classes on a slow
  // line (ctx.slowLine) too start with the 256² cells and take the full atlas a few seconds into the flight (moreAtlas)
  const encoder = await textureEncoder(ctx.renderer, q0);
  const cls = q0 && q0.deviceClass, cp = (ctx.packs && ctx.packs.city) || {};
  const atlasVar = ctx.assets && (cls === 'phone' ? cp.atlasTiny || cp.atlasSmall : cls === 'tablet' || q0?.id === 'low' || (ctx.slowLine && encoder) ? cp.atlasSmall : null);
  const farUnload = FAR_UNLOAD_S[cls] || FAR_UNLOAD_S.default;
  const liveAtlas = atlasVar ? ctx.assets + atlasVar : base + 'atlas/';
  // ?mapexp=d+ (İstanbul comparison prototype): the experimental İstanbul facade / roof atlas, same layer layout
  const exp = mapExpOn(ctx.map) && MAPEXP >= 3;
  const expAtlas = exp || (mapExpOn(ctx.map) && !!V2B);   // g0–g2 use the İstanbul atlas too (shared with the v2 buildings)
  // (night windows: docs/visual/gece.md; WebGL only: the node path keeps its port of the a079b0f windows)
  cityMaterialState.nightWin = !!(ctx.nightK > 0 && NIGHTFX.city && !(ctx.renderer && ctx.renderer.isWebGPURenderer));
  cityMaterialState.litSpread = (ctx.map?.id || 'sf') === 'sf';
  const materialP = expAtlas
    ? createCityMaterial(ctx.renderer, expUrl(V2C ? 'atlas_c/' : cls === 'phone' || cls === 'tablet' ? 'atlas_small/' : 'atlas/'), q0 && q0.anisotropy, ctx.loader?.ktx2)
      .catch((e) => { console.warn('[mapexp] atlas', e); return createCityMaterial(ctx.renderer, liveAtlas, q0 && q0.anisotropy, ctx.loader?.ktx2); })
    : createCityMaterial(ctx.renderer, liveAtlas, q0 && q0.anisotropy, ctx.loader?.ktx2, encoder);
  materialP.catch(() => {});
  // ?lm=a (landmark groups in preview): city buildings inside the group's exclusion zones (data/<map>/landmarks-exclude-
  // <g>.json, not baked into the tiles yet) are sunk like the map v2 sample, so the new models are not hidden in them
  const lmZones = await loadLmZones(ctx.map);
  const index = await assetData(base + 'index.json', 'json');
  const { material, materialFar, materialFarBatch, uniforms, textures, swap } = await materialP;
  let fullAtlas = atlasVar && cls !== 'phone' && cls !== 'tablet' ? base + 'atlas/' : null;   // (still to come)
  let atlasAt = ctx.slowLine ? 6 : Infinity, atlasFails = 0;   // (seconds of flight at which update() asks for it)
  const moreAtlas = () => {
    const from = fullAtlas;
    fullAtlas = null;
    if (from) swap(from).catch((e) => {
      console.warn('[city] atlas', (e && e.message) || e);
      if (!isNetworkError(e)) return;   // (missing or broken: the small one stays)
      fullAtlas = from; atlasAt = flightT + retryDelay(++atlasFails) / 1000;
    });
  };
  if (ctx.daylight) {
    for (const m of [material, materialFar, materialFarBatch]) {
      m.color.setRGB(0.83, 0.9, 1.02);
      m.envMapIntensity = 0.88;
    }
  }
  const gltf = ctx.loader?.gltf || (await import('../core/assets.js')).createAssetLoader(ctx.renderer).gltf;

  const group = new THREE.Group();
  group.name = 'city';
  const buildings = new THREE.Group();
  buildings.name = 'city_buildings';
  buildings.matrixWorldAutoUpdate = false;   // static tiles: their matrixWorld is set once (finish), no per-frame walk
  group.add(buildings);
  const farBatch = createFarBatch();
  let shadowBatch;   // (undefined until the first casting L0 tile: shadowRoom)
  // the shadow batch's depth program (compileAsync links object materials only): a 1-triangle shadow-only batch drawn by
  // the loading screen's frames (no per-instance culling: its zero-area triangle always goes to the depth pass), removed
  // at the start (update); the real batch then finds the program in three's cache (as world-sf/index.js's pre-warm)
  let shadowPrewarm = null;
  if (createShadowBatchOk()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setIndex([0, 1, 2]);
    const b = new THREE.BatchedMesh(1, 3, 3, null);
    b.addInstance(b.addGeometry(g));
    b.perObjectFrustumCulled = false;
    b.name = 'city_shadow_prewarm';
    shadowOnly(b, ctx.renderer, shadowSideOf(material));
    group.add(b);
    shadowPrewarm = b;
    g.dispose();
  }
  // ?mapexp=g0|g1|g2 (map v2 sample): rule-set buildings in the v2 rect; the live ones there are sunk (placeSlice)
  // (only once the v2 mesh is in: tiles over the rect wait for it, and a failed download leaves the live ones standing)
  const v2 = mapExpOn(ctx.map) && !!V2B;
  let v2State = v2 ? 'pending' : 'off';   // 'pending' | 'ready' | 'failed' | 'off'
  if (v2) {
    createV2Buildings(ctx, getH, material, { shadows: opt.shadows })
      .then((m) => { if (m) group.add(m); v2State = m ? 'ready' : 'failed'; })
      .catch((e) => { v2State = 'failed'; console.warn('[mapexp] v2 buildings: the live buildings stay', e); });
  }
  const v2Sink = (x, z) => v2State === 'ready' && inV2(x, z);
  /** A building tile over the v2 rect, not placed yet, while the v2 mesh is still loading: its placement waits. */
  const v2Wait = (job) => v2State === 'pending' && job.v === 0 && job.rec.maxX > v2Rect.x0 && job.rec.minX < v2Rect.x1
    && job.rec.maxZ > v2Rect.z0 && job.rec.minZ < v2Rect.z1;

  // ---- far-tile batch ---------------------------------------------------------------------------------------------
  // The L3 tiles (2 km cells of tall blocks beyond r2, ~100 shown at once, 50–170 k vertices in all) were one draw call
  // each (27–78 per frame): they go into one BatchedMesh instead (one multi-draw; per-tile frustum culling on the CPU),
  // where WebGL has WEBGL_multi_draw (without it, and on the node path, three draws a batch's tiles one by one: no
  // gain). The batch keeps a CPU copy of its buffers (range uploads, optimize()): a fixed capacity (desktop 384 k
  // vertices + 768 k indices, 25 MB; phones / tablets half), tiles that do not fit take the plain-mesh path. ?citybatch=0 keeps every
  // far tile a mesh; ?citybatch=2 batches the L2 tiles too (≈ 0.6 M vertices more: test only).
  function createFarBatch() {
    const r = ctx.renderer, q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('citybatch') : null;
    if (q === '0' || !r || r.isWebGPURenderer || !r.extensions || !r.extensions.has('WEBGL_multi_draw') || !materialFarBatch) return null;
    const small = cls === 'phone' || cls === 'tablet';
    const V = (q === '2' ? 8 : 1) * (small ? 196608 : 393216);
    const b = new THREE.BatchedMesh(1024, V, V * 2, materialFarBatch);
    b.name = 'city_far_batch';
    b.frustumCulled = false;   // (three's bounding sphere of a batch is computed once: per-tile culling instead)
    b.perObjectFrustumCulled = true;
    b.sortObjects = false;     // (opaque, depth-tested: the tile order costs nothing; airports_props.js does the same)
    b.castShadow = false;      // (far tiles never cast, finish())
    b.receiveShadow = true;
    b.raycast = () => {};      // (obstacles are rasters: nothing picks the tile meshes)
    b.matrixAutoUpdate = false;
    return { mesh: b, minLevel: q === '2' ? 2 : 3, liveV: 0, liveI: 0, free: [], fallbacks: 0, optimizes: 0, lastRepack: -Infinity, warned: false };
  }
  // Slots of a batch (far tiles, tile shadows): each tile gets a slot reserved at its size rounded up to a size class
  // (steps of 2^¼ ≈ 19 %); an unloaded tile's slot (its instance deleted, its geometry kept) goes to a free list and a
  // later tile whose size it fits (at most 1.5× its need) takes it over (setGeometryAt uploads that range only), so a
  // batch rarely needs BatchedMesh.optimize() (which moves and re-uploads every slot after the first hole: up to ~30 MB of
  // a full shadow batch, a frame's hitch). liveV / liveI count the reserved sizes of the slots in use.
  const sizeClass = (n) => (n <= 64 ? 64 : Math.max(n, Math.ceil(2 ** (Math.ceil(4 * Math.log2(n)) / 4))));
  /** A slot for geometry `g` (nv vertices, ni indices) with an instance (hidden), or null (the batch is full). */
  function slotAdd(F, g, nv, ni) {
    const b = F.mesh;
    if (b.instanceCount >= b.maxInstanceCount) return null;
    let k = -1;
    for (let i = 0; i < F.free.length; i++) {
      const f = F.free[i];
      if (f.rv >= nv && f.ri >= ni && f.rv <= 1.5 * nv && (k < 0 || f.rv < F.free[k].rv)) k = i;
    }
    let slot;
    if (k >= 0) {
      slot = F.free[k];
      F.free.splice(k, 1);
      try { b.setGeometryAt(slot.gid, g); } catch (e) { F.free.push(slot); throw e; }   // (validated before any write)
    } else {
      const rv = sizeClass(nv), ri = ni ? sizeClass(ni) : 0;
      const fits = () => b.unusedVertexCount >= rv && b.unusedIndexCount >= ri;
      if (!fits()) repack(F, true);
      if (!fits()) return null;
      slot = { gid: b.addGeometry(g, rv, ri), rv, ri };
    }
    try { slot.iid = b.addInstance(slot.gid); } catch (e) { F.free.push(slot); throw e; }   // (the slot stays reusable)
    b.setVisibleAt(slot.iid, false);
    F.liveV += slot.rv; F.liveI += slot.ri;
    return slot;
  }
  /** A tile's slot back to the free list (its instance deleted; the geometry range stays for the next tile). */
  function slotFree(F, slot) {
    F.mesh.deleteInstance(slot.iid);
    slot.iid = -1;
    F.liveV -= slot.rv; F.liveI -= slot.ri;
    F.free.push(slot);
    repack(F, false);
  }
  /**
   * Repack (the free slots deleted, BatchedMesh.optimize()) only when that is cheap (the slots in use hold ≤ 1/8 of the
   * used span: little to move, e.g. after leaving an area) or, when a new tile finds no room (`full`), while at most half
   * the capacity is in use and a quarter is free slots, at most once every 5 s; otherwise the tile takes its plain path.
   */
  function repack(F, full) {
    const b = F.mesh, usedV = b._maxVertexCount - b.unusedVertexCount, usedI = b._maxIndexCount - b.unusedIndexCount;
    const deadV = usedV - F.liveV, deadI = usedI - F.liveI;
    if (deadV <= 0 && deadI <= 0) return;
    const now = performance.now();
    const cheap = F.liveV <= usedV / 8 && F.liveI <= usedI / 8;
    const needed = full && F.liveV <= b._maxVertexCount / 2 && F.liveI <= b._maxIndexCount / 2 &&
      (deadV > b._maxVertexCount / 4 || deadI > b._maxIndexCount / 4) && !(now - F.lastRepack < 5000);
    if (!cheap && !needed) return;
    for (const f of F.free) b.deleteGeometry(f.gid);
    F.free.length = 0;
    b.optimize();
    F.optimizes++;
    F.lastRepack = now;
  }
  // How a tile's numbers lie in memory (the same at every level of a map): noted at the first tile, whichever it is.
  let kinds = null;
  const kindsOf = (geo) => Object.entries(geo.attributes).map(([name, a]) => ({ name, type: a.array.constructor, size: a.itemSize, unit: a.normalized, half: !!a.isFloat16BufferAttribute }));
  const alike = (geo, list) => list.every((k) => { const a = geo.attributes[k.name]; return a && a.array.constructor === k.type && a.itemSize === k.size && a.normalized === k.unit && !!a.isFloat16BufferAttribute === k.half; });
  /** The far batch's buffers in the page's memory, whole and empty, before there is a far tile (uploadFarPart sends them). */
  function makeFarBuffers() {
    const F = farBatch, g = new THREE.BufferGeometry();   // (three makes the arrays with the first geometry: one empty triangle that is never shown)
    for (const { name, type, size, unit } of kinds) g.setAttribute(name, new THREE.BufferAttribute(new type(3 * size), size, unit));
    g.setIndex([0, 0, 0]);
    F.mesh.addGeometry(g);
    F.liveV = F.liveI = 3;
    F.kinds = kinds;
    const made = F.mesh.geometry;
    for (const { name, half } of kinds) if (half) made.attributes[name].isFloat16BufferAttribute = true;   // (three reads it when the buffer goes up, once)
    F.up = [...Object.values(made.attributes), made.index];
  }
  /** A finished far tile into the batch (hidden until its cell shows it); false: it stays a plain mesh. */
  function batchTile(job) {
    const { rec, mesh } = job, F = farBatch, b = F.mesh, geo = mesh.geometry;
    if (F.kinds && !alike(geo, F.kinds)) { F.fallbacks++; return false; }   // (three would copy its numbers as something else)
    const nv = geo.attributes.position.count, ni = geo.index ? geo.index.count : 0;
    let slot = null;
    try { slot = slotAdd(F, geo, nv, ni); } catch (e) {
      if (!F.warned) { F.warned = true; console.warn('[city] far tile not batched:', e && e.message); }
    }
    if (!slot) { F.fallbacks++; return false; }
    rec.bat = slot;
    mesh.updateMatrix();
    b.setMatrixAt(slot.iid, mesh.matrix);
    const first = !b.parent;   // (its buffers are made)
    if (first && geo.attributes.aLayer?.isFloat16BufferAttribute) b.geometry.attributes.aLayer.isFloat16BufferAttribute = true;   // (three copies the bytes and forgets what they are)
    if (first && !F.up) {
      if (ctx.renderer && opt.warmUpload) F.up = [...Object.values(b.geometry.attributes), b.geometry.index];   // (uploadFarPart)
      else buildings.add(b);
    }
    // the tile's own arrays are copied: released now (it never gets GPU buffers of its own)
    for (const buf of job.bufs || []) releaseArrayBuffer(buf);
    releaseGeometryArrays(geo);
    geo.dispose();
    rec.mesh = null;
    rec.shown = false;
    rec.state = 'ready';
    loadedTiles.add(rec);
    return true;
  }
  // ---- L0 shadow batch ------------------------------------------------------------------------------------------
  // The L0 tiles cast (≈ 40 shown downtown: 57 shadow draws a frame over the two cascades): their shadows come from
  // shadow-only BatchedMeshes of position + index copies instead (../core/caster-batch.js: per cascade only the walls turned
  // from the sun, of the tiles whose shadow can reach the view; a part without any is not drawn), the tiles themselves cast
  // no more. A copy of the positions and indices stays on the CPU and on the GPU, in parts of a quarter million vertices
  // (≈ 5 MB each side) added as the tiles need them, up to 3 M vertices (tablets 0.75 M). A new part's empty buffers go up
  // over two frames before its first tile (shadowRoom): as one batch they were 60 MB in the frame of the first casting
  // tile, 0.3 s. A tile that does not fit any more casts itself. WebGL with WEBGL_multi_draw only; ?cityshadowbatch=0 off.
  /** Can this session have the shadow batch at all (switch, renderer, multi-draw: not the live shadow setting)? */
  function shadowBatchPossible() {
    const r = ctx.renderer, q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cityshadowbatch') : null;
    return q !== '0' && !!r && !r.isWebGPURenderer && !!r.extensions && r.extensions.has('WEBGL_multi_draw');
  }
  function createShadowBatchOk() { return opt.shadows && shadowBatchPossible(); }
  function createShadowPart(V) {
    const b = new CasterBatch(1024, V, V * 2, ctx.renderer, shadowSideOf(material));
    b.name = 'city_shadow_batch';
    b.matrixAutoUpdate = false;
    b.visible = opt.shadows;
    const g = new THREE.BufferGeometry();   // (three allocates the arrays with the first geometry: one empty triangle)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setIndex([0, 0, 0]);
    b.addGeometry(g);
    return { mesh: b, liveV: 3, liveI: 3, free: [], fallbacks: 0, optimizes: 0, lastRepack: -Infinity, uploaded: opt.warmUpload && ctx.renderer ? 0 : 2 };
  }
  /** One buffer of a batch onto the GPU (a triangle of it in the 1x1 target). */
  function uploadBuffer(a, index) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', index ? new THREE.BufferAttribute(new Float32Array(9), 3) : a);
    if (index) g.setIndex(a);
    g.setDrawRange(0, 3);
    g.boundingSphere = new THREE.Sphere();   // (three would work it out for its draw order, from all of the buffer: 11-17 ms)
    warmDraw(new THREE.Mesh(g, material));
    if (index) g.index = null; else g.deleteAttribute('position');   // (the batch's own: not deleted with this geometry)
    g.dispose();
  }
  /** The far batch's buffers (its whole capacity, 16-25 MB) go up one a frame before it is drawn: together, in the frame of its first
   *  tile, they took 40 ms on an M4 at 4K. true: one went up now. */
  function uploadFarPart() {
    const F = farBatch, a = F && F.up && F.up.shift();
    if (!a) return false;
    uploadBuffer(a, a === F.mesh.geometry.index);
    if (!F.up.length) { F.up = null; buildings.add(F.mesh); }
    return true;
  }
  /**
   * Behind the loading screen, while the start waits for the programs (ctx.early), a step an update: the buffers of the far batch and of the first
   * shadow part, empty. Their size does not depend on what comes (18 to 22 MB, and 5). They went up with their first tile: in the first frames of
   * the flight, on top of the ground's pictures. What is not done when the flight begins goes on as before. ?cityahead=0: with the first tile.
   */
  const ahead = !!ctx.renderer && opt.warmUpload && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('cityahead') === '0');
  function sendAhead() {
    if (farBatch && kinds && !farBatch.up && !farBatch.mesh.parent) { makeFarBuffers(); return; }
    if (farBatch?.up || !opt.shadows || !shadowParts()) return;   // (processJobs sends the far batch's, one an update)
    const { parts } = shadowBatch;
    if (!parts.length) parts.push(createShadowPart(SHADOW_V));
    else if (parts[0].uploaded < 2) uploadShadowPart(parts[0]);
  }
  /** One of a new part's two big buffers onto the GPU (positions, then indices). */
  function uploadShadowPart(S) {
    const big = S.mesh.geometry;
    uploadBuffer(S.uploaded === 1 ? big.index : big.attributes.position, S.uploaded === 1);
    if (++S.uploaded === 2) buildings.add(S.mesh);
  }
  const slotFits = (F, nv, ni) => F.free.some((f) => f.rv >= nv && f.ri >= ni && f.rv <= 1.5 * nv)
    || (F.mesh.unusedVertexCount >= sizeClass(nv) && F.mesh.unusedIndexCount >= sizeClass(ni));
  const SHADOW_V = 262144;   // vertices of a part
  /** The shadow batch, or null where there can be none (asked only while shadows are on). */
  const shadowParts = () => (shadowBatch === undefined ? (shadowBatch = shadowBatchPossible() ? { parts: [], fallbacks: 0, warned: false } : null) : shadowBatch);
  /** Is there a part ready for this casting tile (or no batch to wait for)? false: a new part is on its way up, one buffer
   *  per frame; the tile waits. */
  function shadowRoom(geo) {
    if (!shadowParts() || !geo.index || !geo.attributes.position) return true;
    const { parts } = shadowBatch, nv = geo.attributes.position.count, ni = geo.index.count, last = parts[parts.length - 1];
    if (last && last.uploaded < 2) { uploadShadowPart(last); return false; }
    if (parts.some((S) => slotFits(S, nv, ni))) return true;
    const small = cls === 'phone' || cls === 'tablet', V = SHADOW_V;
    if (parts.length >= (small ? 3 : 12) || sizeClass(nv) > V - 3 || sizeClass(ni) > 2 * V - 3) return true;   // (full, a 6-min SF tour peaked at 1.9 M vertices: the tile casts itself)
    parts.push(createShadowPart(V));
    if (parts[parts.length - 1].uploaded === 2) { buildings.add(parts[parts.length - 1].mesh); return true; }
    return false;
  }
  /** A casting L0 tile's positions + indices into the shadow batch (before its arrays are freed); false: it casts itself. */
  function shadowTile(rec, mesh) {
    if (!shadowBatch) return false;
    const geo = mesh.geometry, pos = geo.attributes.position;
    if (!pos || !pos.array || !geo.index || !geo.index.array || pos.isInterleavedBufferAttribute) return false;
    const { index, pieces } = cutCasters(pos.array, geo.index.array);
    const nv = pos.count, ni = index.length;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;   // (placeSlice's: not recomputed from the batch)
    for (const S of shadowBatch.parts) {
      let slot = null;
      try { slot = slotAdd(S, g, nv, ni); } catch (e) {
        if (!shadowBatch.warned) { shadowBatch.warned = true; console.warn('[city] tile shadow not batched:', e && e.message); }
      }
      if (!slot) continue;
      slot.part = S;
      rec.sbat = slot;
      S.mesh.setMatrixAt(slot.iid, mesh.matrix);
      S.mesh.setPieces(slot.iid, slot.gid, pieces);
      return true;
    }
    shadowBatch.fallbacks++;
    return false;
  }
  /** Show / hide a tile: a batched tile by its instance's visibility, a plain one by its place in the scene graph (and its
   *  shadow-batch instance with it). */
  function showTile(t, on) {
    if (t.bat) { if (t.shown !== on) { farBatch.mesh.setVisibleAt(t.bat.iid, on); t.shown = on; } }
    else if (t.mesh) { if (on) buildings.add(t.mesh); else t.mesh.removeFromParent(); }
    if (t.sbat) t.sbat.part.mesh.setVisibleAt(t.sbat.iid, on);
  }

  // ---- tile registry ------------------------------------------------------------------------------------------
  const levels = index.levels.map((l) => ({ ...l, map: new Map() }));
  const cells = new Map();   // L2 cell key -> { i, j, bounds, l2, kids: [{ key, l1, l0: [...] }], display, want }
  const tkey = (i, j) => i + '_' + j;
  const cellOf = (i, j, lvl) => { const f = lvl === 0 ? 4 : lvl === 1 ? 2 : 1; return [Math.floor(i / f), Math.floor(j / f)]; };
  for (const L of levels) {
    for (const t of L.tiles) {
      const rec = { ...t, maxY: t.maxY + (t.ground || 0), level: L.level, dir: L.dir, placement: L.placement, state: 'none', mesh: null, lastUsed: 0 };
      L.map.set(tkey(t.i, t.j), rec);
      const [ci, cj] = cellOf(t.i, t.j, L.level);
      const ck = tkey(ci, cj);
      let c = cells.get(ck);
      if (!c) {
        c = { i: ci, j: cj, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, maxY: 0, display: null, displayKey: '' };
        cells.set(ck, c);
      }
      c.minX = Math.min(c.minX, t.minX); c.maxX = Math.max(c.maxX, t.maxX);
      c.minZ = Math.min(c.minZ, t.minZ); c.maxZ = Math.max(c.maxZ, t.maxZ); c.maxY = Math.max(c.maxY, rec.maxY);
    }
  }
  const lvlMap = (n) => (levels.find((l) => l.level === n) || { map: new Map() }).map;
  const L0 = lvlMap(0), L1 = lvlMap(1), L2 = lvlMap(2), L3 = lvlMap(3);
  // repackaged levels (packs.json city.tiles: San Francisco's Draco tiles as meshopt, tools/assets/city_meshopt.mjs)
  const packTiles = (ctx.packs && ctx.packs.city && ctx.packs.city.tiles && ctx.assets) ? ctx.packs.city.tiles : {};
  const tileUrl = (rec) => {
    const shared = ctx.map?.assetsAt?.(rec.minX, rec.minZ);
    const dir = shared ? shared + 'city/' + rec.dir : packTiles[rec.dir] ? ctx.assets + packTiles[rec.dir] : base + rec.dir;
    return `${dir}/${rec.i}_${rec.j}.glb`;
  };
  const mobileClass = !!(q0 && (q0.deviceClass === 'phone' || q0.deviceClass === 'tablet'));
  const motion = { speed: 0, vx: 0, vz: 0, fx: 0, fz: -1, s: 0, init: false, px: 0, pz: 0 };
  const pred = new THREE.Vector3();
  /** Ring scales from the smoothed speed: L0 ring × (1 − 0.5 s) (phones / tablets 1 − 0.65 s), L1 × (1 − 0.25 s). */
  const ringScale = (level) => (level === 0 ? 1 - (mobileClass ? 0.65 : 0.5) * motion.s : 1 - 0.25 * motion.s);

  function dist(cam, b) {
    const dx = Math.max(b.minX - cam.x, 0, cam.x - b.maxX);
    const dz = Math.max(b.minZ - cam.z, 0, cam.z - b.maxZ);
    const dy = Math.max(0, cam.y - (b.maxY + 150));
    return Math.hypot(dx, dz, dy);
  }

  // ---- loading ----------------------------------------------------------------------------------------------------
  const queue = [];
  let active = 0;
  const loadedTiles = new Set();

  let preloadRadius = Infinity;   // while waiting for `ready`, only tiles this close to the focus are requested
  function request(rec, prio) {
    if (rec.state !== 'none') return;
    if (prio > preloadRadius) return;
    rec.state = 'queued';
    rec.prio = prio;
    queue.push(rec);
  }
  /** Request priority in flight: distance from the predicted camera position, tiles behind the view pushed back. */
  function flightPrio(t, cam) {
    const d = dist(pred, t);
    const cx = (t.minX + t.maxX) / 2 - cam.x, cz = (t.minZ + t.maxZ) / 2 - cam.z;
    const L = Math.hypot(cx, cz);
    const behind = L < 700 ? 0 : Math.max(0, -(cx * motion.fx + cz * motion.fz) / L);
    return d * (1 + 1.5 * behind) + (t.level >= 2 ? 2000 : 0);
  }

  // Loaded GLBs go through a per-frame time-budgeted pipeline so streaming never stalls a frame:
  //   'place'  terrain placement of the vertices in slices (2k vertices per slice, budget opt.frameBudgetMs)
  //   'upload' GPU upload of the finished tile, one tile per frame, by drawing it into a 1x1 render target
  const jobs = [];
  const warm = { scene: new THREE.Scene(), target: new THREE.WebGLRenderTarget(1, 1), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  warm.scene.matrixWorldAutoUpdate = false;
  // the warm-up draw only has to upload the buffers (three.js uploads every attribute of a drawn geometry): a trivial
  // material instead of the city shader, whose render-target variant (linear output, no tone mapping) was a second
  // program per material, compiled synchronously in flight (~150 ms with a 4x slower CPU)
  warm.scene.overrideMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  /** What these objects need on the GPU goes there now. */
  function warmDraw(...list) {
    const r = ctx.renderer, prev = r.getRenderTarget(), prevAuto = r.shadowMap.autoUpdate;
    for (const o of list) { o.frustumCulled = false; warm.scene.add(o); }
    try { r.shadowMap.autoUpdate = false; r.setRenderTarget(warm.target); r.render(warm.scene, warm.camera); } finally {
      r.setRenderTarget(prev); r.shadowMap.autoUpdate = prevAuto;
      for (const o of list) warm.scene.remove(o);
    }
  }
  // the city shaders for the screen, compiled in the background before the first tile shows (not in the frame that
  // first draws a near / far tile)
  if (ctx.precompile) {
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['aFacade', 2], ['aLayer', 2], ['aTint', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n));
    const pre = new THREE.Group();
    for (const m of [material, materialFar]) { const o = new THREE.Mesh(g, m); o.receiveShadow = true; pre.add(o); }
    let preBatch = null;
    if (farBatch) {   // (the batched program: its own variant)
      preBatch = new THREE.BatchedMesh(1, 3, 3, materialFarBatch);
      preBatch.addInstance(preBatch.addGeometry(g));
      preBatch.receiveShadow = true;
      pre.add(preBatch);
    }
    ctx.precompile(pre).then(() => { g.dispose(); if (preBatch) preBatch.dispose(); });
  }

  function pump() {
    if (!queue.length || active >= opt.maxLoads) return;
    queue.sort((a, b) => a.prio - b.prio);
    while (queue.length && active < opt.maxLoads) {
      const rec = queue.shift();
      active++;
      rec.state = 'loading';
      loading.add(rec);
      const ac = typeof AbortController === 'function' ? new AbortController() : null;
      rec.abort = ac;
      // downloaded here (cancellable when the tile is no longer wanted), parsed by the shared GLTFLoader (meshopt in
      // its workers, Draco in DRACOLoader's)
      // The download and GLTFLoader's copy of its binary chunk are released as soon as the parse is done, the decoded
      // arrays once they are on the GPU (finish): streaming must not wait for a full garbage collection
      // (core/assets.js releaseArrayBuffer)
      assetData(tileUrl(rec), 'arrayBuffer', ac ? { signal: ac.signal } : undefined).then((buf) => gltf.parseAsync(buf, '').finally(() => releaseArrayBuffer(buf))).then((g) => {
        const bin = g.parser && g.parser.extensions && g.parser.extensions.KHR_binary_glTF;
        if (bin) releaseArrayBuffer(bin.body);   // (every buffer view the scene uses was copied or decoded from it)
        if (ac && ac.signal.aborted) {
          g.scene.traverse((o) => { if (o.isMesh) releaseGeometryArrays(o.geometry); });
          throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        }
        let mesh = null;
        g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
        if (!mesh) throw new Error('no mesh');
        mesh.updateWorldMatrix(true, false);
        mesh.removeFromParent();
        prepareCityGeometry(mesh.geometry, ctx.renderer?.isWebGPURenderer ? {} : undefined);   // (three's WebGPU path goes by the attribute's class, not by its mark)
        jobs.push({ rec, mesh, cx: mesh.position.x, cz: mesh.position.z, v: 0, phase: 'place', lastA: NaN, lastB: NaN, lastG: 0 });
        rec.state = 'processing';
        rec.fails = 0;
      }).catch((e) => {
        if ((e && e.name === 'AbortError') || (ac && ac.signal.aborted)) { rec.state = 'none'; aborted++; return; }   // no longer wanted
        // connection lost, no memory for it just now: asked again after a delay (select); missing: stays failed (a hole)
        const wait = retryIn(rec, e);
        rec.retryAt = wait === null ? 0 : clock + wait / 1000;   // (seconds: the city's clock)
        rec.state = 'failed';
        reportLoadFailure('city', `tile ${rec.dir}/${rec.i}_${rec.j}`, e, wait !== null);
      }).finally(() => { active--; rec.abort = null; loading.delete(rec); });
    }
  }

  /** Place a slice of vertices on the terrain; returns true when the tile is done. */
  function placeSlice(job, count) {
    const geo = job.mesh.geometry;
    const pos = geo.getAttribute('position');
    const P = pos.array, n = pos.count;
    const anc = geo.getAttribute('uv1');
    const { cx, cz } = job;
    if (job.lmZ === undefined) job.lmZ = lmZones ? zonesInTile(lmZones, P, n, cx, cz) : null;   // ?lm=: nearly always null
    const LZ = job.lmZ;
    const end = Math.min(n, job.v + count);
    if (job.rec.placement === 'anchor' && anc) {
      const A = anc.array;
      if (exp && job.v === 0 && !job.expScale && cx > peninsulaBox.x0 - 600 && cx < peninsulaBox.x1 + 600 && cz > peninsulaBox.z0 - 600 && cz < peninsulaBox.z1 + 600) {
        // ?mapexp=d: historic peninsula buildings to 2–4 storeys (per building = per ground anchor); facade v follows
        const top = new Map();
        for (let v = 0; v < n; v++) { const k = A[v * 2] * 65536 + A[v * 2 + 1]; const y = P[v * 3 + 1]; if (!(top.get(k) >= y)) top.set(k, y); }
        const sc = new Map();
        let lowered = 0;
        for (let v = 0; v < n; v++) {
          const k = A[v * 2] * 65536 + A[v * 2 + 1];
          if (sc.has(k)) continue;
          const s = peninsulaScale(A[v * 2] + cx, A[v * 2 + 1] + cz, top.get(k)) ?? 1;
          sc.set(k, s);
          if (s < 1) lowered++;
        }
        job.expScale = sc;
        job.expFacade = geo.getAttribute('aFacade');
        job.expNormal = geo.getAttribute('normal');   // facade v only on walls (roof cells keep their plan-based UV)
        if (lowered) console.info(`[mapexp] tile ${job.rec.i}_${job.rec.j}: ${lowered} buildings lowered`);
      }
      const ES = job.expScale, FA = job.expFacade && job.expFacade.array, FS = job.expFacade && job.expFacade.itemSize;
      const NA = job.expNormal && job.expNormal.array, NS = job.expNormal && job.expNormal.itemSize, NN = job.expNormal && job.expNormal.normalized ? 127 : 1;
      for (let v = job.v; v < end; v++) {
        const a = A[v * 2], b = A[v * 2 + 1];
        let g = job.lastG;
        if (a !== job.lastA || b !== job.lastB) {
          g = getH(a + cx, b + cz); job.lastA = a; job.lastB = b; job.lastG = g;
          if (LZ) job.lastSink = inLmZones(LZ, a + cx, b + cz);
        }
        let y = P[v * 3 + 1];
        if (v2Sink(a + cx, b + cz)) { P[v * 3 + 1] = g - 40; continue; }   // map v2 sample: replaced
        if (LZ && job.lastSink) { P[v * 3 + 1] = g - 40; continue; }   // ?lm=<g>: replaced by a preview landmark
        if (ES && y >= 0.05) {
          const s = ES.get(a * 65536 + b);
          if (s < 1) { y *= s; if (FA && (!NA || Math.abs(NA[v * NS + 1] / NN) < 0.5)) FA[v * FS + 1] *= s; }
        }
        if (y < 0.05) {
          const gv = getH(P[v * 3] + cx, P[v * 3 + 2] + cz);
          P[v * 3 + 1] = (gv < g ? gv : g) - 1.5;
        } else {
          P[v * 3 + 1] = y + g;
        }
      }
    } else {
      for (let v = job.v; v < end; v++) {
        const g = getH(P[v * 3] + cx, P[v * 3 + 2] + cz);
        let y = P[v * 3 + 1];
        if (exp) y = peninsulaCap(P[v * 3] + cx, P[v * 3 + 2] + cz, y);   // ?mapexp=d: far blocks on the peninsula
        if (v2Sink(P[v * 3] + cx, P[v * 3 + 2] + cz)) y = 0;   // map v2 sample: far blocks in the rect flattened
        if (LZ && inLmZones(LZ, P[v * 3] + cx, P[v * 3 + 2] + cz)) y = 0;   // ?lm=<g>: far blocks in the zones flattened
        P[v * 3 + 1] = y < 0.05 ? g - 2.0 : y + g;
      }
    }
    job.v = end;
    if (end < n) return false;
    if (anc) { job.bufs = [anc.array.buffer]; geo.deleteAttribute('uv1'); }
    pos.needsUpdate = true;
    return true;
  }

  function finish(job) {
    const { rec, mesh } = job;
    if (!kinds && mesh.geometry.index) kinds = kindsOf(mesh.geometry);
    if (farBatch && rec.level >= farBatch.minLevel && batchTile(job)) return;
    mesh.material = rec.level === 0 ? material : materialFar;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.castShadow = rec.level === 0 && opt.shadows && !shadowTile(rec, mesh);
    mesh.matrixWorld.copy(mesh.matrix);
    mesh.name = `city_L${rec.level}_${rec.i}_${rec.j}`;
    // static tiles: free the JS copies of the vertex/index arrays once they are on the GPU (hundreds of MB otherwise),
    // and give their memory back when the last one is uploaded (the tile's buffers belong to it alone)
    const geo = mesh.geometry;
    const parts = new Set([...Object.values(geo.attributes), geo.index].filter(Boolean));
    const bufs = new Set(job.bufs || []);
    for (const a of parts) if (a.array) bufs.add(a.array.buffer);
    let pending = parts.size;
    const uploaded = function () { freeArray.call(this); if (--pending === 0) for (const b of bufs) releaseArrayBuffer(b); };
    for (const a of parts) a.onUpload(uploaded);
    // GPU upload now (1x1 target, frustum culling off) instead of in the frame where the LOD swap reveals the tile
    if (ctx.renderer && opt.warmUpload) {
      warmDraw(mesh);
      mesh.frustumCulled = true;
    }
    // node path: a draw uploads only the attributes its material reads (WebGLRenderer: all of them), so every part goes
    // up here and the tile's buffers are freed now, not at its first real draw (core/node-backend.js)
    if (ctx.renderer && ctx.renderer.uploadGeometry) ctx.renderer.uploadGeometry(geo);
    mesh.visible = true;   // (added to the scene graph when its cell displays it)
    rec.mesh = mesh;
    rec.state = 'ready';
    loadedTiles.add(rec);
  }

  // A tile is placed on the terrain as loaded when its placement starts, and never again (its CPU arrays are freed after
  // upload). Where the terrain pack has full-depth heights for the tile's area that are still on their way (the
  // pinned cells stream after the start), the tile waits for them (terrain.pinsPending also moves them up the queue).
  const waitsForPins = (job) => job.v === 0 && terrain && terrain.pinsPending && terrain.pinsPending(job.rec.minX, job.rec.minZ, job.rec.maxX, job.rec.maxZ);
  /** Asks once for the heights that the ground under the tile still lacks (no pictures); true until they are there or cannot be had. */
  function waitsForGround(job) {
    if (job.ground === undefined) {
      const root = terrain && terrain.pinHeights && terrain.nodes && terrain.nodes.root, levels = new Map();
      if (root) for (const n of groundToLoad(root, job.rec, GROUND_OFF[job.rec.level] ?? GROUND_OFF[3])) {
        if (!levels.has(n.L)) levels.set(n.L, []);
        levels.get(n.L).push({ x0: n.x0, x1: n.x0 + n.size, z0: n.z0, z1: n.z0 + n.size });
      }
      job.ground = levels.size > 0;
      const there = () => { job.ground = false; };
      if (job.ground) Promise.all([...levels].map(([L, areas]) => terrain.pinHeights(areas, L))).then(there, there);
    }
    return job.ground;
  }
  function processJobs(budgetMs, maxUploads = opt.uploadsPerFrame) {
    if (uploadFarPart()) return;
    const t0 = performance.now();
    let uploads = 0, k = 0;
    while (k < jobs.length && performance.now() - t0 < budgetMs) {
      const job = jobs[k];
      if (job.rec.state !== 'processing') { jobs.splice(k, 1); continue; }
      if (job.phase === 'place') {
        if (waitsForPins(job) || waitsForGround(job) || v2Wait(job)) { k++; continue; }
        if (placeSlice(job, 512)) job.phase = 'bounds';   // (a slice of 2048 took 4-9 ms on a fast Mac: past the budget)
        continue;
      }
      if (job.phase === 'bounds') {
        const g = job.mesh.geometry;
        job.bounds ??= boundsInSlices(g.attributes.position.array);
        if (job.bounds.next(16384)) { g.boundingBox = job.bounds.box; g.boundingSphere = job.bounds.sphere; job.bounds = null; job.phase = 'upload'; }
        continue;
      }
      if (uploads >= maxUploads) { k++; continue; }
      if (job.rec.level === 0 && opt.shadows && !shadowRoom(job.mesh.geometry)) return;   // (a buffer of the shadow batch went up in this frame instead)
      finish(jobs.splice(k, 1)[0]);
      uploads++;
    }
  }

  function unload(rec) {
    if (rec.abort) rec.abort.abort();
    if (rec.state === 'processing') {
      const k = jobs.findIndex((j) => j.rec === rec);
      if (k >= 0) {
        const j = jobs[k];
        releaseGeometryArrays(j.mesh.geometry);
        for (const b of j.bufs || []) releaseArrayBuffer(b);
        j.mesh.geometry.dispose();
        jobs.splice(k, 1);
      }
    }
    if (rec.mesh) {
      rec.mesh.removeFromParent();
      rec.mesh.geometry.dispose();
      rec.mesh = null;
    }
    if (rec.sbat) { slotFree(rec.sbat.part, rec.sbat); rec.sbat = null; }
    if (rec.bat) { slotFree(farBatch, rec.bat); rec.bat = null; rec.shown = false; }
    rec.state = 'none';
    loadedTiles.delete(rec);
  }

  // ---- LOD selection per 2 km cell ------------------------------------------------------------------------------
  const camPos = new THREE.Vector3(), camFwd = new THREE.Vector3();
  let clock = 0, lastSelect = -1, aborted = 0;
  const loading = new Set();   // tiles being downloaded / parsed
  const lastCam = new THREE.Vector3(1e9, 0, 0);

  const distant = { key: 'none', tiles: [] };
  function wanted(c, cam, distance = dist(cam, c)) {
    const d = distance / opt.lodScale;
    if (d > opt.rMax) return distant;
    if (d > opt.r2 && L3.size) {
      const t = L3.get(tkey(c.i, c.j));
      return { key: 'L3', tiles: t ? [t] : [] };
    }
    if (d > opt.r1 * ringScale(1)) {
      const t = L2.get(tkey(c.i, c.j));
      return { key: 'L2', tiles: t ? [t] : [] };
    }
    const tiles = [];
    let key = 'S';
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const i1 = c.i * 2 + a, j1 = c.j * 2 + b;
      const t1 = L1.get(tkey(i1, j1));
      const bb = t1 || { minX: i1 * 1000, maxX: i1 * 1000 + 1000, minZ: j1 * 1000, maxZ: j1 * 1000 + 1000, maxY: 50 };
      if (dist(cam, bb) / opt.lodScale > opt.r0 * ringScale(0)) {
        key += '1';
        if (t1) tiles.push(t1);
      } else {
        key += '0';
        for (let s = 0; s < 4; s++) {
          const t0 = L0.get(tkey(i1 * 2 + (s & 1), j1 * 2 + (s >> 1)));
          if (t0) tiles.push(t0);
        }
      }
    }
    return { key, tiles };
  }

  const onScreen = (t) => t.state === 'ready';
  function select(cam, flying = false) {
    const now = clock;
    if (flying) pred.set(cam.x + motion.vx * LOOKAHEAD, cam.y, cam.z + motion.vz * LOOKAHEAD);
    for (const c of cells.values()) {
      const d = dist(cam, c);
      const w = wanted(c, cam, d);
      let allReady = true;
      for (const t of w.tiles) {
        t.lastUsed = now;
        // asked for again: the cell was shown with the hole, so it is composed once more when the tile is there (the same
        // tiles are the same key: without this it was loaded and never drawn, until the level of detail changed)
        if (t.state === 'failed' && t.retryAt && now >= t.retryAt) { t.state = 'none'; t.retryAt = 0; c.displayKey = ''; }
        // (lost, and asked for again soon: what the cell shows stays, a level coarser or finer, instead of a hole for as long as the connection is away)
        if (t.state === 'failed' && t.retryAt && c.display && c.display.some(onScreen)) allReady = false;
        if (t.state !== 'ready' && t.state !== 'failed') {
          allReady = false;
          if (t.state === 'processing' || t.state === 'loading') continue;
          request(t, flying ? flightPrio(t, cam) : dist(cam, t) + (t.level >= 2 ? 2000 : 0));
        }
      }
      if (allReady && w.key !== c.displayKey) {
        // only displayed tiles are in the scene graph (three.js walks every child each frame)
        if (c.display) for (const t of c.display) showTile(t, false);
        c.display = w.tiles;
        c.displayKey = w.key;
        for (const t of c.display) showTile(t, true);
      }
      if (c.display) for (const t of c.display) t.lastUsed = now;
      c.dist = d;
    }
    // evict tiles unused for a while (the small far tiles after a longer time)
    for (const rec of loadedTiles) {
      if (now - rec.lastUsed > (rec.level < 2 ? opt.unloadAfter : farUnload)) unload(rec);
    }
    // drop queued requests that are no longer wanted, cancel such downloads (at speed: tiles already passed)
    for (let k = queue.length - 1; k >= 0; k--) {
      if (now - queue[k].lastUsed > 2) { queue[k].state = 'none'; queue.splice(k, 1); }
    }
    if (flying) for (const rec of loading) if (now - rec.lastUsed > 1.5 && rec.abort) rec.abort.abort();
  }

  // ---- obstacles, trees -----------------------------------------------------------------------------------------
  // obstacle rasters kept (LRU, ~140 KB of heap each): phones 48 (a 7 × 7 km neighbourhood), tablets 80, others 160
  const obstacles = createCityObstacles({ base, assetsAt: ctx.map?.assetsAt, index: index.obstacles, terrain, maxTiles: cls === 'phone' ? 48 : cls === 'tablet' ? 80 : 160,
    // ?mapexp=d: the lowered peninsula buildings collide at their drawn height (the scale placeSlice applies per anchor)
    adjust: exp ? (x, z, h) => { const s = peninsulaScale(x, z, h); return s == null ? h : h * s; } : null });
  let trees = null, lastQuality = null;
  // tree models load with the start (with packs: the far LODs, 0.9 MB) so the loading screen's shader pre-warm
  // compiles their programs (WebKit has no parallel compile: linking them in flight froze iPads for 0.3-4 s ~10 s
  // into every flight); the tree tiles stream after the start (treesStarted)
  const loadTrees = async () => {
    if (!index.trees) return;
    for (let fails = 1; ; fails++) {
      try {
        const t = await createCityTrees({ ...ctx, base, getH, indexUrl: base + index.trees });
        const q = lastQuality || q0;
        if (q) t.setQuality(q);
        if (started && ctx.precompile) await ctx.precompile(t.object);   // arrived after the start: compile first
        if (lastQuality && lastQuality !== q) t.setQuality(lastQuality);   // (changed while it waited)
        trees = t;
        group.add(t.object);
        return;
      } catch (e) {
        if (!isNetworkError(e)) { console.warn('[city] trees unavailable:', e.message); return; }
        reportLoadFailure('city', 'trees', e);   // connection lost: try again later
        await new Promise((r) => setTimeout(r, retryDelay(fails)));
      }
    }
  };
  // On a slow line the tree models (0.9 MB) come after the start: no tree stands before its tiles stream in anyway. Only
  // where shaders compile beside the page (the reason they are loaded here at all)
  const treesLater = !!ctx.slowLine && !!ctx.renderer?.extensions?.has?.('KHR_parallel_shader_compile');
  const treesP = treesLater ? null : loadTrees();

  // ---- initial load around the focus --------------------------------------------------------------------------------
  // `ready` = the obstacle grid around the spawn + the building tiles of the cells within opt.readyRadius at the LOD a
  // camera near the spawn would show. Everything else (farther tiles, finer LODs, trees) streams after the start.
  const focusCam = new THREE.Vector3(focus.x, getH(focus.x, focus.z) + 150, focus.z);
  preloadRadius = opt.readyRadius;
  select(focusCam);
  const ready = (async () => {
    const need = () => {
      let pendingCount = 0;
      for (const c of cells.values()) {
        if (dist(focusCam, c) > opt.readyRadius) continue;
        const w = wanted(c, focusCam);
        for (const t of w.tiles) if (t.state !== 'ready' && t.state !== 'failed' && dist(focusCam, t) <= opt.readyRadius) pendingCount++;
      }
      return pendingCount;
    };
    const t0 = performance.now();
    const obst = obstacles.preload(focus.x, focus.z, 1200);
    while (need() > 0 && performance.now() - t0 < 45000) {
      pump();
      processJobs(25, 64);
      await new Promise((r) => setTimeout(r, 30));
      clock += 0.03;
      select(focusCam);
    }
    await obst;
    // the warm-up material's programs for the 1x1 target (a first tile upload in flight would link them: 150-200 ms on a fast Mac
    // at 4K). three makes one for meshes with normals (tiles, the far batch) and one without (the shadow batch's parts), but asks for
    // the right one only when a batch follows a mesh or the reverse: the first kind twice, or it may keep what a part has left behind
    if (ctx.renderer && opt.warmUpload) {
      const made = [];
      for (const names of [['position', 'normal'], ['position'], ['position', 'normal']]) {
        const g = new THREE.BufferGeometry();
        for (const n of names) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(9), 3));
        made.push(new THREE.Mesh(g, material));
        if (farBatch || createShadowBatchOk()) { const b = new THREE.BatchedMesh(1, 3, 3, material); b.addInstance(b.addGeometry(g)); made.push(b); }
      }
      try { warmDraw(...made); } catch { /* at the first tile */ }
      for (const m of made) { if (m.isBatchedMesh) m.dispose(); else m.geometry.dispose(); }
    }
    // the facade atlas uploads here, behind the loading screen, one array texture per task (at the first draw the
    // three uploads came in one frame: 111 MB of texImage3D, 160 ms on a phone)
    if (ctx.renderer) for (const t of textures) { try { ctx.renderer.initTexture(t); } catch { /* at first use */ } await new Promise((r) => setTimeout(r, 0)); }
    if (treesP) await Promise.race([treesP, new Promise((r) => setTimeout(r, 10000))]);   // (slow link: start without, compile on arrival)
    // the rest (farther tiles, tree tiles) starts after the first playable frame, so it doesn't compete with the other
    // layers / the aircraft for bandwidth before it
  })();
  let started = false, flying = false;   // (streaming beyond the start's surroundings; the first playable frame has been shown)
  // mobile hook (docs/errors/audit.md #1): on phones / tablets the post-ready burst is staggered — tile uploads at most
  // one per two frames and no trees for the first STAGGER_S seconds of flight (iOS kills the page for memory otherwise)
  const STAGGER_S = 10;
  const mobile = !!(q0 && (q0.deviceClass === 'phone' || q0.deviceClass === 'tablet'));
  let flightT = 0, frameN = 0, treesStarted = false, uploadCredit = 0; const share = streamShare();

  return {
    object: group,
    ready,
    material,
    materialFar,
    uniforms,
    get stats() {
      let tris = 0, visible = 0;
      let batched = 0;
      for (const r of loadedTiles) {
        if (r.bat) batched++;
        if ((r.mesh && r.mesh.parent === buildings) || r.shown) { visible++; tris += r.tris; }
      }
      const fb = farBatch && { tiles: batched, vertices: farBatch.liveV, indices: farBatch.liveI, capacity: farBatch.mesh._maxVertexCount, indexCapacity: farBatch.mesh._maxIndexCount, fallbacks: farBatch.fallbacks, optimizes: farBatch.optimizes, freeSlots: farBatch.free.length };
      const sum = (f) => shadowBatch.parts.reduce((a, S) => a + f(S), 0);
      const sb = shadowBatch && { parts: shadowBatch.parts.length, vertices: sum((S) => S.liveV), indices: sum((S) => S.liveI), capacity: sum((S) => S.mesh._maxVertexCount), fallbacks: shadowBatch.fallbacks, optimizes: sum((S) => S.optimizes), freeSlots: sum((S) => S.free.length), freeVertices: sum((S) => S.free.reduce((a, f) => a + f.rv, 0)) };
      return { loaded: loadedTiles.size, visible, tris, farBatch: fb, shadowBatch: sb, queued: queue.length, active, placing: jobs.length, aborted, speed: Math.round(motion.speed), ringS: +motion.s.toFixed(2), trees: trees ? trees.stats : null };
    },
    /** Dense or tall (statistics, src/core/place-kind.js). */
    builtUp(x, z) { const t = L1.get(tkey(Math.floor(x / 1000), Math.floor(z / 1000))); return !!t && builtUp(t); },
    setNight(v) { uniforms.uCityNight.value = v; },
    /** LOD distance multiplier (e.g. 0.8 on very high resolutions / low-end GPUs, 1.3 for screenshots). */
    setLodScale(s) { opt.lodScale = Math.max(0.3, s); lastSelect = -1; },
    /** CONTRACTS-SF §8 (live): cityLodScale, cityShadows, treeDensity, treeDistance, anisotropy. */
    setQuality(q) {
      if (!q) return;
      lastQuality = q;
      if (q.cityLodScale != null) this.setLodScale(q.cityLodScale);
      if (q.cityUnloadAfter != null) opt.unloadAfter = q.cityUnloadAfter;   // robustness (GPU budget)
      if (q.cityShadows != null) {
        opt.shadows = !!q.cityShadows;
        for (const r of loadedTiles) if (r.mesh) r.mesh.castShadow = r.level === 0 && opt.shadows && !r.sbat;
        if (shadowBatch) for (const S of shadowBatch.parts) S.mesh.visible = opt.shadows;   // (tiles loaded while shadows were off cast themselves)
      }
      if (q.anisotropy != null) setAnisotropy(ctx.renderer, textures, q.anisotropy);
      if (q.id !== 'low' && !ctx.slowLine) moreAtlas();   // (a slow line: update())
      if (trees) trees.setQuality(q);
    },
    update(dt, camera) {
      const playable = ctx.playable !== false;   // (world index.js: after the first playable frame)
      if (!started && (playable || ctx.early)) { started = true; preloadRadius = Infinity; }
      if (!flying && playable) {
        flying = true;
        if (treesLater) loadTrees();
        if (shadowPrewarm) { shadowPrewarm.removeFromParent(); shadowPrewarm.dispose(); shadowPrewarm = null; }   // (geometry only: the material and its programs stay)
      }
      if (flying) { flightT += dt; frameN++; }
      else if (ahead && ctx.early) sendAhead();
      if (fullAtlas && flightT > atlasAt && (lastQuality || q0)?.id !== 'low') moreAtlas();
      if (!treesStarted && started && (!mobile || flightT >= STAGGER_S)) treesStarted = true;
      clock += dt;
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(camFwd);
      const fl = Math.hypot(camFwd.x, camFwd.z);
      if (fl > 1e-3) { motion.fx = camFwd.x / fl; motion.fz = camFwd.z / fl; }
      if (!motion.init || dt <= 0) { motion.init = true; motion.px = camPos.x; motion.pz = camPos.z; }
      else {
        // ground velocity of the camera, smoothed over ~1.5 s (a camera cut / reset is one frame: capped)
        const vx = (camPos.x - motion.px) / dt, vz = (camPos.z - motion.pz) / dt;
        motion.px = camPos.x; motion.pz = camPos.z;
        const sp = Math.hypot(vx, vz);
        if (sp < 1200) {
          const a = Math.min(1, dt / 1.5);
          motion.vx += (vx - motion.vx) * a; motion.vz += (vz - motion.vz) * a;
          motion.speed = Math.hypot(motion.vx, motion.vz);
          const s = Math.min(1, Math.max(0, (motion.speed - SPEED_LO) / (SPEED_HI - SPEED_LO)));
          motion.s = s * s * (3 - 2 * s);
        }
      }
      const moved = camPos.distanceToSquared(lastCam) > 15 * 15;
      if (moved || clock - lastSelect > 0.5) {
        select(camPos, started);
        lastSelect = clock;
        lastCam.copy(camPos);
      }
      pump();
      // budgets per second, not per update: a frame cap (phones draw 30 fps) must not halve the streaming throughput. By the usual frame, not by
      // the last one: a long frame would make the next one long too.
      const rate = share(dt);
      uploadCredit = Math.min(4, uploadCredit + (mobile && flightT < STAGGER_S ? 0.5 : opt.uploadsPerFrame) * rate);
      const ups = Math.floor(uploadCredit);
      uploadCredit -= ups;
      processJobs(opt.frameBudgetMs * rate, ups);
      if (trees && treesStarted) trees.update(dt, camera);
    },
    // buildings only: trees are not obstacles for physics/GPWS (a helicopter must not land on treetops)
    heightAt(x, z) { return obstacles.heightAt(x, z); },
    hitTest(x, y, z, r) { return obstacles.hitTest(x, y, z, r); },
    query: obstacles.query,   // (sim worker's world mirror)
  };
}
