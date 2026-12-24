// The city on the ground that is still coming (src/world-sf/city.js with the real src/world-sf/terrain.js): a tile is placed once, and the terrain loads
// its heights from coarse to fine. Here the coarse levels are up to 60 m wrong; the camera jumps 57 km, and the city's files are there first.
// Run: node tests/city-ground.test.mjs
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { net, seconds, makeTerrain, terrainFiles, quality, cityFiles } from './small-world.mjs';
import { createCity, groundToLoad } from '../src/world-sf/city.js';
console.warn = console.info = () => {};

const LEVELS = 9, OFF = [4, 10, 20, 40], AT = { x: 40000, z: 40000 }, SIZE = [500, 1000, 2000, 2000];
const errAt = (L) => (L < LEVELS ? 60 / 2 ** L : 0), size = (L) => 131072 / 2 ** L;
/** A tree that goes down to LEVELS only round AT (whole groups of four); level L lies errAt(L) above the ground, which is at 50 m. */
function ground(missing = () => false) {
  terrainFiles();
  const nodes = [], rows = [], near = (L, i, j) => Math.hypot(Math.max(-65536 + i * size(L) - AT.x, 0, AT.x + 65536 - (i + 1) * size(L)), Math.max(-65536 + j * size(L) - AT.z, 0, AT.z + 65536 - (j + 1) * size(L))) < 6000;
  (function grow(L, i, j) { const kids = L < LEVELS && near(L, i, j); nodes.push([L, i, j, kids ? 1 : 0, kids ? errAt(L) : 0, 0, 200, 0, 0]); if (kids) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) grow(L + 1, 2 * i + a, 2 * j + b); })(0, 0, 0);
  for (const n of nodes) (rows[n[0]] ??= []).push(n);
  const index = net.files.get('terrain/index.json'), bytes = index.tileBytes;
  net.files.set('terrain/index.json', { ...index, nodes });
  net.files.set('.bin', (url, init) => {   // (h/<level>.bin, some tiles of it: their ranks are the order of the index)
    const L = +/h\/(\d+)\.bin$/.exec(url)?.[1], [a, b] = (/bytes=(\d+)-(\d+)/.exec(init?.headers?.Range) || []).slice(1).map(Number); if (!(b > a)) return null;
    if (missing(L)) return null;
    const out = new ArrayBuffer(b + 1 - a), first = a / bytes;
    for (let k = 0; k < out.byteLength / bytes; k++) { const n = rows[L][first + k], wrong = n[3] ? errAt(L) : 0; new Float32Array(out, k * bytes, 2).set([50 + wrong, 0.01]); }
    return out;
  });
}
function city() {
  const t = (L) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => { const n = 2000 / SIZE[L], out = []; for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) { const i = AT.x / SIZE[L] + a * n + p, j = AT.z / SIZE[L] + b * n + q; out.push({ i, j, minY: 0, maxY: 30, tris: 12, buildings: 1, minX: i * SIZE[L], maxX: (i + 1) * SIZE[L], minZ: j * SIZE[L], maxZ: (j + 1) * SIZE[L] }); } return out; }));
  cityFiles();
  net.files.set('city/index.json', { version: 1, obstacles: { size: 1000, cell: 4, dir: 'obst', tiles: [] }, levels: [0, 1, 2, 3].map((L) => ({ level: L, dir: `l${L}`, placement: L ? 'vertex' : 'anchor', tiles: t(L) })) });
  net.files.set('.glb', (u) => new Uint32Array(/l(\d)\/(\d+)_(\d+)\.glb$/.exec(u).slice(1).map(Number)).buffer);
}
/** Starts at 0/0, jumps, waits, and says for every tile that went to the card how far above the ground its house stands. */
async function jump(missing, broken) {
  net.files.clear(); net.log.length = 0; ground(missing); city();
  const stands = new Map(), ctx = { playable: true }, terrain = await makeTerrain(quality('high', 0), ctx);
  if (broken) terrain.pinHeights = async () => { throw new Error('no line'); };
  const gltf = { async parseAsync(buf) {
    const [L, i, j] = new Uint32Array(buf), g = new THREE.BoxGeometry(20, 30, 20).translate(0, 15, 0), o = new THREE.Mesh(g), s = new THREE.Group(), n = g.attributes.position.count;
    g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); for (const [k, m] of [['aFacade', 2], ['aLayer', 2], ['aTint', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * m), m));
    g.tile = `${L} ${i}_${j}`; o.position.set((i + 0.5) * SIZE[L], 0, (j + 0.5) * SIZE[L]); s.add(o); return { scene: s };
  } };
  const renderer = { ...ctx.renderer, extensions: { has: () => false }, shadowMap: { autoUpdate: true }, info: { memory: {} }, compileAsync: async () => {}, getRenderTarget: () => null, setRenderTarget() {}, getContext: () => ({ getExtension: () => null }),
    render: (scene) => scene.traverse((o) => { if (o.geometry?.tile) stands.set(o.geometry.tile, Math.max(...o.geometry.attributes.position.array.filter((_, k) => k % 3 === 1)) - 30 - 50); }) };
  const c = await createCity({ quality: { id: 'high', deviceClass: 'desktop', cityLodScale: 1, cityShadows: false }, renderer, focus: { x: 0, z: 0 }, playable: true, terrain, loader: { gltf } }, { shadows: false });
  await c.ready;
  const cam = new THREE.PerspectiveCamera(60, 1.7, 1, 1e5), fly = async (s) => { for (let t = 0; t < s; t += 1 / 30) { terrain.update(1 / 30, cam); c.update(1 / 30, cam); await seconds(1 / 30); } };
  cam.position.set(0, 300, 0); cam.lookAt(0, 250, -1000); cam.updateMatrixWorld(); await fly(3);
  assert.equal(stands.size, 0, 'nothing is near the start');
  const before = terrain.getHeight(AT.x, AT.z) - 50; assert.ok(before > OFF[1], `the ground there is still coarse (${before} m)`);
  cam.position.set(AT.x, 250, AT.z); cam.lookAt(AT.x, 230, AT.z - 1000); cam.updateMatrixWorld(); await fly(12);
  const st = c.stats, drawn = []; c.object.traverse((o) => { if (/^city_L/.test(o.name)) drawn.push(o.name); });
  return { stands, st, drawn };
}

