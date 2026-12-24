// Small helpers shared by the mission modules (no DOM, no three.js: the catalog, the daily pick and the landing score
// also run in Node for tests/missions.test.mjs).

export const DEG = Math.PI / 180;
export const KT = 0.514444;        // m/s per knot
export const FT = 0.3048;          // m per foot
export const FPM = 196.8504;       // ft/min per m/s
export const NM = 1852;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;
export const wrap360 = (d) => ((d % 360) + 360) % 360;
/** Linear score 1 at `good` or better, 0 at `bad` or worse (either direction). */
export const band = (v, good, bad) => clamp((bad - v) / (bad - good), 0, 1);

/**
 * Items lo … hi-1 of a buffer attribute go to the card with the next draw. three empties the list of ranges as it sends them: one that is
 * still there was never drawn (the big map is open: the game goes on, only the map is drawn), so it joins in and is not dropped.
 */
export function sendRange(attr, lo, hi) {
  lo *= attr.itemSize; hi *= attr.itemSize;
  for (const r of attr.updateRanges) { lo = Math.min(lo, r.start); hi = Math.max(hi, r.start + r.count); }
  attr.clearUpdateRanges(); attr.addUpdateRange(lo, hi - lo); attr.needsUpdate = true;
}

/** Unit direction (dx, dz) of a true heading in degrees (0 = north = -Z, 90 = east = +X). */
export function dirOf(hdgDeg, out = { dx: 0, dz: 0 }) {
  const h = hdgDeg * DEG;
  out.dx = Math.sin(h); out.dz = -Math.cos(h);
  return out;
}
/** True bearing in degrees from (x0, z0) to (x1, z1). */
export const bearing = (x0, z0, x1, z1) => wrap360(Math.atan2(x1 - x0, -(z1 - z0)) / DEG);

/** 32-bit FNV-1a hash of a string. */
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
/** Deterministic PRNG (mulberry32) → () => [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- the game's day: Europe/Istanbul (UTC+3 all year since 2016; Intl keeps it right if that ever changes) ----
let istFmt = null;
function istanbulParts(date) {
  try {
    istFmt ||= new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    const p = {};
    for (const x of istFmt.formatToParts(date)) p[x.type] = x.value;
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  } catch {   // no time zone data: fixed UTC+3
    const t = new Date(date.getTime() + 3 * 3600e3);
    return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
  }
}
/** 'YYYYMMDD' of the Istanbul calendar day at `date`. */
export function istanbulDay(date = new Date()) {
  const p = istanbulParts(date);
  return `${p.y}${String(p.mo).padStart(2, '0')}${String(p.d).padStart(2, '0')}`;
}
/** Seconds until the next Istanbul midnight (the next daily mission). */
export function secondsToNextDay(date = new Date()) {
  const p = istanbulParts(date);
  return Math.max(1, 86400 - (p.h * 3600 + p.mi * 60 + p.s));
}
/** A valid 'YYYYMMDD' string or null. */
export function parseDay(s) {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 2024 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${m[1]}${m[2]}${m[3]}`;
}
/** '24 Eylül' from 'YYYYMMDD'. */
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const dayLabel = (day) => (day && day.length === 8 ? `${+day.slice(6)} ${MONTHS[+day.slice(4, 6) - 1] || ''}` : '');

/** 'm:ss' */
export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** 'hh:mm:ss' */
export function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/** Turkish thousands separator. */
export const fmtInt = (v) => { const n = Math.round(v); const s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return n < 0 ? `−${s}` : s; };
/** A sentence whose numbers keep their units on the same line: '250 kt', '386 km', '3 dk' */
export const unbroken = (s) => String(s ?? '').replace(/(\d) (?=(?:km|m|ft|kt|NM|dk|sn|saat|derece)(?![\p{L}\d]))/gu, '$1\u00a0');
/** '1,2 km' / '850 m' (no-break space: the number and its unit never stand on two lines) */
export function fmtDist(m) {
  if (!Number.isFinite(m)) return '—';
  if (m >= 9950) return `${Math.round(m / 1000)}\u00a0km`;
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace('.', ',')}\u00a0km`;
  return `${Math.round(m / 10) * 10}\u00a0m`;
}

