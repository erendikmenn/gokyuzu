// W2 city: building obstacle queries over the resident 1 km raster tiles (moved out of city_obstacles.js so the sim
// worker's world mirror, src/sim/world-query.js, answers with the same code). No three.js, no loading here.
//
// tiles: Map 'i_j' -> { solids (Float32Array anchor x, anchor z, top above the anchor ground), raster (Uint16Array,
// tallest solid per cell, index + 1), n, w, x0, z0, ground (Float32Array, NaN = not resolved yet) }.
// hooks: getH(x, z) terrain height; touch(tile) on every hit (LRU); miss(i, j, key) when no tile is resident.

export const tileKey = (i, j) => i + '_' + j;

export function createObstacleRaster(tiles, { size, cell, getH, touch = null, miss = null }) {
  function solidTop(t, s) {
    let g = t.ground[s];
    if (Number.isNaN(g)) g = t.ground[s] = getH(t.solids[s * 3], t.solids[s * 3 + 1]);
    return g + t.solids[s * 3 + 2];
  }

  function cellTop(x, z) {
    const i = Math.floor(x / size), j = Math.floor(z / size);
    const k = tileKey(i, j);
    const t = tiles.get(k);
    if (t && touch) touch(t);
    if (!t) { if (miss) miss(i, j, k); return -Infinity; }
    const c = Math.floor((x - t.x0) / cell), r = Math.floor((z - t.z0) / cell);
    if (c < 0 || r < 0 || c >= t.w || r >= t.w) return -Infinity;
    const v = t.raster[r * t.w + c];
    return v ? solidTop(t, v - 1) : -Infinity;
  }

  function hitTest(x, y, z, r) {
    const rr = Math.max(r, 0.5);
    const n = Math.ceil(rr / cell);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const px = x + a * cell, pz = z + b * cell;
      if ((a * cell) ** 2 + (b * cell) ** 2 > (rr + cell) ** 2) continue;
      const top = cellTop(px, pz);
      if (top > y - rr) return 'bina';
    }
    return null;
  }

  return { heightAt: cellTop, hitTest };
}

// ---- the sim worker's world mirror (src/sim/world-query.js) --------------------------------------------------------
/** A resident tile as a message (copies; the mirror resolves its own ground under each solid). */
export function exportTile(k, t) {
  return { t: 'ct', k, solids: t.solids.slice(), raster: t.raster.slice(), n: t.n, w: t.w, x0: t.x0, z0: t.z0 };
}
/** Tiles rebuilt from exportTile messages; drop: { k, drop: true }. */
export function applyTile(tiles, m) {
  if (m.drop) { tiles.delete(m.k); return; }
  tiles.set(m.k, { k: m.k, solids: m.solids, raster: m.raster, n: m.n, w: m.w, x0: m.x0, z0: m.z0, ground: new Float32Array(m.n).fill(NaN) });
}
