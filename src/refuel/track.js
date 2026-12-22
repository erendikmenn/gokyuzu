// The tanker's refuelling track: straight legs, and turns (25° of bank at most, always a few seconds' notice) only where
// the map or the ground ends one. Pure geometry: headings in radians (0 = north, clockwise), metres.
const G = 9.80665, TAU = Math.PI * 2;
export const TURN_BANK = 25 * Math.PI / 180;
export const NOTICE = 12;                    // seconds between the announcement and the turn
const RUN_MAX = 60000;
/** How far a turn may swing outside the map (the world goes on there for some 10 km). */
export const OUTSIDE = 4000;

export const wrap = (a) => a - TAU * Math.round(a / TAU);
const inside = (p, b, m) => p.x > b.minX - m && p.x < b.maxX + m && p.z > b.minZ - m && p.z < b.maxZ + m;

/** Distance from (x, z) along heading h to where it leaves box b grown by m (0: outside and not coming back in). */
export function clearRun(x, z, h, b, m = 0) { return legIn(x, z, h, b, m).out; }

/** The part of the line from (x, z) along h that lies in the box: { in, out } distances ({ 0, 0 } when it misses). */
function legIn(x, z, h, b, m) {
  let a = 0, d = RUN_MAX;
  for (const [p, v, lo, hi] of [[x, Math.sin(h), b.minX - m, b.maxX + m], [z, -Math.cos(h), b.minZ - m, b.maxZ + m]]) {
    if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return { in: 0, out: 0 }; continue; }
    a = Math.max(a, Math.min((lo - p) / v, (hi - p) / v)); d = Math.min(d, Math.max((lo - p) / v, (hi - p) / v));
  }
  return d > a ? { in: a, out: d } : { in: 0, out: 0 };
}

export const turnRadius = (speed) => speed * speed / (G * Math.tan(TURN_BANK));

/**
 * The turn that leaves the longest useful leg: { angle (rad, + right), heading, run, out (> 0: it strays too far out) }. The arc may pass a few kilometres
 * outside the map (the world goes on there), the new leg stays inside it.
 */
export function planTurn({ x, z, heading, speed }, box, blocked = null) {
  const R = turnRadius(speed);
  let best = null, top = -Infinity;
  for (const side of [1, -1]) {
    const cx = x + Math.cos(heading) * side * R, cz = z + Math.sin(heading) * side * R;
    let out = 0;
    for (let k = 1; k <= 18; k++) {
      const t = k * 15 * Math.PI / 180, h = heading + side * t;
      const p = { x: cx - Math.cos(h) * side * R, z: cz - Math.sin(h) * side * R };
      if (!inside(p, box, OUTSIDE)) out += 1;
      if (blocked?.(p.x, p.z)) out += 3;
      if (k < 2) continue;
      const leg = legIn(p.x, p.z, h, box, 1000), run = leg.out - leg.in;
      const score = Math.min(run, 45000) - Math.max(0, 16000 - run) * 2 - R * t * 0.6 - leg.in * 1.5 - out * 6000;
      if (score > top) { top = score; best = { angle: side * t, heading: wrap(h), run, out }; }
    }
  }
  return best;
}

/**
 * Where to appear: `lead` metres from the player in the direction (and on the heading) nearest to his own track that
 * still has a long straight leg on the map. Returns { x, z, heading, run }.
 */
export function placeTanker({ x, z, track, lead }, box) {
  let best = null, top = -Infinity;
  for (let k = 0; k <= 12; k++) for (const side of k && k < 12 ? [1, -1] : [1]) {
    const off = k * 15 * Math.PI / 180, h = track + side * off;
    const p = { x: x + Math.sin(h) * lead, z: z - Math.cos(h) * lead };
    if (!inside(p, box, 0)) continue;
    const run = clearRun(p.x, p.z, h, box, 1000);
    const score = Math.min(run, 32000) - off * 7000;
    if (score > top) { top = score; best = { ...p, heading: wrap(h), run }; }
  }
  if (best) return best;
  // outside the map: ahead of the player, on the way to its middle
  const h = Math.atan2((box.minX + box.maxX) / 2 - x, -((box.minZ + box.maxZ) / 2 - z));
  const p = { x: x + Math.sin(h) * lead, z: z - Math.cos(h) * lead };
  return { ...p, heading: h, run: clearRun(p.x, p.z, h, box, 1000) };
}
