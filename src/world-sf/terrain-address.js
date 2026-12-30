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

/** Boxes round the airfields of a map ({ x0, x1, z0, z1 }: all runway ends and `margin` metres around them). */
export function fieldBoxes(runways, margin) {
  return ((runways && runways.airports) || []).map((a) => {
    const ends = a.runways.flatMap((r) => r.ends), x = ends.map((e) => e.x), z = ends.map((e) => e.z);
    return { x0: Math.min(...x) - margin, x1: Math.max(...x) + margin, z0: Math.min(...z) - margin, z1: Math.max(...z) + margin };
  });
}

// A country package can reuse complete airport models from a city. In
// World those must sit on the same unsunk ground as in the original city.
// Keep their pavement registered for half-grid and runway contact checks.
export function fieldSurfaces(runways, country, cityBases) {
  const paved = fieldBoxes(runways, 1000);
  const fields = !country ? [] : !cityBases ? paved :
    paved.filter((_,i) => !cityBases[runways.airports[i].icao?.toLowerCase()]);
  return {paved,fields};
}

/** A coarse tile of the ground covered roads, car parks and taxiways of an airfield from a few hundred metres (up to 1 m
 *  at Bodrum). At the fields of the big map a tile that is not the finest is drawn lower by its error and a bit (fieldSink), so
 *  that no part of it stands above the pavement, and may be wrong by 4 mm per metre of distance; by 2 mm where the ground is
 *  drawn coarsely (coarseness, terrainError, above 1.2: phones, low and medium), or the pavement would float. */
export const fieldNeedsFiner = (coarseness, err, distance) => err > (coarseness > 1.2 ? 0.002 : 0.004) * distance;
export const fieldSink = (n, onField) => (n && (n.splits ?? n.children) && onField(n) ? 1.15 * n.err : 0);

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
