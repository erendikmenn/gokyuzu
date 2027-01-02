// Lead-owned: composes the world from the environment/terrain (W1), city (W2), landmarks (W3) and airports (W4), for the
// active map (src/maps/index.js; default San Francisco): every file comes from its data/<id>/ and assets/<id>/. Another
// map may still lack layers while it is built: a missing file (404 / 403) skips that layer (terrain: sea level).
import * as THREE from 'three';
import { createEnvironment } from './environment.js';
import { createTerrain } from './terrain.js';
import { terrainInputs } from './terrain-inputs.js';
import { createCity } from './city.js';
import { tightMemory } from './city_material.js';
import { prepareTreeMaterial } from './city_trees.js';
import { bridgeNightEnabled, createLandmarks, prepareLandmarkStandIn } from './landmarks.js';
import { createClearZones } from './clear-zones.js';
import { createAirports } from './airports.js';
import { inCache, isNetworkError } from '../core/assets.js';
import { composeQueries } from '../sim/world-query.js';
import { G3 } from './mapexp.js';
import { shipTraffic } from './ship-traffic.js';
import { loadCode } from '../core/load-code.js';
import { createWarmQueue } from './warm-queue.js';
import { beginLinking, compileAll, inTime } from '../core/shadow-programs.js';
import { casterProxy } from '../core/caster-batch.js';
import { shadowProxy } from '../core/shadow-proxy.js';
import { freeze } from './standing.js';
import { $t } from '../i18n/index.js';

/** Does the loading screen wait for the programs airports are drawn with? Where the flight begins within `r` of one. Everywhere else a field that
 *  comes links its own beside the flight before it joins the scene (airports.js), which takes a browser that can link beside the page: Firefox
 *  cannot, and there the wait is better spent behind the loading screen. */
export const airportsSoon = (renderer, runways, focus, r) => !renderer?.extensions?.has('KHR_parallel_shader_compile')
  || !!runways?.airports?.some((a) => Math.hypot(a.center.x - focus.x, a.center.z - focus.z) < r);

