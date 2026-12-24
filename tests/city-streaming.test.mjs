// The city under a long flight (src/world-sf/city.js, core/caster-batch.js): random courses at 60 to 600 kt over a made-up city of 24 km, with
// connections lost, qualities changed and shadows switched. What is drawn is looked at tile by tile: each one is that tile, on its ground, once;
// no hole where there was a building; its shadow is its own; and what was passed is given back. Run: node tests/city-streaming.test.mjs [seed]
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { net, seconds, cityFiles, noMemory } from './small-world.mjs';
import { createCity } from '../src/world-sf/city.js';
import { detectDevice } from '../src/core/gpu-device.js';
console.warn = console.info = () => {};

const CELLS = 12, N = [CELLS * 4, CELLS * 2, CELLS, CELLS], SIZE = [500, 1000, 2000, 2000];
const mix = (a, b, c) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ground = (x, z) => 40 + 30 * Math.sin(x / 900) + 20 * Math.cos(z / 1300);
const there = (L, i, j) => mix(L, i, j) > (L === 0 ? 0.12 : 0.05);                                   // (a few places have nothing)
let crowd = 1;
/** Tile L i_j: some boxes, as many and as high as its number says. */
function boxes(L, i, j) {
  const n = 1 + Math.floor(mix(i, j, L + 9) ** 3 * [60, 40, 90, 50][L] * crowd), P = new Float32Array(n * 72), A = new Float32Array(n * 48), I = new Uint16Array(n * 36), S = SIZE[L];
  for (let k = 0; k < n; k++) {
    const x = (mix(k, i, j) - 0.5) * (S - 60), z = (mix(k, j, i + 1) - 0.5) * (S - 60), h = 5 + 60 * mix(k + 1, i + L, j), g = new THREE.BoxGeometry(20, h, 20).translate(x, h / 2, z);
    P.set(g.attributes.position.array, k * 72); for (let v = 0; v < 24; v++) { A[(k * 24 + v) * 2] = x; A[(k * 24 + v) * 2 + 1] = z; I.set(g.index.array.map((q) => q + k * 24), k * 36); }
  }
  return { P, A, I, cx: (i + 0.5) * S, cz: (j + 0.5) * S };
}
/** Its vertices where they should be drawn: level 0 by building, the others by vertex; feet a little under the ground. */
const known = new Map();
function placed(L, i, j) {
  const id = `${crowd} ${L} ${i}_${j}`; if (known.has(id)) return known.get(id);
  const { P, A, cx, cz } = boxes(L, i, j), Q = P.slice();
  for (let v = 0; v < P.length / 3; v++) {
    const y = P[v * 3 + 1], own = ground(P[v * 3] + cx, P[v * 3 + 2] + cz), g = L ? own : ground(A[v * 2] + cx, A[v * 2 + 1] + cz);
    Q[v * 3 + 1] = L ? (y < 0.05 ? own - 2 : y + own) : y < 0.05 ? Math.min(own, g) - 1.5 : y + g;
  }
  known.set(id, Q);
  return Q;
}
const same = (a, from, b) => { for (let k = 0; k < b.length; k++) if (Math.abs(a[from + k] - b[k]) > 2e-3) return false; return true; };

