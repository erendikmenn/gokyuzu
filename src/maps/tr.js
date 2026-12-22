// İstanbul, Ankara and İzmir on a continuous game grid. Deliberately keep zone 35
// and the Galata datum throughout: no change of coordinates at the zone boundary.
import { MAP as IST, utm, activate as installIstanbul, register as registerIstanbul } from './ist.js';
import { terrainInset, assetsAt } from './tr-grid.js';
import { findRunwayEnd } from '../nav/route.js';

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
export function startRoute(route, runways, spawn, destination, category, world) {
  const name = String(destination || '').toUpperCase();
  const to = cities.find(c => c.id === name || c.airport === name);
  if (!to || !spawn?.city || spawn.final || to.id === spawn.city) return null;
  const rw = findRunwayEnd(runways, to.airport+' '+(to.arrival || to.runway));
  if (!rw?.landing) return null;
  const rotor = category === 'helicopter';
  const ground = runways.airports.find(a => a.icao === spawn.airport)?.elevation || 0;
  const h = spawn.heading, x = Math.sin(h), z = -Math.cos(h);
  const climb = rotor ? 5200 : 12800;
  const cruise = rotor ? 3100 : category === 'fighter' ? 4900 : 6400;
  const gate = rotor ? 16500 : 42000;
  const gx = rw.x - rw.dx*gate, gz = rw.z - rw.dz*gate;
  let ax = spawn.x + x*climb, az = spawn.z + z*climb;
  route.clear();
  route.setPosition(spawn.x, spawn.z, h);
  const rise = rotor ? 630 : 1250;
  const altitude = Math.max(ground + rise, (spawn.altitude || 0) + rise*.65);
  route.add(ax, az, { alt: altitude });
  // A departure against the travel direction needs room for a turn.
  if ((gx-ax)*x + (gz-az)*z < -.35*Math.hypot(gx-ax, gz-az)) {
    const side = (x*(gz-az)-z*(gx-ax) >= 0 ? 1 : -1)*(rotor ? 3300 : 14000);
    ax -= z*side;
    az += x*side;
    route.add(ax, az, { alt: Math.min(cruise, altitude+rise*.55) });
  }
  const length = Math.hypot(gx-ax, gz-az);
  const dx = (gx-ax)/length, dz = (gz-az)/length;
  const climbOut = Math.min(length*.34, rotor ? 55000 : 102000);
  const descent = Math.min(length*.34, rotor ? 44000 : 119000);
  route.add(ax+dx*climbOut, az+dz*climbOut, { alt: cruise });
  route.add(gx-dx*descent, gz-dz*descent, { alt: cruise });
  route.add(gx, gz, { alt: rw.elevation + (rotor ? 920 : 1740) });
  route.setApproach(rw, category, world && {
    groundAt: (x, z) => world.getGroundHeight(x, z),
    obstacleAt: (x, z) => world.getObstacleHeight(x, z),
    bounds: world.region.local,
  });
  return to;
}

const waypoints = [
  ['Bursa', 29.061, 40.195], ['Bolu', 31.606, 40.735], ['Eskişehir', 30.52, 39.77],
  ['Balıkesir', 27.88, 39.65], ['Manisa', 27.43, 38.61], ['Uşak', 29.4, 38.68],
  ['Kütahya', 29.98, 39.42], ['Sakarya', 30.4, 40.78], ['İzmit', 29.92, 40.77],
  ['Bilecik', 29.98, 40.14], ['Afyonkarahisar', 30.54, 38.76], ['Çanakkale', 26.4, 40.15],
  ['Polatlı', 32.15, 39.58], ['Sivrihisar', 31.53, 39.45], ['Edremit', 27.02, 39.59],
].map(([t, lon, lat]) => ({ t, ...at(lon, lat), k: 'city', min: .0017 }));
const districts = [
  ['Ulus', 32.855, 39.942], ['Kızılay', 32.854, 39.92], ['Çankaya', 32.859, 39.883],
  ['Söğütözü', 32.803, 39.912], ['Keçiören', 32.86, 40.004], ['Etimesgut', 32.65, 39.96],
  ['Esenboğa', 32.99, 40.127], ['Konak', 27.13, 38.419], ['Alsancak', 27.144, 38.438],
  ['Karşıyaka', 27.117, 38.459], ['Bayraklı', 27.173, 38.459], ['Bornova', 27.22, 38.465],
  ['Balçova', 27.05, 38.394], ['Gaziemir', 27.135, 38.324], ['Buca', 27.17, 38.386],
  ['Menderes', 27.132, 38.253], ['Gümüldür', 27.01857, 38.07529], ['Özdere', 27.12549, 38.01410],
].map(([t, lon, lat]) => ({ t, ...at(lon, lat), k: 'city', min: .009 }));
const labels = [
  ...cities.map(c => ({ t: c.name, x: c.x, z: c.z, k: 'hub' })),
  ...waypoints, ...districts,
  { t: 'Özdere Orta (Ortaköy)', ...at(27.05558, 38.04991), k: 'city', min: .017 },
  { t: 'Çukuraltı', ...at(27.09660, 38.02049), k: 'city', min: .018 },
  { t: 'Kalemlik', ...at(27.0784, 38.0191), k: 'city', min: .037 },
  { t: 'Ahmetbeyli', ...at(27.1862, 38.02269), k: 'city', min: .018 },
  ...IST.labels.map(l => ({ ...l, menu: false, min: l.min || .006 })),
  { t: 'Marmara Denizi', ...at(28.18, 40.66), k: 'water', min: .0009 },
  { t: 'Karadeniz', ...at(30.6, 41.56), k: 'water' },
  { t: 'İzmir Körfezi', ...at(26.98, 38.43), k: 'water', min: .003 },
  { t: 'Ege Denizi', ...at(26.1, 39.1), k: 'water', min: .0012 },
  { t: 'İznik Gölü', ...at(29.55, 40.43), k: 'water', min: .003 },
  { t: 'Tuz Gölü', ...at(33.39, 38.77), k: 'water', min: .0015 },
];

