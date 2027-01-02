// Lead-owned entry point of the San Francisco game.
import '../core/old-browsers.js';   // (first)
import { setFlightLivery } from '../net/flight-livery.js';
import * as THREE from 'three';
import '../core/dark-lights.js';   // lights that are off cost nothing per pixel
import '../core/smooth-shadows.js';   // soft shadow edges without grain
import '../core/near-shadows.js';   // and none that fray far from the middle of the map
import { assetData, createAssetLoader, loadAssetVersions, loadBuildInfo, isNetworkError, retryDelay } from '../core/assets.js';
import { loadCode } from '../core/load-code.js';
import { modelSeen, noteModelLoaded, measuredMbps, loadGlbJson, parseSkeleton, rigStandIn, copyVisual } from './aircraft-lod.js';   // LOD-first start (plan #2)
import { createAdaptiveResolution, beforeDrawing } from './adaptive-resolution.js';
import { createLiveQuality } from './live-quality.js';
import { attachWhenReady } from './cockpit-hold.js';
import { createCardTime, createGlTimer } from '../core/card-time.js';
import { prefetchStart } from './menu-prefetch.js';   // the start's common files while the menu is read
import { createFramePacer, PACE } from './frame-pacing.js';   // frame caps, idle / overlay / loading rates (energy)
import { STRIP_BYTES, textureStrips } from '../core/texture-strips.js';
import { preparePanels, prepareAtlases, panelClock, panelFactory, displayLimit } from './flight-deck.js';
import { createSFWorld } from '../world-sf/index.js';
import { NIGHTFX } from '../world-sf/night.js';
import { updateFieldView } from '../world-sf/airfield-night.js';
import { AIRCRAFT, loadAircraftDefinition } from '../aircraft/registry.js';
import { prepareDaylightDeck } from '../aircraft/deck-daylight.js';
import { installInnerGlass } from '../aircraft/inner-glass.js';   // low / medium: a simple canopy from the pilot's seat
import { splitWalls } from '../aircraft/two-walls.js';
import { loadLivery, applyLivery, liverySpec, loadLiveryIndex, defaultLivery } from '../aircraft/livery.js';   // display liveries (local brand assets)
import { loadedSpec } from '../weapons/loaded-spec.js';
import { carriesStores, storesPage } from '../aircraft/display-options.js';
import { createSmoke, SMOKE_COLORS } from './smoke.js';   // display smoke (one instanced draw for every trail)
import { createEngineSmoke } from './engine-smoke.js';   // the J79s' dark exhaust trail (F-4E 2020)
import { createFlares, createFlareLogic, createFlareLight, hasFlares, dispenserPoints, FLARE_MODES } from './flares.js';   // display flares (fighters)
import { createDisplayTip, displayHelp, keyHintDue } from './display-tips.js';   // display liveries: their keys, once + in the F1 help
import { aerialParams } from '../world-sf/environment-atmosphere.js';
import { createFixedWingModel } from '../flight/fixedwing.js';
import { createHelicopterModel } from '../flight/helicopter.js';
import { createInput } from '../flight/input.js';
import { freeCruise } from '../flight/long-haul.js';
import { askToResume, mountCruise } from '../ui/long-haul.js';
import { offerCheckpoint, openCruiseStore, createRecorder } from '../flight/long-haul-store.js';
import { onMap, restoreCruise } from '../flight/long-haul-save.js';
import { createInThreadHost } from '../sim/host.js';   // sim split (docs/arch/sim-split.md): the flight's snapshot + FlightView
import { startWorkerHost } from '../sim/worker-host.js';   // ?sim=worker: the flight model in a Web Worker
// (avionics, the cockpit displays: a chunk of its own, loaded when a cockpit's displays are bound; see avionics())
import { createAudioSystem } from '../audio/index.js';
import { createMenu, createLoadingScreen, createHUD, createCameraRig, createOnboarding } from '../ui/index.js';
import { activeMap, MAPS, pickMap, loadMap, useMap, mapHooks } from '../maps/index.js';   // maps: San Francisco, İstanbul
import { BRIDGES, loadBayMap } from '../ui/baymap.js';
import { AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS } from '../ui/data.js';
import { TOWERS } from '../ui/camera.js';
import { storageGet } from '../ui/util.js';
import { shared } from '../ui/shared.js';
import { createFlightConfirmation } from '../ui/flight-confirm.js';
import { rehearse, rehearseChart } from '../ui/page-rehearsal.js';
import { setNavData } from '../avionics/nav.js';
import { loadSettings } from '../core/settings.js';
import { QUALITY, isQuality, resolveQuality, lowerQuality, setQualityCap, plainPanels as noBlur } from '../core/quality.js';
import { queryNumber } from '../core/url-params.js';   // every numeric ?switch is read clamped (a link can carry any text)
import { detectDevice, probeGpu, preferPairedPanels, preferCockpitFlush, preferReversedDepth, hardwareD3D11, nearFirst, parallelDeck } from '../core/gpu-device.js';
import { switchedOff } from '../core/switches.js';
import { installFloatDepthTarget } from '../core/float-depth-target.js';
import { createGpuGuard, noteGpuFailure } from '../core/gpu-guard.js';          // robustness: context loss, GPU budget
import { readResume, applyResume, clearResume, withoutRecovery, staleRecovery } from '../core/gpu-resume.js';
import { lossPhase } from '../core/loss-context.js';
import { goTo, goToMenu, guardUnload } from '../core/leave.js';
import { onlineHere, inviteUrl } from '../online/where.js';
import { writeChoice } from '../core/start-url.js';
import { reopenWhenBack, siteAnswers } from '../core/reopen.js';
import { startTelemetry, trackFlight, trackFail, setTelemetryMap, trackEvent, telemetryEnabled, setHeartbeatExtras, setEventExtras } from '../core/telemetry.js';
import { createFlightStats } from '../core/flight-stats.js';   // flight summary fields of the gameplay beacons (livery, fuel, flares, crash context)
import { createFlightLog } from '../core/flight-log.js';   // (places flown to, how far and how long)
import { createLegMetrics } from '../core/leg-metrics.js';
import { createPerfProbe } from '../core/perf-telemetry.js';   // performance fields of the statistics (hb / pl / dev)
import { rendererRequest, wrapWebGL, startRenderer, createNodeBackend } from '../core/renderer-backend.js';   // WebGL / WebGPU (node path)
import { createRoute } from '../nav/route.js';     // navigation hook: route planning + LNAV (src/nav)
import { createNavMap } from '../ui/map.js';       // navigation hook: big map (J / minimap click)
import { RECEIVERS, askedInVain, createRefusals, listens, onCall, whyNone } from '../refuel/refusals.js';   // a tanker asked for that cannot come, or not yet
import { runDeviceGate, showInAppFailure, handoffFrom } from '../ui/touch-gate.js';   // mobile hook: weak / unsupported device gate
import { inAppBrowser, pointerTag } from '../ui/touch-env.js';
import { createTouchControls } from '../ui/touch.js';          // mobile hook: on-screen controls (phones / tablets)
import { setShadowRenderer } from '../core/shadow-proxy.js';
import { batchRigCasters, unbatchRigCasters } from '../core/rig-shadow-batch.js';
import { batchRigParts } from '../core/rig-draw-batch.js';
import { batchLamps } from '../core/rig-lamps.js';
import { compileAll, inTime } from '../core/shadow-programs.js';
import { panelSample } from '../refuel/panel.js';   // (here and not asked for later: runtime.js needs the same file, and one lost request would take the tanker away for the flight)
import { sendLightsOnce } from '../core/light-uniforms.js';
import { textureEncoder, encoderReport } from '../core/gpu-bc.js';
import { restDecoders } from '../core/decoder-rest.js';
import { directStart } from './direct-start.js';
import { cloudsWanted } from '../world-sf/clouds-gate.js';   // ?hava=: volumetric clouds, desktops only (docs/visual/hava.md)
import { $t } from '../i18n/index.js';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');
const uiRoot = document.getElementById('ui');
const hudRoot = document.getElementById('hud');
// mobile hook (src/ui/touch-gate.js): a device that cannot run the game gets the "bilgisayardan gir" screen before the
// renderer and the world exist (no WebGL 2 never continues; weak phones may choose "Yine de dene")
await runDeviceGate(uiRoot);

// ---- settings / quality ----
let settings = loadSettings();
// robustness hook: a flight saved before a graphics failure (?resume=1 reload, or this tab died mid-flight)
let resume = readResume(params);
/** The way out of a graphics failure leaves the address once it has served (src/core/gpu-resume.js). */
function forgetRecovery() { const s = withoutRecovery(location.search); if (s !== null) history.replaceState(history.state, '', location.pathname + s); }
if (staleRecovery(params, resume)) { for (const k of ['resume', 'gfx', 'quality', 'pr']) params.delete(k); forgetRecovery(); }   // (a tab from last week: the player's own quality again)
if (isQuality(params.get('quality'))) settings.quality = params.get('quality');   // ?quality=low|medium|high|ultra
if (resume && resume.crash) {   // the previous page of this tab died without unloading: treat it as a GPU failure too
  if (noteGpuFailure() >= 3) resume = null;   // it keeps dying: start normally (menu / direct link) instead
  else {
    const lower = lowerQuality(settings.quality) || 'low'; settings.quality = lower;
    if (detectDevice().kind !== 'desktop') setQualityCap(lower);   // a lasting cap only where memory kills are real (phones/tablets)
  }
}
const cruiseStore = openCruiseStore();
let savedCruise = null, cruiseMap = null, cruiseError = null;
function savedWeather(save, target = params) {
  const clouds = save.weather?.clouds;
  target.set('hava', clouds?.kind || 'acik');
  if (clouds) target.set('tohum', String(clouds.seed));
  else target.delete('tohum');
  return target;
}
if ((!resume || resume.longHaulUsed) && offerCheckpoint(params, cruiseStore.latest)) {
  const proceed = await askToResume(uiRoot, cruiseStore.latest, cruiseStore.recovered);
  resume = null;
  clearResume();
  if (proceed && (cruiseStore.latest.map === 'world' || cruiseStore.current())) savedCruise = cruiseStore.latest;
  else if (!proceed) cruiseStore.clear();
}
let quality = shared.quality = resolveQuality(isQuality(settings.quality) ? settings.quality : 'high');   // preset + device caps (src/core/quality.js)
// phones: no backdrop blur behind the HUD / menus (index.html; ?blur=1 / ?blur=0 force it on / off)
if (params.get('blur') === '0' || (quality.deviceClass === 'phone' && params.get('blur') !== '1')) document.documentElement.classList.add('gk-noblur');
// Each layer of the page is a surface of its own in the browser's graphics process, two or three times over, and the game's meter
// does not see it. Phones and tablets: the flight's display is not kept drawn under the menu and the loading screen (43 MB on an iPad's screen).
const handheld = quality.deviceClass === 'phone' || quality.deviceClass === 'tablet';
if (handheld) hudRoot.style.visibility = 'hidden';
// maps hook (src/maps/index.js): ?map=, a deep link's mission / spawn, a resumed flight, else the menu's last choice
let mapId = savedCruise?.map || pickMap(params, resume);
setTelemetryMap(mapId);
Object.assign(mapHooks, { BRIDGES, AIRPORTS, AIRPORT_ORDER, TIPS, TOUCH_TIPS, TOWERS, setNavData });   // tables a map module switches over

// A World save owns the first airport selection, before URL defaults and
// before the renderer chooses its depth buffer. Only regional JSON is
// needed here, using the same versioning and retries as createAssetLoader.
if (savedCruise?.map === 'world') {
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  status.textContent = $t('Kayıtlı uçuşun meydanları yükleniyor…');
  Object.assign(status.style, { position: 'absolute', inset: '0', display: 'grid', placeItems: 'center', color: 'white' });
  uiRoot.appendChild(status);
  try {
    cruiseMap = await loadMap(mapId, { loadJSON: (url, init) => assetData(url, 'json', init) }, cruiseStore);
    savedCruise = cruiseMap.save;
  } catch (error) {
    cruiseError = error;   // use the normal retry / reconnect screen in start()
  } finally { status.remove(); }
}
if (savedCruise) savedWeather(savedCruise);
// A later terrain rollback can only use the already selected grid. Keep
// log depth available if that record alone would draw clouds.
const previousCruise = cruiseMap && savedCruise !== cruiseStore.backup ? cruiseStore.backup : null;
const terrainBackup = previousCruise?.worldFields && previousCruise.worldFields.length === savedCruise.worldFields.length &&
  previousCruise.worldFields.every((id, i) => id === savedCruise.worldFields[i]) ? previousCruise : null;

// ---- renderer ----
// renderer backend (src/core/renderer-backend.js): WebGLRenderer on index.html (unchanged); WebGPURenderer + TSL on the
// node page gpu.html (?renderer=webgl2n: its WebGL2 backend), created asynchronously
const rendererKind = rendererRequest(params, THREE);
const maskMode = rendererKind === 'webgl' ? params.get('deckmask') : null;
// Reversed z in a float depth target (src/core/float-depth-target.js) where it draws faster than log depth: every hardware card behind
// Direct3D 11, Macs with an Apple chip. Not with the clouds (they read the log depth back) or the stencil mask (the target has none). ?depth=rz | log asks for one.
const needsCloudDepth = (query) => cloudsWanted({ params: query, quality, device: detectDevice(), webgl: true });
const backupClouds = terrainBackup && needsCloudDepth(savedWeather(terrainBackup, new URLSearchParams()));
const reversedZ = rendererKind === 'webgl' && maskMode !== '1' && probeGpu().clip && (params.get('depth') === 'rz' || (params.get('depth') !== 'log' &&
  preferReversedDepth(detectDevice()) && !needsCloudDepth(params) && !backupClouds));
if (params.get('depth') === 'rz' && !reversedZ) console.info('[app] depth=rz: not available here, log depth');
const backend = rendererKind === 'webgl'
  ? wrapWebGL(await startRenderer(() => reversedZ
    ? new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, reversedDepthBuffer: true, powerPreference: 'high-performance' })
    : new THREE.WebGLRenderer({ antialias: quality.antialias, logarithmicDepthBuffer: true, stencil: maskMode === '1', powerPreference: 'high-performance' })))
  : await createNodeBackend({ request: rendererKind, antialias: quality.antialias, powerPreference: 'high-performance',
    timestamps: params.get('gputime') === '1' || (telemetryEnabled() && params.get('perftel') !== '0') });
const renderer = backend.renderer;
if (rendererKind === 'webgl') renderer.debug.checkShaderErrors = false;   // (three reads three logs back per program, each a wait for the graphics process; warm-queue.js reports a failed link)
const submitCockpit = rendererKind === 'webgl' && !reversedZ && preferCockpitFlush(detectDevice());
const depthTarget = reversedZ ? installFloatDepthTarget(renderer, { samples: quality.antialias ? 4 : 0 }) : null;
if (!backend.isNode) setShadowRenderer(renderer);   // (shadow-only proxies of the rigs, src/core/shadow-proxy.js)
const lightsOnce = backend.isNode || params.get('once') === '0' || switchedOff('lights', detectDevice()) ? null : sendLightsOnce(renderer);   // (?once=0: three hands the lights over with every program change)
// (the texture encoder's programs compile while the menu is read; the world's first pictures waited for them. Only where the browser compiles beside the page: without the extension, Firefox, asking for the result holds the empty page up)
if (!backend.isNode && renderer.extensions.has('KHR_parallel_shader_compile')) textureEncoder(renderer, quality).catch(() => {});
// Dynamic resolution: start at min(display pixel ratio, preset cap) and step down when the frame rate drops
// (weak GPUs, Retina over downtown), stepping back up after a sustained smooth period. ?pr=<n> pins it.
let maxPixelRatio, minPixelRatio;
function pixelRatioLimits() {
  // (?pr=0 / abc / -1 left a 0 × 0 or 300 × 150 canvas, ?pr=100 a canvas no GPU can hold: clamped to 0.25–3, not a number → ignored)
  const pinned = queryNumber(params, 'pr', null, 0.25, 3);
  maxPixelRatio = pinned ?? Math.min(window.devicePixelRatio, quality.pixelRatioMax);
  // floor: 60 % of the start, at least 0.6, or the preset's own floor (quality.js pixelRatioMin: software rasterizers 0.5)
  minPixelRatio = pinned ?? Math.min(maxPixelRatio, Math.max(quality.pixelRatioMin ?? 0.6, maxPixelRatio * 0.6));
}
pixelRatioLimits();
// what a flight frame takes on the card, where the browser tells (?cardtime=0: not asked)
let cardTimer = null;
try { if (params.get('cardtime') !== '0' && !switchedOff('cardtime', detectDevice())) cardTimer = backend.createGpuTimer(createGlTimer); } catch { /* unknown */ }
const card = createCardTime(cardTimer);
renderer.domElement.addEventListener('webglcontextlost', () => card.lost(), false);
const canvasSize = beforeDrawing((v) => { renderer.setPixelRatio(v); card.forget(); });   // (never after a frame was drawn: the player saw an empty one)
const resolution = createAdaptiveResolution({ limits: () => ({ min: minPixelRatio, max: maxPixelRatio }), apply: canvasSize.set,
  // (once per preset: fewer pixels cannot hold the frame rate; a changed preset starts whole again)
  onStuck: () => { if (state.world && state.world.setQuality) { state.lighter = true; liveQuality.show(quality); pacer.retry(performance.now()); } },
  onFits: (first) => pacer.retry(performance.now(), 0, first) });