/**
 * Whether a mission's props (the SAR boat's strobe) show from any distance at objective `cur`: during a hover objective
 * over a prop (past the search ring, as the briefing promises). Otherwise markers show them within 2.5 km only.
 */
export function propsArmed(mission, cur) {
  const d = mission && mission.objectives && mission.objectives[cur];
  if (!d || d.type !== 'hover') return false;
  return (mission.props || []).some((p) => Math.hypot(p.x - d.x, p.z - d.z) <= Math.max(d.r || 0, 30));
}
/** Markers for a mission phase (runtime.js): the objective markers cleared (the props stay) and the props' strobe armed
 *  as `armed` says — false on the result screen, so a far camera no longer sees a finished (or failed) search's boat. */
export function resetMarkers(markers, armed = false) {
  markers.clear();
  if (markers.armProps) markers.armProps(armed);
}

/**
 * A mission's flight start: the mission's weather first (src/flight/weather.js settings; none = calm air: a score never
 * depends on the weather the player had set in free flight), then the reset — reset() trims the aircraft and primes the
 * autopilot's sensors in the air it is given: the other way round a windy mission started on a calm trim and a calm
 * one after it on the wind's. Models without weather ignore it (an error if the mission has weather).
 */
export function startFlight(f, mission, st, world) {
  if (f.setWeather) { try { f.setWeather(mission.weather || null); } catch (e) { console.warn('[missions] weather', e); } }
  else if (mission.weather) console.error('[missions] this flight model has no setWeather: the mission flies in calm air', mission.id);
  f.reset({ x: st.x, z: st.z, heading: st.heading, altitude: st.altitude, speed: st.speed }, world, st.opts);
}

/**
 * The NAV route of a mission (route.js): cleared, then the mission's points flown from the start; a mission's routeKt
 * goes on each of its points (not the route default: that one is the player's, survives clear() and the GPU-resume
 * snapshot, and carried 80 kt into free flight). No route: the route is just cleared.
 */
export function setMissionRoute(nr, mission, st) {
  if (!nr) return;
  nr.clear();
  if (!mission.route) return;
  if (nr.setPosition) nr.setPosition(st.x, st.z, st.heading);
  const ias = mission.routeKt ? mission.routeKt * KT : null;
  for (const p of mission.route) {
    const w = nr.add(p.x, p.z, { alt: p.alt });
    if (ias && w && nr.setSpeed) nr.setSpeed(w.id, { ias });
  }
}

/**
 * Mission start spec (catalog) → { x, z, heading (rad), altitude?, speed? (m/s), opts }. ends = runwayEnds(runways):
 * a take-off start stands 45 m down the runway from the pavement end (px / pz), a final start `dist` m before the landing
 * threshold (x / z: displaced thresholds included) on the end's glide path (gsTan, 3° by default) aimed 300 m past it.
 */
export function resolveStart(start, ends) {
  if (start.runway || start.final) {
    const e = ends.find((r) => r.name === (start.runway || start.final));
    if (!e) throw new Error(`mission start: runway ${start.runway || start.final} not found`);
    if (start.runway) return { x: (e.px ?? e.x) + e.dx * 45, z: (e.pz ?? e.z) + e.dz * 45, heading: e.course, opts: {} };
    const d = start.dist || 8000;
    return { x: e.x - e.dx * d, z: e.z - e.dz * d, heading: e.course, altitude: e.elevation + (d + 300) * e.gsTan, opts: {} };
  }
  const opts = {};
  if (start.gear != null) opts.gearDown = !!start.gear;
  if (start.flaps != null) opts.flapIndex = start.flaps;
  if (start.fuel != null) opts.fuel = start.fuel;               // (kg)
  return { x: start.x, z: start.z, heading: start.hdg * DEG, altitude: start.alt, speed: start.kt * KT, opts };
}
