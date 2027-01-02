// Map registry (CONTRACTS-IST.md §6 Engine): the maps the engine flies. A map = region frame (data/<id>/region.json),
// asset base (assets/<id>/), data base (data/<id>/: runways.json, landmarks.json, …), start points, world features and
// its UI / mission data. San Francisco stays on its original code paths (spawns: src/app/spawns.js, UI data:
// src/ui/data.js); every other map is its own lazily loaded module (src/maps/<id>.js: start points, place names, tips,
// minimap, avionics data), so the San Francisco entry chunk only carries this table.
//
//   pickMap(params)                  → map id for this page (?map, the mission / spawn of a deep link, a resumed flight,
//                                      else the menu's remembered choice)
//   await loadMap(id, loader, cruiseStore?) → { map, runways, spawns } (also the selected save on a World resume)
//   useMap(id)                       → the map the world is built for (geo frame, the map module's UI data)
//   activeMap()                      → its registry entry
import { loadCode } from '../core/load-code.js';
import { lookupUntil, resumeWindow } from '../flight/long-haul-airports.js';
import { setGeoRegion } from '../geo.js';
import { buildSpawns } from '../app/spawns.js';
import { $t } from '../i18n/index.js';

// Only the staged game registers World. A query string cannot enable it.
const stageGame = globalThis.irtifaStageGame === true;

