// Visual cue for a level heading hold. A cancelled approach may leave both
// approachRunway and nav.appArm populated. Only the live AP mode describes
// what the plane is following. Do not infer an approach from gear or flaps.
import { wrap180 } from './util.js';

function terrainAhead(f, world) {
  const { position: p, velocity: v } = f;
  const { terrain } = world;
  if (world.isOnRunway?.(p.x, p.z)) return false;
  // Follow the actual ground track (including wind). Both queries only read
  // the loaded terrain tree. Never request tiles or include building heights.
  for (let t = 2; t <= 48; t += 2) {
    const x = p.x + v.x * t, z = p.z + v.z * t;
    if (terrain.levelAt(x, z) < 0) continue;
    const h = terrain.getHeight(x, z);
    if (Number.isFinite(h) && h >= f.autopilot.altitude && !world.isOnRunway?.(x, z)) return true;
  }
  return false;
}

/** One per HUD. now is wall time in seconds. Any higher-priority warning
 * cancels the cue immediately, even between the two scans per second. */
export function createTerrainAdvisory() {
  let heading, altitude, next = 0, hit = false, shown = false;
  function reset() {
    heading = undefined;
    shown = hit = false;
  }
  function update(now, id, f, world, blocked) {
    const ap = f.autopilot;
    if (blocked || (id !== 'a320neo' && id !== 'b737') || f.crashed || f.onGround ||
        !ap?.on || ap.mode !== 'HDG ALT' || ap.lnav || f.assist?.app ||
        !world?.terrain?.levelAt || !world.terrain.getHeight || !f.velocity ||
        !(Math.abs(f.roll) < 3 && Math.abs(wrap180(f.heading - ap.heading)) < 2)) {
      reset();
      return false;
    }

    // Wait for player edits and turns to settle. Two consecutive hits reject
    // a transient projection or a single changing tile at the horizon.
    if (heading !== ap.heading || altitude !== ap.altitude) {
      heading = ap.heading;
      altitude = ap.altitude;
      next = now + 2;
      shown = hit = false;
    }
    if (now >= next) {
      next = now + 0.5;
      const ahead = terrainAhead(f, world);
      shown = hit && ahead;
      hit = ahead;
    }
    return shown;
  }
  return { update, reset };
}
