// Clearance of a generated flight path over the highest known ground (maps/world/route-relief.js `top`). Planning only.
// Heights as the autopilot flies them (flight/fixedwing-autopilot.js): it climbs at its own rate to the next point's
// height and levels off, and spreads a descent over the leg. A leg shorter than 3 km is flown at its point's height.
const UP = .055, DOWN = .05;         // slopes every airliner holds, clean, at the speeds of the vectors
const legOf = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

/** Clearance (m) asked for `d` m from the runway along the path: little beside it, 300 m from about 20 km on. */
export const margin = d => Math.max(35, Math.min(300, (d - 4000) * .02));
const width = d => d < 12000 ? 500 : d < 30000 ? 800 : 1200;

/**
 * Climb slope `s` m after the start of the take-off roll, heavy and accelerating to 250 kt first. Thin air asks for a
 * longer roll and a flatter first climb. pause: [from, to] (m) where the next leg's higher speed is flown up to, level.
 */
export function climbOut(elevation, pause = null) {
  const thin = Math.max(0, Math.min(1, elevation / 3300)), roll = 1500 * (1 - thin), first = .065 - .032 * thin;
  return s => s < roll || pause && s >= pause[0] && s < pause[1] ? 0 : s < 11500 ? first : .065;
}

/**
 * Fly `points` ({ x, z, alt }) from `start` ({ x, z, alt }).
 * near(s, x, z): distance (m) from the runway that sets the margin; skip: metres flown before the first check;
 * up(s): climb slope after s metres; dive: every descent is flown at once at the leg's start (fighters, helicopters).
 * → { over: how far (m) the worst place lacks its clearance, legs: the same per leg (0: clear) }.
 */
export function clearance(points, start, top, { near, up = () => UP, skip = 0, dive = false }) {
  let h = start.alt, a = start, s = 0, over = 0;
  const legs = [];
  for (const b of points) {
    const length = legOf(a, b), from = h, close = Math.min(near(s, a.x, a.z), near(s + length, b.x, b.z));
    const count = Math.max(1, Math.ceil(length / (close - length < 60000 ? 600 : 2000))), step = length / count;
    let lack = 0;
    for (let k = 1; k <= count; k++) {
      s += step;
      if (b.alt >= from) h = Math.min(b.alt, h + up(s) * step);
      else h = dive || length < 3000 ? b.alt : from + (b.alt - from) * k / count;
      if (s < skip) continue;
      const x = a.x + (b.x - a.x) * k / count, z = a.z + (b.z - a.z) * k / count, m = near(s, x, z);
      lack = Math.max(lack, top(x, z, width(m)) + margin(m) - h);
    }
    a = b;
    legs.push(lack);
    if (lack > over) over = lack;
  }
  return { over, legs };
}

/**
 * Raise a way down until it clears the ground, `points` from high to low and then `fix` with its fixed height.
 * → { over, ground }: what is left over (m), ground the first climb cannot clear or height that cannot be lost before the
 *   fix, and the first of the two alone.
 */
export function raise(points, start, fix, top, rw, { up, skip = 0, dive = false, down = DOWN, round = 30.48 } = {}) {
  const near = (s, x, z) => Math.min(Math.hypot(x - rw.x, z - rw.z), start.low ? s : Infinity);
  const way = [...points, fix], limit = { near, up, skip, dive };
  let state = clearance(way, start, top, limit);
  for (let pass = 0; pass < 6 && state.over > 0; pass++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      const lack = Math.max(state.legs[i], state.legs[i + 1]);
      if (lack > 0) { points[i].alt = Math.ceil((points[i].alt + lack) / round) * round; moved = true; }
    }
    if (!moved) break;
    // no climb in the middle of a way down; from the ground the first point stays as low as its climb asks
    for (let i = points.length - 1; i > (start.low ? 1 : 0); i--) points[i - 1].alt = Math.max(points[i - 1].alt, points[i].alt);
    state = clearance(way, start, top, limit);
  }
  // what is too high for the descent is carried on toward the fix
  let h = start.alt, a = start, s = 0, high = 0;
  for (const p of way) {
    const length = legOf(a, p), least = h - down * length;
    s += length;
    if (p === fix) high = Math.max(0, least - fix.alt);
    else if (least > p.alt) p.alt = Math.ceil(least / round) * round;
    h = p.alt >= h ? Math.min(p.alt, h + (up?.(s) ?? UP) * length) : p.alt;
    a = p;
  }
  return { over: Math.max(state.over, high * 1.5), ground: state.over };
}
