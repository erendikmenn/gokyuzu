// Map experiment G3 (?map=ist&mapexp=g3): Google Photorealistic 3D Tiles as a comparison arm, drawn ALONE.
// Google's terms (Maps Platform ToS 3.2.3(e)) do not allow mixing their content with a non-Google map, so in G3 every
// other world layer (terrain, sea, city, landmarks, airports) is hidden and only the sky / lighting of the game remain.
// No caching beyond HTTP rules, no extraction: tiles are streamed and drawn only (docs/map/harita-v2.md, G3 section).
//
// API key: never in the repo, the URL, a served file or a log. Read at runtime from window.__G3_KEY (tools/mapexp/capture.mjs
// injects it from $GOOGLE_MAPS_KEY or the gitignored .local/google-maps-key.txt; deleted from window once read) or, for a
// manual session, from this browser's localStorage 'g3key' (set once by hand in the devtools console). tools/serve.mjs
// refuses /.local/ (Fable Q4). Without a key G3 shows nothing and says so (without printing anything secret).
// The production bundle never contains this module: tools/build/bundle.mjs resolves it to a stub (Fable Q3).
//
// Frame: tiles are ECEF (WGS84). The game frame is UTM 35N with its origin at Galata Kulesi (data/ist/region.json),
// x = grid east, z = -grid north, y = metres above MSL. ECEF -> ENU at the origin, then ENU -> grid with the UTM meridian
// convergence at the origin (1.296°, pyproj) and the point scale (0.99969 over the first km), y offset by the geoid
// undulation (EGM2008 ~36.9 m at İstanbul: MSL = ellipsoid - N; `&g3h=` overrides it while calibrating against the sea).
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const LIBS = new URL('../../node_modules/three/examples/jsm/libs/', import.meta.url).href;

const ORIGIN = { lat: 41.025556, lon: 28.974167 };
const CONV = 1.2961297920538581 * Math.PI / 180;   // grid north is CONV clockwise of true north here (pyproj factors)
const SCALE = 0.99969;   // applied on all three axes: a non-uniform scale makes TilesRenderer warn every update (Fable Q2)

function readKey() {
  if (typeof window === 'undefined') return null;
  if (window.__G3_KEY) { const k = String(window.__G3_KEY).trim(); delete window.__G3_KEY; return k || null; }
  try { return (localStorage.getItem('g3key') || '').trim() || null; } catch { return null; }
}