renderer.setPixelRatio(resolution.pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = quality.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
if (backend.isNode) backend.prepareScene(scene);   // (node path: the WebGL fog parameter block is not a fog there)
// Light stand-ins while the world loads: every aircraft brings a landing SpotLight and main.js a cockpit PointLight, but
// only once its model is loaded, after the world's layers have compiled their shaders (city, airports ... precompile at
// creation). Three.js keys programs by light counts, so those programs were compiled again after the start (e.g. the
// city's far material ~1 s into the flight). Same counts from the first shader on; removed when the aircraft's own
// lights are in the scene (prepareAircraft). Nothing is drawn while they exist (frame pacing: no draws while loading).
const lightStandIns = [new THREE.SpotLight(0xffffff, 0), new THREE.PointLight(0xffffff, 0)];
for (const l of lightStandIns) { scene.add(l); if (l.target) scene.add(l.target); }
// the flares' light (desktop): in the scene from the start, whatever the aircraft, so the light count never changes
const flareLight = quality.deviceClass === 'phone' ? null : createFlareLight();
if (flareLight) scene.add(flareLight);
// far plane 80 km (?far=<m> for draw-distance experiments; the sky dome and aerial perspective follow it)
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, queryNumber(params, 'far', 80000, 5000, 400000));
scene.add(camera);
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!(w > 1 && h > 1)) return;   // robustness: transient 0-size viewports (iOS rotation, hidden tabs) keep the last size
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  resizedUnderCover = true;   // (setSize clears the canvas: under the open map, where nothing is drawn, one frame is)
}
let resizedUnderCover = false;
window.addEventListener('resize', onResize);
// iOS / iPadOS report the new size late after a rotation: measure again once the viewport has settled
window.addEventListener('orientationchange', () => { setTimeout(onResize, 250); setTimeout(onResize, 800); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);

const loader = createAssetLoader(renderer);
// robustness hook (src/core/gpu-guard.js): context loss → save + reload one step lower into the same flight; GPU budget
// monitor; GLB texture downscale / release policy; `gfx` telemetry
let gpu = null;
loader.gltf.register(() => gpu.plugin());
let decoders = null;
if (quality.deviceClass === 'phone' || quality.deviceClass === 'tablet') { loader.draco.setWorkerLimit(2); decoders = restDecoders(loader); }   // fewer decoder WASM heaps on mobile, one of each in flight, none while nothing is decoded
const confirmFlight = createFlightConfirmation(window);
const input = createInput(window);
input.setPadActions(false);   // (the menu has no use for a pad: START paused the flight to come, → changed the HUD for good)
const audio = createAudioSystem({ camera });
const hud = createHUD(hudRoot, () => input.trigger('reset'));
// onboarding hook (src/ui/tutorial.js): first-flight tutorial / key card / hints; "Eğitimi yeniden başlat" resets the flight
const onboarding = createOnboarding(hudRoot, { input, hud, restart: () => { if (state.flight) resetFlight(); } });

const threadHost = createInThreadHost();
let simHost = threadHost;   // sim split: in-thread host (the model is still stepped here, below)
// ?sim=worker (docs/arch/sim-split.md "Worker host"): the model runs in a worker once the world is known; the in-thread
// host stays the fallback (a world the feed cannot mirror, no Worker, a worker that fails to start)
const SIM_WORKER = new URLSearchParams(location.search).get('sim') === 'worker' && typeof Worker === 'function';
let workerHost = null, workerWorld = null;
// ?fdm=wasm (docs/arch/rust-core.md "Game-side adapter"): the flight models on the Rust core (src/flight/wasm-model.js),
// in either host. The module is compiled once at startup (the worker gets the same Module); the in-thread core is
// instantiated only when a model is built here. A core that does not load leaves the JS models (__game.fdm says which).
const FDM_WASM = params.get('fdm') === 'wasm';
const fdmCore = FDM_WASM ? compileFdm() : null;   // Promise<{ module } | { error }>: never rejects
let fdmThread = null;                               // Promise<{ fixedWing, helicopter } | { error }>, once
async function compileFdm() {
  // the publish build names its content-hashed copy (tools/build/bundle.mjs define; '' = a build without one)
  const built = globalThis.__GK_FDM_WASM__;
  if (built === '') return { error: new Error('this build ships no WASM flight core') };
  const url = typeof built === 'string' ? new URL(`../../js/${built}`, import.meta.url)
    : new URL('../../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url);
  try {
    const res = await fetch(url, AbortSignal.timeout ? { signal: AbortSignal.timeout(10000) } : undefined);
    if (!res.ok) throw new Error(`${url.pathname}: HTTP ${res.status}${typeof built === 'string' ? '' : ' (build it: cd rust && cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math)'}`);
    return { module: await WebAssembly.compile(await res.arrayBuffer()) };
  } catch (e) { return { error: e && e.name === 'TimeoutError' ? new Error(`${url.pathname}: no answer in 10 s`) : e }; }
}
function threadFactories(module) {
  return fdmThread || (fdmThread = loadCode(() => import('../flight/wasm-load.js')).then((m) => m.loadWasmFactories(module)).catch((e) => ({ error: e })));
}
/** The flight model in use and why it is not the one asked for (console, HUD once the flight shows). */
function noteFdm(kind, reason) {
  state.fdm = kind; state.fdmReason = reason ? String(reason.message || reason) : undefined;
  if (!FDM_WASM) return;
  if (kind === 'wasm') console.info('[fdm] WASM core');
  else console.warn('[fdm] ?fdm=wasm: the JS flight model is used', reason);   // (the HUD line: after loading.hide())
}
/** In-thread WASM model whose core failed (a trap, a world callback thrown through it): reload on the JS model. */
function fdmFailed(e) {
  if (state.fdm !== 'wasm' || simHost.kind === 'worker' || state.leaving) return false;
  const f = state.flight;
  if (!((f && f.poisoned) || e instanceof WebAssembly.RuntimeError || (e && (e.name === 'RangeError' || e.name === 'InternalError')))) return false;
  console.error('[fdm] the WASM core failed: reloading on the JS model', e);
  state.halted = true; audio.setPaused(true);
  hud.showMessage($t('WASM uçuş modeli durdu: JS modeliyle yeniden yükleniyor'), 3000);
  const u = new URL(location.href); u.searchParams.delete('fdm');
  setTimeout(() => { state.leaving = true; location.replace(u.href); }, 1500);
  return true;
}
// (a core call outside simulate's step — frame(), a command, a reset from the loop or an input handler — that trapped
// or poisoned the model: the same reload. Page-wide, so only a WASM trap or a poisoned model, not any RangeError)
if (FDM_WASM) window.addEventListener('error', (ev) => {
  const f = state.flight;
  if (!state.halted && (ev.error instanceof WebAssembly.RuntimeError || (f && f.poisoned))) fdmFailed(ev.error);
});
const failHostSent = { mode: undefined, hold: undefined };
const state = { world: null, def: null, rig: null, flight: null, displays: [], paused: false, hudVisible: true, helpVisible: false, crashTimer: 0, spawn: null, userMuted: false,
  standIn: null, upgrade: null, warming: false, texQueue: [], deckReady: null, deckStrips: null };
const liveQuality = createLiveQuality({ renderer, scene, camera, state, quality, links: !backend.isNode && params.get('qlink') !== '0',
  rigs: () => { rigShadowProxies(state.rig); rigShadowProxies(state.upgrade?.rig); }, shadowsChanged: () => { shadowTarget().needsUpdate = true; } });
state.input = input;
state.onboarding = onboarding;   // test hook
window.__game = state;
state.lightsOnce = lightsOnce;   // (test hook: .on)
state.simHost = simHost;   // test hook (sim split)
// navigation hook: one route for the session (kept across resets and aircraft changes; the flight model flies it with
// its autopilot), the big map over the running game (J or a click on the minimap), the route on the minimap
const navRoute = createRoute();
const navMap = createNavMap({ hud, route: navRoute });
hud.setNavMap({ open: (src) => navMap.open(src), overlay: navMap.drawMinimapOverlay });
Object.assign(state, { navRoute, navMap });   // test hooks
// mobile hook (src/ui/touch.js): stick, throttle slider and buttons on touch devices (nothing is built on desktops)
const touchUI = createTouchControls(hud.element, { input, hud, getState: () => ({ flying: !!(state.flight && state.readyAt), paused: state.pauseAfterConfirm ?? state.paused, mapOpen: navMap.isOpen, online: !!state.online }) });
state.touch = touchUI;   // test hook

let loading = null;   // loading screen (also used by startFailed)
// missions hook (src/missions/**, CONTRACTS-SF.md §12): the mission runtime is its own lazily loaded chunk (nothing is
// loaded for free flight); the landing score card (src/ui/landing.js) is a small module loaded after the menu
let missionMod = null, landing = null, landingP = null;
let controlOwner = null;   // the mission, or a free-flight ground operation while active
// free-flight challenges hook (src/missions/ff-runtime.js, CONTRACTS-SF.md §12.1): the missions' objectives detected while
// flying freely, the "Görevler" panel (Enter / GÖREV); its own chunk, imported when the main thread is idle after the
// first playable frame; never in mission mode
let ffc = null, ffcLoading = false;
function flightShortcuts() {
  const rows = [];
  if (state.refuel) rows.push(...state.refuel.shortcuts);
  if (ffc && ffc.panel) rows.push({ keys:'Enter', touch:$t('GÖREV'), label:$t('Serbest uçuş görevleri listesini aç veya kapat') });
  if (state.def?.spec.load) rows.push({ keys: 'F6', label: $t('Kokpit ekranında takılı yükler: aç / kapat') });
  if (state.weapons) {
    rows.push({ keys: 'F7', touch: $t('Mühimmat'), label: $t('Sıradaki mühimmat') });
    rows.push({ keys: 'F8', touch: $t('KİLİT'), label: $t('Eğitim hedefine kilitlen veya hedef değiştir') });
    rows.push({ keys: 'Backspace', touch: $t('ATEŞ') + ' / ' + $t('BIRAK'), label: $t('Füze ateşle veya bomba bırak') });
    rows.push({ keys: 'F7 · Backspace', touch: $t('TOP','weapon'), label: $t('Topu seç ve seri atış için basılı tut') });
    rows.push({ keys: 'F9', touch: $t('ÜSSE DÖN'), label: $t('Mühimmat bitince en yakın askerî üsten ikmal iste') });
  }
  if (state.online?.combat) {
    rows.push({ keys: '1', touch: $t('TOP','weapon'), label: $t('Online · seri top atışı için basılı tut') });
    rows.push({ keys: 'Backspace', touch: $t('FÜZE'), label: $t('Online · öndeki rakibe füze at') });
  }
  input.setExtraBindings(rows);
}
// the cockpit's stores page (src/avionics/stores-page.js), only while something is carried
addEventListener('keydown', (e) => {
  if (e.code !== 'F6' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !state.def?.spec.load || !state.readyAt) return;
  e.preventDefault();
  storesPage.on = !storesPage.on;
  if (cameraRig.view !== 'cockpit') hud.showMessage(storesPage.on ? $t('Kokpit ekranında takılı yükler açıldı') : $t('Kokpit ekranında takılı yükler kapandı'), 3000);   // (from outside nothing else shows it)
});

function prepareRefuel() {
  // A personal activity in free flight only. Do not delay the initial frame
  // or request either GLB until the player calls the tanker.
  state.noRefuel = createRefusals(state.def.id);   // (statistics: asked for, but not to be had)
  state.noRefuelWhy = whyNone(state, shared.retentionIntent);
  state.refuelSoon = null;
  if (state.def.spec.category !== 'fighter' || state.mission || state.duel || shared.retentionIntent) return;
  const view = state.view;
  state.refuelSoon = onCall({
    able: RECEIVERS.has(state.def.id),
    load: () => loadCode(() => import('../refuel/runtime.js')).then(({createRefuel}) => {
      if (view !== state.view || state.leaving || state.halted) return null;
      state.refuel = createRefuel({state, scene, loader, hud, camera, input, navMap, refused: state.noRefuel});
      flightShortcuts();
      return state.refuel;
    }),
    say: (text, ms) => hud.showMessage(text, ms),
    failed: (e, called) => { if (state.noRefuelWhy === 'wait') state.noRefuelWhy = 'load'; if (called) askedInVain(state, navMap.isOpen); if (!isNetworkError(e)) console.warn('[refuel]',e); },
  });
  inQuiet(state.refuelSoon.begin);
}

function loadChallenges() {
  if (state.online || ffc || ffcLoading || state.mission || state.halted || params.get('ffc') === '0') return;
  ffcLoading = true;
  const go = () => loadCode(() => import('../missions/ff-runtime.js')).then(async (m) => {
    await landingP;
    const set = await m.loadChallengeSet(mapId, state.world && state.world.runways);   // maps hook: the map's challenges (none yet: no panel)
    if (state.mission || ffc || !state.flight) return;
    if (!set) { ffc = m.createFreeDay({ state, hud, landing, touch: touchUI.active }); return; }   // (a free flight there counts for the day's streak all the same)
    ffc = m.createFreeFlightChallenges({
      state, scene, camera, hud, landing, touch: touchUI.active, aircraft: state.aircraftId, set,
      onFinal: legMetrics?.seekFinal,
      leave: (url) => { state.leaving = true; clearResume(); goTo(url); },   // (no "leave the page?" prompt)
      compile: (obj) => inTime(renderer.compileAsync(obj, camera, scene)),
      canToggle: () => !state.paused && !state.helpVisible && !navMap.isOpen,
    });
    state.ffc = ffc;   // test hook
    flightShortcuts();
  }).catch((e) => { if (!isNetworkError(e)) console.warn('[challenges]', e); ffcLoading = false; });
  inQuiet(go);
}
/** Not among the first frames of a flight, where the world arrives. */
function inQuiet(go) { afterFrames(20, () => { if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1000); }); }
async function planMissionFor(req, runways, map) {
  try { missionMod = await loadCode(() => import('../missions/runtime.js')); return await missionMod.planMission(req, runways, map); } catch (e) {
    if (isNetworkError(e)) throw e;
    console.warn('[missions] cannot start', req && req.id, e);
    return null;
  }
}
const aircraftShort = () => (state.def ? String(state.def.name || state.def.id).replace(/^(Airbus|Boeing) /, '').replace(/ (Fighting Falcon|Raptor|Black Hawk)$/, '') : '');
function loadLandingCard() {
  landingP = loadCode(() => import('../ui/landing.js')).then((m) => {
    landing = m.createLandingCard({ hud, getWorld: () => state.world, airports: AIRPORTS, resetFlight, openRoute: () => navMap.open('land'),
      onArrival: choice => legMetrics?.arrival(choice),
      gateLabel: icao => state.groundOps?.label(icao, true),
      canAct: () => !state.paused && !state.helpVisible && !navMap.isOpen,
      prepareShare: (card) => loadCode(() => import('../ui/share.js')).then((x) => x.prepareLanding(card, { aircraft: aircraftShort(), map: MAPS[mapId] })) });
    state.landing = landing;   // test hook
    if (telemetryOn) landing.onResult(card => legMetrics?.landing(card));
    if (state.flight) landing.attach(state.view, state.def);   // (sim split: the score card reads the snapshot)
    return landing;
  }).catch((e) => { console.warn('[landing]', e); landingP = null; return null; });   // (null: a touchdown is told in one line instead, bindFlightEvents)
  return landingP;
}
function checkCruiseMap() {
  if (cruiseMap && (!cruiseStore.current() || cruiseMap.map.runways !== cruiseMap.runways)) {
    throw new Error($t('Kayıt veya seçilen meydanlar değişti. Yeniden dene.'));
  }
}

async function prepareClouds() {
  const sky = cloudsWanted({ params, quality, device: detectDevice(), webgl: rendererKind === 'webgl' && !reversedZ && maskMode === null });
  if (!sky) return;
  // Checkpoints store the full signed seed, URL seeds are normalized.
  if (cruiseMap) sky.seed = savedCruise.weather.clouds.seed;
  try {
    const { installClouds } = await loadCode(() => import('../world-sf/clouds.js'));
    state.clouds = installClouds({ renderer, state, wanted: sky, params, fine: quality.id === 'ultra' });
    // Restore set the complete weather, including the initial cloud share.
    // Later visibility changes keep the winds and gusts of that flight.
    if (cruiseMap) state.clouds.fly?.({ setWeather({ clouds }) {
      const weather = state.simHost.model.weatherConfig;
      if (state.readyAt && weather?.clouds)
        state.view.setWeather({ ...weather, clouds: { ...weather.clouds, share: clouds.share } });
    } });
  } catch (e) { console.warn('[clouds] not available', e); }
}

async function start() {
  if (cruiseError) throw cruiseError;
  await loadAssetVersions();   // CONTRACTS-SF.md §9: version map before any asset request (menu thumbnails too)
  let { runways, spawns, map } = cruiseMap || await loadMap(mapId, loader);
  checkCruiseMap();
  let choice, plan = null;
  const room = onlineHere() ? params.get('oda') : null;
  const direct = AIRCRAFT.find((a) => a.id === params.get('aircraft'));   // ?aircraft=<id>&spawn=<id> skips the menu
  const resumed = savedCruise || (resume && AIRCRAFT.some((a) => a.id === resume.aircraft) ? resume : null);   // robustness hook: same flight
  const missionReq = !resumed && params.get('mission') ? { id: params.get('mission'), daily: params.get('daily') } : null;   // missions hook: ?mission=<id>(&daily=YYYYMMDD)
  if (missionReq) plan = await planMissionFor(missionReq, runways, mapId);
  // (in the menu when it stands: the browser's drawing waits 0.2 s for this once)
  if (!handheld && params.get('prewarm') !== '0') setTimeout(() => rehearseChart(uiRoot).catch(() => {}), direct || resumed || plan ? 0 : 1500);
  if (resumed) choice = { aircraftId: resumed.aircraft, spawnId: spawns.some((s) => s.id === resumed.spawn) ? resumed.spawn : spawns[0].id, livery: resumed.livery || '', stores: resumed.stores || '', ammo: resumed.ammo };
  else if (plan) choice = { aircraftId: plan.aircraft, spawnId: plan.spawn.id, mission: missionReq };
  else if (params.get('mode') === 'dogfight') {
    const { arenaChoice } = await loadCode(() => import('../duel/areas.js'));
    const d = arenaChoice(mapId, params.get('aircraft'), params.get('difficulty'), params.get('city') || params.get('spawn'));
    choice = { ...d, duel:d.level, duelAmmo:params.get('ammo'), round:params.get('round'), fuel:'unlimited' };
  }
  else if (room) {   // online hook (src/online/, docs/arch/online.md): an invitation
    choice = await loadCode(() => import('../online/lobby.js')).then((m) => m.enterRoom({ room, aircraftId: params.get('aircraft'), loader }));
    if (!choice) { goToMenu(); await new Promise(() => {}); }
  }
  else if (direct) choice = { aircraftId: direct.id, spawnId: directStart({ map, spawns, runways }, direct, params, (q) => history.replaceState(history.state, '', location.pathname + q + location.hash)), livery: params.has('livery') ? params.get('livery') : null, stores: params.get('stores') || '', ammo: params.get('ammo') };
  else {
    let stop = null;
    const load = (id) => { if (stop && id !== mapId) { stop(); stop = null; } return loadMap(id, loader); };   // (another map is looked at)
    const menu = createMenu(uiRoot, { aircraft: AIRCRAFT, spawns, maps: { id: mapId, list: Object.values(MAPS), load } });
    // (what every start on this map needs comes while the menu is read: slow desktop lines only)
    if (mapId !== 'world' && !navigator.connection?.saveData && slowLine()) { state.slowLine = true; stop = prefetchStart(map); }
    choice = await menu;
    if (stop && choice.map && choice.map !== mapId) stop();   // (a challenge on another map comes without that look)
  }
  if (choice.map && (choice.map !== mapId || choice.map === 'world')) ({ runways, spawns, map } = await loadMap(mapId = choice.map, loader));   // the menu's map choice
  useMap(mapId);
  setTelemetryMap(mapId);
  if (!plan && choice.mission) {   // missions hook: "Görevler" in the menu — the mission picks the aircraft and the start
    plan = await planMissionFor(choice.mission, runways, mapId);
    if (plan) choice = { ...choice, aircraftId: plan.aircraft, spawnId: plan.spawn.id }; else delete choice.mission;
  }
  const back = room && resumed && !savedCruise && !choice.online ? await loadCode(() => import('../online/lobby.js')).then((m) => m.rejoin(room)) : null;
  const entered = choice.online, roomClient = entered || back?.client;
  if (roomClient && mapId === 'world') map.utm.fixOrigin?.();
  delete choice.online;   // (state.choice is saved as text)
  audio.start();
  // night (environment.js): a night mission, the menu's "Gece" (free flight), a resumed night flight; ?night=1 links too.
  // Every map has a ground light map (assets/<map>/terrain/night_lights.png).
  state.night = resumed ? !!resumed.night : plan ? !!plan.mission.night : typeof choice.night === 'boolean' ? choice.night : params.get('night') === '1';
  if (entered) history.replaceState(history.state, '', inviteUrl({ room: roomClient.room, map: mapId, route: roomClient.start?.route, night: state.night }));   // (a page loaded again, also from a loading error, finds its room; a resumed one has it there, and its place with it)
  // fuel (the menu's "Yakıt"): "Sınırsız" holds the fuel (and mass) where the flight starts; free flight only (a mission
  // flies with real fuel), a resumed flight keeps it, ?fuel=unlimited links too (src/sim/view.js setUnlimitedFuel)
  state.fuelUnlimited = resumed ? !!resumed.fuelUnlimited : plan ? false : (choice.fuel ? choice.fuel === 'unlimited' : params.get('fuel') === 'unlimited');
  state.choice = { ...choice, map: mapId };
  state.missionResumed = !!(resumed && resumed.mi);   // (a mission resumed after a graphics failure flies on as free flight)
  state.plan = plan;   // (its sun, its flares)
  if (!choice.duel) loadLandingCard();   // missions hook: landing score card (free flight and missions)
  let spawn = choice.duel ? choice.spawn : plan ? plan.spawn : spawns.find((s) => s.id === choice.spawnId) || spawns[0];
  state.spawn = spawn;

  loading = createLoadingScreen(uiRoot);
  plainPanels();
  const t0 = performance.now();
  state.t0 = t0;
  // the aircraft is built while the world loads (its lights and materials are then part of the scene the loading frames
  // compile): the full model, or on a cold start its LOD stand-in with the full model after the first frame
  // A direct flight-deck link must open on the real panels, even on a cold runway start.
  const openDeck = !!direct && !resumed && !plan && params.get('view') === 'cockpit';
  // Build an intercontinental chart while the aircraft and region stream.
  const routeBackdrop = map.routeChart?.();
  // The mountains along the way, before the world reads the runway ends (it waits a few seconds at most).
  const reliefP = !spawn.final && !plan && !choice.duel && map.module?.prepareRoute?.(choice.aircraftId);
  const armed = !roomClient || roomClient.players.find((p) => p.slot === roomClient.slot)?.mode === 'armed';   // (in a room only an armed aircraft takes the chosen load)
  const aircraftP = prepareAircraft(choice.aircraftId, { lodOk: !openDeck && !resumed && !choice.duel, airborne: !!spawn.altitude, restoring: !!resumed, livery: plan && plan.livery != null ? plan.livery : choice.livery || (plan && plan.paint) || choice.livery, bare: roomClient ? !armed : !!(plan && (plan.mission.tribute || plan.mission.memory)),
    stores: plan || choice.duel || !armed ? '' : choice.stores || '',
    combat: !!roomClient?.combat, ammo: roomClient || plan || choice.duel ? 'limited' : choice.ammo });   // (plan.paint: instead of the standard paint only)
  aircraftP.catch(() => {});   // (awaited below, after the world)
  await reliefP;
  if (!state.world) {
    // A cruise save can be hundreds of kilometres from any airport.
    // Prime its own relief before the restore validates ground clearance.
    const focus = resumed && (!savedCruise || onMap(savedCruise, map))
      ? { x: resumed.x, z: resumed.z, ...(savedCruise && map.id === 'world' && { y: savedCruise.y, airborne: true }) }
      : { x: spawn.x, z: spawn.z, y: spawn.altitude, airborne: spawn.airborne, final: spawn.final };
    const madeFor = quality;
    state.world = await createSFWorld({ scene, renderer, camera, loader, quality, focus, onProgress: (p, t) => loading.setProgress(p * 0.8, t), map, runways: map.module ? runways : null, night: state.night, sun: plan?.mission.sun, air: plan?.mission.air, slowLine: state.slowLine ||= slowLine(),
      lights: !backend.isNode && (params.get('link') ?? (quality.deviceClass === 'desktop' && !switchedOff('link', detectDevice()) ? '1' : '0')) === '1' ? aircraftP : null,
      player: () => (state.view || state.flight)?.position });   // (what is solid and comes late waits until the aircraft is elsewhere)
    if (quality !== madeFor) liveQuality.show(quality);   // (picked while the world was being made)
    state.slowLine = state.world.slowLine;   // (decided there when nothing was measured)
    perf.mark('world');   // load stages (telemetry `pl`)
    if (!handheld && !state.slowLine) loadBayMap(smallMap(focus));   // (the small map's picture: asked for by its first drawing it came as the flight began, and its first painting held up those frames)
    // A World restore can still roll back during the separate terrain pass.
    if (!plan && !choice.duel && !cruiseMap) await prepareClouds();
  }
  state.world.terrain?.trackFreeRoute?.(navRoute);
  loading.setProgress(0.85, $t('Uçak yükleniyor'));
  await loadAircraft(await aircraftP, openDeck);
  if(routeBackdrop && map.arrival) await inTime(routeBackdrop, 2600);
  if (spawn.final && map.module?.practiceStart && !resumed && !plan && !choice.duel) {
    state.spawn = spawn = map.module.practiceStart(spawn,state.world.terrain);
  }
  let warnRoute = () => {}, routeWarned = '';
  if (map.module?.startRoute && !resumed && !plan && !choice.duel) {
    const destination = roomClient?.start?.route?.to || choice.destination || (direct && params.get('to'));
    const planRoute = () => map.module.startRoute(navRoute, runways, spawn, destination, state.def.spec.category, state.world, state.def.id);
    const atGate = destination && spawn.gate && map.module.plannedDeparture;
    const assigned = atGate && map.module.plannedDeparture(runways.airports[0], state.def.id);
    if (assigned) state.world.departureRunway = assigned;
    const target = planRoute();
    if (target) {
      state.choice.destination = target.id;
      if (atGate) map.module.followDeparture(state, assigned, () => { planRoute(); warnRoute(); });
    }
  }
  state.dispatch=map.module?.routeLoad?.(state.def.spec,runways,spawn);
  perf.mark('aircraft');
  if (choice.duel) {
    const { createDuel } = await loadCode(() => import('../duel/runtime.js'));
    state.duel = state.mission = createDuel({ state, scene, camera, input, audio, goToMenu, resetFlight, quality, loader, webgl: !backend.isNode,
      touch:touchUI.active, level:choice.duel, map:mapId, autoStart:!!choice.fromLobby });
  } else if (plan) {   // missions hook: the runtime drives resetFlight (start state), holds the flight for the briefing / results
    await landingP;
    state.mission = missionMod.createMissionRuntime(plan, {
      state, scene, camera, hud, input, audio, navRoute, landing, touch: touchUI.active, resetFlight, goToMenu, map,
      onRun: () => legMetrics?.start(),
      loader, compile: (o) => inTime(compileInScene(o)), quality, earlyDepth: reversedZ,   // (its systems' models and programs, behind the loading screen: half a minute at most)
      // where the player came from (telemetry `mission` brief): the menu / its daily card, a link, or "Görev olarak oyna"
      via: missionReq ? (['ff', 'next'].includes(params.get('from')) ? params.get('from') : 'link') : choice.mission && choice.mission.daily ? 'daily' : 'menu',
      leave: (url) => { state.leaving = true; goTo(url); },
      snapshot: () => { renderer.render(scene, camera); return renderer.domElement; },   // share card image (same task as the render)
    });
  }
  if (roomClient) {
    const { createOnline } = await loadCode(() => import('../online/runtime.js'));
    state.view.setAssist(false);
    state.online = createOnline({ spawns, client: roomClient, audio, webgl: !backend.isNode, restart: resetFlight, state, scene, camera, canvas: renderer.domElement, loader, compile: (o) => inTime(compileInScene(o)), hud, navMap, quality, night: state.night, view: () => cameraRig.view, hold: (on) => audio.setPaused(on, 'confirm'),
      place: (s) => { placeAt = s; try { resetFlight(); } finally { placeAt = null; } },
      dress: (armed) => {   // (a chosen load brings its own wingtip missiles; put away in flight its weight stays until the next one)
        const bare = !armed || !!state.stores, rigs = [state.rig, state.upgrade?.rig];
        state.unarmed = !armed;
        for (const r of rigs) { const load = r?.object.getObjectByName('stores_lod'); if (load && !load.userData.waits) load.visible = armed; }
        if (state.bare !== bare) { state.bare = bare; for (const r of rigs) applyLivery(r, state.livery, { bare }); }
      } });
  }
  if (state.online?.combat) await inTime(state.online.combat.prepare());
  controlOwner = state.mission;
  if (state.mission?.prepare) await state.mission.prepare();   // missions hook: the models and programs of its systems
  if (state.view.setUnlimitedFuel) state.view.setUnlimitedFuel(state.fuelUnlimited);   // (sent again after every reset)
  const groundEnabled = (params.get('groundOps') === '1' || (globalThis.irtifaStageGame === true && params.get('groundOps') !== '0')) &&
    !state.mission && !state.duel && state.def.spec.category === 'airliner';
  const gateStart = groundEnabled && !!spawn.gate && !resumed;
  state.gateLoad=null;
  if(gateStart && state.onDepartureRunway && !savedCruise) {
    try {
      const { gateLoad }=await loadCode(() => import('../ground/gate-load.js'));
      state.gateLoad=gateLoad(state.def.spec,state.dispatch,state.fuelUnlimited);
    } catch(e) { console.warn('[ground] gate load',e); }
  }
  if (savedCruise) { state.paused = true; audio.setPaused(true); }
  resetFlight();
  let resumeNote = null;
  if (savedCruise) {
    checkCruiseMap();
    const slots = previousCruise && !terrainBackup ? { ...cruiseStore, backup: null } : cruiseStore;
    resumeNote = await restoreCruise(state, slots, savedCruise, resetFlight);
    if (cruiseMap) {
      checkCruiseMap();
      if (resumeNote === 'invalid') throw new Error($t('Kayıtlı uçuş doğrulanamadı. Kayıtlar korundu.'));
      if (resumeNote === 'rollback' && terrainBackup) {
        savedCruise = terrainBackup;
        savedWeather(savedCruise);
      }
      await prepareClouds();
    }
    syncRig();
  } else if (resumed) { try { resumeNote = applyResume(state, resumed, { input }); } catch (e) { console.warn('[resume]', e); } }   // robustness hook
  if (simHost.kind === 'worker') await simHost.flush();   // (the reset / resume in the view before the pre-warm frames place the aircraft)
  async function prepareGround() {
    try {
      const { createGroundOps } = await loadCode(() => import('../ground/runtime.js'));
      if (state.halted || state.leaving) return;
      const ops = state.groundOps = createGroundOps({ state, scene, loader, hud, input,
        useControls: (owner) => { controlOwner = owner; },
        onService: (step) => legMetrics?.service(step),
        demo: direct && !gateStart && !resumed && !spawn.altitude && params.get('groundStart') });
      if (gateStart) {
        await ops.prepareBay();
        if (state.readyAt) ops.beginGate();
      }
    } catch(e) {
      console.warn('[ground]', e);
      // A failed optional module must not strand a cold jet at the gate.
      if(state.gateLoad && !state.groundOps) {state.gateLoad=null;resetFlight();}
    }
  }
  // Decode parked vehicles and compile them with the rest of the opening
  // frame. An unreachable optional asset must not block an entire flight.
  if (gateStart) {
    loading.setProgress(.93, $t('Park yeri hazırlanıyor'));
    await inTime(prepareGround(), 8000);
  }
  loading.setProgress(0.95, $t('Görüntü hazırlanıyor'));
  if (state.stores?.armed && !roomClient && !state.mission && !state.duel) {
    try {
      const { createWeapons } = await loadCode(() => import('../weapons/flight.js'));
      state.weapons = createWeapons({ state, scene, camera, hud, audio, quality, loader, webgl: !backend.isNode,
        rehang() {
          for (const rig of new Set([state.rig, state.upgrade?.rig])) if (rig) hangStores(rig, true);
          if (!state.stores.gltf) fetchStores(state.stores, state.stores.url);
        },
        holy: (x, z) => !!activeMap().module?.holy?.(x, z) });
      await inTime(state.weapons.prepare());
    } catch (e) {
      console.warn('[stores] release effects', e);
      if (!state.weapons) sayStores($t('Silah kontrolleri yüklenemedi.'));
    }
  }
  if (state.engineSmoke) compileInScene(state.engineSmoke.smoke.mesh).catch(() => {});   // (first drawn on the take-off run)
  await prewarm();
  checkCruiseMap();
  loading.setProgress(1, $t('Hazır'));
  hudRoot.style.visibility = '';
  loading.hide();
  // a display livery on the ground: the chase view opens on its paint, then swings behind (not in the air, a resumed
  // flight, a mission or with reduced motion)
  if (state.livery && !resumed && !plan && !spawn.altitude && !spawn.airborne && !(globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) cameraRig.intro();
  if (FDM_WASM && state.fdm !== 'wasm') hud.showMessage($t('WASM uçuş modeli yüklenemedi: JS modeli kullanılıyor'), 4000);
  // deferred world loading (streaming) starts now; on WebKit phones / tablets a moment later (?playdelay=<s> for A/B)
  if (state.world && state.world.setPlayable) state.world.setPlayable(playDelay());
  decoders?.flying();   // phones and tablets: one decoder worker of each kind from here on
  warnRoute = () => {   // (again when the tower's runway changes the route)
    const fuel = state.dispatch?.rangeWarning && !state.fuelUnlimited && $t('Yakıt, tahmini uçuş ve yedek için yetersiz. Daha yakın bir meydan veya sınırsız yakıt seç.');
    const text = [map.module?.routeWarning?.(runways, state.def), fuel].filter(Boolean).join(' ');   // (one line on the HUD)
    if (text && text !== routeWarned && state.choice.destination && !resumed) hud.showMessage(text, Math.max(8500, text.length * 55));
    routeWarned = text;
  };
  state.remindArrival = state.choice.destination && !resumed ? map.module?.arrivalReminder?.(runways) : null;
  state.readyAt = performance.now();   // dynamic resolution ignores the first seconds (shader compiles, tile bursts)
  if (state.storesNote) setTimeout(() => { if (!state.leaving) hud.showMessage(state.storesNote, 8500); }, 9000);   // (the HUD shows only the last one: after the start, route or resume message)
  input.setPadActions(() => !shared.modalOpen && !document.querySelector('.gkp:not(.gkp-out)'));   // (nor under the settings over the pause: START went on with the flight behind them)
  console.log(`[app] ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  state.aircraftId = choice.aircraftId;
  state.refuelUsed = !!resumed?.refuelUsed;
  state.longHaulUsed = !!(savedCruise || resumed?.longHaulUsed);
  if (telemetryOn && !state.duel) legMetrics = createLegMetrics({ state, map, send: trackEvent });
  if (freeCruise(state) && !shared.retentionIntent) {
    const recorder = createRecorder(state, cruiseStore, !!savedCruise && resumeNote !== 'invalid');
    state.longHaul = mountCruise(state, recorder, legMetrics);
    for (const event of ['crash', 'ditch', 'touchdown']) state.view.on(event, () => {
      if (state.longHaulUsed) { recorder.end(); clearResume(); }
    });
    addEventListener('pagehide', () => recorder.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) recorder.flush(); });
  }
  prepareRefuel();
  flightShortcuts();
  if (gateStart) state.groundOps?.beginGate();
  else if (groundEnabled) prepareGround();
  state.online?.begin();
  if (state.halted) return;   // robustness: the graphics guard gave up while loading (notice shown): no flight to report
  if (state.standIn) upgradeAircraft();   // LOD start: the full model now, swapped in when it is ready
  // pw: seconds of the pre-warm behind the loading screen (shader links + first uploads; Firefox links every program there
  // without KHR_parallel_shader_compile): tells a shader-bound start (Firefox / Windows, integrated GPUs) from a slow line
  if (telemetryOn) flightStats.start({ livery: state.liveryName, fuel: state.fuelUnlimited ? 'unlimited' : 'real', flares: state.flares ? state.flares.logic.mode : null,
    smoke: !!state.smoke, helicopter: state.def.spec.category === 'helicopter', resumed: !!resumed, mission: !!state.mission || state.missionResumed });   // (statistics off: never started, every hook a no-op)
  trackFlight(choice.aircraftId, spawn.id, (performance.now() - t0) / 1000, settings.quality, { in: touchUI.active ? 'touch' : input.kind, tilt: touchUI.active && settings.tilt ? 1 : undefined, mi: state.mission ? state.mission.mission.id : undefined, pw: state.prewarmMs >= 0 ? (state.prewarmMs / 1000).toFixed(1) : undefined });
  if (!state.mission) legMetrics?.start(!!resumed && resumeNote !== null && resumeNote !== 'invalid');
  forgetRecovery();
  if (savedCruise) {
    onboarding.track({ flight: state.view, def: state.def, spawn });
    state.paused = true; hud.setPaused(true); audio.setPaused(true);
    state.longHaul.refresh(resumeNote);
    loadChallenges();
    return;
  }
  if (resumed) {   // robustness hook: back in the same flight after a graphics failure (no tutorial / key card)
    gpu.report('resume', { why: resumed.crash ? 'crash' : resumed.reason || 'gpu', ac: choice.aircraftId });
    onboarding.track({ flight: state.view, def: state.def, spawn });   // (its landings and crashes still reach the statistics)
    hud.showMessage($t`Uçuşa kaldığın yerden devam ediliyor · Grafik: ${quality.label}${resumeNote ? ' · ' + resumeNote : ''}` + (back?.lost ? ` · ${back.lost}` : ''), back?.lost ? 8000 : 4500);
    // left paused, back paused; so does a long wait at the start gate: the flight waits for the player
    if (resumed.paused || resumed.waited) { state.paused = true; hud.setPaused(true); audio.setPaused(true); state.longHaul?.refresh(); }
    loadChallenges();
    return;
  }
  clearResume();
  if (state.duel) {
    state.duel.begin();
    return;
  }
  if (state.mission) {   // missions hook: no first-flight tutorial over a mission (the briefing lists the essential controls)
    const cur = state.settings || settings;
    window.dispatchEvent(new CustomEvent('gokyuzu:settings', { detail: { ...cur, tutorial: false } }));   // (not saved)
    onboarding.begin({ flight: state.view, def: state.def, spawn });
    window.dispatchEvent(new CustomEvent('gokyuzu:settings', { detail: cur }));   // hints stay on
    state.mission.begin();
    return;
  }
  // onboarding hook: tutorial on the first flight of the category, otherwise the key card + start message
  // A gate departure starts with engines off and service instructions.
  if (state.online) { warnRoute(); return; }
  if (!gateStart) onboarding.begin({ flight: state.view, def: state.def, spawn });   // (sim split: tutorial + assist HUD on the view; setAssist / approach → commands)
  warnRoute();   // (after the start message: the HUD shows only the last one)
  loadChallenges();   // free-flight challenges hook
}

/**
 * Seconds between the first playable frame and the start of the deferred world loading. WebKit's GPU process holds a
 * transient copy of every texture / buffer upload for a few seconds (+280 MB for 256 MB uploaded, released 2–3 s later,
 * tools/perf/webkit-memory.mjs --timeline): the start-up uploads peak right at the first frame, and the post-start
 * streaming used to add its own on top of them (phone SF: 1,463 MB at the first frame → 1,716 MB half a second later →
 * 1,226 MB after 5 s). iOS kills a page on its footprint, so there the streaming waits until the start-up copies are gone.
 */
function playDelay() {
  if (params.has('playdelay')) return queryNumber(params, 'playdelay', 0, 0, 30);   // (1e9 kept the world from ever streaming)
  return (quality.deviceClass === 'phone' || quality.deviceClass === 'tablet') && detectDevice().engine === 'webkit' ? PLAY_DELAY_WEBKIT : 0;
}
const PLAY_DELAY_WEBKIT = 3;

/**
 * Definition + rig of the chosen aircraft, built while the world loads, and added to the scene with its shadow flags and
 * the cockpit fill light right away (the light count is final before the world's materials are compiled).
 * LOD start (docs/perf/plan.md #2; src/app/aircraft-lod.js): on a cold start in the chase view the rig is a
 * stand-in (the full GLB's node skeleton from its first ~100 KB + the 0.4–0.6 MB LOD mesh) with the full model's exact
 * contacts, eye points, bounds, lights and effects; upgradeAircraft() swaps the full model in after the first frame.
 */
/** The chosen load on this rig (the stand-in, then the full model). */
// The model file is not waited for: the weight, drag and fuel are there from the start, what is seen may come a moment later.
function hangStores(rig, late = false) {
  const s = state.stores;
  if (!s) return;
  s.rig = rig;
  const group = s.hang(rig, s.aircraft, s.load, s.gltf, s.spent);
  if (group) group.visible = !state.unarmed;
  if (!group || !late) return;   // (else with the whole aircraft)
  if (state.night) rig.object.userData.nightDress?.(group);
  setupShadows(group);
  // seen once its programs are linked (view and shadow), so that no frame waits for them
  const ready = inTime(compileInScene(group));
  group.visible = false; group.userData.waits = true;
  ready.catch(() => {}).then(() => { group.userData.waits = false; group.visible = !state.unarmed; });
}
async function fetchStores(s, url) {
  for (let n = 1, said = false; ; n++) {
    try { s.gltf = await loader.loadGLTF(url); break; } catch (e) {
      console.warn('[app] stores model:', e && e.message);
      const last = n > 5 || !isNetworkError(e);
      if (!said && (last || n === 2)) { said = true; sayStores($t('Yükün modeli indirilemedi: ağırlığı uçakta, kendisi görünmüyor.')); }
      if (last) return;
      await sleep(retryDelay(n));
    }
  }
  if (state.stores === s && s.rig) hangStores(s.rig, true);
}
/** Said once the flight is on the screen. */
function sayStores(text) { if (state.readyAt) hud.showMessage(text, 8500); else state.storesNote = text; }
/** Low and medium draw an aircraft's lamps together (src/core/rig-lamps.js). */
function plainLamps() { return quality.id === 'low' || quality.id === 'medium'; }
async function prepareAircraft(id, { lodOk, airborne = false, livery = null, bare = false, restoring = false, stores = '', ammo, combat = false }) {
  const def = await loadAircraftDefinition(id);
  // what hangs under the wings (free flight; src/weapons/carry.js, hang.js); a failed chunk: the aircraft as it is, and said
  const storesP = stores && stores !== 'sade' && carriesStores(def.id) ? loadCode(() => import('../weapons/hang.js')).then(({ hang, isDrawn, STORES_URL, inventory, overweight }) => {
    const s = inventory(def.id, stores, restoring, ammo), load = s?.load;
    if (load && overweight(def.spec, def.id, load) > 0) { sayStores($t('Seçilen yük bu uçak için fazla ağır: yüksüz uçuyorsun.')); return null; }   // (a link; the menu does not offer it)
    if (!load) return null;
    Object.assign(s, { id: stores, hang, url: s.armed || isDrawn(def.id, load) ? STORES_URL : null, gltf: null, rig: null });
    return s;
  }).catch((e) => { console.warn('[app] stores unavailable:', e && e.message); sayStores($t('Yük takılamadı: yüksüz uçuyorsun.')); return null; }) : null;
  // The aircraft before the world, for the cards that shade triangle by triangle. No stencil attachment, no extra draw, no
  // change to AA or depth. Don't delay the flight for it. (?order=0: as released before, for GeForce and Radeon)
  if (rendererKind === 'webgl' && maskMode === null && hardwareD3D11(detectDevice()) && (nearFirst() || /GeForce|Radeon/i.test(detectDevice().gpu))) {
    loadCode(() => import('../core/deck-mask.js')).then(({installDeckMask}) => {
      if (!state.deckMask && !state.halted) state.deckMask = installDeckMask(renderer, state, false, !nearFirst());
    }).catch(() => {});   // an optional optimisation, normal draw order still works
  }
  // the livery package downloads with the model (a failed one: the standard paint, the flight goes on)
  // (livery null/undefined: the index's default livery; '' the standard paint. A link that asks for stores and names no paint
  // gets the standard one where the default is a display team's, which carries none)
  const unnamed = livery == null;
  const liveryP = (livery === '' ? Promise.resolve() : loadLiveryIndex(def)).then(async () => { if (livery == null) livery = defaultLivery(def); if (unnamed && storesP && !carriesStores(def.id, livery) && await storesP) livery = '';
    storesP?.then((s) => { if (s?.url && carriesStores(def.id, livery)) fetchStores(s, s.url).catch((e) => console.warn('[app] stores not hung:', e && e.message)); }); }).then(() => (liverySpec(def, livery) ? loadLivery(loader, def, livery).catch((e) => { console.warn('[app] livery unavailable:', e && e.message); return null; }) : null));
  let prepared = null;
  if (lodOk && lodStartWanted(def)) {
    try { prepared = await buildStandIn(def, airborne); } catch (e) { console.warn('[app] LOD start unavailable, loading the full model:', e && e.message); }
  }
  if (!prepared) {
    const body = def.model.url ? loader.loadGLTF(def.model.url) : null;
    // Start the same eager download alongside the full fuselage. On mobile,
    // integrated graphics, data saver and stand-in starts, leave the existing
    // policy untouched. Only a direct cockpit start waits for the deck.
    let deck = null;
    if (def.category === 'airliner' && def.model.cockpitUrl && !quality.lazyCockpit &&
        quality.deviceClass === 'desktop' && !backend.isNode && !navigator.connection?.saveData &&
        parallelDeck(detectDevice(), def.id)) {
      deck = loader.loadGLTF(def.model.cockpitUrl);
      deck.catch(() => {});  // setupCockpit owns the error and retry, even if it failed before the body arrived
    }
    const gltf = body ? await body : null;
    if (gltf) noteModelLoaded(def.model.url);
    prepared = { def, rig: def.createRig(gltf ? gltf.scene : null), standIn: null, deck };
  }
  const { rig } = prepared;
  state.livery = await liveryP;
  const lbLivery = state.livery ? livery : '';   // scores flown in a display livery name it on the boards
  state.liveryName = lbLivery;
  setFlightLivery(def.id, lbLivery);   // (src/net/flight-livery.js: a result keeps the livery it was flown with)
  const hung = storesP && await storesP;
  state.stores = hung && carriesStores(def.id, lbLivery) ? hung : null;
  if (state.stores) def.spec = loadedSpec(def.spec, state.stores.flight);   // (its weight, drag and tanks; def is this flight's own)
  bare = bare || !!state.stores;   // (the load brings its own wingtip missiles)
  state.bare = bare;   // (a commemorative flight carries no missiles)
  hangStores(rig);
  applyLivery(rig, state.livery, { bare });   // (null: the standard paint; restores a cached model a livery painted before)
  if (state.night) rig.nightLamps?.();
  setupSmoke(def);
  state.engineSmoke?.dispose();
  state.engineSmoke = createEngineSmoke(scene, def.id, { phone: quality.deviceClass === 'phone' });
  setupFlares(def, rig, combat);
  setupDisplayHelp();
  batchRigParts(rig.object, renderer); batchLamps(rig.object, renderer, plainLamps);
  setupShadows(rig.object);
  rigShadowProxies(rig);
  simpleInnerGlass(rig);
  if (state.rig) scene.remove(state.rig.object);
  scene.add(rig.object);
  // dim flight-deck flood light (always present so the light count never changes; only lit in cockpit view)
  state.cockpitFill = new THREE.PointLight(0xfff0dc, 0, 3.5, 2);
  state.cockpitFill.position.copy(rig.eye.pilot).add(new THREE.Vector3(0, 0.35, 0.25));
  rig.object.add(state.cockpitFill);
  for (const l of lightStandIns) { scene.remove(l); if (l.target) scene.remove(l.target); }   // the aircraft's own lights take over (same count)
  state.texQueue.push(...texturesIn(rig.object));   // uploaded one per frame while the world is still loading
  return prepared;
}

/**
 * LOD start only where the full model would hold up the start: not downloaded by this browser before (a cached model
 * decodes as fast as the LOD would download) and no fast connection (≥ 50 Mbit/s: the full model costs < 1 s there).
 * ?lod=0 / ?lod=1 force it off / on (tests).
 */
function lodStartWanted(def) {
  const m = def.model, force = params.get('lod');
  if (!m.url || !m.lodUrl || force === '0' || cameraRig.view !== 'exterior') return false;
  if (force === '1') return true;
  if (modelSeen(m.url)) return false;
  const mbps = measuredMbps();
  state.startMbps = mbps == null ? null : Math.round(mbps);   // test hook
  return !(mbps >= 50);
}

/** A measured line under 50 Mbit/s: the world starts with smaller copies and takes the rest in flight (ctx.slowLine; nothing
 *  measured, i.e. everything came from the cache: null, createSFWorld looks whether the full copies are there).
 *  ?line=slow / ?line=fast (tests). */
function slowLine() {
  const LINE_KEY = 'gokyuzu.mbps';   // the last measured speed
  if (['phone', 'tablet', 'software'].includes(quality.deviceClass)) return false;   // (these have their own small files)
  const force = params.get('line'), mbps = measuredMbps();
  if (force) return force === 'slow';
  // (a returning player on a line that was fast gets the full copies on a map not flown yet, too)
  try {
    if (mbps == null) return Number(localStorage.getItem(LINE_KEY)) >= 50 ? false : null;
    localStorage.setItem(LINE_KEY, String(Math.round(mbps)));
  } catch { /* storage unavailable */ }
  return mbps == null ? null : mbps < 50;
}

async function buildStandIn(def, airborne) {
  // (the LOD load is cached: the airports' parked aircraft use the same file)
  const [json, lod] = await Promise.all([loadGlbJson(def.model.url), loader.loadGLTF(def.model.lodUrl)]);
  const { rig, lodParts } = await rigStandIn(() => parseSkeleton(json, loader.draco), def.createRig, lod.scene, airborne);
  return { def, rig, standIn: { rig, lodParts, cockpit: null } };
}

/** ?sim=worker: the worker host for this world (started once; null → the in-thread host). */
async function workerHostFor(world, fdmModule = null) {
  // Dynamic world elevations currently share the renderer's live tile buffers.
  if (activeMap().id === 'world' || state.choice?.aircraftId === 'a350') return null;
  if (workerHost && workerWorld === world) return workerHost;
  if (workerHost) { workerHost.stop(); workerHost = null; }
  try {
    // (init is sent once per world: the compiled core goes with it, a structured-cloned Module, no second fetch)
    // (the publish build's content-hashed entry, bundle.mjs define; the dev server bundles worker.bundle.js on request)
    const workerUrl = typeof globalThis.__GK_WORKER__ === 'string' ? new URL(`../../js/${globalThis.__GK_WORKER__}`, import.meta.url) : new URL('../sim/worker.bundle.js', import.meta.url);
    workerHost = await startWorkerHost({ worker: new Worker(workerUrl, { type: 'module' }), world, fdm: fdmModule });
  } catch (e) { console.warn('[sim] worker host failed to start: in-thread', e); workerHost = null; }
  if (!workerHost) { console.warn('[sim] ?sim=worker: this world cannot be mirrored, the simulation stays in-thread'); return null; }
  workerWorld = world;
  workerHost.setLever(input.state);   // (the helicopter's collective hold moves the lever)
  workerHost.onFail = () => {   // the worker died mid-flight: no model on this thread to go on with → reload in-thread
    if (simHost.kind !== 'worker') return;   // (before / instead of create: loadAircraft falls back in-thread)
    hud.showMessage($t('Simülasyon iş parçacığı durdu: yeniden yükleniyor'), 3000);
    const u = new URL(location.href); u.searchParams.delete('sim');
    if (state.fdm === 'wasm') u.searchParams.delete('fdm');   // (a failed core would fail again in-thread)
    setTimeout(() => { state.leaving = true; location.replace(u.href); }, 1500);
  };
  failHostSent.mode = failHostSent.hold = undefined;
  console.info(`[sim] worker host (${workerHost.transport})`);
  return workerHost;
}

async function loadAircraft({ def, rig, standIn, deck }, openDeck = false) {
  const factory = def.spec.category === 'helicopter' ? createHelicopterModel : createFixedWingModel;
  state.failureSeed = simHost.newSeed();   // random failures: the host's seed (kept: a worker / replay is handed the same)
  let flight, view;
  let core = fdmCore ? await fdmCore : null;   // ?fdm=wasm: the compiled core (or why not)
  const wh = SIM_WORKER && state.world ? await workerHostFor(state.world, core && core.module) : null;
  if (wh) {
    try {
      view = flight = await wh.create(def, { contacts: rig.contacts, failureSeed: state.failureSeed });   // (no model on this thread: __game.flight is the view)
      simHost = state.simHost = wh;
      // (a worker that could not use the page's Module stays on JS: a stale bundle or an import error there, not the binary)
      noteFdm(wh.fdm, core && core.error ? core.error : wh.fdmError);
    } catch (e) {
      console.warn('[sim] worker create failed: in-thread', e);
      if (wh.fdm === 'wasm') core = { error: e };   // (the core may be why: not the same Module in-thread)
      wh.stop(); workerHost = null;
    }
  }
  if (!view) {
    simHost = state.simHost = threadHost;
    let make = factory, reason = core && core.error;
    if (core && core.module) {
      const f = await threadFactories(core.module);
      if (f.error) reason = f.error;
      else make = def.spec.category === 'helicopter' ? f.helicopter : f.fixedWing;
    }
    const prev = simHost.model, opts = { contacts: rig.contacts, failureSeed: state.failureSeed };   // (a stand-in's contacts are the full model's)
    try { flight = make(def.spec, opts); }
    catch (e) { if (make === factory) throw e; reason = e; make = factory; flight = factory(def.spec, opts); }   // (a spec the core refuses: JS)
    simHost.setWorld(state.world);
    view = simHost.attach(flight);   // sim split: the render side's flight (window.__game.view; __game.flight stays the model)
    if (prev && prev !== flight && prev.dispose) prev.dispose();   // (a WASM model: its core handle; after the attach drops it)
    noteFdm(make === factory ? 'js' : 'wasm', reason);
  }
  bindFlightEvents(view);            // sim split: the game's handlers on the view (same place in the model's listener lists)
  view.setRoute(navRoute);           // navigation hook: LNAV guidance (flight.nav) + autopilot NAV mode (the route: a reference)
  state.clouds?.fly?.(view);         // clouds hook: the air of the clouds one sees (?hava=; free flight only)
  navMap.setFlight(view, def);       // (reads the snapshot; «Rotayı uç» → view.engageNav(), a command)
  state.displays = [];
  storesPage.on = false;
  state.panelClock = null;
  state.cockpitFailed = false;
  state.loadCockpit = state.deckReady = null;
  state.cockpitRequest = (state.cockpitRequest || 0) + 1;
  const lazyCockpit = !!(def.model.cockpitUrl && rig.attachCockpit);
  if (!lazyCockpit) bindDisplays(def, rig);
  input.setAircraft(def.spec);
  hud.setAircraft(def, { quiet: !!state.choice?.duel });
  Object.assign(state, { def, rig, flight, view, standIn });
  if (landing) landing.attach(view, def);   // missions hook: landing score card
  cameraRig.setAircraft(rigView, def);
  if (openDeck) cameraRig.select('cockpit');
  // audio streams in the background: the game starts without waiting and sounds fade in when their buffers arrive
  audio.loadAircraft(def.id, { slow: state.slowLine }).catch((e) => console.warn('[audio]', e));
  if (standIn) return;   // cockpit and full model follow after the start (upgradeAircraft)
  if (lazyCockpit) {
    const ready = state.deckReady = setupCockpit(def, deck);
    if (ready && cameraRig.view === 'cockpit') await ready;
  }
}
// the camera rig keeps one rig object for the whole flight: this one always answers with the current rig
const rigView = {
  get object() { return state.rig ? state.rig.object : null; },
  get bounds() { return state.rig ? state.rig.bounds : null; },
  get eye() { return state.rig ? state.rig.eye : null; },
};

/**
 * Detailed cockpit (CONTRACTS-SF.md §6.2.1): loaded separately and attached to whichever rig is current when it
 * arrives (a LOD stand-in hands it over to the full rig at the swap). Returns the load promise (null when deferred).
 */
function setupCockpit(def, firstLoad = null) {
  // A new aircraft cancels any delayed retry. A detail-level swap keeps it.
  const request = state.cockpitRequest;
  let failures = 0;
  const pending = () => request === state.cockpitRequest && state.def === def && !state.halted && !state.rig?.cockpitReady;
  const loadCockpit = async () => {
    const airliner = def.category === 'airliner';
    const warm = airliner && quality.lazyCockpit && state.readyAt && !backend.isNode;
    const active = () => state.def === def && !state.halted && cameraRig.view === 'cockpit';
    const instruments = avionics().then(async m => {
      m.loadAvionicsFonts();
      if (warm) {
        const paired = preferPairedPanels(detectDevice(), quality, def.id);
        await preparePanels(def.model.displays, deckFactory(m, def), state.view, state.world, nextFrame,
          texture => renderer.initTexture(texture), active, { paired });
      }
    }).catch(() => {});   // optional warm-up: bindDisplays retries an import failure
    const loadingDeck = firstLoad || loader.loadGLTF(def.model.cockpitUrl);
    firstLoad = null;  // a retry always gets a fresh request
    const g = await loadingDeck;
    if (warm) {
      // Link only the incoming subtree before showing it. Its first visible
      // frame should not pay for both a shader link and all the vertex buffers.
      await nextFrame();
      if (active() && !g.scene.parent) renderer.compileAsync(g.scene, camera, scene).catch(() => {});
      // The first scene render would otherwise upload all the cockpit atlases too.
      await prepareAtlases(texturesIn(g.scene), nextFrame, texture => renderer.initTexture(texture), active);
      await instruments;
    }
    const rig = state.rig;
    if (!rig || state.def !== def || rig.cockpitReady || g.scene.parent) return;   // (attached already / other aircraft)
    if (state.standIn && rig === state.standIn.rig) state.standIn.cockpit = { scene: g.scene, snap: snapshotNodes(g.scene) };
    attachCockpit(def, rig, g.scene, true);
    if (!quality.lazyCockpit && !backend.isNode) {
      // The first T can beat every idle callback on D3D11. While the loading
      // screen is still compiling, use its existing one-upload-per-frame queue.
      // A later download must not miss the queue's final drain or hold up play.
      if (airliner && quality.deviceClass === 'desktop' && !state.readyAt && cameraRig.view !== 'cockpit' && hardwareD3D11(detectDevice())) {
        const atlases = texturesIn(g.scene);
        if (state.warming !== 'render' && !document.hidden && params.get('prewarm') !== '0') state.texQueue.push(...atlases);
        else {
          // No drain remains during the last hidden draw, or without prewarm.
          for (const t of atlases) {
            try { renderer.initTexture(t); } catch { break; }
          }
        }
        return;
      }
      // Everything else: the loading screen's end drains it (it waited for the cockpit), and what arrives later uses only
      // spare idle slots (fighters too: 13-22 MB went up in the frame of the first T).
      const idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 30));   // (Safari has none; a strip is 1-2 ms)
      const pending = state.deckStrips = textureStrips(renderer, texturesIn(g.scene));
      const prime = deadline => {
        if (!pending.left || state.def !== def || state.halted || cameraRig.view === 'cockpit') { pending.finish(); return; }
        if (state.readyAt && !state.upgrade && deadline.timeRemaining() > 6) {
          try { pending.step(); } catch { return; }
        }
        if (pending.left) requestAnimationFrame(() => idle(prime));
      };
      if (pending.left) idle(prime);
    }
  };
  const load = () => loadCockpit().catch((e) => {
    if (!pending()) return;
    console.warn('[app] cockpit', e);
    const transient = isNetworkError(e);
    state.cockpitFailed = !transient;
    if (cameraRig.view === 'cockpit' && state.readyAt)
      hud.showMessage(transient ? $t('Bağlantı kesildi. Kokpit yeniden yüklenecek.') : $t('Kokpit yüklenemedi.'), 2600);
    // The loader already retried short failures. Return control immediately,
    // including on direct cockpit starts. The render loop consumes this
    // callback only while the pilot is looking through the cockpit camera.
    if (transient) setTimeout(() => {
      if (pending()) state.loadCockpit = load;
    }, retryDelay(++failures));
  });
  // robustness hook: memory-limited devices (quality.lazyCockpit) fetch it only when the cockpit view is first entered
  if (quality.lazyCockpit && cameraRig.view !== 'cockpit') {
    state.loadCockpit = load;
    // Warm the shared drawing code and fonts during cruise. The memory-heavy
    // deck GLB, canvases and textures stay lazy, including on iOS.
    if (def.category === 'airliner' && !navigator.connection?.saveData) {
      const warmFonts = () => {
        if (state.loadCockpit === load && state.def === def && !state.halted)
          avionics().then(m => m.loadAvionicsFonts()).catch(() => {});
      };
      setTimeout(() => {
        if ('requestIdleCallback' in window) window.requestIdleCallback(warmFonts, { timeout: 3000 });
        else warmFonts();
      }, 1800);
    }
    return null;
  }
  state.loadCockpit = null;
  return load();
}
function attachCockpit(def, rig, cockpitScene, late = false) {
  if (state.world?.environment?.daylight && def.category === 'airliner') prepareDaylightDeck(cockpitScene);
  if (state.night && NIGHTFX.cockpit && !backend.isNode) rig.nightCockpit?.(cockpitScene);   // (its own lamps; before its moving parts are joined)
  const attach = () => rig.attachCockpit(cockpitScene), setUp = () => {
    state.cockpitGen = (state.cockpitGen || 0) + 1;   // (the night panel dimming rescans: a new deck to dim)
    setupShadows(cockpitScene);
    rigShadowProxies(rig, true);
    return bindDisplays(def, rig, def.category === 'airliner');
  };
  // in flight, with somebody looking: shown when its programs and pictures are on the card (cockpit-hold.js; ?hold=0: at once)
  if (late && state.readyAt && cameraRig.view === 'cockpit' && !backend.isNode && renderer.extensions.has('KHR_parallel_shader_compile') && params.get('hold') !== '0') {
    attachWhenReady(rig, cockpitScene, { attach, setUp, settle: () => new Promise((r) => afterFrames(2, r)), compile: () => compileInScene(cockpitScene), warm: () => state.world?.warm?.(cockpitScene, 'now'),
      view: () => cameraRig.view, current: () => state.rig === rig, shown: () => { if (cameraRig.view === 'cockpit') displaysStale = true; }, wait: sleep });
    return;
  }
  attach();
  setUp();
  // Compile only the new deck after its rig has set shadow flags. Skip the
  // redundant walk when the first cockpit frame has already compiled it.
  afterFrames(2, () => {
    if (state.rig === rig && (def.category !== 'airliner' || cameraRig.view !== 'cockpit')) compileInScene(cockpitScene).catch(() => {});
  });
}
/** Local transforms, visibility and screen UVs of a freshly loaded cockpit, to give a second rig the same starting point. */
function snapshotNodes(root) {
  const nodes = [], uvs = [];
  root.traverse((o) => {
    nodes.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible]);
    const uv = o.isMesh && o.geometry && o.geometry.attributes.uv;
    if (uv && /^screen_/.test(o.name)) uvs.push([o, uv.array.slice(), o.userData.uvFlipped]);
  });
  return { nodes, uvs };
}
function restoreNodes(snap) {
  for (const [o, p, q, s, v] of snap.nodes) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); o.visible = v; }
  for (const [o, arr, flipped] of snap.uvs) {
    const uv = o.geometry.attributes.uv;
    uv.array.set(arr); uv.needsUpdate = true;
    if (flipped === undefined) delete o.userData.uvFlipped; else o.userData.uvFlipped = flipped;
  }
}

// ---- LOD start: the full model after the first frame (plan #2)
// The full rig is built hidden in the scene, replays every (dt, VisualState, view) the stand-in received since the start
// (its smoothing, strobe and wheel/rotor phases end up exactly where the stand-in's are), compiles its programs and
// uploads its textures one per frame, and replaces the stand-in between two frames at the same transform. The flight
// model keeps its contacts (identical by construction); the camera follows through rigView.
function upgradeAircraft() {
  const { def, rig: from } = state;
  const up = { def, from, log: [], replayed: 0, rig: null, textures: null, compiled: false, t: performance.now() };
  state.upgrade = up;
  (async () => {
    // the detailed cockpit first (the stand-in cannot show it; it moves to the full rig at the swap), then the exterior
    // (memory-limited devices: the cockpit when its view is first entered)
    const cockpit = def.model.cockpitUrl && from.attachCockpit ? setupCockpit(def) : null;
    if (cockpit) await cockpit;
    let gltf;
    for (let n = 1; ; n++) {   // a dropped connection: keep flying the stand-in and try again later
      try { gltf = await loader.loadGLTF(def.model.url); break; } catch (e) { if (!isNetworkError(e)) throw e; await sleep(retryDelay(n)); }
    }
    noteModelLoaded(def.model.url);
    up.tLoaded = performance.now();
    if (state.upgrade !== up) return;
    const rig = def.createRig(gltf.scene);
    await sleep(0);   // (making it is one long task; what follows is another)
    if (state.upgrade !== up) return;
    hangStores(rig);
    applyLivery(rig, state.livery, { bare: state.bare });
    if (state.night) rig.nightLamps?.();
    batchRigParts(rig.object, renderer); batchLamps(rig.object, renderer, plainLamps);
    setupShadows(rig.object);
    rigShadowProxies(rig);
    simpleInnerGlass(rig);
    rig.object.visible = false;   // hidden: its lights do not count yet (the stand-in's do), nothing is drawn
    rig.object.position.copy(from.object.position); rig.object.quaternion.copy(from.object.quaternion);
    scene.add(rig.object);
    up.rig = rig;   // stepUpgrade replays into it; programs and textures follow its first update (rigs adjust shadow flags there)
    up.tRig = performance.now();
  })().catch((e) => { if (state.upgrade === up) state.upgrade = null; console.warn('[app] full aircraft model unavailable, keeping the LOD model:', e && e.message); });
}
const UPGRADE_LOG_MAX = 7200;   // 2 min at 60 fps of VisualState copies while the full model downloads
function recordUpgrade(up, dt, vis, view) {
  if (up.log.length >= UPGRADE_LOG_MAX) { up.log.splice(0, 1200); up.replayed = Math.max(0, up.replayed - 1200); }
  up.log.push([dt, copyVisual(vis), view]);
}
/** After the render: replay the recorded frames into the hidden full rig (≤ 3 ms per frame) and upload its textures, at most 2 MB per frame. */
function stepUpgrade(up) {
  if (!up.rig) return;
  const t = performance.now();
  while (up.replayed < up.log.length && performance.now() - t < 3) {
    const [dt, v, view] = up.log[up.replayed++];
    up.rig.update(dt, v);
    up.rig.setView(view);
  }
  if (up.replayed === up.log.length) { up.log.length = 0; up.replayed = 0; }
  if (!up.textures) {
    up.textures = textureStrips(renderer, texturesIn(up.rig.object));
    // (five minutes at most: until then the simple aircraft flies, and what is not linked by then the first draw waits for)
    compileAircraftViews(up.rig, () => inTime(compileAll(renderer, up.rig.object, camera, scene), 300000))
      .then(() => state.world?.warm?.(up.rig.object)).catch(() => {}).then(() => { up.compiled = true; up.tCompiled = performance.now(); });
  } else up.textures.step();   // (a large one in strips over several frames)
}
function swapAircraft(up) {
  const { from, rig, def } = up;
  state.upgrade = null;
  if (state.rig !== from) { scene.remove(rig.object); return; }
  rig.object.visible = true;
  scene.remove(from.object);
  if (state.cockpitFill) rig.object.add(state.cockpitFill);   // the same light moves over: the light count never changes
  state.rig = rig;
  if (rig.contacts.some((c, i) => !from.contacts[i] || c.position.distanceTo(from.contacts[i].position) > 1e-9)) console.warn('[app] stand-in contacts differ from the full model');
  const standIn = state.standIn, ck = standIn && standIn.cockpit;
  unbatchRigCasters(from.object);   // (its parts are free before some of them move over)
  if (ck) { restoreNodes(ck.snap); attachCockpit(def, rig, ck.scene); }   // the stand-in's cockpit moves over, as loaded
  disposeStandIn(from, standIn, rig);
  state.standIn = null;
  state.swapAt = performance.now();
  state.swapInfo = { loaded: up.tLoaded, rig: up.tRig, compiled: up.tCompiled, swap: state.swapAt };   // test hook
  console.log(`[app] full aircraft model in ${((state.swapAt - (state.readyAt || state.swapAt)) / 1000).toFixed(1)} s after the start`);
  if (ck) return;
  if (def.model.cockpitUrl && rig.attachCockpit) {
    // setupCockpit binds to state.rig at completion. Keep the original
    // in-flight request, backoff, or first-view trigger across the swap.
    if (!from.attachCockpit) setupCockpit(def);
  } else { state.displays = []; bindDisplays(def, rig); }
}
/** Dispose the stand-in's materials and split gear. Keep shared airport geometries and textures. */
function disposeStandIn(from, standIn, keep) {
  const kept = new Set();
  keep.object.traverse((o) => { for (const m of [].concat(o.material || [])) kept.add(m); });
  const mats = new Set(standIn && standIn.lodParts ? standIn.lodParts.materials : []);
  from.object.traverse((o) => { for (const m of [].concat(o.material || [])) if (m && !kept.has(m)) mats.add(m); });
  for (const m of mats) if (m.name !== 'shadow-proxy') m.dispose();   // (the proxies' material is shared, module-cached)
  for (const geometry of standIn?.lodParts?.geometries || []) geometry.dispose();
  from.object.traverse((o) => { if (o.isBatchedMesh && (o.userData.shadowProxy || o.userData.ownGeometry)) o.dispose(); else if ((o.userData.shadowProxy || o.userData.ownGeometry) && o.geometry) o.geometry.dispose(); });   // (their own geometries)
}
const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap', 'specularMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap',
  'specularIntensityMap', 'specularColorMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap', 'envMap'];
/** Image textures of a subtree that are not on the GPU yet. */
function texturesIn(root) {
  const out = new Set();
  const add = (t) => {
    if (!t || !t.isTexture || t.isRenderTargetTexture || t.isCubeTexture || t.isVideoTexture || t.isCanvasTexture) return;
    if (!backend.textureReady(t)) out.add(t);
  };
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m) continue;
      for (const k of TEX_KEYS) add(m[k]);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) add(u.value);
    }
  });
  return out;
}

/**
 * compileAsync for a subtree that is already in the scene. three.js' compile(object, camera, targetScene) is made for an
 * object about to be added: it counts the lights of targetScene *and* of the object, so the aircraft's own landing and
 * cockpit lights were counted twice when the rig (or its cockpit) was compiled in place. Every program built there had
 * light counts the frames never use (wasted links, the screen materials linked again at their first draw), and the
 * renderer's light state stayed doubled until the next frame's light setup, which comes after its shadow pass: that pass
 * built four more depth programs, synchronously, right after the first playable frame (Chromium and Firefox alike).
 * The subtree is taken out of its parent for the duration of the call (compile() itself is synchronous; the promise
 * only polls the programs), so each light counts once.
 */
function compileInScene(obj) {
  const parent = obj.parent, i = parent ? parent.children.indexOf(obj) : -1;
  if (i < 0) return compileAll(renderer, obj, camera, scene);
  parent.children.splice(i, 1);
  obj.parent = null;
  try { return compileAll(renderer, obj, camera, scene); } finally { parent.children.splice(i, 0, obj); obj.parent = parent; }
}

// The D3D11 first cockpit frame otherwise links an extra glass variant when
// the player presses T. This is also needed on a stand-in's replacement rig.
// (not with the simple glass of low and medium: inside, that one is drawn instead)
function compileAircraftViews(rig, compile) {
  const glass = rig?.innerGlass?.warm((mesh) => inTime(renderer.compileAsync(mesh, camera, scene), 300000));
  const all = rig?.compileBothGlassSides && !(quality.plainGlass && rig.innerGlass) && rendererKind === 'webgl' && hardwareD3D11(detectDevice()) ? rig.compileBothGlassSides(compile) : compile();
  return glass ? Promise.all([all, glass]) : all;
}
/** The canopy from inside, on the presets with plainGlass (src/aircraft/inner-glass.js). */
function simpleInnerGlass(rig) {
  if (rendererKind !== 'webgl') return;
  if (params.get('walls') !== '1') splitWalls(rig.object, (m) => m.name === 'canopy_glass_rt');   // (?walls=1: three turns the one material around, as before)
  const sun = new THREE.Color(), light = { env: null, envIntensity: 1, sun, sunDir: null };
  rig.innerGlass = installInnerGlass(rig, () => !!quality.plainGlass, () => {
    const e = state.world && state.world.environment;
    if (!e || !e.sun) return null;
    light.env = scene.environment; light.envIntensity = scene.environmentIntensity; light.sunDir = e.lightDirection;
    sun.copy(e.sun.color).multiplyScalar(e.sun.intensity);
    return light;
  });
}

// ---- pre-warm (plan #4): the first playable frame without the start-up stutter
// Compile every material of the scene against the final lights (in parallel where KHR_parallel_shader_compile exists),
// then render the start view once behind the loading screen (it uploads the textures the view shows), then lift it.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 250); });   // (hidden tab: no rAF)
const afterFrames = (n, fn) => (n <= 0 ? fn() : requestAnimationFrame(() => afterFrames(n - 1, fn)));
const DECK_WAIT = 2500, CARD_WAIT = 700;   // ms
/** What the small map shows at `p`: the world's own sheet, or else the map's picture. (Without it the world map would draw the big map's card.) */
const smallMap = (p) => state.world?.terrain?.chartAt?.(p)?.image;
/** Waits until the card has done everything it was sent so far, at most `most` ms. */
async function cardDone(most) {
  const gl = backend.isNode ? null : renderer.getContext(), until = performance.now() + most;
  const sync = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (gl) gl.flush();
  do await nextFrame(); while (sync && !gl.isContextLost() && performance.now() < until && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED);
  if (sync) gl.deleteSync(sync);
}
async function prewarm() {
  if (document.hidden || params.get('prewarm') === '0') return;
  const t = performance.now(), info = { programs0: backend.programCount() };
  let rehearsed = null;
  state.world?.setLinking?.();
  state.warming = true;   // the loop keeps streaming and places aircraft + camera, but neither steps the flight nor renders
  if (!handheld && !state.slowLine && params.get('early') !== '0') state.world?.setEarly?.();   // (what else the first seconds of the flight would read)
  try {
    await nextFrame();
    info.frameMs = Math.round(performance.now() - t);
    // The cockpit is read at the same time and is here a moment later: its programs and pictures belong behind the loading screen too,
    // not in the take-off run. A slow line does not hold the start up.
    if (state.deckReady && !state.rig?.cockpitReady && !state.slowLine) {
      await Promise.race([Promise.all([state.deckReady, avionics()]).catch(() => {}), sleep(DECK_WAIT)]);
      info.deckMs = Math.round(performance.now() - t) - info.frameMs;
    }
    // (again while the world keeps streaming during the wait: the second pass only finds what arrived meanwhile)
    for (let pass = 0, until = performance.now() + 5000; pass < 3 && performance.now() < until; pass++) {
      const n = backend.programCount();
      const compile = () => compileAll(renderer, scene, camera, scene);
      await Promise.race([pass ? compile() : compileAircraftViews(state.rig, compile), sleep(until - performance.now())]);
      if (pass > 0 && backend.programCount() === n) break;
    }
    info.compileMs = Math.round(performance.now() - t) - info.frameMs - (info.deckMs || 0);
    info.programs1 = backend.programCount();
    while (state.texQueue.length) renderer.initTexture(state.texQueue.shift());   // the aircraft's textures not uploaded yet
    while (state.deckStrips?.left) { state.deckStrips.step(4 * STRIP_BYTES); await nextFrame(); }   // (the cockpit's, 8 MB a frame)
    if (!handheld) {
      loading.thin();
      // (the tanker's card too, where one can be called: without it the first call held the picture up for 0.2 s while the browser compiled
      // what the card is painted with)
      rehearsed = rehearse(hudRoot, RECEIVERS.has(state.def.id) && !state.mission && !state.duel && !shared.retentionIntent ? panelSample() : []);
    }
    state.warming = 'render';   // one frame rendered behind the loading screen (uploads the textures of the start view)
    for (let n = renderCount, i = 0; renderCount === n && i < 8; i++) await nextFrame();
    // The loading screen starts to fade when the card is through with that frame, not when it has been sent: the drivers compile and place
    // things at their first use, and the page's gauges are painted for the first time in it. Two or three frames where that is quick.
    const drawn = performance.now();
    await nextFrame();
    await cardDone(CARD_WAIT);
    info.doneMs = Math.round(performance.now() - drawn);
  } catch (e) { console.warn('[app] prewarm', e); } finally { state.warming = false; rehearsed?.(); }
  state.prewarmMs = Math.round(performance.now() - t);
  state.prewarmInfo = Object.assign(info, { totalMs: state.prewarmMs, programs2: backend.programCount() });
}

/**
 * The rig's lights stay in the light list whatever their intensity: a rig that hides its landing SpotLight while it is
 * off (A320) changed the scene's light count at every landing-light switch, and three.js recompiles every lit program
 * for a new count (a freeze at take-off and on approach, seconds long in WebKit, which compiles on the main thread).
 * Off = intensity 0: the same picture.
 */
function keepLightCount(rig) {
  let list = rig.__lights;
  if (!list) { list = rig.__lights = []; rig.object.traverse((o) => { if (o.isLight) list.push(o); }); }
  for (const l of list) if (!l.visible) l.visible = true;
}

// Aircraft shadow casters on phones / tablets (2048² map; near cascade ≈ 10 cm per texel up to ~130 m, far cascade ≈ 25 cm
// up to 500 m). Each casting mesh costs one draw call per cascade: with 82 casters the F-16 was 164 of a tablet's ~410
// draw calls per frame. Parts smaller than SMALL_CASTER (bounding radius: nav / lamp lenses, the pilot's visor and
// straps, the nose wheel hub) cover ≤ 3 texels that the PCF filter blurs away: no shadow. Parts smaller than FAR_CASTER
// (the pilot, nozzle petals, wheels, speed brakes) skip the far cascade, which only shades the aircraft's shadow on the
// ground seen from 130–500 m: there they are ≤ 2 texels. More than FAR_AGL above the ground the aircraft's shadow falls
// beyond the 500 m shadow range whatever the sun's elevation (ray length = height / sin(elevation)): then no part of it is
// drawn into the far cascade (its self-shadowing comes from the near one). Desktop classes keep every caster.
const SMALL_CASTER = 0.15, FAR_CASTER = 0.5, FAR_AGL = 550;
const mobileShadows = quality.deviceClass === 'phone' || quality.deviceClass === 'tablet';
/** Frustum test that refuses the sun's far cascade (three.js culls every shadow caster per cascade frustum). */
function farCascadeTest(frustum) {
  const env = state.world && state.world.environment, sh = env && env.sun && env.sun.shadow;
  if (sh && sh.getFrustum && frustum === sh.getFrustum(1) && sh.getViewportCount() > 1) {
    const f = state.view;   // (sim split: the snapshot)
    if (this.__farSmall || (f && f.agl > FAR_AGL)) return false;
  }
  return this.__intersectsFrustum(frustum);
}
/** The rig's shadow-only proxies (src/core/shadow-proxy.js rigidShadowProxies), after setupShadows has set its meshes'
 *  shadow flags; none while shadows are off (made when the quality switch turns them on). */
function rigShadowProxies(rig, cockpitOnly = false) {
  if (!rig || !renderer.shadowMap.enabled || backend.isNode) return;
  unbatchRigCasters(rig.object);
  if (!cockpitOnly) rig.shadowProxies?.();
  // A stand-in hands the very same deck meshes to the final rig. Wrap their
  // frustum tests only once, after the handoff, with the final rig's pivots.
  if (!state.night && !mobileShadows && rig !== state.standIn?.rig) rig.cockpitShadowProxies?.();
  if (params.get('acshadow') !== 'parts' && params.get('acshadow') !== '0') batchRigCasters(rig.object);   // (?acshadow=parts: a draw per moving part, as before)
}
function setupShadows(root) {
  if (mobileShadows) root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    // glass, plumes and other see-through materials neither cast shadows nor darken the cockpit
    const seeThrough = [].concat(o.material).some((m) => m && (m.transparent || m.transmission > 0 || m.blending === THREE.AdditiveBlending));
    let cast = !seeThrough || !!o.customDepthMaterial;   // rigs may give see-through parts (rotor disc) a custom shadow
    if (cast && mobileShadows && !o.customDepthMaterial && o.geometry) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
      if (r < SMALL_CASTER) cast = false;
      else if (!o.__intersectsFrustum) { o.__intersectsFrustum = o.intersectsFrustum; o.intersectsFrustum = farCascadeTest; o.__farSmall = r < FAR_CASTER; }
    }
    o.castShadow = cast;
    o.receiveShadow = true;
  });
}

// The avionics (≈ 2,500 lines of display drawing code) are not needed for the menu or the first frame: their own chunk,
// fetched when a cockpit's displays are bound (the start bundle is smaller; from the cache it resolves in a few ms).
let avionicsP = null;
const avionics = () => avionicsP || (avionicsP = loadCode(() => import('../avionics/index.js')).catch((e) => { avionicsP = null; throw e; }));
/** Behind Direct3D 11 the processor draws every display and sends it up, so there the large ones (1024 px) are made at half the size
 *  while the screen shows them smaller still (flight-deck.js displayLimit: the wheel zooms the cockpit up to six times). */
const DISPLAYS_BY_CPU = !backend.isNode && hardwareD3D11(detectDevice()), HALF_DISPLAYS = DISPLAYS_BY_CPU && !switchedOff('half', detectDevice());
let displaySize = Infinity, refitting = false;
function deckFactory(module, def) {
  const make = panelFactory(module.createDisplay, def.id, DISPLAYS_BY_CPU);
  if (!HALF_DISPLAYS) return make;
  if (!state.displays.length) displaySize = displayLimit(renderer.domElement.height, cameraRig.view === 'cockpit' ? camera.fov : 100);
  const maxSize = displaySize;
  return (type, options) => make(type, { ...options, maxSize });
}
/** The zoom, the window or the resolution changed what the screen shows of a display: the same screens with displays of the other size, one a frame. */
async function refitDisplays(size) {
  const list = state.displays, { def, rig } = state, old = [];
  displaySize = size; refitting = true;
  try {
    const createDisplay = deckFactory(await avionics(), def);
    for (const s of list) {
      await nextFrame();
      if (state.displays !== list || state.halted) return;   // another aircraft meanwhile
      const display = createDisplay(s.type, screenOptions(s.mesh, rig));
      if (display === s.display) continue;   // (it has one size only)
      if (!display.draws) { display.update(0, state.view, state.world, true); renderer.initTexture(display.texture); }
      old.push([s.display, s.mesh.material]);
      s.mesh.material = bindScreenMaterial(display, s.type);
      s.display = display;
    }
    state.panelClock = panelClock(list);
    await nextFrame(); await nextFrame();   // (the new materials hold the programs now)
  } catch (e) { console.warn('[app] displays', e); } finally {
    refitting = false;   // (the replaced ones go in any case, also when another aircraft came in between)
    for (const [display, material] of old) { material.dispose(); if (![...list, ...state.displays].some((s) => s.display === display)) display.dispose(); }
  }
}
// mesh/eye/root let the avionics align HUD symbology with the real glass and skip redraws of off-screen displays
const screenOptions = (mesh, rig) => ({ mesh, eye: rig.eye.pilot, root: rig.object, eyeOffset: cameraRig.cockpitEyeOffset });
function bindDisplays(def, rig, inDeck = false) {
  const list = Object.entries(def.model.displays || {});
  if (!list.length) return;
  return avionics().then(module => {
    if (state.def && state.def !== def) return;   // another aircraft meanwhile
    const createDisplay = deckFactory(module, def);
    let added = 0;
    for (const [meshName, type] of list) {
      const mesh = rig.screens[meshName];
      if (!mesh) { console.warn(`[app] screen mesh ${meshName} missing`); continue; }
      if (state.displays.some((d) => d.mesh === mesh)) continue;
      const display = createDisplay(type, screenOptions(mesh, rig));
      mesh.material = bindScreenMaterial(display, type);
      state.displays.push({ display, mesh, type });
      added++;
    }
    // Detached cockpits get one subtree compile in attachCockpit. Walking the
    // entire exterior here as well stalls the very frame that changes view.
    if (added && (inDeck || DISPLAYS_BY_CPU)) {   // (there a display costs 1 to 5 ms: not all of them on one frame)
      const idle = !backend.isNode && quality.deviceClass === 'phone' && detectDevice().engine === 'webkit';
      state.panelClock = panelClock(state.displays, idle ? texture => renderer.initTexture(texture) : null);
    }
    if (added && !inDeck) compileInScene(rig.object).catch(() => {});
  }).catch((e) => { if (!isNetworkError(e)) console.warn('[app] avionics', e); });
}

/**
 * Self-lit screens. The display supplies its blend mode and optional cutout for dial apertures.
 * Additive HUDs use premultiplied pixels, while a normal-blended HUD can carry a dark daylight outline.
 */
function bindScreenMaterial(display, type) {
  const hud = type.endsWith('.hud');
  return new THREE.MeshBasicMaterial({
    map: display.texture, toneMapped: false,
    transparent: hud, blending: display.blending, alphaTest: display.alphaTest, depthWrite: !hud,
    premultipliedAlpha: hud && display.texture.premultiplyAlpha === true,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
}

function bindFlightEvents(flight) {
  flight.on('takeoff', () => flightStats.takeoff());   // (crash phase 'to': the model's own take-off, with its hysteresis)
  flight.on('autopilot', (e) => {
    const f = e.refused ? { st: 'refused' } : e.on ? null : flightStats.apOff(e.reason);
    if (f) trackEvent('ap', { ac: state.choice?.aircraftId, ...f });
  });
  flight.on('nav', (e) => { if (e.type === 'unstable') trackEvent('ap', { ac: state.choice?.aircraftId, st: 'unstable' }); });
  flight.on('crash', () => {
    if (state.mission && state.mission.claimCrash(flight)) return;   // missions hook: a rated ditching is not a crash
    if (ffc && ffc.onCrash(flight)) return;   // free-flight challenges hook: running runs fail, the flight's results show
    audio.play('crash'); hud.showCrash(flight.crashReason);
    state.crashTimer = state.mission ? 0 : 4;   // missions hook: the results screen instead of the automatic reset
  });
  flight.on('touchdown', (i) => {
    if (landingP) return;   // missions hook: the landing score card (src/ui/landing.js) replaces this message
    const vs = Math.abs(i.verticalSpeed);
    if (!flight.crashed) hud.showMessage((vs < 1 ? $t('Tereyağı gibi iniş!') : vs < 2.5 ? $t('Güzel iniş.') : $t('Sert iniş.')) + (i.onRunway ? '' : $t(' (pist dışı)')), 2500);
  });
  flight.on('takeoff', () => hud.showMessage($t('Kalkış!'), 1500));
  // refused commands used to be silent (N with the lever above idle, e.g. after an autoland; G on the ground)
  flight.on('warning', (w) => {
    if (!w || !w.on) return;
    if (w.type === 'reverserInhibit') hud.showMessage($t('Ters itki yalnızca yerde ve gaz rölantideyken (Z)'), 2000);
    else if (w.type === 'gearLocked') hud.showMessage($t('Yerdeyken iniş takımı toplanamaz'), 1500);
  });
}

/** ?sim=worker: the random-failure scheduler's settings / tutorial state (in-thread it reads window.__game). */
function sendFailureHost() {
  const mode = settings.failures, hold = !!onboarding.tutorialActive;
  if (mode === failHostSent.mode && hold === failHostSent.hold) return;
  failHostSent.mode = mode; failHostSent.hold = hold;
  simHost.setFailureHost(mode, hold);
}

// near a holy place of the World map display smoke and flares rest (src/maps/world/holy-places.js), and a press says so
let holy = false, holyWait = 0;
const holyText = () => hud.showMessage($t('Kutsal yerlerin yakınında ısı fişeği ve gösteri dumanı kapalı.'), 3500);
function checkHoly(fv, dt) {
  if (!state.smoke && !state.flares || (holyWait -= dt) > 0) return;
  holyWait = dt > 0 ? 0.5 : 0;   // (held: at every step, a resumed flight is put elsewhere meanwhile)
  holy = !!activeMap().module?.holy?.(fv.position.x, fv.position.z);
  if (holy && state.smoke?.on >= 0) { state.smoke.on = -1; holyText(); }
}

// ---- display smoke (src/app/smoke.js): the livery's or the model's smoke points; N cycles the colours, then off
function setupSmoke(def) {
  const spec = (state.livery && state.livery.spec.smoke) || def.model.smoke || null;
  if (state.smoke) for (const e of state.smoke.emitters) e.clear();
  if (!spec) { state.smoke = null; touchUI.setSmoke(false); return; }
  if (!smokeSys) smokeSys = createSmoke(scene, { preset: quality.deviceClass === 'phone' ? 'phone' : 'desktop', maxEmitters: 4 });
  const emitters = (state.smoke && state.smoke.emitters) || [];
  while (emitters.length < spec.points.length) emitters.push(smokeSys.emitter());
  const colors = spec.colors || [spec.color || 'white'];
  state.smoke = { sys: smokeSys, spec, colors, on: -1, ran: 0, emitters, points: spec.points.map((p) => new THREE.Vector3(...p)) };
  touchUI.setSmoke(true, false);
}
let smokeSys = null, smokeLit = false, smokeT = 0;   // (smoke ages with the simulation: still while paused)
const smokeP = new THREE.Vector3();
function cycleSmoke() {
  const s = state.smoke;
  if (holy) { holyText(); return; }
  s.on = s.on + 1 >= s.colors.length ? -1 : s.on + 1;
  if (s.on >= 0) flightStats.smoke();
  audio.play('switch');
  const name = s.on < 0 ? null : s.colors[s.on];
  hud.showMessage(name ? $t`Duman: ${SMOKE_NAMES[name] || name}` : $t('Duman kapalı'), 1000);
  touchUI.setSmoke(true, s.on >= 0);
}
const SMOKE_NAMES = { white: $t('beyaz'), red: $t('kırmızı'), blue: $t('mavi'), yellow: $t('sarı'), green: $t('yeşil') };
function updateSmoke(rig, fv, dt) {
  const s = state.smoke;
  if (!s || !smokeSys) return;
  if (!smokeLit && aerialParams.sunColor) {
    smokeSys.setLighting({ sunColor: aerialParams.sunColor, ambient: aerialParams.ambient, sunDir: aerialParams.sunDir });
    smokeLit = true;
  }
  s.ran = state.mission?.phase === 'run' ? s.ran + dt : 0;   // (s since "Başla")
  if (!state.duel && !s.hinted && state.readyAt && !fv.onGround && s.on < 0 && !holy && keyHintDue(state.mission, s.ran, hud.talking)) {   // once per flight: where the smoke is
    s.hinted = true;
    hud.showMessage($t`${touchUI.active ? $t('DUMAN') : input.kind === 'pad' ? 'L3' : 'N'}: gösteri dumanı`, 2500);
  }
  if (s.shown !== s.on) { s.shown = s.on; touchUI.setSmoke(true, s.on >= 0); }   // (a mission may switch it too)
  // no smoke on the ground or after a crash (the pilots switch it on in the air)
  const on = s.on >= 0 && !fv.crashed && !fv.onGround;
  const rgb = on ? SMOKE_COLORS[s.colors[s.on]] || SMOKE_COLORS.white : null;
  rig.object.updateWorldMatrix(true, false);   // (its own matrix alone: the walk through every part is the renderer's)
  for (let i = 0; i < s.emitters.length; i++) {
    const p = s.points[i];
    if (!p) { s.emitters[i].emit(smokeP, false); continue; }
    s.emitters[i].emit(smokeP.copy(p).applyMatrix4(rig.object.matrixWorld), on, rgb);
  }
  smokeT += dt;
  smokeSys.update(smokeT);
}

// ---- display flares (src/app/flares.js): fighters; Space / A / FLARE in the air. Mode from the menu (Sınırlı | Sınırsız)
const FLARE_KEY = 'gokyuzu-sf.menu.flares';
function flareMode() {
  // (the menu's choice first: a page opened with ?flares= keeps the parameter, but "Sınırlı / Sınırsız" picked in the
  // menu wins, as fuel does)
  const c = state.choice && state.choice.flares;
  if (FLARE_MODES.includes(c)) return c;
  const q = params.get('flares');
  if (FLARE_MODES.includes(q)) return q;
  const v = storageGet(FLARE_KEY);
  return FLARE_MODES.includes(v) ? v : 'limited';
}
let flareFx = null, flareT = 0;
// flight summary of the gameplay beacons (src/core/flight-stats.js): added to fly / land / crash / end (the report joins
// takeoff and ffc to the page's `fly` by the session)
const flightStats = createFlightStats();
const telemetryOn = telemetryEnabled();   // (fixed for the page: Do Not Track, GPC, ?telemetry=0, localhost)
let legMetrics = null;
if (telemetryOn) {
  addEventListener('pagehide', e => legMetrics?.pagehide(e.persisted));
  addEventListener('pageshow', e => { if (e.persisted) legMetrics?.pageshow(); });
}
for (const t of ['fly', 'land', 'crash', 'end', 'assist']) setEventExtras(t, (d) => flightStats.fields(t, d), 'flight');
// where the flight went, coarsely; what the page was doing when it was left
const flightLog = createFlightLog({ state, map: activeMap, send: trackEvent });
for (const t of ['fly', 'takeoff', 'land', 'crash', 'end']) setEventExtras(t, () => flightLog.fields(t), 'log');
setEventExtras('end', () => ({ mo: !state.t0 ? 'menu' : !state.readyAt ? 'load' : state.mission && state.mission.hold ? 'card' : state.view && state.view.crashed ? 'crash'
  : navMap.isOpen ? 'map' : state.paused ? 'pause' : 'fly' }), 'place');
addEventListener('pagehide', () => {   // left before the flight began: how long the player waited, and for what
  if (state.t0 && !state.readyAt && !state.halted && !loadFailed) trackEvent('ld', { ph: perf.loadPhase(), sec: Math.round((performance.now() - state.t0) / 1000), hid: document.hidden ? 1 : undefined });
});
function setupFlares(def, rig, combat) {
  const on = !state.choice?.duel && !state.plan?.mission.noFlares && (hasFlares(def.spec) || (combat && carriesStores(def.spec.id)));
  input.setFlares(on);
  touchUI.setFlares(on);
  if (!on) { state.flares = null; hud.setFlares(null); if (flareFx) flareFx.clear(); return; }
  if (!flareFx) flareFx = createFlares(scene, { preset: quality.deviceClass === 'phone' ? 'phone' : 'desktop', light: flareLight });
  const mode = flareMode();
  // phones: a salvo every 1.3 s while held (their pool of 14 then burns each flare its full time)
  const logic = state.flares && state.flares.logic ? state.flares.logic : createFlareLogic({ mode, holdInterval: quality.deviceClass === 'phone' ? 1.3 : undefined });
  logic.setMode(mode);
  state.flares = { logic, points: dispenserPoints(rig.bounds), lit: false, hinted: false, hintWait: state.smoke ? 3 : 0, ran: 0, shownKey: null };   // (hintWait: after the smoke toast)
}
const flareVel = new THREE.Vector3();
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function updateFlares(rig, fv, dt) {
  const F = state.flares;
  if (!F) return;
  const airborne = !!(state.readyAt && !fv.onGround && !fv.crashed);
  input.setAirborne(airborne);
  if (!F.lit && aerialParams.sunColor) { flareFx.setLighting({ sunColor: aerialParams.sunColor, ambient: aerialParams.ambient, sunDir: aerialParams.sunDir }); F.lit = true; }
  const L = F.logic;
  F.ran = state.mission?.phase === 'run' ? F.ran + dt : 0;   // (s since "Başla")
  if (dt > 0) {
    const held = airborne && input.state.flare;
    if (!held) F.holy = false; else if (holy && !F.holy) { F.holy = true; holyText(); }   // (told once a press, also one held on the way in; held on the way out it fires nothing until it is let go)
    const n = L.update(dt, held && !F.holy);
    input.flareTaken();
    if (n) {
      state.online?.combat?.flare();
      flightStats.flare(n);
      if (fv.velocity) flareVel.copy(fv.velocity); else flareVel.set(0, 0, 0);
      flareFx.salvo(rig.object, flareVel, F.points);
      audio.play('flare');
      if (audio.flares) audio.flares({ left: L.count, limited: L.mode === 'limited' });   // the fighters' CHAFF FLARE, LOW, OUT
    }
    if (L.empty) { hud.showMessage($t`Flare kalmadı · ${mmss(L.refillLeft)} sonra dolar`, 1500); if (audio.flares) audio.flares({ left: 0, limited: true, empty: true }); }
    // the flare toast waits until the smoke toast (same first frame in the air) has been read; in a mission also for its first words
    if (!F.hinted && airborne && !holy && (F.hintWait -= dt) <= 0 && keyHintDue(state.mission, F.ran, hud.talking)) { F.hinted = true; hud.showMessage($t`${touchUI.active ? 'FLARE' : input.kind === 'pad' ? 'A' : $t('Boşluk')}: ısı fişeği${L.mode === 'unlimited' ? $t(' (basılı tut)') : ''}`, 2500); }
  } else { L.release(); input.flareTaken(); }   // (a tap while paused fires nothing on resume)
  flareT += dt;
  flareFx.update(dt, flareT);
  // HUD / phone button: what is left
  const lim = L.mode === 'limited';
  const key = (lim ? L.count * 1000 + Math.ceil(L.refillLeft) : -1) * 8 + (touchUI.active ? 4 : 0) + (airborne ? 2 : 0) + (input.touch.flare ? 1 : 0);   // (touchUI.active: a hybrid's controls built mid-flight)
  if (key === F.shownKey) return;   // (the texts are made only when they change)
  F.shownKey = key;
  const txt = !lim ? '∞' : L.count > 0 ? String(L.count) : mmss(L.refillLeft);
  hud.setFlares(`FLR ${!lim ? '∞' : L.count}${lim && L.count < L.capacity ? ` · ${mmss(L.refillLeft)}` : ''}`, !lim ? 2 : L.count > 0 ? 2 : 1);
  touchUI.setFlareState(airborne, txt, lim && L.count === 0);
}

// display liveries (src/app/display-tips.js): the smoke / flare keys in the F1 help, and a card the first time airborne
let displayTip = null;
const keyDevice = () => (touchUI.active ? 'touch' : input.kind === 'pad' ? 'pad' : 'keys');
const displayOpts = () => ({ smoke: state.smoke ? state.smoke.colors : null, flares: !!state.flares, mode: state.flares ? state.flares.logic.mode : 'limited', device: keyDevice() });
function setupDisplayHelp() {
  hud.setHelpExtra(state.smoke || state.flares ? displayHelp(displayOpts()) : null);
  state.helpDevice = keyDevice();
}
function checkDisplayTip(fv, dt) {
  if (state.helpDevice !== keyDevice() && (state.smoke || state.flares)) setupDisplayHelp();   // (touch / pad came in)
  const covered = state.paused || state.helpVisible || navMap.isOpen;   // (help / map / pause screen up: the card waits out of sight)
  if (displayTip) displayTip.update(dt, covered, onboarding.hintActive);
  const lv = state.liveryName;
  if (!lv || dt <= 0 || !state.readyAt || fv.onGround || fv.crashed || holy || state.mission || settings.tutorial === false) return;
  if (onboarding.tutorialActive || onboarding.keyCardActive || onboarding.hintActive || covered) return;   // (not under another card)
  if (!displayTip) displayTip = createDisplayTip(hud.element);
  if (displayTip.seen(lv)) return;
  if (displayTip.show(lv, displayOpts())) {   // the card says it all: no separate smoke / flare toasts this flight
    if (state.smoke) state.smoke.hinted = true;
    if (state.flares) state.flares.hinted = true;
  }
}

let placeAt = null;   // (online: next to another player instead of at the start)
function resetFlight() {
  if (!placeAt && state.online?.waiting()) return;
  // A worker may already have swapped tanks. Reset against the confirmed
  // load once, even if R is pressed repeatedly during that round trip.
  const order = state.weapons?.order;
  if (order?.delivering) { order.afterDelivery = resetFlight; return; }
  state.weapons?.reset();
  storesPage.on = false;
  legMetrics?.restart();
  if (state.longHaulUsed) clearResume();
  state.longHaul?.recorder.end();
  state.cruise?.stop();
  const s = placeAt ? { ...state.spawn, gate: undefined, hover: false, ...placeAt } : state.online ? state.online.start(state.spawn) : state.spawn;
  if (state.readyAt) state.world?.terrain?.resetOrigin?.();
  state.refuel?.reset(); state.refuelSoon?.forget();
  if (state.flares) { state.flares.logic.reset(); flareFx.clear(); }
  holyWait = 0;
  if (state.smoke) { state.smoke.on = -1; state.smoke.sys.clear(); touchUI.setSmoke(true, false); }
  state.engineSmoke?.clear();
  const load=s.gate && state.gateLoad;
  if (state.mission) state.mission.resetFlight();   // missions hook: the mission's start state, objectives and failures
  else {
    state.view.reset({ x: s.x, z: s.z, heading: s.heading, altitude: s.altitude, speed: s.altitude ? (s.hover && state.def.spec.category === 'helicopter' ? 0 : placeAt?.speed ?? state.def.spec.spawnSpeed) : undefined }, state.world, load?.initial || state.dispatch || {});
    if(load)load.shutDownAtGate(state.view);
  }
  if (landing) landing.reset();
  if (ffc) ffc.onReset();   // free-flight challenges hook: running runs end silently
  state.crashTimer = 0;
  simHost.afterSync(() => {   // (a worker host: once the reset is in the view; in-thread: now)
    state.online?.restarted();
    state.groundOps?.reset();
    if (!state.mission) legMetrics?.start();
    if(load) state.groundOps?.beginGate();
    if (input.setThrottle) input.setThrottle(state.view.throttle ?? 0);   // lever follows the reset engine state
    if (state.paused) state.longHaul?.refresh();
    syncRig();
  });
  onboarding.reset();   // onboarding hook: a running tutorial starts over from its first step
}

let prevPos = new THREE.Vector3(), prevQuat = new THREE.Quaternion();
function syncRig() {
  const p = state.view.position, q = state.view.quaternion;   // sim split: the render side reads the snapshot (FlightView)
  if (!Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w)) return;   // robustness: keep the last valid pose (the models crash themselves on NaN)
  state.rig.object.position.copy(p);
  state.rig.object.quaternion.copy(q);
}

// ---- actions ----
// The camera rig is created before the world exists: hand it a proxy that forwards to the real world once loaded.
const worldProxy = new Proxy({}, {
  get(_, key) {
    const w = state.world;
    if (!w) return key === 'getGroundHeight' || key === 'getObstacleHeight' ? () => 0 : key === 'hitTest' ? () => null : undefined;
    const v = w[key];
    return typeof v === 'function' ? v.bind(w) : v;
  },
});
const cameraRig = createCameraRig(camera, renderer.domElement, worldProxy);
Object.assign(state, { camera, cameraRig, renderer, scene, hud, audio, depthTarget });   // test hooks (CONTRACTS-SF.md §7)
if (maskMode === '1' || maskMode === 'order') {
  const { installDeckMask } = await loadCode(() => import('../core/deck-mask.js'));
  const stencil = maskMode === '1' && !depthTarget && !!renderer.getContext().getContextAttributes()?.stencil;
  state.deckMask = installDeckMask(renderer, state, stencil);
}
// robustness hook: context loss / GPU budget guard (src/core/gpu-guard.js); state.gpu is a test hook
gpu = createGpuGuard({
  renderer, backend, state, getQuality: () => quality, resuming: () => !!resume && !state.readyAt, phase: () => lossPhase(state, perf.loadPhase()),
  onHalt: () => { state.halted = true; audio.setPaused(true); },
  onStepDown: (id) => { setQualityLive(resolveQuality(id), $t`Grafik belleği sınırda: kalite ${QUALITY[id].label} yapıldı`); return true; },
  onInAppFailure: (retry) => showInAppFailure(retry),   // mobile hook: X / Instagram webview → "Safari'de aç" instead of a reload
});
state.gpu = gpu;
const SYSTEM_ACTIONS = ['gear', 'flapsDown', 'flapsUp', 'speedbrake', 'speedbrakeHold', 'speedbrakeRelease', 'reverser', 'canopy', 'lights', 'autopilot'];
for (const a of SYSTEM_ACTIONS) input.on(a, () => {
  if (a !== 'lights') state.cruise?.stop(a === 'autopilot' ? 'pilot' : 'manual');
  if (a === 'reverser' && state.smoke) { cycleSmoke(); return; }   // display aircraft: N (L3) = smoke, they have no reverser
  if (state.view) state.view.command(a);
});   // sim split: a command (republishes: touch reads reverserCmd right after)
input.on('autopilot', () => { if (audio.acknowledge) audio.acknowledge(); });   // silences an AP-disconnect alert (the causing press is ignored by audio)
input.on('camera', () => { if (!state.refuel?.nextShot()) hud.showMessage($t`Kamera: ${cameraRig.next()}`, 1000); });
input.on('cameraPrev', () => hud.showMessage($t`Kamera: ${cameraRig.prev()}`, 1000));
input.on('view', () => hud.showMessage(cameraRig.toggleView(), 1000));
// camera hook: direct cameras (Alt / Option + 1 … 7 and the HUD camera selector); again on bird's-eye flips north/track-up
input.on('cameraSelect', (id) => hud.showMessage(cameraRig.select(id), 1200));
// the detailed cockpit may still be streaming when the player first switches to it
for (const a of ['camera', 'cameraPrev', 'view', 'cameraSelect']) input.on(a, () => {
  if (cameraRig.view === 'cockpit' && state.rig && state.rig.cockpitReady === false)
    hud.showMessage(state.cockpitFailed ? $t('Kokpit yüklenemedi.') : $t('Kokpit yükleniyor…'), 1500);
});
input.on('lookBack', () => cameraRig.lookBack(true));
input.on('reset', async source => {
  if (!state.flight || (source === 'keyboard' && !await confirmFlight('reset', state, audio))) return;
  simAcc = 0;
  resetFlight();
  hud.showMessage($t('Yeniden başlatıldı'), 1000);
});
input.on('pause', () => {
  if (state.online) { hud.showMessage($t('Online uçuş duraklatılamaz'), 1200); return; }
  if (savedCruise && !state.readyAt) return;
  const paused = !(state.pauseAfterConfirm ?? state.paused);
  if (state.pauseAfterConfirm != null) state.pauseAfterConfirm = paused;
  else state.paused = paused;
  simAcc = 0;
  hud.setPaused(paused); audio.setPaused(paused);
  if (paused) { state.cruise?.stop(); state.longHaul?.refresh(state.longHaul.recorder.flush()); }
  else if (state.helpVisible) hud.showHelp(input.bindings, state.helpVisible = false);
});
input.on('hud', () => { if (hud.cycleMode) hud.cycleMode(); else { state.hudVisible = !state.hudVisible; hud.setVisible(state.hudVisible); } });   // full → compact → off
// M and Ayarlar → "Sesi kapat" are one persisted switch (src/audio/index.js toggleMute; state.userMuted mirrors it)
input.on('mute', () => { const m = audio.toggleMute ? audio.toggleMute() : audio.setMuted((state.userMuted = !state.userMuted)); hud.showMessage(m ? $t('Ses kapalı') : $t('Ses açık'), 900); });
input.on('help', () => { state.helpVisible = !state.helpVisible; hud.showHelp(input.bindings, state.helpVisible); });
input.on('menu', async () => { if (await confirmFlight('menu', state, audio)) goToMenu(); });
input.on('map', () => navMap.toggle('key'));   // navigation hook: J opens / closes the map (Esc closes it too)
input.on('refuel', () => { if (state.refuel) state.refuel.toggle(); else if (state.refuelSoon && listens(state, navMap.isOpen)) state.refuelSoon.call(); else askedInVain(state, navMap.isOpen); });
input.on('refuelPilot', () => state.refuel?.swap());
input.on('refuelFilm', () => state.refuel?.toggleFilm());
// an accidental tab close / reload mid-flight (Ctrl+W on Windows, Cmd+W, F5) asks first instead of losing the flight
guardUnload(() => !!state.flight && !state.halted && !state.leaving, () => state.longHaul?.recorder.end());

// ---- loop ----
const timer = new THREE.Timer();
timer.connect(document);
let fpsAcc = 0, fpsFrames = 0, fpsCpu = 0, fpsHitch = false, displayAcc = 0, renderCount = 0, simAcc = 0;
let panelWorkMs = 0, frameAt = 0;   // (this refresh's own time, s: the other players' clock)
const invertedInput = {};
// Frame pacing (src/app/frame-pacing.js): the flight cap per device class / setting, and low or no drawing behind the
// menu, the loading screen, the pause screen, the mission cards and the big map, and while parked with nothing moving.
const pacer = createFramePacer({ deviceClass: quality.deviceClass, setting: params.has('fps') ? params.get('fps') : settings.fps, enabled: params.get('pace') !== '0' });
state.pacing = pacer.stats; state.card = card;   // test hooks
state.encoder = encoderReport;   // (statistics)
// performance telemetry (src/core/perf-telemetry.js): only where the statistics are on; ?perftel=0 switches it off (A/B)
const perf = createPerfProbe({ renderer, backend, state, meter: gpu.meter, card, pacing: pacer.stats, enabled: telemetryEnabled() && params.get('perftel') !== '0', send: trackEvent, onMinute: setHeartbeatExtras, eachSecond: flightLog.tick });
state.perf = perf;   // test hook
state.backend = backend;   // test hook (renderer backend: kind, api, depth)
let loadFailed = false, lastInteraction = -1e9, lastMoveAt = 0, shadowAt = 0;
const interact = () => { lastInteraction = performance.now(); };
for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchstart', 'touchmove']) addEventListener(ev, interact, { capture: true, passive: true });
addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') interact(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { simAcc = 0; if (document.hidden) state.cruise?.stop('hidden'); });   // (no catch-up step after a hidden period)
// cockpit displays (2D canvas → texture uploads, plan 4.4): 15 Hz on phones, 20 Hz in WebKit (each canvas upload costs
// 20–60× more there: findings T2), 30 Hz elsewhere
const baseDisplayInterval = quality.deviceClass === 'phone' ? 1 / 15 : detectDevice().engine === 'webkit' ? 1 / 20 : 1 / 30;
let displayInterval = baseDisplayInterval;
// low power (frame-pacing.js: Safari's Low Power Mode / thermal mitigation run requestAnimationFrame at 30 Hz): a tablet
// saves like a phone while it lasts, no backdrop blur (index.html gk-noblur) and cockpit displays at 15 Hz
let lowPowerSeen = false, lowPower = false;
function applyLowPower(on) {
  if (quality.deviceClass !== 'tablet') return;
  lowPower = on;
  displayInterval = on ? 1 / 15 : baseDisplayInterval;
  plainPanels();
}
/** The flight without the blur behind the panels where it costs too much (quality.js plainPanels; the look phones have). The menu keeps its own. */
function plainPanels() {
  if (!loading || params.has('blur') || quality.deviceClass === 'phone' || detectDevice().os === 'android') return;   // (no flight yet: the menu; phones: always, above; Android: src/ui/touch.js)
  const root = document.documentElement.classList, on = noBlur(quality, lowPower);
  root.toggle('gk-noblur', on); root.toggle('gk-plain', on && quality.deviceClass !== 'tablet');   // (gk-plain: a computer's darker panels, src/ui/hud.js)
}
// ... except when a warning comes or goes (PULL UP, STALL …): then every display is drawn on that frame, also the slower pages
let lastWarnMask = 0;
let wasUnderMap = false, displaysStale = false;   // (frame(): leaving the big map → the cockpit displays redrawn)
/** The flight's warning flags as a bit mask (no allocation). */
function warnMask(w) { let b = 0, i = 0; if (w) for (const k in w) { if (w[k] === true) b |= 1 << i; i++; } return b; }
const lastCamPose = new THREE.Vector3(), lastCamQ = new THREE.Quaternion(), lastAcPos = new THREE.Vector3();
// opaque screens over a running page: the phone's portrait prompt "Telefonu yan çevir" (src/ui/touch.js; it pauses the
// flight and covers everything) — nothing is drawn under it
const coverEls = [...document.querySelectorAll('.gkx-rot')];
/** What the loop is doing now (frame-pacing.js modes). */
function paceMode(now) {
  if (document.hidden) return 'hidden';
  if (!state.readyAt) return loading && !loadFailed ? 'loading' : 'idle';
  for (const el of coverEls) if (el.classList.contains('on')) return 'covered';
  // (before pause: paused under the map, the 3D view is not drawn either; the paused flight streams at the overlay rate)
  if (navMap.isOpen) return state.paused || (state.mission && state.mission.hold) ? 'mapPaused' : 'map';
  if (state.paused || (state.mission && state.mission.hold)) return 'overlay';
  const f = state.view;   // (sim split: the snapshot)
  if (f && f.onGround && !f.crashed && now - lastMoveAt >= PACE.parkedAfterMs) return 'parked';
  if (slowFor >= PACE.cruiseSecs && now - lastInteraction >= PACE.cruiseAfterMs && f && !f.onGround && !f.crashed && !state.crashTimer) return 'cruise';
  return 'flight';
}
// what moves between simulation steps: the aircraft, the camera, a turning rotor, the controls and the animated surfaces
const VIS_KEYS = ['flaps', 'slats', 'spoilers', 'speedbrake', 'gear', 'canopy', 'aileron', 'elevator', 'rudder', 'stabilator'];
const lastVis = {};
// cruise (frame-pacing.js): seconds the picture has moved less than PACE.cruiseStepPx per cruise frame; screen motion = camera rotation +
// the ground's apparent motion (speed over height above it, the fastest part of the ground in view), in CSS px / s;
// never with a turning rotor (its blades would strobe at 20 fps)
let slowFor = 0, lastNoteAt = 0;
function noteCruise(now, flight, inp, vis) {
  const dts = (now - lastNoteAt) / 1000;
  lastNoteAt = now;
  const cruiseFps = pacer.cruiseFps;
  if (!cruiseFps || !(dts > 0 && dts < 0.5)) { slowFor = 0; return; }
  const rot = 2 * Math.acos(Math.min(1, Math.abs(lastCamQ.dot(camera.quaternion)))) / dts;
  const v = flight.velocity ? flight.velocity.length() : Math.abs(flight.airspeed || 0);
  const pxPerRad = window.innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
  const px = (rot + v / Math.max(Number.isFinite(flight.agl) ? flight.agl : 0, 30)) * pxPerRad;
  const still = px < PACE.cruiseStepPx * cruiseFps && Math.abs(inp.pitch) + Math.abs(inp.roll) + Math.abs(inp.yaw) < 0.02 && !state.paused && !state.online?.moving && !(vis.rotor && vis.rotor.rpm > 0.05);
  slowFor = still ? slowFor + dts : 0;
}
/** After a simulation step: anything moving restarts the parked timer and lets the shadow map update. */
function noteMotion(now, flight, vis) {
  const inp = input.state;
  noteCruise(now, flight, inp, vis);
  let moving = state.crashTimer > 0 || lastAcPos.distanceToSquared(flight.position) > 4e-4 || lastCamPose.distanceToSquared(camera.position) > 1e-4
    || 1 - Math.abs(lastCamQ.dot(camera.quaternion)) > 1e-8
    || (vis.rotor && vis.rotor.rpm > 0.05) || inp.pitch || inp.roll || inp.yaw || inp.brake || (state.online?.moving && !state.paused);
  for (const k of VIS_KEYS) { const v = vis[k]; if (typeof v === 'number') { if (Math.abs(v - (lastVis[k] ?? v)) > 1e-4) moving = true; lastVis[k] = v; } }
  if (moving || lastInteraction > lastMoveAt) lastMoveAt = now;
  lastAcPos.copy(flight.position); lastCamPose.copy(camera.position); lastCamQ.copy(camera.quaternion);
}
/**
 * Shadow map: the same picture while nothing moves (parked, pause, mission cards: the sun is fixed and the world's
 * casters are static), so the caster pass (35 % of the draw calls on high) is skipped there; refreshed every 2 s for
 * content that streams in meanwhile, and on the first frame anything moves again.
 */
/** What autoUpdate / needsUpdate of the shadow pass are set on: WebGLRenderer's shadow map; on the node path (no such
 * switches on WebGPURenderer's shadowMap) the sun's shadow, whose shadow node honours them. */
function shadowTarget() {
  const env = backend.isNode && state.world && state.world.environment;
  return env && env.sun ? env.sun.shadow : renderer.shadowMap;
}
function paceShadows(now) {
  const sm = renderer.shadowMap;
  if (!sm.enabled) return;
  const still = now - lastMoveAt > 300 && now - lastInteraction > 300;
  const t = shadowTarget();
  t.autoUpdate = !still || !pacer.enabled || pacer.stalled;
  if (still && now - shadowAt > 2000) { t.needsUpdate = true; shadowAt = now; }
  if (!still) shadowAt = now;
}
function frame(ts) {
  requestAnimationFrame(frame);
  timer.update(ts);
  const rawDt = timer.getDelta();
  pacer.raf(ts);
  // touch axes (stick / tilt / pedals) sampled here, right before the input module folds them in: the flight step below
  // uses the finger position of this refresh (they used to be written after the step: one step later, +33 ms at 30 fps)
  touchUI.sample();
  input.update(Math.min(rawDt, 0.1), state.paused && !!shared.modalOpen);
  if (state.halted) return;   // robustness: graphics failure being handled (notice shown, page reloading)
  simAcc += rawDt;
  frameAt = ts / 1000;
  const t0 = performance.now();
  const mode = paceMode(t0);
  let { sim, draw } = pacer.decide(ts, mode, { interacting: t0 - lastInteraction < PACE.interactMs, warming: state.warming });
  const underMap = mode === 'map' || mode === 'mapPaused';
  // the big map draws nothing under it: a resize there (setSize cleared the canvas) draws one frame for the margin;
  // leaving it, the cockpit displays (not seen for a while: their redraw paused) are redrawn on the next step
  if (resizedUnderCover) { resizedUnderCover = false; if (underMap && state.readyAt) draw = true; }
  if (wasUnderMap && !underMap) displaysStale = true;
  wasUnderMap = underMap;
  if (pacer.lowPower !== lowPowerSeen) { lowPowerSeen = pacer.lowPower; applyLowPower(lowPowerSeen); }
  if (!state.readyAt && state.texQueue.length && !state.upgrade) renderer.initTexture(state.texQueue.shift());   // aircraft textures while the world loads
  gpu.tick(Math.min(rawDt, 0.1));
  // telemetry on a refresh that simulates without drawing: under the open map (flight rate) the frame interval carries
  // on from here, so a hitch right after it closes is counted; at the slower overlay rates it restarts
  if (sim && !draw && state.readyAt) {
    if (mode === 'map') perf.carry(ts);
    else if (mode === 'mapPaused' || mode === 'covered' || mode === 'overlay') perf.frame(ts, mode);
  }
  if (!sim && !draw) {
    if ((mode === 'flight' || mode === 'parked' || mode === 'cruise') && cameraRig.view === 'cockpit' && state.panelClock?.idle) {
      try {
        if (state.panelClock.idle(state.view, state.world, t0)) panelWorkMs += performance.now() - t0;
      }
      catch (e) { gpu.renderFailed(e); }
    }
    return;
  }
  // A burst of deferred instrument updates is CPU time too. Excluding it
  // could cause the adaptive resolution heuristic to infer a slow GPU.
  const deckMs = panelWorkMs;
  panelWorkMs = 0;
  const dt = Math.min(simAcc, 0.1);
  if (sim) {
    if (state.cruise) state.cruise.elapsed = simAcc;   // uncut foreground time, before the presentation clamp
    simulate(dt, t0);
  }
  // robustness hook: a render that throws every frame draws nothing (the canvas shows the page background) → the guard
  // recovers like after a context loss; texture releases, GPU budget and the flight snapshot run in gpu.tick
  if (draw && state.warming !== true) {
    if (state.readyAt) paceShadows(t0);
    const env = state.world && state.world.environment;
    canvasSize.flush();
    const tr = performance.now();
    if (state.readyAt && mode === 'flight') card.begin();
    try {
      env?.beforeRender?.();   // include shadow preparation in frame timing and recovery
      if (state.night && NIGHTFX.apt && !backend.isNode) updateFieldView(state.rig, state.def?.spec, camera, state.view?.visual?.gear);
      if (state.deckStrips && cameraRig.view === 'cockpit') { state.deckStrips.finish(); state.deckStrips = null; }   // (an atlas half up: setupCockpit)
      renderer.render(scene, camera);
      gpu.renderOk();
    } catch (e) { gpu.renderFailed(e); }
    card.end();
    // Start processing the last commands while the browser finishes the
    // frame. flush() submits work without waiting for GPU completion.
    if (submitCockpit && state.readyAt && !state.halted && cameraRig.view === 'cockpit' &&
        (state.def?.id === 'a320neo' || state.def?.id === 'b737')) backend.gl().flush();
    renderCount++;
    pacer.drawn(ts, mode, t0 - state.readyAt > 8000, !card.known ? 0 : card.ms > 0 ? Math.max(card.ms, performance.now() - t0) : -1);   // (the first seconds of a flight stream and compile: not judged)
    card.read();
    if (state.readyAt) perf.frame(ts, mode, t0, tr, performance.now(), sim, deckMs);
    if (mode === 'flight') {   // dynamic resolution judges flight frames only (other modes draw slower on purpose)
      const cpu = performance.now() - t0 + deckMs;
      fpsAcc += dt; fpsFrames++; fpsCpu += cpu;
      if (cpu > 50) fpsHitch = true;   // a streaming / compile hitch is CPU work: never a reason for fewer pixels
      if (fpsAcc >= 1) {
        const fps = fpsFrames / fpsAcc;
        window.__fps = fps;
        // target: the flight cap, 60 without one (never fewer pixels for more than 60 fps on a 120 Hz screen; the refresh
        // estimate alone is not used: a GPU-bound device delivers every frame late and would look like a 30 Hz display; the cap is a slow
        // display's own rate where the card has room to spare, frame-pacing.js)
        const cap = pacer.cap(ts);
        if (state.flight) {   // (the first 6 s of a flight stream and compile: not judged)
          resolution.step({ fps, span: fpsAcc, cpuMs: fpsCpu / fpsFrames, cardMs: card.known ? card.ms : null, target: cap > 0 ? Math.min(cap, 60) : 60, hitch: fpsHitch || !state.readyAt || performance.now() - state.readyAt < 6000, locked: pacer.stats.locked30 });
          state.pixelRatio = resolution.pixelRatio; state.resolution = resolution.debug;   // test hooks
        }
        fpsAcc = 0; fpsFrames = 0; fpsCpu = 0; fpsHitch = false;
      }
    } else { fpsAcc = 0; fpsFrames = 0; fpsCpu = 0; fpsHitch = false; }
  }
  if (sim && state.upgrade) stepUpgrade(state.upgrade);
}
/**
 * An error in the streaming, a display, the HUD, a mission or the sound leaves the others and the picture alone: thrown out of the step it
 * kept the frame from being drawn, and one that came every frame stood the picture still for good (a canvas without roundRect, Chrome 92).
 * Told once per message, as an uncaught error: the statistics and the WASM model's way out (above) listen for those.
 */
const partErrors = new Set();
function partFailed(e) {
  const text = String((e && e.message) || e);
  if (partErrors.has(text) || partErrors.size >= 20) return;
  partErrors.add(text);
  if (typeof reportError === 'function') reportError(e); else setTimeout(() => { throw e; });
}
/** One simulation step (flight, rig, camera, world streaming, instruments, HUD, audio); t0 = this refresh's time. */
function simulate(dt, t0) {
  const elapsed = simAcc;   // active foreground seconds before the presentation clamp
  simAcc = 0;
  const up = state.upgrade;   // LOD start: the full model replaces the stand-in between two frames once it is ready
  if (up && up.compiled && up.textures && !up.textures.left && up.replayed === up.log.length) swapAircraft(up);
  const { rig, world } = state, fv = state.view;   // sim split: the loop talks to the SimHost; everything below reads the view
  perf.lap(-1);   // (statistics: where the step's time goes, src/core/perf-telemetry.js PARTS)
  if (fv && rig && world) {
    let simDt = dt;
    if (!state.paused && !state.halted && !state.warming && !(state.mission && state.mission.hold)) {   // missions hook: held for the briefing / results
      if (!fv.crashed && !state.online?.down()) {
        // invert pitch (settings) on a copy so the input module's own smoothing state is untouched
        let inp = input.state;
        if (settings.invertPitch) { inp = Object.assign(invertedInput, input.state); inp.pitch = -inp.pitch; }
        if (controlOwner?.control) inp = controlOwner.control(inp, dt);   // a system may hold the stick
        if (state.refuel) inp = state.refuel.control(inp, dt);   // assisted air refuelling: the virtual pilot's stick and lever
        if (simHost.kind === 'worker') sendFailureHost();
        try {
          if (state.cruise) simDt = state.cruise.advance(dt, inp);
          else simHost.step(dt, inp, world);
        }
        catch (e) { if (!fdmFailed(e)) throw e; return; }   // (?fdm=wasm: a failed core reloads on the JS model; no frame() on it)
        if (inp !== input.state) input.state.throttle = inp.throttle;   // models may back-drive the lever (helicopter hold)
      }
      if (state.crashTimer > 0 && (state.crashTimer -= dt) <= 0) resetFlight();
    }
    const vis = simHost.frame();   // sim split: getVisualState() once (as before), published + synced → state.view / view.visual
    state.longHaul?.update(t0);
    const reminder = state.view && state.remindArrival?.(state.view, state.navRoute?.approach);
    if (reminder) hud.showMessage(reminder, 8500);
    perf.lap(0);
    // (statistics off — Do Not Track, GPC, ?telemetry=0, localhost — nothing is measured; a reset of the view starts a new
    // crash-context segment, and the worker's answer to it is waited for)
    if (telemetryOn && state.readyAt && !state.paused && !state.halted && !state.warming && !(state.mission && state.mission.hold)) flightStats.step(dt, fv, cameraRig.view, simHost.resetting, cameraRig.mode, input.state);
    syncRig();
    state.online?.fly(dt, frameAt);
    state.refuel?.fly();   // the tanker, its boom and the contact, on the view's clock
    const rdt = state.warming ? 0 : dt;   // pre-warm frames place aircraft and camera without advancing their animations
    state.groundOps?.frame(vis, state.paused || state.halted ? 0 : rdt);
    rig.update(rdt, vis);
    rig.wash?.(state.paused || state.halted || (state.mission && state.mission.hold) ? 0 : rdt, world, quality.deviceClass === 'phone', quality.id === 'low' || quality.id === 'medium');   // (the helicopter's dust and spray near the ground)
    checkDisplayTip(fv, state.paused || state.halted || (state.mission && state.mission.hold) ? 0 : rdt);
    const effectDt = state.warming || state.paused || state.halted || state.mission?.hold ? 0 : simDt;
    checkHoly(fv, effectDt);
    updateSmoke(rig, fv, effectDt);
    state.engineSmoke?.update(rig, fv, effectDt, aerialParams);
    updateFlares(rig, fv, effectDt);
    keepLightCount(rig);
    cameraRig.update(rdt, fv);
    const apronView=state.groundOps?.film(cameraRig,camera);
    guardCamera();   // robustness hook
    state.weapons?.update(effectDt);
    state.online?.show(frameAt, rdt, pacer.stats.mode !== 'flight');
    const view = state.online?.down() || apronView || state.refuel?.film(rdt) ? 'exterior' : cameraRig.view;   // (the refuelling's film has its own cameras)
    rig.setView(view);
    if (state.upgrade) recordUpgrade(state.upgrade, rdt, vis, cameraRig.view);
    if (state.loadCockpit && cameraRig.view === 'cockpit') { const load = state.loadCockpit; state.loadCockpit = null; hud.showMessage($t('Kokpit yükleniyor…'), 1500); load(); }   // lazy cockpit
    if (state.cockpitFill && rig.illuminateCockpit) {
      rig.illuminateCockpit(state.cockpitFill, NIGHTFX.cockpit ? world.environment?.night : 0);
    } else if (state.cockpitFill) {
      // night (docs/visual/gece.md "cockpit"): a dim warm flood instead of the daylight fill, same light (count unchanged)
      const nk = NIGHTFX.cockpit && world.environment ? world.environment.night : 0;
      if (nk > 0 && !state.cockpitFill.userData.night) { state.cockpitFill.userData.night = true; state.cockpitFill.color.setHex(0xffc89a); }
      const coolDeck = world.environment?.daylight && state.def?.category === 'airliner';
      if (coolDeck && !state.cockpitFill.userData.cool) {
        state.cockpitFill.color.setHex(0xbddaff);
        state.cockpitFill.userData.cool = true;
      }
      state.cockpitFill.intensity = view === 'cockpit' ? (coolDeck ? 1.8 : 2.5 - 1.8 * nk) : 0;
      // the flight decks' baked daylight (emissive panel / dome textures, e.g. the A320's ck_*_baked) dimmed to a
      // night panel level; displays (screen_*) and lamp lenses (light_*) keep theirs. Scanned in the cockpit view
      // with a backoff: 1 s after the aircraft changes or a cockpit attaches, doubling (to 16 s) while a scan finds
      // nothing new (a settled rig is not walked every second)
      const nowS = performance.now() / 1000;   // (wall clock: a paused game steps with dt = 0)
      const ck = state.nightCk || (state.nightCk = { t: 0, gap: 1, root: null, gen: -1, done: new WeakSet() });
      if (ck.root !== rig.object || ck.gen !== (state.cockpitGen || 0)) { ck.root = rig.object; ck.gen = state.cockpitGen || 0; ck.gap = 1; ck.t = 0; }
      if (nk > 0 && cameraRig.view === 'cockpit' && nowS - ck.t > ck.gap) {
        ck.t = nowS;
        let found = 0;
        const dim = (m) => {
          if (!m || m.userData.twin || ck.done.has(m) || !m.emissive || !(m.emissiveIntensity > 0) || /^(screen|light)/i.test(m.name || '')) return;
          ck.done.add(m); found++;
          if (m.emissiveMap || /baked|panel|dome/i.test(m.name || '')) m.emissiveIntensity *= 1 - 0.92 * nk;
        };
        rig.object.traverse((o) => {
          if (!o.isMesh || /^(screen|light)/i.test(o.name)) return;
          if (Array.isArray(o.material)) for (const m of o.material) dim(m); else dim(o.material);
        });
        ck.gap = found ? 1 : Math.min(16, ck.gap * 2);
      }
    }
    perf.lap(4);
    try { world.update(dt, camera); } catch (e) { partFailed(e); }
    perf.lap(1);
    displayAcc += dt;
    const warn = warnMask(fv.warnings), warnNow = warn !== lastWarnMask;   // a warning that comes or goes: drawn now
    lastWarnMask = warn;
    // back from the big map: every display redrawn now (marked seen: their not-on-screen pause would skip them and the
    // first frame would show a texture up to 2 s old)
    const fresh = displaysStale;
    if (fresh) { displaysStale = false; const n = performance.now(); for (const d of state.displays) if (d.display.watched) d.display.lastSeen = n; }
    if (HALF_DISPLAYS && !refitting && cameraRig.view === 'cockpit' && state.displays.length) {
      const size = displayLimit(renderer.domElement.height, camera.fov, displaySize);
      if (size !== displaySize) refitDisplays(size);
    }
    const panelInterval = state.paused ? 0.5 : displayInterval;   // (nothing on them changes; the picture itself is drawn 5 times a second)
    if (state.panelClock) {
      try { state.panelClock(dt, panelInterval, fv, world, warnNow || fresh, t0); } catch (e) { partFailed(e); }
      displayAcc = 0;
    } else if (displayAcc > panelInterval || warnNow || fresh) {
      for (const d of state.displays) try { d.display.update(displayAcc, fv, world, warnNow || fresh); } catch (e) { partFailed(e); }
      displayAcc = 0;
    }
    perf.lap(2);
    try {
      state.refuel?.update();
      hud.update(fv, { world, spawn: state.spawn, view, ground: !!state.groundOps?.active,
        taxiReturn: state.groundOps?.taxiReturn });
      navMap.update(dt, fv, world);   // navigation hook: track trail, map redraw while open
    } catch (e) { partFailed(e); }
    try {
      if (!state.duel && !state.online) onboarding.update(dt, fv, { view: cameraRig.view, paused: state.paused });   // onboarding hook
      if (landing) landing.update(dt, fv);   // missions hook: landing score card (idle without a touchdown)
      if (state.mission) state.mission.update(dt, { paused: state.paused || !!state.warming });   // missions hook
      else if (ffc) ffc.update(dt, { paused: state.paused || !!state.warming });   // free-flight challenges hook
    } catch (e) { partFailed(e); }
    if (legMetrics) {
      try { legMetrics.frame(elapsed, simDt, document.hidden); } catch (e) { partFailed(e); }
    }
    try {
      touchUI.update(dt, fv, { view: cameraRig.view });   // mobile hook
      audio.update(dt, fv, { view, aircraftObject: rig.object, camera, resetting: simHost.resetting,
        ground: state.groundOps?.active, watchingService: !!apronView });
    } catch (e) { partFailed(e); }
    perf.lap(3);
    noteMotion(t0, fv, vis);   // frame pacing: parked with nothing moving
  }
}
// Camera sanity (robustness): a non-finite camera pose / lens draws nothing, and the rig's smoothing would keep it that
// way. Restore the last valid pose and restart the mode (its smoothing state re-initialises).
const lastCamPos = new THREE.Vector3(0, 100, 0), lastCamQuat = new THREE.Quaternion();
let camFaults = 0;
function guardCamera() {
  const p = camera.position, q = camera.quaternion;
  if (Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w + camera.fov + camera.near)) { lastCamPos.copy(p); lastCamQuat.copy(q); return; }
  p.copy(lastCamPos); q.copy(lastCamQuat);
  if (!Number.isFinite(camera.fov) || !Number.isFinite(camera.near)) { camera.fov = 60; camera.near = 0.5; camera.updateProjectionMatrix(); }
  const m = cameraRig.mode;
  try { cameraRig.select(m === 'orbit' ? 'chase' : 'orbit'); cameraRig.select(m); } catch { /* ignore */ }
  if (camFaults++ < 3) { console.warn('[app] camera pose was not finite; restored', m); gpu.report('nan', { cam: m }); }
}

// Quality change (settings or the GPU budget monitor), applied live (the shadows and the water a little later: live-quality.js).
function setQualityLive(q, message) {
  if (!q || q === quality) return;
  quality = shared.quality = q;
  state.lighter = false;
  pixelRatioLimits();
  resolution.relimit();
  plainPanels();
  if (depthTarget) depthTarget.samples = q.antialias ? 4 : 0;   // (a canvas keeps the antialiasing it was made with)
  shadowTarget().needsUpdate = true;   // (a new map size / range while the picture is still: frame pacing)
  liveQuality.set(q);
  hud.showMessage(message || $t`Grafik kalitesi: ${q.label}`, message ? 3000 : 1500);
  state.quality = quality;
}
// Settings edited in the menu / pause screen (src/core/settings.js saveSettings) apply live.
function applySettings(next) {
  settings = next;
  if (audio.setVolumes) audio.setVolumes(settings.volumes);
  if (!params.has('fps')) pacer.setSetting(settings.fps);   // frame rate: Otomatik / 30 / 60 / Sınırsız
  state.settings = settings; state.quality = quality;
}
window.addEventListener('gokyuzu:settings', (e) => applySettings(e.detail));
window.addEventListener('gokyuzu:quality', (e) => setQualityLive(resolveQuality(e.detail)));   // (picked by the player; a budget step-down stays until then)
Object.assign(state, { settings, quality });
if (audio.setVolumes) audio.setVolumes(settings.volumes);

// Build stamp (dist/build.json, written by the publish build): a clear ribbon on staging so it is never mistaken for live.
loadBuildInfo().then((b) => {   // (the same memoized request the asset version map uses)
  if (!b) return;
  state.build = b;
  if (b.target === 'staging') {
    const tag = document.createElement('div');
    tag.textContent = `STAGING · ${b.version}`;
    // The lower right corner contains the aircraft configuration and
    // brake indicators. Use the same outer gutter as the touch controls.
    tag.dataset.gk='staging-version';
    Object.assign(tag.style, {
      position:'fixed',zIndex:'50',background:'#f2801a',color:'#111',pointerEvents:'none',opacity:'.9',
      writingMode:'vertical-rl',whiteSpace:'nowrap',right:'env(safe-area-inset-right, 0px)',
      top:'50%',transform:'translateY(-50%)',padding:'6px 0',borderRadius:'4px 0 0 4px',
      font:'600 clamp(8px, 2.2vmin, 11px)/1 -apple-system,sans-serif',userSelect:'none',
    });
    document.body.append(tag);
  }
}).catch(() => {}).finally(() => { startTelemetry({
  // mobile hook: input kind, touch controls, social-app webview, hand-off from one (hf), pointer media queries on touch screens (ptr)
  extra: { in: touchUI.active ? 'touch' : input.kind, touch: touchUI.active ? 1 : undefined, iab: (inAppBrowser() || {}).id, hf: handoffFrom() || undefined,
    ptr: navigator.maxTouchPoints > 0 ? pointerTag() : undefined },
  build: state.build, renderer, quality: settings.quality,
  state: () => ({ flying: !!(state.flight && state.readyAt), paused: state.paused, aircraft: state.aircraftId, fps: window.__fps, pixelRatio: renderer.getPixelRatio(), view: cameraRig.view }),
  });
  if (params.get('gfx') === '1' && !params.has('aircraft')) forgetRecovery();   // (lost in the menu: this page has read the quality, the next one asks the ceiling)
});

requestAnimationFrame(frame);
start().catch(startFailed);

/** Loading failed: connection error screen (other errors: their text) with "Tekrar dene", which reloads straight into the chosen flight. */
function startFailed(e) {
  loadFailed = true;   // frame pacing: nothing to draw behind the error screen
  const net = isNetworkError(e) || (e === cruiseError && (navigator.onLine === false || isNetworkError(e.cause) || e.cause?.name === 'TimeoutError'));
  (net ? console.warn : console.error)('[app] start failed', e);
  trackFail(state.world ? 'aircraft' : state.choice ? 'world' : 'menu', e && e.message, net);   // load failures were invisible in the analytics
  if (!loading) loading = createLoadingScreen(uiRoot);   // failed before the loading screen (version map, runways)
  const q = new URLSearchParams(location.search);
  q.set('map', mapId);   // maps hook (always: a ?map= link the menu switched away from must not come back)
  if (!cruiseMap) writeChoice(q, state);
  const url = q.toString() ? `${location.pathname}?${q}` : location.pathname;
  let stop = null;
  const again = () => { stop?.(); state.leaving = true; location.replace(url); };   // (leaving: the aircraft may be there already, core/leave.js would ask)
  loading.showError(e === cruiseError ? e.message : net ? undefined : $t`Oyun yüklenemedi: ${e.message}`, again);
  if (net) stop = reopenWhenBack({ ask: siteAnswers, reopen: () => {
    if (e === cruiseError) return again();
    loading.showError($t('Bağlantı geri geldi, yeniden açılıyor…'), again); setTimeout(again, 900);
  } });
}
