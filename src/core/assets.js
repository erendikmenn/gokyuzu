// Shared asset loading: one GLTFLoader configured with Draco, Meshopt and KTX2 decoders, and the asset URL rules of
// CONTRACTS-SF.md §9:
//  - every request for a file under assets/ or renders/ carries ?v=<content hash of its directory> once published
//    (dist/assets/versions.json, written by tools/deploy/build_dist.mjs; unchanged in local development)
//  - fetches retry transient failures (network errors, 5xx, 429) with backoff; 404 and other client errors are final
// Three.js loaders get the version through the loading manager's URL modifier; plain fetches use assetFetch/assetData.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { detectDevice } from './gpu-device.js';
import { loadCode } from './load-code.js';
import { paced } from './slices.js';
import { basisuPlugin, smallBlocks } from './block-format.js';
import { decodeCapped } from './bitmap.js';

const ROOT = new URL('../../', import.meta.url);   // repo root = site root of the publish build (dist/)
const LIBS = new URL('node_modules/three/examples/jsm/libs/', ROOT).href;
const VERSIONED = /^(assets|renders)\//;
const ATTEMPTS = 3;

// ---------------------------------------------------------------- errors / retry policy

/** A request that failed for good. `transient` = the connection (or the server) failed, not the file: worth retrying later. */
export class AssetLoadError extends Error {
  constructor(url, status = 0, cause = null) {
    const where = shortUrl(url);
    super(status ? `HTTP ${status} ${where}` : `network error ${where}${cause && cause.message ? ` (${cause.message})` : ''}`);
    this.name = 'AssetLoadError';
    this.url = url;
    this.status = status;
    this.cause = cause;
    this.transient = transientStatus(status);
  }
}

