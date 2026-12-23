// When and where lightning strikes (docs/visual/hava.md). Pure: no three.js, no clock of its own, the same seed gives the same storm.
//
// Safe for eyes that flashes harm (WCAG 2.3.1): a discharge has at most three strokes, and between the last stroke of one and the first of the
// next lies more than a second, however many storms there are; so no second ever holds more than three flashes. Who asks the system for less
// motion gets one slow, weak glow in place of the strokes.
import { hash } from './cloud-field.js';

/** m/s: how fast thunder comes. */
export const SOUND = 340;
const REACH = 65000, HEARD = 22000, QUIET = 1.15;   // m: how far off a storm is still looked at, thunder still heard; s without a stroke between two discharges
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** One stroke's light over time (s since it began): up within a frame, gone in a quarter of a second. */
const stroke = (t) => (t < 0 || t > 0.6 ? 0 : t < 0.012 ? t / 0.012 : Math.exp(-(t - 0.012) / 0.055) * 0.88 + Math.exp(-(t - 0.012) / 0.16) * 0.12);
/** The glow for eyes that want less motion. */
const glow = (t) => { if (t < 0 || t > 2.2) return 0; const a = t < 0.7 ? t / 0.7 : 1 - (t - 0.7) / 1.5; return a * a * (3 - 2 * a) * 0.35; };

/**
 * @param {{field: {cells: Function, seed: number}, reduced?: () => boolean}} o
 * step(t, cam): t seconds since the start, never backwards; cam { x, y, z }. Returns the discharge that is on, or null.
 */
export function createLightning({ field, reduced = () => false }) {
  let n = 0, next = null, now = null; const thunder = [], log = [];
  const rndOf = (k) => { let i = 0; return () => hash(k, i++, 700, field.seed); };
  function plan(t, cam) {   // the next discharge: when, and out of which storm
    const rnd = rndOf(n++), storms = field.cells(cam.x - REACH, cam.z - REACH, cam.x + REACH, cam.z + REACH).filter((c) => c.kind === 'storm').map((c) => ({ c, d: Math.sqrt((c.x - cam.x) * (c.x - cam.x) + (c.z - cam.z) * (c.z - cam.z)) })).filter((s) => s.d < REACH);
    const wait = storms.length ? 1.2 + (rnd() * 0.65 + 0.35 * rnd()) * mix(13, 5.5, clamp(storms.length / 6, 0, 1)) : 5;
    return { at: t + wait, rnd, storms };
  }
  function strike({ rnd, storms }, t, cam) {
    if (!storms.length) return null;
    // near storms strike more often than far ones: they are the ones one looks at
    let sum = 0; const w = storms.map((s) => 1 / (0.35 + s.d / 14000)); for (const v of w) sum += v;
    let pick = rnd() * sum, i = 0; while (i < w.length - 1 && (pick -= w[i]) > 0) i++;
    const { c } = storms[i], soft = reduced(), ground = rnd() < 0.36, off = c.r * (ground ? 0.42 : 0.5), a = rnd() * 2 - 1, b = rnd() * 2 - 1;
    const x = c.x + a * off, z = c.z + b * off, y = ground ? c.base + 250 : mix(c.base + 1500, c.top - 2200, rnd()), strokes = [0];
    if (!soft) for (let k = 0, m = rnd() < 0.3 ? 0 : rnd() < 0.55 ? 1 : 2; k < m; k++) strokes.push(strokes[strokes.length - 1] + 0.09 + 0.14 * rnd());
    const dx = x - cam.x, dy = (ground ? c.base * 0.5 : y) - cam.y, dz = z - cam.z, far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const e = { id: n, t, x, y, z, base: c.base, ground, strokes, gains: strokes.map((_, k) => (k ? 0.45 + 0.5 * rnd() : 0.8 + 0.2 * rnd())), power: 0.6 + 0.4 * rnd(), far, soft, x2: x, y2: y, z2: z, end: t + (soft ? 2.2 : strokes[strokes.length - 1] + 0.6), light: 0 };
    if (!ground) {   // a discharge in a cloud is kilometres long: its other end comes near the side one sees
      const l = Math.hypot(cam.x - c.x, cam.z - c.z) || 1, u = (cam.x - c.x) / l, v = (cam.z - c.z) / l, s = (rnd() - 0.5) * 1.5, k = c.r * (0.34 + 0.16 * rnd());
      e.x2 = c.x + (u - v * s) * k; e.z2 = c.z + (v + u * s) * k; e.y2 = clamp(y + (rnd() - 0.5) * 3600, c.base + 900, c.top - 1500);
    }
    e.take = rnd();   // which recording of the thunder
    if (far < HEARD) thunder.push({ at: t + far / SOUND, far, ground, power: e.power, take: e.take, x, y: ground ? c.base * 0.5 : y, z });
    log.push(...strokes.map((s) => t + s)); if (log.length > 32) log.splice(0, log.length - 32);
    return e;
  }
  return {
    /** Times of the last strokes (for the test of the limit). */
    log,
    step(t, cam) {
      if (!next) next = plan(t, cam);
      if (now && t >= now.end) now = null;
      if (!now && t >= next.at) { now = strike(next, t, cam); next = plan(now ? t + now.strokes[now.strokes.length - 1] + (now.soft ? 3.5 : QUIET - 1.2 + 0.05) : t, cam); if (now) next.at = Math.max(next.at, now.end); }
      if (now) { const s = t - now.t; now.light = now.soft ? glow(s) * now.power : now.power * Math.min(1, now.strokes.reduce((v, at, k) => Math.max(v, stroke(s - at) * now.gains[k]), 0)); }
      return now;
    },
    /** The thunder that arrives by the time t, nearest first: { far, ground, power, take, x, y, z }. */
    heard(t) { const out = thunder.filter((s) => s.at <= t).sort((a, b) => a.far - b.far); for (const s of out) thunder.splice(thunder.indexOf(s), 1); return out; },
  };
}

