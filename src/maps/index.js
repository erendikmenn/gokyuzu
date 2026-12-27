// Map registry (CONTRACTS-IST.md §6 Engine): the maps the engine flies. A map = region frame (data/<id>/region.json),
// asset base (assets/<id>/), data base (data/<id>/: runways.json, landmarks.json, …), start points, world features and
// its UI / mission data. San Francisco stays on its original code paths (spawns: src/app/spawns.js, UI data:
// src/ui/data.js); every other map is its own lazily loaded module (src/maps/<id>.js: start points, place names, tips,
// minimap, avionics data), so the San Francisco entry chunk only carries this table.
//
//   pickMap(params)                  → map id for this page (?map, the mission / spawn of a deep link, a resumed flight,
//                                      else the menu's remembered choice)
//   await loadMap(id, loader)        → { map, runways, spawns } (cached; missing optional files → empty lists)
//   useMap(id)                       → the map the world is built for (geo frame, the map module's UI data)
//   activeMap()                      → its registry entry
import { loadCode } from '../core/load-code.js';
import { setGeoRegion } from '../geo.js';
import { buildSpawns } from '../app/spawns.js';

// The standalone loopback preview stays separate from the opt-in game build.
const stageGame = globalThis.irtifaStageGame === true;
export function worldPreview({ hostname, search }) {
  if (hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '[::1]') return false;
  const q = new URLSearchParams(search);
  return q.get('map') === 'world' && q.get('experimental') === '1';
}
if (!stageGame && typeof window !== 'undefined' && (window.location?.pathname === '/' || window.location?.pathname === '/index.html') &&
    worldPreview(window.location)) window.location.replace('/src/maps/world/' + window.location.search);

const STORE = 'gokyuzu.map';
export const MAPS = {
  sf: { id: 'sf', name: 'San Francisco', title: 'San Francisco Körfezi', assets: 'assets/sf/', data: 'data/sf/', fogBank: true },
  // (module: src/maps/ist.js; its MAP fields are merged in by loadMap: attribution, default spawns, …)
  ist: { id: 'ist', name: 'İstanbul', title: 'İstanbul', assets: 'assets/ist/', data: 'data/ist/', load: () => loadCode(() => import('./ist.js')) },
  tr: { id: 'tr', name: 'Türkiye', title: 'Türkiye ve Kuzey Kıbrıs', assets: 'assets/tr/', data: 'data/tr/', load: () => loadCode(() => import('./tr.js')) },
};
if (stageGame) MAPS.world = {
  id: 'world', name: 'Dünya', title: 'Dünya', assets: 'assets/world/', data: 'data/world/',
  load: () => loadCode(() => import('./world/game-map.js')),
};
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
  if (stageGame && (params.has('from') || !params.has('spawn') && params.has('aircraft'))) return 'world';
  if (params.get('aircraft')) return mapOfId(params.get('spawn'));
  return storedMap();
}
export function storedMap() {
  try { const v = localStorage.getItem(STORE); if (isMapId(v)) return v; } catch { /* private mode */ }
  return stageGame ? 'world' : 'sf';
}
export function rememberMap(id) { try { localStorage.setItem(STORE, id); } catch { /* private mode */ } }

const loaded = {};
/** Runways, spawns and the map module (other maps); every file but region.json may be missing while a map is built. */
export function loadMap(id, loader) {
  if (!isMapId(id)) id = 'sf';
  if (!loaded[id]) {
    const map = MAPS[id];
    loaded[id] = (async () => {
      if (!map.load) return { map, runways: await loader.loadJSON('data/sf/runways.json'), spawns: null };
      if (id === 'world') {
        const mod = await map.load();
        return mod.loadWorldMap(map, mapHooks, () => { if (active === map) useMap(id); });
      }
      const [mod, region, runways] = await Promise.all([map.load(), loader.loadJSON(map.data + 'region.json'),
        loader.loadJSON(map.data + 'runways.json').catch((e) => { if (isMissing(e)) return { airports: [] }; throw e; })]);
      if (runways.magneticDeclination == null) runways.magneticDeclination = mod.MAP.declination;
      // (not enumerable: the sim worker gets a structured clone of this object)
      if (mod.MAP.variationAt) Object.defineProperty(runways, 'variationAt', { value: mod.MAP.variationAt });
      mod.register(mapHooks, runways);
      Object.assign(map, mod.MAP, { region, module: mod, spawns: mod.buildSpawns(runways) });
      return { map, runways, spawns: map.spawns };
    })();
    loaded[id].catch(() => { loaded[id] = null; });
  }
  return loaded[id].then((d) => ({ ...d, spawns: d.spawns || buildSpawns(d.runways) }));
}

/** The map the flight happens on (after loadMap): geo frame, the map module's UI data. Once per page. */
export function useMap(id) {
  active = isMapId(id) ? MAPS[id] : MAPS.sf;
  if (active.module) { setGeoRegion(active.region, active.module.utm); active.module.activate(mapHooks); }
  return active;
}
