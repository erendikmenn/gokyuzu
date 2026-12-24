// The edge of the area a mission is flown in. Crossing it ends the mission at once (runtime.js), and nothing had said so before: the player hears of it
// while there is still room to turn. Pure: runs in Node tests (tests/mission-edge.test.mjs).
//   createEdgeWatch(bounds, category) → { step(s, dt, target) → true when the warning is due }   s: the runtime's sample { x, z, onGround }

const EVERY = 0.25, AGAIN = 12, REACT = 8;                       // s: between two looks, between two warnings, from the word to the turn
const BANK = { fighter: 1, airliner: 0.5, helicopter: 0.35 }; // rad, a turn anyone flies
const G0 = 9.80665, SPARE = 300;                                 // m left beside the edge by a turn already begun

export function createEdgeWatch(b, category) {
  const tan = Math.tan(BANK[category] ?? BANK.airliner);
  let t = 0, wait = 0, px = NaN, pz = NaN, pvx = NaN, pvz = NaN;
  const out = (x, z, spare) => x > b.maxX - spare || x < b.minX + spare || z > b.maxZ - spare || z < b.minZ + spare;
  /** Turning back from (x, z) on radius R, to the right (side 1) or the left (-1), with the way there (ux, uz): does it leave the area? */
  const leaves = (x, z, ux, uz, R, side, spare) => {
    for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 12, f = R * Math.sin(a), r = side * R * (1 - Math.cos(a)); if (out(x + ux * f - uz * r, z + uz * f + ux * r, spare)) return true; }
    return false;
  };
  return {
    reset() { t = wait = 0; px = pvx = NaN; },
    step(s, dt, target = null) {
      wait -= dt; t += dt;
      if (t < EVERY) return false;
      const vx = (s.x - px) / t, vz = (s.z - pz) / t, V = Math.hypot(vx, vz), was = Math.hypot(pvx, pvz), k = Math.asin(Math.max(-1, Math.min(1, (pvx * vz - pvz * vx) / (V * was)))) / t;   // (rad/s, to the right)
      px = s.x; pz = s.z; pvx = vx; pvz = vz; t = 0;
      if (!(V > 15) || V > 900 || !Number.isFinite(k) || s.onGround || wait > 0) return false;   // (the first two looks; a start again somewhere else)
      const ux = vx / V, uz = vz / V, R = V * V / (G0 * tan), x = s.x + vx * REACT, z = s.z + vz * REACT;
      const edge = Math.min(ux > 0 ? (b.maxX - s.x) / ux : ux < 0 ? (b.minX - s.x) / ux : Infinity, uz > 0 ? (b.maxZ - s.z) / uz : uz < 0 ? (b.minZ - s.z) / uz : Infinity);   // m, straight on (2.41 R: into a corner)
      if (edge > V * REACT + 2.5 * R || !(leaves(x, z, ux, uz, R, 1, 0) && leaves(x, z, ux, uz, R, -1, 0))) return false;
      if (Math.abs(k) > 0.01 && !leaves(s.x, s.z, ux, uz, V / Math.abs(k), Math.sign(k), SPARE)) return false;   // (turning back already, and it is enough)
      if (target) {   // (on the way to what the mission asks for, which stands before the edge)
        const dx = target.x - s.x, dz = target.z - s.z, dist = Math.hypot(dx, dz);
        if (dist < edge && dx * ux + dz * uz > 0.77 * dist) return false;
      }
      wait = AGAIN;
      return true;
    },
  };
}
