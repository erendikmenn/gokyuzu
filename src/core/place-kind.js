// What kind of place the aircraft is over, for the frame statistics (telemetry `pf` / `pj`, CONTRACTS-SF.md §11): one of
// four words, never a coordinate or a name. Asked once a second.
export const PLACES = ['city', 'water', 'airport', 'country'];
const NEAR_AIRPORT = 3000, LOW = 1000, SHORE = 800;   // m from a runway's middle, m above the ground, m to the water

/** A square kilometre of the city index is built up: dense (700 buildings) or tall (one of 100 m). maxY is over the sea and
 *  has the tile's ground in it (src/world-sf/city.js): without taking it out, every village of the high plateau was a city. */
export const builtUp = (t) => t.buildings >= 700 || t.maxY - (t.ground || 0) >= 100;

const centres = new WeakMap();   // runways.json → [x, z, …] of its runways' middles
function runwayMiddles(runways) {
  let c = centres.get(runways);
  if (!c) {
    c = [];
    for (const a of runways.airports || []) for (const r of a.runways || []) if (r.ends) c.push((r.ends[0].x + r.ends[1].x) / 2, (r.ends[0].z + r.ends[1].z) / 2);
    centres.set(runways, c);
  }
  return c;
}
/**
 * Index into PLACES for a position. world: createSFWorld's (runways, isWater, layers with builtUp); a low aircraft near a
 * runway is at an airport also where the airport lies in a city or by the sea, a city by the sea is a city.
 */
export function placeOf(world, x, z, agl) {
  if (agl < LOW && world.runways) {
    const c = runwayMiddles(world.runways);
    for (let i = 0; i < c.length; i += 2) if ((c[i] - x) ** 2 + (c[i + 1] - z) ** 2 < NEAR_AIRPORT * NEAR_AIRPORT) return 2;
  }
  for (const l of world.layers || []) if (l && l.builtUp && l.builtUp(x, z)) return 0;
  const wet = world.isWater;
  if (wet && (wet(x, z) || wet(x + SHORE, z) || wet(x - SHORE, z) || wet(x, z + SHORE) || wet(x, z - SHORE))) return 1;
  return 3;
}
