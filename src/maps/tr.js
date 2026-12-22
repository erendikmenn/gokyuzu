// İstanbul, Ankara and İzmir on a continuous game grid. Deliberately keep zone 35
// and the Galata datum throughout: no change of coordinates at the zone boundary.
import { MAP as IST, utm, activate as installIstanbul, register as registerIstanbul } from './ist.js';
import { terrainInset, assetsAt, gridVariation } from './tr-grid.js';
import { places, overName, drawLabels } from './tr-names.js';
import { planFlight } from './tr-route.js';

export { utm };
const radians = deg => deg * Math.PI / 180;
const [east, north] = utm.fwd(28.974167, 41.025556);
function at(lon, lat) {
  const [e, n] = utm.fwd(lon, lat);
  return { x: Math.round(e-east), z: Math.round(north-n) };
}

export const cities = [
  { id: 'IST', name: 'İstanbul', airport: 'LTFM', runway: '35L', ...at(28.974, 41.026) },
  { id: 'ANK', name: 'Ankara', airport: 'LTAC', runway: '03R', ...at(32.853, 39.921) },
  { id: 'IZM', name: 'İzmir', airport: 'LTBJ', runway: '34R', arrival: '16L', ...at(27.132, 38.423) },
];

const fields = [
  ['IST', 'LTFM', 'İstanbul Havalimanı', ['35L', '34L', '17R']],
  ['IST', 'LTFJ', 'Sabiha Gökçen', ['06L', '24R']],
  ['IST', 'LTBA', 'Atatürk', ['05']],
  ['ANK', 'LTAC', 'Ankara Esenboğa', ['03R', '21L', '03C', '21C', '03L', '21R']],
  ['IZM', 'LTBJ', 'İzmir Adnan Menderes', ['34R', '16L', '34L', '16R']],
  ['IZM', 'LTBL', 'Çiğli · 2. Ana Jet Üssü', ['09', '27']],
];
const tours = [
  { city: 'IST', title: 'İstanbul Boğazı', x: 1320, z: 640, heading: radians(52), altitude: 410 },
  { city: 'ANK', title: 'Anıtkabir ve Ankara', ...at(32.814, 39.907), heading: radians(39), altitude: 1430 },
  { city: 'IZM', title: 'İzmir Körfezi ve Konak', ...at(27.101, 38.429), heading: radians(114), altitude: 410 },
];

export function buildSpawns(runways) {
  const starts = [];
  for (const [city, icao, name, choices] of fields) {
    const apt = runways?.airports?.find(a => a.icao === icao);
    const ends = apt?.runways.flatMap(rw => rw.ends) || [];
    for (const ident of choices) {
      const e = ends.find(p => p.ident === ident);
      if (!e) continue;
      const heading = radians(e.headingTrue);
      starts.push({ id: 'TR-'+icao+'-'+ident, city, name: name+' · Pist '+ident, airport: icao,
        x: e.x+Math.sin(heading)*55, z: e.z-Math.cos(heading)*55, heading });
    }
  }
  for (const { title, ...s } of tours) {
    starts.push({ ...s, id: 'TR-AIR-'+s.city, name: 'Havada · '+title, airborne: true });
  }
  for (const city of cities) {
    const f = runways?.airports?.find(a => a.icao === city.airport);
    const e = f?.runways.flatMap(r => r.ends).find(a => a.ident === city.runway);
    if (!e) continue;
    const heading = radians(e.headingTrue);
    const d = 9000;
    const offset = d - Math.max(0, e.displaced || 0);
    starts.push({ id: 'TR-FINAL-'+city.id, city: city.id, name: 'Havada · '+city.name+' '+e.ident+' son yaklaşma',
      heading, x: e.x-Math.sin(heading)*offset, z: e.z+Math.cos(heading)*offset,
      altitude: Math.round((e.elevation ?? f.elevation) + (d+300)*Math.tan(radians(e.glideslope || 3))),
      airborne: true, final: true });
  }
  return starts;
}

/** Set up a normal, editable game route. Flight controls stay with the player.
 * Keep the first leg on the departure heading. Join the arrival centreline
 * early and hand the rest to the same approach builder as the navigation map. */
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
  const plan = () => planFlight({ tree, runways, start: spawn, to: { airport: field.icao, arrival: city?.arrival || city?.runway }, category, ground, env });
  const fly = (p) => {
    route.clear();
    route.setPosition(spawn.x, spawn.z, spawn.heading);
    for (const w of p.points) route.add(w.x, w.z, { alt: w.alt });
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
const dem = IST.credits.find(([title]) => title === 'Yükseklik verisi')[1];
export const MAP = {
  ...IST, drawPlaces, regionName, labels, cities, terrainInset, assetsAt,
  mapImage: 'tr-map', declination: 4.8, variationAt: gridVariation,
  airportStreamRadius: 45000,
  landmarkStreamRadius: 36000,
  nightAtlas: true,
  airportBases: { ltfm: oldAirfields, ltfj: oldAirfields, ltba: oldAirfields },
  defaultSpawns: { f16: 'TR-AIR-ANK', f22: 'TR-AIR-IZM', nf5: 'TR-AIR-IZM', kaan: 'TR-AIR-ANK', f35: 'TR-AIR-IZM',
    a320neo: 'TR-LTAC-03R', b737: 'TR-LTBJ-34R', uh60: 'TR-AIR-IST' },
  shareTitle: 'Gökyüzü · İstanbul, Ankara ve İzmir',
  creditsLine: '© OpenStreetMap katkıcıları · ESA WorldCover 2021 · Copernicus Sentinel ve DEM · Overture Maps · EMODnet',
  credits: [...IST.credits,
    ['Bölgesel görüntüler', 'ESA WorldCover 2021 RGBNIR, CC BY 4.0 · Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium'],
    ['Bölgesel yükseklik', dem.replace('GLO-30', 'GLO-90').replace('WorldDEM-30', 'WorldDEM-90')],
    ['Havalimanları', 'OpenStreetMap, OurAirports ve DHMİ · Yalnızca oyun içi kullanım'],
    ['Çiğli', 'Oyun için tasarlanmış kurgusal yerleşim ve pist'],
  ],
  // past the edges of the tree: the Black Sea between the Bulgarian coast and the Caucasus, the Ionian side of Greece
  horizonGLSL: 'hzOcean = max(smoothstep(-20000.0, 20000.0, p.x) * smoothstep(1000000.0, 900000.0, p.x) * smoothstep(-300000.0, -336000.0, p.y) * smoothstep(-620000.0, -560000.0, p.y), smoothstep(-325000.0, -345000.0, p.x) * smoothstep(100000.0, 160000.0, p.y));',
};

export function register(hooks) {
  registerIstanbul(hooks);
  Object.assign(hooks.AIRPORTS, {
    LTAC: { code: 'ESB', name: 'Ankara Esenboğa Havalimanı', short: 'Esenboğa' },
    LTBJ: { code: 'ADB', name: 'İzmir Adnan Menderes Havalimanı', short: 'Adnan Menderes' },
    LTBL: { code: 'ÇĞL', name: 'Çiğli · 2. Ana Jet Üssü', short: 'Çiğli' },
  });
  for (const id of ['LTAC', 'LTBJ', 'LTBL']) if (!hooks.AIRPORT_ORDER.includes(id)) hooks.AIRPORT_ORDER.push(id);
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
  const tip = 'Türkiye haritasında İstanbul, Ankara ve İzmir arasında aynı uçuşta seyahat edebilirsin.';
  hooks.TIPS.push(tip);
  hooks.TOUCH_TIPS.push(tip);
}