const STORE = 'gokyuzu.map';
export const MAPS = {
  sf: { id: 'sf', name: 'San Francisco', title: $t('San Francisco Körfezi'), assets: 'assets/sf/', data: 'data/sf/', fogBank: true },
  // (module: src/maps/ist.js; its MAP fields are merged in by loadMap: attribution, default spawns, …)
  ist: { id: 'ist', name: $t('İstanbul'), title: $t('İstanbul'), assets: 'assets/ist/', data: 'data/ist/', load: () => loadCode(() => import('./ist.js')) },
  tr: { id: 'tr', includesIstanbul: true, name: $t('Türkiye'), title: $t('Türkiye ve Kuzey Kıbrıs'), assets: 'assets/tr/', data: 'data/tr/', load: () => loadCode(() => import('./tr.js')) },
};
if (stageGame) MAPS.world = {
  id: 'world', name: $t('Dünya'), title: $t('Dünya'), assets: 'assets/world/', data: 'data/world/',
  load: () => loadCode(() => import('./world/game-map.js')),
  credits: [
    [$t('Harita'), $t('© OpenStreetMap katkıcıları (ODbL 1.0)'), 'https://www.openstreetmap.org/copyright'],
    [$t('Yollar ve kentler'), 'OpenFreeMap · © OpenMapTiles', 'https://openfreemap.org/'],
    [$t('Yerleşim adları'), 'Natural Earth · Populated Places 1:10m', 'https://www.naturalearthdata.com/'],
    [$t('Bina sınırları'), 'Overture Maps Foundation · OpenStreetMap', 'https://overturemaps.org/'],
    [$t('Ek bina sınırları'), 'Microsoft Global ML Building Footprints', 'https://github.com/microsoft/GlobalMLBuildingFootprints'],
    [$t('Ek bina sınırları'), 'Google Open Buildings · CC BY 4.0', 'https://sites.research.google/gr/open-buildings/'],
    [$t('Duvar ve çatı dokuları'), 'Poly Haven · Clay Roof Tiles 02 (Amal Kumar), Yellow Plaster, Grey Roof 01 (Rob Tuytel) · CC0 1.0', 'https://polyhaven.com/license'],
    [$t('Veri lisansı'), 'Community Data License Agreement – Permissive 2.0', '/js/dunya-2712-v1/CDLA-Permissive-2.0.txt'],
    [$t('Uydu görüntüleri'), 'ESA WorldCover · Contains modified Copernicus Sentinel data (2020, 2021) · CC BY 4.0', 'https://registry.opendata.aws/esa-worldcover-vito-composites/'],
    [$t('Kar ve buz örtüsü'), '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium · CC BY 4.0', 'https://esa-worldcover.org/en/data-access'],
    [$t('İstanbul'), 'Contains modified Copernicus Sentinel data 2026'],
    [$t('Arazi'), $t('Copernicus DEM GLO-30 ve GLO-90 · DLR e.V. ve Airbus Defence and Space · Avrupa Birliği ve ESA'), 'https://doi.org/10.5270/ESA-c5d3d65'],
    [$t('ABD'), 'USGS 3DEP · USDA NAIP · NOAA NCEI · DataSF', 'https://www.usgs.gov/3d-elevation-program'],
    [$t('Meydanlar'), $t('DHMİ · OurAirports · © OpenStreetMap katkıcıları'), 'https://ourairports.com/data/'],
    [$t('İsviçre'), 'SWISSIMAGE © swisstopo', 'https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10'],
    ['Paris', $t('© IGN BD ORTHO® (27.12.2026, Licence Ouverte 2.0) · © Ville de Paris, Les arbres (ODbL 1.0)')],
    [$t('Kıyılar ve deniz'), $t('Natural Earth · EMODnet Bathymetry Consortium (2024), yeniden örneklenmiş DTM 2024 (CC BY 4.0)'), 'https://doi.org/10.12770/cf51df64-56f9-4a99-b1aa-36b8d7b743a1'],
    [$t('Yeryüzü'), $t('Blue Marble (Temmuz 2004), Reto Stöckli, NASA Earth Observatory')],
    [$t('Yükseklik', 'elevation'), $t('Mapzen Terrain Tiles (27.12.2026) ve veri kaynakları'), 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'],
  ],
};
// The regional mission catalogue remains available under Istanbul.
export function mapTabs(list) {
  if (!list.some(m => m.id === 'world')) return list;
  return ['world', 'sf', 'ist'].map(id => list.find(m => m.id === id)).filter(Boolean);
}

let active = MAPS.sf;
/** A map id of MAPS (own keys only: "constructor", "__proto__" … from a link or storage are not maps). */
export const isMapId = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(MAPS, id);
export const activeMap = () => active;
/** The engine's shared tables a map module may extend or replace (filled by src/app/main.js: BRIDGES, AIRPORTS, TIPS, …). */
export const mapHooks = {};

/** A missing optional file (404; S3 answers 403 for a key that does not exist). */
export const isMissing = (e) => !!e && (e.status === 404 || e.status === 403);

/** TR- distinguishes a regional start from an İstanbul-only runway with the same ICAO code. */
export const mapOfId = (id) => (stageGame && /^world-/i.test(id || '') ? 'world' :
  /^tr-/i.test(id || '') ? 'tr' : /^(LT[A-Z]{2}-|IST-|ist-)/.test(id || '') ? 'ist' : 'sf');

export function pickMap(params, resume = null) {
  const q = params.get('map');
  if (isMapId(q)) return q;
  if (params.get('mission')) return mapOfId(params.get('mission'));
  if (resume && resume.aircraft) return isMapId(resume.map) ? resume.map : 'sf';
  if (stageGame && params.has('from')) return 'world';
  if (params.get('aircraft')) return mapOfId(params.get('spawn'));
  return storedMap();
}
export function storedMap() {
  try { const v = localStorage.getItem(STORE); if (isMapId(v)) return v; } catch { /* private mode */ }
  return 'sf';
}
export function rememberMap(id) { try { localStorage.setItem(STORE, id); } catch { /* private mode */ } }

const loaded = {};

async function openWorld(ready, store) {
  if (!store) return (await ready)();
  // Count a cold module load against the same budget as its lookups.
  const deadlines = resumeWindow(store.backup);
  let cause;
  const open = await lookupUntil(deadlines.end, () => ready, { onError: error => { cause = error; } });
  if (!open) {
    if (loaded.world === ready) loaded.world = null;
    throw new Error($t('Dünya haritası yüklenemedi. Kayıtlar korundu.'), { cause });
  }
  return open(store, deadlines);
}

/** Runways, spawns and the map module (other maps); every file but region.json may be missing while a map is built. */
export function loadMap(id, loader, cruiseStore = null) {
  if (!isMapId(id)) id = 'sf';
  if (!loaded[id]) {
    const map = MAPS[id];
    loaded[id] = (async () => {
      if (!map.load) {
        const runways = await loader.loadJSON('data/sf/runways.json');
        map.runways = runways;   // the active map also supplies the HUD, audio alerts and avionics
        return { map, runways, spawns: null };
      }
      if (id === 'world') {
        const mod = await map.load();
        // Cache the selector, not a URL request or a particular tab's save.
        return mod.worldMapLoader(map, mapHooks, () => { if (active === map) useMap(id); }, loader);
      }
      const [mod, region, runways] = await Promise.all([map.load(), loader.loadJSON(map.data + 'region.json'),
        loader.loadJSON(map.data + 'runways.json').catch((e) => { if (isMissing(e)) return { airports: [] }; throw e; })]);
      if (runways.magneticDeclination == null) runways.magneticDeclination = mod.MAP.declination;
      // (not enumerable: the sim worker gets a structured clone of this object)
      if (mod.MAP.variationAt) Object.defineProperty(runways, 'variationAt', { value: mod.MAP.variationAt });
      mod.register(mapHooks, runways);
      Object.assign(map, mod.MAP, { region, runways, module: mod, spawns: mod.buildSpawns(runways) });
      return { map, runways, spawns: map.spawns };
    })();
    const job = loaded[id];
    job.catch(() => { if (loaded[id] === job) loaded[id] = null; });
  }
  if (id === 'world') return openWorld(loaded[id], cruiseStore);
  return loaded[id].then((d) => ({ ...d, spawns: d.spawns || buildSpawns(d.runways) }));
}

/** The map the flight happens on (after loadMap): geo frame, the map module's UI data. Once per page. */
export function useMap(id) {
  active = isMapId(id) ? MAPS[id] : MAPS.sf;
  if (active.module) { setGeoRegion(active.region, active.module.utm); active.module.activate(mapHooks); }
  return active;
}
