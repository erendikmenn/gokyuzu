// Every airfield of the Türkiye map as a place to leave from and to fly to: the menu's two lists, start points, names.
// The table is data/tr/runways.json; what a start needs to know of the ground (which end to use, how high to begin, the
// sights nearby) was measured once: tr-starts.js (tools/geo/tr/starts.mjs).
import { STARTS, SIGHTS } from './tr-starts.js';
import { $t, LOCALE, tr } from '../i18n/index.js';

const radians = deg => deg * Math.PI / 180;
// the names in these tables are data, like those of runways.json: Turkish, translated (tr) where a text is put together
// the three cities the map began with: their ids are in saved choices, links and duels
const HUBS = {
  LTFM: { id: 'IST', name: 'İstanbul', ends: ['35L', '34L', '17R'] },
  LTAC: { id: 'ANK', name: 'Ankara', ends: ['03R', '21L', '03C', '21C', '03L', '21R'] },
  LTBJ: { id: 'IZM', name: 'İzmir', ends: ['34R', '16L', '34L', '16R'], arrival: '16L' },
};
const FIRST = { LTFJ: ['06L', '24R'], LTBA: ['05'] };
const KNOWN = { LTFM: 'İstanbul Havalimanı', LTFJ: 'Sabiha Gökçen', LTBA: 'Atatürk' };
const TOWN = { LTFJ: 'İstanbul', LTBA: 'İstanbul', LTBL: 'İzmir' };          // (tables without the town's name)

const military = f => (f.use ? f.use === 'askeri' : f.military);
/** "Adana İncirlik" of Adana → "İncirlik"; a field named like its town keeps the name. */
export const shortName = f => { const c = f.city || TOWN[f.icao] || '', name = f.name.split(' · ')[0]; return KNOWN[f.icao] || (c && name.startsWith(c + ' ') ? name.slice(c.length + 1) : name); };
const endsOf = f => f.runways.flatMap(r => r.ends);
const metres = r => r.published || Math.round(r.length / 10) * 10;
/** Runway an aircraft kind needs, as flown at every end by tests/tr-fields.mjs; helicopters start and land everywhere. */
export const RUNWAY_NEED = { airliner: 2300, fighter: 1800 };
/** The order of the groups in the menu's two lists. */
export const REGIONS = ['Marmara', 'Ege', 'Akdeniz', 'İç Anadolu', 'Karadeniz', 'Doğu Anadolu', 'Güneydoğu Anadolu', 'Kuzey Kıbrıs'];

/** [{ id, icao, name, short, airport, runway, region?, longest, arrival?, final?, air?, x, z, minor? }]: the three cities, then all others by name. */
export function listFields(runways, hubs) {
  const rows = (runways?.airports || []).map(f => {
    const hub = HUBS[f.icao], s = STARTS[f.icao] || {}, ends = endsOf(f), has = id => ends.some(e => e.ident === id);
    const short = shortName(f), town = f.city || TOWN[f.icao] || short;
    const longest = [...f.runways].sort((a, b) => b.length - a.length)[0].ends[0].ident;
    const runway = hub ? hub.ends[0] : FIRST[f.icao]?.[0] || (has(s.leave) ? s.leave : longest);
    const place = hub ? hubs.find(c => c.id === hub.id) : f.center;
    return { id: hub?.id || f.icao, icao: f.icao, airport: f.icao, short: tr(short), runway, x: place.x, z: place.z, ...(f.region && { region: f.region }), longest: Math.max(...f.runways.map(metres)),
      name: (hub ? tr(hub.name) : town === short ? tr(town) : tr(town) + ' · ' + tr(short)) + (military(f) ? $t(' (askerî)') : ''),
      ...(hub?.arrival && { arrival: hub.arrival }), ...(hub || has(s.final) ? { final: hub ? hub.ends[0] : s.final } : {}), ...(s.air && !hub && { air: s.air }), ...(!hub && { minor: true }) };
  });
  const order = Object.values(HUBS).map(h => h.id), rank = r => (order.indexOf(r.id) + 1 || 9);
  return rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, LOCALE));
}

/** Runway ends with a hill in the straight way down (measured: tr-starts.js) are for the take-off only: no approach, no ILS. */
export function closeEnds(runways) {
  for (const f of runways.airports) for (const e of endsOf(f)) if (STARTS[f.icao]?.hill?.includes(e.ident)) e.landing = false;
}

/** Start points of one field: every runway end (the best first), in the air nearby, the sights around, on final approach. */
export function startsOf(field, runways) {
  const f = runways.airports.find(a => a.icao === field.icao), hub = HUBS[f.icao], ends = endsOf(f), out = [];
  const choice = new Set([...(hub?.ends || FIRST[f.icao] || [field.runway]), ...ends.map(e => e.ident)]);
  const title = KNOWN[f.icao] || f.name;
  for (const ident of choice) {
    const e = ends.find(p => p.ident === ident);
    if (!e) continue;
    const heading = radians(e.headingTrue);
    out.push({ id: 'TR-' + f.icao + '-' + ident, city: field.id, name: tr(title) + $t(' · Pist ') + ident + ' (' + metres(f.runways.find(r => r.ends.includes(e))).toLocaleString(LOCALE) + ' m)', airport: f.icao,
      x: e.x + Math.sin(heading) * 55, z: e.z - Math.cos(heading) * 55, heading });
  }
  if (field.air) {
    const [x, z, deg, altitude] = field.air;
    out.push({ id: 'TR-AIR-' + field.id, city: field.id, name: $t`Havada · ${tr(title)} yakınında`, x, z, heading: radians(deg), altitude, airborne: true });
  }
  for (const [id, near, name, x, z, deg, altitude] of SIGHTS) {
    if (near === f.icao) out.push({ id: 'TR-AIR-' + id, city: field.id, name: $t('Havada · ') + name, x, z, heading: radians(deg), altitude, airborne: true });
  }
  const e = ends.find(p => p.ident === field.final);
  if (e) {
    const heading = radians(e.headingTrue), d = 9000, offset = d - Math.max(0, e.displaced || 0);
    out.push({ id: 'TR-FINAL-' + field.id, city: field.id, name: $t`Havada · ${tr(hub?.name || title)} ${e.ident} son yaklaşma`,
      heading, x: e.x - Math.sin(heading) * offset, z: e.z + Math.cos(heading) * offset,
      altitude: Math.round((e.elevation ?? f.elevation) + (d + 300) * Math.tan(radians(e.glideslope || 3))), airborne: true, final: true });
  }
  return out;
}

/** The names the game shows for a field: { code, name, short }. */
export function airportNames(f) {
  return { code: STARTS[f.icao]?.code || f.icao, name: tr(f.name) + (military(f) ? $t(' (askerî)') : $t(' Havalimanı')), short: tr(shortName(f)) };
}
