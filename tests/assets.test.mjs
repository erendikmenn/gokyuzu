// Asset URL versioning and retrying fetch (CONTRACTS-SF.md §9, src/core/assets.js). Run: node tests/assets.test.mjs
// No framework and no network: fetch is replaced by scripted responses, backoff waits run immediately.
// Each scenario imports its own instance of the module (?dev, ?dist, ?offline) because the version map is module state.
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

let calls = [];
let handler = () => { throw new TypeError('Failed to fetch'); };
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), init });
  return handler(String(url), init, calls.length);
};
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, 0, ...args);   // no real backoff waits
const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const notFound = () => new Response('not found', { status: 404 });
const MAP = { 'assets/sf/city/l0': 'aaaaaaaaaa', 'assets/sf/terrain/h': 'bbbbbbbbbb', 'renders/aircraft/f16': 'cccccccccc', 'assets/aircraft/f16': 'dddddddddd' };
const ROOT = new URL('../', import.meta.url).href;   // repo root = what assets.js resolves against outside a page

// ---- local development: build.json has no `versions` -> versions.json is never requested (no console-visible 404)
{
  const A = await import('../src/core/assets.js?dev');
  handler = (url) => (url.endsWith('/build.json') ? json({ version: 'dev', target: 'local' }) : notFound());
  calls = [];
  check('dev: URL unchanged before the map is loaded', A.assetUrl('assets/sf/city/l0/1_2.glb') === 'assets/sf/city/l0/1_2.glb');
  const v = await A.loadAssetVersions();
  check('dev: empty map', v && Object.keys(v).length === 0);
  check('dev: only build.json requested', calls.length === 1 && calls[0].url.endsWith('/build.json'), calls.map((c) => c.url).join(', '));
  check('dev: URLs stay unversioned', A.assetUrl('assets/sf/city/l0/1_2.glb') === 'assets/sf/city/l0/1_2.glb');
}

// ---- publish build: every file under assets/ and renders/ gets ?v=<hash of its directory>
const A = await import('../src/core/assets.js?dist');
handler = (url) => (url.endsWith('/build.json') ? json({ versions: 'assets/versions.json' }) : url.includes('/assets/versions.json') ? json(MAP) : notFound());
calls = [];
await A.loadAssetVersions();
check('dist: versions.json revalidated on load (cache: no-cache)', calls.some((c) => c.url.endsWith('/assets/versions.json') && c.init && c.init.cache === 'no-cache'));
const cases = [
  ['relative', 'assets/sf/city/l0/1_2.glb', 'assets/sf/city/l0/1_2.glb?v=aaaaaaaaaa'],
  ['./relative', './assets/sf/city/l0/1_2.glb', './assets/sf/city/l0/1_2.glb?v=aaaaaaaaaa'],
  ['absolute (model.js URLs)', ROOT + 'assets/aircraft/f16/f16.glb', ROOT + 'assets/aircraft/f16/f16.glb?v=dddddddddd'],
  ['renders/ (menu thumbnails)', 'renders/aircraft/f16/thumb.jpg', 'renders/aircraft/f16/thumb.jpg?v=cccccccccc'],
  ['existing query + fragment', 'assets/sf/terrain/h/5.bin?x=1#f', 'assets/sf/terrain/h/5.bin?x=1&v=bbbbbbbbbb#f'],
  ['already versioned (audio per-file hash)', 'assets/sf/city/l0/1_2.glb?v=zzz', 'assets/sf/city/l0/1_2.glb?v=zzz'],
  ['directory not in the map', 'assets/sf/city/l1/1_2.glb', 'assets/sf/city/l1/1_2.glb'],
  ['only the file\'s own directory counts', 'assets/sf/city/l0/sub/x.glb', 'assets/sf/city/l0/sub/x.glb'],
  ['data/ is not versioned', 'data/sf/runways.json', 'data/sf/runways.json'],
  ['code is not versioned', 'src/core/assets.js', 'src/core/assets.js'],
  ['other origin', 'https://example.com/assets/sf/city/l0/1_2.glb', 'https://example.com/assets/sf/city/l0/1_2.glb'],
  ['blob: (GLB-embedded images)', 'blob:null/1234', 'blob:null/1234'],
  ['data: URL', 'data:image/png;base64,AAAA', 'data:image/png;base64,AAAA'],
];
for (const [name, input, want] of cases) { const got = A.assetUrl(input); check(`assetUrl: ${name}`, got === want, got); }
check('three.js loaders: URL modifier installed on a manager', (() => {
  const m = { setURLModifier(f) { this.f = f; return this; } };
  A.applyAssetUrls(m);
  return m.f('assets/sf/city/l0/1_2.glb') === 'assets/sf/city/l0/1_2.glb?v=aaaaaaaaaa';
})());

