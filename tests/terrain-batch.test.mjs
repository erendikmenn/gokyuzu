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
const disposed = new Set(), order = [];   // textures released, and the sequence of sink copies / releases
const glCalls = [];
const gl = { TEXTURE_2D_ARRAY: 0x8c1a, getExtension: () => ({ TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe }), texParameterf: (...a) => glCalls.push(a) };
const props = new Map();
const renderer = {
  capabilities: { maxTextureSize: 4096, isWebGL2: true },
  copyTextureToTexture: (s, d, region, pos, sl, dl) => copies.push({ s, d, z: region ? region.min.z : null, w: region ? region.max.x : null, dz: pos.z, sl, dl, srcDisposed: disposed.has(s), sink: d.image && d.image.depth === 1 && d.image.width === 1 }) && (d.image && d.image.depth === 1 && d.image.width === 1 ? order.push(['sink', s]) : 0),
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
const watchChunks = () => { for (const m of b.materials()) { const t = m.userData.u.uImgArr.value; if (!t.__w) { t.__w = 1; t.addEventListener('dispose', () => { disposed.add(t); order.push(['dispose', t]); }); } } };
watchChunks();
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
const moves = copies.filter((c) => !c.sink), sinks = copies.filter((c) => c.sink);
check('moved layers: 10 levels copied, full-size regions', moves.length > 0 && moves.length % 10 === 0 && moves.filter((c) => c.sl === 0).every((c) => c.w === 512) && moves.filter((c) => c.sl === 9).every((c) => c.w === 1));
// three keeps its read framebuffer on the last copied layer: before a chunk is released a 1x1 copy from a live chunk
// into the sink re-points it (else the released array stays alive on the GPU)
const precededBySink = () => order.every((e, i) => {
  if (e[0] !== 'dispose') return true;
  const prev = order[i - 1];   // the sink copy right before it, from another array not released before then
  return !!prev && prev[0] === 'sink' && prev[1] !== e[1] && !order.slice(0, i).some((x) => x[0] === 'dispose' && x[1] === prev[1]);
});
check('before each chunk release: a 1x1 copy from another, live chunk into the sink', sinks.length === disposed.size && disposed.size === s0.chunks - b.stats().chunks
  && sinks.every((c) => !c.srcDisposed && c.sl === 9 && c.dl === 0 && c.w === 1 && c.z === 0) && precededBySink(), `${sinks.length} sink copies, ${disposed.size} released`);
check('a mesh sampling a moved layer follows it (uniforms)', u.uImgArr.value === meshImg.chunk.tex && u.uImgLayer.value === meshImg.layer);
check('no new layers in a retired chunk / allocation still works after trim', !!b.addImagery(tile()));
// raise the budget again (chunks regrow), then drop it a second time
maxTex = 300;
frames(2);
const more = []; for (let i = 0; i < 200; i++) { const im = b.addImagery(tile()); if (im) more.push(im); }
const s2 = b.stats();
watchChunks();   // (the regrown chunks)
const released1 = disposed.size;
maxTex = 60;
for (const im of more) b.freeImagery(im);
frames(40);
const s3 = b.stats();
check('second drop: its releases are preceded by a sink copy too', disposed.size > released1 && precededBySink(), `${disposed.size - released1} more released`);
const live2 = [...keep];
check('raise then a second drop: chunks regrow, then are released again; kept tiles intact', s2.chunks > s3.chunks && s3.retired === 0 && s3.allocated <= s1.allocated + 1 && live2.every((im) => im.chunk.owners.get(im.layer) === im), `${JSON.stringify(s2)} -> ${JSON.stringify(s3)}`);
b.setAniso(8);
check('setAniso sets every chunk on the GPU', glCalls.length === b.stats().chunks && glCalls.every((a) => a[2] === 8));
b.dispose();

// ---- half grids: tiles whose shape needs no 2 m .. 32 km / 64 grid are drawn with every second vertex ----
{
  const { halfGridIndex, flatTile, halfGridEnough, halfGridError, halfGridUnseen, fieldHalfSink, blendTile } = await import('../src/world-sf/terrain-batch.js');
  const NV = 65, Q = 64, ring = [];   // terrain.js perimeter(): once around the tile
  for (let i = 0; i < Q; i++) ring.push(i); for (let j = 0; j < Q; j++) ring.push(j * NV + Q); for (let i = Q; i > 0; i--) ring.push(Q * NV + i); for (let j = Q; j > 0; j--) ring.push(j * NV);
  const I = halfGridIndex(ring).array, xy = (v) => [v % NV, Math.floor(v / NV)];
  let area = 0, odd = 0, skirt = 0;
  for (let k = 0; k < I.length; k += 3) {
    const t = [I[k], I[k + 1], I[k + 2]];
    if (t.some((v) => v >= NV * NV)) { skirt++; if (t.some((v) => (v >= NV * NV ? v - NV * NV : ring.indexOf(v)) % 2)) odd++; continue; }
    const [a, b, c] = t.map(xy); if ([...a, ...b, ...c].some((v) => v % 2)) odd++;
    area += ((c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;   // (as the full grid: up is a, c, d)
  }
  check('half grid: covers the tile once, on even vertices, with a closed skirt', area === Q * Q && odd === 0 && skirt === 2 * ring.length / 2 && I.length / 3 === 2304, `${area} ${odd} ${skirt} ${I.length / 3}`);
  const pos = new Float32Array(NV * NV * 3), py = new Float32Array(NV * NV), sv = new Uint8Array(NV * NV).fill(255);
  check('open water is flat; a wave of ground, a parent above it or a shadow is not', flatTile(pos, py, sv) && flatTile(pos, py, null)
    && !flatTile(Float32Array.from(pos, (v, k) => (k === 3001 * 3 + 1 ? 0.5 : v)), py, sv) && !flatTile(pos, Float32Array.from(py, (v, k) => (k === 77 ? 3 : v)), sv) && !flatTile(pos, py, Uint8Array.from(sv, (v, k) => (k === 9 ? 90 : v))));
  check('flat tiles on every preset, others only on the coarse ones and well inside their limit', halfGridEnough({ flat: true, geo: 1, parentPx: 99, limitPx: 3 })
    && !halfGridEnough({ flat: false, geo: 1, parentPx: 0.1, limitPx: 3 }) && !halfGridEnough({ flat: false, geo: 1.6, parentPx: 0.1, limitPx: 4.8 })
    && halfGridEnough({ flat: false, geo: 2.5, parentPx: 5, limitPx: 7.5 }) && !halfGridEnough({ flat: false, geo: 2.5, parentPx: 5.3, limitPx: 7.5 }) && halfGridEnough({ flat: false, geo: 2.5, parentPx: 5.3, limitPx: 7.5, was: true }));
  {
    // approach and retreat: the grids change only where the tile lies on its parent's surface (blend 0), never in between
    const n = { bcoarse: true, bflat: false, uMorph: { value: 1 } }, log = [], go = (o, k = 1) => { while (k--) { const h = n.bhalf; blendTile(n, { appeared: false, refined: false, step: 0.25, ...o }); if (h !== undefined && h !== n.bhalf) log.push(n.uMorph.value); } };
    go({ appeared: true }); const start = n.bhalf && n.uMorph.value === 0;
    n.bcoarse = false; go({}, 1); const first = !n.bhalf && n.uMorph.value === 0.25; go({}, 5); const full = n.uMorph.value === 1;
    n.bcoarse = true; go({}, 3); const still = !n.bhalf && n.uMorph.value === 0.25; go({}, 1);
    check('a tile changes its grid on its parent surface only', start && first && full && still && n.bhalf && n.uMorph.value === 0 && log.at(-1) === 0, JSON.stringify([start, first, full, still, n, log]));
    const w = { bcoarse: true, bflat: true, uMorph: { value: 1 } }; blendTile(w, { appeared: true, refined: false, step: 0.25 });
    const f = { bcoarse: false, bflat: false, uMorph: { value: 1 } }; blendTile(f, { appeared: true, refined: false, step: 0.25 }); const plain = f.uMorph.value === 1 && !f.bhalf;
    blendTile(f, { appeared: true, refined: true, step: 0.25 });
    check('flat water always, a refined tile rises from its parent, an old one stays', w.bhalf && w.uMorph.value === 1 && plain && f.uMorph.value === 0.25 && !f.bhalf);
  }
  {
    // the half grid of a tile's own surface: its error, and when nobody can see it
    const P = (f) => { const p = new Float32Array(NV * NV * 3); for (let k = 0; k < NV * NV; k++) p[k * 3 + 1] = f(k % NV, Math.floor(k / NV)); return p; };
    const plane = halfGridError(P((i, j) => 3 * i - 2 * j)), one = halfGridError(P((i, j) => (i === 31 && j === 20 ? 4 : 0))), pit = halfGridError(P((i, j) => (i === 31 && j === 20 ? -4 : 0))), kept = halfGridError(P((i, j) => (i === 32 && j === 20 ? 4 : 0)));
    const saw = halfGridError(P((i) => (i % 2 ? 1 : 0)));
    check('the error of the half grid: none on a slope, the peak it leaves out, the ground it spans', plane.max < 1e-4 && one.max === 4 && one.most < 0.1 && one.over === 0 && pit.max === 4 && pit.over === 4 && kept.max === 2 && saw.max === 1 && saw.most === 1, JSON.stringify([plane, one, pit, kept, saw]));
    const u = (o) => halfGridUnseen({ err: { max: 1, most: 0.4 }, pxPerM: 1.4, px: 1.5, ...o });
    check('unseen: the worst vertex within the limit, nearly all within half of it, and never above a field\'s pavement', u({}) && !u({ pxPerM: 1.6 }) && u({ pxPerM: 1.6, was: true }) && !u({ err: { max: 1, most: 0.6 } }) && !u({ px: 0 }) && u({ sink: 0.05 }) && !u({ sink: 0.2 }) && !u({ sink: Infinity })
      && fieldHalfSink(0.01) === 0 && fieldHalfSink(0.2) === 0.2 && fieldHalfSink(3) === Infinity);
    check('unseen: more in the haze, never deeper than the skirt', u({ pxPerM: 2, d: 20000 }) && !u({ pxPerM: 2, d: 8000 }) && !u({ skirt: 0.9 }) && u({ skirt: 1 }));
    const coast = halfGridError(P((i) => (i < 31 ? 3 : 0)), (k) => k % NV < 31), inland = halfGridError(P((i) => (i < 31 ? 3 : 0)));
    check('a sea wall does not count as ground above the pavement', coast.over === 0 && inland.over === 1.5 && coast.max === 1.5, JSON.stringify([coast, inland]));
    // the grid changes only once the vertices between have folded onto the half grid's surface, and before they unfold
    const n = { bfine: false, bcoarse: false, bflat: false, uMorph: { value: 1 } }, step = 0.25, log = [], go = (fine, k, o = {}) => { while (k--) { n.bfine = fine; const h = n.bhalf; blendTile(n, { appeared: false, refined: false, step, ...o }); if (h !== undefined && h !== n.bhalf) log.push(n.bfold); } };
    go(false, 1, { appeared: true }); const plain = !n.bhalf && n.bfold === 0; go(true, 3); const folding = !n.bhalf && n.bfold === 0.75; go(true, 1); const folded = n.bhalf && n.bfold === 1; go(false, 1); const back = !n.bhalf && n.bfold === 0.75; go(false, 3);
    check('the grid changes on the folded surface only', plain && folding && folded && back && n.bfold === 0 && log.join() === '1,0.75', JSON.stringify([plain, folding, folded, back, log]));
    const r = { bfine: true, bcoarse: true, bflat: false, uMorph: { value: 0 } }; blendTile(r, { appeared: true, refined: true, step });
    check('a new tile that needs no more rises from its parent with the half grid', r.bhalf && r.bfold === 1 && r.uMorph.value === step, JSON.stringify(r));
  }
  {
    // the shader of a half grid: normal and sunlight per pixel, from the tile's own texels only, in every place that reads them
    const { createTerrainMaterial, createTerrainShared } = await import('../src/world-sf/terrain-material.js');
    const shared = createTerrainShared({ depthTex: null, waveTex: null, detailTex: null, rootMinX: 0, rootMinZ: 0 }), sh = (batch) => { const m = createTerrainMaterial(shared, {}, batch), o = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(o); return o; };
    const f = sh({ row: 31 }).fragmentShader, main = f.slice(f.indexOf('void main() {')), own = f.slice(f.indexOf('vec3 sfVertexN = vNormal;')), rest = own.slice(own.indexOf('sfVertexSun = g.a;'));
    check('half grid shader: per pixel inside the tile, nothing reads the vertex values past it, tile meshes keep theirs', main.includes('clamp(vSfGrid, 0.0, 64.0)') && !/\bvNormal\b|\bvSunVis\b/.test(rest) && /normalize\( sfVertexN \)/.test(rest) && /sfVertexSun, uSunVisOn/.test(rest) && !sh(null).fragmentShader.includes('sfVertexN'));
  }
  const hb = createTerrainBatch({ renderer, perim: ring, index, maxTiles: 40, maxLayers: () => 20, aniso: () => 4, parent: new THREE.Group(), makeMaterial: () => new THREE.MeshBasicMaterial() });
  const node = (k, bhalf) => ({ x0: k * 100, z0: 0, size: 100, hmin: 0, hmax: 1, bskirt: 2, bslot: k, bxf: new THREE.Vector4(), btexel: 1, bimg: null, bhalf, uMorph: { value: 1 }, bsphere: [k * 100, 0, 0, 80] });
  const tiles = (full, half) => Array.from({ length: full + half }, (_, k) => node(k, k >= full)), seen = (l) => { hb.fill(l, null, cam); return hb.stats(); };
  const many = seen(tiles(2, 5)), few = seen(tiles(5, 2)), only = seen(tiles(0, 2));
  check('each tile is drawn once, in the draw of its grid; a few half grids share the draw of the full ones', many.drawn === 7 && many.half === 5 && few.drawn === 7 && few.half === 0 && only.drawn === 2 && only.half === 2, JSON.stringify([many, few, only]));
  {
    // where a tile stands: lowered as it folds, untouched while it has not (its sink may be Infinity: no half grid there)
    const l = [[0, 0], [0.2, 0], [0.2, 0.5], [0.2, 1], [Infinity, 0]].map(([bsink, bfold], k) => Object.assign(node(k, false), { bsink, bfold })), parent = new THREE.Group();
    const one = createTerrainBatch({ renderer, perim: ring, index, maxTiles: 40, maxLayers: () => 20, aniso: () => 4, parent, makeMaterial: () => new THREE.MeshBasicMaterial() });
    one.fill(l, null, cam); const mesh = parent.children.find((m) => m.count === 5), y = new Map(); for (let k = 0; mesh && k < 5; k++) y.set(mesh.instanceMatrix.array[k * 16 + 12] + mesh.position.x, mesh.instanceMatrix.array[k * 16 + 13]);
    check('a tile is lowered as far as it has folded', !!mesh && [0, 0, -0.1, -0.2, 0].every((v, k) => Math.abs(y.get(k * 100) - v) < 1e-6), JSON.stringify([...y]));
    one.dispose();
  }
  {
    // only what changed is sent: a stand-in for the card takes the ranges three would send, and must hold every drawn tile's values, whatever came, went, moved or was not drawn in between
    const parent = new THREE.Group(), some = createTerrainBatch({ renderer, perim: ring, index, maxTiles: 40, maxLayers: () => 20, aniso: () => 4, parent, makeMaterial: () => new THREE.MeshBasicMaterial() });
    const card = new Map(), of = (m) => [m.instanceMatrix, m.geometry.attributes.iTile, m.geometry.attributes.iImg, m.geometry.attributes.iTex]; let sent = 0, wrong = 0, drawn = 0;
    const draw = () => { for (const m of parent.children) if (m.visible && m.count) for (const a of of(m)) {
      let c = card.get(a); if (!c) { card.set(a, c = { v: a.version, data: a.array.slice() }); sent++; }   // (a new buffer: all of it, the ranges stay)
      else if (c.v !== a.version) { for (const r of a.updateRanges) c.data.set(a.array.subarray(r.start, r.start + r.count), r.start); a.clearUpdateRanges(); c.v = a.version; sent++; }
      drawn++; for (let i = 0; i < m.count * a.itemSize; i++) if (c.data[i] !== a.array[i]) { wrong++; break; }
    } };
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, all = Array.from({ length: 30 }, (_, k) => Object.assign(node(k, k % 3 === 0), { bsink: 1, bfold: 0 })), eye = new THREE.Vector3();
    let shown = all.slice(0, 12);
    for (let f = 0; f < 3000; f++) {
      if (rnd() < 0.2) shown = all.filter(() => rnd() < 0.2 + 0.6 * (f % 7) / 6);
      if (rnd() < 0.3) { const n = all[Math.floor(rnd() * 30)]; n.uMorph.value = rnd(); n.bfold = rnd() < 0.5 ? 0 : rnd(); }
      if (rnd() < 0.05) eye.x += 700 * rnd();
      some.fill(shown, null, eye); if (rnd() < 0.8) draw();
    }
    check('the card holds what is drawn after every fill', wrong === 0 && drawn > 10000, `${wrong} of ${drawn}`);
    draw(); sent = 0; for (let f = 0; f < 50; f++) { some.fill(shown, null, eye); draw(); }
    check('ground that has not changed is not sent again', sent === 0, String(sent));
    const n = shown[0] ||= all[0]; some.fill(shown, null, eye); draw(); sent = 0; n.uMorph.value = n.uMorph.value === 0.5 ? 0.25 : 0.5; some.fill(shown, null, eye); draw();
    check('a rising tile sends the one array it stands in', sent === 1, String(sent));
    some.dispose();
  }
  hb.dispose();
}

// Windows D3D11: the same image budget and mip data, but avoid allocating a
// whole 171 MiB array after the loading screen has given way to the flight.
const { smallTerrainArrays } = await import('../src/core/gpu-device.js');
const win = { kind: 'desktop', os: 'windows', engine: 'blink', tier: 'discrete', gpu: 'ANGLE (NVIDIA GeForce RTX 3060 Direct3D11)' };
check('hardware ANGLE D3D11 on Windows', smallTerrainArrays(win) &&
  smallTerrainArrays({ ...win, tier: 'integrated', gpu: 'ANGLE (AMD Radeon Direct3D11)' }) &&
  smallTerrainArrays({ ...win, tier: 'integrated', gpu: 'ANGLE (Intel UHD Graphics Direct3D11)' }));
check('other renderers keep their array sizes', !smallTerrainArrays({ ...win, os: 'mac' }) &&
  !smallTerrainArrays({ ...win, gpu: 'ANGLE (Vulkan)' }) && !smallTerrainArrays({ ...win, tier: 'software' }));
let playing = false;
maxTex = 520;
copies.length = 0;
const mixed = createTerrainBatch({ renderer, perim, index, maxTiles: 100, maxLayers: () => maxTex, aniso: () => 4,
  parent, makeMaterial: () => new THREE.MeshBasicMaterial(), smallAllocations: () => playing });
const capacity = Math.round(maxTex * 1.1) + 8;
const streaming = Array.from({ length: capacity }, (_, i) => {
  if (i === 1) playing = true;
  return mixed.addImagery(tile());
});
const pool = [...new Set(streaming.map(img => img?.chunk))];
check('initial 128 layers, subsequent arrays have 8–16 usable layers', pool[0].size === 128 &&
  pool.slice(1).every(c => c && c.size >= 9 && c.size <= 17));
check('all 580 layers fit without a stray fallback', streaming.every(Boolean) &&
  mixed.stats().layers === capacity && mixed.stats().allocated === capacity && !mixed.addImagery(tile()));
check('all ten mip levels on every tile, same format and no loss of filtering', copies.length === capacity * 10 &&
  copies.every((c, i) => c.sl === i % 10 && c.dl === i % 10 && c.dz > 0 &&
    c.d.image.width === 512 && c.d.image.height === 512 && c.d.colorSpace === THREE.SRGBColorSpace &&
    c.d.anisotropy === 4 && c.d.minFilter === THREE.LinearMipmapLinearFilter));
// Move the last live layer onto a retained array after the budget falls.
const last = streaming.at(-1), layer = mixed.layerUniforms(last);
for (const img of streaming.slice(0, -1)) mixed.freeImagery(img);
maxTex = 60;
for (let i = 0; i < 3; i++) { mixed.fill([], null, cam); mixed.trim(); }
check('mixed-size trim keeps the live image', mixed.stats().chunks === 1 && last.chunk === pool[0] &&
  layer.uImgArr.value === pool[0].tex && layer.uImgLayer.value === last.layer && last.layer > 0);
mixed.dispose();

// When the first image itself arrives after the start, even the first
// chunk has to be small. A live preset change must not strand its slots.
{
  maxTex = 200;
  const late = createTerrainBatch({ renderer, perim, index, maxTiles: 100, maxLayers: () => maxTex, aniso: () => 4,
    parent, makeMaterial: () => new THREE.MeshBasicMaterial(), smallAllocations: () => true });
  const live = Array.from({ length: 228 }, () => late.addImagery(tile()));
  check('first in-flight image and full low budget', live.every(img => img && img.chunk.size <= 17) &&
    late.stats().allocated === 228 && !late.addImagery(tile()));
  maxTex = 520;
  const added = Array.from({ length: 352 }, () => late.addImagery(tile()));
  check('low to high can fill every slot without moving live imagery', added.every(Boolean) &&
    late.stats().layers === 580 && live.every(img => img.chunk.owners.get(img.layer) === img));
  const tail = added.at(-1), moved = late.layerUniforms(tail);
  for (const img of [...live, ...added].slice(0, -1)) late.freeImagery(img);
  maxTex = 200;
  for (let i = 0; i < 3; i++) { late.fill([], null, cam); late.trim(); }
  check('high to low moves an occupied tail and releases the unused arrays', late.stats().retired === 0 &&
    late.stats().allocated === 228 && moved.uImgArr.value === tail.chunk.tex && moved.uImgLayer.value === tail.layer &&
    tail.chunk.owners.get(tail.layer) === tail);
  late.dispose();
}

// ---- culling: sphere, then box. A tile with any point of its surface in view stays; wide flat tiles beside the view go
{
  const p2 = new THREE.Group(), c = createTerrainBatch({ renderer, perim, index, maxTiles: 600, maxLayers: () => 4, aniso: () => 4, parent: p2, makeMaterial: (v) => Object.assign(new THREE.MeshBasicMaterial(), { userData: { u: v } }) });
  let shown = 0, kept = 0, all = 0, lost = 0, bySphere = 0;
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 150000), fr = new THREE.Frustum(), M = new THREE.Matrix4(), v = new THREE.Vector3(), sp = new THREE.Sphere();
  for (const [y, hdg, pitch] of [[300, 0, 0], [2900, 40, -8], [6000, 200, -12], [12000, 310, -20], [1500, 90, -60], [900, 130, 25]]) {
    camera.position.set(500, y, -700); camera.rotation.set(pitch / 57.3, hdg / 57.3, 0, 'YXZ'); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    fr.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const size of [40000, 10000, 2500]) for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) {
      const hmax = 200 + 90 * ((i * 7 + j * 3) & 7), hmin = hmax - 180, bskirt = 40, dy = hmax - hmin + bskirt;
      const n = { x0: i * size, z0: j * size, size, hmin, hmax, bskirt, err: 5, parent: { err: 20 }, bslot: 0, uMorph: { value: 1 }, bxf: new THREE.Vector4(), btexel: 1, bimg: null, bsphere: [i * size + size / 2, (hmin - bskirt + hmax) / 2, j * size + size / 2, 0.5 * Math.sqrt(2 * size * size + dy * dy)] };
      c.fill([n], fr, camera.position); const drawn = p2.children.some((m) => m.visible && m.count > 0);
      let seen = false; for (let a = 0; a <= 24 && !seen; a++) for (let b2 = 0; b2 <= 24 && !seen; b2++) for (const h of [hmin, hmax]) seen ||= fr.containsPoint(v.set(n.x0 + size * a / 24, h, n.z0 + size * b2 / 24));
      all++; shown += seen; kept += drawn; if (seen && !drawn) lost++;
      sp.center.set(...n.bsphere); sp.radius = n.bsphere[3]; if (fr.intersectsSphere(sp)) bySphere++;
    }
  }
  check('no tile with a point in view is culled', lost === 0 && shown > 100, `${lost} lost of ${shown} in view`);
  check('the box culls tiles that the sphere keeps', kept < bySphere - 20 && kept < shown * 1.05, `${kept} drawn, ${bySphere} by the sphere alone, ${shown} in view, ${all} tiles`);
}

