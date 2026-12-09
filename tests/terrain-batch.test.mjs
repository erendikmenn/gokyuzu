// Terrain batch placement (src/world-sf/terrain-batch.js tilePlacement, terrain.js buildNode / processBuilt): a built
// tile goes to a geometry slot, or, when the atlas is full, becomes a tile mesh (sampling its imagery source's texture
// array layer, or its 2D texture); the build queue never waits for a slot, so finer tiles replace their coarse parents
// even when every slot is held by tiles in use. Run: node tests/terrain-batch.test.mjs
// (Browser check of the same path: ?terrainslots=<n> caps the atlas; terrain api batchMeshLayer() counts those meshes.)
import { readFileSync } from 'node:fs';
import { tilePlacement } from '../src/world-sf/terrain-batch.js';

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

const batchWith = (free) => ({ slotsFree: () => free });
const pooled = { bimgOwn: { chunk: {}, layer: 5 }, tex: null };
const own2d = { bimgOwn: null, tex: {} };

check('no batch: mesh', tilePlacement(null, pooled) === 'mesh');
check('free slot, pooled imagery source: batch', tilePlacement(batchWith(3), pooled) === 'batch');
check('free slot, no imagery source: batch (layer 0)', tilePlacement(batchWith(1), null) === 'batch');
check('imagery source kept a 2D texture: mesh, even with free slots', tilePlacement(batchWith(10), own2d) === 'mesh');
check('atlas full, pooled imagery source: mesh on the array layer', tilePlacement(batchWith(0), pooled) === 'mesh-layer');
check('atlas full, no imagery source: plain mesh', tilePlacement(batchWith(0), null) === 'mesh');
check('atlas full, 2D imagery source: plain mesh', tilePlacement(batchWith(0), own2d) === 'mesh');

// the build queue: processBuilt must not stop on a full atlas (the stall this replaced: every slot in use, eviction
// frees nothing, the player keeps seeing coarse parents), and buildNode must route through tilePlacement
const src = readFileSync(new URL('../src/world-sf/terrain.js', import.meta.url), 'utf8');
const pb = src.slice(src.indexOf('function processBuilt('), src.indexOf('function evict('));
check('processBuilt does not wait for batch slots', pb.length > 0 && !/slotsFree|addGeometry/.test(pb), pb.length ? '' : 'processBuilt not found');
const bn = src.slice(src.indexOf('function buildNode('), src.indexOf('function processBuilt('));
check('buildNode places tiles with tilePlacement', /tilePlacement\(batch, src\)/.test(bn));
check('buildNode builds the array-layer mesh material', /mesh-layer[\s\S]*batch\.layerUniforms\(src\.bimgOwn\)/.test(bn));

// ---- trim (live imagery budget drop): createTerrainBatch with a stub renderer (GPU copies recorded, not run) ----
const THREE = await import('three');
const copies = [];
const glCalls = [];
const gl = { TEXTURE_2D_ARRAY: 0x8c1a, getExtension: () => ({ TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe }), texParameterf: (...a) => glCalls.push(a) };
const props = new Map();
const renderer = {
  capabilities: { maxTextureSize: 4096, isWebGL2: true },
  copyTextureToTexture: (s, d, region, pos, sl, dl) => copies.push({ s, d, z: region ? region.min.z : null, w: region ? region.max.x : null, dz: pos.z, sl, dl }),
  getContext: () => gl,
  properties: { get: (t) => { if (!props.has(t)) props.set(t, { __webglTexture: {} }); return props.get(t); } },
  state: { bindTexture: () => {} },
};
let maxTex = 300;
const parent = new THREE.Group();
const index = new THREE.BufferAttribute(new Uint16Array(6), 1);
const perim = Array.from({ length: 256 }, (_, k) => k);
const { createTerrainBatch } = await import('../src/world-sf/terrain-batch.js');
const b = createTerrainBatch({ renderer, perim, index, maxTiles: 100, maxLayers: () => maxTex, aniso: () => 4, parent, makeMaterial: (u) => Object.assign(new THREE.MeshBasicMaterial(), { userData: { u } }) });
const tile = () => ({ image: { width: 512, height: 512 } });
const imgs = [];
for (let i = 0; i < 300; i++) { const im = b.addImagery(tile()); if (im) imgs.push(im); }
const s0 = b.stats();
check('300 layers over several chunks', imgs.length === 300 && s0.chunks >= 3, JSON.stringify(s0));
const meshImg = imgs[imgs.length - 1], u = b.layerUniforms(meshImg);
// budget drops to 60 (capacity 74): eviction frees all but 50 layers, then trim runs as terrain.js calls it
maxTex = 60;
const keep = new Set([...imgs.slice(0, 20), ...imgs.slice(-30)]);
for (const im of imgs) if (!keep.has(im)) b.freeImagery(im);
copies.length = 0;
const cam = { x: 0, y: 0, z: 0 };
const frames = (k) => { for (let i = 0; i < k; i++) { b.fill([], null, cam); b.trim(); } };   // (as terrain.js: select, then trim)
b.trim();
check('a chunk emptied by trim is not released before the next fill()', b.stats().chunks === s0.chunks, JSON.stringify(b.stats()));
frames(40);
const s1 = b.stats();
check('retired chunks released: allocated layers back within the budget', s1.allocated <= Math.round(60 * 1.1) + 8 + 127 && s1.allocated < s0.allocated && s1.retired === 0, `${JSON.stringify(s0)} -> ${JSON.stringify(s1)}`);
const live = [...keep];
const keys = new Set(live.map((im) => `${im.chunk.tex.id}:${im.layer}`));
check('every kept tile still owns a distinct layer of a live chunk', keys.size === live.length && live.every((im) => im.layer >= 1 && im.chunk.owners.get(im.layer) === im), `${keys.size}/${live.length}`);
check('moved layers: 10 levels copied, full-size regions', copies.length % 10 === 0 && copies.filter((c) => c.sl === 0).every((c) => c.w === 512) && copies.filter((c) => c.sl === 9).every((c) => c.w === 1));
check('a mesh sampling a moved layer follows it (uniforms)', u.uImgArr.value === meshImg.chunk.tex && u.uImgLayer.value === meshImg.layer);
check('no new layers in a retired chunk / allocation still works after trim', !!b.addImagery(tile()));
// raise the budget again (chunks regrow), then drop it a second time
maxTex = 300;
frames(2);
const more = []; for (let i = 0; i < 200; i++) { const im = b.addImagery(tile()); if (im) more.push(im); }
const s2 = b.stats();
maxTex = 60;
for (const im of more) b.freeImagery(im);
frames(40);
const s3 = b.stats();
const live2 = [...keep];
check('raise then a second drop: chunks regrow, then are released again; kept tiles intact', s2.chunks > s3.chunks && s3.retired === 0 && s3.allocated <= s1.allocated + 1 && live2.every((im) => im.chunk.owners.get(im.layer) === im), `${JSON.stringify(s2)} -> ${JSON.stringify(s3)}`);
b.setAniso(8);
check('setAniso sets every chunk on the GPU', glCalls.length === b.stats().chunks && glCalls.every((a) => a[2] === 8));
b.dispose();

let fail = 0;
for (const r of results) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  ' + r.detail : ''}`); }
console.log(`\nterrain-batch: ${results.length - fail}/${results.length} passed`);
if (fail) process.exit(1);
