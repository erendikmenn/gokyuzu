// A small world for tests of the streaming code: the real src/world-sf modules in Node, with a made-up server (`net`), a card
// that does nothing and a clock of its own (performance.now, setTimeout): it moves when the test lets it (`seconds`), so waits of 3 to
// 60 s take no time and come out the same on a busy machine.
import * as THREE from 'three';
import { inflateSync, gunzipSync } from 'node:zlib';

const realTimeout = globalThis.setTimeout;
let now = performance.now(), timers = [], order = 0, driven = 0;
performance.now = () => now;
globalThis.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++order, at: now + Math.max(0, +ms || 0), run: () => f(...a) }); return order; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
/** Everything that is ready to go on goes on (answers, decoded files: nothing here waits for another thread). */
const settle = async () => { for (let k = 0; k < 25; k++) await new Promise(setImmediate); };
/** The next timer up to `end` runs; false: there is none. */
const next = (end) => { let t = null; for (const o of timers) if (o.at <= end && (!t || o.at < t.at)) t = o; if (!t) return false; timers.splice(timers.indexOf(t), 1); now = Math.max(now, t.at); t.run(); return true; };
/** `s` seconds of the clock. */
export async function seconds(s) {
  const end = now + s * 1000; driven++;
  do await settle(); while (next(end));
  now = end; driven--;
}
// (while the test waits for something else, a world being made for one, the clock goes on from timer to timer)
(async () => { for (;;) { await settle(); if (driven || !next(Infinity)) await new Promise((r) => realTimeout(r, 1)); } })();
globalThis.DecompressionStream = class { constructor(kind) { const parts = []; return new TransformStream({ transform: (c) => { parts.push(c); }, flush: (o) => o.enqueue(new Uint8Array((kind === 'gzip' ? gunzipSync : inflateSync)(Buffer.concat(parts)))) }); } };

globalThis.location ??= { search: '?terrainbatch=0', origin: 'http://localhost', pathname: '/', href: 'http://localhost/' };
/** down: the connection is lost. files: end of the path → its content or (url, options) → content; a content that is an Error is
 *  thrown (as a browser does when the answer does not fit in memory); null: not there. log: every request. delay: ms per request. */
export const net = { down: false, log: [], files: new Map(), delay: 0, asked: (part) => net.log.filter((u) => u.includes(part)).length };
globalThis.fetch = async (url, init) => {
  const u = String(url).split('?')[0];
  net.log.push(u);
  await new Promise((r) => (net.delay ? setTimeout(r, net.delay) : setImmediate(r)));
  if (net.down) throw new TypeError('Failed to fetch');
  for (const [end, v] of net.files) {
    if (!u.endsWith(end)) continue;
    const c = typeof v === 'function' ? v(u, init) : v;
    if (c === null) break;   // (not there after all)
    if (c instanceof Error) throw c;
    return new Response(c instanceof ArrayBuffer || ArrayBuffer.isView(c) || typeof c === 'string' ? c : JSON.stringify(c));
  }
  return new Response('no', { status: 404 });
};
export const noMemory = () => new RangeError('Array buffer allocation failed');
globalThis.createImageBitmap = async () => ({ width: 8, height: 8, close() {} });
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return { drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }; }
};
globalThis.Image = class { set src(v) { this.width = this.height = 8; setImmediate(() => this.onload && this.onload()); } };

