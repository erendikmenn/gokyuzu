// WORLD kinematic guidance up to the first frame of runway-trial's A350 final.
// Distances are horizontal metres. Heights are MSL, independent of the map floor.
import { Vector3 } from 'three';
import spec from '../../aircraft/a350/spec.js';
import { createAero, flapConfig } from '../../flight/fixedwing-aero.js';
import { RHO0, tasFromCas } from '../../flight/fixedwing-atmosphere.js';
import { approachGeometry, runwayEnds } from '../../flight/fixedwing-autopilot.js';
import { DEG, G0, KT, clamp, smoothstep, wrap360 } from '../../flight/fixedwing-util.js';
import { validPoint } from '../world-airports/geo.js';
import { localFrame, readCourse, ROUTE_RADIUS_M as R, surfaceAxes } from './geo.js';
import { SPEED_MPS } from './journey.js';

// Same unaccelerated stall speed and VAPP as FixedWingModel._resetAir at typical mass.
const config = flapConfig(spec.flapDetents, spec.landingFlapIndex, {});
const { CLmax } = createAero(spec).liftParams(.2, config, {});
const vs = Math.sqrt(2 * spec.mass.typical * G0 / (RHO0 * spec.wingArea * CLmax));
const vapp = vs * (spec.vlsFactor ?? 1.23) + 5 * KT;
const radius = 16000, halfWindow = 1120, straight = 7000;
const turn = (a, b, r) => wrap360((b - a) * Math.sign(r) / DEG) * DEG;

// x north, y east. Common forward tangent of two signed turn circles.
// A high/short arrival can take an extra vector away from the centreline
// before intercepting. Prefer small heading changes over winding a full loop.
function plan(x, y, h, end, minLength, speedLimit) {
  const ex = -straight * Math.cos(end), ey = -straight * Math.sin(end);
  let best, score = Infinity;
  for (let angle = 0; angle <= 150; angle += 15) {
    for (const sign of angle ? [-1, 1] : [1]) {
      const a = h + sign * angle * DEG, prefix = radius * angle * DEG;
      const px = x + halfWindow * Math.cos(h) + sign * radius * (Math.sin(a) - Math.sin(h));
      const py = y + halfWindow * Math.sin(h) + sign * radius * (Math.cos(h) - Math.cos(a));
      for (const r of [-radius, radius]) {
        for (const size of [6000, 9000, 12000, radius, 22000]) {
          for (const q of [-size, size]) {
            const dx = ex - q * Math.sin(end) - (px - r * Math.sin(a));
            const dy = ey + q * Math.cos(end) - (py + r * Math.cos(a));
            const d = Math.hypot(dx, dy);
            if (d <= Math.abs(q - r)) continue;
            const course = Math.atan2(dy, dx) - Math.asin((q - r) / d);
            const first = turn(a, course, r), last = turn(course, end, q);
            const bend = first + angle * DEG;
            if (last > 1.5 * Math.PI || first > 1.5 * Math.PI || (sign * r > 0 && bend > 1.5 * Math.PI)) continue;
            const line = Math.sqrt(d * d - (q - r) ** 2);
            const before = halfWindow + prefix + radius * first + line;
            const length = before + size * last + straight;
            const cost = length + 5000 * (bend + last);
            if (length < minLength || cost >= score || !speedLimit(before - halfWindow, length, size)) continue;
            score = cost;
            best = [[halfWindow, 0], [prefix, sign * radius], [radius * first, r],
              [line, 0], [size * last, q], [straight, 0]];
          }
        }
      }
    }
  }
  return best;
}

// Box average the *position* over ±1120 m. Arc integrals are analytic.
// Its first two derivatives are endpoint differences of position and tangent,
// so roll is continuous even across opposite turns. Both ends stay on straights.
function smoothPath(x, y, h, segments) {
  let distanceM = 0;
  const legs = segments.map(([length, r]) => {
    const s = distanceM, c = Math.cos(h), t = Math.sin(h);
    const leg = { s, x: x - r * t, y: y + r * c, h, r, c, t };
    distanceM += length;
    if (r) {
      h += length / r;
      x = leg.x + r * Math.sin(h);
      y = leg.y - r * Math.cos(h);
    } else {
      x += length * c;
      y += length * t;
    }
    return leg;
  });
  function at(s, out) {
    let X = 0, Y = 0, dx = 0, dy = 0, ax = 0, ay = 0;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i], { r, c, t } = leg;
      const lo = (i ? Math.max(s - halfWindow, leg.s) : s - halfWindow) - leg.s;
      const hi = Math.min(s + halfWindow, legs[i+1]?.s ?? Infinity) - leg.s;
      if (hi <= lo) continue;
      const span = hi - lo, mid = (lo + hi) / 2;
      if (r) {
        const a = leg.h + mid / r, chord = 2 * r * Math.sin(span / (2 * r));
        const u = chord * Math.cos(a), v = chord * Math.sin(a);
        X += span * leg.x + r * v;
        Y += span * leg.y - r * u;
        dx += u; dy += v;
        ax -= v / r; ay += u / r;
      } else {
        X += span * (leg.x + mid * c);
        Y += span * (leg.y + mid * t);
        dx += span * c; dy += span * t;
      }
    }
    out.x = X / (2 * halfWindow);
    out.y = Y / (2 * halfWindow);
    out.dx = dx;
    out.dy = dy;
    out.curvature = (dx * ay - dy * ax) / (dx * dx + dy * dy);
  }
  return { distanceM, at };
}

