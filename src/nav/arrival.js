// Game-only arrival vectors. Local x east, z south; clockwise track from north.
// The route, map, JS and WASM all consume the same short chords. Geometry and speed
// targets are compiled when the route changes, never on the simulation or draw loop.
import { tasFromCas } from '../flight/fixedwing-atmosphere.js';
import { DIVE, clearance, climbOut, raise } from './terrain-path.js';

const CLIMB = .09;   // heights asked for out of a valley: more than any airliner climbs at 250 kt
const SLOPE = .04, STEP = 30.48; // planned descent and 100 ft selection steps
const DEG = Math.PI / 180, KT = 1852 / 3600, TAU = 2 * Math.PI;
const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const turn = (d) => (d % TAU + TAU) % TAU;
const forward = (p, h, d) => ({ x: p.x + Math.sin(h) * d, z: p.z - Math.cos(h) * d });
const right = (p, h, d) => ({ x: p.x + Math.cos(h) * d, z: p.z + Math.sin(h) * d });

// Two signed circles, joined by their common tangent. The first allows for
// current true speed; the second is flown after slowing down. Opposite turns
// require a gap at least as wide as the sum of the radii.
function tangent(a, b, ra, rb) {
  const ca = right(a, a.track, ra), cb = right(b, b.track, rb);
  const d = distance(ca, cb);
  if (d <= Math.abs(rb - ra) + 1) return null;
  const hdg = Math.atan2(cb.x - ca.x, ca.z - cb.z) - Math.asin((rb - ra) / d);
  const first = turn((hdg - a.track) * Math.sign(ra));
  const last = turn((b.track - hdg) * Math.sign(rb));
  const straight = Math.sqrt(d * d - (rb - ra) ** 2);
  const length = first * Math.abs(ra) + straight + last * Math.abs(rb);
  return { a, b, ra, rb, ca, cb, hdg, first, last, length, straight };
}

function trace(path) {
  const { a, b, ra, rb, ca, cb, hdg, first, last, straight } = path;
  const points = [];
  function curve(center, radius, begin, sweep) {
    const n = Math.ceil(sweep / (4 * DEG));
    for (let i = 1; i <= n; i++) {
      const angle = begin + Math.sign(radius) * sweep * i / n;
      points.push({ ...right(center, angle, -radius), via: 'DÖNÜŞ', hiddenFix: i < n });
    }
  }
  curve(ca, ra, a.track, first);
  const start = right(ca, hdg, -ra);
  // Keep a single long en-route leg even across oceans. Subdivide only
  // the descent, so route storage and LNAV work are bounded.
  const n = Math.min(16, Math.ceil(straight / 22000));
  for (let i = 1; i <= n; i++) {
    const dist = straight > 352000 ? straight - 22000 * (n - i) : straight * i / n;
    points.push({ ...forward(start, hdg, dist), via: 'ARA BACAK', hiddenFix: i < n && !(i === 1 && dist > 22000) });
  }
  curve(cb, rb, hdg, last);
  points[points.length - 1] = { x: b.x, z: b.z, via: 'HİZALAN' };
  return points;
}

export function arrivalVectors(from, rw, fix, env) {
  const height = from.altitude, gs = Math.max(100, from.speed || 130);
  const low = from.agl < 300;
  const initial = low ? (from.onGround ? 14500 : Math.max(8000, 10000 - from.agl * 5)) : 0;
  const a = { ...forward(from, from.track, initial), track: from.track };
  // Reserve roll-in and a bank margin below the airliner's 25 degree
  // limiter, and enough straight flight to level the wings before the IF.
  const ra = Math.max(5700, gs * gs / (9.81 * Math.tan(17 * DEG)));
  const baseRadius = Math.max(5700, Math.min(ra, 8500));
  const drop = Math.max(0, height - fix.alt);
  const slow = Math.max(0, (from.ias || gs) - 210 * KT);
  const need = drop / SLOPE + slow * 200 + 3500;
  const ground = env?.terrain?.top, ways = [];
  let best = null;
  for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
    let extra = 7800;
    for (let attempt = 0; attempt < 9; attempt++) {
      // A long straight-in extension can begin at altitude. Size its
      // preceding turn for the true speed at that altitude, not for 210 KIAS.
      const turnAlt = Math.min(height, fix.alt + (extra + 25000) * SLOPE);
      const tas = tasFromCas(260 * KT, Math.max(0, turnAlt));
      const rb = Math.max(baseRadius, tas * tas / (9.81 * Math.tan(21 * DEG)));
      const b = { ...forward(fix, rw.course, -extra), track: rw.course };
      const path = tangent(a, b, sa * ra, sb * rb);
      if (!path) { extra += rb; continue; }
      const len = path.length + extra;
      if (len < need) { extra += Math.max(1000, (need - len) * .55); continue; }
      const loop = Math.max(0, Math.max(path.first, path.last) - 210 * DEG);
      let score = len + loop * ra;
      if (!best || score < best.score) {
        const pts = trace(path);
        // Prefer the turn with more clearance. The streamed world only
        // knows local elevations, so neither side is certified obstacle-free.
        if (env?.groundAt || env?.bounds) {
          for (const p of pts) {
            const b = env.bounds;
            if (b) score += Math.max(0, b.minX - p.x, p.x - b.maxX, b.minZ - p.z, p.z - b.maxZ) * .05;
            const h = Math.max(env.groundAt?.(p.x, p.z) ?? -Infinity, env.obstacleAt?.(p.x, p.z) ?? -Infinity);
            if (Number.isFinite(h)) score += Math.max(0, h + 300 - Math.max(height, fix.alt + 300)) * 4;
          }
        }
        if (!best || score < best.score) best = { pts, score };
      }
      if (ground) ways.push({ path, extra, b, sb, score: len + loop * ra });
      if (!loop) break;
      extra += rb;
    }
  }
  if (!best) return [];
  const way = { from, rw, fix, a, initial, low };
  const points = descend(best.pts, way);
  return ground ? clearArrival(points, ways, way, ground) : points;
}

