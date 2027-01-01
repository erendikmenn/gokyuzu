// Worker SimHost prerequisites and host (docs/arch/sim-split.md "Worker host"): the host-seeded random-failure
// scheduler, … Run: node tests/sim-worker.test.mjs
// No framework: prints a PASS/FAIL table, exits 1 on failure.
import { createFixedWingModel, createHelicopterModel, FDM, WASM_PATH } from './fdm.mjs';
import { createFixedWingModel as jsFixedWing } from '../src/flight/fixedwing.js';
import { createHelicopterModel as jsHelicopter } from '../src/flight/helicopter.js';
import { readFileSync } from 'node:fs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { newSeed } from '../src/sim/host.js';
import { NS } from '../src/world-sf/terrain-sampler.js';

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail: String(detail) }); }
const SPECS = {};
for (const { id } of AIRCRAFT) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const FLAT = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const model = (id, opts) => (SPECS[id].category === 'helicopter' ? createHelicopterModel : createFixedWingModel)(SPECS[id], opts);
// (section 1 tests failures.js's scheduler itself: fire / _readHost / tick, always on the JS model)
const jsModel = (id, opts) => (SPECS[id].category === 'helicopter' ? jsHelicopter : jsFixedWing)(SPECS[id], opts);

// ---- 1. random failures seeded by the host ------------------------------------------------------------------------
{
  const draws = (id, seed) => {
    const m = jsModel(id, { failureSeed: seed });
    const r = m.failures.random, out = [];
    for (let i = 0; i < 12; i++) { out.push(r.fire('rare', 'cruise')); m.failures.clear(); }
    return { out: out.join(','), source: r.source };
  };
  let same = true, differ = true, auto = true;
  for (const id of Object.keys(SPECS)) {
    const a = draws(id, 12345), b = draws(id, 12345), c = draws(id, 54321), z1 = draws(id, 0), z2 = draws(id, 0);
    if (a.out !== b.out || z1.out !== z2.out) same = false;
    if (a.out === c.out && id !== 'uh60') differ = false;   // (the UH-60 has fewer failure kinds: a repeat is possible)
    if (a.source !== 'auto') auto = false;
  }
  check('failureSeed: two models with the host\'s seed draw the same random failures (5 aircraft × 12 draws, seeds 12345 and 0)', same);
  check('failureSeed: another seed draws another sequence (per aircraft); source stays \'auto\' (seed() would make it \'manual\')', differ && auto);
  const s1 = newSeed(), s2 = newSeed();
  check('newSeed(): 32-bit unsigned integers from the platform CSPRNG', Number.isInteger(s1) && s1 >= 0 && s1 < 2 ** 32 && s1 !== s2, `${s1} ${s2}`);
  // a host without window.__game (the worker): settings and tutorial state through setHost
  const m = jsModel('a320neo', { failureSeed: 7 }), r = m.failures.random;
  r.setHost({ mode: 'realistic', hold: true });
  r._readHost();
  const held = r.mode === 'realistic' && r._hostHold === true;
  r.setHost({ mode: 'off', hold: false });
  r._readHost();
  check('setHost({ mode, hold }): the scheduler reads the host\'s settings instead of window.__game', held && r.mode === 'off' && r._hostHold === false);
  // through tick(): no window.__game here; a held host never fires, a hosted mode fires (realistic, after the 60 s grace)
  const run = (hold) => {
    const f = jsModel('a320neo', { failureSeed: 99 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 200 }, FLAT);   // (cruise: parked has no hazard)
    f.failures.random.setHost({ mode: 'realistic', hold });
    f.failures.random.elapsed = 1e4;
    for (let i = 0; i < 100000 && !f.failures.active.size; i++) f.failures.random.tick(1);
    return f.failures.active.size;
  };
  check('setHost through tick(): a hosted mode fires without window.__game, hold: true never does', globalThis.__game === undefined && run(false) > 0 && run(true) === 0);
}