// ---- assetFetch / assetData: 3 attempts on network errors, 5xx, 429; 404 final; Range kept
{
  handler = (url, init, k) => { if (k < 3) throw new TypeError('Failed to fetch'); return new Response(new Uint8Array([1, 2, 3]), { status: 206 }); };
  calls = [];
  const r = await A.assetFetch('assets/sf/terrain/h/5.bin', { headers: { Range: 'bytes=0-2' } });
  check('retry: 2 network errors then 206', r.status === 206 && calls.length === 3, `${calls.length} calls`);
  check('retry: versioned URL and Range header on every attempt', calls.every((c) => c.url.endsWith('5.bin?v=bbbbbbbbbb') && c.init.headers.Range === 'bytes=0-2'));
}
{
  handler = notFound; calls = [];
  const r = await A.assetFetch('assets/sf/city/l0/9_9.glb');
  check('404: returned to the caller, not retried', r.status === 404 && calls.length === 1);
  let err = null; calls = [];
  try { await A.assetData('assets/sf/city/l0/9_9.glb', 'json'); } catch (e) { err = e; }
  check('404 via assetData: final AssetLoadError', err instanceof A.AssetLoadError && err.status === 404 && !err.transient && !A.isNetworkError(err) && calls.length === 1);
}
{
  handler = () => new Response('busy', { status: 503 }); calls = [];
  let err = null;
  try { await A.assetFetch('assets/sf/city/l0/1_2.glb'); } catch (e) { err = e; }
  check('503 three times: transient AssetLoadError after 3 attempts', err instanceof A.AssetLoadError && err.transient && A.isNetworkError(err) && calls.length === 3);
}
{
  handler = (url, init, k) => (k === 1 ? json({}, 429, { 'Retry-After': '1' }) : json({ ok: 1 })); calls = [];
  const d = await A.assetData('assets/sf/city/l0/index.json', 'json');
  check('429 then 200: retried', d.ok === 1 && calls.length === 2);
}
{
  handler = (url, init, k) => {
    if (k > 1) return new Response(new Uint8Array([7, 7]), { status: 200 });
    const body = new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); c.error(new TypeError('network error')); } });
    return new Response(body, { status: 200 });
  };
  calls = [];
  const buf = await A.assetData('assets/sf/city/l0/1_2.glb', 'arrayBuffer');
  check('download broken midway: retried by assetData', buf.byteLength === 2 && calls.length === 2);
}
{
  handler = () => new Response('{nope', { status: 200 }); calls = [];
  let err = null;
  try { await A.assetData('assets/sf/city/l0/x.json', 'json'); } catch (e) { err = e; }
  check('bad JSON: not a network error, not retried', err && !A.isNetworkError(err) && calls.length === 1);
}
{
  handler = () => json({ ok: 1 }); calls = [];
  const L = A.createAssetLoader({ extensions: { has: () => false }, capabilities: {} });
  await L.loadJSON('assets/sf/airports/ksfo.json', { cache: 'reload' }); await L.loadBinary('assets/sf/airports/ksfo.bin', { cache: 'reload' }); await L.loadJSON('assets/sf/airports/ksfo.json');
  check('the loader hands on how a file is to be asked for (airport-pack.js: past the browser\'s cache)', calls.map((c) => c.init?.cache || '').join() === 'reload,reload,', calls.map((c) => c.init?.cache || '').join());
}