/** The whole way to the approach's first fix with the height and speed of every point. slow: index of the first point flown at 210 kt. */
function descend(points, { from, rw, fix, a, initial, low }, slow = Infinity) {
  if (initial) { points.unshift({ ...a, via: 'TIRMAN' }); slow++; }
  const height = from.altitude, end = points.at(-1);
  const n = Math.min(25, Math.ceil(distance(end, fix) / 18000));
  for (let i = 1; i < n; i++) {
    points.push({ ...forward(end, rw.course, i * distance(end, fix) / n), via: 'ALÇAL', hiddenFix: i !== n - 1 });
  }
  // Separate the descent and speed change from the last turn. Each target
  // is reached on the leg going INTO the fix (not afterwards).
  let remaining = 0, next = fix;
  const top = Math.max(from.cruise || height, fix.alt + 300);
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    remaining += distance(p, next);
    p.alt = Math.round(Math.min(top, fix.alt + remaining * SLOPE) / STEP) * STEP;
    p.spd = (i >= slow ? 210 : remaining > 60000 ? 260 : remaining > 30000 ? 235 : 210) * KT;
    next = p;
  }
  if (low) {
    points[0].spd = 210 * KT;
    points[0].alt = Math.min(points[0].alt, Math.ceil((height + 750) / STEP) * STEP);
  }
  return points;
}

// ---- hills under the way down (env.terrain, a planned World flight): longer finals, other sides and circles before the final
const LEVEL = 11000, OUT = 50000, FINE = 6000, FURTHER = 6, CIRCLES = 3, HOLDS = 8, SMALL = 90, SAFE = 200, GAIN = 25, MUCH = 200, TURN = 1500;
const LAP = 36, MOST = 165, FIRST = 80;       // points: of a circle, of a way down, of a way out (a saved flight holds 256)

/** Legs of at most FINE m on the last 130 km: a height raised over a hill is given up again right behind it. */
function split(points, from, fix) {
  const out = [];
  let a = from;
  for (const p of points) {
    const n = distance(p, fix) < 130000 && !p.departure ? Math.ceil(distance(a, p) / FINE) : 1;
    for (let i = 1; i < n; i++) out.push({ x: a.x + (p.x - a.x) * i / n, z: a.z + (p.z - a.z) * i / n, via: 'ARA BACAK', hiddenFix: true });
    out.push(p);
    a = p;
  }
  // the leg to the first fix of the approach is not flown as a spread descent: leave it short
  for (let i = 1, n = Math.ceil(distance(a, fix) / FINE); i < n; i++)
    out.push({ x: a.x + (fix.x - a.x) * i / n, z: a.z + (fix.z - a.z) * i / n, spd: a.spd ?? 210 * KT, via: 'ALÇAL', hiddenFix: true });
  return out;
}

/** `laps` full circles from b (x, z, track) back to b. */
function circles(b, radius, laps) {
  const c = right(b, b.track, radius), n = LAP * laps, points = [];
  for (let i = 1; i <= n; i++) points.push({ ...right(c, b.track + Math.sign(radius) * TAU * laps * i / n, -radius), via: 'BEKLE', hiddenFix: i % LAP > 0 });
  return points;
}