function transientStatus(status) { return !status || status >= 500 || status === 429 || status === 408; }
function shortUrl(url) {
  try { const u = new URL(url, baseHref()); return u.origin === ROOT.origin ? u.pathname + u.search : u.href; } catch { return String(url); }
}
function baseHref() { return typeof document !== 'undefined' && document.baseURI ? document.baseURI : ROOT.href; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Backoff before attempt n+1 of one request: ~0.5 s, ~1.5 s. */
function backoff(n) { return (n === 1 ? 500 : 1500) * (0.8 + 0.4 * Math.random()); }

/**
 * True when `e` means "the connection failed" (offline, reset, DNS, 5xx, 429), as opposed to a missing/broken file or a
 * bug: fetch/body TypeErrors, AssetLoadError.transient, three.js HttpError with a transient status. Used to decide between
 * the connection error screen and other handling, and whether a retry can help.
 */
export function isNetworkError(e) {
  if (!e) return false;
  if (e instanceof AssetLoadError) return e.transient;
  if (e.name === 'AbortError') return false;
  if (e.response && typeof e.response.status === 'number') return transientStatus(e.response.status);   // three.js HttpError
  // Chrome, Safari and Firefox wording: of a request, of a page file (import()) and of an answer that broke off
  if (e instanceof TypeError) return /fetch|network|load failed|importing a module script|loading dynamically imported|error in (?:input|body) stream/i.test(e.message || '');
  return false;
}

/**
 * Shared connection state: after several network failures in a row (from any request) every request pauses briefly
 * (0.5 s doubling up to 10 s) before its next attempt, so a dropped connection during flight does not turn tile
 * streaming into a storm of failing requests (each one logged by the browser). Any answer from the server resets it.
 */
const link = { fails: 0, pauseUntil: 0 };
function linkOk() { link.fails = 0; link.pauseUntil = 0; }
function linkFailed() {
  link.fails++;
  if (link.fails >= 4) link.pauseUntil = Math.max(link.pauseUntil, performance.now() + Math.min(10000, 500 * 2 ** Math.min(5, link.fails - 4)));
}
function abortReason(signal) {
  return signal.reason ?? new DOMException('Aborted', 'AbortError');
}
function waitForAsset(ms, signal) {
  if (!signal) return sleep(ms);
  if (signal.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    function abort() {
      clearTimeout(timer);
      reject(abortReason(signal));
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
async function linkReady(signal) {
  for (let w; (w = link.pauseUntil - performance.now()) > 0;) await waitForAsset(w, signal);
}

/**
 * Run `fn` (a loader call) up to 3 times while it fails with a network error. The final failure is rethrown as an
 * AssetLoadError when it was a network error (so callers can classify it), otherwise unchanged.
 */
export async function withRetry(fn, label = '') {
  for (let attempt = 1; ; attempt++) {
    await linkReady();
    try { const v = await fn(); linkOk(); return v; } catch (e) {
      if (!isNetworkError(e)) throw e;
      linkFailed();
      if (attempt >= ATTEMPTS) throw e instanceof AssetLoadError ? e : new AssetLoadError(label, e.response ? e.response.status : 0, e);
      await sleep(backoff(attempt));
    }
  }
}

/** fetch with retries. With `read`, the body is read inside the retry loop too (a download that breaks midway is retried). */
async function fetchWithRetry(url, init, read) {
  for (let attempt = 1; ; attempt++) {
    let err, wait = 0;
    await linkReady(init?.signal);
    if (init?.signal?.aborted) throw abortReason(init.signal);
    try {
      const r = await fetch(url, init);
      if (transientStatus(r.status)) linkFailed(); else linkOk();
      if (r.ok || !transientStatus(r.status)) {
        if (!read) return r;                                 // caller checks r.ok (404 is final, not retried)
        if (!r.ok) throw new AssetLoadError(url, r.status);
        return await read(r);
      }
      err = new AssetLoadError(url, r.status);
      if (r.body) r.body.cancel().catch(() => {});
      const ra = Number(r.headers.get('Retry-After'));      // 429/503 may say how long to wait (capped: a game is waiting)
      if (ra > 0) wait = Math.min(ra, 5) * 1000;
      // A transient gateway failure on the leading tile can outlive a
      // 16× approach. Shorten just the first GET retry, retaining the
      // existing request limit, shared offline backoff and Retry-After.
      else if (r.status === 502 && attempt === 1 && (init?.method ?? 'GET').toUpperCase() === 'GET') {
        wait = 85 + Math.random() * 40;
      }
    } catch (e) {
      if (e instanceof AssetLoadError && !e.transient) throw e;
      if (e && e.name === 'AbortError') throw e;
      if (!(e instanceof AssetLoadError) && !isNetworkError(e)) throw e;   // bad JSON, decode errors: not a network problem
      if (!(e instanceof AssetLoadError)) linkFailed();                     // (a transient status was counted above)
      err = e;
    }
    if (attempt >= ATTEMPTS) throw err instanceof AssetLoadError ? err : new AssetLoadError(url, 0, err);
    await waitForAsset(wait || backoff(attempt), init?.signal);
  }
}

// ---------------------------------------------------------------- versions (cache busting)

let versions = null;       // { 'assets/sf/city/l0': '1a2b3c4d5e', ... }; null/{} = no versions (local development)
let versionsP = null;
let buildP = null;
let inlineVersions = null;

/**
 * The stamp and version map the publish build writes into its pages (tools/deploy/build_dist.mjs:
 * <script type="application/json" id="gk-build">{ ...build.json, versionMap: { ...versions.json } }</script>). A page and
 * its asset versions then come in one response, without the two requests the game made in a row before the menu
 * (build.json, then versions.json, both revalidated at the origin on every start). null on other pages / dev servers.
 */
function inlineBuild() {
  try {
    const el = typeof document !== 'undefined' && document.getElementById && document.getElementById('gk-build');
    if (!el) return null;
    const b = JSON.parse(el.textContent);
    if (!b || typeof b !== 'object') return null;
    if (b.versionMap && typeof b.versionMap === 'object') inlineVersions = b.versionMap;
    delete b.versionMap;
    return b;
  } catch { return null; }
}

/** The publish build stamp (dist/build.json; the dev server answers with a local stamp). Memoized; null if unavailable. */
export function loadBuildInfo() {
  if (!buildP) {
    const inline = inlineBuild();
    if (inline) return (buildP = Promise.resolve(inline));
    buildP = fetchWithRetry(new URL('build.json', ROOT).href, { cache: 'no-cache' }, (r) => r.json()).catch((e) => {
      if (isNetworkError(e)) { buildP = null; throw e; }   // offline: a later call tries again
      return null;    // 404 on other static servers, bad JSON: treat as a development build
    });
  }
  return buildP;
}

/**
 * Load the asset version map once (call at startup, before any asset request). Resolves with the map ({} when the
 * build has none, e.g. local development). Rejects with an AssetLoadError when the connection fails; calling it again
 * after a failure retries.
 * The publish build marks itself in build.json (`versions`), so development servers are never asked for a missing
 * versions.json (a 404 would show up as a console error).
 */
export function loadAssetVersions() {
  if (!versionsP) {
    versionsP = (async () => {
      const build = await loadBuildInfo();
      if (!build || !build.versions) { versions = {}; return versions; }
      if (inlineVersions) { versions = inlineVersions; return versions; }   // written into the page by the publish build
      const url = new URL(build.versions, ROOT).href;
      try {
        versions = await fetchWithRetry(url, { cache: 'no-cache' }, (r) => r.json());
      } catch (e) {
        if (isNetworkError(e)) throw e;
        console.warn('[assets] no usable versions.json, loading unversioned', e.message);
        versions = {};
      }
      return versions;
    })();
    versionsP.catch(() => { versionsP = null; });
  }
  return versionsP;
}

/**
 * Wait for the version map before a request (requests started meanwhile would go out unversioned). If the page never
 * called loadAssetVersions(), the first asset request starts it once (a failure there is left to the explicit call,
 * which the game uses to show its connection error screen).
 */
let autoLoaded = false;
function versionsSettled() {
  if (!versionsP && !autoLoaded && versions === null) { autoLoaded = true; loadAssetVersions(); }
  return versionsP ? versionsP.then(() => {}, () => {}) : Promise.resolve();
}

/**
 * URL of an asset with its content version: 'assets/sf/city/l0/1_2.glb' → 'assets/sf/city/l0/1_2.glb?v=1a2b3c4d5e'.
 * Accepts page-relative, root-relative and absolute same-origin URLs (the form of the input is kept). Anything else
 * (code, data/, blob:, data:, other hosts, files not in the map, URLs that already carry v=) is returned unchanged.
 */
export function assetUrl(path) {
  if (!versions || typeof path !== 'string' || path.startsWith('blob:') || path.startsWith('data:')) return path;
  let abs;
  try { abs = new URL(path, baseHref()); } catch { return path; }
  if (abs.origin !== ROOT.origin || !abs.pathname.startsWith(ROOT.pathname) || abs.searchParams.has('v')) return path;
  let rel = abs.pathname.slice(ROOT.pathname.length);
  if (!VERSIONED.test(rel)) return path;
  try { rel = decodeURIComponent(rel); } catch { /* keep encoded */ }
  const v = versions[rel.slice(0, rel.lastIndexOf('/'))];
  if (!v) return path;
  const h = path.indexOf('#');
  const body = h >= 0 ? path.slice(0, h) : path, frag = h >= 0 ? path.slice(h) : '';
  return `${body}${body.includes('?') ? '&' : '?'}v=${v}${frag}`;
}

/** Every three.js loader on this manager requests versioned URLs (GLTF + its textures/buffers, KTX2, images). */
export function applyAssetUrls(manager = THREE.DefaultLoadingManager) {
  manager.setURLModifier(assetUrl);
  return manager;
}
applyAssetUrls(THREE.DefaultLoadingManager);   // loaders created without a manager (new THREE.TextureLoader())

/**
 * fetch() for game files: versioned URL, 3 attempts on network errors / 5xx / 429 (with backoff). Resolves with the
 * Response like fetch (check `ok`: a 404 is returned, not retried; Range requests work unchanged); rejects with an
 * AssetLoadError when every attempt failed.
 */
export async function assetFetch(path, init) {
  await versionsSettled();
  return fetchWithRetry(assetUrl(path), init);
}

/**
 * Download and read a game file: as = 'arrayBuffer' | 'json' | 'blob' | 'text'. Like assetFetch, and a download that
 * breaks midway is retried too. Rejects with an AssetLoadError (status 404 etc. = final, `transient` = connection).
 */
export async function assetData(path, as = 'arrayBuffer', init) {
  await versionsSettled();
  return fetchWithRetry(assetUrl(path), init, (r) => r[as]());
}

/** Are all of these files in the browser's cache? (asks the cache alone: nothing is downloaded. The browser logs a console
 *  error for each one that is not, so this is for a rare question that must be exact; compare modelSeen, aircraft-lod.js) */
export async function inCache(paths) {
  await versionsSettled();
  const has = async (path) => {
    const r = await fetch(assetUrl(path), { cache: 'only-if-cached', mode: 'same-origin' });
    r.body?.cancel().catch(() => {});
    return r.ok;
  };
  try { return (await Promise.all(paths.map(has))).every(Boolean); } catch { return false; }
}

/**
 * True when createImageBitmap honours its options (imageOrientation / resize): the same rule as three's GLTFLoader
 * (Safari and iOS web views before 17 and Firefox before 98 ignore them and would upload images upside down).
 */
export function bitmapDecodeOk() {
  if (typeof createImageBitmap !== 'function' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const ios = /(?:iPhone|iPad|iPod).* OS (\d+)_/.exec(ua);
  if (ios && Number(ios[1]) < 17) return false;
  const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(ua) ? /Version\/(\d+)/.exec(ua) : null;
  if (safari && Number(safari[1]) < 17) return false;
  const ff = /Firefox\/(\d+)/.exec(ua);
  if (ff && Number(ff[1]) < 98) return false;
  return true;
}

/**
 * A game image for a THREE.Texture, decoded off the main thread where the browser can (createImageBitmap: an <img>
 * is decoded again, synchronously, when the texture is uploaded), optionally cut to `maxSize` (the device class's
 * texture cap: the same box/high-quality downscale the GLB texture policy does). Resolves with
 * { image, flipY, width, height, from: [w, h] }: set texture.flipY = flipY (a bitmap is already flipped like
 * THREE.TextureLoader's images are at upload; the <img> fallback keeps three's default flipY = true).
 * The fallback (old Safari / Firefox) is the plain <img> path, capped with a canvas when needed.
 */
export async function assetBitmap(path, { maxSize = 0, init } = {}) {
  if (!bitmapDecodeOk()) {
    const img = await assetImage(path, init);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (maxSize && Math.max(w, h) > maxSize) {
      const s = maxSize / Math.max(w, h), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      return { image: c, flipY: true, width: c.width, height: c.height, from: [w, h] };
    }
    return { image: img, flipY: true, width: w, height: h, from: [w, h] };
  }
  const blob = await assetData(path, 'blob', init);
  let r;
  try {
    r = await decodeCapped(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }, maxSize);
  } catch (e) {
    throw new Error(`image decode failed ${shortUrl(path)} (${e && e.message})`);
  }
  const { image, from } = r;
  return { image, flipY: false, width: image.width, height: image.height, from };
}

/** Decoded HTMLImageElement of a game image (same orientation/colour handling as THREE.ImageLoader), with retries. */
export async function assetImage(path, init) {
  const blob = await assetData(path, 'blob', init);
  const src = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error(`image decode failed ${shortUrl(path)}`));
      img.src = src;
    });
    return img;
  } finally {
    URL.revokeObjectURL(src);
  }
}