// A gateway miss during streaming gets one fast GET retry. Cancellation
// during or before its delay must not start another fetch.
{
  const timer = globalThis.setTimeout, waits = [];
  globalThis.setTimeout = (fn, ms, ...args) => { waits.push(ms); return timer(fn, ms, ...args); };
  handler = (url, init, k) => k === 1 ? json({}, 502) : json({ok: 1});
  calls = [];
  const retry = await A.assetData('assets/tr/terrain/img/0/0_0.webp', 'json');
  check('502 GET retries once with brief jitter', retry.ok && calls.length === 2 && waits.length === 1 && waits[0]>=85 && waits[0]<=125);
  handler = (url, init, k) => k === 1 ? json({}, 502, { 'Retry-After': '2' }) : json({ok: 1});
  calls = []; waits.length = 0;
  await A.assetFetch('a.bin', {method:'get'});
  check('502 respects Retry-After', calls.length === 2 && waits[0] === 2000);
  for (const status of [401,403,404]) {
    calls = []; waits.length = 0;
    handler = () => json({},status);
    check('no retry on '+status, (await A.assetFetch('a.bin')).status === status && calls.length === 1 && !waits.length);
  }
  const controller = new AbortController();
  calls = [];
  handler = () => json({},502);
  globalThis.setTimeout = (fn, ms, ...args) => {
    queueMicrotask(() => controller.abort());
    return timer(fn,ms,...args);
  };
  let aborted;
  try { await A.assetFetch('a.bin', {signal:controller.signal}); } catch (e) { aborted=e; }
  check('abort pending retry', aborted?.name === 'AbortError' && calls.length === 1);
  calls = [];
  try { await A.assetFetch('a.bin', {signal:controller.signal}); } catch (e) { aborted=e; }
  check('cancelled before GET', aborted?.name === 'AbortError' && !calls.length);
  globalThis.setTimeout = timer;
}

// ---- withRetry (three.js loader calls) and error classification
{
  let k = 0;
  const v = await A.withRetry(async () => { k++; if (k < 3) throw new TypeError('Failed to fetch'); return 'ok'; }, 'x.glb');
  check('withRetry: network errors retried', v === 'ok' && k === 3);
  k = 0; let err = null;
  try { await A.withRetry(async () => { k++; throw new TypeError('Load failed'); }, 'x.glb'); } catch (e) { err = e; }
  check('withRetry: gives up after 3 with a transient AssetLoadError', k === 3 && err instanceof A.AssetLoadError && A.isNetworkError(err));
  k = 0; err = null;
  try { await A.withRetry(async () => { k++; const e = new Error('fetch for "x" responded with 404'); e.response = { status: 404 }; throw e; }, 'x.glb'); } catch (e) { err = e; }
  check('withRetry: three.js HttpError 404 not retried', err && k === 1 && !A.isNetworkError(err));
  k = 0; err = null;
  try { await A.withRetry(async () => { k++; throw new TypeError("Cannot read properties of undefined (reading 'x')"); }, 'x.glb'); } catch (e) { err = e; }
  check('withRetry: code bugs are not network errors', err && k === 1 && !A.isNetworkError(err));
  // a page file that did not arrive (import()) and an answer that broke off, as each browser says it; the same words in another kind of error are not one
  const lost = ['Failed to fetch dynamically imported module: https://x/app.js', 'Importing a module script failed.', 'error loading dynamically imported module: https://x/app.js', 'Error in input stream', 'Error in body stream', 'NetworkError when attempting to fetch resource.'];
  check('connection errors in the words of Chrome, Safari and Firefox', lost.every((t) => A.isNetworkError(new TypeError(t)) && !A.isNetworkError(new SyntaxError(t))), lost.filter((t) => !A.isNetworkError(new TypeError(t))).join(' | '));
}
check('retryDelay: grows, capped at ~60 s', A.retryDelay(1) < A.retryDelay(3) && A.retryDelay(30) <= 60000 * 1.25);