/** `points` where they clear the ground, else the best of the other ways. `points.over`: clearance (m) that is still missing or height too much, `points.ground`: the clearance alone, `points.least`: the smallest height over ground. */
function clearArrival(points, ways, way, top) {
  const { from, rw, fix, low } = way;
  const start = { x: from.x, z: from.z, alt: from.altitude, low }, skip = low ? 4500 : 0, up = low ? climbOut(from.altitude) : undefined;
  const near = (s, x, z) => Math.min(Math.hypot(x - rw.x, z - rw.z), low ? s : Infinity);
  ({ over: points.over, least: points.least } = clearance([...points, { ...fix, dive: DIVE }], start, top, { near, skip, up }));
  points.ground = points.over;
  // (a little less than the 300 m asked for is no reason for a way twice as long)
  if (points.over <= SMALL && points.least >= SAFE) points.over = 0;
  if (points.over <= 0) return points;
  let best = points, least = Infinity;
  const tryWay = (pts, slow, cost, w, tried) => {
    if (cost >= least) return false;
    const way2 = descend(pts, way, slow), fine = split(way2, start, fix);
    if (fine.length > MOST) return false;
    // the points between take their share of the leg's descent
    for (let i = fine.length - 1, next = fix; i >= 0; next = fine[i--]) if (fine[i].alt == null) {
      fine[i].alt = Math.min(Math.max(from.cruise || 0, from.altitude), next.alt + distance(fine[i], next) * SLOPE);
      fine[i].alt = Math.round(fine[i].alt / STEP) * STEP; fine[i].spd ??= next.spd;
    }
    const { over, ground, least: close } = raise(fine, start, fix, top, rw, { skip, up });
    tried?.push({ w, over });
    if (cost + over * 1000 < least) { least = cost + over * 1000; best = fine; best.over = over; best.ground = ground; best.least = close; }
    return over <= 0;
  };
  ways.sort((p, q) => p.score - q.score);
  const all = [];
  for (const w of ways) for (let k = 0; k <= FURTHER; k++) {
    const b = { ...forward(fix, rw.course, -(w.extra + k * 5000)), track: rw.course }, path = tangent(w.path.a, b, w.path.ra, w.path.rb);
    if (path) all.push({ path, b, sb: w.sb, cost: path.length + w.extra + k * 5000 + Math.max(0, Math.max(path.first, path.last) - 210 * DEG) * Math.abs(w.path.ra) });
  }
  all.sort((p, q) => p.cost - q.cost);
  const tried = [];
  for (const w of all) if (tryWay(trace(w.path), Infinity, w.cost, w, tried)) return best;
  // too high at the final: lose it in circles where the ground allows them
  tried.sort((p, q) => p.over - q.over);
  for (let laps = 1; laps <= CIRCLES && best.over > 0; laps++) for (const { w } of tried.slice(0, HOLDS)) for (const side of [w.sb, -w.sb]) {
    const tas = tasFromCas(210 * KT, Math.max(0, fix.alt + 1500 + laps * 1500)), radius = Math.max(5200, tas * tas / (9.81 * Math.tan(20 * DEG)));
    const pts = trace(w.path), first = pts.length;
    pts.push(...circles(w.b, radius * side, laps));
    tryWay(pts, first, w.cost + laps * TAU * radius);
  }
  return best;
}

// Fly straight past the departure end before banking. Tangent to the
// first en-route fix, including a destination behind the takeoff runway.
export function departureVectors(start, climb, elevation, run = 14500, radius = 7500) {
  const p = forward(start, start.heading, run);
  const alt = elevation + 850, spd = 250 * KT;
  const points = [{ ...p, alt, spd, departure: 'TIRMAN' }];
  let best;
  for (const side of [-1, 1]) {
    const r = radius * side, c = right(p, start.heading, r), length = distance(c, climb);
    if (length <= radius) continue;
    const hdg = Math.atan2(climb.x - c.x, c.z - climb.z) + Math.asin(r / length);
    const sweep = turn((hdg - start.heading) * side);
    if (!best || sweep < best.sweep) best = { sweep, c, side };
  }
  if (!best || best.sweep < DEG) return points;
  const { c, side, sweep } = best, n = Math.ceil(sweep / (4 * DEG));
  for (let i = 1; i <= n; i++) {
    const angle = start.heading + side * sweep * i / n;
    const target = Math.min(climb.alt, alt + radius * sweep * i / n * .05);
    points.push({ ...right(c, angle, -radius * side), alt: target, spd, departure: 'ÇIKIŞ', hiddenFix: i !== n });
  }
  return points;
}

/**
 * The same out of a valley: `points` of departureVectors where they clear the ground, else an earlier turn, a turn to an
 * open side first, or up to two circles until the way to `climb` is clear. `points.over`: clearance (m) that is missing,
 * `points.least`: the smallest height over ground. load: see climbOut. airborne: from a start in the air.
 */
