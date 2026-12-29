import { applyRunwayUse } from '../../../data/world/runway-use.js';
import { freeGrid } from './free-grid.js';
import { practiceStart } from './approach-clearance.js';
import { regionCatalog } from './region-grid.js';
import { regionalViews } from './region-starts.js';
// Adapt catalog anchors to the existing game, HUD and sim worker contracts.
import { planGate, plannedDeparture, followDeparture, startOptions } from './plan-gate.js';
import { worldGate } from './game-gate.js';
import { routeProjection, startWorldRoute, routeLoad, routeWarning } from './game-route.js';
import { gridRotation } from './game-city.js';
import { airportChart, routeChart } from './game-chart.js';
import { AIRCRAFT } from '../../aircraft/registry.js';
import { loadCode } from '../../core/load-code.js';
import { landingEnds } from '../../flight/assist.js';
import { shared } from '../../ui/shared.js';
import { createWorldAirports, runwaySuitability } from '../world-airports/index.js';
import { RAD, validPoint } from '../world-airports/geo.js';
import { airportById, nearbyFields, precise } from './catalog.js';
import { localFrame } from './geo.js';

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

function starts(field, data, utm, views) {
  const [{ icao, name, elevation, runways }] = data.airports;
  const orbit={ id: 'WORLD-AIR-' + field.id, name: 'Havada · ' + name,
    x: 0, z: 0, heading: 0, altitude: elevation + 1500, airborne: true };
  if (!runways.length) return [orbit];

  const out = [], seen = new Set(), regional = views?.(utm) || [];
  for (const r of runways) for (const e of r.ends) {
    if (e.departure===false || seen.has(e.ident)) continue;
    seen.add(e.ident);
    const heading = e.headingTrue * RAD, inset = Math.min(55, r.length / 2);
    // Keep the published takeoff restrictions, ordering and menu IDs.
    // Reuse the exact local threshold offset only for a matching runway.
    const start = regional.find(s => !s.airborne && s.id === icao + '-' + e.ident) ||
      { heading, x: e.x + Math.sin(heading) * inset, z: e.z - Math.cos(heading) * inset };
    out.push({ id: 'WORLD-' + field.id + '-' + e.ident, name: name + ' · Pist ' + e.ident + ' (' + Math.round(r.length) + ' m)',
      airport: icao, runwayEnd: e.ident, heading: start.heading, x: start.x, z: start.z });
  }
  if(!plannedDeparture(data.airports[0],'a350'))out.push(orbit);
  const gate=worldGate(data.airports[0],utm);
  if (gate) out.push({id:'WORLD-GATE-'+field.id,name:name+' · '+gate.label+' (Parkta başla)',
    airport:icao,gate:true,x:gate.x,z:gate.z,heading:gate.heading});
  const city = new Map([
    ['KJFK', ['New York · Manhattan',40.697,-74.014,19,790]],
    ['LFPG', ['Paris · Eyfel Kulesi',48.841,2.266,67,670]],
    ['LFPO', ['Paris · Eyfel Kulesi',48.841,2.266,67,670]],
    ['EGLL', ['Londra · Thames',51.504,-.143,90,680]],
    ['RJTT', ['Tokyo · Minato',35.645,139.733,36,780]],
    ['OMDB', ['Dubai · Downtown',25.184,55.263,37,1060]],
    ['YSSY', ['Sydney · Liman',-33.867,151.197,54,690]],
    ['LTAI', ['Antalya · Kaleiçi',36.88,30.688,45,680]],
    ['LTAC', ['Ankara · Kızılay',39.922,32.847,52,1780]],
    ['LTBJ', ['İzmir · Körfez',38.42,27.118,60,630]],
    ['LTBS', ['Ölüdeniz · Belcekız',36.541,29.103,45,1020]],
  ]).get(icao);
  if (city) {
    const [label,lat,lon,deg,altitude]=city, [x,north]=utm.fwd(lon,lat);
    out.push({id:'WORLD-CITY-'+field.id, name:'Havada · '+label, airborne:true,
      x,z:-north,heading:deg*RAD-gridRotation(utm,lon,lat),altitude});
  }
  for (const view of regional) if (view.airborne) out.push(view);
  // Use the sim's glide path and eligible ends (the assist skips backup strips at LTFM).
  const [e] = landingEnds(data);
  if (e) {
    const x = e.x - e.dx * 9000, z = e.z - e.dz * 9000;
    out.push({ id: 'WORLD-FINAL-' + field.id, name: 'Havada · ' + name + ' ' + e.ident + ' son yaklaşma',
      heading: e.course, x, z, altitude: e.elevation + Math.hypot(e.aimX - x, e.aimZ - z) * e.gsTan,
      airborne: true, final: true, runwayEnd: e.ident, finalAxis:{dx:e.dx,dz:e.dz,slope:e.gsTan} });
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
  const elevation = Number.isFinite(field.elevationM) ? field.elevationM :
    Number.isFinite(runway?.elevationM) ? runway.elevationM : 0;
  const icao = field.icao || field.id, name = field.name || icao;
  const [x,n]=utm.fwd(lon,lat);
  const airport = { icao, name, lat, lon, elevation, center: {x,z:-n},
    runways: strips.map(r => nativeRunway(r, utm, elevation, icao)) };
  return {airport,field};
}

export function worldAnchor(record,arrival=null,views=null) {
  for(const r of arrival?[record,arrival]:[record]) {
    if (!validPoint(r) || !validId(r.id) || !Array.isArray(r.runways)) throw new Error('Geçersiz meydan');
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
  const spawns=starts(field,{airports:[airport]},utm,views);
  if (arrival) {
    const dest=airportRecord(arrival,utm);
    if (dest.airport.icao===airport.icao || !landingEnds({airports:[dest.airport]}).length) throw new Error('İniş pisti bulunamadı');
    fields.push(dest.field); runways.airports.push(dest.airport);
  }
  const {x,z}=runways.airports.at(-1).center, pad=125000;
  const region={id:'world',name:'Dünya',origin,originUTM:[0,0],local:{
    minX:Math.min(x,0)-pad,maxX:Math.max(x,0)+pad,minZ:Math.min(z,0)-pad,maxZ:Math.max(z,0)+pad}};
  const planned=arrival && new URLSearchParams(globalThis.location?.search).get('groundOps')!=='0';
  const preferred=a=>(a.category==='airliner' && planGate(spawns,airport,a.id,planned)) ||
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
  Object.assign(map, anchor, { chartTowns, module: { utm, activate, startOptions, practiceStart, plannedDeparture, followDeparture, routeLoad, routeWarning, startRoute:startWorldRoute }, title: 'Dünya · Deneysel', routeChart: routeChart(anchor), mapImage: airportChart(field,map.regions,utm,anchor.spawns),
    creditsLine: 'USGS 3DEP · USDA NAIP · NOAA NCEI · DataSF · Overture Maps · EMODnet (CC BY 4.0) · DHMİ · © OpenStreetMap katkıcıları · OpenFreeMap · © OpenMapTiles · Microsoft Global ML Building Footprints (CDLA-Permissive-2.0) · © ESA WorldCover project 2021 · Copernicus Sentinel-2 (2020, 2021) ve DEM · OurAirports · SWISSIMAGE © swisstopo · Paris © IGN BD ORTHO® (27.12.2026 erişimi, Licence Ouverte 2.0) · © Ville de Paris, Les arbres (ODbL 1.0) · Natural Earth (kara, göller ve yerleşimler) · Blue Marble (07.2004), Reto Stöckli, NASA Earth Observatory · Mapzen Terrain Tiles (27.12.2026), kaynaklar https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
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

export async function loadWorldMap(map, hooks, onChange, loader) {
  // The data bootstrap ships only with the staged game. Keep normal builds independent of it.
  const { prepareWorldData } = await loadCode(() => import('./game-data.js').catch(cause => {
    throw new TypeError('Dünya verisi modülü yüklenemedi. ' + cause.message, { cause });
  }));
  await prepareWorldData();
  if(loader?.loadJSON) map.regions=regionCatalog(loader);
  // The selected pair stays independent of streamed overflight fields.
  map.findFields=async point=>{
    const list=await nearbyFields(point,41);
    return map.regions ? Promise.all(list.map(r=>map.regions.align(r))) : list;
  };
  map.projectField=airportRecord;
  // loadMap caches this object. Each completed choice swaps both arrays together.
  const result = { map };
  let selection = 0;
  async function selectAirport(id, to=null, signal) {
    const ticket = ++selection;
    const stale = () => signal?.aborted || ticket !== selection;
    const [field,arrival]=await Promise.all([lookup(id), to ? lookup(to) : null]);
    if(to && !arrival) throw new Error('Varış meydanı bulunamadı');
    if (stale()) return { ...result };
    const pair = map.regions ? await Promise.all([field,arrival].map(map.regions.align)) : [field,arrival];
    if(stale())return {...result};
    const views = await regionalViews(map.regions,pair[0]);
    if(stale())return {...result};
    const anchor = worldAnchor(...pair,views);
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
  const to=new URLSearchParams(globalThis.location?.search).getAll('to');
  if(to.length===1 && map.field.id && validId(to[0].trim().toUpperCase())) {
    try { await selectAirport(map.field.id,to[0].trim().toUpperCase()); } catch { /* retain valid departure */ }
  }
  map.selectAirport = selectAirport;
  return result;
}
