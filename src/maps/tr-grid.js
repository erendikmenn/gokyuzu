// The regional map shares Galata's origin with the İstanbul survey. Tile indices
// still address one continuous grid even when their source is the local asset set.
export const terrainInset = Object.freeze({ level: 3, i: 2, j: 2, imageLevel: 6, base: 'assets/ist/terrain/' });

export function assetsAt(x, z) {
  return x >= -63488 && x < 67584 && z >= -73728 && z < 57344 ? 'assets/ist/' : null;
}
