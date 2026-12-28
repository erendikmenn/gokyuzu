// W2 city: instanced trees (street trees, parks, forests, back yards, scrub) — 9 Blender species, 2 LODs each.
// Tree tiles (2 km, assets/sf/city/trees/<i>_<j>.bin) stream around the camera; each tile is binned into 250 m cells
// with precomputed instance matrices per species, so rebuilding the global per-species InstancedMeshes (LOD0 near,
// LOD1 far) is mostly bulk copies. Trees sit on ctx.terrain. heightAt/hitTest here are available for tools but the
// city layer does not report trees as obstacles (helicopters must be able to land next to / GPWS ignores canopy).
// Models: with ctx.packs.city.trees (tools/assets/packs.mjs) the far LODs of all species come in one file (each texture
// once: 1.4 instead of 6.6 MB) and the near LODs in a second one, loaded when a tree first comes within the near range
// (phones / tablets) or a few seconds later (other classes); until then near trees draw with the far LOD. Without
// packs, the per-species files as before. Instance buffers grow with what is drawn (they were sized for 40 000 trees
// per species and LOD: 56 MB at high, 23 MB on a phone drawing a few hundred trees).
import * as THREE from 'three';
import { textureEncoder, compressModel } from '../core/gpu-bc.js';
import { nearFirst } from '../core/gpu-device.js';
import { setAnisotropy } from './city_material.js';
import { streamShare } from './terrain-batch.js';
import { assetData, withRetry, reportLoadFailure, retryIn, AssetLoadError } from '../core/assets.js';

const SKIP_EMPTY = typeof location === 'undefined' || new URLSearchParams(location.search).get('treeempty') !== '1';
function hasInstances() { return this.count > 0; }

const CELL = 250;
const DEF = { r0: 260, r1: 1900, rShrub: 650, tileRadius: 2300, maxPerSpecies: 40000, maxNearPerSpecies: 4000, frameBudgetMs: 2 };

/** The runtime changes every tree material gets (also used for the shader pre-warm stand-ins, world index.js). */
export function prepareTreeMaterial(mat, geo) {
  mat.vertexColors = !!geo.getAttribute('color');
  if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.depthWrite ||= nearFirst(); mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; }   // (the file calls the leaf cards see-through: without their depth, whatever is drawn later paints over them)
  return mat;
}

/** Does a tile's file (16 bytes, then 12 a tree) hold every tree it promises? */
export const wholeTreeTile = (buf) => buf.byteLength >= 16 && buf.byteLength >= 16 + 12 * new DataView(buf).getUint32(12, true);

