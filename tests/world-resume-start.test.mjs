// node tests/world-resume-start.test.mjs (also GK_FDM=wasm).
// Real World bootstrap, gzip ranges, registry and checkpoints. All transport
// is in memory. Deadlines advance on demand, never by sleeping.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { setupPage, Ev, SmallNode } from './small-dom.mjs';
import { gameDirectory } from './world-game-directory.mjs';
import { sample } from './world-airfield-fixtures.mjs';

const key = 'gokyuzu.long-haul', older = key + '.previous';
const link = '?map=world&from=LTFM&to=KSFO&telemetry=0';
const { lat, lon, runways } = sample('EGLL');
const saved = {
  v: 1, status: 'airborne', t: 1, map: 'world', worldFields: ['EGLL', 'KJFK'],
  aircraft: 'a320neo', spawn: 'WORLD-EGLL-' + runways[0].aIdent, livery: '', night: false, fuelUnlimited: false,
  x: 0, y: 7500, z: 0, lat, lon, heading: 0, roll: 0, speed: 195, throttle: .5, lever: .5, mass: 63000, fuel: 12000,
  motion: [0, 0, 0, 1, 0, 0, -195, 0, 0, 0], ap: null, failures: [],
  route: { user: [], approach: null, alt: null, spd: null, mach: null, active: 0, finished: false, origin: null },
  weather: { windFromDeg: 200, windKt: 6, gustKt: 8, turbulence: .1, oatDevC: 3, seed: 44,
    clouds: { kind: 'parcali', seed: -1345678901, keepClear: [], share: .15 } },
};
const latest = { ...saved, t: 2, y: 8100, weather: null };
const records = (now = latest, previous = saved) => ({ [key]: JSON.stringify(now), [older]: JSON.stringify(previous) });
const fields = map => map.fields.map(f => f.id);
function tile({ lat, lon }) {
  const index = Math.floor((lat + 90) / 4) * 90 + Math.floor((lon + 180) / 4);
  return '/tiles/' + index + '.json';
}
const jfk = tile(sample('KJFK')), sfo = tile({ lat: 37.619, lon: -122.375 });
const root = '/js/dunya-2712-v1/';
globalThis.irtifaStageGame = true;