// ---------------------------------------------------------------- streaming helpers (tiles)

/** Delay before a failed streaming tile is requested again: ~3 s, 6 s, 12 s … capped at 60 s. */
export function retryDelay(failures) {
  return Math.min(60000, 3000 * 2 ** Math.max(0, failures - 1)) * (0.75 + 0.5 * Math.random());
}

/**
 * When a streamed file that failed with `e` is asked for again: milliseconds from now, or null = not again. `rec` (any
 * object of the caller, one per file) keeps the counts:
 *  - connection lost: with growing delays, for as long as it lasts (`rec.fails`; set it to 0 once the file is there);
 *  - the server's answer was no (404, 403): never, the file is not there;
 *  - anything else (no memory for it at that moment, a picture or model that would not decode): twice more, 3 s and then
 *    30 s later (`rec.broken`, never reset: a file that is really damaged costs two requests in the life of the page).
 */
export function retryIn(rec, e) {
  if (isNetworkError(e)) { rec.fails = (rec.fails || 0) + 1; return retryDelay(rec.fails); }
  if (e && (e.status || (e.response && e.response.status))) return null;
  rec.broken = (rec.broken || 0) + 1;
  return rec.broken > 2 ? null : rec.broken === 1 ? 3000 : 30000;
}

/**
 * Give the memory of an ArrayBuffer that nothing reads any more back now, not at the next full garbage collection.
 * WebKit's JavaScriptCore can go minutes without a full collection while tiles stream (only young-generation ones run),
 * and every download or decoded tile that outlived a young collection stayed in the page's footprint until then: +500 MB
 * in 10 minutes of a phone flight over San Francisco, all of it freed by one forced full GC (tools/perf/soak.mjs). iOS
 * kills the page on that footprint. The buffer is detached (byteLength 0): ArrayBuffer.prototype.transfer(0) where
 * available (Safari 17.4, Chrome 114, Firefox 122), else a structuredClone transfer (the contents move to a new buffer
 * nothing references, which a young collection frees). Views on a released buffer read as empty.
 */