export async function createCityTrees(ctx) {
  const opt = { ...DEF, ...(ctx.treeOptions || {}) };
  const qual = { density: 1, dist: 1, shadows: true };
  if (ctx.quality) {
    const q = ctx.quality;
    if (q.treeDensity != null) qual.density = Math.max(0, Math.min(1, q.treeDensity));
    if (q.treeDistance != null) qual.dist = Math.max(0.2, q.treeDistance);
    if (q.cityShadows != null) qual.shadows = !!q.cityShadows;
  }
  if (ctx.quality && ctx.quality.treeDensity != null && !(ctx.treeOptions || {}).maxPerSpecies) {
    // instance buffer capacity follows the preset (low 0.3 -> 16k per species); raising it live just caps the count
    opt.maxPerSpecies = Math.round(opt.maxPerSpecies * Math.min(1, Math.max(0.4, ctx.quality.treeDensity * (ctx.quality.treeDistance || 1) * 1.3)));
    opt.maxNearPerSpecies = Math.round(opt.maxNearPerSpecies * Math.min(1, Math.max(0.5, ctx.quality.treeDensity * 1.5)));
  }
  const { base, getH, treeTiles } = ctx;
  let closed = false, streamVersion = -1;
  const meta = await assetData(ctx.indexUrl, 'json');
  const species = meta.species;
  const refH = meta.refHeight;
  const gltf = ctx.loader?.gltf || (await import('../core/assets.js')).createAssetLoader(ctx.renderer).gltf;
  const loadGLB = (url) => (ctx.loader && ctx.loader.loadGLTF ? ctx.loader.loadGLTF(url, { cache: false }) : withRetry(() => gltf.loadAsync(url), url));
  const group = new THREE.Group();
  // A streamed world owns its own GLTFs (loadGLTF with cache:false).
  // Release late near models too if a different flight has already begun.
  function releaseStream(root) {
    const owned = new Set();
    root.traverse((o) => {
      if (o.isInstancedMesh) owned.add(o);
      if (o.geometry) owned.add(o.geometry);
      if (o.material) {
        owned.add(o.material);
        for (const t of Object.values(o.material)) if (t?.isTexture) owned.add(t);
      }
    });
    root.removeFromParent();
    for (const value of owned) value.dispose();
  }
  group.name = 'city_trees';
  // The trees stand relative to the group, and the group near the camera: 1,300 km from the map's origin (Türkiye) a 32-bit
  // matrix has steps of 12 cm, and whole trees would jump against the picture. Within 32 km of the origin it stays there.
  const origin = group.position, RASTER = 65536;

  // ---- species models ---------------------------------------------------------------------------------------------
  // models[s][lod] = InstancedMesh parts (one per material) sharing one instance matrix / colour buffer (inst[s][lod])
  const models = species.map(() => [[], []]);
  const inst = species.map(() => [null, null]);
  const INITIAL_CAP = 256;
  const newInst = (cap) => {
    const m = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16), c = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.setUsage(THREE.DynamicDrawUsage); c.setUsage(THREE.DynamicDrawUsage);
    return { m, c, cap };
  };
  /** Room for `need` instances of (s, lod), doubling up to the preset's cap; false when the cap is reached. */
  function ensure(s, l, need) {
    const sh = inst[s][l];
    if (!sh || need <= sh.cap) return !!sh;
    const max = l === 0 ? opt.maxNearPerSpecies : opt.maxPerSpecies;
    if (sh.cap >= max) return false;
    const n = newInst(Math.min(max, Math.max(need, sh.cap * 2)));
    n.m.array.set(sh.m.array); n.c.array.set(sh.c.array);   // instances written earlier in this rebuild
    // a new buffer object (three.js never grows a GL buffer in place); dispose() frees the old one
    for (const im of models[s][l]) { im.dispose(); im.instanceMatrix = n.m; im.instanceColor = n.c; }
    inst[s][l] = n;
    return true;
  }
  const texByName = new Map();   // far-pack textures by name (the near pack binds them: material extras packShared)
  /** InstancedMeshes for the parts of one species' LOD node; registered for drawing now or (staging) by the caller. */
  function addLod(s, l, node, staging = null) {
    const sp = species[s];
    const parts = [];
    node?.traverse((o) => { if (o.isMesh) parts.push(o); });
    if (!parts.length) return null;
    const sh = newInst(INITIAL_CAP);
    const meshes = parts.map((p) => {
      p.updateWorldMatrix(true, false);
      const geo = p.geometry.clone().applyMatrix4(p.matrixWorld);
      const mat = p.material;
      const share = mat.userData && mat.userData.packShared;
      if (share) {
        for (const [slot, name] of Object.entries(share)) { const t = texByName.get(name); if (t && mat[slot] !== t) { mat[slot] = t; mat.needsUpdate = true; } }
      }
      for (const k of ['map', 'normalMap']) if (mat[k] && mat[k].name && !texByName.has(mat[k].name)) texByName.set(mat[k].name, mat[k]);
      prepareTreeMaterial(mat, geo);
      const im = new THREE.InstancedMesh(geo, mat, 0);
      im.instanceMatrix = sh.m;
      im.instanceColor = sh.c;
      im.count = 0;
      // no frustum test (the instances cover the whole view), but a set with no instances is skipped by the view and
      // shadow passes: every species × LOD × part is always in the scene, and the empty ones (all LOD0 parts beyond
      // the near ring: 24 view + 48 shadow draw calls per frame over downtown) were drawn with 0 instances. Kept visible,
      // so the shader pre-warm still compiles them. ?treeempty=1 draws them again (A/B).
      if (SKIP_EMPTY) { im.frustumCulled = true; im.intersectsFrustum = hasInstances; } else im.frustumCulled = false;
      im.castShadow = l === 0 && qual.shadows;
      im.receiveShadow = true;
      im.name = `tree_${sp}_lod${l}`;
      (staging || group).add(im);
      return im;
    });
    const reg = () => { inst[s][l] = sh; models[s][l] = meshes; };
    if (!staging) reg();
    return reg;
  }
  const lodNodes = (scene, l) => {
    const out = new Map();
    scene.traverse((o) => { const m = /^(.*)_lod(\d)$/.exec(o.name); if (m && Number(m[2]) === l && (o.isMesh || o.isGroup || o.isObject3D)) out.set(m[1], o); });
    return out;
  };
  const pack = ctx.packs && ctx.packs.city && ctx.packs.city.trees && ctx.assets ? ctx.packs.city.trees : null;
  let nearState = pack ? 'none' : 'loaded';   // near LOD models: 'none' | 'loading' | 'loaded' | 'failed'
  let nearWanted = false;
  const encoder = await textureEncoder(ctx.renderer, ctx.quality);   // (the leaves in blocks: 1.3 instead of 5.3 MB a picture)
  if (pack) {
    const g = await loadGLB(ctx.assets + pack.lod1);
    if (encoder) await compressModel(ctx.renderer, encoder, g.scene, ctx.playable);
    const nodes = lodNodes(g.scene, 1);
    species.forEach((sp, s) => addLod(s, 1, nodes.get(sp)));
  } else {
    await Promise.all(species.map(async (sp, s) => {
      const url = `${base}trees/${sp}.glb`;
      const g = await withRetry(() => gltf.loadAsync(url), url);
      for (let l = 0; l < 2; l++) addLod(s, l, lodNodes(g.scene, l).get(sp));
    }));
  }
  const nearTries = {}; let nearAt = 0;   // (core/assets.js retryIn)
  function loadNear() {
    if (nearState !== 'none' || performance.now() < nearAt) return;
    nearState = 'loading';
    const staging = new THREE.Group();
    const regs = [];
    loadGLB(ctx.assets + pack.lod0).then(async (g) => {
      if (encoder) await compressModel(ctx.renderer, encoder, g.scene, ctx.playable);
      const nodes = lodNodes(g.scene, 0);
      species.forEach((sp, s) => { const r = addLod(s, 0, nodes.get(sp), staging); if (r) regs.push(r); });
      return ctx.precompile ? ctx.precompile(staging) : null;   // shaders compiled before the meshes join the scene
    }).then(() => {
      if (closed) { releaseStream(staging); return; }
      for (const im of [...staging.children]) group.add(im);
      for (const r of regs) r();   // (near trees keep drawing with the far LOD until here)
      nearState = 'loaded';
      dirty = true;
    }).catch((e) => {
      if (closed) { releaseStream(staging); return; }
      const wait = retryIn(nearTries, e);
      nearState = wait === null ? 'failed' : 'none';   // (asked for again by update, not before nearAt)
      nearAt = performance.now() + (wait || 0);
      reportLoadFailure('city', 'near tree models', e, wait !== null);
    });
  }
  const eagerNear = !(ctx.quality && (ctx.quality.deviceClass === 'phone' || ctx.quality.deviceClass === 'tablet'));
  let nearTimer = 3;   // desktop classes: the near models 3 s after the far ones, whether or not a tree is close

  // ---- tiles ------------------------------------------------------------------------------------------------------
  const tiles = new Map();
  // tree clearing zones (clear-zones.js, set by the landmark layer): no tree inside them; tiles loaded before a zone
  // arrived (or that a moved zone left) are dropped and stream in again filtered
  const clr = ctx.treeClear || null;   // (subscribed at the end, once everything it touches exists)
  const avail = new Map(meta.tiles.map((t) => [`${t.i}_${t.j}`, t]));
  const size = meta.size;
  const nS = species.length;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let loading = 0;

  // Tile processing (terrain lookup + instance matrices for up to ~150k trees) runs as a generator, advanced in
  // update() under a per-frame time budget, so a forest tile never freezes a frame.
  const jobs = [];

  const fails = new Map();   // tile key -> { fails, broken }: tiles that failed and are asked for again (retryIn)
  // thinned tiles (packs.json city.treesLow): a density of 0.3 / 0.5 downloads only the trees it draws (-70 / -50 %)
  // (only packs made from this trees.json: same tile and tree counts; a rebuilt city not packed yet uses the full tiles)
  const sig = { tiles: meta.tiles.length, trees: meta.tiles.reduce((a, t) => a + (t.n || 0), 0) };
  const lowPacks = ((ctx.packs && ctx.packs.city && ctx.packs.city.treesLow) || [])
    .filter((p) => p && p.dir && p.density > 0 && p.density < 1 && p.tiles === sig.tiles && p.trees === sig.trees).sort((a, b) => a.density - b.density);
  function tileSource(key) {
    const p = ctx.assets ? lowPacks.find((e) => e.density >= qual.density - 1e-6) : null;
    const t = avail.get(key);
    const shared = ctx.map?.assetsAt?.(t.i * meta.size, t.j * meta.size);
    return p ? { url: `${shared || ctx.assets}${p.dir}/${key}.bin`, d: p.density }
      : { url: `${shared ? shared + 'city/' : base}trees/${key}.bin`, d: 1 };
  }
  async function loadTile(key) {
    const t = { state: 'loading', cells: [], key, lastUsed: performance.now() };
    tiles.set(key, t);
    loading++;
    try {
      const src = tileSource(key);
      t.fileD = src.d;
      const buf = await assetData(src.url, 'arrayBuffer');
      if (!wholeTreeTile(buf)) throw new AssetLoadError(src.url);   // (cut off on the way: asked for again, like a lost connection)
      t.state = 'processing';
      if (fails.has(key)) fails.get(key).fails = 0;
      jobs.push({ t, it: processTile(t, buf) });
    } catch (e) {
      t.state = 'failed';
      const rec = fails.get(key) || {}, wait = retryIn(rec, e);
      if (wait === null) { avail.delete(key); fails.delete(key); }   // missing tile: never asked again
      else { t.retryAt = performance.now() + wait; fails.set(key, rec); }
      reportLoadFailure('city', `tree tile ${key}`, e, wait !== null);
    } finally {
      loading--;
    }
  }

  function* processTile(t, buf) {
    const dv = new DataView(buf);
    const n = dv.getUint32(12, true);
    const ti = dv.getInt32(4, true), tj = dv.getInt32(8, true);
    const x0 = ti * size, z0 = tj * size;
    const src = t.source;
    const nc = Math.ceil(size / CELL);
    const bins = new Map();
    // (the clearing zones of this tile: asked of every zone of the map, 8,000 trees took 12 ms on a laptop; looked up again after every stop)
    const zonesHere = () => (clr && clr.zones.length ? clr.within(x0 - 1, x0 + size + 1, z0 - 1, z0 + size + 1) : []);
    let zones = zonesHere();
    for (let k = 0; k < n; k++) {
      const o = 16 + k * 12;
      let x = dv.getFloat32(o, true), z = dv.getFloat32(o + 4, true);
      if (src) {
        // Dynamic TRE1 pages carry local east/south metres. Bin them in
        // world space after applying the same chart frame as their streets.
        if ((k & 255) === 255) yield;
        const u = x, v = z;
        x = src.x + src.a * u + src.k * v;
        z = src.z + src.b * u + src.d * v;
        if (treeTiles.excluded(x, z)) continue;
      }
      if (zones.length && clr.contains(x, z, zones)) continue;   // a landmark's tree clearing zone
      const s = dv.getUint8(o + 8), h = dv.getUint8(o + 9) / 4, r = dv.getUint8(o + 10), c = dv.getUint8(o + 11);
      const ci = src ? Math.floor(x / CELL) : Math.min(nc - 1, Math.max(0, Math.floor((x - x0) / CELL)));
      const cj = src ? Math.floor(z / CELL) : Math.min(nc - 1, Math.max(0, Math.floor((z - z0) / CELL)));
      const bk = src ? ci + '_' + cj : ci * nc + cj;
      let b = bins.get(bk);
      if (!b) { b = { x: x0 + (ci + 0.5) * CELL, z: z0 + (cj + 0.5) * CELL, list: [] }; bins.set(bk, b); }
      b.list.push(x, z, s, h, r, c);
      if ((k & 8191) === 8191) { yield; zones = zonesHere(); }
    }
    // the density was raised while a thinned file was on its way: asked for again, now the file that has those trees
    if (qual.density > (t.fileD || 1) + 1e-6) {
      t.state = 'evicted';
      if (tiles.get(t.key) === t) tiles.delete(t.key);
      streamTimer = 1;
      return;
    }
    t.density = qual.density;
    const frac = Math.min(1, qual.density / (t.fileD || 1));   // (a thinned file already holds its density's subset)
    for (const b0 of bins.values()) {
      // order the bin by a per-tree random rank (rotation byte) so treeDensity keeps the first n of every species;
      // only that subset is kept in memory (raising the density later reloads the tiles)
      const cnt0 = b0.list.length / 6;
      const cnt = frac >= 1 ? cnt0 : Math.max(1, Math.round(cnt0 * frac));
      const ord = new Uint32Array(cnt0).map((_, k) => k).sort((a, c) => b0.list[a * 6 + 4] - b0.list[c * 6 + 4]);
      const b = { x: b0.x, z: b0.z, list: new Float32Array(cnt * 6) };
      for (let k = 0; k < cnt; k++) for (let m = 0; m < 6; m++) b.list[k * 6 + m] = b0.list[ord[k] * 6 + m];
      const counts = new Uint32Array(nS);
      for (let k = 0; k < cnt; k++) counts[b.list[k * 6 + 2]]++;
      const mats = Array.from(counts, (c) => new Float32Array(c * 16));
      const cols = Array.from(counts, (c) => new Float32Array(c * 3));
      const pts = Array.from(counts, (c) => new Float32Array(c * 4));   // x, y, z, top
      const fill = new Uint32Array(nS), ox = origin.x, oz = origin.z;
      let yMin = Infinity, yMax = -Infinity;
      for (let k = 0; k < cnt; k++) {
        const x = b.list[k * 6], z = b.list[k * 6 + 1], s = b.list[k * 6 + 2], h = b.list[k * 6 + 3], r = b.list[k * 6 + 4], c = b.list[k * 6 + 5];
        const y = getH(x, z) - 0.15;
        const sc = h / refH[species[s]];
        pos.set(x - ox, y, z - oz);
        q.setFromAxisAngle(up, r / 255 * Math.PI * 2);
        const wobble = 0.9 + 0.2 * ((r * 7) % 13) / 13;
        scl.set(sc * wobble, sc, sc * (2 - wobble));
        m4.compose(pos, q, scl);
        const f = fill[s]++;
        m4.toArray(mats[s], f * 16);
        const v = 0.78 + 0.34 * (c / 255);
        col.setRGB(v * (0.94 + 0.12 * ((c * 5) % 17) / 17), v, v * (0.9 + 0.1 * ((c * 3) % 11) / 11));
        col.toArray(cols[s], f * 3);
        pts[s][f * 4] = x; pts[s][f * 4 + 1] = y; pts[s][f * 4 + 2] = z; pts[s][f * 4 + 3] = y + h;
        if (y < yMin) yMin = y;
        if (y + h > yMax) yMax = y + h;
        if ((k & 2047) === 2047) yield;
      }
      t.cells.push({ x: b.x, z: b.z, ox, oz, yMin, yMax, counts, mats, cols, pts, lvl: levelOf(b.x, b.z), sphere: new THREE.Sphere(new THREE.Vector3(b.x, (yMin + yMax) / 2, b.z), Math.hypot(CELL * 0.71, (yMax - yMin) / 2 + 5)) });
      yield;
    }
    t.state = 'ready';
    dirty = true;
  }

  // Trees are placed on the terrain loaded when their tile is processed; the terrain keeps refining around the camera
  // (a hillside's shrubs placed on a coarse level float or sink by metres, and where they end up depended on streaming
  // order). Cells near the camera whose terrain got finer are placed again, a few per frame.
  const levelOf = (x, z) => {
    if (!ctx.terrain || !ctx.terrain.levelAt) return 99;
    const h = CELL / 2 - 1;
    return Math.min(ctx.terrain.levelAt(x, z), ctx.terrain.levelAt(x - h, z - h), ctx.terrain.levelAt(x + h, z - h), ctx.terrain.levelAt(x - h, z + h), ctx.terrain.levelAt(x + h, z + h));
  };
  function* resnapCell(c) {
    let yMin = Infinity, yMax = -Infinity;
    for (let s = 0; s < nS; s++) {
      const P = c.pts[s], M = c.mats[s], n = P.length / 4;
      for (let k = 0; k < n; k++) {
        const y = getH(P[k * 4], P[k * 4 + 2]) - 0.15, h = P[k * 4 + 3] - P[k * 4 + 1];
        P[k * 4 + 1] = y; P[k * 4 + 3] = y + h; M[k * 16 + 13] = y;
        if (y < yMin) yMin = y;
        if (y + h > yMax) yMax = y + h;
        if ((k & 1023) === 1023) yield;
      }
    }
    if (yMin <= yMax) { c.yMin = yMin; c.yMax = yMax; c.sphere.center.y = (yMin + yMax) / 2; c.sphere.radius = Math.hypot(CELL * 0.71, (yMax - yMin) / 2 + 5); }
    dirty = true;
  }
  /** A cell's matrices from the origin they were made for to the group's. */
  function moveCell(c) {
    for (let s = 0; s < nS; s++) {
      const P = c.pts[s], M = c.mats[s];
      for (let k = 0; k < P.length / 4; k++) { M[k * 16 + 12] = P[k * 4] - origin.x; M[k * 16 + 14] = P[k * 4 + 2] - origin.z; }
    }
    c.ox = origin.x; c.oz = origin.z;
  }
  let resnapTimer = 0;
  function queueResnaps(cx, cz, R) {
    for (const t of tiles.values()) {
      if (t.state !== 'ready') continue;
      for (const c of t.cells) {
        if (c.resnap || Math.abs(c.x - cx) > R || Math.abs(c.z - cz) > R) continue;
        const l = levelOf(c.x, c.z);
        if (l > c.lvl) { c.lvl = l; c.resnap = true; jobs.push({ t, it: resnapCell(c), cell: c }); }
      }
    }
  }

  function processJobs(budgetMs) {
    const t0 = performance.now();
    while (jobs.length && performance.now() - t0 < budgetMs) {
      const j = jobs[0];
      if ((j.cell ? j.t.state !== 'ready' : j.t.state !== 'processing') || j.it.next().done) { if (j.cell) j.cell.resnap = false; jobs.shift(); }
    }
  }

  // ---- per-frame instance rebuild ---------------------------------------------------------------------------------
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  const camPos = new THREE.Vector3(), lastPos = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const share = streamShare();
  let dirty = true, timer = 0, streamTimer = 1, instances = 0;
  const counts0 = new Uint32Array(nS), counts1 = new Uint32Array(nS);

  function rebuild(camera) {
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv, camera.coordinateSystem, camera.reversedDepth);   // (?depth=rz: reversed z)
    counts0.fill(0); counts1.fill(0);
    const cx = camPos.x, cy = camPos.y, cz = camPos.z;
    origin.set(Math.round(cx / RASTER) * RASTER, 0, Math.round(cz / RASTER) * RASTER);
    const R0 = opt.r0 * qual.dist, R1 = opt.r1 * qual.dist, RS = opt.rShrub * qual.dist;
    const r0sq = R0 * R0;
    for (const t of tiles.values()) {
      if (t.state !== 'ready') continue;
      for (const c of t.cells) {
        const dx = Math.max(0, Math.abs(c.x - cx) - CELL / 2), dz = Math.max(0, Math.abs(c.z - cz) - CELL / 2);
        const dy = Math.max(0, cy - c.yMax, c.yMin - cy);
        const d = Math.hypot(dx, dz, dy);
        if (d > R1) continue;
        if (!frustum.intersectsSphere(c.sphere)) continue;
        t.lastUsed = performance.now();
        if (c.ox !== origin.x || c.oz !== origin.z) moveCell(c);
        for (let s = 0; s < nS; s++) {
          let rel = t.density ? Math.min(1, qual.density / t.density) : 1;
          if (treeTiles && d > R1 * 0.44) {
            // The forest below remains in the imagery. Thin the sorted
            // instance subset smoothly into it, not in a hard line at R1.
            const p = (d / R1 - 0.44) / 0.56;
            rel *= 1 - p * p * (3 - 2 * p);
          }
          const n = rel >= 1 ? c.counts[s] : Math.floor(c.counts[s] * rel + 0.5);
          if (!n) continue;
          const shrub = species[s] === 'shrub';
          if (shrub && d > RS) continue;
          if (d > R0) {
            // whole cell at LOD1: bulk copy (the first n instances = density subset)
            const k = counts1[s];
            if (k + n > opt.maxPerSpecies || !ensure(s, 1, k + n)) continue;
            const sh = inst[s][1];
            sh.m.array.set(c.mats[s].subarray(0, n * 16), k * 16);
            if (treeTiles?.tintFar) treeTiles.tintFar(sh.c.array, k * 3, c.cols[s], c.pts[s], n, cx, cy, cz, R1);
            else sh.c.array.set(c.cols[s].subarray(0, n * 3), k * 3);
            counts1[s] = k + n;
          } else {
            nearWanted = true;
            const nearOk = models[s][0].length > 0;   // near models not loaded (yet): these trees draw with LOD1
            const P = c.pts[s];
            for (let i = 0; i < n; i++) {
              const ex = P[i * 4] - cx, ey = P[i * 4 + 1] - cy, ez = P[i * 4 + 2] - cz;
              const nearRoom = !treeTiles || counts0[s] < opt.maxNearPerSpecies;
              const lod = nearOk && nearRoom && ex * ex + ey * ey + ez * ez < r0sq ? 0 : 1;
              const cap = lod === 0 ? opt.maxNearPerSpecies : opt.maxPerSpecies;
              const cnt = lod === 0 ? counts0 : counts1;
              if (cnt[s] >= cap || !ensure(s, lod, cnt[s] + 1)) continue;
              const sh = inst[s][lod];
              sh.m.array.set(c.mats[s].subarray(i * 16, i * 16 + 16), cnt[s] * 16);
              sh.c.array.set(c.cols[s].subarray(i * 3, i * 3 + 3), cnt[s] * 3);
              cnt[s]++;
            }
          }
        }
      }
    }
    instances = 0;
    for (let s = 0; s < nS; s++) {
      for (const [lod, cnt] of [[0, counts0[s]], [1, counts1[s]]]) {
        for (const m of models[s][lod]) {
          m.count = cnt;
          if (cnt && m.instanceMatrix === inst[s][lod].m) {
            m.instanceMatrix.clearUpdateRanges();
            m.instanceMatrix.addUpdateRange(0, cnt * 16);
            m.instanceMatrix.needsUpdate = true;
            m.instanceColor.clearUpdateRanges();
            m.instanceColor.addUpdateRange(0, cnt * 3);
            m.instanceColor.needsUpdate = true;
          }
        }
        instances += cnt;
      }
    }
  }

  function stream(x, z) {
    const R = opt.tileRadius * Math.max(qual.dist, 0.4);
    if (treeTiles) {
      streamVersion = treeTiles.version;
      const wanted = treeTiles.nearby(x, z, R);
      for (const [key, t] of tiles) {
        if (t.source === wanted.get(key)) continue;
        t.state = 'evicted'; tiles.delete(key); dirty = true;
      }
      for (const [key, source] of wanted) {
        if (tiles.has(key) || !wholeTreeTile(source.buffer)) continue;
        const t = { state: 'processing', cells: [], key, source };
        tiles.set(key, t);
        jobs.push({ t, it: processTile(t, source.buffer) });
      }
      return;
    }
    for (let i = Math.floor((x - R) / size); i <= Math.floor((x + R) / size); i++)
      for (let j = Math.floor((z - R) / size); j <= Math.floor((z + R) / size); j++) {
        const key = `${i}_${j}`;
        const old = tiles.get(key);
        if (old && old.state === 'failed' && performance.now() >= old.retryAt) tiles.delete(key);   // retry a failed download
        if (!avail.has(key) || tiles.has(key)) continue;
        const dx = Math.max(0, i * size - x, x - (i + 1) * size), dz = Math.max(0, j * size - z, z - (j + 1) * size);
        if (Math.hypot(dx, dz) > R) continue;
        if (loading < 3) loadTile(key);
      }
    // evict far tiles
    for (const [key, t] of tiles) {
      if (t.state !== 'ready' && t.state !== 'processing') continue;
      const [i, j] = key.split('_').map(Number);
      const dx = Math.max(0, i * size - x, x - (i + 1) * size), dz = Math.max(0, j * size - z, z - (j + 1) * size);
      if (Math.hypot(dx, dz) > R * 1.6) { t.state = 'evicted'; tiles.delete(key); dirty = true; }
    }
  }

  // (tiles stream from the first update(): the city starts them after the first playable frame)

  function treeTopAt(x, z, rad) {
    let best = -Infinity;
    const i = Math.floor(x / size), j = Math.floor(z / size);
    const t = tiles.get(`${i}_${j}`);
    if (!t || t.state !== 'ready') return best;
    for (const c of t.cells) {
      if (Math.abs(c.x - x) > CELL / 2 + 15 || Math.abs(c.z - z) > CELL / 2 + 15) continue;
      for (let s = 0; s < nS; s++) {
        const P = c.pts[s], n = c.counts[s];
        const cr = species[s] === 'shrub' ? 1.5 : (species[s].startsWith('palm') ? 2.5 : 4.5);
        for (let k = 0; k < n; k++) {
          const dx = P[k * 4] - x, dz = P[k * 4 + 2] - z;
          const rr = cr * (P[k * 4 + 3] - P[k * 4 + 1]) / refH[species[s]] + rad;
          if (dx * dx + dz * dz < rr * rr && P[k * 4 + 3] > best) best = P[k * 4 + 3];
        }
      }
    }
    return best;
  }

  if (clr) clr.subscribe((changed) => {
    for (const [key, t] of tiles) {
      const [i, j] = key.split('_').map(Number);
      // (a tile still loading is filtered with the current zones when it is processed; a failed one keeps its retry wait)
      if (t.state !== 'ready' && t.state !== 'processing') continue;
      if (clr.overlaps(i * size, (i + 1) * size, j * size, (j + 1) * size, changed)) { t.state = 'evicted'; tiles.delete(key); }
    }
    streamTimer = 1;
    dirty = true;
  });

  return {
    object: group,
    ready: Promise.resolve(),
    disposeStream() {
      if (!treeTiles || closed) return;
      closed = true; jobs.length = 0; tiles.clear(); releaseStream(group);
    },
    get stats() {
      let capMB = 0;
      for (const row of inst) for (const sh of row) if (sh) capMB += sh.cap * 76 / 1048576;
      return { tiles: tiles.size, instances, near: nearState, instMB: +capMB.toFixed(1) };
    },
    update(dt, camera) {
      timer += dt;
      streamTimer += dt;
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(camDir);
      if (streamTimer > 0.4 || (treeTiles && treeTiles.version !== streamVersion)) { stream(camPos.x, camPos.z); streamTimer = 0; }
      processJobs(opt.frameBudgetMs * share(dt));   // (per second, not per update: frame caps; by the usual frame, as the city)
      if ((resnapTimer += dt) > 0.5) { resnapTimer = 0; queueResnaps(camPos.x, camPos.z, opt.r1 * qual.dist + CELL); }
      if (nearState === 'none' && (nearWanted || (eagerNear && (nearTimer -= dt) <= 0))) loadNear();
      const moved = camPos.distanceToSquared(lastPos) > 12 * 12 || camDir.dot(lastDir) < 0.995;
      if ((moved && timer > 0.12) || (dirty && timer > 0.25) || timer > 1.0) {
        rebuild(camera);
        lastPos.copy(camPos);
        lastDir.copy(camDir);
        dirty = false;
        timer = 0;
      }
    },
    /** CONTRACTS-SF §8: treeDensity (fraction drawn), treeDistance (multiplier), cityShadows, anisotropy. */
    setQuality(q) {
      if (!q) return;
      if (q.treeDensity != null) {
        qual.density = Math.max(0, Math.min(1, q.treeDensity));
        // tiles hold only the subset they were built with: reload those that are now too sparse
        for (const [key, t] of tiles) if (t.density != null && t.density < qual.density) { t.state = 'evicted'; tiles.delete(key); }
        streamTimer = 1;
      }
      if (q.treeDistance != null) qual.dist = Math.max(0.2, q.treeDistance);
      if (q.cityShadows != null) qual.shadows = !!q.cityShadows;
      for (const sp of models) for (const m of sp[0]) m.castShadow = qual.shadows;
      if (q.anisotropy != null) {
        const packed = new Set();   // (pictures that exist only on the card: marked for an upload they would come back empty, i.e. black)
        for (const sp of models) for (const lod of sp) for (const m of lod) {
          const map = m.material.map;
          if (!map || map.anisotropy === q.anisotropy) continue;
          if (map.isCompressedTexture && !map.source.dataReady) packed.add(map);
          else { map.anisotropy = q.anisotropy; map.needsUpdate = true; }
        }
        if (packed.size) setAnisotropy(ctx.renderer, packed, q.anisotropy);
      }
      dirty = true;
    },
    heightAt(x, z) { return treeTopAt(x, z, 0); },
    hitTest(x, y, z, r) {
      const top = treeTopAt(x, z, r);
      return top > y - r * 0.5 ? 'ağaç' : null;
    },
  };
}
