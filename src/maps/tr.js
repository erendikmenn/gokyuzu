// The whole country and Northern Cyprus on a continuous game grid. Deliberately keep zone 35
// and the Galata datum throughout: no change of coordinates at the zone boundary.
import { MAP as IST, utm, activate as installIstanbul, register as registerIstanbul } from './ist.js';
import { terrainInset, assetsAt, gridVariation, groundDistance } from './tr-grid.js';
import { places, overName, drawLabels } from './tr-names.js';
import { planFlight } from './tr-route.js';
import { airportNames, closeEnds, listFields, startsOf, REGIONS, RUNWAY_NEED } from './tr-fields.js';
import { $t } from '../i18n/index.js';

export { utm };
const radians = deg => deg * Math.PI / 180;
const [east, north] = utm.fwd(28.974167, 41.025556);
function at(lon, lat) {
  const [e, n] = utm.fwd(lon, lat);
  return { x: Math.round(e-east), z: Math.round(north-n) };
}

// The three cities the map began with. buildSpawns completes the list with every other airfield of the table (minor: true:
// no name of its own on small maps); an entry is what the menu offers as departure and as destination.
const HUBS = [
  { id: 'IST', name: $t('İstanbul'), airport: 'LTFM', runway: '35L', ...at(28.974, 41.026) },
  { id: 'ANK', name: 'Ankara', airport: 'LTAC', runway: '03R', ...at(32.853, 39.921) },
  { id: 'IZM', name: $t('İzmir'), airport: 'LTBJ', runway: '34R', arrival: '16L', ...at(27.132, 38.423) },
];
export const cities = [...HUBS];
const tours = [
  { city: 'IST', title: $t('İstanbul Boğazı'), x: 1320, z: 640, heading: radians(52), altitude: 410 },
  { city: 'ANK', title: $t('Anıtkabir ve Ankara'), ...at(32.814, 39.907), heading: radians(39), altitude: 1430 },
  { city: 'IZM', title: $t('İzmir Körfezi ve Konak'), ...at(27.101, 38.429), heading: radians(114), altitude: 410 },
].map(({ title, ...s }) => ({ ...s, id: 'TR-AIR-'+s.city, name: $t('Havada · ')+title, airborne: true }));

export function buildSpawns(runways) {
  if (!runways?.airports?.length) return tours.slice();
  closeEnds(runways);
  const fields = listFields(runways, HUBS);
  cities.splice(0, cities.length, ...fields);
  return fields.flatMap(f => {
    const starts = startsOf(f, runways), n = starts.findIndex(s => s.airborne);
    starts.splice(n < 0 ? starts.length : n, 0, ...tours.filter(t => t.city === f.id));
    return starts;
  });
}

/**
 * The way from a start point to any airfield of the map (a city's id stands for its airport) as the autopilot's route.
 * The ground around the destination is not loaded yet: the route is planned at once from the coarse ground, and again
 * when the heights before the runway have arrived, unless the player has touched it.
 */
export function startRoute(route, runways, spawn, destination, category, world) {
  const name = String(destination || '').toUpperCase(), city = cities.find(c => c.id === name || c.airport === name);
  const field = runways.airports.find(a => a.icao === (city?.airport || name));
  const terrain = world?.terrain, tree = terrain?.tree;
  if (!field || !tree || !spawn || spawn.final || field.icao === spawn.airport || city && city.id === spawn.city) return null;
  const env = { groundAt: (x, z) => world.getGroundHeight(x, z), obstacleAt: (x, z) => world.getObstacleHeight(x, z), bounds: world.region.local };
  const ground = runways.airports.find(a => a.icao === spawn.airport)?.elevation || 0;
  const plan = () => planFlight({ tree, runways, start: spawn, to: { airport: field.icao, ...(city && !city.minor && { arrival: city.arrival || city.runway }) }, category, ground, env });
  const fly = (p) => {
    route.clear();
    route.setPosition(spawn.x, spawn.z, spawn.heading);
    for (const w of p.points) route.add(w.x, w.z, { alt: w.alt });
    // An airliner climbs at 250 kt first, as the plan expects (tr-route.js): with the leg's own speed the autopilot flew level and low until it was
    // fast enough, and out of Ağrı the A320 met the hills.
    if (category === 'airliner' && !spawn.airborne) for (const w of route.user.slice(0, 2)) route.setSpeed(w.id, { ias: 250 * 1852 / 3600 });
    route.setApproach(p.runway, category, env);
  };
  const first = plan();
  if (!first) return null;
  fly(first);
  const mark = () => route.active + ':' + route.waypoints.map(w => Math.round(w.x) + ',' + Math.round(w.z) + ',' + Math.round(w.alt || 0)).join(';');
  const was = mark(), { x, z } = field.center || first.runway, R = 34000;
  terrain.pinHeights?.([{ x0: x - R, x1: x + R, z0: z - R, z1: z + R }], 8).then(() => { const p = mark() === was && plan(); if (p) fly(p); }).catch(() => {});
  return { id: city?.id || field.icao, airport: field.icao, name: city?.name || field.name };
}