// ---- publish build pages carry the stamp + version map inline (tools/deploy/build_dist.mjs): no request at all
{
  const stamp = { version: 'v1', target: 'staging', versions: 'assets/versions.json', versionMap: MAP };
  globalThis.document = { baseURI: ROOT, getElementById: (id) => (id === 'gk-build' ? { textContent: JSON.stringify(stamp).replace(/</g, '\\u003c') } : null) };
  try {
    const C = await import('../src/core/assets.js?inline');
    handler = () => { throw new Error('no request expected'); };
    calls = [];
    const v = await C.loadAssetVersions();
    const b = await C.loadBuildInfo();
    check('inline: no build.json / versions.json request', calls.length === 0, calls.map((c) => c.url).join(', '));
    check('inline: the page\'s map versions assets', v['assets/sf/city/l0'] === 'aaaaaaaaaa' && C.assetUrl('assets/sf/city/l0/a.glb') === 'assets/sf/city/l0/a.glb?v=aaaaaaaaaa');
    check('inline: the stamp without the map (telemetry / leaderboard read its version)', b && b.version === 'v1' && b.target === 'staging' && !('versionMap' in b));
  } finally { delete globalThis.document; }
}

// ---- offline at startup: loadAssetVersions rejects (-> error screen), a later call (Tekrar dene) tries again
{
  const B = await import('../src/core/assets.js?offline');
  let online = false;
  handler = (url) => { if (!online) throw new TypeError('Failed to fetch'); return url.endsWith('/build.json') ? json({ versions: 'assets/versions.json' }) : json(MAP); };
  let err = null;
  try { await B.loadAssetVersions(); } catch (e) { err = e; }
  check('offline: loadAssetVersions rejects with a network error', err && B.isNetworkError(err), err && err.message);
  online = true;
  const v = await B.loadAssetVersions();
  check('offline: the next call loads the map', v['assets/sf/city/l0'] === 'aaaaaaaaaa' && B.assetUrl('assets/sf/city/l0/a.glb') === 'assets/sf/city/l0/a.glb?v=aaaaaaaaaa');
}

// ---- releaseArrayBuffer / releaseGeometryArrays: streamed buffers give their memory back without a full GC
{
  const buf = new ArrayBuffer(1 << 20), view = new Float32Array(buf);
  A.releaseArrayBuffer(buf);
  check('release: the buffer is detached (no bytes left)', buf.byteLength === 0 && view.length === 0);
  A.releaseArrayBuffer(buf);   // twice: no-op
  let threw = false;
  try {
    A.releaseArrayBuffer(null); A.releaseArrayBuffer(undefined); A.releaseArrayBuffer({ byteLength: 8 }); A.releaseArrayBuffer(new Float32Array(4));
    if (typeof SharedArrayBuffer === 'function') A.releaseArrayBuffer(new SharedArrayBuffer(16));
  } catch { threw = true; }
  check('release: null / non-ArrayBuffer / shared: ignored', !threw);
  const mem = new WebAssembly.Memory({ initial: 1 });
  threw = false;
  try { A.releaseArrayBuffer(mem.buffer); } catch { threw = true; }
  check('release: a WebAssembly memory is left alone (not transferable)', !threw && mem.buffer.byteLength === 65536);
  // engines without ArrayBuffer.prototype.transfer (Safari before 17.4): the structuredClone transfer detaches too
  const desc = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'transfer');
  if (desc) delete ArrayBuffer.prototype.transfer;
  const old = new ArrayBuffer(4096);
  A.releaseArrayBuffer(old);
  if (desc) Object.defineProperty(ArrayBuffer.prototype, 'transfer', desc);
  check('release: structuredClone fallback detaches', old.byteLength === 0);
  // a geometry whose attributes share one buffer (views), one of its own, an index and an interleaved attribute
  const shared = new ArrayBuffer(96), own = new Float32Array(6), idx = new Uint16Array(3), inter = new Float32Array(12);
  const geo = { attributes: { position: { array: new Float32Array(shared, 0, 12) }, normal: { array: new Int8Array(shared, 48, 24) }, uv: { array: own },
    color: { isInterleavedBufferAttribute: true, data: { array: inter } }, gone: { array: null } }, index: { array: idx } };
  A.releaseGeometryArrays(geo);
  check('release geometry: every vertex / index buffer detached', shared.byteLength === 0 && own.length === 0 && idx.length === 0 && inter.length === 0);
  threw = false;
  try { A.releaseGeometryArrays(null); A.releaseGeometryArrays({ attributes: {}, index: null }); } catch { threw = true; }
  check('release geometry: empty / missing geometry ignored', !threw);
}