export function releaseArrayBuffer(buf) {
  if (!buf || !(buf instanceof ArrayBuffer) || buf.byteLength === 0) return;
  try {
    if (typeof buf.transfer === 'function') buf.transfer(0);
    else if (typeof structuredClone === 'function') structuredClone(buf, { transfer: [buf] });
  } catch { /* not transferable (e.g. a WebAssembly memory): left to the collector */ }
}

/** Inflate a deflate-compressed download (downloaded whole first, so a broken connection is retried by assetData).
 *  Browsers without DecompressionStream (Safari < 16.4) inflate with three's bundled fflate. */
export async function loadDeflated(url, init) {
  const raw = await assetData(url, 'arrayBuffer', init);
  if (typeof DecompressionStream === 'undefined') {
    const { unzlibSync } = await loadCode(() => import('three/addons/libs/fflate.module.js'));
    const u = unzlibSync(new Uint8Array(raw));
    return u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer;
  }
  const out = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  releaseArrayBuffer(raw);   // (the Blob took a copy)
  return out;
}

/** releaseArrayBuffer for every vertex / index array of a geometry that is being dropped (its buffers shared with nothing
 *  still in use, e.g. a streamed tile's own parse result). */
export function releaseGeometryArrays(geo) {
  if (!geo) return;
  const bufs = new Set();
  for (const a of [...Object.values(geo.attributes), geo.index]) {
    const arr = a && (a.isInterleavedBufferAttribute ? a.data.array : a.array);
    if (arr && arr.buffer) bufs.add(arr.buffer);
  }
  for (const b of bufs) releaseArrayBuffer(b);
}