// Integral of smoothstep(a,b,u) from zero to u.
function ramp(a, b, u) {
  const t = clamp((u - a) / (b - a), 0, 1);
  return (b - a) * t ** 3 * (1 - .5 * t) + Math.max(0, u - b);
}

/** Returns null outside the terminal area or if a bounded descent cannot fit.
 * Horizontal speed eases from 240 m/s to the trial ground speed. Sink ≤25 m/s,
 * |bank| ≤.38 rad (negative to the right), wings level for the last 5.8 km.
 * This is a kinematic transition, without wind, terrain or obstacle clearance.
 */
export function createArrival(point, strip) {
  if (!validPoint(point) || !validPoint(strip?.origin) || !Number.isFinite(point.headingDeg) ||
      !Number.isFinite(point.altitudeM) || point.altitudeM > 18000 || !Number.isFinite(strip.heading) ||
      !Number.isFinite(strip.elevation) || typeof strip.at !== 'function' || !strip.world?.runways?.airports?.[0]?.runways?.[0]?.ends?.[0]) return null;
  const rw = runwayEnds(strip.world.runways)[0];
  const pos = strip.at(-1800);
  if (!rw || !Number.isFinite(pos?.x) || !Number.isFinite(pos.z)) return null;
  const height = approachGeometry(rw, pos.x, pos.z).gsAlt;
  const drop = point.altitudeM - height;
  if (!(drop > 0 && height >= -610 && height < 9500)) return null;
  const tas = tasFromCas(vapp, height), sink = tas * rw.gsTan;
  const speed = Math.sqrt(tas * tas - sink * sink), mean = (SPEED_MPS + speed) / 2;
  const minLength = mean * Math.max(280, drop / (.735 * 25 + .215 * sink));
  const speedAt = u => SPEED_MPS + (speed - SPEED_MPS) * smoothstep(0, 1, u);
  const metres = u => SPEED_MPS * u + (speed - SPEED_MPS) * ramp(0, 1, u);
  function speedLimit(s, length, r) {
    // Invert integrated speed from below, conservatively including roll-in.
    const target = s / length * mean;
    let u = target / SPEED_MPS;
    for (let i = 0; i < 3; i++) u += (target - metres(u)) / speedAt(u);
    return speedAt(u) ** 2 <= r * G0 * Math.tan(.38);
  }

  // Gnomonic chart centred on runway-view's actual first geodetic pose.
  // Project the incoming tangent too, including meridian convergence.
  const target = localFrame(strip.origin).toGlobal(new Vector3(pos.x, height, pos.z));
  const frame = localFrame(target), axes = surfaceAxes(point);
  const p = new Vector3().setFromMatrix3Column(axes, 1).applyMatrix3(frame.inverse);
  const heading = wrap360(point.headingDeg) * DEG;
  const v = new Vector3(Math.sin(heading), 0, -Math.cos(heading)).applyMatrix3(axes).applyMatrix3(frame.inverse);
  if (p.y <= 0) return null;
  v.addScaledVector(p, -v.y / p.y);
  p.multiplyScalar(R / p.y);
  const range = Math.hypot(p.x, p.z);
  if (range < 5000 || range > 160000) return null;
  const course = Math.atan2(v.x, -v.z);
  const legs = plan(-p.z, p.x, course, strip.heading, minLength, speedLimit);
  if (!legs) return null;
  const { distanceM, at } = smoothPath(-p.z, p.x, course, legs);
  const durationS = distanceM / mean;
  const peak = (drop / durationS - .215 * sink) / .735;
  if (peak < 0) return null;
  const state = {}, start = { ...point };
  function sample(seconds) {
    const u = clamp(seconds / durationS, 0, 1);
    const alongM = u === 1 ? distanceM : durationS * metres(u);
    const speedMps = speedAt(u);
    at(alongM, state);
    p.set(state.y, R, -state.x).applyMatrix3(frame.axes).normalize();
    v.set(state.dy, 0, -state.dx).applyMatrix3(frame.axes);
    const out = readCourse(p, v, {});
    if (u === 0 || u === 1) {
      const fix = u ? target : start;
      out.lat = fix.lat;
      out.lon = fix.lon;
      out.headingDeg = u ? rw.course / DEG : wrap360(start.headingDeg);
    }
    out.altitudeM = u === 1 ? height : start.altitudeM - durationS *
      (peak * ramp(0, .1, u) + (sink - peak) * ramp(.65, .92, u));
    out.speedMps = speedMps;
    out.bankRad = state.curvature ? clamp(-Math.atan(speedMps ** 2 * state.curvature / G0), -.38, .38) : 0;
    out.flap = smoothstep(.7, .93, u);
    out.gear = smoothstep(.78, .85, u);
    out.alongM = alongM;
    return out;
  }
  return { durationS, distanceM, sample };
}
