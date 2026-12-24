// Where a flight went, for the anonymous statistics (CONTRACTS-SF.md §11, telemetry `takeoff` · `land` · `stop` · `end`): names
// of places in the game and wide steps, never a coordinate; and which paints were looked at in the menu before flying.
// tick() runs once a second with the place kinds of src/core/perf-telemetry.js, only where the statistics are on.
import { kmBucket } from './flight-stats.js';
import { telemetryEnabled } from './telemetry.js';

const MOST = 12;                  // places told per page (12 codes of 9 letters fit a beacon's value of 120)
const AIRPORT = 3500, LOW = 3000; // m from an airport's middle, m above the ground: at the airport, not far above it
const UNDER = 2500, DECK = 120, STEP = 10;   // m from a bridge's middle and up to which height its deck is looked for, m between the looks (a deck is 20 m wide or more)
const STILL = 3, AWAY = 20;       // m/s: standing; m above the ground: gone again after a touchdown, no hop
const KT = 1.943844, FT = 3.28084;

/** Landmarks of the map data by id: [code, m from it that count, 1 = a bridge]; reach 0: only the way under it counts. */
const LANDMARKS = {
  golden_gate_bridge: ['ggb', 1500, 1], bay_bridge_west: ['baybr', 1500, 1], bay_bridge_east: ['baybr', 1500, 1], alcatraz: ['alcatraz', 1200],
  transamerica_pyramid: ['sfmerkez', 2000], sutro_tower: ['sutro', 1200], port_of_oakland_cranes: ['oakliman', 1500],
  bogazici: ['bogazici', 1200, 1], fsm: ['fsm', 1200, 1], yss: ['yss', 1500, 1], kiz_kulesi: ['kizkulesi', 800], sultanahmet: ['tarihiyar', 1500],
  camlica_kulesi: ['camlica', 1500], skyline_levent: ['levent', 1500], anitkabir: ['anitkabir', 1500], osmangazi: ['osmangazi', 2000, 1],
  canakkale1915: ['cank1915', 2500, 1], galata_bridge: ['galatakop', 0, 1], ataturk_bridge: ['ataturkko', 0, 1], halic_metro: ['halicmetr', 0, 1],
  halic_bridge: ['halickop', 0, 1],
};
/** Smaller names of the charts that are worth a place next to the provinces' capitals and the great mountains: m that count. */
const ALSO = { Adalar: 4000, Gökçeada: 9000, Bozcaada: 5000, 'Marmara Adası': 8000, Bodrum: 5000, Marmaris: 5000, Fethiye: 5000, Alanya: 5000,
  Kuşadası: 5000, Çeşme: 5000, Kapadokya: 8000, Pamukkale: 3000 };
const REACH = { hub: 10000, city: 7000, peak: 6000 };
/** Islands the San Francisco data has no landmark for. */
const SF = [['treasure', 223, -22664, 1300], ['angel', -5250, -26800, 1800]];

/** Pure: a chart's name as a code of up to nine letters ("Ağrı Dağı 5.137 m" → agridagi). */
export const placeCode = (name) => name.replace(/\s[\d.,]+ m$/, '').replace(/ı/g, 'i').normalize('NFD').toLowerCase().replace(/[^a-z]/g, '').slice(0, 9);
const step = (edges, unit = '') => (x) => { let i = 0; while (i < edges.length && x >= edges[i]) i++; return i ? (i < edges.length ? `${edges[i - 1]}-${edges[i]}${unit}` : `${edges[i - 1]}+`) : '0'; };
export const wayBucket = step([1, 5, 20, 50, 150, 500]);              // km flown
export const altBucket = step([1, 5, 10, 20, 30, 40]);                // highest, thousand ft
export const speedBucket = step([50, 150, 250, 400, 600, 1000]);      // fastest, kt
export const airBucket = step([1, 5, 15, 30, 60]);                    // minutes in the air (0: less than one)

/** Everything on the map that has a code: { code, x, z, r, low (m above the ground, up to which it counts), bridge }. */
export function placesOf(map, world) {
  const out = [];
  for (const a of world?.runways?.airports || []) if (a.center) {
    const ends = (a.runways || []).flatMap((r) => r.ends || []);   // (LTFM 09 begins 3.6 km from the middle, its other end is at 6 km)
    out.push({ code: a.icao, x: a.center.x, z: a.center.z, r: Math.max(AIRPORT, ...ends.map((e) => Math.hypot(e.x - a.center.x, e.z - a.center.z) + 500)), low: LOW, bridge: 0 });
  }
  for (const l of world?.landmarks?.landmarks || []) { const p = LANDMARKS[l.id]; if (p) out.push({ code: p[0], x: l.x, z: l.z, r: p[1], low: LOW, bridge: p[2] || 0 }); }
  for (const l of map?.labels || []) { const r = ALSO[l.t] || (l.major && REACH[l.k]); if (r) out.push({ code: placeCode(l.t), x: l.x, z: l.z, r, low: Infinity, bridge: 0 }); }
  if (map?.id === 'sf') for (const [code, x, z, r] of SF) out.push({ code, x, z, r, low: LOW, bridge: 0 });
  return out;
}