const failLog = new Map();
/**
 * Rate-limited console report of streaming failures: one warning per tag at most every 30 s, with the number of
 * failures suppressed since the last one (a dropped connection during flight must not flood the console).
 */
export function reportLoadFailure(tag, what, err, again = isNetworkError(err)) {
  const now = performance.now();
  let s = failLog.get(tag);
  if (!s) failLog.set(tag, (s = { last: -Infinity, suppressed: 0 }));
  if (now - s.last < 30000) { s.suppressed++; return; }
  const more = s.suppressed ? ` (+${s.suppressed} more)` : '';
  const retry = again ? ', retrying later' : '';
  console.warn(`[${tag}] ${what} failed${more}${retry}: ${(err && err.message) || err}`);
  s.last = now;
  s.suppressed = 0;
}

// ---------------------------------------------------------------- loader

/**
 * KTX2 files that GLBs reference by URI (assets/<map>/airports/shared/*.ktx2, assets/ist/landmarks/shared/*.ktx2: facades,
 * stone and lead used by several models, written by tools/assets/textures.mjs and share-images.mjs) load once per loader:
 * every GLB gets the same texture object, so the file is downloaded, transcoded and uploaded once instead of once per
 * model. Embedded images (blob: URLs) pass through. The shared textures live as long as the page (airport buildings and
 * landmarks are never disposed; do not dispose them). ktx2.lost: the last error of each file that did not arrive.
 */
function shareKTX2(ktx2, lost = new Map()) {
  const files = new Map();
  ktx2.lost = lost;
  const load = ktx2.load.bind(ktx2);
  ktx2.load = (url, onLoad, onProgress, onError) => {
    if (typeof url !== 'string' || url.startsWith('blob:') || url.startsWith('data:')) return load(url, onLoad, onProgress, onError);
    let p = files.get(url);
    if (!p) {
      // keepData: the texture policy (src/core/gpu-textures.js) keeps its CPU copy, so a later GLB can still use it
      p = new Promise((resolve, reject) => load(url, (t) => { t.userData.keepData = true; resolve(t); }, onProgress, reject));
      files.set(url, p);
      p.catch((e) => { ktx2.lost.set(url, e); if (files.get(url) === p) files.delete(url); });   // a failed download is tried again next time
    }
    p.then(onLoad, (e) => { if (onError) onError(e); });
  };
  return ktx2;
}

