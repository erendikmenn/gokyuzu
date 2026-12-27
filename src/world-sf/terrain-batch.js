// Terrain tiles as instanced draws (perf2, WebGL only; ?terrainbatch=0 keeps one mesh per tile).
// Every tile has the same topology (64x64 quads + skirts, the shared index), so one InstancedMesh over a shared grid
// draws all of them: a tile's vertex data sits in a slot of two geometry atlases (texelFetch in the vertex shader),
// its per-tile values (origin, spacing, skirt, morph, imagery transform, layer) in instance attributes, and its imagery
// in a layer of a 512² texture array. Arrays come in chunks of up to CHUNK layers (allocated when needed); one draw per
// chunk. Layer 0 of every chunk is transparent (a tile without imagery, like the per-tile meshes' empty texture).
// The imagery tile is uploaded as before (2D texture, mips generated on the GPU), then its 10 levels are copied into
// the layer (same texels) and the 2D texture is released. A tile that finds no slot or layer keeps its mesh.
// With a block encoder (src/core/gpu-bc.js) the arrays are BC7 or ASTC: 43 instead of 171 MB per 128 layers. A
// tile's 2D texture is then written as blocks at once and released (encodeImagery); the blocks go into the layer when the
// tile is built, a frame or two later (addImagery with the job).
import * as THREE from 'three';
import { compressedTexture, FAMILIES, glFormat } from '../core/gpu-bc.js';
import { GROUND_ORDER } from './environment-atmosphere.js';

const Q = 64, NV = 65, PERIM = 4 * Q, VERT_COUNT = NV * NV + PERIM;
const ROW = 31;                    // geometry slots per atlas row (31 x 65 = 2015 texels)
const IMG = 512, LEVELS = 10;      // imagery tiles: 512², 10 mip levels
const CHUNK = 128;                 // texture array layers per chunk (incl. the empty layer 0): 128 x 1.4 MB
const FEW = 4;                     // fewer half grids than this in a chunk are drawn with its full ones (6,400 triangles more each)
const STREAM_TILES = 16;           // usable layers, plus one empty layer per texture

/** Where a built tile goes (terrain.js buildNode): 'batch' (a geometry slot), 'mesh-layer' (a mesh sampling its
 *  imagery source's texture array layer: no free slot) or 'mesh' (its imagery source kept a 2D texture, or no batch).
 *  A tile never waits for a slot: the build queue keeps moving when the atlas is full. */
export function tilePlacement(batch, src) {
  if (!batch || (src && src.tex)) return 'mesh';
  if (batch.slotsFree() > 0) return 'batch';
  return src && src.bimgOwn ? 'mesh-layer' : 'mesh';
}

/** Every second row and column of the shared tile grid (skirt included), same diagonals: as dense as the parent's grid over
 *  the same ground, for tiles that need no finer one (halfGridEnough): 2,304 triangles instead of 8,704. */
export function halfGridIndex(perim) {
  const idx = [], at = (i, j) => j * NV + i, N2 = NV * NV;
  for (let j = 0; j < Q; j += 2) for (let i = 0; i < Q; i += 2) { const a = at(i, j), b = at(i + 2, j), c = at(i, j + 2), d = at(i + 2, j + 2); idx.push(a, c, d, a, d, b); }
  for (let k = 0; k < PERIM; k += 2) { const m = (k + 2) % PERIM; idx.push(perim[k], perim[m], N2 + k, perim[m], N2 + m, N2 + k); }
  return new THREE.BufferAttribute(new Uint16Array(idx), 1);
}

/** Is every vertex of a built tile on one level, its parent's surface under it and its baked sunlight alike (open sea, a
 *  lake)? Then the half grid draws the very same picture. pos: xyz per vertex, py: parent surface, sv: sunlight or null. */
export function flatTile(pos, py, sv, eps = 0.02) {
  const y = pos[1], s = sv ? sv[0] : 0;
  for (let k = 0; k < NV * NV; k++) if (Math.abs(pos[k * 3 + 1] - y) > eps || Math.abs(py[k] - y) > eps || (sv && Math.abs(sv[k] - s) > 2)) return false;
  return true;
}