export async function createSFWorld({ scene, renderer, camera, loader, quality = null, focus = { x: 0, z: 0 }, onProgress = () => {}, map = null, runways: given = null, night = undefined, sun = null, air = null, slowLine = false, player = null, lights = null, clouds = null }) {
  const world = map?.id === 'world';
  const other = map && map.id !== 'sf', D = map ? map.data : 'data/sf/';
  const A = map ? map.assets : 'assets/sf/';
  const optional = (p, empty) => (other ? p.catch((e) => { if (e && (e.status === 404 || e.status === 403)) return empty; throw e; }) : p);
  // packs.json (tools/assets/packs.mjs): the map's repackaged runtime files (lighter variants per device class, merged
  // files); every layer falls back to the original files when an entry (or the whole file) is missing
  const packsP = world ? null : loader.loadJSON(A + 'packs.json').catch((e) => { if (isNetworkError(e)) throw e; return {}; });
  const [runways, landmarks, region, packs] = world ? [given, { landmarks: [] }, map.region, null] : await Promise.all([
    given || map?.runways || optional(loader.loadJSON(D + 'runways.json'), { airports: [] }),
    optional(loader.loadJSON(D + 'landmarks.json'), { landmarks: [] }), map?.region || loader.loadJSON(D + 'region.json'), packsP,
  ]);
  // Nothing measured: all of it came from the cache, a second visit. The first one may have ended before what follows in
  // flight on a slow line had arrived (trees, full atlas, full depth map): without it this start leaves it for later, too.
  if (world && slowLine === null) slowLine = false;
  if (slowLine === null) {
    const t = packs?.terrain || {}, c = packs?.city || {};
    const late = [c.trees?.lod1, ...(quality?.id === 'low' ? [] : [t.depthWebp?.full, c.atlasSmall && !tightMemory(quality) && 'city/atlas/atlas_albedo.webp'])];   // (low keeps the small two; the full atlas does not follow in flight where memory is tight)
    slowLine = !(await inCache(late.filter(Boolean).map((f) => A + f)));
  }
  // playable: the first playable frame has been shown (loading screen gone). Until then the layers load only what the
  // start needs (post-start streaming would compete with the aircraft download and the shader pre-warm, whose frames
  // already call update()). Set by setPlayable() (main.js), else by the page's readyAt, else after 4 s of updates.
  const ctx = { scene, renderer, camera, loader, runways, landmarks, region, focus, quality, map, night, sun, air, packs: world ? null : packs || {}, assets: A, playable: false, slowLine, player };   // quality: src/core/quality.js preset (factories may read it at creation)
  ctx.treeClear = createClearZones();   // landmarks' tree clearing zones -> city trees (clear-zones.js)
  // Content that arrives after the start (trees, airport buildings, landmark LODs, new city materials) compiles its
  // shader programs here before it is shown: with KHR_parallel_shader_compile off the main thread, otherwise at least
  // not in a frame that draws (a first draw compiled synchronously: 25-160 ms per program with a 4x slower CPU); then
  // what the first use still costs (uniform queries, texture uploads) is spread over ticks too (warm-queue.js)
  const queue = renderer ? createWarmQueue(renderer, { active: () => ctx.playable, textures: () => (ctx.quality?.gpuBudgetMB ?? 0) >= 1700 }) : null;
  /** part: about to be linked; without one: the scene is. */
  const tell = (part) => { try { dress(part); } catch (e) { dress = null; console.warn('[world] beforeLinking', e); } };
  let dress = null, planned = false, undressed = new Set();   // (world.beforeLinking; planned: only a plan has been given so far; what was linked behind the loading screen before somebody had asked for it)
  ctx.precompile = (obj, soon = false) => {
    if (dress) tell(obj); else undressed?.add(obj);
    const gl = renderer && renderer.getContext && renderer.getContext();   // (node path on WebGPU: a GPUCanvasContext)
    try { return renderer && renderer.compileAsync && !(gl && gl.isContextLost && gl.isContextLost()) ? inTime(compileAll(renderer, obj, camera, scene)).then(() => queue.warm(obj, soon)).then(() => obj, () => obj) : Promise.resolve(obj); } catch { return Promise.resolve(obj); }
  };
  // Shader pre-warm stand-ins (packs.json prewarm, tools/assets/packs.mjs): one per shader variant of the materials
  // that only appear after the start (near tree LODs, airport buildings, parked-aircraft LODs, landmark LODs), on a
  // hidden 1-triangle mesh of the kind the layer draws them with (same material processing, instancing and shadow
  // flags), so the loading screen's pre-warm (main.js: compileAsync of the scene, hidden objects included) links their
  // programs and the real materials find them in three.js' program cache. Never drawn, never disposed (disposing would
  // release the programs).
  let prewarmGroup = null, prewarmMake = null, prewarmTimer = 4;   // (s: not in the moment everything else begins with the flight)
  const prewarmLater = [], PREWARM_R = 15000;
  onProgress(0.05, $t('Gökyüzü ve ışık'));
  // night factor for the layers' night parts (docs/visual/gece.md, src/world-sf/night.js): 0 on day pages. Started
  // here and awaited below, so the prewarm download still overlaps the environment; the stand-ins wait for it (the
  // bridge night materials need ctx.nightK).
  // clouds: the promise of a plan (cloud-plan.js) or of null. From here on every material has the clouds' part in its program.
  const environmentP = Promise.all([createEnvironment(ctx), clouds]).then(([e, plan]) => {
    ctx.nightK = e.night;
    if (plan) try { dress = plan.begin(scene, e.night > 0); planned = true; } catch (err) { console.warn('[world] clouds', err); }   // (a world without clouds is still one)
    return e;
  });
  const prewarmP = packs && packs.prewarm ? loader.loadGLTF(A + packs.prewarm).then(async (g) => {
    await environmentP;
    const nightBridge = bridgeNightEnabled(ctx);
    const group = new THREE.Group();
    group.name = 'prewarm';
    // drawn (as zero-area triangles) only while the loading screen is up, so the pre-warm frame also links their
    // shadow-pass variants; hidden from the first playable frame on (update())
    prewarmGroup = group;
    const stand = [];
    g.scene.traverse((o) => { if (o.isMesh) stand.push(o); });
    const shadowsOn = !quality || quality.shadows !== false;
    const inst = (geo, mat, color) => {
      const m = new THREE.InstancedMesh(geo, mat, 1);
      if (color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      return m;
    };
    const near = (at, r) => !at || at.some(([ax, az]) => Math.hypot(ax - focus.x, az - focus.z) < r);
    const field = airportsSoon(renderer, runways, focus, PREWARM_R);
    for (const o of stand) {
      const x = o.userData && o.userData.prewarm ? o.userData : (o.parent && o.parent.userData) || {};
      if (x.only && x.only !== map?.id) continue;   // (İstanbul's file serves the Türkiye map too: a few are that map's alone)
      if (!field && (x.prewarm === 'building' || x.prewarm === 'agent')) continue;
      // landmark variants of landmarks far from the spawn: compiled later, when the camera comes within 20 km
      if (x.prewarm === 'landmark' && !near(x.at, PREWARM_R)) { prewarmLater.push([o, x]); continue; }
      group.add(makeStandIn(o, x));
    }
    function makeStandIn(o, x) {
      let m;
      if (x.prewarm === 'tree') m = inst(o.geometry, prepareTreeMaterial(o.material, o.geometry), true);   // city_trees.js
      else if (x.prewarm === 'agent') m = inst(o.geometry, o.material, false);                             // airports_props.js NearSet
      else if (x.prewarm === 'landmark') {
        m = x.instanced ? inst(o.geometry, o.material, false) : new THREE.Mesh(o.geometry, o.material);
        prepareLandmarkStandIn(m, x.lod | 0, shadowsOn && !x.noShadow, nightBridge);
      } else m = new THREE.Mesh(o.geometry, o.material);   // airport buildings: merged plain meshes
      if (x.prewarm !== 'landmark') { m.castShadow = true; m.receiveShadow = true; }
      m.frustumCulled = false;
      const pos = m.geometry.getAttribute('position');
      if (pos) { pos.array.fill(0); pos.needsUpdate = true; }   // zero area: nothing rasterized
      return m;
    }
    prewarmMake = makeStandIn;
    function airfield() {
      // parked aircraft: the parts without their own material share one vertex-coloured material (loadAgentLod)
      const flat = new THREE.BufferGeometry();
      flat.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      flat.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
      flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 4));
      flat.setIndex([0, 1, 2]);
      const fm = inst(flat, new THREE.MeshStandardMaterial({ vertexColors: true }), false);
      fm.castShadow = true; fm.receiveShadow = true; fm.frustumCulled = false;
      group.add(fm);
      // the other airports come after the start. Their buildings cast through a shadow-only batch per face side, the parked aircraft
      // through instances (airports_buildings.js, airports_props.js), and a fence is cut out of its picture on both sides
      const three = () => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setIndex([0, 1, 2]);
      if (shadowsOn && renderer) for (const side of [THREE.BackSide, THREE.DoubleSide]) for (const p of [casterProxy(renderer, three(), side), shadowProxy(renderer, three(), side, 1)]) {
        if (p) { p.visible = false; group.add(p); }   // (only its programs are linked: main.js compileAll of the scene)
      }
      const mesh = new THREE.Texture();   // (never drawn)
      mesh.colorSpace = THREE.SRGBColorSpace;
      const fence = new THREE.Mesh(flat.clone().deleteAttribute('color'), new THREE.MeshStandardMaterial({ map: mesh, alphaTest: 0.4, side: THREE.DoubleSide }));
      fence.visible = false; fence.receiveShadow = true;
      group.add(fence);
    }
    if (field) airfield();
    freeze(group);
    scene.add(group);
  }).catch((e) => { if (isNetworkError(e)) throw e; console.warn('[world] prewarm stand-ins unavailable', e && e.message); }) : null;
  if (prewarmP) prewarmP.catch(() => {});
  // The programs are begun as soon as what decides over them is known, the sky and the number of lights (`lights`: the aircraft is in the
  // scene), and go on beside the downloads of the ground, the city and the landmarks, while the card has nothing to do. They used to be
  // asked for when all of that was there, and the loading screen waited for them alone: 1.1 to 1.9 s on Windows.
  let lit = false;
  const link = () => { if (!lit) return; if (dress) tell(); beginLinking(renderer, scene, camera, scene); };
  if (lights && renderer?.extensions?.has('KHR_parallel_shader_compile')) Promise.all([lights, environmentP, prewarmP]).then(() => { lit = true; link(); }, () => {});
  const environment = await environmentP;
  onProgress(0.15, $t('Arazi ve hava fotoğrafları'));
  let terrain = world
    ? (await loadCode(() => import('../maps/world/game-terrain.js'))).createGameTerrain(ctx)
    : await createTerrain(ctx);
  if (world && map.regions) {
    const [{ streamRegions }, { MAPS }] = await Promise.all([
      loadCode(() => import('../maps/world/region-stream.js')),
      loadCode(() => import('../maps/index.js')),
    ]);
    terrain = streamRegions(ctx, terrain, MAPS, {
      terrain: createTerrain, terrainInputs, shipTraffic, layers: [createAirports, c => {
        const large = ['desktop', 'integrated'].includes(c.quality?.deviceClass);
        return createCity(c, large && !c.slowLine ? { readyRadius: 1650, maxLoads: 6 } : {});
      }, createLandmarks],
    });
  }
  scene.add(terrain.object);
  ctx.terrain = terrain;
  link();

  // the three layers are independent once the terrain exists: their index / manifest / atlas downloads run in parallel
  // (they used to wait for each other); scene and hit-test order stay airports, city, landmarks
  const steps = world ? [] : [[$t('Havalimanları'), createAirports], [$t('Şehir'), createCity], [$t('Simge yapılar'), createLandmarks]];
  // map experiment G3 (?map=ist&mapexp=g3): Google Photorealistic 3D Tiles, alone (mapexp_g3.js)
  // (Google's terms: their content is never drawn together with another map, so G3 builds no other layer; the terrain
  // stays loaded but hidden for the ground height)
  if (G3 && map && map.id === 'ist') steps.splice(0, steps.length, ['Google 3D', (c) => import('./mapexp_g3.js').then((m) => m.createG3Tiles(c))]);
  let made = 0;
  const pendingLabel = () => (steps.find((st) => !st.done) || steps[steps.length - 1])[0];
  onProgress(0.3, world ? $t('Dünya yüzeyi ve pistler') : steps.map((st) => st[0]).join(', '));
  const built = await Promise.all(steps.map(async (st) => {
    const [label, factory] = st;
    try {
      return await factory(ctx);
    } catch (e) {
      if (isNetworkError(e)) throw e;   // connection lost: main.js shows the connection error screen
      if (other && e && (e.status === 404 || e.status === 403)) console.info(`[world] ${map.id}: no ${label.toLowerCase()} yet (${e.message})`);
      else console.error(`[world] ${label} failed to load`, e);
      return null;
    } finally {
      st.done = true;
      onProgress(0.3 + 0.3 * ++made / steps.length, pendingLabel());
    }
  }));
  const layers = built.filter(Boolean);
  for (const l of layers) scene.add(l.object);
  link();
  // night (environment.js night factor), set explicitly: the city's window lights, the landmark lamps and glows, the
  // airport lights (setDaylight). Not from a light search: at night the sun's intensity is 0 and the moon light would
  // be taken for the sun (a +35° "sun": airport lights at half, landmark lamps off). Day: the layers' own automatic.
  if (environment.night > 0) {
    for (const l of layers) {
      if (l.setNight) l.setNight(environment.night);
      if (l.setDaylight) l.setDaylight(1 - environment.night);
    }
  }
  for (const l of layers) if (l.hideOthers) l.hideOthers([terrain.object, ...layers.map((o) => o.object)]);
  // readiness of the start area: progress = parts done (terrain + each layer)
  const parts = [[$t('Arazi'), terrain.ready], ...layers.map((l, k) => [steps[built.indexOf(l)][0], l.ready])];
  let readyN = 0;
  onProgress(0.6, $t('Detaylar yükleniyor'));
  await Promise.all(parts.map(([, p]) => Promise.resolve(p).catch((e) => { if (isNetworkError(e) || world) throw e; console.error(e); }).then(() => {
    onProgress(0.6 + 0.35 * ++readyN / parts.length, $t('Detaylar yükleniyor'));
  })));
  if (prewarmP) await prewarmP;
  onProgress(1, $t('Hazır'));
  if (quality) for (const part of [environment, terrain, ...layers]) if (part && part.setQuality) { try { part.setQuality(quality); } catch (e) { console.error('[world] setQuality', e); } }

  let updateTime = 0, sweepIn = 0;
  const ships = world ? null : shipTraffic(ctx, scene);
  return {
    slowLine: ctx.slowLine,
    runways, landmarks, region, environment, terrain, layers,
    towers: layers.find((l) => l.airports)?.towers || [],   // live list, towers arrive with streamed airport cores
    sunDirection: environment.sunDirection,
    /** Apply a src/core/quality.js preset to every part that supports it (CONTRACTS-SF.md §8). */
    setQuality(q, casts = q.shadows) {   // casts: what stands on the ground is marked as casting already, or still, while the sun is not (app/live-quality.js)
      ctx.quality = q;
      const c = casts === q.shadows ? q : { ...q, shadows: casts };
      for (const part of [environment, terrain, ...layers, ships]) if (part && part.setQuality) { try { part.setQuality(part === environment || part === terrain ? q : c); } catch (e) { console.error('[world] setQuality', e); } }
    },
    // the sim's queries (src/sim/world-query.js: the same composition answers in the sim worker's world mirror)
    ...composeQueries(terrain, terrain.obstacle ? [terrain.obstacle] : layers, runways),
    /** The first playable frame is on screen (main.js, after the loading screen): post-start streaming may begin, at once
     *  or `delayS` seconds later (main.js: WebKit phones / tablets, see there). */
    setPlayable(delayS = 0) { if (delayS > 0) ctx.playableAt = performance.now() + delayS * 1000; else ctx.playable = true; },
    get playable() { return ctx.playable; },
    /** The start only waits for the programs now (main.js prewarm; not on phones, tablets and slow lines): the network and the workers are
     *  idle, so the far city, the buildings of the fields and the ground's detail pictures come in this time instead of in the first seconds
     *  of the flight. Nothing waits for them: what is not there yet when the flight begins comes then, as before. */
    setEarly() { ctx.early = true; },
    /** fn(object): called with everything that comes, before its programs are linked, to change its materials (clouds.js: their shade and the rain); fn() when the scene's are about to be. */
    beforeLinking(fn) {
      dress = fn; planned = false;
      // what has been linked as it was is linked again as it will be drawn, and that begins now, beside the download of the aircraft
      const again = undressed; undressed = null;
      if (again) for (const obj of again) ctx.precompile(obj);
      link();
    },
    /** The loading screen links the programs of the scene now: what comes later has to see to its own. (On every line and device.) */
    setLinking() { ctx.linking = true; },
    /** The programs of an object whose compiling is over, used for the first time one a tick (warm-queue.js): the full aircraft before it is shown.
     *  soon: its pictures go up too ('now': on every card). */
    warm: (obj, soon) => (queue ? queue.warm(obj, soon) : Promise.resolve()),
    /** The same for every program linked and not used yet (a change of quality: src/core/program-switch.js). */
    sweep: () => (queue ? queue.sweep() : Promise.resolve()),
    update(dt, cam) {
      if (!ctx.playable) {
        updateTime += dt;
        if (ctx.playableAt) { if (performance.now() >= ctx.playableAt) ctx.playable = true; }
        else if ((typeof window !== 'undefined' && window.__game && window.__game.readyAt) || updateTime > 4) ctx.playable = true;
      }
      if (ctx.playable) undressed = null;
      if (ctx.playable && prewarmGroup && prewarmGroup.visible) prewarmGroup.visible = false;
      if (ctx.playable && queue && (sweepIn -= dt) <= 0) {   // (programs linked behind the loading screen or by a layer itself, not drawn yet)
        sweepIn = 1;
        queue.sweep();
      }
      // remaining stand-ins: one at a time when the camera gets within 20 km of a landmark they stand in for
      if (ctx.playable && prewarmLater.length && (prewarmTimer -= dt) <= 0) {
        prewarmTimer = 2;
        const k = prewarmLater.findIndex(([, x]) => x.at.some(([ax, az]) => Math.hypot(ax - cam.position.x, az - cam.position.z) < 20000));
        if (k >= 0) { const [o, x] = prewarmLater.splice(k, 1)[0]; const m = prewarmMake(o, x); freeze(m); prewarmGroup.add(m); ctx.precompile(m); }
      }
      // A World update can change the chart frame even at a fixed
      // altitude. Give the sky the very same frame as the visible coast.
      if (terrain.skyFrame) terrain.update(dt, cam);
      environment.update(dt, cam, terrain.skyFrame);
      // Atmosphere may have changed the clip plane. Fit only the final
      // projection, keeping the camera pose and all simulation units intact.
      terrain.skyFrame?.lens?.apply(cam, terrain.skyFrame);
      if (!terrain.skyFrame) terrain.update(dt, cam);
      if (ships) ships.update(dt, cam);
      for (const l of layers) l.update(dt, cam);
      if (planned && dress) tell();   // (no clouds came after all: what comes in has to look for the programs of its stand-ins, which have their part)
    },
  };
}
