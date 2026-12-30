// World queries the simulation makes (docs/arch/sim-split.md "World queries"): runways, ground height, water, runway
// rectangles, obstacle height / span and the sphere hit test. One composition, used by the page's world
// (src/world-sf/index.js) and by the sim worker's world mirror, over the same three-free stores:
//   terrain   { getHeight(x, z), isWater(x, z) }               src/world-sf/terrain-sampler.js
//   layers    [{ heightAt(x, z), spanAt?(x, z, out), hitTest(x, y, z, r) }]   airports (colliders.js), city
//             (obstacle-raster.js), landmarks (landmark-collision.js), in that order (hit-test order)
//   runways   the map's runways.json
// No three.js here: the worker loads it.
import { createTreeMirror } from '../world-sf/terrain-sampler.js';
import { createObstacleRaster, applyTile } from '../world-sf/obstacle-raster.js';
import { Colliders, applyItem } from '../world-sf/colliders.js';
import { applyHeights, createCollision } from '../world-sf/landmark-collision.js';

/** Runway rectangles of runways.json (isOnRunway / runwayAt). */
export function runwayRects(runways) {
  const rects = [];
  for (const apt of runways.airports) for (const r of apt.runways) {
    const [a, b] = r.ends;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    rects.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2, airport: apt.icao, id: r.id });
  }
  return rects;
}

/** The sim's world queries over a terrain, obstacle layers and runways (methods; spread into the world object). */
export function composeQueries(terrain, layers, runways) {
  let rects, nearby;
  const spanScratch = { bottom: -Infinity, top: -Infinity };
  return {
    getGroundHeight: (x, z) => terrain.getHeight(x, z),
    isWater: (x, z) => terrain.isWater(x, z),
    runwayAt(x, z) {
      if (!rects || nearby!==runways.nearby) {
        // A free-flight grid change republishes the field list. Rebuild
        // both footprints from the coordinates used by guidance and paint.
        const fixed=runwayRects(runways);
        nearby=runways.nearby;
        rects=nearby?.length?fixed.concat(runwayRects({airports:nearby})):fixed;
      }
      for (const r of rects) {
        const px = x - r.ax, pz = z - r.az;
        const along = px * r.ux + pz * r.uz;
        if (along < 0 || along > r.len) continue;
        if (Math.abs(px * -r.uz + pz * r.ux) <= r.half) return r;
      }
      return null;
    },
    isOnRunway(x, z) { return this.runwayAt(x, z) !== null; },
    getObstacleHeight(x, z) {
      let h = -Infinity;
      for (const l of layers) { const v = l.heightAt(x, z); if (v > h) h = v; }
      return h;
    },
    /**
     * Vertical extent of the obstacles above (x, z): { bottom, top }. Solid obstacles (buildings, towers) have
     * bottom = -Infinity; bridge decks report their underside as bottom so flying under them is not a pull-up.
     */
    getObstacleSpan(x, z, out = { bottom: -Infinity, top: -Infinity }) {
      let solidTop = -Infinity, spanTop = -Infinity, spanBottom = Infinity;
      for (const l of layers) {
        if (l.spanAt) {
          const s = l.spanAt(x, z, spanScratch);
          if (Number.isFinite(s.bottom)) { if (s.top > spanTop) { spanTop = s.top; spanBottom = s.bottom; } }
          else if (s.top > solidTop) solidTop = s.top;
        } else {
          const t = l.heightAt(x, z);
          if (t > solidTop) solidTop = t;
        }
      }
      if (spanTop === -Infinity || solidTop >= spanTop) { out.bottom = -Infinity; out.top = solidTop; }
      else { out.bottom = Math.max(spanBottom, solidTop); out.top = spanTop; }
      return out;
    },
    hitTest(x, y, z, r) {
      for (const l of layers) { const hit = l.hitTest(x, y, z, r); if (hit) return hit; }
      return null;
    },
  };
}

// ---------------------------------------------------------------------------------------------- the worker's mirror
// Main thread: createWorldFeed(world) turns the page's query stores into messages (a full snapshot, then every change:
// terrain tiles in / out, city obstacle tiles in / out, airport colliders added / switched off, landmark collision
// rebuilt). The worker host flushes the feed in front of every message it posts, so a command or step always sees the
// world as the page had it when it was sent (one frame behind the streaming at most). Worker: createWorldMirror()
// applies them to its own stores and answers every query synchronously with the code above. City obstacle tiles are
// streamed by the queries themselves (a miss loads, a hit keeps the tile in the LRU): the mirror reports both
// (report()), the feed hands them to the page's city layer (onReport()).

const LAYER_KINDS = new Set(['colliders', 'raster', 'prims', 'empty']);

/**
 * Main thread: the feed of `world` (createSFWorld's terrain + layers + runways), or null when a part cannot be mirrored.
 * One feed per world at a time (it owns the stores' sinks); stop() it when its worker goes away, or the queue grows.
 */