/** Is the every-second-vertex grid enough for a tile? flat: always. Else only on the coarse presets (geo ≥ 2: low, phones),
 *  where the parent's error at this distance (px) stays under two thirds of what the preset allows: such a tile was split
 *  for its imagery (or because its neighbour was), not for its shape. was: drawn that way last frame (no flicker). */
export function halfGridEnough({ flat, geo, parentPx, limitPx, was }) {
  return flat || (geo >= 2 && parentPx <= limitPx * (was ? 0.74 : 0.67));
}

/** How far the every-second-vertex grid of a tile lies from the tile's own surface (m): the worst vertex, the one that 99 of
 *  100 stay under, and the highest it stands above dry ground. pos: xyz per vertex, y in metres; dry(k): is vertex k on land? */
const EB = 64, bins = new Uint16Array(EB), errs = new Float32Array(NV * NV);
export function halfGridError(pos, dry = () => true) {
  const y = (i, j) => pos[(j * NV + i) * 3 + 1];
  let max = 0, over = 0;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
    const a = i & 1, b = j & 1;   // (an odd vertex lies in the middle of an edge of the half grid, or of its diagonal)
    const e = a || b ? (y(i - a, j - b) + y(i + a, j + b)) / 2 - y(i, j) : 0;
    if (e > over && dry(j * NV + i)) over = e;
    if ((errs[j * NV + i] = Math.abs(e)) > max) max = errs[j * NV + i];
  }
  if (!(max > 0)) return { max: 0, most: 0, over: 0 };
  bins.fill(0);
  for (let k = 0; k < NV * NV; k++) bins[Math.min(EB - 1, Math.floor(errs[k] / max * EB))]++;
  let k = EB - 1, left = NV * NV * 0.01;
  while (k > 0 && (left -= bins[k]) >= 0) k--;
  return { max, most: (k + 1) / EB * max, over };
}

/** May a tile be drawn with the half grid of its own surface, because nobody can see the difference? err: halfGridError; pxPerM:
 *  pixels per metre at distance d (m); px: pixels its worst vertex may be off, 99 of 100 half of that; past 8 km up to half as
 *  much again (haze). sink: what the tile is lowered by (fieldHalfSink); skirt: its depth (m), it closes the seam to a full
 *  grid. was: drawn that way last frame. */
export function halfGridUnseen({ err, pxPerM, d = 0, px, sink = 0, skirt = Infinity, was }) {
  const k = pxPerM / (px * (1 + 0.5 * Math.min(1, Math.max(0, (d - 8000) / 12000))) * (was ? 1.1 : 1));
  return (err.max + sink) * k <= 1 && (err.most + sink) * k <= 0.5 && err.max + sink <= skirt;
}
/** A field's pavement lies a few centimetres above its ground: the half grid must not stand above the full one there, so it is
 *  drawn lower by what it would (m). Not where that is much (the sea in the tile sinks too): Infinity, no half grid. */
export const fieldHalfSink = (over) => (over <= 0.015 ? 0 : over <= 0.35 ? over : Infinity);

/** One frame of a batched tile's blend. A tile that needs its own shape rises from its parent's surface; one that does not
 *  (n.bcoarse: halfGridEnough) sinks back to it and is drawn with the half grid once it lies on it, where both grids are
 *  the same surface: neither change shows. n.bfine: the half grid of its own surface will do (halfGridUnseen): the vertices
 *  between first fold onto that surface (n.bfold 0 → 1, in the vertex shader), then the grid changes. appeared: not drawn last frame; refined: its parent was drawn then. */
export function blendTile(n, { appeared, refined, step }) {
  const m = n.uMorph, sink = n.bcoarse && !n.bflat && !n.bfine;
  if (appeared && (refined || sink)) m.value = 0;
  m.value = sink ? Math.max(0, m.value - step) : Math.min(1, m.value + step);
  const fold = n.bfine && !n.bflat ? 1 : 0;
  n.bfold = appeared ? fold : fold ? Math.min(1, (n.bfold || 0) + step) : Math.max(0, (n.bfold || 0) - step);
  n.bhalf = n.bflat || n.bfold === 1 || (sink && m.value === 0);
}