function files() {
  net.files.clear(); net.log.length = 0; net.down = false; cityFiles();
  const levels = [0, 1, 2, 3].map((L) => ({ level: L, dir: `l${L}`, placement: L ? 'vertex' : 'anchor', tiles: [] }));
  for (const l of levels) for (let i = 0; i < N[l.level]; i++) for (let j = 0; j < N[l.level]; j++) if (there(l.level, i, j)) l.tiles.push({ i, j, minY: 0, maxY: 65, tris: 12, buildings: 1, minX: i * SIZE[l.level], maxX: (i + 1) * SIZE[l.level], minZ: j * SIZE[l.level], maxZ: (j + 1) * SIZE[l.level] });
  net.files.set('city/index.json', { version: 1, obstacles: { size: 1000, cell: 4, dir: 'obst', tiles: [] }, levels });
  const lost = { p: 0, r: () => 1, full: new Map() };
  net.files.set('.glb', (u) => { const [, L, i, j] = /l(\d)\/(\d+)_(\d+)\.glb$/.exec(u).map(Number); if (lost.r() < lost.p) { const n = lost.full.get(u) || 0; if (n < 2 && lost.r() < 0.3) { lost.full.set(u, n + 1); return noMemory(); } return new TypeError('Failed to fetch'); }   // (no memory for it: asked for twice more, then given up)
    return new Uint32Array([L, i, j, 0]).buffer; });
  return lost;
}
/** The graphics card: takes what is drawn (three's rule: an attribute's array goes up once and then belongs to the page again) and looks at it. */
function card(look, multi) {
  card.big = new Set();
  let target = null;
  return { extensions: { has: (n) => multi && n === 'WEBGL_multi_draw' }, capabilities: { getMaxAnisotropy: () => 8, isWebGL2: true }, shadowMap: { autoUpdate: true, enabled: true }, info: { memory: {} }, initTexture() {}, getContext: () => ({ getExtension: () => null, isContextLost: () => false, getParameter: () => 0 }),
    getRenderTarget: () => target, setRenderTarget(t) { target = t; }, domElement: { clientHeight: 900, addEventListener() {}, removeEventListener() {} }, compileAsync: async () => {},
    render(scene) { scene.traverse((o) => { if (!o.isMesh) return; look(o); for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) if (a && !a.up) { a.up = true; a.wasHalf = !!a.isFloat16BufferAttribute; if (a.count > 2e5) card.big.add(a); a.onUploadCallback?.(); } }); } };
}

