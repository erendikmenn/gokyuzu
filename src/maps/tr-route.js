// A flight between any two airfields of the Türkiye map as a route for the autopilot: runway heading, climb (over the field
// where the mountains stand too close), cruise above the highest ground of the way, the way down on the side where the
// valley is open, approach (nav/route.js). The helicopter looks for low passes instead of climbing over the summits.
//
// Ground: the highest point of every 4 km square from the terrain index, so the whole way is known before it is loaded.
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { buildApproach } from '../nav/route.js';
import { highGround } from '../world-sf/terrain-tree.js';
import { STARTS } from './tr-starts.js';

const LEVEL = 9;                                         // squares of 4096 m under the 2097 km root
// up / down: slopes every aircraft of the class holds (m a metre); dive: the steepest the autopilot goes down; join: no step closer to the approach; run: length of the first leg; loop: racetrack w x l (m); strip: runway length it asks for where the field has one; high: `clear` of the second try where the first way sets off the terrain warning
const CLASSES = {
  airliner: { up: 0.052, down: 0.052, dive: 0.095, join: 4000, run: 12800, rise: 1250, gate: 42000, above: 1740, clear: 450, strip: 2300, high: 620, loop: [9000, 13000], cruise: [[0, 6400], [450e3, 8500], [800e3, 10400]] },
  fighter: { up: 0.11, down: 0.075, dive: 0.3, join: 4000, run: 12800, rise: 1250, gate: 42000, above: 1740, clear: 450, strip: 1800, loop: [9000, 12000], cruise: [[0, 4900], [450e3, 7300]] },
  helicopter: { up: 0.075, down: 0.07, dive: 0.11, join: 900, run: 5200, rise: 630, gate: 16500, above: 920, clear: 250, strip: 0, loop: [3000, 5000], cruise: [[0, 3100]] },
};
const reliefs = new WeakMap();

/** { top(x, z), over(x0, z0, x1, z1) }: highest ground around a point / along a line, 2 to 6 km to either side. */
export function relief(tree) {
  if (reliefs.has(tree)) return reliefs.get(tree);
  const n = 1 << LEVEL, cell = tree.header.rootSize / n, raw = highGround(tree, LEVEL), near = new Int16Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let h = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) h = Math.max(h, raw[b * n + a]);
    near[j * n + i] = h;
  }
  const { rootMinX: X, rootMinZ: Z } = tree.header, at = v => Math.max(0, Math.min(n - 1, Math.floor(v / cell)));
  const top = (x, z) => near[at(z - Z) * n + at(x - X)];
  const r = { n, cell, X, Z, near, top, over(x0, z0, x1, z1) {
    const count = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1500) || 1;
    let h = 0;
    for (let k = 0; k <= count; k++) h = Math.max(h, top(x0 + (x1 - x0) * k / count, z0 + (z1 - z0) * k / count));
    return h;
  } };
  reliefs.set(tree, r);
  return r;
}

