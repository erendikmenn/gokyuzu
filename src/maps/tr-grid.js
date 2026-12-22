// The Türkiye map's grid: UTM 35N less Galata's origin, the frame of the İstanbul survey, for the whole country and
// Cyprus. One tree of square tiles covers it (2,097 km); İstanbul's own asset set is one of its branches.
export const terrainInset = Object.freeze({ level: 4, i: 2, j: 2, imageLevel: 6, base: 'assets/ist/terrain/' });

export function assetsAt(x, z) {
  return x >= -63488 && x < 67584 && z >= -73728 && z < 57344 ? 'assets/ist/' : null;
}

const M = 1e6;
/** Degrees the compass differs from a heading on the grid (east positive): magnetic declination less the convergence of
 * the meridians, 7° E in Thrace and 6° W at the eastern border. A fit (within 0.01°) of the World Magnetic Model 2025
 * for the start of 2027: tools/geo/tr/variation.py. */
export function gridVariation(x, z) {
  const u = x / M, v = z / M;
  return 4.7982 + v * (-1.1691 + v * (0.4051 - 0.0694 * v)) + u * (-6.7735 + v * (1.6426 - 0.0485 * v) + u * (-0.5174 - 0.0114 * v + 0.0783 * u));
}

/** Metres on the grid of one metre on the ground near x (0.9996 at the central meridian, 1.032 at the eastern border). */
export const gridScale = (x) => 0.9996 * (1 + ((x + 165971) / 6380000) ** 2 / 2 * (1 + ((x + 165971) / 6380000) ** 2 / 12));

/** Metres on the ground between two points of the grid (their straight line there is within 0.1 % of the great circle). */
export function groundDistance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z) * (1 / gridScale(a.x) + 4 / gridScale((a.x + b.x) / 2) + 1 / gridScale(b.x)) / 6;
}