export function createWorldFeed(world) {
  const T = world && world.terrain, layers = (world && world.layers) || [];
  if (!T || !T.query || !(T.query.kind === 'tree' || T.query.kind === 'const')) return null;
  if (!layers.every((l) => l.query && LAYER_KINDS.has(l.query.kind))) return null;
  const queue = new Map();
  let seq = 0;
  const put = (m) => {
    if (m.t === 'tn') queue.set(`tn${m.L}/${m.i}/${m.j}`, m);   // (in and out of one tile between two flushes: the last)
    else if (m.t === 'ct') queue.set(`ct${m.l}/${m.k}`, m);
    else if (m.t === 'lm' || m.t === 'ly') queue.set(m.t + m.l, m);   // (a rebuild replaces the whole grid; heights are read at the flush)
    else queue.set(seq++, m);
  };
  const head = {
    t: 'world', runways: world.runways,
    terrain: T.query.kind === 'tree' ? { kind: 'tree', RX: T.query.RX, RZ: T.query.RZ, ROOT: T.query.ROOT } : { kind: 'const', height: T.query.height, water: T.query.water },
    layers: layers.map((l) => ({ kind: l.query.kind, size: l.query.size, cell: l.query.cell, keys: l.query.keys ? l.query.keys() : null })),
  };
  put(head);
  if (T.query.kind === 'tree') { for (const m of T.query.snapshot()) put(m); T.query.sink = put; }
  layers.forEach((l, li) => {
    const q = l.query;
    if (!q.snapshot) return;
    for (const m of q.snapshot()) { m.l = li; put(m); }
    if ('sink' in q) q.sink = (m) => { m.l = li; put(m); };
  });
  return {
    /** Messages since the last flush (the first one: the whole world) and their transferable buffers. */
    flush() {
      const msgs = [], transfer = [];
      for (const m0 of queue.values()) {
        const m = m0.lazy ? Object.assign(m0.lazy(), { l: m0.l }) : m0;
        msgs.push(m);
        for (const k of ['heights', 'wbits', 'solids', 'raster']) if (m[k] && m[k].buffer) transfer.push(m[k].buffer);
      }
      queue.clear();
      return { msgs, transfer };
    },
    get pending() { return queue.size; },
    /** The worker's obstacle queries: touched tiles stay resident, missed ones load (as the page's own queries do). */
    onReport(r) {
      if (!r) return;
      for (const [li, k] of r.touched || []) { const q = layers[li] && layers[li].query; if (q && q.touch) q.touch(k); }
      for (const [li, i, j] of r.missed || []) { const q = layers[li] && layers[li].query; if (q && q.load) q.load(i, j); }
    },
    stop() {
      if (T.query.kind === 'tree') T.query.sink = null;
      for (const l of layers) if ('sink' in l.query) l.query.sink = null;
    },
  };
}

/** Worker: the world rebuilt from a feed's messages: { apply(msgs), world (null until the first 'world'), report() }. */
export function createWorldMirror() {
  let terrain = null, layers = [], world = null;
  const touched = [], missed = new Map();   // (no allocation for a tile already reported since the last report)
  const ground = { getHeight: (x, z) => terrain.getHeight(x, z), isWater: (x, z) => terrain.isWater(x, z) };
  function build(m) {
    const t = m.terrain;
    terrain = t.kind === 'tree' ? createTreeMirror(t.RX, t.RZ, t.ROOT) : { getHeight: () => t.height, isWater: () => t.water };
    layers = m.layers.map((d, li) => {
      if (d.kind === 'colliders') {
        const c = new Colliders();
        return { kind: d.kind, store: c, heightAt: (x, z) => c.heightAt(x, z), hitTest: (x, y, z, r) => c.hitTest(x, y, z, r) };
      }
      if (d.kind === 'raster') {
        const tiles = new Map(), avail = d.keys ? new Set(d.keys) : null;
        const q = createObstacleRaster(tiles, {
          size: d.size, cell: d.cell, getH: ground.getHeight,
          touch: (tile) => { if (!tile.rep) { tile.rep = true; touched.push([li, tile]); } },
          // only tiles the page has (over the sea or outside the city a miss is final there too)
          miss: (i, j, k) => { if (avail && avail.has(k) && !missed.has(k)) missed.set(k, [li, i, j]); },
        });
        return { kind: d.kind, store: tiles, heightAt: q.heightAt, hitTest: q.hitTest };
      }
      if (d.kind === 'prims') {
        const L = { kind: d.kind, store: createCollision(ground.getHeight) };
        L.heightAt = (x, z) => L.store.heightAt(x, z);
        L.spanAt = (x, z, out) => L.store.spanAt(x, z, out);
        L.hitTest = (x, y, z, r) => L.store.hitTest(x, y, z, r);
        return L;
      }
      return { kind: 'empty', heightAt: () => -Infinity, spanAt: (x, z, out = {}) => Object.assign(out, { bottom: -Infinity, top: -Infinity }), hitTest: () => null };
    });
    world = { runways: m.runways, terrain: ground, ...composeQueries(ground, layers, m.runways) };
  }
  function apply1(m) {
    if (m.t === 'world') { build(m); return; }
    if (!terrain) throw new Error('world mirror: a feed message before the world');
    if (m.t === 'tn') { terrain.apply(m); return; }
    const L = layers[m.l];
    if (!L) return;
    if (m.t === 'ct') applyTile(L.store, m);
    else if (m.t === 'co' || m.t === 'coOff') applyItem(L.store, m, ground);
    else if (m.t === 'lm') { L.store = createCollision(ground.getHeight); for (const p of m.prims) L.store.insertRaw(p); }
    else if (m.t === 'ly') applyHeights(L.store, m);
  }
  return {
    apply(msgs) { for (const m of msgs) apply1(m); },
    get world() { return world; },
    /** Obstacle tiles the queries touched / missed since the last report (for the page's streaming), or null. */
    report() {
      if (!touched.length && !missed.size) return null;
      const r = { touched: touched.map(([li, t]) => { t.rep = false; return [li, t.k]; }), missed: [...missed.values()] };
      touched.length = 0; missed.clear();
      return r;
    },
  };
}