/**
 * The path of a stroke out of the cloud to the ground, whose height groundAt(x, z) gives: points { x, y, z, w } (w: width 0 .. 1), in runs; the first is the channel, the
 * others its branches, which end in the air. Halving with a shift that shrinks with the length gives the crooked look of the real thing.
 */
export function boltPath(e, groundAt, seed = 1) {
  let i = 0; const rnd = () => hash(e.id, i++, 811, seed), runs = [];
  const line = (a, b, bend, depth, w, up = 0.35) => {
    let p = [a, b];
    for (let k = 0; k < depth; k++) { const q = [p[0]]; for (let j = 1; j < p.length; j++) { const u = p[j - 1], v = p[j], l = Math.sqrt((u.x - v.x) ** 2 + (u.y - v.y) ** 2 + (u.z - v.z) ** 2) * bend; q.push({ x: (u.x + v.x) / 2 + (rnd() - 0.5) * l, y: (u.y + v.y) / 2 + (rnd() - 0.5) * l * up, z: (u.z + v.z) / 2 + (rnd() - 0.5) * l }, v); } p = q; }
    return p.map((q, j) => ({ ...q, w: w * (runs.length ? 1 - 0.8 * j / (p.length - 1) : 1) }));
  };
  // (it begins well inside the cloud, so that it comes out of the base wherever that hangs)
  const top = { x: e.x, y: e.base + 900, z: e.z }, foot = { x: e.x + (rnd() - 0.5) * 900, y: 0, z: e.z + (rnd() - 0.5) * 900 }, groundY = groundAt(foot.x, foot.z); foot.y = groundY - 5;
  runs.push(line(top, foot, 0.42, 6, 1));
  for (let k = 0, m = 3 + Math.floor(rnd() * 4); k < m; k++) {
    const from = runs[0][Math.floor((0.12 + 0.62 * rnd()) * (runs[0].length - 1))], fall = (from.y - groundY) * (0.25 + 0.4 * rnd()), a = (rnd() - 0.5) * 2.2, b = (rnd() - 0.5) * 2.2;
    runs.push(line(from, { x: from.x + a * fall, y: from.y - fall, z: from.z + b * fall }, 0.45, 4, 0.45));
  }
  // and two that crawl along under the cloud for kilometres, one right below the base and one that leaves the channel lower and sinks (at one height they would look
  // like a crossbar). Nothing of them climbs back into the cloud: what would is turned down again
  const out = Math.max(1, runs[0].findIndex((p) => p.y < e.base - 90)), under = (run) => run.map((p, j) => (j ? { ...p, y: Math.min(p.y, 2 * (e.base - 90) - p.y) } : p));
  for (let k = 0, a = rnd() * 6.283; k < 2; k++, a += 2 + 2 * rnd()) {
    const l = 1500 + 2600 * rnd(), start = runs[0][Math.min(out + (k ? 4 + Math.floor(rnd() * 7) : 0), runs[0].length - 1)], arm = under(line(start, { x: start.x + Math.cos(a) * l, y: (k ? start.y : e.base) - 200 - 350 * rnd(), z: start.z + Math.sin(a) * l }, 0.5, 5, 0.42, 0.3)), from = arm[10 + Math.floor(rnd() * 12)];
    runs.push(arm, under(line(from, { x: from.x + Math.cos(a + 0.7) * l * 0.35, y: from.y - 60 - 260 * rnd(), z: from.z + Math.sin(a + 0.7) * l * 0.35 }, 0.5, 4, 0.25, 0.3)));
  }
  return runs;
}
