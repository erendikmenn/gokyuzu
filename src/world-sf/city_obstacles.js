// W2 city: O(1) building obstacle queries for physics, camera and GPWS.
// Per 1 km tile (assets/sf/city/obst/<i>_<j>.bin.gz, gzip): 4 m raster of the tallest solid per cell (uint16 index+1)
// and a solids table (anchor x, anchor z, top above the anchor ground). Heights are resolved against the live terrain
// exactly like the rendered buildings are placed: top = terrain(anchor) + topRel.

import { createObstacleRaster, exportTile } from './obstacle-raster.js';
import { assetData, reportLoadFailure, retryIn, releaseArrayBuffer } from '../core/assets.js';
import { loadCode } from '../core/load-code.js';

const HEADER = 4 + 4 + 4 + 4 + 4 + 2 + 2;

async function gunzip(buf) {
  if (typeof DecompressionStream === 'undefined') {   // Safari before 16.4: no buildings to hit otherwise
    const { gunzipSync } = await loadCode(() => import('three/addons/libs/fflate.module.js'));
    const u = gunzipSync(new Uint8Array(buf));
    return u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer;
  }
  const ds = new DecompressionStream('gzip');
  const out = await new Response(new Blob([buf]).stream().pipeThrough(ds)).arrayBuffer();
  releaseArrayBuffer(buf);   // (the Blob took a copy)
  return out;
}

export function createCityObstacles({ base, assetsAt, index, terrain, maxTiles = 160, adjust = null }) {
  // adjust(x, z, h) -> h: a solid's height above ground as the city mesh shows it (?mapexp=d lowers the historic
  // peninsula's buildings per ground anchor: collision follows), computed once per solid
  const size = index.size, cell = index.cell;
  const available = new Set(index.tiles);
  const tiles = new Map();      // key -> { solids, raster, n, x0, z0, ground }
  const pending = new Map();
  const retry = new Map();      // key -> { at, fails, broken }: tiles that failed and are asked for again (retryIn)
  let useClock = 0;   // least recently queried tile goes first (it was the oldest loaded, even while still queried)
  const MAX = maxTiles;   // resident tiles (LRU): ~140 KB of JS heap each
  const getH = (x, z) => (terrain ? terrain.getHeight(x, z) : 0);

  function key(i, j) { return i + '_' + j; }

  function load(i, j) {
    const k = key(i, j);
    if (tiles.has(k) || pending.has(k) || !available.has(k)) return pending.get(k) || Promise.resolve();
    const rt = retry.get(k);
    if (rt && performance.now() < rt.at) return Promise.resolve();
    const shared = assetsAt?.(i * size, j * size);
    const dir = shared ? shared + 'city/' : base;
    const p = assetData(`${dir}${index.dir}/${k}.bin.gz`, 'arrayBuffer')
      .then(gunzip).then((buf) => {
        const dv = new DataView(buf);
        const n = dv.getUint32(12, true), w = dv.getUint16(20, true), h = dv.getUint16(22, true);
        const solids = new Float32Array(buf, HEADER, n * 3);
        const raster = new Uint16Array(buf.slice(HEADER + n * 12, HEADER + n * 12 + w * h * 2));
        const ground = new Float32Array(n).fill(NaN);
        // ?mapexp=d: heights as drawn, written into the solids once at load, so the sim worker's mirror (exportTile)
        // collides with the same lowered buildings
        if (adjust) for (let s = 0; s < n; s++) solids[s * 3 + 2] = adjust(solids[s * 3], solids[s * 3 + 1], solids[s * 3 + 2]);
        tiles.set(k, { solids, raster, n, w, x0: i * size, z0: j * size, ground, used: ++useClock });
        if (query.sink) query.sink(exportTile(k, tiles.get(k)));   // sim worker's world mirror
        while (tiles.size > MAX) {
          let oldK = null, oldU = Infinity;
          for (const [kk, tt] of tiles) if (tt.used < oldU) { oldU = tt.used; oldK = kk; }
          const old = tiles.get(oldK);
          tiles.delete(oldK);
          if (query.sink) query.sink({ t: 'ct', k: oldK, drop: true });
          for (const a of [old.solids, old.raster, old.ground]) releaseArrayBuffer(a.buffer);   // memory back now, not at a full GC
        }
        pending.delete(k);
        if (rt) rt.fails = 0;
      }).catch((e) => {
        pending.delete(k);
        // connection lost, no memory just now: asked again after a delay (its buildings collide again then); missing: given up
        const rec = rt || {}, wait = retryIn(rec, e);
        if (wait === null) { available.delete(k); retry.delete(k); } else { rec.at = performance.now() + wait; retry.set(k, rec); }
        reportLoadFailure('city', `obstacle tile ${k}`, e, wait !== null);
      });
    pending.set(k, p);
    return p;
  }

  // the sim worker's world mirror (src/sim/world-query.js): resident tiles, then every tile in / out; the worker's
  // queries come back as touch (LRU) and load (a miss), since here they drive the streaming
  const query = {
    kind: 'raster', size, cell, sink: null,
    keys: () => [...available],   // (the tiles there are: the worker reports only misses the page can load)
    snapshot: () => [...tiles].map(([k, t]) => exportTile(k, t)),
    touch(k) { const t = tiles.get(k); if (t) t.used = ++useClock; },
    load(i, j) { if (available.has(key(i, j))) load(i, j); },
  };

  // queries: src/world-sf/obstacle-raster.js (shared with the sim worker's world mirror); a miss loads the tile
  const raster = createObstacleRaster(tiles, {
    size, cell, getH,
    touch: (t) => { t.used = ++useClock; },
    miss: (i, j, k) => { if (available.has(k)) load(i, j); },
  });

  return {
    load,
    /** Preload all obstacle tiles within radius r of (x, z). */
    preload(x, z, r) {
      const ps = [];
      for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++)
        for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) ps.push(load(i, j));
      return Promise.all(ps);
    },
    heightAt: raster.heightAt,
    hitTest: raster.hitTest,
    query,
    get loadedCount() { return tiles.size; },
  };
}
