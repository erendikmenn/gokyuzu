import { FIELD_ELEVATIONS } from '../../../data/world/field-elevations.js';
import { applyRunwayUse } from '../../../data/world/runway-use.js';
import { freeGrid } from './free-grid.js';
import { practiceStart } from './approach-clearance.js';
import { regionCatalog } from './region-grid.js';
import { regionalViews } from './region-starts.js';
// Adapt catalog anchors to the existing game, HUD and sim worker contracts.
import { planGate, plannedDeparture, followDeparture, linkedStart, startOptions } from './plan-gate.js';
import { worldGate } from './game-gate.js';
import { routeProjection, startWorldRoute, routeLoad, routeWarning, arrivalReminder } from './game-route.js';
import { prepareRoute } from './route-relief.js';
import { gridRotation } from './game-city.js';
import { airportChart, routeChart } from './game-chart.js';
import { AIRCRAFT } from '../../aircraft/registry.js';
import { loadCode } from '../../core/load-code.js';
import { landingEnds } from '../../flight/assist.js';
import { lookupUntil, resumeWindow } from '../../flight/long-haul-airports.js';
import { onMap } from '../../flight/long-haul-save.js';
import { holyPlaces } from './holy-places.js';
import { shared } from '../../ui/shared.js';
import { runwaySuitability } from '../world-airports/index.js';
import { RAD, validPoint } from '../world-airports/geo.js';
import { airportById, nearbyFields, precise } from './catalog.js';
import { localFrame } from './geo.js';
import { $t, tr } from '../../i18n/index.js';

const DEFAULT = 'LTFM';
const degrees = radians => (radians / RAD + 360) % 360;
const validId = id => typeof id === 'string' && id.length <= 16 && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(id);

function nativeRunway(r, utm, airportElevation, icao) {
  const elevation = Number.isFinite(r.elevationM) ? r.elevationM : airportElevation;
  function end(point, other, ident) {
    const { lat, lon } = point, [x, north] = utm.fwd(lon, lat);
    const v = localFrame(point).toLocal(other);
    return { ident, lat, lon, x, z: -north, elevation: point.elevationM ?? elevation, headingGeo: degrees(Math.atan2(v.x, -v.z)) };
  }
  const a = end(r.a, r.b, r.aIdent), b = end(r.b, r.a, r.bIdent);
  applyRunwayUse(icao, a, b, utm);
  const dx = b.x - a.x, dz = b.z - a.z;
  a.headingTrue = degrees(Math.atan2(dx, -dz));
  b.headingTrue = (a.headingTrue + 180) % 360;
  const center = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  return { id: a.ident + '/' + b.ident, width: r.widthM, length: Math.hypot(dx, dz),
    surface: r.surface, elevation, center, ends: [a, b] };
}