/**
 * Phones load <name>.phone.glb where tools/assets/textures.mjs wrote one (listed in assets/phone-variants.json): the
 * same GLB with its KTX2 textures cut to 1024², which is all a phone keeps anyway (src/core/gpu-textures.js), e.g. the
 * F-16 exterior 5.1 → 1.7 MB. Other devices, and GLBs without a variant, load the URL as given. The list is always
 * published with the assets; if it cannot be read, phones load the full files (the texture cap still applies).
 */
const PHONE_VARIANTS = 'assets/phone-variants.json';
let phoneMapP = null;
async function phoneVariant(url) {
  let isPhone = false;
  try { isPhone = detectDevice().kind === 'phone'; } catch { /* no DOM (tests) */ }
  if (!isPhone || typeof url !== 'string') return url;
  if (!phoneMapP) {
    phoneMapP = assetData(new URL(PHONE_VARIANTS, ROOT).href, 'json').catch((e) => {
      if (isNetworkError(e)) phoneMapP = null;   // connection problem: ask again next time
      return {};
    });
  }
  const map = await phoneMapP;
  let rel;
  try {
    const abs = new URL(url, baseHref());
    if (abs.origin !== ROOT.origin || !abs.pathname.startsWith(ROOT.pathname)) return url;
    rel = decodeURIComponent(abs.pathname.slice(ROOT.pathname.length));
  } catch { return url; }
  return map && map[rel] ? new URL(map[rel], ROOT).href : url;
}

/**
 * Meshopt geometry (EXT_meshopt_compression: the city tiles of both maps) decodes in worker threads instead of on the main
 * thread (GLTFLoader uses the decoder's async path when workers exist): 2 workers, 1 on phones. Once per page.
 */
let meshoptWorkers = false;
function useMeshoptWorkers() {
  if (meshoptWorkers || typeof Worker === 'undefined' || !MeshoptDecoder.supported) return;
  meshoptWorkers = true;
  let n = 2;
  try { if (detectDevice().kind === 'phone') n = 1; } catch { /* no DOM */ }
  // The decoder revokes its workers' blob URL right after `new Worker(url)`. WebKit loads a worker's script later, and
  // then finds no blob ("WebKitBlobResource error 1"): the worker never starts, every decode sent to it waits for ever
  // and holds a streaming slot, so a WebKit page could end up with no city buildings at all (Playwright's WebKit: 0 city
  // tiles at the city centre after 40 s, 200+ in Chromium; live Safari beacons: cl = 0 on some pages). The URL stays
  // valid for the page (one 36 KB script).
  const revoke = URL.revokeObjectURL;
  try {
    URL.revokeObjectURL = () => {};
    MeshoptDecoder.useWorkers(n);
  } catch (e) { console.warn('[assets] meshopt workers unavailable', e && e.message); } finally { URL.revokeObjectURL = revoke; }
}

/**
 * GLTFLoader builds a material without the texture it could not get. For a shared file lost to the connection that would
 * leave a cached model plain for good: such a load counts as failed, so it is tried again like the model's own download.
 */
async function wholeModel(gltf, base, lost) {
  const p = lost.size && gltf.parser, { images = [], textures = [] } = (p && p.json) || {};
  for (let i = 0; i < textures.length; i++) {
    const uri = images[textures[i].extensions?.KHR_texture_basisu?.source]?.uri;
    const e = uri && lost.get(THREE.LoaderUtils.resolveURL(uri, base));
    if (isNetworkError(e) && !await p.getDependency('texture', i)) throw e;
  }
  return gltf;
}

/**
 * A model that is built needs its file no more, but its parser (gltf.parser, kept with every cached model) holds the file's whole binary
 * chunk, each buffer view cut from it and the packed pictures among them. Nothing of ours reads a parser after the load.
 */
