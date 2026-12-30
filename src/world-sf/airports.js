// W4 airports layer: SFO (KSFO), Oakland (KOAK) and the fictional military air base "Alameda Hava Üssü" (KNGZ).
// Data: assets/sf/airports/<icao>.json + .bin (tools/geo/airports_build.py), buildings/props GLBs (blender/airports/*).
// Everything is draped on ctx.terrain (getHeight + small offsets); the layer implements the contract Layer interface.
import * as THREE from 'three';
import { airportManifest } from './airport-manifest.js';
import { loadCode } from '../core/load-code.js';
import { isNetworkError, loadDeflated, reportLoadFailure, retryDelay } from '../core/assets.js';
import { matched, unpackSteps } from './airport-pack.js';
import { drain, inSlices } from '../core/slices.js';
import { alignApronMasts } from './apron-masts.js';
import { readArrays, buildGround, buildStructures, airportFiles, fullGround } from './airports_ground.js';
import { buildLights, updateLights } from './airports_lights.js';
import { buildSigns } from './airports_signs.js';
import { loadBuildings, updateBuildingLights } from './airports_buildings.js';
import { zoomOf } from '../core/near-instances.js';
import { buildProps, prefetchProps, updateProps, setPropsDensity, addAgentLods, addPropLevels } from './airports_props.js';
import { fenceSteps, buildCables, buildFloodPools, poolJob } from './airports_extras.js';
import { Draper, meshJob, fenceJob, lightsJob, instancedJob, rigidJob, nextToDrape } from './airports_drape.js';
import { freeze } from './standing.js';
import { Colliders, fieldColliders } from './colliders.js';
import { airportCheckpoint, createAirportStream } from './airport-stream.js';
import { streamShare } from './terrain-batch.js';
import { createAirportWarmup } from './airport-warmup.js';

const SF_ICAOS = ['ksfo', 'kngz', 'koak'];