function starts(field, data, utm, views, freeFlight) {
  const [{ icao, name, elevation, runways }] = data.airports;
  const orbit={ id: 'WORLD-AIR-' + field.id, name: $t('Havada · ') + name,
    x: 0, z: 0, heading: 0, altitude: elevation + 1500, airborne: true };
  if (!runways.length) return [orbit];
  // (along the longest runway: a valley runs that way)
  orbit.heading=runways.reduce((a,b)=>b.length>a.length?b:a).ends[0].headingTrue*RAD;

  const out = [], seen = new Set(), regional = views?.(utm, freeFlight) || [];
  for (const r of runways) for (const e of r.ends) {
    if (e.departure===false || seen.has(e.ident)) continue;
    seen.add(e.ident);
    const heading = e.headingTrue * RAD, inset = Math.min(55, r.length / 2);
    // Keep the published takeoff restrictions, ordering and menu IDs.
    // Reuse the exact local threshold offset only for a matching runway.
    const start = regional.find(s => !s.airborne && s.id === icao + '-' + e.ident) ||
      { heading, x: e.x + Math.sin(heading) * inset, z: e.z - Math.cos(heading) * inset };
    out.push({ id: 'WORLD-' + field.id + '-' + e.ident, name: name + $t(' · Pist ') + e.ident + ' (' + Math.round(r.length) + ' m)',
      airport: icao, runwayEnd: e.ident, heading: start.heading, x: start.x, z: start.z });
  }
  if(!plannedDeparture(data.airports[0],'a350'))out.push(orbit);
  // Without a surveyed stand worldGate places one beside a runway. The world
  // draws a concrete pad there; a field with its own ground mesh does not.
  const gate=worldGate(data.airports[0],utm);
  if (gate) out.push({id:'WORLD-GATE-'+field.id,name:$t`${name} · ${tr(gate.label)} (Parkta başla)`,
    airport:icao,gate:true,stand:gate.mapped?'surveyed':field.regional?'bare':'pad',x:gate.x,z:gate.z,heading:gate.heading});
  const city = new Map([
    ['KJFK', ['New York · Manhattan',40.697,-74.014,19,790]],
    ['LFPG', [$t('Paris · Eyfel Kulesi'),48.841,2.266,67,670]],
    ['LFPO', [$t('Paris · Eyfel Kulesi'),48.841,2.266,67,670]],
    ['EGLL', [$t('Londra · Thames'),51.504,-.143,90,680]],
    ['RJTT', ['Tokyo · Minato',35.6355,139.7245,36,780]],
    ['OMDB', ['Dubai · Downtown',25.184,55.263,37,1060]],
    ['YSSY', [$t('Sidney · Liman'),-33.867,151.197,54,690]],
    ['LTAI', ['Antalya · Kaleiçi',36.88,30.688,45,680]],
    ['LTAC', ['Ankara · Kızılay',39.922,32.847,52,1780]],
    ['LTBJ', [$t('İzmir · Körfez'),38.42,27.118,60,630]],
    ['LTBS', ['Ölüdeniz · Belcekız',36.541,29.103,45,1020]],
  ]).get(icao);
  if (city) {
    const [label,lat,lon,deg,altitude]=city, [x,north]=utm.fwd(lon,lat);
    out.push({id:'WORLD-CITY-'+field.id, name:$t('Havada · ')+label, airborne:true,
      x,z:-north,heading:deg*RAD-gridRotation(utm,lon,lat),altitude});
  }
  for (const view of regional) if (view.airborne && !view.final) out.push(view);
  // Use the sim's glide path and eligible ends (the assist skips backup strips at LTFM).
  const ends = landingEnds(data), local = regional.find(view => view.final);
  for (const e of ends) {
    const distance = 9000, x = e.x - e.dx * distance, z = e.z - e.dz * distance;
    // The original 28L view uses a rounded bearing. Match both ends of
    // the final within a half-width, never the neighbouring parallel.
    const match = local && Math.hypot(local.x - x, local.z - z) <= e.width / 2 &&
      Math.hypot(local.x + distance*Math.sin(local.heading) - e.x,
        local.z - distance*Math.cos(local.heading) - e.z) <= e.width / 2;
    if (e !== ends[0] && !match) continue;
    const pose = match ? local : { heading: e.course, x, z,
      altitude: e.elevation + Math.hypot(e.aimX - x, e.aimZ - z) * e.gsTan };
    const label = match ? $t`${field.iata || icao} ${e.ident} son yaklaşma (özgün)` :
      $t`${name} ${e.ident} son yaklaşma`;
    out.push({ ...pose, id: 'WORLD-FINAL-' + field.id + (e === ends[0] ? '' : '-' + e.ident),
      name: $t('Havada · ') + label, airborne: true, final: true, runwayEnd: e.ident,
      finalAxis:{dx:e.dx,dz:e.dz,slope:e.gsTan} });
  }
  return out;
}

export function airportRecord(record,utm) {
  const {lat,lon}=record;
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
  const elevation = FIELD_ELEVATIONS[field.icao] ?? (Number.isFinite(field.elevationM) ? field.elevationM :
    Number.isFinite(runway?.elevationM) ? runway.elevationM : 0);
  const icao = field.icao || field.id, name = field.name || icao;
  const [x,n]=utm.fwd(lon,lat);
  const airport = { icao, name, lat, lon, elevation, center: {x,z:-n},
    runways: strips.map(r => nativeRunway(r, utm, elevation, icao)) };
  return {airport,field};
}

