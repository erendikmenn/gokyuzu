// Tree clearing zones: world-space polygons (x, z) where the city tree layer places no tree. A landmark whose model
// covers ground the tree data still plants (a palace's quay and garden front, a square) lists them in its JSON
// ("clear": [[[x, z], ...], ...] in the model's local frame, like its collision); the landmark layer places them with
// the model and sets them here, the tree layer filters its tiles with them (and reloads the tiles they newly cover).
// No three.js: plain data shared between two layers that load in parallel (world index.js creates it on ctx).

/** Point in polygon (even-odd), polygon [[x, z], ...]. */
export function inPoly(P, x, z) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
  }
  return inside;
}

export function createClearZones() {
  const bySource = new Map();   // source key -> [{ x0, x1, z0, z1, poly }]
  let all = [];
  const subs = new Set();
  return {
    /** Replace the zones of one source (e.g. 'landmarks'); polys: [[[x, z], ...], ...] in world space. */
    set(source, polys) {
      const zs = (polys || []).filter((p) => p && p.length >= 3).map((poly) => {
        const xs = poly.map((p) => p[0]), zs2 = poly.map((p) => p[1]);
        return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs2), z1: Math.max(...zs2), poly };
      });
      const prev = bySource.get(source) || [];
      if (JSON.stringify(prev.map((q) => q.poly)) === JSON.stringify(zs.map((q) => q.poly))) return;
      bySource.set(source, zs);
      all = [...bySource.values()].flat();
      const changed = [...prev, ...zs];
      for (const fn of subs) fn(changed);
    },
    get zones() { return all; },
    /** The zones a rectangle touches: for contains() of many points in it. */
    within(x0, x1, z0, z1) { return all.filter((q) => q.x1 >= x0 && q.x0 <= x1 && q.z1 >= z0 && q.z0 <= z1); },
    /** True when (x, z) lies in a zone (of `list`, default all zones). */
    contains(x, z, list = all) {
      for (const q of list) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && inPoly(q.poly, x, z)) return true;
      return false;
    },
    /** True when the rectangle [x0, x1] x [z0, z1] overlaps a zone's bounds (of `list`, default all zones). */
    overlaps(x0, x1, z0, z1, list = all) {
      return list.some((q) => q.x1 >= x0 && q.x0 <= x1 && q.z1 >= z0 && q.z0 <= z1);
    },
    /** fn(changedZones) after a source's zones changed (old and new zones of that source). → unsubscribe */
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