/** Way of the helicopter: shortest where climbing above `base` costs distance. Points between the ends, straightened. */
function lowWay(r, a, b, base, clear) {
  const { n, cell, X, Z, near } = r;
  const cellOf = p => [Math.floor((p.x - X) / cell), Math.floor((p.z - Z) / cell)];
  const [ai, aj] = cellOf(a), [bi, bj] = cellOf(b), pad = 24;
  const i0 = Math.max(0, Math.min(ai, bi) - pad), j0 = Math.max(0, Math.min(aj, bj) - pad);
  const w = Math.min(n - 1, Math.max(ai, bi) + pad) - i0 + 1, h = Math.min(n - 1, Math.max(aj, bj) + pad) - j0 + 1;
  const cost = new Float64Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
  const price = k => { const over = near[(j0 + (k / w | 0)) * n + i0 + k % w] + clear - base; return over > 0 ? 1 + over / 260 : 1; };
  const start = (aj - j0) * w + ai - i0, goal = (bj - j0) * w + bi - i0;
  const guess = k => Math.hypot(k % w - goal % w, (k / w | 0) - (goal / w | 0));
  const heap = [], less = (p, q) => p[0] < q[0];
  const push = (e) => { let k = heap.push(e) - 1; while (k && less(heap[k], heap[k - 1 >> 1])) { const p = k - 1 >> 1; [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } };
  const pop = () => {
    const e = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; for (let k = 0; ;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[k])) break; [heap[k], heap[c]] = [heap[c], heap[k]]; k = c; } }
    return e[1];
  };
  cost[start] = 0; push([guess(start), start]);
  while (heap.length) {
    const k = pop();
    if (k === goal) break;
    if (done[k]) continue;
    done[k] = 1;
    const x = k % w, y = k / w | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy || x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h) continue;
      const q = k + dy * w + dx, c = cost[k] + (dx && dy ? Math.SQRT2 : 1) * (price(k) + price(q)) / 2;
      if (c < cost[q]) { cost[q] = c; from[q] = k; push([c + guess(q), q]); }
    }
  }
  const way = [b];
  for (let k = from[goal]; k >= 0 && k !== start; k = from[k]) way.push({ x: X + (i0 + k % w + .5) * cell, z: Z + (j0 + (k / w | 0) + .5) * cell });
  way.push(a);
  way.reverse();
  // straighten: from each point to the farthest one that is reached no higher than along the way itself
  const out = [];
  for (let k = 0; k < way.length - 1;) {
    let best = k + 1, high = r.over(way[k].x, way[k].z, way[k + 1].x, way[k + 1].z);
    for (let m = k + 2; m < way.length; m++) {
      high = Math.max(high, r.over(way[m - 1].x, way[m - 1].z, way[m].x, way[m].z));
      if (r.over(way[k].x, way[k].z, way[m].x, way[m].z) <= Math.max(high + 40, base - clear)) best = m;
    }
    k = best;
    if (k < way.length - 1) out.push(way[k]);
  }
  return out;
}

/** Runway ends of a field an aircraft can land on with their marks, the best first: guided, long, with open ground before it. */
function landings(runways, icao, course, r, want, strip) {
  const all = runwayEnds(runways).filter(e => e.airport === icao && e.landing), hill = STARTS[icao]?.hill || [];
  const open = all.filter(e => !hill.includes(e.ident)), free = open.length ? open : all;
  const enough = Math.min(strip, Math.max(0, ...free.map(e => e.length))), ends = free.filter(e => e.length >= enough);   // (a short cross runway is no choice for a jet)
  const guided = new Set(runways.airports.find(a => a.icao === icao).runways.flatMap(w => w.ends).filter(e => e.glideslope).map(e => e.ident));
  const score = (e) => {
    let steep = 0;
    for (let d = 9000; d <= 26000; d += 1500) steep = Math.max(steep, (r.top(e.x - e.dx * d, e.z - e.dz * d) - e.elevation) / d);
    const turn = Math.abs(Math.atan2(Math.sin(e.course - course), Math.cos(e.course - course)));
    return (e.ident === want ? 100 : 0) + (guided.has(e.ident) ? 1.6 : 0) + Math.min(e.length || 0, 3000) / 1000 - Math.max(0, steep - .03) * 40 - turn * .8;
  };
  return ends.map(e => [score(e), e]).sort((a, b) => b[0] - a[0]).slice(0, 5);
}

/** Lowest height at the start of a line that clears the ground when it rises (slope > 0) from there on. */
function needed(r, a, b, slope, clear, skip) {
  const length = Math.hypot(b.x - a.x, b.z - a.z), count = Math.ceil(length / 1500) || 1;
  let h = 0;
  for (let k = 0; k <= count; k++) {
    const s = length * k / count;
    if (s >= skip) h = Math.max(h, r.top(a.x + (b.x - a.x) * k / count, a.z + (b.z - a.z) * k / count) + clear - slope * s);
  }
  return h;
}

/** The same from the loaded ground, close to the airfield where a 4 km square says too little. */
function neededNear(env, a, b, slope, clear, reach) {
  if (!env?.groundAt) return 0;
  const length = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
  let h = 0;
  for (let s = 0; s <= Math.min(length, reach); s += 400) for (const w of [-600, 0, 600]) h = Math.max(h, env.groundAt(a.x + dx * s - dz * w, a.z + dz * s + dx * w) + clear - slope * s);
  return h;
}