/** Layer and seed of a tile's vertices, whole numbers as the files of İstanbul and Türkiye have them. */
const layers = (L, i, j, n) => Uint16Array.from({ length: n * 2 }, (_, k) => (k & 1 ? (k * 7 + i) % 256 : (L * 11 + i * 5 + j + (k >> 5)) % 44));
/** What the card reads: half floats if the attribute said so when its buffer was made (three asks once), else the numbers as they are. */
const asHalf = (a) => a.wasHalf ?? !!a.isFloat16BufferAttribute, read = (a, k) => (asHalf(a) ? THREE.DataUtils.fromHalfFloat(a.array[k]) : a.array[k]);
async function flight(seed, { multi = true, device = 'desktop', minutes = 4, many = 1, windows = false, early = false, odd = false } = {}) {
  if (windows) Object.assign(detectDevice(), { kind: 'desktop', os: 'windows', engine: 'blink', gpu: 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)' });
  let numbers = 0;
  crowd = many; known.clear();
  let q = seed * 7919 + 1; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, span = (a, b) => a + (b - a) * r();
  const lost = files(); lost.r = Math.random = r;                                                        // (the delays too: the same flight every time)
  const plain = new Map(), alive = new Set(); let made = 0;
  const gltf = { async parseAsync(buf) {
    const [L, i, j] = new Uint32Array(buf), b = boxes(L, i, j), g = new THREE.BufferGeometry(); made++;
    g.setAttribute('position', new THREE.BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.P.length), 3)); g.setAttribute('uv1', new THREE.BufferAttribute(b.A, 2)); g.setIndex(new THREE.BufferAttribute(b.I, 1));
    for (const [k, n] of [['aFacade', 2], ['aLayer', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(b.P.length / 3 * n), n));
    g.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(b.P.length / 3 * 4), 4, true));   // (as in the files)
    if (windows) { g.deleteAttribute('aLayer'); g.setAttribute('uv2', new THREE.BufferAttribute(layers(L, i, j, b.P.length / 3), 2)); }
    else if (early && !(odd && L === 3 && (i + j) % 2)) { const a = new THREE.BufferAttribute(new Uint16Array(b.P.length / 3 * 2).fill(0x3c00), 2); a.isFloat16BufferAttribute = true; g.setAttribute('aLayer', a); }   // (İstanbul on Windows: city_material.js asHalves)
    alive.add(g); g.addEventListener('dispose', () => alive.delete(g)); g.tile = `${L} ${i}_${j}`;
    const m = new THREE.Mesh(g), s = new THREE.Group(); m.position.set(b.cx, 0, b.cz); s.add(m); return { scene: s };
  } };
  /** On Windows the numbers go up as half floats (city_material.js asHalves), and are still the file's. */
  const sameLayers = (g, from, L, i, j) => { const a = g.attributes.aLayer, want = layers(L, i, j, boxes(L, i, j).P.length / 3); assert.ok(asHalf(a), `${L} ${i}_${j}: whole numbers for Direct3D 11`); for (let k = 0; k < want.length; k++) if (read(a, from * 2 + k) !== want[k]) assert.fail(`${L} ${i}_${j}: number ${k} is ${read(a, from * 2 + k)}, not ${want[k]}`); numbers++; };
  // a plain tile is looked at while it goes up: afterwards the page has no copy
  const renderer = card((o) => { const t = o.geometry.tile; if (!t || plain.has(o.geometry)) return; const [L, ij] = t.split(' '), [i, j] = ij.split('_').map(Number); assert.ok(same(o.geometry.attributes.position.array, 0, placed(+L, i, j)), `tile ${t} is not on its ground`); if (windows) sameLayers(o.geometry, 0, +L, i, j); plain.set(o.geometry, t); }, multi);
  const start = { x: span(4000, 20000), z: span(4000, 20000) };
  const ctx = { quality: { id: 'high', deviceClass: device, cityLodScale: 1, cityShadows: true, treeDensity: 1, treeDistance: 1 }, renderer, focus: start, playable: !early, terrain: { getHeight: ground }, loader: { gltf } }, c = await createCity(ctx);
  await c.ready;
  const cam = new THREE.PerspectiveCamera(60, 1.7, 1, 1e5), M = new THREE.Matrix4(), key = (L, x, z) => `${L} ${Math.floor(x / SIZE[L])}_${Math.floor(z / SIZE[L])}`;
  const batches = () => { const far = [], shade = []; c.object.traverse((o) => { if (o.name === 'city_far_batch') far.push(o); if (o.name === 'city_shadow_batch') shade.push(o); }); return { far, shade }; };
  const ranges = (b) => b._geometryInfo.filter((g) => g.active !== false);
  /** Every tile that is drawn now: name → its shadow. Each checked against what it should be. */
  function drawn() {
    const seen = new Map(), { far, shade } = batches(), shadows = new Map();
    c.object.traverse((o) => { if (o.isMesh && /^city_L/.test(o.name)) { const t = plain.get(o.geometry); assert.ok(t, `${o.name} never went up`); assert.ok(alive.has(o.geometry), `${t}: drawn after it was thrown away`); assert.ok(!seen.has(t)); seen.set(t, o.castShadow); assert.ok(Math.abs(o.matrixWorld.elements[12] - o.position.x) < 1e-3); } });
    for (const [list, all] of [[far, seen], [shade, shadows]]) for (const b of list) {
      const info = ranges(b); let v = 0, k = 0;                                                         // (no range over another)
      for (const g of [...info].sort((x, y) => x.vertexStart - y.vertexStart)) { assert.ok(g.vertexStart >= v, 'vertices over another tile’s'); v = g.vertexStart + g.reservedVertexCount; } for (const g of [...info].sort((x, y) => x.indexStart - y.indexStart)) { assert.ok(g.indexStart >= k, 'indices over another tile’s'); k = g.indexStart + g.reservedIndexCount; }
      b._instanceInfo.forEach((n, id) => {
        if (!n.active || !n.visible) return;
        b.getMatrixAt(id, M); const L = b.name === 'city_far_batch' ? 3 : 0, t = key(L, M.elements[12], M.elements[14]), [i, j] = t.split(' ')[1].split('_').map(Number), g = b._geometryInfo[n.geometryIndex], want = placed(L, i, j);
        assert.equal(g.vertexCount, want.length / 3, `${b.name} ${t}: another tile's place`); assert.ok(same(b.geometry.attributes.position.array, g.vertexStart * 3, want), `${b.name} ${t}: another tile's shape`);
        if (windows && b.name === 'city_far_batch') sameLayers(b.geometry, g.vertexStart, L, i, j);
        const I = b.geometry.index.array; for (let q = g.indexStart; q < g.indexStart + g.indexCount; q++) assert.ok(I[q] >= g.vertexStart && I[q] < g.vertexStart + g.vertexCount, `${b.name} ${t}: index ${I[q]} outside`);
        if (b.cuts) { const cut = b.cuts.get(id); assert.ok(cut && cut.gid === n.geometryIndex, 'pieces of its own'); let sum = 0; for (let o = 0; o < cut.pieces.length; o += 12) sum += cut.pieces[o + 1]; assert.equal(sum, g.indexCount, `${t}: all of it casts`); }
        assert.ok(!all.has(t), `${t} twice`); all.set(t, true);
      });
    }
    // what the shadows hold: the tiles that are here, and places noted as free
    const held = shade.reduce((n, b) => n + b._instanceInfo.filter((q) => q.active).length, 0), near = [...alive].filter((g) => g.tile[0] === '0').length, st = c.stats.shadowBatch; assert.ok(held <= near, `${held} shadows kept for ${near} tiles`);
    if (shade.length && shade.length === st.parts) assert.equal(shade.reduce((n, b) => n + ranges(b).reduce((k, g) => k + g.reservedVertexCount, 0), 0), st.vertices + st.freeVertices, 'room that nobody knows of');
    return { seen, shadows, shade: shade.some((b) => b.visible) };
  }
  const cellOf = (t) => { const [L, ij] = t.split(' '), [i, j] = ij.split('_').map(Number), f = [4, 2, 1, 1][L]; return `${Math.floor(i / f)}_${Math.floor(j / f)}`; };
  let x = start.x, z = start.z, y = 300, head = span(0, 6.28), turn = 0, v = 100, shadows = true, scale = 1, before = new Map(), most = 0, looks = 0;
  const dt = 1 / 8, look = (steady) => {
    looks++; const { seen, shadows: sh, shade } = drawn(), now = new Map(); for (const t of seen.keys()) (now.get(cellOf(t)) ?? now.set(cellOf(t), []).get(cellOf(t))).push(t);
    for (const [cell, ts] of now) {   // one level over each place
      const L = (t) => +t[0]; for (const t of ts) if (L(t) === 0) { const [i, j] = t.slice(2).split('_').map(Number); assert.ok(!ts.includes(`1 ${i >> 1}_${j >> 1}`), `${t} and the coarser one over it`); } assert.ok(!ts.some((t) => L(t) >= 2) || ts.length === 1, `cell ${cell}: ${ts}`);
    }
    for (const [cell, ts] of before) if (!now.has(cell)) { const [i, j] = cell.split('_').map(Number), far = Math.hypot(Math.max(i * 2000 - x, 0, x - i * 2000 - 2000), Math.max(j * 2000 - z, 0, z - j * 2000 - 2000)); const has = (L, f) => { for (let a = 0; a < f; a++) for (let b = 0; b < f; b++) if (there(L, i * f + a, j * f + b)) return true; return false; }; assert.ok(!has(3, 1) || !has(2, 1) || !has(1, 2) || far / scale > 24000, `cell ${cell} had ${ts} and is empty at ${Math.round(far)} m`); }
    if (steady && shadows) for (const [t, own] of seen) if (t[0] === '0') assert.ok((own ? 1 : 0) + (sh.has(t) && shade ? 1 : 0) === 1, `${t}: ${own} ${sh.has(t)} ${shade}: a tile casts once`);
    for (const t of sh.keys()) assert.ok(seen.has(t), `${t}: a shadow without a building`);
    before = now; most = Math.max(most, alive.size);
    return seen;
  };
  let sent = [];
  if (early) {   // behind the loading screen, while the start waits for the programs: the big buffers, a step at a time, before any tile needs them
    const big = () => { const { far, shade } = batches(); return [...far, ...shade].flatMap((b) => [...Object.values(b.geometry.attributes), b.geometry.index]); };
    cam.position.set(x, ground(x, z) + y, z); cam.updateMatrixWorld(); ctx.early = true; lost.p = 1;                                                  // (nothing arrives meanwhile)
    let most = 0; for (let f = 0, was = card.big.size; f < 14; f++) { c.update(1 / 60, cam); await seconds(1 / 60); const n = card.big.size; most = Math.max(most, n - was); was = n; }
    lost.p = 0; sent = big(); const { far, shade } = batches();
    if (location.search) assert.equal(far.length, 0, '?cityahead=0: with the first far tile'); else {
      assert.equal(far.length, 1, 'the far batch is ready'); assert.ok(shade.length >= 1, 'a part for the shadows too'); assert.ok(sent.length >= 8 && sent.every((a) => a.up), 'every buffer is on the card'); assert.ok(most <= 2, `${most} in one update`);
      assert.deepEqual(Object.entries(far[0].geometry.attributes).map(([k, a]) => [k, a.count, a.itemSize, a.array.constructor.name].join(' ')).sort(), ['aFacade 393216 2 Float32Array', 'aLayer 393216 2 Uint16Array', 'aTint 393216 4 Uint8Array', 'normal 393216 3 Float32Array', 'position 393216 3 Float32Array']);
      assert.equal(far[0].geometry.attributes.aLayer.wasHalf, true, 'half floats, and three was told before the buffer went up');
      assert.equal(far[0]._instanceInfo.length, 0, 'nothing in it to draw'); assert.ok(far[0].geometry.index.array.every((n) => !n));
    }
    ctx.playable = true;
  }
  for (let f = 0; f < minutes * 60 / dt; f++) {
    if (f % 160 === 0) { v = span(30, 310); turn = span(-0.12, 0.12); y = span(60, 2500); }
    if (r() < 0.0008) { x = span(1000, 23000); z = span(1000, 23000); before = new Map(); }                                              // (a new start elsewhere)
    if (r() < 0.002) lost.p = lost.p ? 0 : span(0.1, 1); if (r() < 0.004) lost.p = 0;
    if (r() < 0.001) { shadows = !shadows; c.setQuality({ id: 'high', cityShadows: shadows }); } if (r() < 0.001) { scale = span(0.5, 1.3); c.setQuality({ id: 'high', cityLodScale: scale }); }
    if (x < 1000 || x > 23000 || z < 1000 || z > 23000) head = Math.atan2(12000 - x, -(12000 - z)) + span(-0.4, 0.4); else head += turn * dt;
    x += Math.sin(head) * v * dt; z -= Math.cos(head) * v * dt; cam.position.set(x, ground(x, z) + y, z); cam.rotation.set(0, -head, 0); cam.updateMatrixWorld();
    await seconds(dt); c.update(dt, cam); if (f % 20 === 0) look(false);
  }
  if (early && !location.search) assert.ok(sent.every((a) => !a.isBufferAttribute || a.up) && batches().far[0].geometry.attributes.position === sent[0], 'the buffers that went up behind the loading screen are the ones in use');
  // standing still with the connection back: everything around is there, at its level, with one shadow each
  lost.p = 0; if (!shadows) { shadows = true; c.setQuality({ id: 'high', cityShadows: true }); } scale = 1; c.setQuality({ id: 'high', cityLodScale: 1 });
  for (let f = 0; f < 150 / dt; f++) { await seconds(dt); c.update(dt, cam); }
  const seen = look(true); let near = 0;
  for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[0]; j++) if (there(0, i, j) && Math.hypot(Math.max(i * 500 - x, 0, x - i * 500 - 500), Math.max(j * 500 - z, 0, z - j * 500 - 500)) < 250 && cam.position.y < 400) { near++; assert.ok(seen.has(`0 ${i}_${j}`), `0 ${i}_${j}: missing beside the camera`); }
  for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) { const far = Math.hypot(Math.max(i * 2000 - x, 0, x - i * 2000 - 2000), Math.max(j * 2000 - z, 0, z - j * 2000 - 2000)); if (far > 9000 && far < 25000 && there(3, i, j)) { assert.ok(seen.has(`3 ${i}_${j}`), `3 ${i}_${j}: missing in the distance`); } }
  if (odd) { let own = 0; c.object.traverse((o) => { if (/^city_L3/.test(o.name)) own++; }); assert.ok(own > 0 && c.stats.farBatch.fallbacks > 0, 'a far tile whose numbers lie otherwise in memory draws itself'); } else if (early) assert.equal(c.stats.farBatch.fallbacks, 0);
  const stats = c.stats; assert.ok(alive.size <= seen.size + 60, `${alive.size} tiles kept for ${seen.size} drawn`);
  assert.ok(!windows || numbers > 200, `the numbers of ${numbers} tiles looked at`);
  return { made, most, looks, seen: seen.size, near, stats };
}

const only = +process.argv[2] || 0;
for (const [seed, o] of [[1, {}], [2, {}], [3, { multi: false }], [4, { device: 'phone' }], [5, { many: 14 }], [6, { early: true }], [7, { early: true, odd: true, minutes: 2 }], [8, { early: true, minutes: 1, search: '?cityahead=0' }], [9, { windows: true, minutes: 2 }], [10, { windows: true, early: true, minutes: 2 }]]) {
  if (only && only !== seed) continue;
  globalThis.location = { search: o.search || '', href: 'http://localhost/' };
  try { const r = await flight(seed, o); console.log(`ok  flight ${seed} ${JSON.stringify(o)}: ${r.made} tiles came, ${r.most} at most at a time, ${r.seen} drawn at the end; looked ${r.looks} times`, JSON.stringify(r.stats.farBatch), JSON.stringify(r.stats.shadowBatch)); }
  catch (e) { console.log(`YOK flight ${seed}: ${e.stack.split('\n').slice(0, 4).join('\n    ')}`); process.exitCode = 1; }
}
process.exit();