// ---- meshopt decoder workers: their blob URL stays valid (WebKit loads a worker's script after new Worker() returns;
// revoked at once, the workers never started and every city tile decode waited for ever: no buildings in Safari)
{
  const created = [], revoked = [];
  const realWorker = globalThis.Worker, realRevoke = URL.revokeObjectURL;
  globalThis.Worker = class { constructor(url) { created.push(String(url)); } postMessage() {} };
  URL.revokeObjectURL = (u) => { revoked.push(String(u)); };
  let threw = null;
  try {
    const A = await import('../src/core/assets.js?meshopt');
    A.createAssetLoader({ extensions: { has: () => false }, capabilities: {} });
  } catch (e) { threw = e; }
  const revokeBack = URL.revokeObjectURL !== realRevoke && typeof URL.revokeObjectURL === 'function';
  globalThis.Worker = realWorker; URL.revokeObjectURL = realRevoke;
  check('meshopt workers: created, their script URL never revoked, URL.revokeObjectURL put back', !threw && created.length >= 1 && !revoked.some((u) => created.includes(u)) && revokeBack,
    `${threw ? threw.message : ''} workers ${created.length}, revoked ${revoked.filter((u) => created.includes(u)).length}`);
}

// ---- a built model gives its file back: the download, the binary chunk, the packed pictures; its own vertices stay
{
  globalThis.setTimeout = realSetTimeout;
  const A = await import('../src/core/assets.js'), L = A.createAssetLoader({ extensions: { has: () => false }, capabilities: {} });
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }], images: [{ bufferView: 1, mimeType: 'image/ktx2' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 12 }], buffers: [{ byteLength: 48 }] };
  const text = new TextEncoder().encode(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4)), glb = () => {
    const b = new ArrayBuffer(12 + 8 + text.length + 8 + 48), v = new DataView(b), le = true;
    [0x46546C67, 2, b.byteLength, text.length, 0x4E4F534A].forEach((x, i) => v.setUint32(i * 4, x, le)); new Uint8Array(b, 20, text.length).set(text);
    v.setUint32(20 + text.length, 48, le); v.setUint32(24 + text.length, 0x004E4942, le); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((x, i) => v.setFloat32(28 + text.length + i * 4, x, le));
    return b;
  };
  const raws = []; let body = null, picture = null;
  L.file.loadAsync = async () => { const b = glb(); raws.push(b); return b; };
  const parse = L.gltf.parseAsync.bind(L.gltf);
  L.gltf.parseAsync = async (...a) => { const g = await parse(...a); body = g.parser.extensions.KHR_binary_glTF.body; picture = await g.parser.getDependency('bufferView', 1); return g; };
  const g = await L.loadGLTF('x/model.glb'), pos = g.scene.children[0].geometry.attributes.position;
  check('built model: the download, the binary chunk and the packed picture are released, the vertices stay', raws.length === 1 && raws[0].byteLength === 0 && body.byteLength === 0 && picture.byteLength === 0
    && pos.count === 3 && pos.array.length === 9 && pos.getX(1) === 1 && pos.getY(2) === 1);
  check('built model: its parser holds nothing', g.parser.cache.get('bufferView:0') === undefined && g.parser.extensions.KHR_binary_glTF.body === null && g.parser.associations.size === 0 && !Object.keys(g.parser.primitiveCache).length);
  // two askers of one URL at the same time get one download from three's FileLoader: neither takes it from the other
  const one = glb(); let n = 0; L.file.loadAsync = async () => { n++; return one; };
  const two = await Promise.all([L.loadGLTF('x/two.glb', { cache: false }), L.loadGLTF('x/two.glb', { cache: false })]);
  check('built model: a download shared by two is left to the collector', n === 2 && two.every((m) => m.scene.children[0].geometry.attributes.position.count === 3) && one.byteLength > 0);
}