export async function leanModel(gltf) {
  const p = gltf && gltf.parser;
  if (!p) return gltf;
  // (every buffer view is a copy of its part of the chunk or was decoded from it; a picture's went on into a Blob)
  const packed = await Promise.all((p.json?.images || []).filter((i) => i.bufferView !== undefined).map((i) => p.cache.get('bufferView:' + i.bufferView))).catch(() => []);
  for (const b of packed) releaseArrayBuffer(b);
  const bin = p.extensions?.KHR_binary_glTF;
  if (bin) { releaseArrayBuffer(bin.body); bin.body = null; }
  p.cache.removeAll();
  p.associations.clear();
  p.sourceCache = {}; p.textureCache = {}; p.primitiveCache = {}; p.nodeCache = {};
  return gltf;
}

export function createAssetLoader(renderer, manager = THREE.DefaultLoadingManager) {
  applyAssetUrls(manager);
  useMeshoptWorkers();
  const draco = new DRACOLoader(manager).setDecoderPath(LIBS + 'draco/gltf/');
  const ktx2 = new KTX2Loader(manager).setTranscoderPath(LIBS + 'basis/');
  if (renderer) ktx2.detectSupport(renderer);
  const sharp = renderer && shareKTX2(smallBlocks(ktx2, renderer));   // (before ktx2 is shared: it has its own files)
  shareKTX2(ktx2, sharp?.lost);     // (one list: a model misses a picture of light no less)
  const gltf = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  // A file of many meshes read in flight (an airport's buildings: 1,089 pieces at KSFO, each a message to Draco's workers) stands still in one go
  // for 40-54 ms: with `pause` its meshes take turns, a few ms of them a frame. (three asks its plugins while parse() runs, not later.)
  let turns = null;
  gltf.register((parser) => { const run = turns; return { name: 'mesh_turns', loadMesh: (i) => (run ? run(() => parser.loadMesh(i)) : null) }; });
  if (sharp) gltf.register(basisuPlugin(sharp));
  const texture = new THREE.TextureLoader(manager);
  const file = new THREE.FileLoader(manager).setResponseType('arraybuffer');
  const cache = new Map();
  // Downloaded here rather than in gltf.load(), which keeps the download to itself: it can go the moment the model is built. (three's
  // FileLoader hands one download to everyone who asks for the URL meanwhile: then it is left to the collector.)
  const flying = new Map(), shared = new WeakSet();
  const download = async (u, pause) => {
    flying.set(u, (flying.get(u) || 0) + 1);
    let raw = null;
    try {
      raw = await file.loadAsync(u);
      const base = THREE.LoaderUtils.extractUrlBase(u);
      turns = pause ? paced(pause) : null;
      let parsed; try { parsed = gltf.parseAsync(raw, base); } finally { turns = null; }
      return await wholeModel(await parsed, base, ktx2.lost);
    } finally {
      const others = flying.get(u) - 1;
      if (others) flying.set(u, others); else flying.delete(u);
      if (raw && !others && !shared.has(raw)) releaseArrayBuffer(raw); else if (raw) shared.add(raw);
    }
  };
  const loadOnce = (url, pause) => versionsSettled().then(() => phoneVariant(url)).then((u) => withRetry(() => download(u, pause), u)).then(leanModel);
  return {
    gltf, ktx2, draco, texture, file, manager,
    /**
     * Load a GLB (retries network failures). Cached by default: subsequent calls return the same promise (clone the
     * scene yourself if you need copies); a failed load is dropped from the cache so a later call tries again.
     * { cache: false } for streamed tiles that are loaded, disposed and loaded again. { pause }: its meshes over several frames (`pause()` = the next).
     */
    loadGLTF(url, { cache: useCache = true, pause = null } = {}) {
      if (!useCache) return loadOnce(url, pause);
      if (!cache.has(url)) {
        const p = loadOnce(url, pause);
        cache.set(url, p);
        p.catch(() => { if (cache.get(url) === p) cache.delete(url); });
      }
      return cache.get(url);
    },
    async loadTexture(url, { srgb = true } = {}) {
      const t = new THREE.Texture(await assetImage(url));
      t.needsUpdate = true;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    },
    loadJSON(url, init) { return assetData(url, 'json', init); },
    loadBinary(url, init) { return assetData(url, 'arrayBuffer', init); },
  };
}