// ---- 2. three-free world query modules ------------------------------------------------------------------------------
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
/** A synthetic terrain quadtree (levels 0..depth, random heights / water; `holes`: share of nodes without heights). */
function makeTree(seed, depth = 3, holes = 0.3, RX = -5000, RZ = -3000, ROOT = 16384) {
  const r = rng(seed), nodes = new Map();
  const make = (L, i, j, parentHas) => {
    const size = ROOT / (1 << L);
    const has = L === 0 || (parentHas && r() > holes);
    const n = { L, i, j, size, x0: RX + i * size, z0: RZ + j * size, children: null, heights: null, hBase: 0, hScale: 0, wbits: null };
    if (has) {
      n.heights = new Uint16Array(NS * NS).map(() => Math.floor(r() * 4000));
      n.hBase = -20 + r() * 50; n.hScale = 0.05 + r() * 0.1;
      n.wbits = new Uint8Array((NS * NS + 7) >> 3).map(() => Math.floor(r() * 256));
    }
    nodes.set(`${L}/${i}/${j}`, n);
    if (L < depth) { n.children = []; for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) n.children.push(make(L + 1, 2 * i + di, 2 * j + dj, has)); }
    return n;
  };
  return { root: make(0, 0, 0, true), nodes, RX, RZ, ROOT };
}
{
  const { createHeightSampler, sampleNode } = await import('../src/world-sf/terrain-sampler.js');
  const T = makeTree(3), S = createHeightSampler(T.root, T.RX, T.RZ, T.ROOT), r = rng(9);
  // reference: walk from the root every time (no lastNode cache), interpolate by hand
  const deepest = (x, z) => {
    let n = T.root;
    for (;;) {
      if (!n.children) return n;
      const c = n.children.find((k) => x >= k.x0 && x < k.x0 + k.size && z >= k.z0 && z < k.z0 + k.size);
      if (!c || !c.heights) return n;
      n = c;
    }
  };
  let bad = 0, badRef = 0, badWater = 0, outside = true;
  for (let k = 0; k < 20000; k++) {
    // neighbouring points in a row (exercises the lastNode start) and jumps
    const x = k % 7 ? T.RX + (k * 37.3 % T.ROOT) : T.RX + r() * T.ROOT, z = k % 7 ? T.RZ + ((k * 11.7) % T.ROOT) : T.RZ + r() * T.ROOT;
    const n = deepest(x, z);
    if (S.nodeAt(x, z) !== n || S.getHeight(x, z) !== sampleNode(n, x, z)) bad++;
    // independent reference: the rendered triangle (diagonal (i, j)–(i+1, j+1)) through generic barycentrics, and the
    // nearest sample's water bit from an unpacked bit string (MSB first)
    const d = n.size / 64, gx = Math.min(Math.max((x - n.x0) / d, 0), 64), gz = Math.min(Math.max((z - n.z0) / d, 0), 64);
    const i = Math.min(Math.floor(gx), 63), j = Math.min(Math.floor(gz), 63);
    const H = (a, b) => n.hBase + n.heights[(b + 1) * NS + (a + 1)] * n.hScale;
    const tri = gz - j >= gx - i ? [[i, j], [i, j + 1], [i + 1, j + 1]] : [[i, j], [i + 1, j], [i + 1, j + 1]];
    const [[x1, z1], [x2, z2], [x3, z3]] = tri, det = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
    const l1 = ((z2 - z3) * (gx - x3) + (x3 - x2) * (gz - z3)) / det, l2 = ((z3 - z1) * (gx - x3) + (x1 - x3) * (gz - z3)) / det;
    const ref = l1 * H(x1, z1) + l2 * H(x2, z2) + (1 - l1 - l2) * H(x3, z3);
    if (Math.abs(S.getHeight(x, z) - ref) > 1e-6 * (1 + Math.abs(ref))) badRef++;
    const wi = Math.min(Math.max(Math.round((x - n.x0) / d), 0), 64), wj = Math.min(Math.max(Math.round((z - n.z0) / d), 0), 64);
    const bit = (wj + 1) * NS + (wi + 1), byte = n.wbits[Math.floor(bit / 8)].toString(2).padStart(8, '0');
    if (S.isWater(x, z) !== (byte[bit % 8] === '1')) badWater++;
  }
  // eviction / late arrival: the cached last answer must not survive a node losing its heights or children gaining them
  const leafy = [...T.nodes.values()].find((q) => q.L === 3 && q.heights);
  const px = leafy.x0 + leafy.size / 2, pz = leafy.z0 + leafy.size / 2;
  const before = S.nodeAt(px, pz) === leafy;
  const saved = leafy.heights; leafy.heights = null;
  const evicted = S.nodeAt(px, pz) !== leafy && S.nodeAt(px, pz).L < 3;
  leafy.heights = saved;
  const back = S.nodeAt(px, pz) === leafy;
  check('terrain-sampler: heights = an independent triangle reference, water = the nearest sample\'s bit; eviction / reload of the cached node', badRef === 0 && badWater === 0 && before && evicted && back, `${badRef} heights, ${badWater} water bits differ`);
  if (S.getHeight(T.RX - 1, 0) !== 0 || S.isWater(T.RX - 1, 0) !== true || S.nodeAt(T.RX + T.ROOT, 0) !== null) outside = false;
  check('terrain-sampler: nodeAt = the deepest node with heights (cached walk = walk from the root), 20,000 points', bad === 0 && outside, `${bad} differ`);
}
{
  const { createObstacleRaster, tileKey } = await import('../src/world-sf/obstacle-raster.js');
  const tiles = new Map(), touched = [], missed = [];
  const raster = new Uint16Array(250 * 250); raster[10 * 250 + 20] = 2;   // cell (20, 10) → solid 1
  tiles.set(tileKey(1, 0), { solids: new Float32Array([0, 0, 5, 1100, 50, 30]), raster, n: 2, w: 250, x0: 1000, z0: 0, ground: new Float32Array(2).fill(NaN) });
  const q = createObstacleRaster(tiles, { size: 1000, cell: 4, getH: (x, z) => x / 100, touch: (t) => touched.push(t), miss: (i, j, k) => missed.push(k) });
  const top = q.heightAt(1082, 42), none = q.heightAt(1000, 0), miss = q.heightAt(-5, 5);
  check('obstacle-raster: cell top = terrain(anchor) + topRel, touch on a hit, miss(i, j, key) without a tile; hitTest', top === 11 + 30 && none === -Infinity && miss === -Infinity && touched.length === 2 && missed[0] === '-1_0' && q.hitTest(1082, 40, 42, 2) === 'bina' && q.hitTest(1082, 45, 42, 2) === null, `${top}`);
}
{
  const { composeQueries } = await import('../src/sim/world-query.js');
  const runways = { airports: [{ icao: 'TEST', runways: [{ id: '09/27', width: 45, ends: [{ x: 0, z: 0 }, { x: 3000, z: 0 }] }] }] };
  const solid = { heightAt: (x) => (x < 100 ? 50 : -Infinity), hitTest: (x) => (x < 100 ? 'bina' : null) };
  const bridge = { heightAt: (x) => (x < 200 ? 80 : -Infinity), spanAt: (x, z, o) => Object.assign(o, x < 200 ? { bottom: 60, top: 80 } : { bottom: -Infinity, top: -Infinity }), hitTest: () => 'köprü' };
  const w = composeQueries({ getHeight: () => 7, isWater: (x) => x > 5000 }, [solid, bridge], runways);
  const a = { ...w.getObstacleSpan(50, 0) }, b = { ...w.getObstacleSpan(150, 0) }, c = { ...w.getObstacleSpan(500, 0) };
  const tall = { heightAt: (x) => (x < 30 ? 120 : -Infinity), hitTest: () => null };
  const groundedSpan = { heightAt: (x) => (x > 900 && x < 1000 ? 40 : -Infinity), spanAt: (x, z, o) => Object.assign(o, x > 900 && x < 1000 ? { bottom: -Infinity, top: 40 } : { bottom: -Infinity, top: -Infinity }), hitTest: () => null };
  const w2 = composeQueries({ getHeight: () => 0, isWater: () => false }, [tall, bridge, groundedSpan], runways);
  const d = { ...w2.getObstacleSpan(10, 0) }, e = { ...w2.getObstacleSpan(950, 0) };
  check('world-query getObstacleSpan: a building taller than the deck is solid; a spanAt layer answering a solid counts as solid',
    d.bottom === -Infinity && d.top === 120 && e.bottom === -Infinity && e.top === 40);
  check('world-query composeQueries: ground / water / runwayAt / obstacle height, span (solid under a deck, deck alone, nothing), hit order',
    w.getGroundHeight(1, 2) === 7 && w.isWater(6000, 0) && w.runwayAt(10, 20).id === '09/27' && !w.isOnRunway(10, 30) && w.getObstacleHeight(50, 0) === 80
    && a.bottom === 60 && a.top === 80 && b.bottom === 60 && b.top === 80 && c.top === -Infinity && w.hitTest(50, 0, 0, 1) === 'bina' && w.hitTest(500, 0, 0, 1) === 'köprü');
}
{
  const { Colliders } = await import('../src/world-sf/colliders.js');
  const c = new Colliders();
  c.addCircle(10, 10, 5, 0, 30, 'kule');
  const box = c.addBox(200, 0, 0, 20, 5, 0, 8, 'uçak');
  c.addPolygon([[100, 100], [140, 100], [140, 130], [100, 130]], 0, 25, 'terminal');
  c.items[c.items.length - 1].ground = () => 4;   // (an airport building: relative to the terrain under its anchor)
  const okH = c.heightAt(10, 10) === 30 && c.heightAt(120, 110) === 29 && c.heightAt(300, 300) === -Infinity;
  const okHit = c.hitTest(10, 20, 14, 1) === 'kule' && c.hitTest(10, 40, 10, 1) === null && c.hitTest(200, 5, 0, 1) === 'uçak';
  box.off = true;
  check('colliders.js: tallest top (with a terrain-relative item), sphere hits, an `off` item ignored', okH && okHit && c.hitTest(200, 5, 0, 1) === null && c.heightAt(200, 0) === -Infinity);
  const { createCollision } = await import('../src/world-sf/landmark-collision.js');
  const L = createCollision(() => 2);
  L.addBox(0, 50, 0, 10, 50, 10, 0, 'kule');                         // grounded tower 0..100
  L.addBox(300, 60, 0, 200, 2, 10, 0, 'köprü');                      // floating deck 58..62, spans several 128 m cells
  L.addCapsule(0, 10, 500, 0, 90, 500, 3, 'direk');                 // grounded mast
  const s1 = { ...L.spanAt(0, 0) }, s2 = { ...L.spanAt(300, 0) };
  check('landmark-collision.js: grounded vs floating extents, a primitive over several cells hit once, capsule top',
    s1.bottom === -Infinity && s1.top === 100 && s2.bottom === 58 && s2.top === 62 && L.heightAt(0, 500) === 93 && L.hitTest(300, 60, 0, 1) === 'köprü' && L.hitTest(300, 40, 0, 1) === null && L.hitTest(0, 50, 0, 1) === 'kule');
  L.addBox(600, 50, 0, 3, 1, 10, Math.PI/2, 'eğim', 0.5); // local +Z runs along world +X
  const slope = L.spanAt(606, 0);
  check('sloped box queries follow the deck, including sphere contacts normal to its faces and at its end',
    slope.bottom === 52 && slope.top === 54 && L.heightAt(606,0) === 54 &&
    L.hitTest(606,55.1,0,1) === 'eğim' && L.hitTest(606,55.2,0,1) === null &&
    L.hitTest(606,50.9,0,1) === 'eğim' && L.hitTest(611,56,0,1) === 'eğim' && L.hitTest(611,56.1,0,1) === null);
}

