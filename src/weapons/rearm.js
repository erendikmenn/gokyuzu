// Ground service uses the game's military fields and designated military aprons.
// No diversion to an ordinary civil airport, even if it is much closer.
import { BASES } from '../refuel/bases.js';
import { storeOf, countOf, stationsOf } from './mounts.js';
import { shortName } from '../avionics/stores-page.js';

// Military and joint-use entries also have stable codes on the World map. Its
// directory omits use flags, so recognise explicit service names in several languages.
const known = new Set(('KNGZ LTBL LCGK LTAB LTAD LTAE LTAG LTAH LTAO LTAV LTBG LTBI LTBN LTBP LTBT LTBV LTBX LTFA LTFL LTFN LTBK ' +
  'LTAI LTAN LTAP LTAT LTAU LTAY LTBF LTBO LTBQ LTBR LTBS LTBU LTCA LTCC LTCD LTCE LTCJ LTCK').split(' '));
const serviceName = /\b(?:air (?:force |national guard |reserve |defen[cs]e force )?(?:base|station|airfield|airport|academy)|airbase|army (?:airfield|air field|air base|aviation)|naval air (?:station|field|facility|base)|naval airfield|marine corps air station|military (?:airfield|airport|aerodrome|base)|joint base|military air base|army flying|afb|raaf|rcaf|rnzaf|raf|jasdf|jmsdf|usaf|mcas|rnas|luftwaffe|fliegerhorst|militarflugplatz|flugplatz der bundeswehr|base (?:aerienne|aerea|aeronaval|aeronautica|militar)|aerodrom[oe] militai?re?|aeroporto militare|aeropuerto militar|air force|hava ussu|ana jet|vliegbasis|flygflottilj|flystasjon|avion militar|aerodromo militar|baza lotnicza)\b/i;
export function military(a) {
  const id = a.icao || a.provenance?.aipOwner?.icao || a.id;
  if (BASES[id]?.military || a.use === 'askeri' || a.use === 'ortak') return true;
  if (a.military != null) return a.military === true;
  if (a.use === 'sivil' || (a.type && !a.type.endsWith('_airport'))) return false;
  const name = (a.name || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  return known.has(id) || serviceName.test(name);
}
const fields = runways => [...runways?.airports || [], ...runways?.nearby || []];

function runway(a) {
  let best = null;
  for (const r of a.runways || []) {
    const [p, q] = r.ends || [];
    if (!p || !q || r.closed || r.ends.every(e => e.landing === false)) continue;
    const dx = q.x - p.x, dz = q.z - p.z, length = Math.hypot(dx, dz);
    if (!(length > 0) || (best && best.length >= length)) continue;
    best = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, dx: dx / length, dz: dz / length,
      length, width: r.width || 45, id: r.id || p.ident + '/' + q.ident };
  }
  return best;
}
// A second runway can be far from the longest one. Use all strips of the requested
// field for service, and the longest one as the incoming bearing reference.
export function atBase(base, p) {
  return base.airport.runways.some(r => {
    const strip = runway({ runways:[r] });
    if (!strip) return false;
    const dx = strip.x - p.x, dz = strip.z - p.z;
    return Math.abs(dx * strip.dx + dz * strip.dz) <= strip.length / 2 + 150 &&
      Math.abs(dx * strip.dz - dz * strip.dx) <= Math.max(450, strip.width);
  });
}
export function nearestBase(airports, position) {
  let best = null;
  for (const a of airports) {
    if (!a.icao || !military(a)) continue;
    const r = runway(a);
    if (!r) continue;
    const distance = Math.hypot(r.x - position.x, r.z - position.z);
    if (!best || distance < best.distance) best = { ...r, icao: a.icao, name: BASES[a.icao]?.name || a.name || a.icao, distance, airport: a };
  }
  return best;
}
export async function findBase(runways, position, map, signal) {
  const candidates = fields(runways);
  if (map?.id === 'world' && map.utm && map.projectField) {
    const { nearestField } = await import('../maps/world/catalog.js');
    const here = map.utm.inv(position.x, -position.z);
    const record = await nearestField(here, military, signal);
    if (record) {
      const { airport } = map.projectField(record, map.utm);
      const result = nearestBase([{ ...airport, military: true }], position);
      if (result) {
        result.record = record;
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
export function rearmService({ world, map, deliver, notify }) {
  let order = null;
  function request(base, text, list, same, view) {
    if (!base || !list.length) return;
    order = { base, text, list, same, timer: 0, distance: base.distance, course: 0, phase: 'return' };
    notify('request', order, view);
  }
  function cancel(silent = false) {
    if (order && !silent) notify('cancel', order);
    order = null;
  }
  function update(dt, view) {
    if (!order || !(dt > 0)) return;
    const { base } = order, p = view.position;
    // Use the current local grid, including any field that has just streamed in.
    const actual = base.record && fields(world.runways).find(a => a.icao === base.icao);
    if (actual && actual !== base.airport) base.airport = actual;
    if (base.record && !actual) {
      const [x, y] = map.utm.fwd(base.record.lon, base.record.lat);
      if (Math.hypot(x - base.airport.center.x, y + base.airport.center.z) > 1)
        base.airport = map.projectField(base.record, map.utm).airport;
    }
    const strip = runway(base.airport);
    if (!strip) return;
    const dx = strip.x - p.x, dz = strip.z - p.z;
    base.distance = order.distance = Math.hypot(dx, dz);
    const correction = world.runways?.variationAt?.(p.x, p.z) ?? world.runways?.magneticDeclination ?? 0;
    order.course = Math.round(360 + Math.atan2(dx, -dz) * 180 / Math.PI - correction) % 360;
    const ground = view.onGround && !view.ditched && !view.crashed && atBase(base, p) && !world.isWater?.(p.x, p.z);
    if (!ground || view.groundSpeed > .5) {
      order.timer = 0;
      order.phase = ground ? 'stop' : 'return';
      return;
    }
    if (order.phase !== 'loading') { order.phase = 'loading'; notify('loading', order); }
    order.timer += dt;
    if (order.timer >= LOAD_SECONDS) {
      const latest = order;
      order = null;
      notify(deliver(latest.text) ? 'loaded' : 'failed', latest);
    }
  }
  return { request, update, cancel, get order() { return order; } };
}
