// Height data, colour tiles and the navigation chart share the same tree.
// Reserve 13 bits per coordinate: the finest level of the country's tree (13) has 8192 tiles on an edge.
export const terrainKey = (L, i, j) => (L * 8192 + i) * 8192 + j;

export function pinDistance(b, x, z) {
  return Math.hypot(Math.max(b[0] - x, 0, x - b[0] - b[2]), Math.max(b[1] - z, 0, z - b[1] - b[2]));
}

// The active airport needs all its placement pins at startup. A nearby town
// can share its bounding box while supplying no runway data. Those optional
// groups start within 800 m, then stream with the city meshes.
export function initialPin(g, focus, home) {
  const b = g.box;
  if (!b) return true;
  const distance = pinDistance(b, focus.x, focus.z);
  if (g.cityOnly) return distance < 800;
  return distance < 3000 || home.some(a =>
    b[0] < a.x1 && b[0] + b[2] > a.x0 && b[1] < a.z1 && b[1] + b[2] > a.z0);
}

export function pinCovers(g, x0, z0, x1, z1, purpose) {
  if (purpose === 'airport' && g.cityOnly) return false;
  const b = g.box;
  return !!b && b[0] < x1 && b[0] + b[2] > x0 && b[1] < z1 && b[1] + b[2] > z0;
}

/** An inset is an existing terrain tree whose root is a node of the regional tree.
 * Its coordinates change for streaming and physics, its URLs and HTTP cache do not. */
export function insetTile(inset, L, i, j) {
  if (!inset || L < inset.level) return null;
  const l = L - inset.level;
  if ((i >> l) !== inset.i || (j >> l) !== inset.j) return null;
  return { L: l, i: i - (inset.i << l), j: j - (inset.j << l), base: inset.base };
}

/** Level of a tile in its file names: the country's tree grew by a level on top and its files kept their numbers. */
export const fileLevel = (n) => n.fileL ?? n.L;

export function imageryUrl(base, n) {
  const t = n.inset || n;
  return (t.base || base) + 'img/' + fileLevel(t) + '/' + t.i + '_' + t.j + '.webp';
}