/** Highest loaded ground on the last `reach` metres before a: there the aircraft is as low as at a (see stairs). */
function lowest(env, a, b, reach) {
  if (!env?.groundAt) return -1e4;
  const length = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
  let h = -1e4;
  for (let s = 0; s <= reach; s += 300) for (const w of [-250, 0, 250]) h = Math.max(h, env.groundAt(a.x + dx * s - dz * w, a.z + dz * s + dx * w));
  return h;
}

/** Slope of the straight line from a (at height h) to b that stays above the ground between them. */
function slopeOver(r, env, a, h, b, clear, near) {
  const length = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
  let slope = 0;
  for (let s = 1500; s < length; s += 750) {
    const x = a.x + dx * s, z = a.z + dz * s, g = env?.groundAt && s < near + 12000 ? Math.max(env.groundAt(x, z), env.groundAt(x - dz * 800, z + dx * 800), env.groundAt(x + dz * 800, z - dx * 800)) + clear * .6 : r.top(x, z) + clear * .7;
    slope = Math.max(slope, (g - h) / s);
  }
  return slope;
}

/** Racetracks from p, along (dx, dz) and turned from it, to either side: four corners, the last one near p. */
function* tracks(p, dx, dz, [wide, long]) {
  for (const size of [1, .75]) for (const turn of [0, 45, -45, 90, -90]) for (const side of [1, -1]) {
    const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), w = wide * size, l = long * size / 2;
    const ux = dx * c - dz * s, uz = dz * c + dx * s, vx = -uz * side * w, vz = ux * side * w;
    yield { points: [{ x: p.x + ux * l, z: p.z + uz * l }, { x: p.x + ux * l + vx, z: p.z + uz * l + vz },
      { x: p.x - ux * l + vx, z: p.z - uz * l + vz }, { x: p.x - ux * l, z: p.z - uz * l }], length: 2 * w + 4 * l, turn: Math.abs(turn) + (1 - size) * 90 };
  }
}

/** How far (m) the ground stands above a way that starts at height h and changes by `slope` a metre up to `limit`. */
const STEP = 350;                                        // (at 700 m a sharp ridge beside a runway slips through)
function blocked(ground, way, h, slope, limit, skip = 0) {
  let s = 0, worst = -1e4;
  for (let k = 1; k < way.length; k++) {
    const p = way[k - 1], q = way[k], d = Math.hypot(q.x - p.x, q.z - p.z);
    for (let m = STEP; m <= d; m += STEP) {
      if (s + m < skip) continue;
      const at = slope > 0 ? Math.min(limit, h + slope * (s + m)) : Math.max(limit, h + slope * (s + m));
      worst = Math.max(worst, ground(p.x + (q.x - p.x) * m / d, p.z + (q.z - p.z) * m / d) - at);
    }
    s += d;
  }
  return worst;
}
const lapped = (p, track, laps) => [p, ...Array.from({ length: 4 * laps }, (_, k) => track.points[k % 4])];
/**
 * Break the ways down into steps. The autopilot goes down to a point's height as soon as it has passed the one before, at
 * its full rate, and flies the rest level: over a range the straight line between two points stands well above that way.
 * Every step ends on the line, as far ahead as the ground lets the aircraft be low that early.
 */