const districts = [
  ['Ulus', 32.855, 39.942], ['Kızılay', 32.854, 39.92], ['Çankaya', 32.859, 39.883],
  ['Söğütözü', 32.803, 39.912], ['Keçiören', 32.86, 40.004], ['Etimesgut', 32.65, 39.96],
  ['Esenboğa', 32.99, 40.127], ['Konak', 27.13, 38.419], ['Alsancak', 27.144, 38.438],
  ['Karşıyaka', 27.117, 38.459], ['Bayraklı', 27.173, 38.459], ['Bornova', 27.22, 38.465],
  ['Balçova', 27.05, 38.394], ['Gaziemir', 27.135, 38.324], ['Buca', 27.17, 38.386],
  ['Menderes', 27.132, 38.253], ['Gümüldür', 27.01857, 38.07529], ['Özdere', 27.12549, 38.01410],
].map(([t, lon, lat]) => ({ t, ...at(lon, lat), k: 'city', min: .009 }));
const towns = new Set(places.map(l => l.t));
const local = l => ({ ...l, reach: 4500 });
const labels = [
  ...districts.map(local),
  local({ t: 'Özdere Orta (Ortaköy)', ...at(27.05558, 38.04991), k: 'city', min: .017 }),
  local({ t: 'Çukuraltı', ...at(27.09660, 38.02049), k: 'city', min: .018 }),
  local({ t: 'Kalemlik', ...at(27.0784, 38.0191), k: 'city', min: .037 }),
  local({ t: 'Ahmetbeyli', ...at(27.1862, 38.02269), k: 'city', min: .018 }),
  ...IST.labels.filter(l => !towns.has(l.t)).map(l => ({ ...l, menu: false, min: l.min || .006 })),
  ...places,
];

function drawPlaces(ctx, X, Y, label, zoom, big = false) { drawLabels(labels, X, Y, label, zoom, big); }

const regionName = (x, z, water) => (assetsAt(x, z) ? IST.regionName : overName)(x, z, water, labels);

