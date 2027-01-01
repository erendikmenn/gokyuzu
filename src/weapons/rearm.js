// Ground service uses the game's military fields and designated military aprons.
// No diversion to an ordinary civil airport, even if it is much closer.
import { assignRunway, guideToRunway, hasLandingEnd, MIN_LANDING_LENGTH, resolveRunway, TOWER_RANGE } from './return-approach.js';
import { wrap180 } from '../ui/util.js';
import { loadCode } from '../core/load-code.js';
import { BASES } from '../refuel/bases.js';
import { storeOf, countOf, stationsOf } from './mounts.js';
import { shortName } from '../avionics/stores-page.js';

// Military and joint-use entries also have stable codes on the World map. Its
// directory omits use flags, so recognise explicit service names in several languages.
const known = new Set(('KNGZ LTBL LCGK LTAB LTAD LTAE LTAG LTAH LTAO LTAV LTBG LTBI LTBN LTBP LTBT LTBV LTBX LTFA LTFL LTFN LTBK ' +
  'LTAI LTAN LTAP LTAT LTAU LTAY LTBF LTBO LTBQ LTBR LTBS LTBU LTCA LTCC LTCD LTCE LTCJ LTCK').split(' '));
// Names are folded before matching. Keep generic terms such as "base" and
// ambiguous abbreviations out of the global rules (seaports, camps, namesakes).
const serviceNames = [
  /\b(?:air (?:force |national guard |reserve |defen[cs]e force )?(?:base|station|airfield|airport|academy)|airbase|air force|joint base|national guard base|space (?:force )?base)\b/,
  /\b(?:army (?:air ?field|air base|airport|aviation|flying)|military (?:air ?field|airport|aerodrome|base|air base|academy|city airport))\b/,
  /\b(?:naval (?:air (?:station|field|facility|base)|airfield|station|base|support facility|(?:outlying|auxiliary) (?:landing )?field)|marine corps air station|royal marines base)\b/,
  /\b(?:afb|raaf|rcaf|rnzaf|raf|jasdf|jmsdf|jgsdf|usaf|usmc|mcas|rnas|paf base|rafo)\b/,
  /\b(?:luftwaffe|fliegerhorst|militarflugplatz|flugplatz der bundeswehr|vliegbasis|flygflottilj|flystasjon|baza lotnicza|hava ussu|ana jet)\b/,
  /\b(?:base (?:aerienne|aerea|aeronaval|aeronautica|militar)|aerodrome militaire|aeroporto militare|aeropuerto militar|aerodromo militar|avion militar|estacion aeronaval|fuerza aerea)\b/,
];
const nationalNames = {
  US: /\b(?:aaf|naf|nas|jrb|af aux)\b/,
  CA: /\bcfb\b/,
  IN: /\bins\b/,
};
export function military(a) {
  const id = a.icao || a.provenance?.aipOwner?.icao || a.id;
  if (BASES[id]?.military || a.use === 'askeri' || a.use === 'ortak') return true;
  if (a.military != null) return a.military === true;
  if (a.use === 'sivil' || (a.type && !a.type.endsWith('_airport'))) return false;
  const name = (a.name || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  return known.has(id) || serviceNames.some(pattern => pattern.test(name)) || nationalNames[a.country]?.test(name) === true;
}
const fields = runways => [...runways?.airports || [], ...runways?.nearby || []];

// A new airport object is supplied when the streaming grid changes. Keep
// its strips together so guidance and apron checks reuse the same geometry.
const layouts = new WeakMap();
function layout(a) {
  if (layouts.has(a)) return layouts.get(a);
  const strips = [];
  let longest = null;
  for (const r of a.runways || []) {
    const [p, q] = r.ends || [];
    if (!p || !q || r.closed || (p.landing === false && q.landing === false)) continue;
    const dx = q.x - p.x, dz = q.z - p.z, length = Math.hypot(dx, dz);
    if (!(length > 0)) continue;
    const strip = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, dx: dx / length, dz: dz / length,
      elev: r.elevation ?? a.elevation ?? p.elevation ?? q.elevation ?? 0,
      length, width: r.width || 45, id: r.id || p.ident + '/' + q.ident };
    strips.push(strip);
    if (!longest || length > longest.length) longest = strip;
  }
  const result = {longest, strips};
  layouts.set(a, result);
  return result;
}
function fieldByCode(airports, icao) {
  if (airports) for (const a of airports) if (a.icao === icao) return a;
}
export function atBase(base, p) {
  for (const strip of layout(base.airport).strips) {
    const dx = p.x - strip.x, dz = p.z - strip.z;
    if (Math.abs(dx * strip.dx + dz * strip.dz) <= strip.length / 2 + 150 &&
        Math.abs(dx * strip.dz - dz * strip.dx) <= Math.max(450, strip.width)) return true;
  }
  return false;
}
export function nearestBase(airports, position) {
  let best = null, fallback = null;
  for (const a of airports) {
    if (!a.icao || !military(a)) continue;
    const r = layout(a).longest;
    if (!r) continue;
    const distance = Math.hypot(r.x - position.x, r.z - position.z);
    if (best && distance >= best.distance) continue;
    const field = { ...r, icao: a.icao, name: BASES[a.icao]?.name || a.name || a.icao, distance, airport: a };
    if (hasLandingEnd(a)) best = field;
    else if (!fallback || distance < fallback.distance) fallback = field;
  }
  return best || fallback;
}
export async function findBase(runways, position, map, signal, onGround = false) {
  const candidates = fields(runways);
  // A pilot already parked at a military field can use its ground crew.
  if (onGround) for (const a of candidates) {
    if (!a.icao || !military(a)) continue;
    const local = nearestBase([a],position);
    if (local && atBase(local,position)) return local;
  }
  if (map?.id === 'world' && map.utm && map.projectField) {
    const { nearestField } = await loadCode(() => import('../maps/world/catalog.js'));
    const here = map.utm.inv(position.x, -position.z);
    // Filter before the nearest-neighbour search stops at a short strip.
    const record = await nearestField(here, military, signal, MIN_LANDING_LENGTH)
      ?? await nearestField(here, military, signal);
    if (record) {
      const { airport } = map.projectField(record, map.utm);
      const result = nearestBase([{ ...airport, military: true }], position);
      if (result) {
        result.record = record;
        result.revision = map.utm.revision;
        result.distance = record.distanceM;
        return result;
      }
    }
  }
  return nearestBase(candidates, position);
}
export function manifest(aircraft, load) {
  const pieces = new Map();
  for (const s of stationsOf(aircraft)) {
    const id = load[s.id];
    if (id && !storeOf(id).fuelKg) pieces.set(id, (pieces.get(id) || 0) + countOf(s, id));
  }
  return [...pieces].map(([id, count]) => ({ id, count, name: shortName(storeOf(id).name) }));
}
export const summary = list => list.map(p => p.count + ' × ' + p.name).join('  ·  ');