// ---- 3. the worker's world mirror: fed from the page's stores, answers like them --------------------------------------
/** A page-side world built like createSFWorld's, from the real store modules, with the same query hooks. */
async function makePageWorld(seed) {
  const { createHeightSampler, exportNode, dropNode } = await import('../src/world-sf/terrain-sampler.js');
  const { createObstacleRaster, exportTile, tileKey } = await import('../src/world-sf/obstacle-raster.js');
  const { Colliders } = await import('../src/world-sf/colliders.js');
  const { createCollision, exportHeights, exportPrims } = await import('../src/world-sf/landmark-collision.js');
  const { composeQueries } = await import('../src/sim/world-query.js');
  const r = rng(seed), T = makeTree(seed, 4, 0.25, -8000, -8000, 16384);
  const S = createHeightSampler(T.root, T.RX, T.RZ, T.ROOT);
  const tq = { kind: 'tree', RX: T.RX, RZ: T.RZ, ROOT: T.ROOT, sink: null, snapshot: () => [...T.nodes.values()].filter((n) => n.heights).map(exportNode) };
  const terrain = { ...S, query: tq, evict(n) { if (tq.sink) tq.sink(dropNode(n)); n.heights = null; n.wbits = null; }, load(n, h) { n.heights = h.heights; n.wbits = h.wbits; n.hBase = h.hBase; n.hScale = h.hScale; if (tq.sink) tq.sink(exportNode(n)); } };
  // airports: colliders as addAirport makes them (terrain-relative buildings, jet bridges, towers) + parked aircraft
  const coll = new Colliders();
  const meta = { origin: [500, -300], buildings: [], jetbridges: [], structures: [] };
  for (let k = 0; k < 40; k++) { const x = r() * 3000, z = r() * 3000; meta.buildings.push({ poly: [[x, z], [x + 40, z], [x + 40, z + 25], [x, z + 30]], anchor: [x, z], h: 10 + r() * 30, name: `bina ${k}` }); }
  for (let k = 0; k < 10; k++) { const x = r() * 3000, z = r() * 3000; meta.jetbridges.push({ c: [[x, z], [x + 20, z + 5], [x + 30, z + 20]] }); }
  for (let k = 0; k < 5; k++) meta.structures.push({ collide: [r() * 3000, r() * 3000, 6, 40], name: 'kule' });
  meta.structures.push({ collide: [1500, 1500, 6, 40], collide_extra: [[1505, 1500, 12, 30, 45]], name: 'kule' });   // off-axis ring (LTFM tray)
  coll.addAirport(meta, { terrain });
  const parked = [];
  for (let k = 0; k < 30; k++) parked.push(coll.addBox(500 + r() * 3000, -300 + r() * 3000, r() * 6, 20, 15, 1 + r() * 2, 8, 'park halindeki uçak'));
  const airports = { heightAt: (x, z) => coll.heightAt(x, z), hitTest: (x, y, z, rr) => coll.hitTest(x, y, z, rr), query: coll.query, parked };
  // city: 1 km raster tiles, LRU by touch, loads on a miss (here: synchronously, from a generated set)
  const tiles = new Map(), avail = new Map(), loads = [];
  const makeTile = (i, j) => {
    const w = 250, n = 60, raster = new Uint16Array(w * w), solids = new Float32Array(n * 3);
    for (let s = 0; s < n; s++) { solids[s * 3] = i * 1000 + r() * 1000; solids[s * 3 + 1] = j * 1000 + r() * 1000; solids[s * 3 + 2] = 5 + r() * 80; }
    for (let c = 0; c < raster.length; c += 1 + Math.floor(r() * 9)) raster[c] = 1 + Math.floor(r() * n);
    return { solids, raster, n, w, x0: i * 1000, z0: j * 1000, ground: new Float32Array(n).fill(NaN), used: 0 };
  };
  for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) if (r() < 0.6) avail.set(tileKey(i, j), [i, j]);
  const cq = {
    kind: 'raster', size: 1000, cell: 4, sink: null, keys: () => [...avail.keys()],
    snapshot: () => [...tiles].map(([k, t]) => exportTile(k, t)),
    touch(k) { const t = tiles.get(k); if (t) t.used++; },
    load(i, j) { const k = tileKey(i, j); if (!avail.has(k) || tiles.has(k)) return; loads.push(k); tiles.set(k, makeTile(i, j)); if (cq.sink) cq.sink(exportTile(k, tiles.get(k))); },
    evict(k) { tiles.delete(k); if (cq.sink) cq.sink({ t: 'ct', k, drop: true }); },
  };
  for (const [k, [i, j]] of avail) if (r() < 0.5) tiles.set(k, makeTile(i, j));
  const raster = createObstacleRaster(tiles, { size: 1000, cell: 4, getH: (x, z) => terrain.getHeight(x, z), touch: (t) => { t.used++; }, miss: () => {} });
  const city = { heightAt: raster.heightAt, hitTest: raster.hitTest, query: cq };
  // landmarks: towers, decks and masts; rebuilt on demand
  let lc = null;
  const lq = { kind: 'prims', sink: null, snapshot: () => [exportPrims(lc)] };
  const buildLandmarks = () => {
    lc = createCollision((x, z) => terrain.getHeight(x, z));
    for (let k = 0; k < 25; k++) { const x = -6000 + r() * 12000, z = -6000 + r() * 12000; lc.addBox(x, 40 + r() * 60, z, 10 + r() * 30, 5 + r() * 40, 8 + r() * 30, r() * 6, `yapı ${k}`); }
    for (let k = 0; k < 10; k++) { const x = -6000 + r() * 12000, z = -6000 + r() * 12000; lc.addCapsule(x, 5 + r() * 100, z, x + r() * 300, 5 + r() * 100, z + r() * 300, 1 + r() * 4, `kablo ${k}`); }
    for (let k = 0; k < 10; k++) { const x = -6000 + r() * 12000, z = -6000 + r() * 12000, g = terrain.getHeight(x, z); lc.addBox(x, g + 60, z, 80, 3, 15, r() * 6, `köprü ${k}`, (k-5)*0.05); }   // floating decks
    if (lq.sink) lq.sink({ t: 'lm', lazy: () => exportPrims(lc) });
  };
  buildLandmarks();
  const landmarks = { heightAt: (x, z) => lc.heightAt(x, z), spanAt: (x, z, o) => lc.spanAt(x, z, o), hitTest: (x, y, z, rr) => lc.hitTest(x, y, z, rr), query: lq, rebuild: buildLandmarks,
    raise(by) { const moved = new Set(lc.prims.keys()); for (const p of lc.prims) { if (p.t === 0) lc.setBoxY(p, p.cy + by); else lc.setCapsuleY(p, p.ay + by, p.by + by); } if (lq.sink) lq.sink({ t: 'ly', lazy: () => exportHeights(lc, moved) }); } };
  const empty = { heightAt: () => -Infinity, spanAt: (x, z, out = {}) => Object.assign(out, { bottom: -Infinity, top: -Infinity }), hitTest: () => null, query: { kind: 'empty', snapshot: () => [] } };
  const runways = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));
  const layers = [airports, city, landmarks, empty];
  const hot = () => [...lc.prims.map((p) => (p.t === 0 ? [p.cx, p.cz] : [p.ax, p.az])), ...runways.airports.flatMap((ap) => ap.runways.map((rw) => [(rw.ends[0].x + rw.ends[1].x) / 2, (rw.ends[0].z + rw.ends[1].z) / 2]))];
  return { terrain, layers, runways, tiles, loads, T, hot, ...composeQueries(terrain, layers, runways) };
}
/** Every query at n points, page vs mirror: number of differences (first one in `first`). */
function compareWorlds(a, b, seed, n = 6000) {
  const r = rng(seed);
  let diff = 0, first = '';
  const hits = { obst: 0, span: 0, hit: 0, water: 0, rw: 0 };
  const same = (x, y) => (Object.is(x, y) || (typeof x === 'object' && x && y && x.bottom === y.bottom && x.top === y.top) || (x && y && x.id !== undefined && x.id === y.id));
  for (let k = 0; k < n; k++) {
    // a third of the points next to the landmarks and runways (else most answers would be empty on both sides)
    const h = k % 3 === 0 && a.hot ? a.hot()[Math.floor(r() * a.hot().length)] : null;
    const x = h ? h[0] + (r() - 0.5) * 120 : -8000 + r() * 16000, z = h ? h[1] + (r() - 0.5) * 120 : -8000 + r() * 16000;
    const y = h ? a.getGroundHeight(x, z) + r() * 120 : r() * 150, rad = r() * 20;
    const q = [
      ['getGroundHeight', a.getGroundHeight(x, z), b.getGroundHeight(x, z)], ['isWater', a.isWater(x, z), b.isWater(x, z)],
      ['isOnRunway', a.isOnRunway(x, z), b.isOnRunway(x, z)], ['getObstacleHeight', a.getObstacleHeight(x, z), b.getObstacleHeight(x, z)],
      ['getObstacleSpan', { ...a.getObstacleSpan(x, z) }, { ...b.getObstacleSpan(x, z) }], ['hitTest', a.hitTest(x, y, z, rad), b.hitTest(x, y, z, rad)],
    ];
    if (q[3][1] > -Infinity) hits.obst++;
    if (q[4][1].bottom > -Infinity) hits.span++;
    if (q[5][1]) hits.hit++;
    if (q[1][1]) hits.water++;
    if (q[2][1]) hits.rw++;
    for (const [name, va, vb] of q) if (!same(va, vb)) { diff++; if (!first) first = `${name}(${x.toFixed(1)}, ${z.toFixed(1)}): ${JSON.stringify(va)} vs ${JSON.stringify(vb)}`; }
  }
  const few = Object.entries(hits).filter(([, v]) => v < 20).map(([k]) => k);   // (each answer kind seen often enough)
  if (few.length && !first) { diff++; first = `too few non-empty answers: ${few.join(', ')} ${JSON.stringify(hits)}`; }
  return { diff, first, hits };
}
{
  const { createWorldFeed, createWorldMirror } = await import('../src/sim/world-query.js');
  const page = await makePageWorld(21);
  const feed = createWorldFeed(page), mirror = createWorldMirror();
  const ship = () => { const { msgs, transfer } = feed.flush(); const copy = structuredClone(msgs, { transfer }); mirror.apply(copy); mirror.report(); return msgs.length; };
  const n0 = ship();
  const c0 = compareWorlds(page, mirror.world, 1);
  check('world mirror: after the first flush every query answers as the page\'s world (6,000 points × 6 queries)', feed && c0.diff === 0, c0.first || `${n0} messages, non-empty answers ${JSON.stringify(c0.hits)}`);
  {   // the off-axis tower ring ([1505, 1500, 12, 30, 45] + origin [500, -300]) at a point only it covers (the axis
      // cylinder [1500, 1500, 6, 40] is 14 m away): hit at 35 m, free at 20 m, top = ground at the tower's anchor + 45
    const px = 2014, pz = 1200, g = page.terrain.getHeight(2000, 1200);
    const ring = (w) => [w.hitTest(px, g + 35, pz, 0) === 'kule', w.hitTest(px, g + 20, pz, 0) !== 'kule', w.getObstacleHeight(px, pz)];
    const P = ring(page), M = ring(mirror.world);
    check('world mirror: an off-axis tower ring (collide_extra) hits at 35 m, not at 20 m, tops at ground + 45 (page and mirror)',
      P[0] && P[1] && page.layers[0].heightAt(px, pz) === g + 45 && M[0] && M[1] && M[2] === P[2] && P[2] >= g + 45,
      JSON.stringify({ P, M, g, airports: page.layers[0].heightAt(px, pz) }));
  }
  // changes: terrain tiles out / in (one evicted and reloaded between flushes), city tiles in / out, parked aircraft
  // off, a landmark rebuild
  const withH = [...page.T.nodes.values()].filter((nd) => nd.L >= 2 && nd.heights && !(nd.children || []).some((c) => c.heights));
  const saved = withH.slice(0, 12).map((nd) => ({ nd, h: { heights: nd.heights.slice(), wbits: nd.wbits.slice(), hBase: nd.hBase, hScale: nd.hScale } }));
  for (const { nd } of saved) page.terrain.evict(nd);
  page.terrain.load(saved[0].nd, saved[0].h);   // (out and in again before the flush: coalesced)
  const cityQ = page.layers[1].query;
  for (const k of [...page.tiles.keys()].slice(0, 5)) cityQ.evict(k);
  cityQ.load(3, 3); cityQ.load(-2, 4); cityQ.load(0, 0);
  const { setColliderOff } = await import('../src/world-sf/colliders.js');
  for (const it of page.layers[0].parked.slice(0, 10)) setColliderOff(it, true);
  setColliderOff(page.layers[0].parked[0], false);
  page.layers[2].rebuild();
  const owner = page.layers[0].parked[0].owner;   // colliders added after the snapshot (an airport finishing its props)
  for (let k = 0; k < 8; k++) owner.addBox(600 + k * 300, 200, k, 20, 15, 1, 8, 'park halindeki uçak');
  owner.addAirport({ origin: [-4000, -4000], buildings: [{ poly: [[0, 0], [60, 0], [60, 60], [0, 60]], anchor: [0, 0], h: 45, name: 'hangar' }], jetbridges: [], structures: [] }, { terrain: page.terrain });
  const n1 = ship();
  const c1 = compareWorlds(page, mirror.world, 2);
  check('world mirror: terrain tiles out / in (coalesced), city tiles in / out, parked aircraft switched off / on, landmark rebuild, colliders added after the snapshot', c1.diff === 0, c1.first || `${n1} messages`);
  page.layers[2].rebuild(); page.layers[2].raise(3); page.layers[2].raise(2);   // (heights after a rebuild in one flush, read when it leaves)
  const n2 = ship(), c3 = compareWorlds(page, mirror.world, 4);
  check('world mirror: landmarks at new heights (finer terrain) after a rebuild', n2 === 2 && c3.diff === 0, c3.first || `${n2} messages`);
  // query-driven streaming: the mirror's misses load on the page, its hits are reported for the LRU
  const before = page.loads.length;
  for (let k = 0; k < 2000; k++) mirror.world.getObstacleHeight(-6000 + k * 6, -5900 + k * 5.9);
  const rep = mirror.report();
  feed.onReport(rep);
  ship();
  // (a solid's ground is memoized in a Float32Array at its first query, and that first answer is the unrounded value:
  // page and mirror memoize at their own first query, so both are warmed first; same rule as in-thread)
  compareWorlds(page, mirror.world, 3);
  const c2 = compareWorlds(page, mirror.world, 3);
  check('world mirror: obstacle misses in the worker load the tile on the page (then mirrored), hits are reported for the LRU', rep && rep.missed.length > 0 && rep.touched.length > 0 && page.loads.length > before && c2.diff === 0, c2.first || `${rep && rep.missed.length} missed, ${rep && rep.touched.length} touched, ${page.loads.length - before} loaded`);
  const flat = { terrain: { query: { kind: 'const', height: 4, water: false }, getHeight: () => 4, isWater: () => false }, layers: [], runways: page.runways };
  const m2 = createWorldMirror(); m2.apply(createWorldFeed(flat).flush().msgs);
  check('world mirror: the flat placeholder terrain; a world part without a query hook → no feed (in-thread fallback)', m2.world.getGroundHeight(1, 2) === 4 && !m2.world.isWater(0, 0) && createWorldFeed({ terrain: { getHeight() {} }, layers: [] }) === null);
  // a city tile in and out between two flushes: only the drop goes; an item without a desc keeps the indices; after
  // stop() the hooks are inert
  const [k0] = [...page.tiles.keys()];
  cityQ.evict(k0); const ij = k0.split('_').map(Number); cityQ.load(ij[0], ij[1]); cityQ.evict(k0);
  const f3 = feed.flush();
  const ctMsgs = f3.msgs.filter((m) => m.t === 'ct' && m.k === k0);
  mirror.apply(structuredClone(f3.msgs, { transfer: f3.transfer }));
  const { applyItem, Colliders } = await import('../src/world-sf/colliders.js');
  const cc = new Colliders(); applyItem(cc, { t: 'co', desc: null, anchor: null, off: false }, null); applyItem(cc, { t: 'co', desc: ['addCircle', 0, 0, 5, 0, 10, 'kule'], anchor: null, off: false }, null);
  feed.stop();
  owner.addBox(0, 0, 0, 10, 10, 0, 5, 'x'); page.layers[2].rebuild(); cityQ.load(5, 5);
  check('world feed: tile in → out between flushes coalesces to the drop; an item without a desc keeps the indices; inert after stop()',
    ctMsgs.length === 1 && ctMsgs[0].drop && !mirror.world.layers && cc.items.length === 2 && cc.items[1].index === 1 && cc.heightAt(0, 0) === 10 && feed.pending === 0);
}
// the page's real hooks (terrain.js / city_obstacles.js / landmarks.js / airports_props.js run only in a browser): their
// call sites are where the mirror needs them
{
  const fs = await import('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/world-sf/${f}`, import.meta.url), 'utf8');
  const terrain = src('terrain.js'), city = src('city_obstacles.js'), lm = src('landmarks.js'), props = src('airports_props.js');
  const decode = terrain.slice(terrain.indexOf('function decodeHeights'), terrain.indexOf('async function loadPinPack'));
  const pin = terrain.slice(terrain.indexOf('async function loadPinPack'), terrain.indexOf('async function loadPinPack') + 2500);
  const unload = terrain.slice(terrain.indexOf('function unloadNode'), terrain.indexOf('function unloadNode') + 1200);
  const ok = /querySink\(exportNode\(n\)\)/.test(decode) && /n\.pinned = true;\s*\n\s*if \(querySink\) querySink\(exportNode\(n\)\)/.test(pin)
    && unload.indexOf('querySink(dropNode(n))') >= 0 && unload.indexOf('querySink(dropNode(n))') < unload.indexOf('releaseArrayBuffer(n.heights.buffer)')
    && /tiles\.set\(k, [^\n]*\n\s*if \(query\.sink\) query\.sink\(exportTile/.test(city) && /tiles\.delete\(oldK\);\s*\n\s*if \(query\.sink\)/.test(city)
    && /if \(query\.sink\) query\.sink\(\{ t: 'lm'/.test(lm) && /setColliderOff\(c, !keep\)/.test(props) && !/c\.off = !keep/.test(props);
  check('world feed hooks in place: terrain decode / pin pack / unload (before the release), city tile in / evict, landmark rebuild, props off', ok);
}

// ---- 4. the worker host (Node worker_threads, the same simulation side as the browser's worker) -----------------------
const { Worker } = await import('node:worker_threads');
const { startWorkerHost } = await import('../src/sim/worker-host.js');
const { createHash } = await import('node:crypto');
/** A worker_threads Worker with the Web Worker surface the host uses. */
// the worker side runs the suite's flight models too (GK_FDM=wasm: init { fdm } with the .wasm path); a worker that
// does not (a silent JS fallback would pass on the JS-recorded hashes) fails the run
async function startHost(o) {
  const host = await startWorkerHost({ worker: nodeWorker(), fdm: WASM_PATH, ...o });
  if (host.fdm !== FDM) throw new Error(`sim worker runs ${host.fdm} models, the suite ${FDM}${host.fdmError ? `: ${host.fdmError}` : ''}`);
  return host;
}
function nodeWorker() {
  const w = new Worker(new URL('./sim-worker-node.mjs', import.meta.url));
  w.unref();
  return {
    postMessage: (m, t) => w.postMessage(m, t),
    set onmessage(f) { w.on('message', (data) => f({ data })); },
    addEventListener: (type, f) => { if (type === 'error') w.on('error', f); },
    terminate: () => w.terminate(),
  };
}
// Recorded on Apple silicon. V8's sin, cos and exp differ in the last bit from processor to processor (and from one Node to the next: CI's
// 22 and 24 disagree), so elsewhere a flight has another hash. Worker = in-thread holds everywhere and is always checked.
const RECORDED_HERE = process.platform === 'darwin' && process.arch === 'arm64';
if (!RECORDED_HERE) console.log(`SKIP  the recorded hashes: they are of darwin arm64, this is ${process.platform} ${process.arch}`);
const asRecorded = (hash, gold) => { if (!/^[0-9a-f]{12}$/.test(gold)) throw new Error('no recorded hash'); return !RECORDED_HERE || hash.slice(0, 12) === gold; };
const RECORDED = RECORDED_HERE ? 'recorded' : '(not compared here) recorded';
const TEST_WORLD = (waterX) => ({ module: new URL('./sim-worker-world.mjs', import.meta.url).href, export: 'makeWorld', args: ['sf', 4, waterX] });
// the base commit's "Assist off" hashes (tests/assist.test.mjs, 21c5220): mode 'never', first 12 hex; the fixed-wing
// runs re-recorded after the physics audit fixes (docs/flight/fizik-denetimi.md: ground effect, sideslip drag, AB fuel,
// rudder roll sign / 737 Cnb, tail-first touchdown); the helicopter's in the air with the heading that follows the pedals
// Node 22.24.0 on Apple silicon, recorded independently at 771aac46.
// Keep the original reference for newer V8 builds and compare both
// transports to the in-thread simulation on every platform.
const apple22 = RECORDED_HERE && process.versions.node.startsWith('22.')
  ? JSON.parse(readFileSync(new URL('./fixtures/sim-worker-darwin-arm64-node22.json', import.meta.url), 'utf8'))
  : null;
const BASE_HASHES = apple22?.base ?? {
  // The airborne runs engage the autopilot (HDG) at tick 1200. Re-recorded with its energy management; the traces are the
  // previous ones up to there. Fighters differ from the engagement on (no -1 g pushover any more), the airliners from the
  // first descent with some excess speed (ticks 1380 and 1988: the new descent and speedbrake laws, started down with 0.8 g at least).
  // The A320's are re-recorded with the published rate of climb and gear times (JS = WASM), the 737's with the published rate of climb.
  // Fixed wing in the air: re-recorded with the right pedal turning the nose right (tests/pedals.test.mjs); with the pedals left alone
  // the 18 flights are the ones before. 'a320neo ground' and 'f35 ground' (and the A320's Assist-on run) changed with them: they take off, and the
  // pedals act from the lift-off on; the run along the ground is the same.
  // On the ground (all but the 737's then): re-recorded with the pedal that fades before it rolls the aircraft over (tests/wing-tip.test.mjs); with the pedals
  // left alone, with the flight assist on and in the air 120 flights of the eight types are the ones before to the last bit.
  // The F-16's, the A320's and the 737's on the ground (and the A320's Assist-on run) with the wheels of their models, as the game flies them.
  // The 737's on the ground once more: with its thrust still on the pedal's limit lets go from 3° of sideslip on, not from 1.5° (wing-tip).
  'a320neo ground': '11968b62b7d9', 'a320neo air': '5a611152fe60', 'b737 ground': 'f0e43f956e47', 'b737 air': '32ac9b815970',
  'f16 ground': '6b97d5afe9a9', 'f16 air': 'ce0846810ede', 'f22 ground': '023688e116cc', 'f22 air': '6b6a8493c7f8',
  'uh60 ground': '9aa6b3553d79', 'uh60 air': '1513c2053266',
  // NF-5A (JS = WASM), ground re-recorded with the wheels, the nozzle lip and the tailplane tips where the USAF three-view
  // has them (docs/aircraft/nf5-veri.md 1.1, tests/nf5-tail.test.mjs), and with its pedal fading on the ground as the other fighters' does
  'nf5 ground': 'e5f857f9a6e8', 'nf5 air': 'bbddef29282d',
  'kaan ground': 'd112921e3bad', 'kaan air': '5c25b5488780',
  // F-35 re-recorded with its own flight model (was the F-16's)
  'f35 ground': '92613a9a2eb8', 'f35 air': 'f352188a2900',
  // F-4E 2020: with the gear and structure points of the data sheet; to re-record when the model's replace them
  'f4 ground': '6fe3432b92a2', 'f4 air': 'ae333dbe986d',
};
// the Assist-on runs' and the route flight's hashes, recorded with the JS model (first 12 hex; the fixed-wing ones
// re-recorded with the autopilot's energy management; the route flight, A/THR off, climbs without waiting for the route's
// speed): with GK_FDM=wasm they
// anchor these checks to JS even once both sides run the WASM core
// 'a320neo ground' starts on KSFO 01L: off a runway a push no longer gives take-off power. Re-recorded for the new start
// only, from there the model before that change flies the same hash.
const ASSIST_ON_HASHES = apple22?.assist ?? { 'a320neo ground': 'deb2412cd9ae', 'f16 air': 'a812b8fac996', 'uh60 air': '3cf058196104' };
const ROUTE_HASH = apple22?.route ?? '093fca9cd3ba';
/** The "Assist off" run of tests/assist.test.mjs (mode 'never'): f = the model (in-thread) or a FlightView (worker). */
async function assistOffRun(id, air, f, { step, after = async () => {} }) {
  const r = rng(id.length * 7 + (air ? 1 : 0));
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: air ? 0.6 : 0, brake: 0 };
  const h = createHash('sha256');
  for (let i = 0; i < 60 * 60; i++) {
    if (f.pendingThrottle != null) { inp.throttle = f.pendingThrottle; if (f.clearPendingThrottle) f.clearPendingThrottle(); else f.pendingThrottle = null; }
    if (i % 20 === 0) { inp.pitch = (r() - 0.45) * 0.6; inp.roll = (r() - 0.5) * 0.5; inp.yaw = (r() - 0.5) * 0.3; }
    if (i % 90 === 0) inp.throttle = Math.min(1, Math.max(0, inp.throttle + (r() - 0.3) * 0.4));
    if (i === 1200 && f.command) f.command('autopilot');
    step(inp);
    await after(inp);
    h.update(`${f.position.x},${f.position.y},${f.position.z},${f.quaternion.x},${f.quaternion.w},${f.throttle},${f.crashed}`);
    if (f.crashed) break;
  }
  return h.digest('hex');
}
{
  const { makeWorld } = await import('./sim-worker-world.mjs');
  const world = makeWorld('sf', 4, 3000);
  const startOf = (id, air) => (air ? { x: 0, z: 0, heading: 0.3, altitude: 600, speed: SPECS[id].spawnSpeed } : { x: 0, z: 0, heading: 0 });
  for (const shared of [false, true]) {
    const host = await startHost({ world: null, testWorld: TEST_WORLD(3000), shared });
    const rowsOut = [];
    let allOk = true;
    const t0 = performance.now();
    for (const id of Object.keys(SPECS)) for (const air of [false, true]) {
      // in-thread (the model) vs the worker (the view), same inputs
      const m = model(id);
      m.reset(startOf(id, air), world);
      const hThread = await assistOffRun(id, air, m, { step: (inp) => m.step(1 / 60, inp, world) });
      const v = await host.create({ spec: SPECS[id] }, {});
      v.reset(startOf(id, air));
      await host.flush();
      let lever = null;
      const hWorker = await assistOffRun(id, air, v, {
        step: (inp) => { if (lever !== inp) { lever = inp; host.setLever(inp); } host.step(1 / 60, inp); },
        after: () => host.flush(),
      });
      const key = `${id} ${air ? 'air' : 'ground'}`;
      const ok = hThread === hWorker && asRecorded(hWorker, BASE_HASHES[key]);
      if (!ok) allOk = false;
      rowsOut.push(`${key} ${hWorker.slice(0, 12)}${ok ? '' : ` ≠ ${hThread.slice(0, 12)} / ${BASE_HASHES[key]}`}`);
    }
    const ms = performance.now() - t0;
    check(`Worker host (${host.transport}): the ${rowsOut.length} "Assist off" runs give the in-thread and ${RECORDED} hashes, byte for byte`, allOk, `${(ms / 1000).toFixed(1)} s; ${rowsOut.filter((x) => x.includes('≠')).join('; ') || rowsOut.map((x) => x.split(' ').pop()).join(' ')}`);

    // R after a gear-up takeoff. The render following the reset reply may
    // precede the next physics step, including when the game is paused.
    for (const id of ['a320neo', 'b737']) {
      const plane = await host.create({ spec: SPECS[id] }, {});
      plane.reset(startOf(id, true), null, { gearDown: false });
      await host.flush();
      host.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: .5, brake: 0 });
      await host.flush();
      const tick = host.tick;
      const wasUp = !plane.visual.onGround && plane.visual.gear === 0;
      let onReply = null;
      function capture() {
        const vis = plane.visual;
        onReply = { ground: plane.onGround, visual: vis.onGround, gear: vis.gear, speed: vis.wheelSpeed, wheels: [...vis.gearCompression] };
      }
      plane.reset(startOf(id, false));
      host.afterSync(capture);
      await host.flush();
      check(`Worker host: ${id} first runway snapshot has seated wheels (${host.transport})`,
        wasUp && host.tick === tick && onReply?.ground && onReply.visual && onReply.gear === 1 && onReply.speed === 0 &&
        onReply.wheels.length === 3 && onReply.wheels.every(c => c === .35), JSON.stringify(onReply));
      onReply = null;
      plane.reset(startOf(id, true), null, { gearDown: false });
      host.afterSync(capture);
      await host.flush();
      check(`Worker host: ${id} first airborne snapshot has retracted wheels (${host.transport})`,
        host.tick === tick && onReply?.ground === false && !onReply.visual && onReply.gear === 0 &&
        onReply.wheels.length === 3 && onReply.wheels.every(c => c === 0), JSON.stringify(onReply));
    }

    host.stop();
  }

  // Assist on (events, pendingThrottle, assist commands from the model itself): the same flight through both hosts
  {
    const host = await startHost({ world: null, testWorld: TEST_WORLD(3000), shared: false });
    const diffs = [], rw = runwayEnds(world.runways).find((e) => e.name === 'KSFO 01L');
    const from = (id, air) => (air ? startOf(id, air) : { x: rw.px + rw.dx * 60, z: rw.pz + rw.dz * 60, heading: rw.course });   // (on a runway: nowhere else does a push give take-off power)
    for (const [id, air] of [['a320neo', false], ['f16', true], ['uh60', true]]) {
      const m = model(id);
      m.reset(from(id, air), world); m.setAssist(true);
      const evT = []; m.on('assist', (e) => evT.push(e.type));
      const hThread = await assistOffRun(id, air, m, { step: (inp) => m.step(1 / 60, inp, world) });
      const v = await host.create({ spec: SPECS[id] }, {});
      v.reset(from(id, air)); v.setAssist(true);
      const evW = []; v.on('assist', (e) => evW.push(e.type));
      await host.flush();
      let lever = null;
      const hWorker = await assistOffRun(id, air, v, {
        step: (inp) => { if (lever !== inp) { lever = inp; host.setLever(inp); } host.step(1 / 60, inp); },
        after: () => host.flush(),
      });
      const gold = ASSIST_ON_HASHES[`${id} ${air ? 'air' : 'ground'}`];
      if (hThread !== hWorker || evT.join() !== evW.join() || !asRecorded(hThread, gold)) diffs.push(`${id} ${hThread.slice(0, 12)}/${hWorker.slice(0, 12)} (JS ${gold}) ev ${evT.length}/${evW.length}`);
    }
    check(`Worker host: Assist on (its events, its lever moves) flies the in-thread flight, event for event, and the ${RECORDED} hashes of the JS model`, diffs.length === 0, diffs.join('; ') || 'a320neo ground, f16 air, uh60 air');

    // events: the handler reads the model as of its emit; commands apply without a step; failInject's provisional answer
    const v = await host.create({ spec: SPECS.a320neo }, {});
    v.reset(startOf('a320neo', true));
    await host.flush();
    let seen = null;
    v.on('failure', (e) => { seen = { kind: e.kind, on: e.on, has: v.failures.has(e.kind) }; });
    await host.flush();
    const ans = v.failures.inject('fire', { engine: 0 });
    const ans2 = v.failures.inject('nosuch');
    await host.flush();
    check('Worker host: an event reaches the view handler with the model state of its emit; inject answers provisionally', ans === true && ans2 === false && seen && seen.kind === 'fire' && seen.on === true && seen.has === true, JSON.stringify({ ans, ans2, seen }));

    // reset: a barrier (steps are dropped until its snapshot), afterSync runs once the view shows it
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
    for (let i = 0; i < 30; i++) host.step(1 / 60, inp);
    await host.flush();
    const tickBefore = host.tick;
    v.reset({ x: 500, z: -200, heading: 1 });
    let atSync = null;
    host.afterSync(() => { atSync = { x: v.position.x, z: v.position.z, ground: v.onGround }; });
    host.step(1 / 60, inp);   // dropped: the reset is on its way
    await host.flush();
    check('Worker host: reset is a barrier (a step before its snapshot is dropped, the tick stays) and afterSync sees the reset aircraft', tickBefore > 0 && host.tick === tickBefore && atSync && Math.abs(atSync.x - 500) < 1e-6 && Math.abs(atSync.z + 200) < 1e-6, JSON.stringify({ tickBefore, tick: host.tick, atSync }));

    // a command with no step (paused / crashed): applied and published at once
    const flaps0 = v.flapsIndex, tick0 = host.tick;
    v.command('flapsDown');
    await host.flush();
    const flaps1 = v.flapsIndex;
    check('Worker host: a command without a step is applied and in the view after its result', flaps1 === flaps0 + 1 && host.tick === tick0, `flapsIndex ${flaps0} → ${flaps1}`);

    // a failing message (an unknown aircraft) answers like a result: create rejects, the old view goes on stepping
    let err = null;
    try { await host.create({ spec: { id: 'nosuch' } }, {}); } catch (e) { err = e; }
    const t1 = host.tick;
    host.step(1 / 60, inp);
    await host.flush();
    check('Worker host: a failed create rejects and leaves no barrier behind (the previous aircraft steps on)', err && host.errors === 1 && host.tick === t1 + 1 && host.view === v, `${err && err.message.split('\n')[0]}; tick ${t1} → ${host.tick}`);
    host.stop();
  }

  // pipelined, as in the browser (no flush per step: up to 2 steps in flight, the rest of the dt merged): the sim
  // clock still adds up, the helicopter's collective hold keeps the page's lever (no pilot input seen), no errors
  for (const shared of [false, true]) {
    const host = await startHost({ world: null, testWorld: TEST_WORLD(3000), shared });
    const v = await host.create({ spec: SPECS.uh60 }, {});
    v.reset(startOf('uh60', true)); v.setAssist(true);
    await host.flush();
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
    host.setLever(inp);
    let posted = 0, writes = 0, last = inp.throttle;
    for (let i = 0; i < 1200; i++) {
      if (v.pendingThrottle != null) { inp.throttle = v.pendingThrottle; v.clearPendingThrottle(); }
      if (i === 60) v.command('autopilot');   // (coupled: the AFCS writes the collective lever every step)
      host.step(1 / 60, inp); posted += 1 / 60;
      host.frame();
      if (inp.throttle !== last) { writes++; last = inp.throttle; }
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 4));   // (a burst of 4 frames: steps wait, their dt merges)
    }
    await host.flush();
    host.step(0, inp);   // (the dt still merged waiting: posted with the next step)
    await host.flush();
    const simTime = host.f64[host.layout.slotBase[0] + 2];
    // (a worker lagging > 0.1 s behind, e.g. on a loaded machine, drops dt at the step clamp: counted, so it adds up)
    check(`Worker host (${host.transport}) pipelined: the merged dt adds up to the frames' dt (less the clamp's counted drop), the coupled AFCS drives the page lever and stays on (no phantom pilot input), no errors`, Math.abs(simTime + host.droppedDt - posted) < 1e-6 && host.droppedDt < 5 && host.errors === 0 && !v.crashed && v.autopilot.on && writes > 100 && Math.abs(v.throttle - inp.throttle) < 0.05, `AP ${v.autopilot.on}; sim ${simTime.toFixed(4)} s + dropped ${host.droppedDt.toFixed(4)} s / frames ${posted.toFixed(4)} s, ${writes} lever writes, lever ${inp.throttle.toFixed(3)} model ${v.throttle.toFixed(3)}`);
    host.stop();
  }

  // the lever under latency, at the worker core: a step posted before the page saw the model's lever write carries
  // the old lever; the model gets its own written value (else it reads a pilot input), a new lever is the pilot's
  {
    const { createSimWorker } = await import('../src/sim/worker-core.js');
    const loadFdm = (src) => import('../src/flight/wasm-load.js').then((m) => m.loadWasmFactories(src, (p) => readFileSync(p)));
    let ready = null;
    const core = createSimWorker((m) => { if (m.t === 'ready') ready = m; }, { loadSpec: async (id) => SPECS[id], loadWorld: async () => world, loadFdm });
    let id = 1;
    const send = (m) => core.onMessage({ id: id++, ...m });
    await send({ t: 'init', buffer: null, world: {}, fdm: WASM_PATH });
    if (!ready || ready.fdm !== FDM) throw new Error(`worker core runs ${ready && ready.fdm} models, the suite ${FDM}${ready && ready.fdmError ? `: ${ready.fdmError}` : ''}`);
    await send({ t: 'create', aircraft: 'uh60', contacts: [], failureSeed: 1 });
    await send({ t: 'cmd', name: 'reset', args: [startOf('uh60', true)] });
    const seen = [];
    const step0 = core.model.step.bind(core.model);
    core.model.step = (dt, inp, w) => { seen.push(inp.throttle); step0(dt, inp, w); };
    const inp = (thr) => ({ pitch: 0, roll: 0, yaw: 0, throttle: thr, brake: 0 });
    for (let i = 0; i < 10; i++) await send({ t: 'step', dt: 1 / 60, input: inp(0.6) });   // (the page never saw a write)
    await send({ t: 'cmd', name: 'command', args: ['autopilot'] });
    const n0 = seen.length;
    for (let i = 0; i < 30; i++) await send({ t: 'step', dt: 1 / 60, input: inp(0.6) });   // stale: the page lags
    const stale = seen.slice(n0 + 1);
    const written = stale.filter((x) => x !== 0.6).length, apHeld = core.model.autopilot.on;
    await send({ t: 'step', dt: 1 / 60, input: inp(0.83) });   // the pilot moves it
    check('Worker core: a step carrying the page\'s stale lever gets the model\'s written lever; a new lever value is the pilot\'s', written === stale.length && apHeld === true && seen[seen.length - 1] === 0.83, `${written}/${stale.length} stale steps substituted; AP held ${apHeld}; pilot ${seen[seen.length - 1]}`);
  }

  // init { fdm }: a core that does not load leaves the JS models and says why; re-creating frees the previous WASM model
  {
    const host = await startWorkerHost({ worker: nodeWorker(), world: null, testWorld: TEST_WORLD(3000), shared: false, fdm: '/nonexistent/gokyuzu.wasm' });
    const v = await host.create({ spec: SPECS.a320neo }, {});
    const fellBack = host.fdm === 'js' && /nonexistent/.test(host.fdmError || '') && !!v;
    host.stop();
    let freed = 'skipped (JS models)';
    if (WASM_PATH) {
      const { createSimWorker } = await import('../src/sim/worker-core.js');
      const loadFdm = (src) => import('../src/flight/wasm-load.js').then((m) => m.loadWasmFactories(src, (p) => readFileSync(p)));
      const core = createSimWorker(() => {}, { loadSpec: async (id) => SPECS[id], loadWorld: async () => world, loadFdm });
      let id = 1;
      const send = (m) => core.onMessage({ id: id++, ...m });
      await send({ t: 'init', buffer: null, world: {}, fdm: WASM_PATH });
      await send({ t: 'create', aircraft: 'a320neo', contacts: [], failureSeed: 1 });
      const m1 = core.model;
      await send({ t: 'create', aircraft: 'uh60', contacts: [], failureSeed: 1 });
      freed = core.model !== m1 && m1._w.h === 0 && core.model._w.h !== 0;
    }
    check('Worker host: init { fdm } that does not load answers fdm \'js\' with the reason (the models stay JS); a re-create frees the previous WASM model',
      fellBack && freed !== false, `fdm ${host.fdm} (${(host.fdmError || '').slice(0, 60)}); re-create: ${freed === true ? 'old handle freed' : freed}`);
  }

  // a failing WASM core (a trap; a world callback thrown through it: model.poisoned) is fatal: the worker drops model and
  // core and refuses what follows; the page's host fails once (onFail), terminates the worker and takes no late result.
  // (A stand-in core: the JS model with a step that traps.)
  {
    const { createSimWorker } = await import('../src/sim/worker-core.js');
    const trapping = (make, how) => (spec, o) => {
      const m = make(spec, o);
      m.dispose = () => { throw new Error('dispose called on a failed core'); };
      const step0 = m.step.bind(m);
      let n = 0;
      m.step = (...a) => { if (++n < 5) return step0(...a); if (how === 'poison') { m.poisoned = true; throw new Error('world callback'); } throw new WebAssembly.RuntimeError('unreachable'); };
      return m;
    };
    const loadFdm = (how) => async () => ({ fixedWing: trapping(jsFixedWing, how), helicopter: trapping(jsHelicopter, how) });
    const results = [];
    for (const how of ['trap', 'poison']) {
      // the worker side alone
      const posts = [];
      const core = createSimWorker((m) => posts.push(m), { loadSpec: async (id) => SPECS[id], loadWorld: async () => world, loadFdm: loadFdm(how) });
      let id = 1;
      const send = (m) => core.onMessage({ id: id++, ...m });
      await send({ t: 'init', buffer: null, world: {}, fdm: 'stand-in' });
      await send({ t: 'create', aircraft: 'a320neo', contacts: [], failureSeed: 1 });
      await send({ t: 'cmd', name: 'reset', args: [startOf('a320neo', true)] });
      for (let i = 0; i < 6; i++) await send({ t: 'step', dt: 1 / 60, input: { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 } });
      await send({ t: 'ping' });
      const errs = posts.filter((m) => m.t === 'error');
      const coreOk = errs.length === 3 && errs[0].fatal === 1 && !errs[1].fatal && !errs[2].fatal && core.model === null && posts.filter((m) => m.t === 'res' && m.step).length === 4;
      // through the page's host (an in-process stand-in worker)
      const fake = { onmessage: null, terminated: false, postMessage(m) { queueMicrotask(() => wcore.onMessage(m)); }, terminate() { this.terminated = true; } };
      const wcore = createSimWorker((m) => queueMicrotask(() => fake.onmessage && fake.onmessage({ data: m })), { loadSpec: async (id) => SPECS[id], loadWorld: async () => world, loadFdm: loadFdm(how) });
      const err = console.error; console.error = () => {};
      let fails = 0, errs0 = -1, errs1 = -1, host = null;
      try {
        host = await startWorkerHost({ worker: fake, world: null, testWorld: { stand: 'in' }, shared: false, fdm: 'stand-in' });
        host.onFail = () => { fails++; };
        const v = await host.create({ spec: SPECS.a320neo }, {});
        v.reset(startOf('a320neo', true));
        await host.flush();
        const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
        for (let i = 0; i < 6; i++) { host.step(1 / 60, inp); await host.flush(); }
        // late messages from the worker after the failure (a fatal again, a result): taken no more
        errs0 = host.errors;
        fake.onmessage({ data: { t: 'error', id: 9999, step: 1, fatal: 1, message: 'late' } });
        fake.onmessage({ data: { t: 'res', id: 10000, seq: 1e6, header: [0, 0, 0, 0] } });
        errs1 = host.errors;
      } finally { console.error = err; }
      const hostOk = host.fdm === 'wasm' && fails === 1 && fake.terminated && errs0 >= 1 && errs1 === errs0;
      results.push(`${how}: core ${coreOk} (${errs.map((e) => (e.fatal ? 'fatal' : 'error')).join(' ')}), host ${hostOk} (fdm ${host.fdm}, onFail ×${fails}, terminated ${fake.terminated}, errors ${errs0}→${errs1})`);
      if (!coreOk || !hostOk) results.bad = true;
    }
    check('Worker: a failing WASM core (trap / a world callback thrown through it) is fatal: model and core dropped, later messages refused; the host fails once and terminates the worker', !results.bad, results.join('; '));
    // the real core: a world callback that throws marks the WASM model poisoned (fdm-wasm.mjs gokyuzu_world), and the
    // worker core reports it fatal
    let real = 'skipped (JS models)';
    if (WASM_PATH) {
      const posts = [];
      let calls = 0;
      const bad = { ...world, getGroundHeight: (x, z) => { if (++calls > 50) throw new Error('mirror store'); return world.getGroundHeight(x, z); } };
      const loadFdmReal = (src) => import('../src/flight/wasm-load.js').then((m) => m.loadWasmFactories(src, (p) => readFileSync(p)));
      const core = createSimWorker((m) => posts.push(m), { loadSpec: async (id) => SPECS[id], loadWorld: async () => bad, loadFdm: loadFdmReal });
      let id = 1;
      const send = (m) => core.onMessage({ id: id++, ...m });
      await send({ t: 'init', buffer: null, world: {}, fdm: WASM_PATH });
      await send({ t: 'create', aircraft: 'a320neo', contacts: [], failureSeed: 1 });
      const m = core.model;
      await send({ t: 'cmd', name: 'reset', args: [startOf('a320neo', true)] });
      for (let i = 0; i < 60 && core.model; i++) await send({ t: 'step', dt: 1 / 60, input: { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 } });
      const fatal = posts.filter((p) => p.t === 'error' && p.fatal);
      real = m.poisoned === true && fatal.length === 1 && /mirror store/.test(fatal[0].message) && core.model === null;
    }
    check('Worker: a world callback that throws through the real WASM core poisons the model and is fatal', real !== false, `${real === true ? 'model.poisoned, fatal: 1' : real}`);
  }

  // route mirroring: the page owns the route, the worker sequences it; the same flight and the same sequencing as in-thread
  {
    const { createRoute } = await import('../src/nav/route.js');
    const fly = async (f, step, route) => {
      const r = rng(5);
      const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.8, brake: 0 };
      const h = createHash('sha256');
      const seqs = [];
      for (let i = 0; i < 60 * 90; i++) {
        if (i === 60) f.engageNav();
        if (i === 1800) route.add(9000, -9000);   // a page edit mid-flight: the structure, not the sequencing
        if (i % 30 === 0) inp.throttle = Math.min(1, Math.max(0.5, inp.throttle + (r() - 0.5) * 0.1));
        await step(inp);
        if (seqs[seqs.length - 1] !== route.active) seqs.push(route.active);
        h.update(`${f.position.x},${f.position.y},${f.position.z},${f.quaternion.x},${f.quaternion.w},${route.active}`);
        if (f.crashed) break;
      }
      return { hash: h.digest('hex'), seqs: seqs.join('>'), active: route.active };
    };
    const mkRoute = () => { const rt = createRoute(); rt.add(2000, -6000, { alt: 900 }); rt.add(6000, -9000, { alt: 1000 }); rt.add(9000, -4000, { alt: 1000 }); return rt; };
    const start = { x: 0, z: 0, heading: 0.3, altitude: 800, speed: SPECS.f16.spawnSpeed };
    const m = model('f16');
    m.reset(start, world);
    const rT = mkRoute(); m.setRoute(rT);
    const a = await fly(m, (inp) => m.step(1 / 60, inp, world), rT);
    const host = await startHost({ world: null, testWorld: TEST_WORLD(3000), shared: false });
    const v = await host.create({ spec: SPECS.f16 }, {});
    v.reset(start);
    const rW = mkRoute(); v.setRoute(rW);
    await host.flush();
    const b = await fly(v, async (inp) => { host.step(1 / 60, inp); await host.flush(); }, rW);
    check('Worker host: a route flown by nav sequences as in-thread (mirrored structure, the worker\'s sequencing reported back), page edit mid-flight included; the ' + RECORDED + ' hash of the JS model', a.hash === b.hash && asRecorded(a.hash, ROUTE_HASH) && a.seqs === b.seqs && a.seqs.length > 3, `legs ${a.seqs} / ${b.seqs}; ${a.hash.slice(0, 12)} / ${b.hash.slice(0, 12)} (JS ${ROUTE_HASH})`);
    host.stop();
  }
}

