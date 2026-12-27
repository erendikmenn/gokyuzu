// Adapt a single catalog anchor to the existing game, HUD and sim worker contracts.
import { airportChart } from './game-chart.js';
import { AIRCRAFT } from '../../aircraft/registry.js';
import { loadCode } from '../../core/load-code.js';
import { landingEnds } from '../../flight/assist.js';
import { shared } from '../../ui/shared.js';
import { createWorldAirports, runwaySuitability } from '../world-airports/index.js';
import { RAD, validPoint } from '../world-airports/geo.js';
import { airportById, precise } from './catalog.js';
import { localFrame } from './geo.js';

const DEFAULT = 'LTFM';
const degrees = radians => (radians / RAD + 360) % 360;
const validId = id => typeof id === 'string' && id.length <= 16 && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(id);

// WGS84 tangent plane at the airport. Only x and z are projected. The game keeps y in metres MSL.
function projection(origin) {
  const frame = localFrame(origin);
  return {
    fwd(lon, lat) {
      const { x, z } = frame.toLocal({ lon, lat });
      return [x, -z];
    },
    inv(x, north) {
      // Intersect the local vertical with the ellipsoid before reading off lon/lat.
      const p = { x, y: 0, z: -north };
      for (let i = 0; i < 2; i++) p.y -= frame.toGlobal(p).altitudeM;
      const { lon, lat } = frame.toGlobal(p);
      return { lon, lat };
    },
  };
}

function nativeRunway(r, utm, airportElevation) {
  const elevation = Number.isFinite(r.elevationM) ? r.elevationM : airportElevation;
  function end(point, other, ident) {
    const { lat, lon } = point, [x, north] = utm.fwd(lon, lat);
    const v = localFrame(point).toLocal(other);
    return { ident, lat, lon, x, z: -north, elevation, headingGeo: degrees(Math.atan2(v.x, -v.z)) };
  }
  const a = end(r.a, r.b, r.aIdent), b = end(r.b, r.a, r.bIdent);
  const dx = b.x - a.x, dz = b.z - a.z;
  a.headingTrue = degrees(Math.atan2(dx, -dz));
  b.headingTrue = (a.headingTrue + 180) % 360;
  const center = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  return { id: a.ident + '/' + b.ident, width: r.widthM, length: Math.hypot(dx, dz),
    surface: r.surface, elevation, center, ends: [a, b] };
}

function starts(field, data) {
  const [{ icao, name, elevation, runways }] = data.airports;
  if (!runways.length) return [{ id: 'WORLD-AIR-' + field.id, name: 'Havada · ' + name,
    x: 0, z: 0, heading: 0, altitude: elevation + 1500, airborne: true }];

  const out = [], seen = new Set();
  for (const r of runways) for (const e of r.ends) {
    if (seen.has(e.ident)) continue;
    seen.add(e.ident);
    const heading = e.headingTrue * RAD, inset = Math.min(55, r.length / 2);
    out.push({ id: 'WORLD-' + field.id + '-' + e.ident, name: name + ' · Pist ' + e.ident + ' (' + Math.round(r.length) + ' m)',
      airport: icao, heading, x: e.x + Math.sin(heading) * inset, z: e.z - Math.cos(heading) * inset });
  }
  // Use the sim's glide path and eligible ends (the assist skips backup strips at LTFM).
  const [e] = landingEnds(data);
  if (e) {
    const x = e.x - e.dx * 9000, z = e.z - e.dz * 9000;
    out.push({ id: 'WORLD-FINAL-' + field.id, name: 'Havada · ' + name + ' ' + e.ident + ' son yaklaşma',
      heading: e.course, x, z, altitude: e.elevation + Math.hypot(e.aimX - x, e.aimZ - z) * e.gsTan,
      airborne: true, final: true });
  }
  return out;
}