export function clearDeparture(start, climb, elevation, top, load, airborne = false) {
  const from = { x: start.x, z: start.z, alt: elevation, low: true }, spd = 250 * KT;
  const near = (s) => airborne ? s + 4000 : s;
  // (what lies before 4.5 km no turn avoids; behind the vectors the autopilot first accelerates, level: LEVEL m)
  // In the air it first gains speed, level: to the climb speed on the plain way (longer in thin air), to 250 kt on the others.
  const level = 10000 + 4 * Math.max(0, elevation - 2000);
  const check = (points, plain) => {
    let s = 0, a = start;
    for (const p of points) { s += distance(a, p); a = p; }
    const air = d => d < (plain ? level : 3000) || !plain && d >= s && d < s + LEVEL ? 0 : .06;
    return clearance([...points, climb], from, top, { near, up: airborne ? air : climbOut(elevation, [s, s + LEVEL], load), skip: airborne ? 0 : 4500 });
  };
  const tas = tasFromCas(spd, elevation + 1500), radius = Math.max(5000, tas * tas / (9.81 * Math.tan(20 * DEG)));
  const build = (run, side, sweep, leg) => {
    const p = forward(start, start.heading, run), points = [{ ...p, departure: 'TIRMAN' }];
    const arc = (at, heading, sign, angle) => {
      const c = right(at, heading, radius * sign), n = Math.ceil(angle / TAU * LAP);
      for (let i = 1; i <= n; i++) points.push({ ...right(c, heading + sign * angle * i / n, -radius * sign), departure: 'ÇIKIŞ', hiddenFix: i !== n });
    };
    let heading = start.heading;
    if (sweep) { arc(p, heading, side, sweep); heading += side * sweep; }
    if (leg) points.push({ ...forward(points.at(-1), heading, leg), departure: 'ÇIKIŞ' });
    // onto the way to the climb fix
    let turnTo = null;
    const at = points.at(-1);
    for (const sign of [-1, 1]) {
      const c = right(at, heading, radius * sign), length = distance(c, climb);
      if (length <= radius) continue;
      const angle = turn((Math.atan2(climb.x - c.x, c.z - climb.z) + Math.asin(radius * sign / length) - heading) * sign);
      if (!turnTo || angle < turnTo.angle) turnTo = { sign, angle };
    }
    if (!turnTo) return null;
    if (turnTo.angle > DEG) arc(at, heading, turnTo.sign, turnTo.angle);
    // on at 250 kt until the mountains lie below
    const out = points.at(-1), rest = distance(out, climb), on = Math.min(OUT, rest * .8);
    points.push({ x: out.x + (climb.x - out.x) * on / rest, z: out.z + (climb.z - out.z) * on / rest, departure: 'ÇIKIŞ' });
    let s = 0, a = start;
    for (const q of points) {
      s += distance(a, q); a = q;
      q.alt = Math.min(climb.alt, elevation + Math.max(450, (s - 2500) * CLIMB)); q.spd = spd;
    }
    points.way = s + distance(a, climb);
    return points;
  };
  // (in the air the plain way has no point of its own: a turn at once to the climb fix)
  const usual = airborne ? [] : departureVectors(start, climb, elevation), flown = airborne && build(500, 1, 0, 0) || usual;
  Object.assign(usual, check(flown, airborne));
  if (usual.over <= 0) return usual;
  let best = usual, least = Infinity;
  const tryWay = (...way) => {
    const points = build(...way);
    if (!points || points.way >= least || points.length > FIRST) return;
    const state = check(points), cost = points.way + state.over * 1000;
    if (cost < least) { least = cost; best = Object.assign(points, state); }
  };
  // No turn (begun up to TURN m before its point) while the wings are near the ground. During the level part, low over
  // the hills beside the runway, only for a way that is much better.
  const { up, on } = climbOut(elevation, null, load), runs = airborne ? [5500, 2500, 500] : [14500, 11000, 8000, 5500];
  const search = (from, to, gain) => {
    const before = best;
    least = Infinity;
    for (const laps of [0, 1, 2]) {
      for (const run of runs) {
        if (!airborne && (run < from + TURN || run >= to + TURN)) continue;
        if (!laps) tryWay(run, 1, 0, 0);
        for (const side of [-1, 1]) for (let k = laps ? 0 : 1; k < 12; k++) for (const leg of [0, 15000, 30000]) tryWay(run, side, (k / 12 + laps) * TAU, leg);
      }
      if (best.over <= 0) break;
    }
    if (before.over - Math.max(0, best.over) <= gain) best = before;
  };
  search(on, Infinity, 0);
  if (best !== usual && best.over > 0 && best.over >= usual.over - GAIN) best = usual;
  if (!airborne && best.over > MUCH) search(up, on, best.least < 0 ? GAIN : MUCH);
  return best;
}
