// Ground service uses the game's military fields and designated military aprons.
// No diversion to an ordinary civil airport, even if it is much closer.
import { BASES } from '../refuel/bases.js';
import { storeOf, countOf, stationsOf } from './mounts.js';
import { shortName } from '../avionics/stores-page.js';

const known = new Set('KNGZ LTBL LCGK LTAB LTAD LTAE LTAG LTAH LTAO LTAV LTBG LTBI LTBN LTBP LTBT LTBV LTBX LTFA LTFL LTFN LTBK'.split(' '));
const military = a => BASES[a.icao]?.military || a.military === true || known.has(a.icao) ||
  (a.military == null && /\b(?:air force base|air base|army airfield|naval air station|military airfield|AFB|RAF|hava üssü)\b/iu.test(a.name || ''));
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
export async function findBase(runways, position, map) {
  const candidates = fields(runways);
  if (map?.id === 'world' && map.utm && map.projectField) {
    // The World renderer streams only a small neighbourhood. Search the same game catalog beyond it.
    const { nearbyFields } = await import('../maps/world/catalog.js');
    const here = map.utm.inv(position.x, -position.z);
    for (const radius of [125, 500]) {
      const records = await nearbyFields(here, radius).catch(() => []);
      for (const record of records) {
        if (!military(record)) continue;
        const { airport } = map.projectField(record, map.utm);
        if (airport.runways.length) candidates.push({ ...airport, military: true, record });
      }
      if (nearestBase(candidates, position)?.distance <= radius * 1000) break;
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
    const actual = fields(world.runways).find(a => a.icao === base.icao);
    if (actual && actual !== base.airport) base.airport = actual;
    if (base.record && !actual) base.airport = map.projectField(base.record, map.utm).airport;
    const strip = runway(base.airport);
    if (!strip) return;
    const dx = strip.x - p.x, dz = strip.z - p.z;
    order.distance = Math.hypot(dx, dz);
    const correction = world.runways?.variationAt?.(p.x, p.z) ?? world.runways?.magneticDeclination ?? 0;
    order.course = Math.round(360 + Math.atan2(dx, -dz) * 180 / Math.PI - correction) % 360;
    const inside = Math.abs(dx * strip.dx + dz * strip.dz) <= strip.length / 2 + 150 &&
      Math.abs(dx * strip.dz - dz * strip.dx) <= Math.max(450, strip.width);
    const ground = view.onGround && !view.ditched && !view.crashed && inside && !world.isWater?.(p.x, p.z);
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