function drawPlaces(ctx, X, Y, label, zoom, big = false) {
  for (const l of labels) {
    if (l.min && .012*zoom < l.min) continue;
    const hub = l.k === 'hub', water = l.k === 'water';
    label(l.t, X(l.x), Y(l.z), hub ? '#fafcff' : water ? '#90bdd9' : '#c3cedd',
      (water ? 'italic 600 ' : '700 ') + (hub ? big ? 14 : 10 : big ? 11 : 9) + 'px system-ui, sans-serif');
  }
}

function regionName(x, z, water) {
  if (assetsAt(x, z)) return IST.regionName(x, z, water);
  if (water) {
    if (z < -18000) return 'Karadeniz üzeri';
    if (z < 76000 && x < 12000) return 'Marmara Denizi üzeri';
    if (Math.hypot(x+157000, z-290000) < 28500) return 'İzmir Körfezi üzeri';
    // The coast bends southeast from Gümüldür. The bays off Özdere
    // extend east of the former limit, south of the inland reservoirs.
    if (x < -168000 || (x < -145000 && z > 329000)) return 'Ege Denizi üzeri';
    return 'Göl üzeri';
  }
  let dist = Infinity, name;
  for (const l of labels) {
    if (l.k === 'water') continue;
    const d = (l.x-x)**2 + (l.z-z)**2;
    if (d < dist) { dist = d; name = l.t; }
  }
  if (dist < 23000**2) return name + ' üzeri';
  return x > 145000 ? 'İç Anadolu' : z > 128000 ? 'Ege' : 'Marmara';
}

const oldAirfields = 'assets/ist/airports/';
const dem = IST.credits.find(([title]) => title === 'Yükseklik verisi')[1];
export const MAP = {
  ...IST, drawPlaces, regionName, labels, cities, terrainInset, assetsAt,
  mapImage: 'tr-map', declination: 6.3,
  airportStreamRadius: 45000,
  landmarkStreamRadius: 36000,
  nightAtlas: true,
  airportBases: { ltfm: oldAirfields, ltfj: oldAirfields, ltba: oldAirfields },
  defaultSpawns: { f16: 'TR-AIR-ANK', f22: 'TR-AIR-IZM', nf5: 'TR-AIR-IZM', kaan: 'TR-AIR-ANK', f35: 'TR-AIR-IZM', f4: 'TR-AIR-ANK',
    a320neo: 'TR-LTAC-03R', b737: 'TR-LTBJ-34R', uh60: 'TR-AIR-IST' },
  shareTitle: 'Gökyüzü · İstanbul, Ankara ve İzmir',
  creditsLine: '© OpenStreetMap katkıcıları · ESA WorldCover 2021 · Copernicus Sentinel ve DEM · Overture Maps · EMODnet',
  credits: [...IST.credits,
    ['Bölgesel görüntüler', 'ESA WorldCover 2021 RGBNIR, CC BY 4.0 · Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium'],
    ['Bölgesel yükseklik', dem.replace('GLO-30', 'GLO-90').replace('WorldDEM-30', 'WorldDEM-90')],
    ['Havalimanları', 'OpenStreetMap, OurAirports ve DHMİ · Yalnızca oyun içi kullanım'],
    ['Çiğli', 'Oyun için tasarlanmış kurgusal yerleşim ve pist'],
  ],
  horizonGLSL: 'hzOcean = max(smoothstep(-130000.0, -225000.0, p.x), smoothstep(-68000.0, -90000.0, p.y));',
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