// Ground service must wait for the worker decision instead of trusting the previous snapshot.
{
  const { inventory } = await import('../src/weapons/inventory.js');
  const { loadedSpec } = await import('../src/weapons/loaded-spec.js');
  const host = await startHost({ world: null, testWorld: TEST_WORLD(3000), shared: false });
  try {
    const v = await host.create({ spec: loadedSpec(SPECS.f16, inventory('f16','hava').flight) }, {});
    const load = inventory('f16','mk82').flight;
    v.reset({ x: 0, z: 0, heading: 0, altitude: 800, speed: 160 });
    await host.flush();
    const air = await host.commandResult('rearm', load);
    v.reset({ x: 0, z: 0, heading: 0 });
    await host.flush();
    const ground = await host.commandResult('rearm', load);
    check('Worker host: airborne rearm is refused and a stopped replacement confirmed', !air && ground);
  } finally { host.stop(); }
}

// GPU resume through the worker host (?sim=worker): the saved hold (lnav off) is engaged before the route comes back,
// in message order (command, then the route's posts), so the worker holds cruise and does not fly the unselected
// route; a saved LNAV resumes in nav (src/core/gpu-resume.js)
{
  const { createRoute } = await import('../src/nav/route.js');
  const { applyResume } = await import('../src/core/gpu-resume.js');
  for (const lnav of [false, true]) {
    const host = await startHost({ world: null, testWorld: TEST_WORLD(null), shared: false });
    const v = await host.create({ spec: SPECS.uh60 }, {});
    const navRoute = createRoute(); v.setRoute(navRoute);
    v.reset({ x: 0, z: 0, heading: 0 });
    await host.flush();
    const hs = { v: 1, x: 0, z: 0, y: 350, heading: 0, speed: 40, onGround: false, spawn: 's', aircraft: 'uh60', throttle: NaN,
      ap: { lnav, altitude: 350, heading: 0, speed: 40 },
      route: { user: [{ x: -3000, z: -5000, alt: 650 }, { x: -3000, z: -12000, alt: 650 }], defaultAlt: null, approach: null, approachActive: -1 } };
    applyResume({ view: v, world: null, navRoute }, hs, {});
    await host.flush();
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 };
    host.setLever(inp);
    const h0 = v.heading;
    for (let i = 0; i < 30 * 60; i++) {
      if (v.pendingThrottle != null) { inp.throttle = v.pendingThrottle; v.clearPendingThrottle(); }
      host.step(1 / 60, inp); await host.flush();
    }
    const dh = Math.abs(((v.heading - h0 + 540) % 360) - 180), mode = v.autopilot.mode;
    check(lnav ? 'Worker host: GPU resume with a saved LNAV (UH-60): nav'
      : 'Worker host: GPU resume of a hold with an unselected route (UH-60, lnav off): cruise, altitude ±5 m, heading ±2° for 30 s, route on the map',
    lnav ? mode === 'nav' && !v.crashed : mode === 'cruise' && Math.abs(v.position.y - 350) < 5 && dh < 2 && navRoute.user.length === 2 && !v.crashed,
    `mode ${mode}, alt ${v.position.y.toFixed(1)} m, Δhdg ${dh.toFixed(1)}°, points ${navRoute.user.length}`);
    host.stop();
  }
}

let failed = 0;
console.log('\n=== sim worker ' + '='.repeat(80));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