{   // after a jump every house stands on its ground, in view and behind it
  const { stands, st, drawn } = await jump();
  assert.ok(drawn.length >= 16, `${drawn.length} tiles are drawn`); assert.ok([...stands.keys()].some((k) => k[0] === '0'), 'near ones too');
  for (const [tile, off] of stands) assert.ok(Math.abs(off) <= OFF[+tile[0]] + 0.1, `tile ${tile} stands ${off.toFixed(1)} m above its ground`);
  assert.equal(st.placing, 0, 'none is left waiting');
}

{   // ground that cannot be had keeps no house away
  const { stands, st, drawn } = await jump((L) => L >= 4);
  assert.ok(drawn.length >= 16, `${drawn.length} tiles are drawn`); assert.equal(st.placing, 0);
  assert.ok([...stands.values()].some((off) => off > OFF[0]), '(on what there is)');
}

{   // nor does asking for it that fails
  const { drawn, st } = await jump(undefined, true);
  assert.ok(drawn.length >= 16, `${drawn.length} tiles are drawn`); assert.equal(st.placing, 0, 'none is left waiting');
}

{   // what is asked for: the coarsest tiles that are good enough, and nothing twice
  const node = (L, i, j, heights) => ({ L, x0: i * 1000 / 2 ** L, z0: j * 1000 / 2 ** L, size: 1000 / 2 ** L, err: [30, 6, 3, 0][L], heights: heights ? [] : null, get splits() { return L < 3; }, get children() { return this.kids ??= [0, 1, 2, 3].map((k) => node(L + 1, 2 * i + (k & 1), 2 * j + (k >> 1), false)); } });
  const root = node(0, 0, 0, true), all = { minX: 0, maxX: 1000, minZ: 0, maxZ: 1000 }, corner = { minX: 10, maxX: 200, minZ: 10, maxZ: 200 };
  assert.deepEqual(groundToLoad(root, all, 40), []);
  assert.deepEqual(groundToLoad(root, all, 10).map((n) => n.L), [1, 1, 1, 1]);
  assert.deepEqual(groundToLoad(root, corner, 4).map((n) => [n.L, n.x0, n.z0]), [[2, 0, 0]]);
  for (const n of groundToLoad(root, corner, 4)) n.heights = [];
  assert.deepEqual(groundToLoad(root, corner, 4), []);
  assert.deepEqual(groundToLoad(root, { minX: 1000, maxX: 2000, minZ: 0, maxZ: 1000 }, 0), [], 'beside the map');
}
console.log('PASS the city stands on its ground wherever the camera jumps to'); process.exit(0);   // (the small world's clock never stops)