const oldAirfields = 'assets/ist/airports/';
const dem = IST.credits.find(([title]) => title === $t('Yükseklik verisi'))[1];
export const MAP = {
  ...IST, drawPlaces, regionName, labels, cities, regions: REGIONS, runwayNeed: RUNWAY_NEED, terrainInset, assetsAt,
  mapImage: 'tr-map', declination: 4.8, variationAt: gridVariation, distance: groundDistance,
  airportStreamRadius: 45000,
  landmarkStreamRadius: 36000,
  nightAtlas: true,
  airportBases: { ltfm: oldAirfields, ltfj: oldAirfields, ltba: oldAirfields },
  defaultSpawns: { f16: 'TR-AIR-ANK', f22: 'TR-AIR-IZM', nf5: 'TR-AIR-IZM', kaan: 'TR-AIR-ANK', f35: 'TR-AIR-IZM', f4: 'TR-AIR-ANK',
    a320neo: 'TR-LTAC-03R', b737: 'TR-LTBJ-34R', uh60: 'TR-AIR-IST' },
  shareTitle: $t('İrtifa · Türkiye ve Kuzey Kıbrıs'),
  creditsLine: $t('© OpenStreetMap katkıcıları (ODbL) · ESA WorldCover 2021 · Copernicus Sentinel ve DEM · Overture Maps · EMODnet (CC BY 4.0) · SRTM (NASA/USGS)'),
  credits: [...IST.credits,
    [$t('Ülke görüntüleri'), 'ESA WorldCover 2021 RGBNIR, CC BY 4.0 · Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium'],
    [$t('Ülke yükseklikleri'), $t`${dem} · GLO-90: “produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved” · Ermenistan sınırında SRTM (NASA/USGS, kamu malı)`],
    [$t('Kıyı ve sınırlar'), $t('© OpenStreetMap katkıcıları (ODbL), osmdata.openstreetmap.de · Komşu ülke adları: Natural Earth (kamu malı)')],
    [$t('Kuzey Kıbrıs meydanları'), $t('KKTC AIP’sinde yayımlanan bilgiler ve © OpenStreetMap katkıcıları (ODbL)')],
    [$t('Pusula sapması'), $t('World Magnetic Model 2025 (NOAA/BGS, kamu malı)')],
    [$t('Havalimanları'), $t('OpenStreetMap, OurAirports ve DHMİ · Yalnızca oyun içi kullanım')],
    [$t('Askerî meydanlar'), $t('Pistler ve taksi yolları açık haritalardan ve yayımlanmış AIP’den · Binalar, sığınaklar ve donanım genel, yerleri serbest: gerçek bir üssü göstermez')],
  ],
  // past the edges of the tree: the Black Sea between the Bulgarian coast and the Caucasus, the Aegean west of Thrace
  horizonGLSL: 'hzOcean = max(smoothstep(-20000.0, 20000.0, p.x) * smoothstep(1000000.0, 900000.0, p.x) * smoothstep(-300000.0, -336000.0, p.y) * smoothstep(-620000.0, -560000.0, p.y), smoothstep(-305000.0, -325000.0, p.x) * smoothstep(-5000.0, 5000.0, p.y));',
};

export function register(hooks, runways) {
  registerIstanbul(hooks);
  const own = {
    LTAC: { code: 'ESB', name: $t('Ankara Esenboğa Havalimanı'), short: 'Esenboğa' },
    LTBJ: { code: 'ADB', name: $t('İzmir Adnan Menderes Havalimanı'), short: 'Adnan Menderes' },
  };
  for (const f of listFields(runways, HUBS)) {
    const icao = f.icao;
    if (!hooks.AIRPORTS[icao]) hooks.AIRPORTS[icao] = own[icao] || airportNames(runways.airports.find(a => a.icao === icao));
    if (!hooks.AIRPORT_ORDER.includes(icao)) hooks.AIRPORT_ORDER.push(icao);
  }
}

export function activate(hooks) {
  installIstanbul({ ...hooks, setNavData(nav) {
    nav.landmarks.push(
      { id: 'ANIT', name: 'ANITKABIR', ...at(32.838, 39.9256) },
      { id: 'ATAK', name: 'ATAKULE', ...at(32.856, 39.886) },
      { id: 'KONK', name: 'KONAK', ...at(27.129, 38.419) },
      { id: 'FOLK', name: 'BAYRAKLI', ...at(27.177, 38.454) },
    );
    nav.steerpoints.push({ n: 7, name: 'ESENBOGA', x: 345254, z: 84680, elev: 963 },
      { n: 8, name: 'ADNAN MENDERES', x: -152336, z: 305223, elev: 125 });
    nav.traffic.push(
      { id: 'ANK41', cx: 339000, cz: 92000, r: 8600, v: 119, alt: 2700, ph: .8, dir: 1, kind: 'airliner' },
      { id: 'IZM35', cx: -159000, cz: 296500, r: 6200, v: 102, alt: 1750, ph: 2.3, dir: -1, kind: 'airliner' },
    );
    hooks.setNavData(nav);
  } });
  const tip = $t('Türkiye haritasında Edirne’den Iğdır’a, Trabzon’dan Kuzey Kıbrıs’a tek uçuşta gidebilirsin. Varışı menüden seç.');
  hooks.TIPS.push(tip);
  hooks.TOUCH_TIPS.push(tip);
}
