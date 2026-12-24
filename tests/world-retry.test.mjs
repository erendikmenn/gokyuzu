// Streamed files that fail in flight come back (core/assets.js retryIn and the layers of src/world-sf that use it): a lost
// connection for as long as it lasts, a moment without memory twice more, a file that is not there never. The real layers on
// a made-up server, with a clock of their own (tests/small-world.mjs).
//   node tests/world-retry.test.mjs [layer]     (without a layer: every one, each in its own process, at the same time)
import * as THREE from 'three';
import { gzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { net, seconds, noMemory, cityFiles, building, terrainFiles, tileHeights, makeTerrain, quality, DEPTH, NS } from './small-world.mjs';
import { retryIn, AssetLoadError } from '../src/core/assets.js';
import { createCity } from '../src/world-sf/city.js';
import { createCityObstacles } from '../src/world-sf/city_obstacles.js';
import { createCityTrees } from '../src/world-sf/city_trees.js';
import { createLandmarks } from '../src/world-sf/landmarks.js';
import { setupLocalGround } from '../src/world-sf/mapexp.js';

const LAYERS = ['rule', 'city', 'obstacles', 'trees', 'landmarks', 'terrain', 'ready', 'visits', 'late'], layer = process.argv[2];
if (!layer) {
  const codes = await Promise.all(LAYERS.map((l) => new Promise((done) => {
    let out = ''; const p = spawn(process.execPath, [process.argv[1], l]);
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
    p.on('close', (code) => { process.stdout.write(out); done(code); });
  })));
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
}
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `: ${info}` : ''}`); };
console.warn = process.env.LOUD ? console.log : () => {};
const camera = (x, y, z) => { const c = new THREE.PerspectiveCamera(60, 1.6, 1, 80000); c.position.set(x, y, z); c.lookAt(x + 100, y - 50, z); c.updateMatrixWorld(true); return c; };
/** Answers `bad` the first `n` times, then `good`. */
const first = (n, bad, good) => () => (n-- > 0 ? (typeof bad === 'function' ? bad() : bad) : typeof good === 'function' ? good() : good);

// ---- the rule
if (layer === 'rule') {
  const rec = {}, lost = Array.from({ length: 12 }, () => retryIn(rec, new TypeError('Failed to fetch')));
  check('a lost connection: asked again for as long as it lasts, at most 75 s apart', lost.every((w) => w > 2000 && w <= 75000) && lost[11] > 40000);
  check('a file that is not there: never', retryIn({}, new AssetLoadError('x', 404)) === null && retryIn({}, new AssetLoadError('x', 403)) === null && retryIn({}, { response: { status: 404 } }) === null);
  check('a server in trouble counts as the connection', retryIn({}, new AssetLoadError('x', 503)) > 0);
  const broken = {}, w = [0, 1, 2, 3].map(() => retryIn(broken, noMemory()));
  check('no memory, damaged: twice more, then never', JSON.stringify(w) === '[3000,30000,null,null]', JSON.stringify(w));
  broken.fails = 0;
  check('(also when a lost connection came between)', retryIn(broken, new TypeError('Failed to fetch')) > 0 && retryIn(broken, noMemory()) === null);
}

// ---- city: the tile comes back AND is drawn
async function city(bad) {
  net.files.clear(); net.log.length = 0; cityFiles();
  const answer = bad(new ArrayBuffer(16));
  net.files = new Map([['l0/1_1.glb', answer], ...net.files]);
  const c = await createCity({ quality: { id: 'low', deviceClass: 'software', cityLodScale: 1 }, renderer: null, focus: { x: 50000, z: 50000 }, playable: true, terrain: { getHeight: () => 0 },
    loader: { gltf: { parseAsync: async () => ({ scene: building() }) } } });
  await c.ready;
  const cam = camera(1000, 200, 1000), drawn = () => { let n = 0; c.object.traverse((o) => { if (o.isMesh && /^city_L0/.test(o.name)) n++; }); return n; };
  let least = 16, was = 0;
  for (let k = 0; k < 160; k++) { c.update(0.5, cam); await seconds(0.5); const d = drawn(); if (was >= 15) least = Math.min(least, d); was = Math.max(was, d); }
  return { drawn: drawn(), loaded: c.stats.loaded, asked: net.asked('l0/1_1.glb'), least };
}
if (layer === 'city') {
  const [a, b, c, d] = [await city((ok) => first(1, noMemory, ok)), await city((ok) => first(6, new TypeError('Failed to fetch'), ok)), await city(() => () => noMemory()), await city((ok) => ok)];
  check('city: a tile that did not fit in memory once is asked for again and drawn', a.drawn === 16 && a.asked === 2, JSON.stringify(a));
  check('city: a tile lost with the connection is drawn once it is back', b.drawn === 16 && b.asked === 7, JSON.stringify(b));
  check('city: its neighbours stay on screen meanwhile', a.least >= 15 && b.least >= 15);
  check('city: a tile that never works costs three requests', c.drawn === 15 && c.asked === 3, JSON.stringify(c));
  check('city: a good tile is asked for once', d.drawn === 16 && d.asked === 1, JSON.stringify(d));
}

// ---- obstacles: one solid of 30 m at (100, 100) in tile 0_0
const solidTile = () => {
  const w = 250, n = 1, b = new ArrayBuffer(24 + 12 + w * w * 2), dv = new DataView(b);
  dv.setUint32(12, n, true); dv.setUint16(20, w, true); dv.setUint16(22, w, true);
  new Float32Array(b, 24, 3).set([100, 100, 30]);
  new Uint16Array(b, 36).fill(1);
  const z = gzipSync(new Uint8Array(b)); return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength);
};
async function obstacles(answer) {
  net.files.clear(); net.log.length = 0; net.files.set('0_0.bin.gz', answer);
  const o = createCityObstacles({ base: 'http://localhost/city/', index: { size: 1000, cell: 4, dir: 'obst', tiles: ['0_0'] }, terrain: { getHeight: () => 0 } });
  for (let k = 0; k < 100; k++) { o.hitTest(100, 5, 100, 2); await seconds(1); }
  return { hits: !!o.hitTest(100, 5, 100, 2), asked: net.asked('0_0.bin'), listed: o.query.keys().length };
}
if (layer === 'obstacles') {
  const a = await obstacles(first(1, noMemory, solidTile)), b = await obstacles(() => noMemory());
  net.files.clear();
  const c = await obstacles(first(5, new TypeError('Failed to fetch'), solidTile));
  check('obstacles: a tile without memory once collides again', a.hits && a.asked === 2, JSON.stringify(a));
  check('obstacles: after a lost connection too', c.hits && c.asked === 6, JSON.stringify(c));
  check('obstacles: one that never works is given up after three requests', !b.hits && b.asked === 3 && b.listed === 0, JSON.stringify(b));
  const DS = globalThis.DecompressionStream; delete globalThis.DecompressionStream;
  const d = await obstacles(solidTile);
  globalThis.DecompressionStream = DS;
  check('obstacles: without DecompressionStream (Safari before 16.4) buildings are solid', d.hits && d.asked === 1, JSON.stringify(d));
}

// ---- trees: 100 a tile, a thinned copy with 30
const treeTile = (n) => { const b = new ArrayBuffer(16 + n * 12), dv = new DataView(b); dv.setUint32(12, n, true); for (let k = 0; k < n; k++) { dv.setFloat32(16 + k * 12, 100 + (k % 10) * 20, true); dv.setFloat32(20 + k * 12, 100 + Math.floor(k / 10) * 20, true); dv.setUint8(25 + k * 12, 40); dv.setUint8(26 + k * 12, k * 2); } return b; };
async function trees({ answer = () => treeTile(100), low = null, raise = 0 }) {
  net.files.clear(); net.log.length = 0; net.delay = 2000;
  net.files.set('low/0_0.bin', () => treeTile(30)); net.files.set('trees/0_0.bin', answer);
  net.files.set('trees.json', { size: 1000, species: ['oak'], tiles: [{ i: 0, j: 0, n: 100 }], refHeight: { oak: 10 } });
  const t = await createCityTrees({ quality: { id: 'low', deviceClass: 'software', treeDensity: low || 1, treeDistance: 1 }, assets: 'http://localhost/a/', base: 'http://localhost/a/city/', getH: () => 0, indexUrl: 'http://localhost/a/city/trees.json',
    packs: low ? { city: { treesLow: [{ dir: 'low', density: 0.3, tiles: 1, trees: 100 }] } } : {},
    loader: { gltf: { loadAsync: async () => { const s = new THREE.Group(); for (const l of [0, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); m.name = `oak_lod${l}`; s.add(m); } return { scene: s }; } } } });
  const cam = new THREE.OrthographicCamera(-2000, 2000, 2000, -2000, 1, 5000); cam.position.set(200, 1000, 200); cam.lookAt(200, 0, 199.99); cam.updateMatrixWorld(true);
  for (let k = 0; k < 160; k++) { t.update(0.5, cam); if (raise && k === raise) t.setQuality({ treeDensity: 1, treeDistance: 1 }); await seconds(0.5); }
  net.delay = 0;
  return { drawn: t.stats.instances, asked: net.asked('/0_0.bin') };
}
if (layer === 'trees') {
  const good = await trees({}), a = await trees({ answer: first(1, noMemory, () => treeTile(100)) }), b = await trees({ answer: () => noMemory() });
  check('trees: a tile without memory once grows after all', good.drawn > 0 && a.drawn === good.drawn && a.asked === 2, JSON.stringify({ good, a }));
  check('trees: one that never works is given up after three requests', b.drawn === 0 && b.asked === 3, JSON.stringify(b));
  const thin = await trees({ low: 0.3 }), mid = await trees({ low: 0.3, raise: 3 }), late = await trees({ low: 0.3, raise: 60 });
  check('trees: the quality raised while a thinned tile is on its way: the full one is asked for', thin.drawn < good.drawn && mid.drawn === good.drawn && late.drawn === good.drawn && mid.asked === 2, JSON.stringify({ thin, mid, late }));
}

// ---- landmarks
if (layer === 'landmarks') {
  let n = 0;
  const def = { id: 'x', name: 'X', heading: 0, origin: { x: 5000, z: 0 }, base: 'terrain', footprint: [[0, 0]], bounds: { min: [-10, 0, -10], max: [10, 10, 10] }, collision: [], lights: [], lods: [{ url: 'l0', maxDist: 1e6 }] };
  const make = async (bad) => {
    n = 0;
    const lm = await createLandmarks({ scene: new THREE.Scene(), focus: { x: 0, z: 0 }, quality: { id: 'low', shadows: false, landmarkLodScale: 1 },
      renderer: { isWebGLRenderer: true, shadowMap: { enabled: false }, domElement: { height: 900 }, capabilities: {}, extensions: { has: () => false } },
      terrain: { getHeight: () => 10, isWater: () => false, levelAt: () => 1 },
      loader: { loadJSON: async () => structuredClone({ landmarks: [def] }), loadGLTF: async () => { if (n++ < bad) throw noMemory(); return { scene: building() }; } } });
    const cam = camera(5000, 60, 200);
    for (let k = 0; k < 120; k++) { lm.update(0.5, cam); await seconds(0.5); }
    return { there: !!lm.items[0].lods[0], shown: lm.items[0].shown, asked: n };
  };
  const real = console.error; console.error = () => {};
  const a = await make(1), b = await make(99);
  console.error = real;
  check('landmarks: a model without memory once is there after all', a.there && a.shown === 0 && a.asked === 2, JSON.stringify(a));
  check('landmarks: one that never works is given up after three requests', !b.there && b.asked === 3, JSON.stringify(b));
}

// ---- terrain
net.files.clear(); terrainFiles();
const under = (t, x, z) => { let L = -1; for (const n of t.nodes.values()) if (n.mesh && n.mesh.visible && n.x0 <= x && n.x0 + n.size > x && n.z0 <= z && n.z0 + n.size > z) L = n.L; return L; };
const X = 30000, Z = 30000;
async function fly(t, secs, until = () => false) { const cam = camera(X, 300, Z); let threw = 0; for (let k = 0; k < secs * 4 && !until(); k++) { try { t.update(1 / 4, cam); } catch { threw++; } await seconds(0.25); } return threw; }
if (layer === 'terrain') {
  const t = await makeTerrain(quality('high', 0)), Real = Float32Array;
  let arm = 1;   // the arrays of one tile's mesh do not fit
  globalThis.Float32Array = new Proxy(Real, { construct(T, a, N) { if (arm && a[0] === NS * NS) { arm--; throw noMemory(); } return Reflect.construct(T, a, N === globalThis.Float32Array ? T : N); } });
  const threw = await fly(t, 60);
  globalThis.Float32Array = Real;
  const stuck = [...t.nodes.values()].filter((n) => n.state === 2 || n.state === 4).length;
  check('terrain: a tile whose mesh did not fit in memory is built later, the frame goes on', arm === 0 && threw === 0 && stuck === 0 && under(t, X, Z) === DEPTH, JSON.stringify({ arm, threw, stuck, level: under(t, X, Z) }));
  const counted = [...t.nodes.values()].filter((n) => n.state === 3).length;
  check('terrain: the count of built tiles stays right', t.stats.loaded === counted, `${t.stats.loaded} / ${counted}`);
}
if (layer === 'terrain') {
  const t = await makeTerrain(quality('high', 0));
  let left = 6; net.files.set('.bin', () => (left-- > 0 ? noMemory() : tileHeights()));
  await fly(t, 60);
  check('terrain: heights that did not fit in memory a few times come after all', under(t, X, Z) === DEPTH, under(t, X, Z));
  net.files.set('.bin', tileHeights);
}
if (layer === 'terrain') {
  const t = await makeTerrain(quality('low', -2));
  net.delay = 1500;
  await fly(t, 200, () => [...t.nodes.values()].filter((n) => n.state === 1 && n.L > 3).length >= 4);
  const flying = [...t.nodes.values()].filter((n) => n.state === 1 && n.L > 3).length;
  t.setQuality(quality('high', 0));
  await fly(t, 60);
  net.delay = 0;
  const bare = [...t.nodes.values()].filter((n) => n.state === 3 && n.img && !n.tex && !n.bimgOwn).length;
  check('terrain: tiles on their way when the quality is raised get their own picture', flying >= 4 && bare === 0, JSON.stringify({ flying, bare }));
}

if (layer === 'ready') {
  const built = async (bad) => { net.files.clear(); terrainFiles(); if (bad) net.files = new Map([['h/0.bin', first(1, noMemory, tileHeights)], ...net.files]); net.log.length = 0; const t = await makeTerrain(quality('high', 0)); return { tiles: [...t.nodes.values()].filter((n) => n.state === 3).length, asked: net.asked('h/0.bin') }; };
  const good = await built(false), late = await built(true);
  check('terrain: the game does not start on the root alone when that came late', good.tiles > 4 && late.asked === good.asked + 1 && late.tiles >= good.tiles, JSON.stringify({ good, late }));
}
if (layer === 'visits') {   // a place seen again and again, each time one failure at every tile
  const seen = new Set(); let arm = false;
  net.files.set('.webp', (u) => { if (arm && !seen.has(u)) { seen.add(u); return noMemory(); } return 'x'; });
  const t = await makeTerrain(quality('high', 0)), levels = [];
  await fly(t, 20); arm = true;
  for (let v = 0; v < 4; v++) { t.setQuality(quality('low', -2)); await fly(t, 5); seen.clear(); t.setQuality(quality('high', 0)); await fly(t, 60); levels.push(under(t, X, Z)); }
  check('terrain: failures long past do not give a tile up', levels[3] === DEPTH && [...t.nodes.values()].every((n) => n.state !== 4), JSON.stringify(levels));
}

// ---- the ground's detail and wave textures, İstanbul's road and coast layer
if (layer === 'late') {
  net.files.set('core_rgb.json', { x0: 0, z0: 0, sizeX: 4096, sizeZ: 4096 }); net.files.set('core_rgb.png', 'x');
  const t = await makeTerrain(quality('high', 0)), shared = {}, ground = setupLocalGround(shared, 'http://localhost/l/', async (picture) => new THREE.Texture(picture)), cam = camera(2000, 500, 0);
  net.log.length = 0; net.down = true;
  const run = async (secs) => { for (let k = 0; k < secs * 2; k++) { ground(cam.position, true, 0.5); t.update(0.5, cam); await seconds(0.5); } };
  await run(60);
  net.down = false; net.log.length = 0;
  await run(100);
  const asked = ['waves.png', 'detail.png', 'core_rgb.png'].map(net.asked);
  check('ground textures and the road layer come after a minute without connection, once each', asked.every((n) => n === 1) && shared.uExpOv0X.value.z > 0, JSON.stringify(asked));
}

console.log(failed ? `${layer}: ${failed} failed` : `${layer}: passed`);
process.exit(failed ? 1 : 0);