const looked = [];   // paints chosen in the menu, first look first: the menu shows the aircraft in it
/** The player put this paint on the aircraft in the menu ('' = the standard one). */
export function lookedAt(aircraft, paint) {
  const x = `${aircraft}.${paint || 'std'}`;
  if (telemetryEnabled() && looked.length < 6 && !looked.includes(x)) looked.push(x);
}

/** state: main.js state (view, world, def); map(): the active map; send(type, data): one beacon. */
export function createFlightLog({ state, map, send }) {
  let places = null, lastX = 0, lastY = 0, lastZ = 0, lastAt = 0, resets = -1, on = false;
  let way = 0, high = 0, fast = 0, air = 0, flown = false, landed = null, still = 0;
  let from = 'air';   // where this leg took off: an airport, x away from one, air = it began in the air; undefined = it has landed
  const seen = [], under = [];

  /** The nearest airport and how far it is; on a runway its name instead (the end the aircraft came in over). */
  function where(v, runway) {
    const p = v.position, r = runway && state.world?.runwayAt?.(p.x, p.z);
    if (r) {
      const off = (id) => Math.abs((parseInt(id, 10) * 10 - v.heading + 540) % 360 - 180);
      const [a, b] = String(r.id).split('/');
      return { ap: r.airport, rwy: b && off(b) < off(a) ? b : a };
    }
    let ap, d = Infinity;
    for (const a of state.world?.runways?.airports || []) { const x = a.center ? Math.hypot(a.center.x - p.x, a.center.z - p.z) : Infinity; if (x < d) { d = x; ap = a.icao; } }
    return ap ? { ap, ad: kmBucket(d) } : null;
  }
  const spot = (w) => (w && (w.rwy || w.ad === '0-2' || w.ad === '2-5') ? w.ap : 'x');
  /** The bridge whose deck was over the straight way of the last second. */
  function passedUnder(p) {
    const bridges = places.filter((o) => o.bridge && Math.hypot(o.x - p.x, o.z - p.z) < UNDER);
    if (!bridges.length || Math.min(lastY, p.y) > DECK || !state.world.getObstacleSpan) return;
    const dx = p.x - lastX, dy = p.y - lastY, dz = p.z - lastZ, n = Math.min(100, Math.ceil(Math.hypot(dx, dz) / STEP));
    for (let i = 0; i <= n; i++) {
      const f = n ? i / n : 1, x = lastX + dx * f, z = lastZ + dz * f, s = state.world.getObstacleSpan(x, z);
      if (!Number.isFinite(s.bottom) || lastY + dy * f >= s.bottom) continue;
      const { code } = bridges.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));   // (three stand side by side on the Golden Horn)
      if (!under.includes(code)) under.push(code);
      return;
    }
  }

  function tick(ts) {
    const v = state.view, p = v && v.position;
    if (!p || v.crashed || state.simHost?.resetting) { on = false; return; }   // (a worker's answer to a reset is still on its way: the old place)
    places ||= placesOf(map(), state.world);
    const speed = Math.hypot(v.velocity.x, v.velocity.y, v.velocity.z);
    if (v.resets !== resets) {   // (put at a start: no way between, no landing)
      if (landed) send('stop', { ac: state.def?.id, ...landed, go: 2 });
      resets = v.resets; on = flown = false; landed = null; from = 'air'; still = 0;
    }
    for (const o of places) if (seen.length < MOST && v.agl < o.low && Math.hypot(o.x - p.x, o.z - p.z) < o.r && !seen.includes(o.code)) seen.push(o.code);
    if (on) {
      if (!v.onGround) passedUnder(p);
      way += Math.hypot(p.x - lastX, p.z - lastZ);
      if (!v.onGround) air += Math.min(ts - lastAt, 2000);   // (the flight stood still in a pause)
    }
    if (!v.onGround) flown = true;
    high = Math.max(high, v.altitude); fast = Math.max(fast, speed);
    still = v.onGround && speed < STILL ? still + 1 : 0;
    if (landed && (still >= 2 || (!v.onGround && v.agl > AWAY))) {   // (the model says `takeoff` half a second after a hop as well: only now it is clear)
      if (!still) from = spot(landed);
      send('stop', { ac: state.def?.id, ...landed, go: still ? undefined : 1 }); landed = null;
    }
    lastX = p.x; lastY = p.y; lastZ = p.z; lastAt = ts; on = true;
  }

  /** The fields of one event (added by src/core/telemetry.js setEventExtras). */
  function fields(type) {
    const v = state.view, paints = looked.join('_') || undefined;
    if (type === 'fly') return { lp: paints };
    if (type === 'end' && !places) return { lp: state.readyAt ? undefined : paints };   // (left before it flew)
    if (!v || !v.position) return null;
    if (type === 'crash') { landed = null; return where(v); }   // (told by the crash itself)
    const w = where(v, v.onGround || type !== 'end');
    if (type === 'takeoff') { if (!landed) from = spot(w); return w; }
    if (type === 'land') { landed = w; const fr = from; from = undefined; return { ...w, fr }; }
    return { ...w, vp: seen.join('.') || undefined, ub: under.join('.') || undefined, km: wayBucket(way / 1000), mxa: altBucket(high * FT / 1000), mxs: speedBucket(fast * KT),
      air: airBucket(air / 60000), fe: v.crashed ? 'c' : !v.onGround ? 'a' : !flown ? 'g' : still ? 's' : 'r' };
  }
  return { tick, fields };
}