// ---- the budget of a frame follows the usual frame time, not one long frame ----
{
  const { streamShare } = await import('../src/world-sf/terrain-batch.js'), hz = 1 / 60;
  const after = (...runs) => { const share = streamShare(); let v = 1; for (const [dt, secs] of runs) for (let t = 0; t < secs - 1e-9; t += dt) v = share(dt); return v; };
  const near = (v, want) => Math.abs(v - want) < 0.02;
  check('a steady rate keeps the work of a second', near(after([hz, 3]), 1) && near(after([1 / 120, 3]), 1) && near(after([1 / 30, 3]), 2) && near(after([0.05, 3]), 3), [1 / 60, 1 / 30, 0.05].map((d) => after([d, 3]).toFixed(2)).join(' / '));
  check('one long frame does not multiply the work of the next, and is forgotten 0.3 s later', after([hz, 1], [0.1, 0.1]) < 1.5 && after([hz, 1], [0.05, 0.05]) < 1.3 && near(after([hz, 1], [0.1, 0.1], [hz, 0.3]), 1), after([hz, 1], [0.1, 0.1]).toFixed(2));
  check('slow frames that are over (a pause, a briefing) are forgotten within 0.3 s', near(after([1 / 15, 4], [hz, 0.3]), 1) && near(after([1 / 30, 4], [hz, 0.3]), 1), after([1 / 15, 4], [hz, 0.3]).toFixed(2));
  check('a single fast frame among slow ones takes nothing away', after([0.05, 3], [hz, hz]) > 2.9 && after([0.05, 3], [1 / 240, 1 / 240]) > 2.9, after([0.05, 3], [hz, hz]).toFixed(2));
  { let worst = 9; for (const beat of [[hz, 2 * hz], [hz, hz, 2 * hz], [1 / 120, 1 / 120, 1 / 120, 4 / 120], [hz, hz, hz, hz, hz, 3 * hz]]) { const share = streamShare(); let mine = 0, whole = 0;
      for (let k = 0; k < 900; k++) { const dt = beat[k % beat.length], v = share(dt); if (k >= 120) { mine += v; whole += Math.min(3, Math.max(1, dt * 60)); } } worst = Math.min(worst, mine / whole); }
    check('an uneven rate does not get less done', worst > 0.97, worst.toFixed(2)); }
  { const share = streamShare(); share(NaN); share(-1); share(Infinity); for (let k = 0; k < 30; k++) share(hz); check('a time that is none does not stay', near(share(hz), 1), ''); }
  for (const [f, use] of [['city.js', /^\s*const rate = share\(dt\);[^]*?uploadCredit \+ [^\n]*\* rate\);/m], ['city_trees.js', /^\s*processJobs\(opt\.frameBudgetMs \* share\(dt\)\);/m], ['terrain.js', /^\s*const usual = share\(dt\), rate = omni \? 1 : usual;/m], ['airports.js', /^\s*const rate = share\(dt\);[^]*?draper\.step\(Math\.round\(4000 \* rate\)\)/m]]) {
    const code = readFileSync(new URL(`../src/world-sf/${f}`, import.meta.url), 'utf8');
    check(`${f}: its budget goes by the usual frame, not by the last one`, use.test(code) && code.split('share(dt)').length === 2 && code.split('= streamShare()').length === 2 && !/dt \* 60/.test(code), ''); }
}

let fail = 0;
for (const r of results) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  ' + r.detail : ''}`); }
console.log(`\nterrain-batch: ${results.length - fail}/${results.length} passed`);
if (fail) process.exit(1);
