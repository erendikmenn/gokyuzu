// Test worlds for the worker SimHost (built inside the worker: tests/sim-worker-node.mjs). makeWorld is the flat world
// of tests/assist.test.mjs (same runways, same rectangles, same answers), so its trajectory hashes can be compared.
import { readFileSync } from 'node:fs';

const RUNWAYS = {
  sf: JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')),
  ist: JSON.parse(readFileSync(new URL('../data/ist/runways.json', import.meta.url), 'utf8')),
};

/** Flat world at `elev` with the map's runways; water east of x = waterX (null: none). */
export function makeWorld(map, elev, waterX = null) {
  const runways = RUNWAYS[map];
  const rects = [];
  for (const apt of runways.airports) for (const r of apt.runways) {
    const [a, b] = r.ends; const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    rects.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
  }
  const onRw = (x, z) => rects.some((r) => { const px = x - r.ax, pz = z - r.az, al = px * r.ux + pz * r.uz; return al >= 0 && al <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half; });
  const water = waterX === null ? (() => false) : ((x) => x > waterX);
  return { runways, getGroundHeight: () => elev, isWater: water, isOnRunway: onRw, getObstacleHeight: () => -Infinity, hitTest: () => null };
}
