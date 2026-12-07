// Worker SimHost prerequisites and host (docs/arch/sim-split.md "Worker host"): the host-seeded random-failure
// scheduler, … Run: node tests/sim-worker.test.mjs
// No framework: prints a PASS/FAIL table, exits 1 on failure.
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { newSeed } from '../src/sim/host.js';
import { NS } from '../src/world-sf/terrain-sampler.js';

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail: String(detail) }); }
const SPECS = {};
for (const id of ['a320neo', 'b737', 'f16', 'f22', 'uh60']) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const FLAT = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const model = (id, opts) => (SPECS[id].category === 'helicopter' ? createHelicopterModel : createFixedWingModel)(SPECS[id], opts);

// ---- 1. random failures seeded by the host ------------------------------------------------------------------------
{
  const draws = (id, seed) => {
    const m = model(id, { failureSeed: seed });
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
  const m = model('a320neo', { failureSeed: 7 }), r = m.failures.random;
  r.setHost({ mode: 'realistic', hold: true });
  r._readHost();
  const held = r.mode === 'realistic' && r._hostHold === true;
  r.setHost({ mode: 'off', hold: false });
  r._readHost();
  check('setHost({ mode, hold }): the scheduler reads the host\'s settings instead of window.__game', held && r.mode === 'off' && r._hostHold === false);
  // through tick(): no window.__game here; a held host never fires, a hosted mode fires (realistic, after the 60 s grace)
  const run = (hold) => {
    const f = model('a320neo', { failureSeed: 99 });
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
}

let failed = 0;
console.log('\n=== sim worker ' + '='.repeat(80));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