/** What a frame may load, in shares of a 60 Hz one (1 to 3): by the usual time between two updates, about half a second of memory, and not by the
 *  last one alone (after one long frame three times the tiles went up in the next, which made that one long too). It is never more than the
 *  longest of the last eighth to quarter of a second asks for: the slow frames of a pause or a briefing are forgotten when they are over. */
export function streamShare() {
  let usual = 1 / 60, now = usual, before = usual, t = 0;
  return (dt) => {
    if (!(dt > 0)) dt = 0;
    const d = Math.min(dt, 0.05); now = Math.max(now, d);
    usual = Math.min(usual + (d - usual) * Math.min(1, dt * 2), Math.max(now, before));
    if ((t += dt) >= 0.125) { before = now; now = t = 0; }
    return Math.min(3, Math.max(1, usual * 60));
  };
}

/** Is the batch possible on this renderer? (WebGL 2 only; the node path keeps its per-tile meshes.) */
export function terrainBatchSupported(renderer) {
  return !!renderer && !renderer.isWebGPURenderer && !!renderer.capabilities && renderer.capabilities.isWebGL2 !== false && typeof renderer.copyTextureToTexture === 'function';
}

/**
 * @param {object} o
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {number[]} o.perim        perimeter vertex indices (terrain.js perimeter())
 * @param {THREE.BufferAttribute} o.index  the shared tile index
 * @param {number} o.maxTiles       geometry slots (resident tiles)
 * @param {number} [o.maxSlots]     cap on the slots (test switch ?terrainslots=, terrain.js)
 * @param {() => number} o.maxLayers  imagery budget (qual.maxTex)
 * @param {() => boolean} [o.smallAllocations] limit newly allocated arrays during flight
 * @param {object} [o.encoder]      block encoder (src/core/gpu-bc.js blockEncoder, already tested: ok)
 * @param {function} [o.writeShelter] optional alpine curvature mask from the bordered grid
 * @param {() => number} o.aniso
 * @param {(uniforms: object, batch: object) => THREE.Material} o.makeMaterial
 * @param {THREE.Object3D} o.parent
 */