function stairs(points, { r, env, c, rw, category, start }) {
  const near = (x, z, dx, dz) => Math.max(...[-600, 0, 600].map(w => env.groundAt(x - dz * w, z + dx * w)));
  const entry = () => {
    const b = points[points.length - 1], a = points[points.length - 2] || start;
    return buildApproach(rw, category, { x: b.x, z: b.z, track: Math.atan2(b.x - a.x, -(b.z - a.z)) }, env)[0];
  };
  const split = (a, b, end) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / d, dz = (b.z - a.z) / d, steps = [], n = Math.floor(d / 500);
    if (a.alt - b.alt < 60 || n < 4) return steps;
    const line = s => a.alt + (b.alt - a.alt) * s / d, high = new Float64Array(n + 1);
    for (let k = 0; k <= n; k++) {
      const s = k * 500, x = a.x + dx * s, z = a.z + dz * s;
      high[k] = r.top(x, z);
      if (env?.groundAt && line(s) - high[k] < c.clear) high[k] = near(x, z, dx, dz);
    }
    let from = 0, alt = a.alt;
    // `part`: how much of the line's own height above the ground must be left while the aircraft is below it
    const clear = (to, low, part) => {
      for (let k = from; k <= Math.min(to, n); k++) {
        const free = Math.max(0, line(k * 500) - high[k]);
        if (Math.max(low, alt - c.dive * (k - from) * 500) < high[k] + Math.min(c.clear, Math.max(free * part, Math.min(70, free * .9)))) return false;
      }
      return true;
    };
    const most = Math.floor((d - end) / 500);              // no step closer to b
    while (from + 3 <= most && !clear(n, b.alt, .6)) {
      let to = 0;
      for (const part of [.6, .4, .2]) {
        for (to = most; to > from + 3 && !clear(to, line(to * 500), part);) to--;
        if (to > from + 3) break;
      }
      to = Math.max(to, from + 3);
      alt = line(to * 500);
      steps.push({ x: a.x + dx * to * 500, z: a.z + dz * to * 500, alt });
      from = to;
    }
    return steps;
  };
  for (let k = points.length - 1; k > 0; k--) points.splice(k, 0, ...split(points[k - 1], points[k], 1500));
  // the leg into the approach: the steps must not change how the approach begins (nav/route.js looks at the last point)
  const first = entry(), last = points[points.length - 1];
  if (first && first.kind !== 'faf') {
    const same = (now) => now && now.kind === first.kind && Math.hypot(now.x - first.x, now.z - first.z) < 50, n = points.length;
    for (const join of [c.join, c.join * 1.4]) {
      points.length = n;
      points.push(...split(last, first, join));
      if (same(entry())) return;
    }
    while (points.length > n && !same(entry())) points.pop();
  }
}
/** The corners of `laps` rounds with heights from h0 to h1, even along the way. */
function rounds(p, track, laps, h0, h1) {
  const way = lapped(p, track, laps), at = [0];
  for (let k = 1; k < way.length; k++) at.push(at[k - 1] + Math.hypot(way[k].x - way[k - 1].x, way[k].z - way[k - 1].z));
  return way.slice(1).map((q, k) => ({ ...q, alt: h0 + (h1 - h0) * at[k + 1] / at[at.length - 1] }));
}

/** A sharp turn at b (more than 100°) swings wide: does `hit(x, z, metres from b)` hold anywhere on its circle? flown: metres since the start. */
export function turned(a, b, c, flown, hit) {
  const R = flown < 20000 ? 2500 : 5000;                 // (105 m/s in the climb, 150 m/s later, at a bank of 25°)
  const d = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
  const right = dx * (c.z - b.z) - dz * (c.x - b.x), turn = Math.atan2(right, dx * (c.x - b.x) + dz * (c.z - b.z)), side = turn < 0 ? -1 : 1;
  if (Math.abs(turn) < 100 * Math.PI / 180) return false;
  for (let t = .3; t <= Math.abs(turn); t += .3) {
    const s = Math.sin(t) * R, w = (1 - Math.cos(t)) * R * side;
    if (hit(b.x + dx * s - dz * w, b.z + dz * s + dx * w, t * R)) return true;
  }
  return false;
}

/**
 * How long (s) the way sets off the airliners' "TERRAIN" (EGPWS mode 2 of audio/alertlogic.js: the ground comes up too fast
 * for the height above it), with the heights the autopilot flies: down at its full rate right behind a point, then level.
 */