export function worldAnchor(record,arrival=null,views=null) {
  for(const r of arrival?[record,arrival]:[record]) {
    if (!validPoint(r) || !validId(r.id) || !Array.isArray(r.runways)) throw new Error($t('Geçersiz meydan'));
  }
  const { lat, lon } = record, origin = { lat, lon };
  const utm=arrival?routeProjection(record,arrival):freeGrid(origin);
  const {field,airport}=airportRecord(record,utm);
  airport.center={x:0,z:0};
  const fields=[field], runways={ magneticDeclination: 0, airports:[airport] };
  // Keep forces, AP and relative bearing bugs in the route grid. Only
  // convert the geographic heading shown to the player. Non-enumerable
  // methods never enter a structured clone or a save.
  const correction=(x,z)=>{
    const {lon,lat}=utm.inv(x,-z);
    return gridRotation(utm,lon,lat)/RAD;
  };
  Object.defineProperties(runways,{
    headingOffset:{value:correction},
    variationAt:{value:(x,z)=>-correction(x,z)},
  });
  const spawns=starts(field,{airports:[airport]},utm,views,!arrival);
  if (arrival) {
    const dest=airportRecord(arrival,utm);
    if (dest.airport.icao===airport.icao || !landingEnds({airports:[dest.airport]}).length) throw new Error($t('İniş pisti bulunamadı'));
    fields.push(dest.field); runways.airports.push(dest.airport);
  }
  const {x,z}=runways.airports.at(-1).center, pad=125000;
  const region={id:'world',name:$t('Dünya'),origin,originUTM:[0,0],local:{
    minX:Math.min(x,0)-pad,maxX:Math.max(x,0)+pad,minZ:Math.min(z,0)-pad,maxZ:Math.max(z,0)+pad}};
  const planned=arrival && new URLSearchParams(globalThis.location?.search).get('groundOps')!=='0';
  const preferred=a=>(a.id==='uh60' && spawns.find(s=>s.hover)?.id) ||
    (a.category==='airliner' && planGate(spawns,airport,a.id,planned)) ||
    startOptions(spawns,airport,a)[0].id;
  const defaultSpawns = Object.fromEntries(AIRCRAFT.map(a => [a.id,preferred(a)]));
  defaultSpawns.a350 = preferred({category:'airliner',id:'a350'});
  return { field, fields, arrival:fields[1] || null, region, utm, runways, spawns, defaultSpawns };
}