export async function createAirports(ctx) {
  // the active map's airports (src/maps/index.js): San Francisco's three; another map's manifest.json in its
  // <assets>/airports/ ({ airports?: ['ltfm', …] (default: every airport of runways.json), tex?: ground texture
  // directory, props?: props GLB, as root-relative paths (e.g. San Francisco's generic ones); no file = no airports yet)
  const BASE = ctx.map ? `${ctx.map.assets}airports/` : 'assets/sf/airports/';
  let ICAOS = SF_ICAOS;
  Object.assign(airportFiles, { base: BASE, tex: BASE + 'tex/', props: BASE + 'props.glb', propsExtra: undefined });
  if (ctx.map && ctx.map.id !== 'sf') {
    const man = await airportManifest(ctx.loader, BASE);   // (missing: the world skips the layer)
    ICAOS = man.airports || ((ctx.runways && ctx.runways.airports) || []).map((a) => a.icao.toLowerCase());
    if (man.tex) airportFiles.tex = man.tex;
    if (man.props) airportFiles.props = man.props;
    airportFiles.propsExtra = man.propsExtra;
  }
  const group = new THREE.Group();
  group.name = 'airports';
  const airports = [];
  const lightMeshes = [];
  const colliders = new Colliders();
  const state = { time: 0, day: 1, dayOverride: null, sunCheck: 0, sun: null };
  const warmup = createAirportWarmup(ctx);
  // graphics quality (CONTRACTS-SF.md §8): airportLodScale scales every LOD distance, shadows toggles casting,
  // low presets thin out parked aircraft / service vehicles
  const Q = { lod: 1, shadows: true, acFrac: 1, vehFrac: 1 };
  const applyQuality = (apt) => {
    apt.root.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh || o.isBatchedMesh)) return;
      if (o.userData.castOrig === undefined) o.userData.castOrig = o.castShadow;
      o.castShadow = o.userData.castOrig && Q.shadows;
    });
    if (apt.props) setPropsDensity(apt.props, Q.acFrac, Q.vehFrac, Q.lod);
    const paint = apt.ground.getObjectByName('apt-marks');
    if (paint?.isBatchedMesh) paint.faintPx = 0.06 / (Q.lod < 1 ? Q.lod * Q.lod : Q.lod);
    if (apt.lights) apt.lights.material.uniforms.uFarFade.value = 30000 * Math.max(0.6, Q.lod);
  };
  const setQ = (q) => {
    if (!q) return;
    Q.lod = q.airportLodScale ?? 1;
    Q.shadows = q.shadows !== false;
    Q.acFrac = Q.lod <= 0.65 ? 0.55 : Q.lod <= 0.85 ? 0.8 : 1;
    Q.vehFrac = Q.lod <= 0.65 ? 0.3 : Q.lod <= 0.85 ? 0.65 : 1;
  };
  setQ(ctx.quality);
  const focus = ctx.focus || { x: 0, z: 0 };

  const metaP = {};   // icao -> promise of { meta, A } (a failed download is dropped: the next call tries again)
  const loadMeta = (icao) => {
    if (!metaP[icao]) {
      metaP[icao] = (async () => {
        const base = ctx.map?.airportBases?.[icao] || BASE;
        const { meta, buf } = await matched(async (init) => {
          const meta = await ctx.loader.loadJSON(base + icao + '.json', init);
          // the packed copy of packs.json (tools/assets/airport_pack.mjs, 40 % smaller), else the file itself
          const geo = !init && ctx.assets && ctx.packs?.airports?.geo?.[icao];
          let buf = null;
          if (geo && geo.file.split('/').pop() === meta.bin) {
            try { const steps = unpackSteps(meta, await loadDeflated(ctx.assets + geo.file)); buf = state.started ? await inSlices(steps, frame) : drain(steps); } catch (e) { if (isNetworkError(e)) throw e; console.warn(`[airports] ${icao} pack`, e); }
          }
          return { meta, buf: buf || await ctx.loader.loadBinary(base + meta.bin, init) };
        });
        const A = readArrays(meta, buf);
        let layout = alignApronMasts(meta, A);
        if (meta.icao === 'LTFJ' && A['surf.taxiway.p']?.length === 9296) {
          const { restoreEast } = await loadCode(() => import('./ltfj-east.js'));
          layout = restoreEast(meta, A);
        }
        return { meta: ctx.reserveStand?.(layout) ?? layout, A };
      })();
      metaP[icao].catch(() => { delete metaP[icao]; });
    }
    return metaP[icao];
  };
  const towers = [];
  // airports in distance order from the spawn (centres from data/sf/runways.json, no download needed)
  const RADIUS = { KSFO: 3500, KOAK: 3000, KNGZ: 2200 };
  const order = (ctx.runways ? ctx.runways.airports.map((a) => ({ icao: a.icao, x: a.center.x, z: a.center.z })) : [])
    .filter((a) => ICAOS.includes(a.icao.toLowerCase()))
    .map((a) => ({ ...a, d: Math.hypot(a.x - focus.x, a.z - focus.z) }))
    .sort((a, b) => a.d - b.d);
  const timing = { t0: performance.now() };
  // the game loop calls update() only once the player can play: that starts the background loading
  let resolveStart;
  const started = new Promise((r) => { resolveStart = r; });
  state.started = false;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

  /** Core of an airport: pavement, paint, lights, light fixtures, signs, fence, props.glb props, collisions. */
  async function buildCore(icao, streaming = false, prepared = null) {
    const { meta, A } = await (prepared || loadMeta(icao));
    delete metaP[icao];   // (used once: a later rebuild reads fresh arrays)
    const apt = { meta, root: new THREE.Group(), lights: null, fixtures: [], buildings: null, props: null };
    apt.root.name = `airport-${meta.icao}`;
    const gridRot = meta.gridRot ?? (meta.icao === 'KSFO' ? -27.42 * Math.PI / 180 : meta.icao === 'KNGZ' ? -75 * Math.PI / 180 : -21.7 * Math.PI / 180);
    // The origin field is on the loading screen. During flight assemble
    // streamed geometry off scene and keep yielding to the active cockpit.
    const arriving = !streaming && ctx.regionFrame?.primeField;
    const checkpoint = streaming || arriving ? airportCheckpoint(frame) : null;
    const { group: ground } = await buildGround(meta, A, ctx, { gridRot, checkpoint });
    apt.ground = ground;
    ctx.airportGround?.(meta,ground);
    apt.road = ground.getObjectByName('apt-road')?.material;
    apt.root.add(ground);
    if (checkpoint) await checkpoint();
    const structs = buildStructures(meta, A, ctx);
    apt.structs = structs;
    apt.root.add(structs);
    structs.traverse((o) => { if (o.userData.lodDist) apt.fixtures.push(o); });
    if (checkpoint) await checkpoint();
    apt.lights = buildLights(meta, A, ctx);
    if (checkpoint) await checkpoint();
    if (apt.lights) { apt.root.add(apt.lights); lightMeshes.push(apt.lights); }
    try {
      const fence = checkpoint ? await inSlices(fenceSteps(meta, ctx), frame, 3) : drain(fenceSteps(meta, ctx));
      for (const f of [fence, buildCables(meta, ctx)]) {
        if (f) { apt.root.add(f); apt.fixtures.push(f); }
      }
      if (!ground.userData.rampLit) apt.pools = buildFloodPools(meta, ctx);
      if (apt.pools) apt.root.add(apt.pools);
    } catch (e) { console.warn('[airports] extras', e); }
    try {
      const signs = buildSigns(meta, ctx, A);
      if (signs) { apt.root.add(signs); apt.fixtures.push(signs); signs.userData.lodDist = 3500; apt.signMat = signs.material; }
    } catch (e) { console.warn('[airports] signs', e); }
    // buildings / towers / jet bridges collide from here on (footprints from the json); a field that comes back finds
    // the items of its first visit (the sim worker mirrors them by index)
    const solid = fieldColliders(colliders, meta.icao);
    if (!solid.again) colliders.addAirport(meta, ctx);
    try {
      apt.props = await buildProps(meta, ctx, solid);
      if (apt.props) apt.root.add(apt.props.object);
    } catch (e) { apt.propsLost = isNetworkError(e); reportLoadFailure('airports', `props ${meta.icao}`, e); }
    // A field that comes in flight: the programs of all of it (pavement, paint, lights, fence, parked aircraft) before the first frame that
    // draws any of it, 350 ms on an integrated card. The field the flight begins at, if any, had them linked behind the loading screen.
    // Asked for a part a frame (all at once: 12 to 16 programs' texts in one go, 20 ms on a fast Mac), waited for together.
    // At most half a minute: with a card that never says that a program is ready the field comes as it is, and the fields after it too.
    if ((streaming || arriving) && ctx.precompile) {
      applyQuality(apt);
      const pieces = [...ground.children, ...apt.root.children.filter((c) => c !== ground)];
      if (arriving) await arriving(pieces, frame);
      else {
        const parts = [];
        for (const o of pieces) { parts.push(ctx.precompile(o, true)); await frame(); }
        let late;
        await Promise.race([Promise.all(parts), new Promise((go) => { late = setTimeout(go, 30000); })]);
        clearTimeout(late);
      }
    }
    setupDrape(apt);
    applyQuality(apt);
    group.add(apt.root);
    airports.push(apt);
    const [ox, oz] = meta.origin;
    for (const s of meta.structures || []) {
      if (!['sfo_tower', 'tower_mil', 'tower_generic'].includes(s.kind) || s.x == null) continue;
      const name = s.kind === 'sfo_tower' ? 'SFO kulesi' : s.kind === 'tower_mil' ? 'Alameda kulesi' : s.name || 'kule';
      const height = s.kind === 'tower_mil' ? s.h - 4 : s.cab0 + 2.5;
      towers.push({ icao: meta.icao, name, x: s.x + ox, z: s.z + oz, y: ctx.terrain.getHeight(s.x + ox, s.z + oz) + height });
    }
    group.updateMatrixWorld(true);
    freeze(apt.root);
    return apt;
  }

  /** Give a far field's memory back: its own meshes and pictures. Façade textures, props and shaders stay for the next. */
  function unloadField({ icao }) {
    const k = airports.findIndex((a) => a.meta.icao === icao);
    if (k < 0) return;
    const [apt] = airports.splice(k, 1);
    ctx.airportGround?.(apt.meta,null);
    group.remove(apt.root);
    for (let i = towers.length; i--;) if (towers[i].icao === icao) towers.splice(i, 1);
    const l = lightMeshes.indexOf(apt.lights);
    if (l >= 0) lightMeshes.splice(l, 1);
    apt.root.traverse((o) => {
      if (o.dispose) o.dispose();          // (instance buffers, a batch's data textures)
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    });
    if (apt.signMat) { for (const t of new Set([apt.signMat.map, apt.signMat.emissiveMap])) t?.dispose(); }
    apt.buildings?.textures.forEach((t) => t.dispose());
    apt.draper = null;
  }

  /** The parked aircraft and vehicles of a field that was built while the connection was away. Not while the player is among the stands:
   *  the aircraft are solid. */
  async function buildLostProps(apt) {
    const { stands = [], origin: [ox, oz] } = apt.meta;
    const clear = () => ![_cam, ctx.player?.()].some((p) => p && stands.some((s) => s.occ && Math.hypot(s.x + ox - p.x, s.z + oz - p.z) < 150));   // (the tower view looks from elsewhere)
    try {
      const props = await buildProps(apt.meta, ctx, fieldColliders(colliders, apt.meta.icao), clear);
      if (props === undefined) return;
      apt.propsLost = false;
      if (!props) return;
      setPropsDensity(props, Q.acFrac, Q.vehFrac, Q.lod);
      if (ctx.precompile) await ctx.precompile(props.object, true);
      apt.props = props;
      apt.root.add(props.object);
    } catch (e) { apt.propsLost = isNetworkError(e); reportLoadFailure('airports', `props ${apt.meta.icao}`, e); }
  }

  async function terminal(apt, background) {
    try {
      const b = await loadBuildings(apt.meta, ctx, { again: !!streamRadius, pause: background ? frame : undefined });
      // The loading screen compiles a stand start with the rest of the
      // scene. During a flight the warm queue schedules this separately.
      if (b && background && ctx.precompile) await ctx.precompile(b.object, true);
      apt.buildings = b;
      if (b) apt.root.add(b.object);
      ctx.airportTerminal?.(apt.meta,b?.object);
      return false;
    } catch (e) {
      reportLoadFailure('airports', `buildings ${apt.meta.icao}`, e);
      return isNetworkError(e);
    }
  }

  /** Heavy optional parts, loaded in the background: buildings GLB and the aircraft agents' LOD models. */
  /** Returns true when a part failed on a lost connection (the background loop tries the airport again later). */
  async function buildHeavy(apt) {
    if (apt.propsLost) await buildLostProps(apt);
    let again = !!apt.propsLost;
    if (!apt.buildings) again = await terminal(apt, true) || again;
    await frame();
    if (!apt.lodsDone && !apt.propsLost) {
      try { await addAgentLods(apt.props, ctx); apt.lodsDone = true; } catch (e) { again ||= isNetworkError(e); reportLoadFailure('airports', `aircraft ${apt.meta.icao}`, e); }
    }
    setupDrape(apt);
    applyQuality(apt);
    freeze(apt.root);
    if (!apt.propsLost) refine(apt);   // (once: with everything there)
    return again;
  }

  /** What only saves work (coarser copies of the props, the paint sorted by place) takes seconds: field after field behind
   *  the loading, which does not wait for it. */
  let refining = Promise.resolve();
  function refine(apt) {
    if (apt.refined) return;
    apt.refined = true;
    const here = () => !ctx.closed && airports.includes(apt);
    const pause = async () => { await frame(); if (!here()) throw new Error('unloaded'); };
    for (const step of [() => apt.props && addPropLevels(apt.props, pause), () => apt.ground.getObjectByName('apt-marks')?.userData.cut?.(pause)]) {
      refining = refining.then(() => here() && step()).catch((e) => { if (here()) console.warn('[airports] refine', apt.meta.icao, e); });
    }
    refining = refining.then(() => { if (here()) freeze(apt.root); });
  }

  /** Points every 100 m along the runways of a field. */
  function alongRunways(icao) {
    const out = [];
    for (const { ends: [p, q] } of ctx.runways?.airports?.find((a) => a.icao === icao)?.runways || []) {
      const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 100);
      for (let k = 0; k <= n; k++) out.push([p.x + (q.x - p.x) * k / n, p.z + (q.z - p.z) * k / n]);
    }
    return out;
  }

  function setupDrape(apt) {
    if (!apt.exact) { apt.exact = true; ctx.terrain?.exactHeights?.(alongRunways(apt.meta.icao)); }
    try {
      const O = apt.meta.origin;
      const dr = new Draper(ctx.terrain);
      apt.ground.traverse((o) => { if (o.isMesh && o.userData.off != null) dr.add(meshJob(o, O, o.userData.off)); });
      for (const f of apt.fixtures) if (f.userData.fence) dr.add(fenceJob(f, O, f.userData.fence));
      if (apt.lights) dr.add(lightsJob(apt.lights, O, apt.lights.userData.heights, apt.lights.userData.modes, ctx.terrain.isWater ? (x, z) => ctx.terrain.isWater(x, z) : null));
      apt.structs.traverse((o) => { if (o.isInstancedMesh && o.userData.drapeDy != null) dr.add(instancedJob(o, O, o.userData.drapeDy)); });
      if (apt.pools) dr.add(poolJob(apt.pools, O));
      if (apt.signMat) apt.root.traverse((o) => { if (o.userData.drapeGroups && o.userData.drapeGroups.length) dr.add(rigidJob(o.userData.drapeGroups)); });
      if (apt.buildings && apt.buildings.drapeGroups.length) dr.add(rigidJob(apt.buildings.drapeGroups));
      if (apt.props) {
        dr.add(apt.props.drapeJob);
        for (const lm of apt.props.lampMeshes) dr.add(instancedJob(lm, O, 0));
      }
      apt.draper?.leave();
      apt.draper = dr;
      apt.drapeDue = 0;
      apt.drapeSig = undefined;   // (new parts: one full pass)
    } catch (e) { console.warn('[airports] drape', apt.meta.icao, e); }
  }

  // ready = the airport at the spawn (its pavement, markings, lights, collisions). Spawns far from every airport
  // (airborne starts over the city / Golden Gate) do not wait for any airport data at all.
  const near = order[0];
  const nearNeeded = near && near.d < (RADIUS[near.icao] || 3000) + 6000;
  // The spawn airport's small files (its json + bin, ~130 KB, and props.glb, 50 KB, which the start waits for) are
  // requested now, while the terrain of the start downloads, instead of one after the other once it is there: on a slow
  // line that chain came last and shared the link with the ground textures (slow 4G: 7 s for the json, 12–20 s for
  // props.glb). The airport itself is still built after the terrain (it is draped on it).
  if (nearNeeded) { loadMeta(near.icao.toLowerCase()).catch(() => {}); prefetchProps(ctx); }
  const ready = (async () => {
    if (!nearNeeded) return;
    if (ctx.terrain && ctx.terrain.ready) {
      await Promise.race([Promise.resolve(ctx.terrain.ready).catch(() => {}), new Promise((r) => setTimeout(r, 20000))]);
    }
    try {
      const apt = await buildCore(near.icao.toLowerCase());
      if (ctx.initialTerminal === near.icao) {
        await terminal(apt, false);
        setupDrape(apt);
        applyQuality(apt);
        freeze(apt.root);
      }
    } catch (e) {
      if (isNetworkError(e)) throw e;   // connection lost before the start (the background loop below retries it too)
      console.warn('[airports]', near.icao, e.message);
    }
    timing.first = performance.now() - timing.t0;
  })();
  // A field whose two files are of different releases (airport-pack.js matched) is asked for again for some minutes, not for the whole
  // flight: unlike with a lost connection every try downloads its arrays (megabytes) from the beginning.
  const MIXED_TRIES = 8, mixed = {};
  async function loadField(a, prepared = null) {
    if (ctx.closed) return false;
    try {
      let apt = airports.find((x) => x.meta.icao === a.icao);
      if (!apt) {
        apt = await buildCore(a.icao.toLowerCase(), true, prepared);
        // The spawn field was handled by the loading screen. Queue later
        // arrivals even if the streaming fallback timer started the load.
        apt.cold = !!warmup;
        await frame();
      }
      if (ctx.closed || prepared) return false;
      const retry = await buildHeavy(apt);
      await frame();
      return retry;
    } catch (e) {
      reportLoadFailure('airports', a.icao, e);
      return isNetworkError(e) || (!!e?.mixed && (mixed[a.icao] = (mixed[a.icao] || 0) + 1) < MIXED_TRIES);
    }
  }

  // Wait for exact pinned elevations before adding the airport's colliders.
  const streamRadius = ctx.map?.airportStreamRadius;
  let stream, streamIn = 0;
  const all = (async () => {
    await ready.catch(() => {});
    // start after the first game frame (or after 12 s on pages that never call update)
    await Promise.race([started, new Promise((r) => setTimeout(r, 12000))]);
    await frame();
    if (ctx.closed) return;
    if (streamRadius) {
      const mobile = ['phone', 'tablet'].includes(ctx.quality?.deviceClass);
      stream = createAirportStream(order, mobile ? Math.min(22000, streamRadius) : streamRadius, {
        canBuild: ({ x, z }) => !ctx.terrain?.pinsPending?.(x - 5200, z - 5200, x + 5200, z + 5200, 'airport'),
        load: loadField, retryDelay, unload: unloadField,
      });
      await stream(focus.x, focus.z);
      timing.all = performance.now() - timing.t0;
      return;
    }
    // airports (or their buildings) that failed on a lost connection, or came as two releases, are tried again in later rounds
    // Never pre-empt an airport at the spawn or a nearby final.
    let todo = !nearNeeded && ctx.regionFrame?.approachOrder ? ctx.regionFrame.approachOrder(order) : order;
    for (let round = 1; todo.length && !ctx.closed; round++) {
      const again = [];
      if (ctx.regionFrame && ctx.map?.id === 'sf' && todo.length > 1) {
        // A Bay crossing can reach Oakland before Alameda's terminal has
        // finished loading. Request the remaining layouts in parallel, then
        // build one field at a time. Keep retry ownership in loadField.
        const waiting = new Map();
        for (const a of todo) if (!airports.some(x => x.meta.icao === a.icao)) {
          const data = loadMeta(a.icao.toLowerCase());
          data.catch(() => {}); // later rejection handled by loadField
          waiting.set(a, data);
        }
        const nearest = () => {
          const p = ctx.player?.();
          if (!p || (!nearNeeded && ctx.regionFrame.approachOrder)) return;
          const dist = a => Math.hypot(a.x - p.x, a.z - p.z);
          todo = todo.slice().sort((a,b) => dist(a) - dist(b));
        };
        while (waiting.size && !ctx.closed) {
          nearest();
          const a = todo.find(item => waiting.has(item));
          if (await loadField(a, waiting.get(a))) again.push(a);
          waiting.delete(a);
        }
        nearest();
        todo = todo.filter(a => !again.includes(a) && airports.some(x => x.meta.icao === a.icao));
      }
      for (const a of todo) {
        if (await loadField(a)) again.push(a);
      }
      todo = again;
      if (todo.length) await new Promise((r) => setTimeout(r, retryDelay(round)));
    }
    timing.all = performance.now() - timing.t0;
  })();
  all.catch((e) => console.error('[airports]', e));

  const _cam = new THREE.Vector3(); const share = streamShare();
  function findSun() {
    let best = null;
    ctx.scene.traverse((o) => { if ((o.isDirectionalLight || o.isSunLight) && (!best || o.intensity > best.intensity)) best = o; });
    return best;
  }

  // control tower cab eye points (world) for a 'tower' camera: filled when the airports are built
  return {
    object: group,
    airports,
    towers,
    ready,
    allReady: all,
    timing,
    colliders,
    /** Apply a src/core/quality.js preset live (airportLodScale, shadows). */
    setQuality(q) { setQ(q); fullGround(q); for (const apt of airports) applyQuality(apt); },
    /** Force the light/day factor (0 = night … 1 = day); null returns to automatic (sun elevation). */
    setDaylight(v) { state.dayOverride = v; },
    update(dt, camera) {
      if (!state.started && (ctx.playable !== false || ctx.early)) { state.started = true; resolveStart(); }   // after the first playable frame, or while the start waits for the programs (index.js setEarly)
      state.time += dt;
      state.sunCheck -= dt;
      if (state.sunCheck <= 0) { state.sun = findSun(); state.sunCheck = state.sun ? 20 : 2; }
      let day = 1;
      if (state.dayOverride != null) day = state.dayOverride;
      else if (state.sun) {
        // DirectionalLight: position - target; SunLight (r186 addon): direction = position (shines toward the origin)
        const d = _cam.copy(state.sun.position);
        if (state.sun.isDirectionalLight && state.sun.target) d.sub(state.sun.target.position);
        d.normalize();
        day = THREE.MathUtils.smoothstep(d.y, -0.05, 0.22);
        day = Math.min(day, THREE.MathUtils.clamp(state.sun.intensity / 1.2, 0, 1) * 0.5 + 0.5 * day);
      }
      state.day = day;
      camera.getWorldPosition(_cam);
      const zoom = zoomOf(camera);
      if (stream && (streamIn -= dt) <= 0) {
        streamIn = 1;
        stream(_cam.x, _cam.z).catch((e) => console.error('[airports] regional stream', e));
      }
      for (const apt of airports) {
        const [ox, oz] = apt.meta.origin;
        const d = Math.hypot(_cam.x - ox, _cam.z - oz);
        const R = apt.meta.radius || 3000;
        const range = R + 30000 * Math.max(0.6, Q.lod);
        // Prepare fields ahead a few kilometres early. Inside the draw
        // radius the pilot can reveal a field instantly by looking back.
        apt.root.visible = d < range;
        if (apt.cold && d < range + 4000) {
          const e = camera.matrixWorld.elements;
          if (apt.root.visible || (ox - _cam.x) * e[8] + (oz - _cam.z) * e[10] <= 0) {
            apt.cold = false;
            warmup.enqueue(apt);
          }
        }
        if (warmup && ctx.playable && !apt.cold && !apt.warm) { apt.warm = true; warmup.small(apt); }
        if (!apt.root.visible) continue;
        for (const f of apt.fixtures) {
          // fixture meshes are small: show them only when the camera is close to (some part of) the field
          f.visible = d < R + f.userData.lodDist * Q.lod * zoom;
          if (f.visible) for (const o of f.all ? [f] : f.children) if (o.all) o.near(_cam.x - ox, _cam.y, _cam.z - oz, Q.lod * zoom);
        }
        if (apt.buildings) apt.buildings.object.visible = d < R + 22000 * Q.lod;
        if (apt.buildings) updateBuildingLights(apt.buildings, day, d, _cam);
        if (apt.pools) apt.pools.userData.setNight(1 - day);
        if (apt.road) apt.road.emissiveIntensity = (1 - day) * 0.012;   // the street lamps' glow, as on the roads of the photograph around it
        if (apt.signMat) apt.signMat.emissiveIntensity = (1 - day) * 0.9;
        if (apt.props) {
          // distance LOD: parked aircraft / vehicles are invisible specks beyond ~8 km
          apt.props.object.visible = d < R + 8000 * Q.lod;
          if (apt.props.object.visible) updateProps(apt.props, dt, _cam, day);
        }
      }
      warmup?.step();
      // incremental re-drape of the nearest airport in range (a few thousand height samples per frame)
      const rate = share(dt);   // (by the usual frame, as the ground and the city)
      const best = nextToDrape(airports, _cam.x, _cam.z, dt, ctx.terrain);
      if (best && best.draper.step(Math.round(4000 * rate))) {
        best.drapeMoved = best.draper.changed;
        best.drapeSig = best.drapeSigNext;
        best.drapeDue = best.draper.changed ? 1.5 : best.drapeSig ? 1.0 : 6.0;
        best.draper.changed = false;
      }
      updateLights(lightMeshes, { time: state.time, day, camera, renderer: ctx.renderer, air: ctx.air });
    },
    heightAt(x, z) { return colliders.heightAt(x, z); },
    hitTest(x, y, z, r) { return colliders.hitTest(x, y, z, r); },
    query: colliders.query,   // (sim worker's world mirror)
  };
}

// collisions: src/world-sf/colliders.js (no three.js: the sim worker's world mirror replays the same items)
export { Colliders };
