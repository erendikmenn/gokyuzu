// The ones that do not fight: a low flier on its way to a town, and an unmanned aircraft nobody steers any more.
import { route } from '../air/pilots.js';
import { DEG, bearing, clamp } from '../../util.js';

/**
 * Low along `points` to the last one, `agl` m over the ground. Caught (unit.out), it climbs away and turns for home.
 * → brain, .left(): m it still has to fly, .done
 */
export function lowFlier(unit, points, { kt = 450, agl = 90 } = {}) {
  const fly = route(points, { alt: 0, kt }), rest = points.map(() => 0);
  for (let i = points.length - 2; i >= 0; i--) rest[i] = rest[i + 1] + Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
  let away = null;
  const brain = (c, dt, s) => {
    const w = c.want;
    if (unit.out) {
      if (away == null) away = c.hdg + 150;
      w.x = w.y = w.z = w.at = null; w.hdg = away; w.alt = c.ground + 1600; w.kt = kt; return;
    }
    fly(c, dt, s);
    brain.done = fly.done;
    w.alt = c.ground + agl;
    const p = points[fly.leg()];
    brain.rest = fly.done ? 0 : rest[fly.leg()] + Math.hypot(p.x - c.pos.x, p.z - c.pos.z);
  };
  brain.rest = rest[0]; brain.done = false;
  return brain;
}

/**
 * Nobody steers it: it wanders about its course for `run` s, then its engine stops and it glides down towards the last
 * point. → brain, .phase 'run' | 'glide' | 'down', .k: 0 .. 1 of its way
 */
export function drifter(unit, points, { kt = 105, alt, run = 70, sink = 8 } = {}) {
  const to = points[points.length - 1];
  let t = 0, y0 = 0, p = null;
  const brain = (c, dt) => {
    const w = c.want;
    if (c.t < t || p == null) { t = 0; y0 = 0; p = c.random() * 6.3; brain.phase = 'run'; brain.k = 0; }
    t = c.t;
    w.x = w.y = w.z = w.at = null; w.climb = null;
    // its course swings, the less the nearer the ground is: it comes down where it was going to
    const sway = 26 * Math.sin(t * 0.075 + p) + 11 * Math.sin(t * 0.19 + 2 * p), near = clamp((c.pos.y - c.ground) / 900, 0, 1);
    w.hdg = bearing(c.pos.x, c.pos.z, to.x, to.z) + sway * near; w.kt = kt;
    if (t < run) { w.alt = alt + 60 * Math.sin(t * 0.11 + p); return; }
    if (brain.phase === 'run') { brain.phase = 'glide'; y0 = c.pos.y; }
    w.floor = false; w.alt = c.pos.y - sink / c.T.kh; w.climb = Math.atan2(sink, Math.max(30, c.kt * 0.514)) / DEG;
    brain.k = clamp((y0 - c.pos.y) / Math.max(1, y0 - c.ground), 0, 1);
    if (c.pos.y <= c.ground + 3) brain.phase = 'down';
  };
  brain.phase = 'run'; brain.k = 0;
  return brain;
}