// ---- a texture file shared by several models (shared/*.ktx2): one download for all, and a model is not taken without it
{
  const THREE = await import('three'), { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
  globalThis.self ??= globalThis;   // (GLTFLoader looks for self.URL)
  const A = await import('../src/core/assets.js'), real = KTX2Loader.prototype.load, asked = [];
  let answer = () => new THREE.CompressedTexture([], 4, 4);
  KTX2Loader.prototype.load = function (url, onLoad, onProgress, onError) { asked.push(url); setTimeout(() => { try { onLoad(answer()); } catch (e) { onError(e); } }, 1); };
  const L = A.createAssetLoader({ extensions: { has: () => false }, capabilities: {} });
  KTX2Loader.prototype.load = real;
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ extensions: { KHR_texture_basisu: { source: 0 } } }], images: [{ name: 'stone', uri: 'shared/stone.ktx2', mimeType: 'image/ktx2' }],
    extensionsUsed: ['KHR_texture_basisu'], extensionsRequired: ['KHR_texture_basisu'], accessors: [{ componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }] };
  let models = 0;
  L.file.loadAsync = async () => { models++; return new TextEncoder().encode(JSON.stringify(json)).buffer; };
  const map = (g) => g.scene.children[0].material.map;
  const [a, b] = await Promise.all([L.loadGLTF('lm/a.gltf'), L.loadGLTF('lm/b.gltf')]);
  check('shared texture: one download, one object in both models', asked.length === 1 && asked[0].endsWith('lm/shared/stone.ktx2') && map(a) && map(a) === map(b), `${asked.length} downloads`);
  let left = 1;
  answer = () => { if (left-- > 0) throw new TypeError('Failed to fetch'); return new THREE.CompressedTexture([], 4, 4); };
  models = 0;
  const c = await L.loadGLTF('other/c.gltf');
  check('shared texture: lost once, the model is loaded again and has it', models === 2 && !!map(c), `${models} loads, map ${!!map(c)}`);
  json.materials = [{ emissiveTexture: { index: 0 } }]; left = 1; models = 0;   // (a picture of light has a loader of its own: block-format.js)
  const light = await L.loadGLTF('night/l.gltf').then((g) => g.scene.children[0].material.emissiveMap);
  check('shared texture: a picture of light lost once, the model is loaded again and has it', models === 2 && !!light, `${models} loads, emissiveMap ${!!light}`);
  json.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
  left = Infinity;
  const d = await L.loadGLTF('third/d.gltf').then(() => null, (e) => e);
  check('shared texture: lost for good, the model fails as a connection error (asked for again later)', A.isNetworkError(d));
  answer = () => { throw new Error('not a KTX2 file'); };
  const e = await L.loadGLTF('fourth/e.gltf').then((g) => g, () => null);
  check('shared texture: a broken file is no connection error, the model comes without it', !!e && !map(e));
}

globalThis.setTimeout = realSetTimeout;
const w = Math.max(...results.map((r) => r.name.length));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