async function registry() {
  const { store } = setupPage({ search: link });
  document.baseURI = location.href;
  const archive = gameDirectory();
  let intercept, survey;
  globalThis.fetch = (url, init) => archive.respond(new URL(url).pathname, init.headers?.Range,
    path => intercept?.(path, init.signal));
  const loader = { async loadJSON(path, init) {
    await survey?.(path, init?.signal);
    return JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
  } };
  const { loadMap, MAPS, useMap, mapHooks } = await import('../src/maps/index.js');
  const { openCruiseStore } = await import('../src/flight/long-haul-store.js');
  const slots = (now, backup) => {
    for (const [k, v] of Object.entries(records(now, backup))) store.set(k, v);
    const s = openCruiseStore();
    assert.ok(s.latest && (backup === null || s.backup));
    return s;
  };
  const open = s => loadMap('world', loader, s);
  const timers = new Map();
  let time = 0;
  performance.now = () => time;
  globalThis.setTimeout = (fn, ms) => { timers.set(fn, time + ms); return fn; };
  globalThis.clearTimeout = fn => timers.delete(fn);
  function advance(ms) {
    time += ms;
    for (const [fn, due] of timers) if (due <= time) { timers.delete(fn); fn(); }
  }
  const nav = [];
  mapHooks.setNavData = data => nav.push(data.origin);

  // No preliminary loadMap. The URL's airport reads would never settle.
  // A real but incompatible departure must not publish its spawns either.
  const urlRead = Promise.withResolvers();
  intercept = path => {
    if (path.endsWith('/codes/L.json') || path.endsWith(sfo)) {
      urlRead.resolve(path);
      return new Promise(() => {});
    }
  };
  const first = slots({ ...latest, worldFields: ['YSSY', 'RJTT'] }, { ...saved, worldFields: ['EGLL', 'RJTT'] });
  const original = [...store];
  const opened = await Promise.race([open(first), urlRead.promise.then(path => assert.fail('URL read before save: ' + path))]);
  assert.equal(opened.save, first.backup);
  assert.deepEqual(fields(opened.map), first.backup.worldFields);
  assert.deepEqual([...store], original);
  assert.equal(timers.size, 0);
  assert.equal(archive.reads.filter(p => p === 'manifest.json').length, 1);
  const map = useMap('world');
  assert.equal(map, MAPS.world);
  assert.deepEqual(nav, ['EGLL']);
  const warm = opened.runways;

  // The first transport ignores cancellation and replies while its
  // replacement is still pending. It may neither fill nor evict that read.
  const a = Promise.withResolvers(), b = Promise.withResolvers();
  const late = Promise.withResolvers(), release = Promise.withResolvers();
  let calls = 0;
  intercept = (path, signal) => {
    if (!path.endsWith(jfk)) return;
    if (++calls === 1) { a.resolve(signal); return late.promise; }
    b.resolve(signal);
    return release.promise;
  };
  const pair = slots(), before = [...store], pending = open(pair);
  const stale = await a.promise;
  advance(5999);
  assert.equal(calls, 1);
  assert.equal(stale.aborted, false);
  advance(1);
  const live = await b.promise;
  assert.ok(stale.aborted && !live.aborted);
  await assert.rejects(open(first), /sekmede/);
  assert.ok(!live.aborted, 'a stale opener must not cancel the current backup');
  const duplicate = open(pair);
  assert.equal((await open()).runways, warm, 'a pending replacement does not block the last good map');
  assert.deepEqual([...timers.values()], [8000]);
  assert.equal(map.runways, warm);
  late.resolve();
  await new Promise(setImmediate);
  assert.equal(map.runways, warm);
  release.resolve();
  const chosen = await pending;
  assert.equal((await duplicate).runways, chosen.runways);
  assert.equal(chosen.save, pair.backup);
  assert.deepEqual(fields(map), saved.worldFields);
  assert.equal(chosen.runways, (await open()).runways);
  assert.deepEqual([...store], before);
  assert.equal(calls, 2);
  assert.equal(archive.reads.filter(p => p.endsWith(tile(sample('EGLL')))).length, 1);
  assert.equal(archive.reads.filter(p => p.endsWith('/codes/K.json')).length, 1);
  assert.equal(timers.size, 0);
  assert.ok(pair.write({ ...saved, t: 3 }));
  assert.equal(store.get(older), JSON.stringify(saved), 'a bad primary must not rotate over its backup');

  // Both attempts fail on an uncached tile, even though the installed
  // grid already contains the same departure spawn.
  const request = { ...latest, worldFields: ['EGLL', 'KSFO'] };
  const signals = [], starts = [Promise.withResolvers(), Promise.withResolvers()];
  intercept = (path, signal) => {
    if (!path.endsWith(sfo)) return;
    starts[signals.length].resolve();
    signals.push(signal);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  };
  const unavailable = slots(request, request), kept = [...store], failure = assert.rejects(open(unavailable), /korundu/);
  await starts[0].promise;
  advance(6000);
  await starts[1].promise;
  advance(2000);
  await failure;
  assert.ok(signals.every(s => s.aborted));
  assert.equal(map.runways, chosen.runways);
  assert.equal((await open()).spawns, chosen.spawns);
  assert.deepEqual([...store], kept);
  assert.equal(timers.size, 0);

  const waiting = Promise.withResolvers(), old = Promise.withResolvers();
  intercept = (path, signal) => {
    if (path.endsWith(sfo)) { waiting.resolve(signal); return old.promise; }
  };
  const competing = assert.rejects(open(unavailable), /sekmede/);
  const abandoned = await waiting.promise;
  assert.ok(openCruiseStore().write(latest));
  const newer = [...store];
  window.dispatchEvent(new Ev('storage'));
  await competing;
  assert.ok(abandoned.aborted);
  assert.equal(map.runways, chosen.runways);
  assert.equal(timers.size, 0);
  old.resolve();
  intercept = () => { throw new TypeError('Failed to fetch'); };
  assert.equal((await open(openCruiseStore())).save.t, latest.t, 'warm pair works offline');
  assert.deepEqual([...store], newer);
  await assert.rejects(open(slots(request, null)), /korundu/);
  assert.deepEqual(fields(map), saved.worldFields);
  intercept = null;

  // The regional loader also shares promises. Abort the first airport
  // survey, then let the backup use the cached catalog tile and fresh survey.
  const region = Promise.withResolvers();
  let surveys = 0;
  survey = (path, signal) => {
    if (path === 'data/sf/runways.json' && ++surveys === 1) {
      region.resolve(signal);
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
  };
  const regional = slots(request, { ...request, t: 1 }), launch = open(regional);
  const interrupted = await region.promise;
  advance(6000);
  assert.equal((await launch).save, regional.backup);
  assert.ok(interrupted.aborted);
  assert.equal(surveys, 2);
  intercept = survey = () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(fields((await open(openCruiseStore())).map), request.worldFields, 'regional data also works from cache');

  // The clock starts at loadMap, even before the World chunk is available.
  const cold = await import('../src/maps/index.js?delayed');
  const pendingModule = Promise.withResolvers();
  const load = cold.MAPS.world.load;
  cold.MAPS.world.load = () => pendingModule.promise;
  const expired = assert.rejects(cold.loadMap('world', loader, slots()), /korundu/);
  advance(8000);
  await expired;
  cold.MAPS.world.load = load;
  const retry = await cold.loadMap('world', loader, openCruiseStore());
  pendingModule.resolve(await load());
  await new Promise(setImmediate);
  assert.equal((await cold.loadMap('world', loader)).runways, retry.runways);

  // A normal open already pending for this URL also yields to a resume.
  const linkMap = await import('../src/maps/index.js?link');
  const linkRead = Promise.withResolvers(), finishLink = Promise.withResolvers();
  intercept = (path, signal) => {
    if (path.endsWith('/codes/L.json')) { linkRead.resolve(signal); return finishLink.promise; }
  };
  const oldLink = assert.rejects(linkMap.loadMap('world', loader), { name: 'AbortError' });
  const linkSignal = await linkRead.promise;
  const resumed = await linkMap.loadMap('world', loader, openCruiseStore());
  assert.ok(linkSignal.aborted);
  finishLink.resolve();
  await oldLink;
  assert.equal((await linkMap.loadMap('world', loader)).runways, resumed.runways);
  assert.deepEqual(fields(resumed.map), saved.worldFields);
  assert.equal(timers.size, 0);
  assert.equal(window._l.filter(x => x.t === 'storage').length, 0);

  // A transport that ignores abort must not leave a body open or make
  // the next attempt honour Retry-After from an abandoned request.
  const { stageReader } = await import('../src/maps/world/stage-reader.js');
  const path = '/.cache/world-airports/manifest.json';
  const stopped = new AbortController(), delayed = Promise.withResolvers();
  let reads = 0, closed = false;
  const reader = stageReader({ [path]: ['a'.repeat(24), 0, 1] }, location.href, () => {
    if (++reads === 1) return delayed.promise;
    return new Response(null, { status: 404 });
  });
  const drop = assert.rejects(reader.catalog(path, stopped.signal), { name: 'AbortError' });
  stopped.abort();
  delayed.resolve(new Response(new ReadableStream({ cancel() { closed = true; } }),
    { status: 503, headers: { 'Retry-After': '90' } }));
  await drop;
  assert.ok(closed);
  await assert.rejects(reader.catalog(path), /404/);
  assert.equal(reads, 2);
  console.log('PASS World cold URL bypass, deadlines, cancellation, cache, regional retry and competing tabs');
}

// One page per process, as in page.test.mjs. The real application opens
// its dialog, selects depth and clouds, and restores the actual FDM. The
// page fixture supplies fake graphics/audio devices and the local GLB.
async function pageStart(mode) {
  const { openPage, aircraftGlb, said } = await import('./small-page.mjs');
  const { Group } = await import('three');
  const { default: spec } = await import('../src/aircraft/a320neo/spec.js');
  const { net } = await import('./small-world.mjs');
  const fdm = process.env.GK_FDM || 'js';
  const archive = gameDirectory(), normal = mode === 'link', offline = mode === 'offline';
  const clear = mode === 'clear', invalid = mode === 'invalid', both = mode === 'both';
  const terrain = mode === 'terrain' || invalid;
  const store = records(clear ? { ...latest, weather: saved.weather } : terrain ? { ...latest, mass: spec.mass.empty } : latest,
    clear ? { ...saved, weather: null } : invalid ? { ...saved, mass: spec.mass.empty } : saved);
  globalThis.testTerrain = ctx => ({ focus: ctx.focus, object: new Group(), levelAt: () => 2, getHeight: () => 0,
    ready: Promise.resolve(), isWater: () => false, update() {} });
  registerHooks({ resolve(name, context, next) {
    if (name.endsWith('/world/game-terrain.js')) return { shortCircuit: true, url: 'data:text/javascript,export const createGameTerrain=globalThis.testTerrain' };
    if (name.endsWith('/world/region-stream.js')) return { shortCircuit: true, url: 'data:text/javascript,export const streamRegions=(_,t)=>t' };
    return next(name, context);
  } });
  const query = normal ? '?map=world&from=rjtt&to=yssy&aircraft=a320neo&spawn=WORLD-FINAL-RJTT&telemetry=0' :
    mode === 'silent' ? '?map=world&telemetry=0' : link;
  const page = await openPage(query + '&quality=high&groundOps=0&prewarm=0&fdm=' + fdm + (clear ? '&hava=yagmur&tohum=8' : ''),
    { store, files: { '.glb': aircraftGlb(spec), 'build.json': {} } });
  document.baseURI = location.href;
  const local = fetch;
  let tries = 0, cancelled = 0, urlReads = 0;
  globalThis.fetch = async (url, init) => {
    const { pathname } = new URL(url.url || url, document.baseURI);
    if (!pathname.startsWith(root)) return local(url, init);
    return archive.respond(pathname, init.headers?.Range, path => {
      if (path.endsWith(sfo)) { urlReads++; return new Promise(() => {}); }
      if (offline) throw new TypeError('Failed to fetch');
      if (path.endsWith(jfk) && (++tries === 1 || both) && !terrain) return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => {
          cancelled++;
          if (mode !== 'silent') reject(init.signal.reason);
        }, { once: true });
      });
    });
  };
  if (!normal) {
    await page.until(() => page.find('Uçuşa devam et'), 10);
    // Emulate a card eligible for both paths. No native contexts are used.
    const { detectDevice, probeGpu, preferReversedDepth } = await import('../src/core/gpu-device.js');
    Object.assign(detectDevice(), { tier: 'apple', os: 'mac', gpu: 'Apple GPU' });
    assert.ok(preferReversedDepth(detectDevice()));
    probeGpu().clip = true;
    const context = SmallNode.prototype.getContext;
    SmallNode.prototype.getContext = function (kind, options) {
      const gl = context.call(this, kind, options);
      if (gl && kind === 'webgl2') {
        const get = gl.getExtension;
        gl.getExtension = name => name === 'EXT_clip_control' ? { clipControlEXT() {} } : get(name);
      }
      return gl;
    };
    navigator.onLine = !offline;
    page.find('Uçuşa devam et').click();
  }
  await page.until(() => page.game?.readyAt || document.querySelector('.gkl-failed'), 20);
  const game = page.game;
  assert.equal(urlReads, 0);
  for (const [name, value] of Object.entries(store)) assert.equal(localStorage.getItem(name), value);
  assert.ok(!net.log.some(url => url.includes('/_e?')));
  if (invalid) {
    assert.ok(!game.readyAt && !game.longHaul?.recorder.active);
    assert.match(document.querySelector('.gkl-err-msg').textContent, /doğrulanamadı/);
    return;
  }
  if (offline || both) {
    assert.ok(!game.readyAt && !game.choice && !game.flight && !game.world);
    assert.ok(page.find('Tekrar dene'));
    assert.match(document.querySelector('.gkl-err-msg').textContent, /korundu/);
    if (both) {
      assert.equal(tries, 2);
      assert.equal(cancelled, 2);
      return;
    }
    navigator.onLine = true;
    window.dispatchEvent(new Ev('online'));
    await page.until(() => page.left.length, 2);
    assert.deepEqual(page.left, ['/' + link + '&quality=high&groundOps=0&prewarm=0&fdm=' + fdm]);
    return;
  }
  assert.deepEqual(said.errors, []);
  assert.ok(game.readyAt);
  assert.equal(game.fdm, fdm);
  const { activeMap } = await import('../src/maps/index.js');
  assert.deepEqual(fields(activeMap()), normal ? ['RJTT', 'YSSY'] : saved.worldFields);
  if (normal) return;
  assert.equal(cancelled, terrain ? 0 : 1);
  assert.equal(tries, terrain ? 1 : 2);
  assert.ok(game.paused && game.longHaul.recorder.active && !game.view.onGround);
  assert.equal(game.longHaul.cruise.clock.rate, 1);
  assert.equal(game.spawn.id, saved.spawn);
  assert.equal(game.world.terrain.focus.y, terrain ? latest.y : saved.y);
  assert.equal(game.view.position.y, saved.y);
  assert.deepEqual(game.simHost.model.weatherConfig, clear ? null : saved.weather);
  assert.equal(game.clouds?.kind, clear ? undefined : saved.weather.clouds.kind);
  assert.equal(game.clouds?.seed, clear ? undefined : saved.weather.clouds.seed);
  assert.equal(!!game.depthTarget, clear);
  assert.equal(game.renderer.capabilities.logarithmicDepthBuffer, !clear);
  assert.match(document.querySelector('.gkl-panel').textContent, /Önceki kayıt yüklendi/);
}

if (process.argv[2]) {
  await pageStart(process.argv[2]);
  process.exit(0);   // the page fixture owns a running animation clock
}
await registry();
for (const mode of ['silent', 'clear', 'terrain', 'invalid', 'offline', 'both', 'link'])
  execFileSync(process.execPath, [process.argv[1], mode], { stdio: 'inherit', timeout: 30000 });
console.log('PASS', process.env.GK_FDM || 'js', 'main.js, paused backup, clouds/depth, terrain rollback, reconnect and ordinary link');
