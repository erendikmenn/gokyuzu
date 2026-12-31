// Clearance of a generated flight path over the highest known ground (maps/world/route-relief.js `top`). Planning only.
// Heights as the autopilot flies them (flight/fixedwing-autopilot.js): it climbs at its own rate to the next point's
// height and levels off, and spreads a descent over the leg. A leg shorter than 3 km is flown at its point's height.
const UP = .055, DOWN = .05;         // slopes every airliner holds, clean, at the speeds of the vectors
const legOf = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

/** Clearance (m) asked for `d` m from the runway along the path: little beside it, 300 m from about 20 km on. */
export const margin = d => Math.max(35, Math.min(300, (d - 4000) * .02));
/** An airliner's descent (12 m/s) where it is not spread over the leg. */
export const DIVE = .1;
const width = d => d < 8000 ? 250 : d < 12000 ? 500 : d < 30000 ? 800 : 1200;

/**
 * Climb slope `s` m after the start of the take-off roll, as measured with the autopilot at 0–3300 m elevation: up to
 * about 165 m, level while the flaps come in and the speed builds up, then on at 250 kt. Thin air and load put the
 * level part further out and flatten what follows. load: { big: A350, heavy: 0 (light) … 1 (at the take-off limit) }.
 * The function's `up` and `on`: where (m) the first 165 m are reached, and where the climb goes on after them.
 * pause: [from, to] (m) where the next leg's higher speed is flown up to, level.
 */
export function climbOut(elevation, pause = null, { big = false, heavy = .5 } = {}) {
  const thin = Math.max(0, Math.min(1, elevation / 3300)), mix = (light, full) => light + (full - light) * heavy;
  const up = big ? mix(3000 + 1000 * thin, 4000 + 2000 * thin) : mix(3000 + 1000 * thin, 3300 + 1700 * thin);
  const on = big ? mix(3800 + 4000 * thin, 5900 + 6000 * thin) : mix(3900 + 3800 * thin, 4800 + 4200 * thin);
  const slope = mix(.087 - .015 * thin, .085 - .045 * thin), far = mix(.06, .06 - .022 * thin);
  const slopeAt = s => s < up - 1300 || s >= up && s < on || pause && s >= pause[0] && s < pause[1] ? 0 :
    s < up ? 165 / 1300 : pause && s >= pause[1] ? far : s < 14000 ? slope : Math.min(slope, .065);
  return Object.assign(slopeAt, { up, on });
}

/**
 * Fly `points` ({ x, z, alt }) from `start` ({ x, z, alt }).
 * near(s, x, z): distance (m) from the runway that sets the margin; skip: metres flown before the first check;
 * up(s): climb slope after s metres; dive: every descent is flown at once at the leg's start (fighters, helicopters; for
 * one point: an airliner's leg to the first fix of its approach).
 * dive as a number: at that slope instead of at once.
 * → { over: how far (m) the worst place lacks its clearance, legs: the same per leg (0: clear), least: the smallest
 *   height (m) over known ground }.
 */
export function clearance(points, start, top, { near, up = () => UP, skip = 0, dive = false }) {
  let h = start.alt, a = start, s = 0, over = 0, least = Infinity;
  const legs = [];
  for (const b of points) {
    const length = legOf(a, b), from = h, close = Math.min(near(s, a.x, a.z), near(s + length, b.x, b.z));
    const count = Math.max(1, Math.ceil(length / (close - length < 60000 ? 600 : 2000))), step = length / count;
    let lack = 0;
    for (let k = 1; k <= count; k++) {
      s += step;
      if (b.alt >= from) h = Math.min(b.alt, h + up(s) * step);
      else h = dive === true || length < 3000 ? b.alt : b.dive || dive ? Math.max(b.alt, h - (b.dive || dive) * step) : from + (b.alt - from) * k / count;
      if (s < skip) continue;
      const x = a.x + (b.x - a.x) * k / count, z = a.z + (b.z - a.z) * k / count, m = near(s, x, z), ground = top(x, z, width(m));
      lack = Math.max(lack, ground + margin(m) - h);
      least = Math.min(least, h - ground);
    }
    a = b;
    legs.push(lack);
    if (lack > over) over = lack;
  }
  return { over, legs, least };
}

/**
 * Raise a way down until it clears the ground, `points` from high to low and then `fix` with its fixed height.
 * most: the highest it can fly (m).
 * → { over, ground, least }: what is left over (m), ground the first climb cannot clear or height that cannot be lost before the
 *   fix, the first of the two alone, and the smallest height over known ground.
 */
export function raise(points, start, fix, top, rw, { up, skip = 0, dive = false, down = DOWN, round = 30.48, most = 12000 } = {}) {
  const near = (s, x, z) => Math.min(Math.hypot(x - rw.x, z - rw.z), start.low ? s : Infinity);
  const last = { ...fix, dive: dive > DIVE ? dive : DIVE }, way = [...points, last], limit = { near, up, skip, dive };
  const missing = state => state.legs.slice(0, -1).reduce((sum, lack) => sum + lack, 0);
  let state = clearance(way, start, top, limit);
  for (let pass = 0; pass < 6 && state.over > 0; pass++) {
    const before = state, was = points.map(p => p.alt);
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      // (a leg flown at its end's height from the start gains nothing from a higher start)
      const next = way[i + 1], at = dive || next.dive || next.alt < points[i].alt && legOf(points[i], next) < 3000;
      const lack = Math.max(state.legs[i], at ? 0 : state.legs[i + 1]);
      if (lack > 0) {
        const alt = Math.max(points[i].alt, Math.min(most, Math.ceil((points[i].alt + lack) / round) * round));
        if (alt > points[i].alt) { points[i].alt = alt; moved = true; }
      }
    }
    if (!moved) break;
    // no climb in the middle of a way down; from the ground the first point stays as low as its climb asks
    for (let i = points.length - 1; i > (start.low ? 1 : 0); i--) points[i - 1].alt = Math.max(points[i - 1].alt, points[i].alt);
    state = clearance(way, start, top, limit);
    // (a place that no height of these points cures must not lift the whole way again and again)
    if (missing(state) > missing(before) - 5) { points.forEach((p, i) => { p.alt = was[i]; }); state = before; break; }
  }
  // what is too high for the descent is carried on toward the fix
  let h = start.alt, a = start, s = 0, high = 0;
  for (const p of way) {
    const length = legOf(a, p), least = h - down * length;
    s += length;
    if (p === last) high = Math.max(0, least - fix.alt);
    else if (least > p.alt) p.alt = Math.ceil(least / round) * round;
    h = p.alt >= h ? Math.min(p.alt, h + (up?.(s) ?? UP) * length) : p.alt;
    a = p;
  }
  return { over: Math.max(state.over, high * 1.5), ground: state.over, least: state.least };
}