/** City: one 2 km cell, tiles on every level (l0: 16 of 500 m), each one building. */
export function cityFiles() {
  const t = (s, i = 0, j = 0) => ({ i, j, minY: 0, maxY: 30, tris: 12, buildings: 1, minX: i * s, maxX: i * s + s, minZ: j * s, maxZ: j * s + s });
  const all = (n) => Array.from({ length: n * n }, (_, k) => [Math.floor(k / n), k % n]);
  net.files.set('atlas/atlas.json', { grid: 1, cell: 8, size: 8, layers: ['a'], images: { albedo: 'a.webp', mat: 'm.webp', nrm: 'n.webp' } });
  for (const f of ['a.webp', 'm.webp', 'n.webp']) net.files.set('atlas/' + f, 'x');
  net.files.set('city/index.json', { version: 1, obstacles: { size: 1000, cell: 4, dir: 'obst', tiles: [] }, levels: [
    { level: 0, dir: 'l0', placement: 'vertex', tiles: all(4).map(([i, j]) => t(500, i, j)) },
    { level: 1, dir: 'l1', placement: 'vertex', tiles: all(2).map(([i, j]) => t(1000, i, j)) },
    { level: 2, dir: 'l2', placement: 'vertex', tiles: [t(2000)] }, { level: 3, dir: 'l3', placement: 'vertex', tiles: [t(2000)] }] });
  net.files.set('.glb', new ArrayBuffer(16));
}
/** A card that draws nothing: enough of a WebGLRenderer for the sky's own pictures and the shadow schedule. draws: how often it was asked. */
export function card() {
  let target = null;
  const r = {
    draws: 0, toneMapping: 0, toneMappingExposure: 1, autoClear: true, coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: false },
    shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false, render() {} }, properties: { get: () => ({}) }, info: { programs: [] }, domElement: { clientHeight: 900, height: 900 },
    capabilities: { getMaxAnisotropy: () => 8, maxTextureSize: 16384 }, extensions: { has: () => false, get: () => null }, state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => target, setRenderTarget(t) { target = t; }, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    render() { r.draws++; }, clear() {}, compile() {}, compileAsync: async (o) => o, initTexture() {},
    getClearColor: (c) => c.set(0), getClearAlpha: () => 1, setClearColor() {}, getPixelRatio: () => 1, getContext: () => ({ isContextLost: () => false, getExtension: () => null, getParameter: () => 0 }),
  };
  return r;
}
export function building() {
  const g = new THREE.BoxGeometry(20, 30, 20).translate(0, 15, 0), s = new THREE.Group();
  g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  s.add(new THREE.Mesh(g));
  return s;
}

/** Terrain: a full tree of `DEPTH` levels, every tile 50 m high. */
export const DEPTH = 5, NS = 67, NV = 65;
const TILE = 8 + NS * NS * 2 + ((NS * NS + 7) >> 3) + NV * NV;
export function terrainFiles() {
  const nodes = [];
  for (let L = 0; L <= DEPTH; L++) for (let j = 0; j < 1 << L; j++) for (let i = 0; i < 1 << L; i++) nodes.push([L, i, j, L < DEPTH ? 1 : 0, 4000 / 4 ** L, 0, 100, 0, 1]);
  net.files.set('terrain/index.json', { rootSize: 131072, rootMinX: -65536, rootMinZ: -65536, tileBytes: TILE, nodes });
  for (const f of ['waves_lo.png', 'waves.png', 'detail.png', 'water_depth.png', '.webp']) net.files.set(f, 'x');
  net.files.set('terrain/index.bin', 'damaged');   // (the game then takes index.json)
  net.files.set('terrain/pins.bin', 'damaged');
  net.files.set('.bin', tileHeights);
}
export function tileHeights() { const b = new ArrayBuffer(TILE); new Float32Array(b, 0, 2).set([50, 0.01]); return b; }
export const quality = (id, imageryMaxLevel, extra = {}) => ({ id, terrainError: 1, imageryMaxLevel, maxImageryTiles: 520, water: 'high', anisotropy: 8, deviceClass: 'desktop', ...extra });
export async function makeTerrain(q, ctx = { playable: true }) {
  const { createTerrain } = await import('../src/world-sf/terrain.js');
  const renderer = { capabilities: { getMaxAnisotropy: () => 8 }, initTexture() {}, domElement: { clientHeight: 900 }, getContext: () => ({}), extensions: { has: () => false } };
  const t = await createTerrain(Object.assign(ctx, { quality: q, renderer, focus: { x: 0, z: 0 }, region: {}, runways: { airports: [] }, landmarks: { landmarks: [] }, packs: {}, loader: {} }));
  await t.ready;
  return t;
}