function install(map, hooks, anchor) {
  const { field, utm, runways } = anchor, [{ icao, name, elevation }] = runways.airports;
  const label = { code: field.iata || icao, short: name, name };
  if (hooks.AIRPORTS) hooks.AIRPORTS[icao] = label;
  if (hooks.AIRPORT_ORDER && !hooks.AIRPORT_ORDER.includes(icao)) hooks.AIRPORT_ORDER.push(icao);

  const labels=Object.fromEntries(runways.airports.map((a,i)=>[a.icao,{code:anchor.fields[i].iata || a.icao,short:a.name,name:a.name}]));
  function activate({ AIRPORTS, AIRPORT_ORDER, BRIDGES, TOWERS, TIPS, TOUCH_TIPS, setNavData }) {
    shared.runways = runways;
    if (AIRPORTS) {
      for (const key of Object.keys(AIRPORTS)) if (key !== icao) delete AIRPORTS[key];
      Object.assign(AIRPORTS,labels);
    }
    AIRPORT_ORDER?.splice(0, AIRPORT_ORDER.length, ...Object.keys(labels));
    BRIDGES?.splice(0);
    for (const key of Object.keys(TOWERS || {})) delete TOWERS[key];
    for (const tips of [TIPS, TOUCH_TIPS]) if (tips) {
      const keep = tips.filter(t => !/Golden Gate|SFO|Alcatraz|Sutro|San Francisco/.test(t));
      tips.splice(0, tips.length, ...keep);
    }
    setNavData?.({ origin: icao, landmarks: [], traffic: [], ils: {},
      steerpoints: runways.airports.map((a,i)=>({ n:i+1,name:a.icao,...a.center,elev:a.elevation })) });
  }
  // The place index and its projection cache belong to J. Do not fetch
  // them for the flight, the HUD minimap or the native survey sheets.
  let drawTowns, requested=false;
  function chartTowns() {
    if (!requested) {
      requested=true;
      loadCode(() => import('./chart-cities.js'))
        .then(({cityLayer})=>{ drawTowns=cityLayer(utm); })
        .catch(()=>{}); // Optional text. Keep route planning usable offline.
    }
    return drawTowns;
  }
  Object.assign(map, anchor, { chartTowns, module: { utm, holy: holyPlaces(utm), activate, startOptions, linkedStart, practiceStart, plannedDeparture, followDeparture, routeLoad, routeWarning, arrivalReminder, startRoute:startWorldRoute,
    prepareRoute: anchor.arrival && (id=>prepareRoute(runways,utm,{all:AIRCRAFT.find(a=>a.id===id)?.category!=='airliner'})) }, title: $t('Dünya · Deneysel'), routeChart: routeChart(anchor), mapImage: airportChart(field,map.regions,utm,anchor.spawns),
    creditsLine: $t('USGS 3DEP · USDA NAIP · NOAA NCEI · DataSF · Overture Maps · EMODnet (CC BY 4.0) · DHMİ · © OpenStreetMap katkıcıları · OpenFreeMap · © OpenMapTiles · Microsoft Global ML Building Footprints (CDLA-Permissive-2.0) · Google Open Buildings (CC BY 4.0) · © ESA WorldCover project 2021 · Copernicus Sentinel-2 (2020, 2021) ve DEM · OurAirports · SWISSIMAGE © swisstopo · Paris © IGN BD ORTHO® (27.12.2026 erişimi, Licence Ouverte 2.0) · © Ville de Paris, Les arbres (ODbL 1.0) · Natural Earth (kara, göller ve yerleşimler) · Blue Marble (07.2004), Reto Stöckli, NASA Earth Observatory · Mapzen Terrain Tiles (27.12.2026), kaynaklar https://github.com/tilezen/joerd/blob/master/docs/attribution.md'),
    regionName: () => name, bridges: [], labels: [], declination: 0 });
}

// Try only the saved idents, including the first load of World. A valid
// spawn in an older, already installed grid is not a successful lookup.
export async function selectSavedFields(map, store, options = {}) {
  const { latest, backup } = store, { first, end } = options.deadlines || resumeWindow(backup);
  const current = () => !options.signal?.aborted && store.current();
  async function select(save, until) {
    if (!save?.worldFields || !current()) return false;
    const [from, to] = save.worldFields;
    const hasSpawn = choice => choice?.spawns?.some(s => s.id === save.spawn);
    // Validate on the candidate projection. A rejected free-flight frame
    // must not move the active map, its HUD or its cached start points.
    const accept = anchor => current() && performance.now() < until && hasSpawn(anchor) &&
      onMap(save, { id: 'world', region: anchor.region, module: anchor });
    const choice = await lookupUntil(until, signal => map.selectAirport(from, to, signal, accept), options);
    return current() && hasSpawn(choice);
  }
  if (await select(latest, first)) return latest;
  if (await select(backup, end)) {
    store.rolledBack();
    return backup;
  }
  return null;
}

async function prepare() {
  // The data bootstrap ships only with the staged game. Keep normal builds independent of it.
  const { prepareWorldData } = await loadCode(() => import('./game-data.js').catch(cause => {
    throw new TypeError($t`Dünya verisi modülü yüklenemedi. ${cause.message}`, { cause });
  }));
  await prepareWorldData();
}