// hide anything secret (key, session token) in a message before it can reach the console / a result file
export const redact = (s) => String(s).replace(/([?&](key|session)=)[^&\s"']+/gi, '$1…');

function attributionBox() {
  const el = document.createElement('div');
  el.id = 'g3-attribution';
  // Google requires the "Google Maps" logo and the collected tile copyrights on screen; the official logo image is not
  // bundled here (docs/map/harita-v2.md): this text line is the stand-in for local comparison runs only
  el.style.cssText = 'position:fixed;left:8px;bottom:6px;z-index:50;font:12px/1.3 -apple-system,sans-serif;color:#fff;' +
    'text-shadow:0 0 3px #000;pointer-events:none;max-width:70vw';
  document.body.appendChild(el);
  return el;
}

export async function createG3Tiles(ctx) {
  const group = new THREE.Group();
  group.name = 'mapexp-g3';
  const stats = { state: 'loading', tiles: 0, error: null, cacheMB: 0, cacheMaxMB: 0 };
  const layer = {
    object: group, ready: Promise.resolve(), towers: [],
    heightAt: () => -Infinity, hitTest: () => null, update() {}, stats,
  };
  if (typeof window !== 'undefined') window.__g3 = { stats, idle: () => false, rootLoaded: false };
  const key = readKey();
  if (!key) {
    stats.state = 'no-key';
    console.info("[mapexp] g3: no Google Maps API key (capture.mjs: $GOOGLE_MAPS_KEY or .local/google-maps-key.txt; by hand: localStorage.setItem('g3key', …)); nothing drawn");
    if (typeof window !== 'undefined') { window.__g3.rootLoaded = true; window.__g3.idle = () => true; }
    return layer;
  }
  let core, three, plugins;
  try {
    [three, core, plugins] = await Promise.all([
      // literal paths: tools/build/bundle.mjs turns them into lazy chunks that load only under the flag
      import('../../node_modules/3d-tiles-renderer/build/index.three.js'),
      import('../../node_modules/3d-tiles-renderer/build/index.core-plugins.js'),
      import('../../node_modules/3d-tiles-renderer/build/index.three-plugins.js'),
    ]);
  } catch (e) {
    stats.state = 'unavailable';
    console.warn('[mapexp] g3: 3d-tiles-renderer not available (npm install)', redact(e && e.message));
    return layer;
  }
  const { TilesRenderer, WGS84_ELLIPSOID } = three;
  const tiles = new TilesRenderer();
  // no automatic token refresh: on a 4xx every tile would request a new root tileset, the billed unit (Fable Q6)
  tiles.registerPlugin(new core.GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: false }));
  const draco = new DRACOLoader().setDecoderPath(LIBS + 'draco/gltf/');
  tiles.registerPlugin(new plugins.GLTFExtensionsPlugin({ dracoLoader: draco }));
  // no TilesFadePlugin: a screenshot could catch a cross-fade and it adds draw calls (Fable Q9). Fixed cache size, reported.
  tiles.lruCache.minBytesSize = 0.25 * 2 ** 30;
  tiles.lruCache.maxBytesSize = 0.35 * 2 ** 30;
  stats.cacheMaxMB = Math.round(tiles.lruCache.maxBytesSize / 2 ** 20);
  tiles.setCamera(ctx.camera);
  if (ctx.renderer) tiles.setResolutionFromRenderer(ctx.camera, ctx.renderer);

  // ECEF -> game frame
  const geoid = Number(new URLSearchParams(location.search).get('g3h') || 36.9);
  const enu = new THREE.Matrix4();
  WGS84_ELLIPSOID.getEastNorthUpFrame(ORIGIN.lat * Math.PI / 180, ORIGIN.lon * Math.PI / 180, geoid, enu);
  const c = Math.cos(CONV) * SCALE, s = Math.sin(CONV) * SCALE, k = SCALE;
  // ENU (x east, y north, z up) -> game (x grid east, y up, z -grid north)
  const toGame = new THREE.Matrix4().set(
    c, -s, 0, 0,
    0, 0, k, 0,
    -s, -c, 0, 0,
    0, 0, 0, 1,
  );
  tiles.group.matrixAutoUpdate = false;
  tiles.group.matrix.copy(toGame.multiply(enu.invert()));
  tiles.group.matrixWorldNeedsUpdate = true;
  group.add(tiles.group);

  tiles.addEventListener('load-root-tileset', () => { if (window.__g3) window.__g3.rootLoaded = true; stats.state = 'streaming'; });
  tiles.addEventListener('load-model', () => { stats.tiles++; });
  tiles.addEventListener('load-error', (e) => { stats.error = redact((e && e.error && e.error.message) || 'load error'); console.warn('[mapexp] g3 tile error', stats.error); });
  // tile bytes are counted on the wire by tools/mapexp/capture.mjs (CDP); the renderer itself is not exposed (it holds the key)
  window.__g3.idle = () => !tiles.isLoading && tiles.loadProgress >= 1 && window.__g3.rootLoaded;

  // the rest of the world is not drawn in G3 (see the header): index.js builds no city / landmark / airport layer and hides
  // the terrain (still loaded underneath for the ground height the flight model needs: its streaming and memory are part
  // of every G3 number, written on the comparison page; Fable Q7)
  layer.hideOthers = (objects) => { for (const o of objects) if (o && o !== group) o.visible = false; };

  const box = attributionBox();
  let attrT = 0;
  const attr = [];
  layer.update = (dt, cam) => {
    tiles.setCamera(cam);
    if (ctx.renderer) tiles.setResolutionFromRenderer(cam, ctx.renderer);
    cam.updateMatrixWorld();
    tiles.update();
    stats.cacheMB = Math.round(tiles.lruCache.cachedBytes / 2 ** 20);
    if ((attrT -= dt) <= 0) {
      attrT = 1;
      attr.length = 0;
      tiles.getAttributions(attr);
      const text = attr.filter((a) => a.type === 'string').map((a) => a.value).join(' ');
      box.textContent = 'Google Maps' + (text ? ' · ' + text : '');
    }
  };
  layer.dispose = () => { tiles.dispose(); draco.dispose(); box.remove(); };
  console.info('[mapexp] g3: Google Photorealistic 3D Tiles, other layers hidden');
  return layer;
}