function warned({ points, runway: rw }, start, env, r, c, base) {
  const last = points[points.length - 1], prev = points[points.length - 2] || start;
  const down = buildApproach(rw, 'airliner', { x: last.x, z: last.z, track: Math.atan2(last.x - prev.x, -(last.z - prev.z)) }, env);
  let { x, z } = start, h = base, free = null, time = 0, flown = 0;
  const way = [...points, ...down];
  for (const [k, p] of way.entries()) {
    const d = Math.hypot(p.x - x, p.z - z), from = h, slope = p.kind === 'thr' || p.kind === 'faf' && down[0] === p;
    const v = p.kind === 'thr' ? 75 : p.kind ? 95 : 128, top = p.kind === 'thr' ? 789 : p.kind ? 1650 : 1920;   // m/s, ft
    for (let s = 250; s <= d; s += 250) {
      const px = x + (p.x - x) * s / d, pz = z + (p.z - z) * s / d;
      h = p.alt >= from ? Math.min(p.alt, from + c.up * s) : slope ? Math.min(from, rw.elevation + (Math.hypot(px - rw.x, pz - rw.z) + 300) * rw.gsTan) : Math.max(p.alt, from - c.dive * s);
      if (flown + s < 6000 || h - r.top(px, pz) > 700) { free = null; s += 750; continue; }
      const now = (h - env.groundAt(px, pz)) / .3048, rate = free === null ? 0 : (free - now) * v / 250 * 60;
      free = now;
      if (rate > 0 && now > 200 && now < top && now < (now < 1220 ? .7895 * rate - 1579 : 522 + .1968 * rate)) time += 250 / v * (now < 1000 ? 2 : 1);
      if (now < 330 && p.kind !== 'thr') time += 60;       // (100 m)
    }
    h = p.alt >= from ? Math.min(p.alt, from + c.up * d) : slope ? p.alt : Math.max(p.alt, from - c.dive * d);
    if (way[k + 1] && turned({ x, z }, p, way[k + 1], flown + d, (a, b, s) => Math.max(h, Math.min(way[k + 1].alt, h + c.up * s)) - env.groundAt(a, b) < 150)) time += 60;
    x = p.x; z = p.z; flown += d;
  }
  return time;
}

/**
 * Plan the way: { points: [{ x, z, alt }], runway, cruise } without the approach's own points.
 * start: { x, z, heading, altitude (0 on the ground), airport }, to: { airport, arrival }, ground: height under the start.
 */