export function worldMapLoader(map, hooks, onChange, loader) {
  let prepared, opening, active;
  let surveys = new Map();
  const snapshot = () => ({ map, runways: map.runways, spawns: map.spawns });
  // The selected pair stays independent of streamed overflight fields.
  async function findFields(point) {
    const list=await nearbyFields(point,41);
    return map.regions ? Promise.all(list.map(r=>map.regions.align(r))) : list;
  }

  function begin() {
    active?.abort();
    active = new AbortController();
    return active;
  }
  function ready() {
    return prepared ??= prepare().catch(error => { prepared = null; throw error; });
  }
  async function choose(id, to, signal, accept) {
    async function lookup(code) {
      const field = validId(code) && await airportById(code, { signal, alias: !accept });
      if (!field) throw new Error($t('Meydan bulunamadı'));
      return field;
    }
    try {
      await ready();
      if (signal.aborted) return null;
      const fields = await Promise.all([lookup(id), to ? lookup(to) : null]);
      if (signal.aborted) return null;
      // Each candidate owns its pending regional reads. Reuse the files
      // of accepted grids offline, never a cancelled survey's promise.
      const files = new Map(surveys);
      let init = { signal };
      const regions = loader?.loadJSON && regionCatalog({ async loadJSON(path) {
        if (!files.has(path)) files.set(path, await loader.loadJSON(path, init));
        return files.get(path);
      } });
      const pair = regions ? await Promise.all(fields.map(regions.align)) : fields;
      if (signal.aborted) return null;
      const views = await regionalViews(regions, pair[0]);
      if (signal.aborted) return null;
      const anchor = worldAnchor(...pair, views);
      if (accept && !accept(anchor)) return null;
      init = undefined;  // later overflights are independent of this request
      surveys = files;
      Object.assign(map, { regions, selectAirport, findFields, projectField: airportRecord });
      install(map, hooks, anchor);
      onChange();
      return snapshot();
    } catch (error) {
      if (signal.aborted) return null;
      throw error;
    }
  }

  async function selectAirport(id, to, signal, accept) {
    if (signal?.aborted) return null;
    const request = begin();
    const cancel = () => request.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    try { return await choose(id, to, request.signal, accept); }
    catch (error) { cancel(); throw error; }
    finally {
      signal?.removeEventListener('abort', cancel);
      if (active === request) active = null;
    }
  }

  async function fromLink(signal) {
    await ready();
    signal.throwIfAborted();
    const params = new URLSearchParams(globalThis.location?.search);
    const from = params.getAll('from'), to = params.getAll('to');
    const id = from.length === 1 ? from[0].trim().toUpperCase() : DEFAULT;
    try { await choose(id, null, signal); }
    catch (error) {
      if (id === DEFAULT) throw error;
      await choose(DEFAULT, null, signal);
    }
    if (!signal.aborted && to.length === 1 && validId(to[0].trim().toUpperCase())) {
      try { await choose(map.field.id, to[0].trim().toUpperCase(), signal); } catch { /* retain valid departure */ }
    }
  }

  function checkOwner(store) {
    if (!store.current()) throw new Error($t('Kayıt başka bir sekmede değişti. Yeniden dene.'));
  }

  async function fromSave(store, request, deadlines) {
    let cause;
    const changed = () => { if (!store.current()) request.abort(); };
    globalThis.window?.addEventListener?.('storage', changed);
    try {
      const save = await selectSavedFields({ selectAirport: choose }, store, {
        deadlines, signal: request.signal, onError: error => { cause = error; },
      });
      checkOwner(store);
      request.signal.throwIfAborted();
      if (!save) throw new Error($t('Kayıtlı uçuşun meydanları yüklenemedi. Kayıtlar korundu.'), { cause });
      return save;
    } finally {
      globalThis.window?.removeEventListener?.('storage', changed);
    }
  }

  async function start(store, request, deadlines) {
    const save = store ? await fromSave(store, request, deadlines) : await fromLink(request.signal);
    request.signal.throwIfAborted();
    return save ? { ...snapshot(), save } : snapshot();
  }

  return async (store, deadlines) => {
    if (store) checkOwner(store);
    if (opening && opening.store === store && active === opening.request) return opening.job;
    if (!store && map.field) return snapshot();
    if (!store && opening) return opening.job.then(snapshot);
    const request = begin(), job = start(store, request, deadlines);
    opening = { store, request, job };
    try { return await job; }
    finally {
      if (opening?.job === job) opening = null;
      if (active === request) active = null;
    }
  };
}

export function loadWorldMap(map, hooks, onChange, loader) {
  return worldMapLoader(map, hooks, onChange, loader)();
}
