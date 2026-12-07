// World queries the simulation makes (docs/arch/sim-split.md "World queries"): runways, ground height, water, runway
// rectangles, obstacle height / span and the sphere hit test. One composition, used by the page's world
// (src/world-sf/index.js) and by the sim worker's world mirror, over the same three-free stores:
//   terrain   { getHeight(x, z), isWater(x, z) }               src/world-sf/terrain-sampler.js
//   layers    [{ heightAt(x, z), spanAt?(x, z, out), hitTest(x, y, z, r) }]   airports (colliders.js), city
//             (obstacle-raster.js), landmarks (landmark-collision.js), in that order (hit-test order)
//   runways   the map's runways.json
// No three.js here: the worker loads it.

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
  const rects = runwayRects(runways);
  const spanScratch = { bottom: -Infinity, top: -Infinity };
  return {
    getGroundHeight: (x, z) => terrain.getHeight(x, z),
    isWater: (x, z) => terrain.isWater(x, z),
    runwayAt(x, z) {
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