/** Pure conversion. Keep the selected catalog geometry available to the ground layer. */
export function worldAnchor(record) {
  if (!validPoint(record) || !validId(record.id) || !Array.isArray(record.runways)) throw new Error('Geçersiz meydan');
  const { lat, lon } = record, origin = { lat, lon }, utm = projection(origin);
  const region = { id: 'world', name: 'Dünya', origin, originUTM: [0, 0],
    local: { minX: -125000, maxX: 125000, minZ: -125000, maxZ: 125000 } };
  const strips = record.runways.filter(r => precise(record, r) && r.aIdent && r.bIdent);
  // Break equal-length ties by width. Prefer a strip usable by the A350, then a standard airliner.
  strips.sort((a, b) => b.widthM - a.widthM);
  const field = { ...record, runways: strips };
  const wide = runwaySuitability(field, 'airliner', 45);
  const { runway } = wide.status === 'ok' ? wide : runwaySuitability(field, 'airliner');
  if (runway && runway !== strips[0]) {
    strips.splice(strips.indexOf(runway), 1);
    strips.unshift(runway);
  }
  const elevation = Number.isFinite(field.elevationM) ? field.elevationM :
    Number.isFinite(runway?.elevationM) ? runway.elevationM : 0;
  const icao = field.icao || field.id, name = field.name || icao;
  const airport = { icao, name, lat, lon, elevation, center: { x: 0, z: 0 },
    runways: strips.map(r => nativeRunway(r, utm, elevation)) };
  const runways = { magneticDeclination: 0, airports: [airport] };
  const spawns = starts(field, runways);
  const defaultSpawns = Object.fromEntries(AIRCRAFT.map(a => [a.id, spawns[0].id]));
  defaultSpawns.a350 = spawns[0].id;
  return { field, region, utm, runways, spawns, defaultSpawns };
}

function install(map, hooks, anchor) {
  const { field, utm, runways } = anchor, [{ icao, name, elevation }] = runways.airports;
  const label = { code: field.iata || icao, short: name, name };
  if (hooks.AIRPORTS) hooks.AIRPORTS[icao] = label;
  if (hooks.AIRPORT_ORDER && !hooks.AIRPORT_ORDER.includes(icao)) hooks.AIRPORT_ORDER.push(icao);

  function activate({ AIRPORTS, AIRPORT_ORDER, BRIDGES, TOWERS, TIPS, TOUCH_TIPS, setNavData }) {
    shared.runways = runways;
    if (AIRPORTS) {
      for (const key of Object.keys(AIRPORTS)) if (key !== icao) delete AIRPORTS[key];
      AIRPORTS[icao] = label;
    }
    AIRPORT_ORDER?.splice(0, AIRPORT_ORDER.length, icao);
    BRIDGES?.splice(0);
    for (const key of Object.keys(TOWERS || {})) delete TOWERS[key];
    for (const tips of [TIPS, TOUCH_TIPS]) if (tips) {
      const keep = tips.filter(t => !/Golden Gate|SFO|Alcatraz|Sutro|San Francisco/.test(t));
      tips.splice(0, tips.length, ...keep);
    }
    setNavData?.({ origin: icao, landmarks: [], traffic: [], ils: {},
      steerpoints: [{ n: 1, name: icao, x: 0, z: 0, elev: elevation }] });
  }
  Object.assign(map, anchor, { module: { utm, activate }, title: 'Dünya · Deneysel', mapImage: airportChart(field),
    creditsLine: '© OpenStreetMap katkıcıları · OpenFreeMap · © OpenMapTiles · ESA WorldCover · Copernicus Sentinel-2 (2021) ve DEM · OurAirports',
    regionName: () => name, bridges: [], labels: [], declination: 0 });
}

async function lookup(id) {
  if (!validId(id)) return null;
  const direct = await airportById(id);
  if (direct?.id === id) return direct;
  if (!/^[A-Z]{4}$/.test(id)) return null;
  // Only a link with a separate ICAO alias needs this index. Avoid the picker's fuzzy name fallback.
  const hits = await createWorldAirports().search(id, { by: 'code', limit: 2 });
  if (hits.length !== 1 || hits[0].icao !== id) return null;
  const field = await airportById(hits[0].id);
  return field?.icao === id ? field : null;
}

export async function loadWorldMap(map, hooks, onChange) {
  // The data bootstrap ships only with the staged game. Keep normal builds independent of it.
  const { prepareWorldData } = await loadCode(() => import('./game-data.js').catch(cause => {
    throw new TypeError('Dünya verisi modülü yüklenemedi. ' + cause.message, { cause });
  }));
  await prepareWorldData();
  // loadMap caches this object. Each completed choice swaps both arrays together.
  const result = { map };
  let selection = 0;
  async function selectAirport(id) {
    const ticket = ++selection;
    const field = await lookup(id);
    if (ticket !== selection) return { ...result };
    const anchor = worldAnchor(field);
    install(map, hooks, anchor);
    Object.assign(result, { runways: anchor.runways, spawns: anchor.spawns });
    onChange();
    return { ...result };
  }
  const from = new URLSearchParams(globalThis.location?.search).getAll('from');
  const id = from.length === 1 ? from[0].trim().toUpperCase() : DEFAULT;
  try { await selectAirport(id); }
  catch (error) {
    if (id === DEFAULT) throw error;
    await selectAirport(DEFAULT);
  }
  map.selectAirport = selectAirport;
  return result;
}