export const LOAD_SECONDS = 6;
export function rearmService({ world, map, deliver, notify, markBase }) {
  let order = null;
  function request(base, text, list, same, view) {
    if (!base || !list.length) return;
    const cue = { base, active:false, turn:0, bearing:0 };
    // A load amendment after clearance must not change the assigned end.
    const approach = order?.base === base && order.approach?.cleared ? order.approach : null;
    order = { base, approach, text, list, same, updated: !!order, timer: 0, distance: base.distance, course: 0, phase: 'return', cue };
    markBase?.(base, cue);
    notify('request', order, view);
  }
  function cancel(silent = false) {
    if (!order) return;
    if (!silent) notify('cancel', order);
    order = null;
    markBase?.(null);
  }
  function updateTower(view, canCall) {
    const {base,approach} = order;
    if (view.onGround || view.crashed || view.ditched) {
      order.approach = null;
      return;
    }
    const airport = base.airport;
    if (approach && approach.airport !== airport) {
      const end = approach.end && resolveRunway(airport,approach.end.ident);
      order.approach = end ? {...approach,airport,end} : null;
    }
    if (order.approach || !canCall || !Number.isFinite(view.heading) ||
        order.distance > TOWER_RANGE || order.distance < 150) return;
    const end = assignRunway(airport,view,world);
    // Remember an unavailable approach too. Don't scan the terrain every frame.
    order.approach = {airport,end,cleared:false};
    notify(end ? 'landing' : 'unavailable',order);
  }
  function update(dt, view, canCall = false) {
    if (!order || order.delivering || !(dt > 0)) return;
    const { base } = order, p = view.position;
    // Use the current local grid, including any field that has just streamed in.
    if (base.record) {
      const actual = fieldByCode(world.runways?.airports, base.icao) || fieldByCode(world.runways?.nearby, base.icao);
      if (actual) base.airport = actual;
      else if (base.revision !== map.utm.revision) {
        base.airport = map.projectField(base.record, map.utm).airport;
        base.revision = map.utm.revision;
      }
    }
    const strip = layout(base.airport).longest;
    const cue = order.cue;
    if (!strip) { order.approach = null; cue.active = false; return; }
    order.distance = Math.hypot(strip.x - p.x, strip.z - p.z);
    updateTower(view,canCall);
    const end = order.approach?.cleared ? order.approach.end : null;
    // Keep the chart on the assigned threshold while the steering cue
    // leads to the centreline. Distance always refers to the destination.
    base.arrival = end?.ident;
    base.x = end?.x ?? strip.x;
    base.z = end?.z ?? strip.z;
    base.id = end?.ident ?? strip.id;
    base.elev = end?.elevation ?? strip.elev;
    if (end) order.distance = Math.hypot(end.x - p.x,end.z - p.z);
    base.distance = order.distance;
    cue.target = end ? guideToRunway(end,view,cue.target) : undefined;
    const target = cue.target ?? base;
    const dx = target.x - p.x, dz = target.z - p.z;
    const offset = world.runways?.headingOffset?.(p.x,p.z) ?? 0;
    // The F9 readout uses the same north as the on-screen compass. The
    // relative turn is unchanged on the cockpit's magnetic heading scale.
    cue.bearing = (360 + Math.atan2(dx, -dz) * 180 / Math.PI) % 360;
    order.course = Math.round(360 + cue.bearing + offset) % 360;
    cue.turn = wrap180(cue.bearing - view.heading);
    const ground = view.onGround && !view.ditched && !view.crashed && atBase(base, p) && !world.isWater?.(p.x, p.z);
    // Suppress the bearing reversal directly over the runway centre.
    cue.active = !ground && !view.ditched && !view.crashed && Number.isFinite(cue.turn) &&
      (cue.target ? !cue.target.over : order.distance > 150);
    if (!ground || view.groundSpeed > .5) {
      order.timer = 0;
      order.phase = ground ? 'stop' : 'return';
      return;
    }
    if (order.phase !== 'loading') { order.phase = 'loading'; notify('loading', order); }
    order.timer += dt;
    if (order.timer >= LOAD_SECONDS) {
      const latest = order;
      order.delivering = true;
      order.timer = LOAD_SECONDS;
      const finish = accepted => {
        if (order !== latest) return; // flight reset or disposal during the worker round trip
        cancel(true);
        notify(accepted ? 'loaded' : 'failed', latest);
        latest.afterDelivery?.();
      };
      const result = deliver(latest.text);
      if (result?.then) result.then(finish, () => finish(false));
      else finish(result);
    }
  }
  return { request, update, cancel, get order() { return order; } };
}