export function createTerrainBatch({ renderer, perim, index, maxTiles, maxSlots = Infinity, maxLayers, aniso, makeMaterial, parent, smallAllocations, encoder = null, writeShelter = null }) {
  // ---- shared grid: (i, j, skirt) per vertex, the same vertex order as terrain.js buildNode ----
  const ij = new Float32Array(VERT_COUNT * 3);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) { const k = j * NV + i; ij[k * 3] = i; ij[k * 3 + 1] = j; }
  for (let k = 0; k < PERIM; k++) {
    const p = perim[k], o = NV * NV + k;
    ij[o * 3] = p % NV; ij[o * 3 + 1] = Math.floor(p / NV); ij[o * 3 + 2] = 1;
  }
  const ijAttr = new THREE.BufferAttribute(ij, 3);   // (not bytes: Direct3D 11 compiles the shader anew for those at the first draw, city_material.js asHalves)
  // placeholder normals: three shades a Standard material without a normal attribute flat (FLAT_SHADED); the shader
  // takes the normal from the atlas (terrain-material.js NORMAL_B), so this attribute is never read
  const nAttr = new THREE.BufferAttribute(new Int8Array(VERT_COUNT * 3), 3, true);

  const halfIndex = halfGridIndex(perim);

  // ---- geometry atlases ----
  // slots: the resident-tile budget is a soft limit too (evicted every 8 frames): a tenth more + 32, at most 961
  // (fixed for the session: terrain.js evict() keeps the resident tiles below it after a live quality change)
  const maxRows = Math.floor(((renderer.capabilities && renderer.capabilities.maxTextureSize) || 4096) / NV);
  const slots = Math.max(1, Math.min(Math.round(Math.max(1, maxTiles) * 1.1) + 32, ROW * maxRows, maxSlots));
  const rows = Math.ceil(slots / ROW);
  const atlas = (format, type, filter) => {
    const t = new THREE.DataTexture(null, ROW * NV, rows * NV, format, type);
    t.minFilter = t.magFilter = filter;
    t.generateMipmaps = false;
    t.flipY = false;
    t.unpackAlignment = 4;
    t.source.dataReady = false;   // storage only: slots are written with copyTextureToTexture
    t.needsUpdate = true;
    return t;
  };
  const geoH = atlas(THREE.RGFormat, THREE.FloatType, THREE.NearestFilter);
  const geoN = atlas(THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);   // (the half grids read it per pixel: terrain-material.js LIGHT_B)
  const tmpH = new THREE.DataTexture(new Float32Array(NV * NV * 2), NV, NV, THREE.RGFormat, THREE.FloatType);
  const tmpN = new THREE.DataTexture(new Uint8Array(NV * NV * 4), NV, NV, THREE.RGBAFormat, THREE.UnsignedByteType);
  const geoS = writeShelter ? atlas(THREE.RedFormat, THREE.UnsignedByteType, THREE.LinearFilter) : null;
  const tmpS = geoS && new THREE.DataTexture(new Uint8Array(NV * NV), NV, NV, THREE.RedFormat);
  if (geoS) geoS.unpackAlignment = 1;   // 65 bytes per row
  const freeSlots = [];
  for (let s = slots - 1; s >= 0; s--) freeSlots.push(s);
  const slotPos = new THREE.Vector2();

  // ---- imagery chunks ----
  const chunks = [];   // { tex, size, free[], owners: Map(layer -> img), retired, mat, sets: [full, half] of { mesh, attrs, tiles[] } }
  let layersUsed = 0;
  const dst3 = new THREE.Vector3();

  const bc = encoder && encoder.ok ? encoder : null;
  /** Layer 0 of a compressed array: clear black blocks. */
  function clearLayer(tex) {
    renderer.initTexture(tex);
    const gl = renderer.getContext(), fmt = glFormat('bc7s', bc.family);
    const none = new Uint8Array((IMG / 4) ** 2 * 16);
    for (let k = 0; k < none.length; k += 16) none.set(FAMILIES[bc.family].none, k);
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(tex).__webglTexture);
    for (let l = 0; l < LEVELS; l++) { const s = IMG >> l; gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, 0, s, s, 1, fmt, none.subarray(0, Math.ceil(s / 4) ** 2 * 16)); }
  }
  function makeChunk(size) {
    const tex = bc ? compressedTexture('bc7s', IMG, IMG, LEVELS, size, bc.family) : new THREE.DataArrayTexture(null, IMG, IMG, size);
    if (!bc) { tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = aniso();
    tex.generateMipmaps = false;           // never regenerate the whole array: layers get their mips copied in
    if (!bc) tex.mipmaps = new Array(LEVELS).fill(null).map(() => ({}));   // (texStorage3D with 10 levels; contents never read)
    tex.flipY = false; tex.premultiplyAlpha = false;
    tex.source.dataReady = false;
    tex.needsUpdate = true;
    if (bc) clearLayer(tex);
    const uniforms = { uImgArr: { value: tex }, uGeoH: { value: geoH }, uGeoN: { value: geoN } };
    if (geoS) uniforms.uGeoShelter = { value: geoS };
    const mat = makeMaterial(uniforms, { row: ROW });
    const free = [];
    for (let l = size - 1; l >= 1; l--) free.push(l);
    const name = `terrain batch ${chunks.length}`;
    // one draw for the full grids, one for the half grids (tiles[0], tiles[1]); no tiles: not drawn
    const c = { tex, size, free, owners: new Map(), retired: false, emptySince: -1, mat, sets: [makeSet(index, mat, name), makeSet(halfIndex, mat, name + ' half')] };
    chunks.push(c);
    return c;
  }
  function makeSet(idx, mat, name) {
    const cap = slots;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('aIJ', ijAttr);
    geo.setAttribute('normal', nAttr);
    geo.setIndex(idx);
    const attrs = {
      iTile: new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4),
      iImg: new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4),
      iTex: new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3),
    };
    for (const k in attrs) { attrs[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, attrs[k]); }
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);   // (culled per tile in fill())
    // (no position attribute: raycasts and overrideMaterial passes do not see the batched terrain; heights: getHeight)
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.name = name;
    mesh.renderOrder = GROUND_ORDER;   // (WebGL only, like the batch)
    return { mesh, attrs, tiles: [] };
  }
  // capacity: the imagery budget is a soft limit (terrain.js evict() brings the count back every 8 frames, a few
  // uploads per frame meanwhile), so the pool holds a tenth more + 8; beyond that a tile keeps its own 2D texture (and
  // stays a mesh) until eviction catches up. No chunk of fewer than 8 layers (one more draw for a handful of tiles).
  // When the budget drops (live quality change), trim() moves the layers out of the chunks beyond it and releases them.
  const capacity = () => Math.round(maxLayers() * 1.1) + 8;
  const allocated = () => chunks.reduce((a, c) => a + c.size - 1, 0);
  function grow(left) {
    // On D3D11 the first copy into a fresh 128-layer array can block
    // presentation for over 100 ms (171 MiB including all ten mip levels).
    // Split only new storage. Never move resident layers or cut the tile budget.
    let count = Math.min(CHUNK - 1, left);
    if (smallAllocations?.()) {
      count = Math.min(STREAM_TILES, left);
      // Leave at least eight usable layers for the last allocation.
      if (left > count && left - count < 8) count = left - 8;
    }
    return makeChunk(count + 1);
  }
  const chunk0 = () => chunks[0] || grow(capacity());

  /** An uploaded tile texture (2D, with its mips on the GPU) as BC7 blocks, for addImagery once job.ready(); null: not
   *  compressed (no encoder, another size). t may be disposed at once. */
  function encodeImagery(t) {
    const i = t.image;
    return bc && i && i.width === IMG && i.height === IMG ? bc.start('bc7s', [t], { w: IMG, h: IMG, levels: LEVELS }) : null;
  }
  /** A tile's own BC7 texture from its blocks (the pool is full). */
  function ownTexture(job) {
    const t = compressedTexture('bc7s', IMG, IMG, LEVELS, 0, bc.family);
    t.anisotropy = aniso();
    job.copyTo(t);
    return t;
  }
  /** Imagery layer for a tile texture (uploaded 2D texture with its mips on the GPU; BC7 arrays: its encodeImagery job).
   *  null: no room (keep the 2D texture). */
  function addImagery(t) {
    if (bc && !t.copyTo) return null;   // (not the tile size: it keeps its own texture)
    if (layersUsed >= capacity()) return null;
    let c = chunks.find((k) => k.free.length && !k.retired);
    if (!c) {
      if (!chunks.length) c = chunk0();
      else {
        const left = capacity() - allocated();
        if (left < 8) return null;
        c = grow(left);
      }
    }
    const layer = c.free.pop();
    if (bc) { t.copyTo(c.tex, layer); return take(c, layer); }
    const w = t.image && t.image.width, h = t.image && t.image.height;
    if (w !== IMG || h !== IMG) { c.free.push(layer); return null; }
    dst3.set(0, 0, layer);
    // (three r187 internals: t is uploaded, so level 0 is a copyTexSubImage3D from a framebuffer and levels 1-9 a
    // same-size NEAREST blitFramebuffer, which obeys the scissor test (off outside the shadow pass) and may round-trip
    // sRGB by 1 LSB on some drivers; the array never regenerates mips: generateMipmaps false)
    for (let l = 0; l < LEVELS; l++) renderer.copyTextureToTexture(t, c.tex, null, dst3, l, l);
    return take(c, layer);
  }
  function take(c, layer) {
    layersUsed++;
    const img = { chunk: c, layer, u: null };
    c.owners.set(layer, img);
    return img;
  }
  function freeImagery(img) { img.chunk.owners.delete(img.layer); img.chunk.free.push(img.layer); layersUsed--; }
  /** Uniforms of a tile mesh sampling img's layer (terrain.js: no free slot); they follow the layer when trim() moves it. */
  function layerUniforms(img) {
    if (!img.u) img.u = { uImgArr: { value: img.chunk.tex }, uImgLayer: { value: img.layer } };
    return img.u;
  }

  // ---- trim: after the imagery budget drops (live quality change) the chunks beyond it are retired: no new layers go
  // there, their layers move (a GPU copy of the 10 levels, a few per call) into free layers of the kept chunks as
  // eviction frees them, and an empty retired chunk is released once fill() has run since (its texture, mesh and
  // instance buffers). The first
  // chunk is never retired (tiles without imagery are drawn with it). A tile keeps its img object: chunk and layer are
  // read through it (fill, layerUniforms), so nothing else changes.
  const box = new THREE.Box3();
  // three r187's copyTextureToTexture only unbinds its private read / draw framebuffers: their attachments keep the last
  // source and destination layers, so a chunk released right after a move out of it (or addImagery into it) would stay
  // alive on the GPU (~171 MiB) until the next copy. A 1x1 copy from another chunk's empty layer 0 (smallest level) into
  // a 1x1 sink re-points both first (never a layer onto itself: no feedback loop). (batch.dispose() does not: the last
  // arrays live on until the next copy by anyone.)
  let sink = null;
  const origin = new THREE.Vector3();
  function releaseCopyAttachments(keep) {
    if (!keep || bc) return;   // (BC7: nothing is copied from array to array)
    if (!sink) {
      sink = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1);
      sink.colorSpace = THREE.SRGBColorSpace;   // (same format family as the chunks: the blit converts nothing)
      sink.needsUpdate = true;
    }
    box.min.set(0, 0, 0); box.max.set(1, 1, 1);
    renderer.copyTextureToTexture(keep.tex, sink, box, origin, LEVELS - 1, 0);
  }
  function disposeChunk(c) {
    releaseCopyAttachments(chunks.find((k) => k !== c));
    for (const { mesh } of c.sets) {
      const g = mesh.geometry;
      g.index = null; g.deleteAttribute('aIJ'); g.deleteAttribute('normal');   // (shared: never delete their GPU buffers)
      mesh.removeFromParent(); g.dispose(); mesh.dispose();
    }
    c.mat.dispose(); c.tex.dispose();
    chunks.splice(chunks.indexOf(c), 1);
  }
  function moved(img, d, layer) {
    img.chunk.owners.delete(img.layer); img.chunk.free.push(img.layer);
    img.chunk = d; img.layer = layer; d.owners.set(layer, img);
    if (img.u) { img.u.uImgArr.value = d.tex; img.u.uImgLayer.value = layer; }
  }
  const moves = [];   // BC7: layers on their way (their blocks are written, not yet copied)
  function finishMoves() {
    for (let i = moves.length - 1; i >= 0; i--) {
      const m = moves[i], kept = m.c.owners.get(m.from) === m.img && !m.d.retired;   // (not evicted meanwhile)
      if (kept && !m.job.ready()) continue;
      if (kept) { m.job.copyTo(m.d.tex, m.layer); moved(m.img, m.d, m.layer); } else m.d.free.push(m.layer);
      m.job.free();
      moves.splice(i, 1);
    }
  }
  function trim(budget = 4) {
    let kept = allocated();
    const cap = capacity();
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      c.retired = i > 0 && kept - (c.size - 1) >= cap;
      if (c.retired) kept -= c.size - 1; else c.emptySince = -1;
    }
    if (bc) finishMoves();
    for (const c of chunks.filter((k) => k.retired)) {
      for (const img of [...c.owners.values()]) {
        if (budget <= 0 || (bc && !bc.has('bc7layer'))) break;
        if (bc && moves.some((m) => m.img === img)) continue;
        const d = chunks.find((k) => !k.retired && k.free.length);
        if (!d) break;
        const layer = d.free.pop();
        if (bc) {   // (blocks cannot be copied from texture to texture: the layer is written again, block by block the same picture)
          moves.push({ img, from: img.layer, c, d, layer, job: bc.start('bc7layer', [c.tex], { w: IMG, h: IMG, levels: LEVELS, layer: img.layer }) });
          budget--;
          continue;
        }
        for (let l = 0; l < LEVELS; l++) {
          const s = IMG >> l;
          box.min.set(0, 0, img.layer); box.max.set(s, s, img.layer + 1);
          dst3.set(0, 0, layer);
          renderer.copyTextureToTexture(c.tex, d.tex, box, dst3, l, l);
        }
        moved(img, d, layer);
        budget--;
      }
      // released once a fill() has run since it emptied: the last fill() may still draw its moved tiles from it
      if (c.owners.size) c.emptySince = -1;
      else if (c.emptySince < 0) c.emptySince = fills;
      else if (fills > c.emptySince) disposeChunk(c);
    }
  }
  /** Live anisotropy change: set on the arrays' GPU textures directly (a needsUpdate would re-allocate them empty). */
  function setAniso(v) {
    const gl = renderer.getContext(), ext = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const c of chunks) {
      c.tex.anisotropy = v;
      const p = renderer.properties.get(c.tex);
      if (!ext || !p.__webglTexture) continue;
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, p.__webglTexture);
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, v);
      p.__currentAnisotropy = v;
    }
  }

  /** Geometry slot for a tile: h = heights (NV*NV), py = parent surface (NV*NV), nor = int8 normals (3 per vertex),
   *  sv = sun visibility (uint8, NV*NV) or null. */
  function addGeometry(pos, py, nor, sv, heights, spacing) {
    if (!freeSlots.length) return -1;
    const s = freeSlots.pop();
    const H = tmpH.image.data, N = tmpN.image.data;
    for (let k = 0; k < NV * NV; k++) {
      H[k * 2] = pos[k * 3 + 1]; H[k * 2 + 1] = py[k];
      N[k * 4] = nor[k * 3] + 128; N[k * 4 + 1] = nor[k * 3 + 1] + 128; N[k * 4 + 2] = nor[k * 3 + 2] + 128;
      N[k * 4 + 3] = sv ? sv[k] : 255;
    }
    slotPos.set((s % ROW) * NV, Math.floor(s / ROW) * NV);
    // (three r187: tmpH / tmpN are never uploaded, so this is texSubImage2D from their CPU arrays; bound or uploaded,
    // the RG32F copy would read a float framebuffer, which needs EXT_color_buffer_float)
    renderer.copyTextureToTexture(tmpH, geoH, null, slotPos);
    renderer.copyTextureToTexture(tmpN, geoN, null, slotPos);
    if (geoS) {
      writeShelter(heights, spacing, tmpS.image.data);
      renderer.copyTextureToTexture(tmpS, geoS, null, slotPos);
    }
    return s;
  }
  function freeGeometry(s) { freeSlots.push(s); }

  // ---- per frame: the selected batched tiles, culled like three culls a tile mesh (bounding sphere) ----
  const sphere = new THREE.Sphere();
  const m4 = new THREE.Matrix4();
  let anchorX = 0, anchorZ = 0, camX = 0, camY = 0, camZ = 0;
  const d2 = (n) => { const b = n.bsphere, x = b[0] - camX, y = b[1] - camY, z = b[2] - camZ; return x * x + y * y + z * z; };
  const byDistance = (a, b) => d2(a) - d2(b);
  /** tiles: selected nodes with n.bslot; frustum: null = no culling (omni selection); cam: anchor (float precision). */
  const tileBox = new THREE.Box3();
  const put = (A, i, v) => { const was = A[i]; A[i] = v; return A[i] !== was; };
  /** The first k tiles' values go to the card with the next draw (three takes the range away once it has sent it; a range still there was never drawn). */
  function send(attr, k) {
    const waiting = attr.updateRanges.reduce((n, r) => Math.max(n, r.start + r.count), 0);
    attr.clearUpdateRanges(); attr.addUpdateRange(0, Math.max(waiting, k * attr.itemSize)); attr.needsUpdate = true;
  }
  let fills = 0;   // fill() calls (trim: a chunk emptied before the last fill is no longer drawn)
  function fill(tiles, frustum, cam) {
    fills++;
    anchorX = Math.round(cam.x / 1024) * 1024; anchorZ = Math.round(cam.z / 1024) * 1024;
    for (const c of chunks) for (const set of c.sets) set.tiles.length = 0;
    camX = cam.x; camY = cam.y; camZ = cam.z;
    for (const n of tiles) {
      if (frustum) {
        const b = n.bsphere;
        sphere.center.set(b[0], b[1], b[2]); sphere.radius = b[3];
        if (!frustum.intersectsSphere(sphere)) continue;
        // a tile is wide and flat: its box is out of view long before its sphere (every tile is 8,700 triangles, about 1.5 % of a frame over land)
        const slack = 10 + (n.parent ? n.parent.err : 0);   // (it may still be rising from its parent's surface)
        tileBox.min.set(n.x0, Math.min(n.hmin, n.hmax) - n.bskirt - slack, n.z0); tileBox.max.set(n.x0 + n.size, n.hmax + slack, n.z0 + n.size);
        if (!frustum.intersectsBox(tileBox)) continue;
      }
      (n.bimg ? n.bimg.chunk : chunk0()).sets[n.bhalf ? 1 : 0].tiles.push(n);
    }
    // a handful of half grids is not worth a draw of its own: they join the full ones (the same surface)
    for (const { sets: [full, half] } of chunks) if (full.tiles.length && half.tiles.length < FEW) { full.tiles.push(...half.tiles); half.tiles.length = 0; }
    for (const chunk of chunks) for (const c of chunk.sets) {
      const half = c === chunk.sets[1];
      if (c.tiles.length > 1) c.tiles.sort(byDistance);   // front to back, as three sorted the tile meshes (early z)
      const { mesh, attrs } = c, M = mesh.instanceMatrix, mi = M.array, T = attrs.iTile.array, I = attrs.iImg.array, X = attrs.iTex.array;
      let k = 0, m = false, t = false, i = false, x = false;   // (did it change? most pictures show the ground of the one before)
      for (const n of c.tiles) {
        const o = k * 16, y = n.bfold ? -n.bsink * n.bfold : 0;
        if (mi[o + 15] !== 1) { m4.identity().toArray(mi, o); m = true; }
        m = put(mi, o + 12, n.x0 - anchorX) || m; m = put(mi, o + 13, y) || m; m = put(mi, o + 14, n.z0 - anchorZ) || m;
        t = put(T, k * 4, n.size / Q) || t; t = put(T, k * 4 + 1, n.bskirt) || t; t = put(T, k * 4 + 2, n.uMorph.value) || t;
        t = put(T, k * 4 + 3, half && !n.bflat ? -n.bslot - 1 : n.bslot) || t;   // (below 0: normals and sunlight per pixel)
        const xf = n.bxf; i = put(I, k * 4, xf.x) || i; i = put(I, k * 4 + 1, xf.y) || i; i = put(I, k * 4 + 2, xf.z) || i; i = put(I, k * 4 + 3, xf.w) || i;
        x = put(X, k * 3, n.btexel) || x; x = put(X, k * 3 + 2, n.bfold || 0) || x; x = put(X, k * 3 + 1, n.bimg ? n.bimg.layer : 0) || x;   // (read through img: trim() may move it)
        k++;
      }
      mesh.count = k;
      mesh.visible = k > 0;
      mesh.position.set(anchorX, 0, anchorZ);
      mesh.updateMatrix();
      if (m) send(M, k); if (t) send(attrs.iTile, k); if (i) send(attrs.iImg, k); if (x) send(attrs.iTex, k);
      if (mesh.parent !== parent) parent.add(mesh);
    }
  }

  return {
    addImagery, encodeImagery, ownTexture, compressed: !!bc, freeImagery, addGeometry, freeGeometry, fill, layerUniforms, trim, setAniso,
    slotsFree: () => freeSlots.length,
    slots,
    materials: () => chunks.map((c) => c.mat),
    stats: () => ({ chunks: chunks.length, allocated: allocated(), retired: chunks.filter((c) => c.retired).length, layers: layersUsed, slots: slots - freeSlots.length, drawn: chunks.reduce((a, c) => a + c.sets[0].mesh.count + c.sets[1].mesh.count, 0), half: chunks.reduce((a, c) => a + c.sets[1].mesh.count, 0) }),
    dispose() {
      const all = chunks.flatMap((c) => c.sets);
      all.forEach(({ mesh }, i) => {
        const g = mesh.geometry;
        if (g.index !== halfIndex || i < all.length - 1) g.index = null;   // (the full one is shared with every tile mesh: never delete its GPU buffer)
        if (i < all.length - 1) { g.deleteAttribute('aIJ'); g.deleteAttribute('normal'); }   // (shared by the chunks: deleted with the last one)
        mesh.removeFromParent(); g.dispose(); mesh.dispose();
      });
      for (const m of moves.splice(0)) m.job.free();
      for (const c of chunks) { c.mat.dispose(); c.tex.dispose(); }
      chunks.length = 0;
      geoH.dispose(); geoN.dispose(); tmpH.dispose(); tmpN.dispose();
      if (geoS) { geoS.dispose(); tmpS.dispose(); }
      if (sink) sink.dispose();
    },
  };
}
