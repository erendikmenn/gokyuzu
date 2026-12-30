// Game-only arrival vectors. Local x east, z south; clockwise track from north.
// The route, map, JS and WASM all consume the same short chords. Geometry and speed
// targets are compiled once, never on the simulation or draw loop.
import { tasFromCas } from '../flight/fixedwing-atmosphere.js';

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
      if (!loop) break;
      extra += rb;
    }
  }
  if (!best) return [];
  const points = best.pts;
  if (initial) points.unshift({ ...a, via: 'TIRMAN' });
  const end = points.at(-1);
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
    p.spd = (remaining > 60000 ? 260 : remaining > 30000 ? 235 : 210) * KT;
    next = p;
  }
  if (low) {
    points[0].spd = 210 * KT;
    points[0].alt = Math.min(points[0].alt, Math.ceil((height + 750) / STEP) * STEP);
  }
  return points;
}

// Fly straight past the departure end before banking. Tangent to the
// first en-route fix, including a destination behind the takeoff runway.
export function departureVectors(start, climb, elevation) {
  const p = forward(start, start.heading, 14500);
  const alt = elevation + 850, spd = 250 * KT, radius = 7500;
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