export function planFlight(flight) {
  const c = CLASSES[flight.category] || CLASSES.airliner, first = plan(flight, c, 0), { start, env } = flight;
  if (!first || !c.high || !env?.groundAt) return first;
  // an airliner tries higher ways and other sides until one is quiet
  const r = relief(flight.tree), base = Math.max(flight.ground || 0, start.altitude || 0), high = { ...c, clear: c.high };
  const cost = p => p.points.reduce((sum, q, k) => sum + Math.hypot(q.x - (p.points[k - 1] || start).x, q.z - (p.points[k - 1] || start).z), 0) + (p.warned = warned(p, start, env, r, c, base)) * 6000;
  let best = first, least = cost(first);
  for (const [k, n] of [[high, 0], [c, 1], [high, 1], [c, 2], [high, 2], [c, 3], [c, 4], [c, 5]]) {
    if (!best.warned) break;
    const p = plan(flight, k, n), m = cost(p);
    if (m < least) { best = p; least = m; }
  }
  return best;
}
function plan({ tree, runways, start, to, category, ground = 0, env = null }, c, nth) {
  const r = relief(tree), rotor = category === 'helicopter';
  const field = runways.airports.find(a => a.icao === to.airport);
  if (!field?.center) return null;
  const course = Math.atan2(field.center.x - start.x, -(field.center.z - start.z));
  const distance = Math.hypot(field.center.x - start.x, field.center.z - start.z);
  const ends = landings(runways, to.airport, course, r, to.arrival, c.strip);
  if (!ends.length) return null;
  const hx = Math.sin(start.heading), hz = -Math.cos(start.heading);
  const base = Math.max(ground, start.altitude || 0);
  const airborne = (start.altitude || 0) > ground + 60, points = [];
  const surface = env?.groundAt ? (x, z) => env.groundAt(x, z) + (rotor ? 110 : 160) : (x, z) => r.top(x, z) + 60;
  const rise = Math.max(ground + c.rise, (start.altitude || 0) + c.rise * .65);
  // ---- ways out: runway heading, or a turn to the open side when the ground ahead rises faster than the aircraft
  const leave = ([run, turn]) => {
    const a = turn * Math.PI / 180, way = [start, { x: start.x + hx * c.run * run, z: start.z + hz * c.run * run }];
    let dx = hx, dz = hz;
    if (turn) {
      dx = hx * Math.cos(a) - hz * Math.sin(a); dz = hz * Math.cos(a) + hx * Math.sin(a);
      way.push({ x: way[1].x + dx * c.run, z: way[1].z + dz * c.run });
    }
    const length = c.run * (run + (turn ? 1 : 0)), end = way[way.length - 1];
    return { way, end, dx, dz, length, have: Math.min(rise, base + c.up * length), hit: Math.max(0, blocked(surface, way, base, c.up, rise, airborne ? 0 : 3000)),
      cost: turn * turn / 90 * 60 + (run < 1 ? 3000 : 0) + (turn ? Math.hypot(field.center.x - end.x, field.center.z - end.z) - distance + c.run : 0) * .5 };
  };
  const outs = [[1, 0], [.55, 0], [.55, 45], [.55, -45], [.55, 90], [.55, -90], [.36, 90], [.36, -90], [.36, 140], [.36, -140]].map(leave);
  // a hill right behind the runway: turn away as soon as it is flown over
  if (outs.every(o => o.hit)) outs.push(...[[.2, 60], [.2, -60], [.2, 100], [.2, -100], [.2, 140], [.2, -140]].map(leave));
  let out = outs.reduce((a, b) => b.hit * 200 + b.cost < a.hit * 200 + a.cost - 1 ? b : a);
  let first = out.end;
  // ---- the gate: where the way down ends and the approach begins, straight in or from the side that lies open
  const gates = new Map();                              // the best one of every kind: runway end, join, side
  for (const [mark, end] of ends) {
    const straight = buildApproach(end, category, { x: end.x - end.dx * c.gate, z: end.z - end.dz * c.gate, track: end.course }, env);
    const level = straight.find(p => p.kind === 'if') || straight[0], near = rotor ? 2500 : 6000, fixes = [{ x: level.x, z: level.z, alt: level.alt }];
    // a hill under the level part before the glide slope: join the slope itself farther out (nav/route.js "established")
    if (!rotor) { const d = Math.hypot(level.x - end.x, level.z - end.z) + 3300; fixes.push({ x: end.x - end.dx * d, z: end.z - end.dz * d, alt: end.elevation + (d + 300) * end.gsTan, own: true }); }
    // from the side the approach turns in over a base point at 45 degrees (nav/route.js)
    const over45 = (f, turn) => { const a = Math.sign(turn) * Math.PI / 4, k = 1e4; return { x: f.x + (-end.dx * Math.cos(a) + end.dz * Math.sin(a)) * k, z: f.z + (-end.dz * Math.cos(a) - end.dx * Math.sin(a)) * k }; };
    for (const f of fixes) for (const turn of f.own ? [0, 25, -25, 40, -40] : [0, 25, -25, 45, -45, 80, -80, 115, -115]) for (const far of [1, .75, .55]) {
      const a = turn * Math.PI / 180, dx = -end.dx * Math.cos(a) + end.dz * Math.sin(a), dz = -end.dz * Math.cos(a) - end.dx * Math.sin(a);
      const d = (c.gate - Math.hypot(f.x - end.x, f.z - end.z)) * far, g = { x: f.x + dx * d, z: f.z + dz * d }, most = f.alt + c.down * 1.15 * d;
      const least = Math.max(needed(r, f, g, c.down, c.clear * .7, near), neededNear(env, f, g, c.down, rotor ? 120 : 200, near));   // (from the fix up to the gate)
      const alt = Math.max(end.elevation + c.above, r.top(g.x, g.z) + c.clear * .7, f.alt + Math.min(c.down * 1.15, slopeOver(r, env, f, f.alt, g, c.clear, near)) * d), over = Math.max(0, alt - most) + Math.max(0, least - f.alt) * 6 + Math.max(0, lowest(env, f, Math.abs(turn) > 45 ? over45(f, turn) : g, c.join * (Math.abs(turn) === 45 ? 1.4 : 1) * (1 - c.down / c.dive) + 600) + 70 - f.alt) * 40;
      const cost = over * 40 + Math.hypot(g.x - first.x, g.z - first.z) + d * .8 + Math.abs(turn) * 90 + (far < 1 ? 4000 : 0) + (ends[0][0] - mark) * 9000 + (f.own ? 3000 : 0);
      const kind = end.ident + (f.own ? '=' : ' ') + Math.sign(turn), best = gates.get(kind);
      if (!best || cost < best.gate.cost) gates.set(kind, { gate: { ...g, cost, alt, most: Math.max(most, alt) }, fix: f, rw: end, step: rotor && least > f.alt + 10 ? { least, d, near } : null });
    }
  }
  const { gate, fix, rw, step } = [...gates.values()].sort((a, b) => a.gate.cost - b.gate.cost)[Math.min(nth, gates.size - 1)];
  // ---- cruise: the class's level for the distance, or what the ground asks for
  let level = c.cruise.filter(([from]) => distance >= from).pop()[1];
  const side = { x: gate.x, z: gate.z };
  const way = rotor ? lowWay(r, first, side, level, c.clear) : [];
  const line = [first, ...way, side];
  const need = line.slice(1).map((p, k) => r.over(line[k].x, line[k].z, p.x, p.z) + c.clear);
  if (!rotor) level = Math.max(level, need[0]);
  // short flights stay low when the ground allows it
  const total = line.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - line[k].x, p.z - line[k].z), 0);
  const reach = (total + rise / c.up + gate.alt / c.down) / (1 / c.up + 1 / c.down);
  level = Math.min(level, Math.max(reach, ...need, rise, gate.alt));
  // ---- the climb: on the way, or in a racetrack over the open side until the ground ahead is cleared
  const next = line[1], lift = o => Math.min(Math.max(needed(r, o.end, next, c.up, c.clear * .7, env ? 5000 : 3000), neededNear(env, o.end, next, c.up, rotor ? 110 : 160, 5000)), level);
  let loop = null;
  if (lift(out) > out.have + 60) {
    for (const o of outs) {
      const up = lift(o) - o.have;
      if (up <= 60) { const cost = o.hit * 200 + o.cost; if (!loop || cost < loop.cost) loop = { cost, o, laps: 0 }; continue; }
      for (const t of tracks(o.end, o.dx, o.dz, c.loop)) {
        const laps = Math.ceil(up / (c.up * t.length)), hit = Math.max(o.hit, blocked(surface, lapped(o.end, t, laps), o.have, c.up, 1e5));
        const cost = hit * 200 + o.cost + laps * t.length + t.turn * 20;
        if (!loop || cost < loop.cost) loop = { cost, o, t, laps, up };
      }
    }
    out = loop.o;
    first = line[0] = out.end;
  }
  const dx = next.x - first.x, dz = next.z - first.z, length = Math.hypot(dx, dz) || 1;
  if (out.way.length > 2) points.push({ ...out.way[1], alt: Math.max(base + c.up * out.length * .4, ground + c.rise * .5) });
  points.push({ x: first.x, z: first.z, alt: loop?.laps ? out.have : rise });
  let have = out.have;
  if (loop?.laps) {
    points.push(...rounds(first, loop.t, loop.laps, out.have, out.have + loop.up));
    have += loop.up;
  } else if (out.way.length === 2 && (dx * hx + dz * hz) / length < -.35) {
    const s = (hx * dz - hz * dx >= 0 ? 1 : -1) * (rotor ? 3300 : 14000);
    let turn = null;
    for (const w of [s, -s, s * .6, -s * .6]) {
      const p = { x: first.x - hz * w, z: first.z + hx * w }, hit = Math.max(0, blocked(surface, [first, p], have, c.up, level)), cost = hit * 200 + (w === s ? 0 : 4000) + Math.hypot(p.x - next.x, p.z - next.z) * .2;
      if (!turn || cost < turn.cost) turn = { cost, hit, p, w };
    }
    let round = null;                                  // no room to turn away on either side: once round in the valley
    if (turn.hit) for (const t of tracks(first, hx, hz, c.loop)) {
      const hit = Math.max(0, blocked(surface, lapped(first, t, 1), have, c.up, 1e5));
      if (hit < (round?.hit ?? turn.hit)) round = { hit, t };
    }
    if (round) {
      const top = Math.max(have, Math.min(level, have + c.up * round.t.length));
      points.push(...rounds(first, round.t, 1, have, top));
      have = top;
    } else {
      have = Math.max(have, Math.min(level, have + c.up * Math.abs(turn.w)));   // (a start in the high mountains may lie above the cruise)
      points.push({ ...turn.p, alt: Math.max(have, Math.min(level, rise + c.rise * .55)) });
    }
  }
  const from = points[points.length - 1];
  // ---- the way down starts where the slope meets the gate; a racetrack at the gate loses what is left
  const last = line[line.length - 2] === first ? from : line[line.length - 2];
  const drop = Math.max(needed(r, side, last, c.down, c.clear * .7, 0), gate.alt);
  const low = Math.min(Math.max(drop, gate.alt), level);
  const legs = [from, ...way, side].slice(1).map((p, k, all) => ({ a: k ? all[k - 1] : from, b: p, h: Math.max(rotor ? 0 : level, need[k]) }));
  if (rotor) for (const l of legs) l.h = Math.max(l.h, Math.min(level, l.h + 400));
  legs.forEach((l, k) => {
    const d = Math.hypot(l.b.x - l.a.x, l.b.z - l.a.z), ux = (l.b.x - l.a.x) / d, uz = (l.b.z - l.a.z) / d;
    const before = k ? points[points.length - 1].alt : have, after = k < legs.length - 1 ? Math.max(l.h, legs[k + 1].h) : low;
    const up = Math.min(d, Math.max(0, l.h - before) / c.up), h = Math.max(before, Math.min(l.h, before + c.up * d));
    const down = Math.min(d - up, Math.max(0, h - after) / c.down);
    if (up > 2500 && d - up > 2500) points.push({ x: l.a.x + ux * up, z: l.a.z + uz * up, alt: h });
    if (down > 2500 && d - down - up > 2500) points.push({ x: l.b.x - ux * down, z: l.b.z - uz * down, alt: h });
    points.push({ x: l.b.x, z: l.b.z, alt: Math.max(after, h - c.down * (d - up)) });   // (what is too high at the gate goes in the racetrack there)
  });
  const enter = points[points.length - 1].alt;
  if (enter > gate.most + 60) {
    const m = Math.hypot(fix.x - side.x, fix.z - side.z) || 1, far = env?.groundAt ? (x, z) => Math.min(surface(x, z), r.top(x, z) + 60) : surface;
    let best = null;
    for (const t of tracks(side, (fix.x - side.x) / m, (fix.z - side.z) / m, c.loop)) {
      const laps = Math.ceil((enter - gate.most) / (c.down * t.length));
      const cost = Math.max(0, blocked(far, lapped(side, t, laps), enter, -c.down, gate.most)) * 200 + laps * t.length + t.turn * 20;
      if (!best || cost < best.cost) best = { cost, t, laps };
    }
    points.push(...rounds(side, best.t, best.laps, enter, gate.most));
    points.push({ x: side.x, z: side.z, alt: gate.most });
  }
  if (fix.own) points.push({ x: fix.x, z: fix.z, alt: fix.alt });
  else if (step) {                                                             // the helicopter passes the last ridge first
    const m = Math.hypot(side.x - fix.x, side.z - fix.z), dx = (side.x - fix.x) / m, dz = (side.z - fix.z) / m;
    let best = null;
    for (let s = 400; s <= step.near; s += 200) { const h = surface(fix.x + dx * s, fix.z + dz * s); if (!best || h - c.down * s > best.h - c.down * best.s) best = { s, h }; }
    points.push({ x: fix.x + dx * best.s, z: fix.z + dz * best.s, alt: best.h + 30 });
  }
  stairs(points, { r, env, c, rw, category, start });
  return { points, runway: rw, cruise: Math.max(...points.map(p => p.alt)), distance };
}
