// A local, opt-in free-flight checkpoint. Separate from the tab's short-lived GPU recovery.
// Save plain SI values, never sim handles, computed runway geometry, input bindings or a running clock.
import { AIRCRAFT } from '../aircraft/registry.js';
import { MAPS, isMapId } from '../maps/index.js';
import { localToLonLat, REGION } from '../geo.js';
import { findRunwayEnd } from '../nav/route.js';
import { CLOUD_KINDS } from './weather.js';
import { busy } from './long-haul.js';
import { resumeWindow } from './long-haul-airports.js';

const range = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const flag = (v) => typeof v === 'boolean';
const index = (v, max) => Number.isInteger(v) && range(v, 0, max);
const point = (p,limit=3e6) => p && range(p.x,-limit,limit) && range(p.z,-limit,limit);
const fieldId = value => typeof value==='string' && value.length<=16 && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value);
const optional = (v, max) => v === null || range(v, 0, max);
const id = (v) => typeof v === 'string' && /^[a-z0-9_-]{1,80}$/i.test(v) && !Object.hasOwn(Object.prototype, v);
const speed = (p) => optional(p.spd, 900) && optional(p.mach, 4) && (p.spd === null || p.mach === null);

// Earlier v1 records carry only the displayed speed. It cannot tell us whether the pilot moved the lever.
function validSelection(a) {
  // HDG can also inherit a limited IAS from a managed final leg. This is
  // separate from a pilot selection, which belongs exclusively to NAV.
  if (a.holdSpeed !== undefined) return range(a.holdSpeed, 20, 1100) && a.speedRequest === undefined &&
    (a.lnav ? a.selected === false : a.selected === undefined);
  if (a.selected === undefined) return a.speedRequest === undefined;
  return a.lnav && flag(a.selected) && (a.selected ? range(a.speedRequest, 20, 1100) : a.speedRequest === undefined);
}

// Keep the guidance and chart characteristics of generated samples across a
// resume. Only known procedure identifiers can appear on the map.
const vectors = ['TIRMAN','DÖNÜŞ','ARA BACAK','HİZALAN','ALÇAL','ÇIKIŞ','BEKLE'];
const validVector = p => (p.via === undefined || vectors.includes(p.via)) &&
  (p.departure === undefined || vectors.includes(p.departure)) &&
  (p.hiddenFix === undefined || flag(p.hiddenFix)) && (p.dispatch === undefined || flag(p.dispatch));

function validRoute(r,limit) {
  return r && Array.isArray(r.user) && r.user.length <= 256 &&
    r.user.every((p) => point(p,limit) && optional(p.alt, 30000) && speed(p) && validVector(p)) &&
    optional(r.alt, 30000) && speed(r) && (r.origin === null || point(r.origin,limit)) &&
    (r.approach === null || (typeof r.approach === 'string' && /^[A-Z0-9 -]{2,32}$/.test(r.approach))) &&
    index(r.active, r.user.length + (r.approach ? 8 : 0)) && flag(r.finished);
}

// The cloud exclusion circles use the same map frame as the flight.
// Its destination can be an ocean away even when the plane is near takeoff.
function validWeather(w, limit) {
  if (w === null) return true;
  if (!w || !range(w.windFromDeg, -360, 360) || !range(w.windKt, 0, 250) || !range(w.gustKt, 0, 300) ||
      !range(w.turbulence, 0, 1) || !range(w.oatDevC, -40, 40) || !index(w.seed, 0xffffffff)) return false;
  const c = w.clouds;
  return c === undefined || (c && CLOUD_KINDS.includes(c.kind) && Number.isInteger(c.seed) && (c.seed | 0) === c.seed &&
    range(c.share, 0, 1) && Array.isArray(c.keepClear) && c.keepClear.length <= 1000 &&
    c.keepClear.every((p) => point(p, limit) && range(p.r, 0, 1e6) && range(p.y, -500, 1e4)));
}

function validFailure(entry) {
  if (!Array.isArray(entry) || entry.length !== 2) return false;
  const [kind, o] = entry;
  if (!o || (o.random !== undefined && !flag(o.random)) ||
      !Object.keys(o).every((k) => ['random', 'index', 'cause', 'restartable', 'delay', 'systems', 'which', 'alternate'].includes(k))) return false;
  switch (kind) {
    case 'engine': case 'engineAll':
      return (kind === 'engineAll' || index(o.index, 1)) && flag(o.restartable) && id(o.cause);
    case 'fire': return index(o.index, 1) && range(o.delay, 0, 3600);
    case 'hydraulic': return typeof o.systems === 'string' && /^[ABGY](\+[ABGY]){0,2}$/.test(o.systems);
    case 'gear': return ['all', 'left', 'right', 'nose'].includes(o.which) && flag(o.alternate);
    default: return false;
  }
}

export function validCheckpoint(s) {
  const limit=s?.map==='world'?20.2e6:3e6;
  if (s?.worldFields && (s.map!=='world' || !Array.isArray(s.worldFields) || ![1,2].includes(s.worldFields.length) ||
      !s.worldFields.every(fieldId))) return false;
  if (!s || s.v !== 1 || s.status !== 'airborne' || s.crashed || s.ended || s.onGround || s.ditched || s.mi || s.mission || s.duel ||
      !Number.isSafeInteger(s.t) || !range(s.t, 1, 8.64e15) || !isMapId(s.map) || !id(s.spawn) ||
      !AIRCRAFT.some((a) => a.id === s.aircraft && a.category !== 'helicopter') ||
      !(s.stores === undefined || (typeof s.stores === 'string' && /^[a-z0-9:,]{3,200}$/.test(s.stores))) ||
      !(s.ammo === undefined || (s.stores && s.ammo === 'unlimited')) ||
      !(s.livery === '' || id(s.livery)) || !flag(s.night) || !flag(s.fuelUnlimited) ||
      !point(s,limit) || !range(s.lat, -90, 90) || !range(s.lon, -180, 180) || !range(s.y, 500, 30000) ||
      !range(s.speed, 30, 1100) || !range(s.heading, 0, 360) || !range(s.roll, -45, 45) ||
      !range(s.throttle, 0, 1) || !range(s.lever, 0, 1) || !range(s.mass, 1000, s.aircraft==='a350'?283000:200000) || !range(s.fuel, 0, s.mass)) return false;
  const m = s.motion, a = s.ap;
  if (!Array.isArray(m) || m.length !== 10 || !m.every(Number.isFinite) ||
      Math.abs(Math.hypot(...m.slice(0, 4)) - 1) > 1e-6 || Math.hypot(...m.slice(7)) > 2 ||
      Math.abs(m[5]) > 60 || !range(Math.hypot(...m.slice(4, 7)), 20, 1200)) return false;
  return !!(validRoute(s.route,limit) && (a === null || (a && flag(a.lnav) && range(a.altitude, 0, 30000) &&
    range(a.heading, 0, 360) && range(a.speed, 20, 1100) && validSelection(a) &&
    (!a.lnav || (!s.route.finished && s.route.active < s.route.user.length)))) &&
    validWeather(s.weather, limit) && Array.isArray(s.failures) && s.failures.length <= 5 && s.failures.every(validFailure) &&
    new Set(s.failures.map(([kind]) => kind)).size === s.failures.length);
}

// Map loaded, before focusing the world: verify that the local and geographic positions still agree.
// Use the map's own inverse, including Türkiye's extended UTM frame.
export function onMap(s, map) {
  if (s.map !== map.id) return false;
  if (s.worldFrame) return map.id==='world' && !!map.module?.utm?.restore?.(s.worldFrame,s);
  const region = map.region, b = region?.local || REGION.bounds;
  // World's local rectangle frames the chart, not the streamed terrain.
  if (map.id !== 'world' && (!range(s.x, b.minX, b.maxX) || !range(s.z, b.minZ, b.maxZ))) return false;
  const geo = map.module ? map.module.utm.inv(s.x + region.originUTM[0], region.originUTM[1] - s.z) : localToLonLat(s.x, s.z);
  return Math.abs(s.lat - geo.lat) < 1e-6 && Math.abs(s.lon - geo.lon) < 1e-6;
}

export function checkpoint(state) {
  const f = state.view, a = f.autopilot, r = state.navRoute;
  // The saved configuration is clean flight. Never approximate an approach, rollout or assisted landing by HDG hold.
  if (busy(state) || state.ended || state.crashTimer || f.crashed || f.ditched || f.onGround || f.agl < 500 ||
      f.gearHandleDown || f.gear > 0.01 || f.flapsIndex || f.assist?.app || f.stalled ||
      (a.on && (!a.athr || !/^(HDG|NAV) (ALT|CLB|DES)$/.test(a.mode) || (a.lnav && r.onApproach)))) return null;
  const ap = a.on ? { lnav: !!a.lnav, altitude: a.altitude, heading: a.heading, speed: a.speed } : null;
  if (ap) {
    const nav = state.simHost.model.navTargets();
    if (!nav) return null;   // a stale core cannot distinguish automatic from selected speed
    ap.altitude = nav.altitude;
    if (ap.lnav) ap.selected = nav.request !== null;
    if (ap.selected) ap.speedRequest = nav.request;
    else if (nav.holdSpeed !== null) ap.holdSpeed = nav.holdSpeed;
  }
  const { x, y, z } = f.position;
  const s = {
    v: 1, status: 'airborne', t: Date.now(), aircraft: state.def.id, map: state.choice.map, spawn: state.choice.spawnId,
    ...(state.choice.map==='world' && {worldFields: MAPS.world.fields.map(f=>f.id)}),
    ...(state.choice.map==='world' && MAPS.world.utm?.frame && {worldFrame:MAPS.world.utm.frame}),
    ...(state.stores && { stores: state.stores.text }),   // (src/weapons/carry.js: its weight and tanks are in mass and fuel)
    ...(state.stores?.unlimited && { ammo: 'unlimited' }),
    livery: state.livery?.spec?.id || '', night: !!state.night, fuelUnlimited: !!state.fuelUnlimited,
    x, y, z, ...localToLonLat(x, z), heading: f.heading, roll: f.roll, speed: f.airspeed,
    motion: [...f.quaternion.toArray(), ...f.velocity.toArray(), ...f.angularVelocity.toArray()],
    fuel: f.fuel, mass: f.mass, throttle: f.throttle, lever: state.input.state.throttle,
    weather: state.simHost.model.weatherConfig || null, failures: [...f.failures.active],
    ap,
    route: {
      user: r.user.map(({ x, z, alt, spd, mach, via, departure, hiddenFix, dispatch }) => ({ x, z, alt, spd, mach,
        ...(via && {via}), ...(departure && {departure}), ...(hiddenFix && {hiddenFix}), ...(dispatch && {dispatch}) })),
      alt: r.defaultAlt, spd: r.defaultSpd, mach: r.defaultMach, approach: r.approach?.name || null,
      active: r.active, finished: r.finished, origin: r.fromOrigin ? { ...r.origin } : null,
    },
  };
  return validCheckpoint(s) && onMap(s, MAPS[s.map]) ? s : null;
}

export function restoreRoute(route, r, world, category) {
  route.setDefaultAlt(r.alt);
  route.setDefaultSpeed({ ias: r.spd, mach: r.mach });
  for (const p of r.user) {
    const w = route.add(p.x, p.z, { alt: p.alt });
    route.setSpeed(w.id, { ias: p.spd, mach: p.mach });
  }
  if (r.approach) {
    const rw = findRunwayEnd(world.runways, r.approach);
    if (!rw || !route.setApproach(rw, category, {
      groundAt: (x, z) => world.getGroundHeight(x, z), bounds: world.region?.id==='world' ? null : world.region?.local,
      obstacleAt: world.getObstacleHeight && ((x, z) => world.getObstacleHeight(x, z)),
    })) throw new Error('runway');
  }
  for (const [i, p] of r.user.entries()) {
    const w = route.user[i];
    if (p.dispatch) w.dispatch = true;
    if (p.via || p.departure) Object.assign(w, { via:p.via, departure:p.departure, hiddenFix:!!p.hiddenFix,
      fixedAlt:true, fixedSpd:category==='airliner', name:p.via || p.departure });
  }
  if (r.active > route.length || (route.length && (r.active === route.length) !== r.finished)) throw new Error('route');
  for (let i = 0; i < r.active; i++) route.sequence();
  if (r.origin) { route.origin.x = r.origin.x; route.origin.z = r.origin.z; }
}

// The opening terrain pass has already installed the primary's World grid.
// A valid older slot may predate the first rebase. Never interpret its local
// coordinates, or a fresh spawn, in the rejected checkpoint's frame.
export async function restoreCruise(state, store, primary, reset) {
  // A slow cold start can outlast the initial survey. No playable frames
  // are updating the height textures here. Advance the same queue until
  // the ordinary clearance check can run. Both slots share one deadline.
  const usingBackup = primary === store.backup;
  const backup = usingBackup ? null : store.backup;
  const terrain = state.world.terrain, window = resumeWindow(backup);
  async function restore(s, resumeUntil) {
    if (!store.current() || !locateCheckpoint(state, s)) return false;
    const { x, y, z } = s;
    if (s.map === 'world' && terrain?.warmStart && terrain.levelAt?.(x, z) < 0 && performance.now() < resumeUntil) {
      await terrain.warmStart({ x, y, z, airborne: true, resumeUntil });
      // The user may have resumed and saved the flight in another tab.
      if (!store.current() || state.halted || state.leaving || !state.paused) return false;
    }
    return applyCheckpoint(state, s, reset);
  }
  if (await restore(primary, window.first)) return usingBackup || store.recovered ? 'rollback' : 'saved';
  if (primary.worldFrame && backup && !backup.worldFrame) state.world.terrain?.resetOrigin?.();
  if (backup && await restore(backup, window.end)) {
    store.rolledBack();
    return 'rollback';
  }
  if (primary.worldFrame || backup?.worldFrame) {
    state.world.terrain?.resetOrigin?.();
    reset();
  }
  return 'invalid';  // preserve both slots for a later retry
}

/** Called only while paused, before the first playable frame. A failed application rolls back to the
 *  ordinary fresh spawn with no leftover failures, route, weather change or autopilot command. */
export function restoreCheckpoint(state, s, reset) {
  return locateCheckpoint(state, s) && applyCheckpoint(state, s, reset);
}

function locateCheckpoint(state, s) {
  const { world, def, simHost: host } = state;
  const m = def.spec.mass;
  if (!state.paused || state.halted || state.leaving || host.kind !== 'thread' || !validCheckpoint(s) ||
      def.id !== s.aircraft || state.choice.map !== s.map || state.choice.spawnId !== s.spawn ||
      state.mission || state.duel || (state.stores?.text || '') !== (s.stores || '') || s.fuel > m.fuelCapacity || s.mass < m.empty + s.fuel ||
      s.mass > m.mtow ||
      // The NAV lever selects at most VMO − 3 m/s. On fighters it disconnects autothrust.
      (s.ap?.selected && (def.spec.category !== 'airliner' || s.ap.speedRequest > (def.spec.limits.vmo ?? 180) - 3)) ||
      !onMap(s, MAPS[s.map])) return false;
  if (s.map === 'world') world.terrain?.preparePosition?.(s);
  return true;
}

function applyCheckpoint(state, s, reset) {
  const { world, view: f, navRoute: route, def, input, simHost: host } = state;
  if (!(s.y - world.getGroundHeight(s.x, s.z) >= 500) ||
      (world.terrain?.levelAt && !(world.terrain.levelAt(s.x, s.z) >= 0))) return false;
  state.cruise?.stop();
  const oldWeather = host.model.weatherConfig || null;
  try {
    route.clear();
    f.setWeather(s.weather);
    f.reset({ x: s.x, z: s.z, altitude: s.y, heading: s.heading * Math.PI / 180, speed: s.speed }, world,
      { fuel: s.fuel, mass: s.mass, throttle: s.throttle, verticalSpeed: s.motion[5], bank: s.roll, approach: false, motion: s.motion });
    if (f.crashed || f.onGround || !(f.agl >= 450 && Math.abs(f.airspeed - s.speed) <= 40 &&
        Math.abs(f.roll - s.roll) < 1 && Math.abs(f.pitch) < 35 && Math.abs(f.sideslip) < 25 && Math.abs(f.aoa) < 30)) throw new Error('motion');
    for (const [kind, opts] of s.failures) if (!f.failures.inject(kind, opts)) throw new Error('failure');
    // HDG must engage before attaching a route or the model selects NAV.
    if (s.ap && !s.ap.lnav) f.command('autopilot');
    restoreRoute(route, s.route, world, def.spec.category);
    f.setRoute(route);
    if (s.ap) {
      // LNAV samples the start of a tick. Reattaching the route at the integrated
      // position can cross its final fix. Normal flight holds this heading then.
      const ended = s.ap.lnav && route.finished && !route.approach && route.active > s.route.active;
      if (ended) f.command('autopilot');
      else if (s.ap.lnav && !f.engageNav()) throw new Error('nav');
      if (!f.autopilot.on || f.autopilot.lnav !== (s.ap.lnav && !ended)) throw new Error('autopilot');
      if (s.ap.lnav && s.route.origin && route.active === s.route.active) {   // engageNav normally starts the leg at the present position
        route.origin.x = s.route.origin.x; route.origin.z = s.route.origin.z;
        f.setRoute(route);
      }
      const { altitude, speed, speedRequest, holdSpeed = null } = s.ap;
      if (holdSpeed !== null && (def.spec.category !== 'airliner' || holdSpeed >= (def.spec.limits.vmo ?? 180) ||
          (s.ap.lnav && (s.route.approach || s.route.active !== s.route.user.length - 1)))) throw new Error('HDG speed');
      // setRoute already sampled the saved position. A new leg takes over both
      // targets, while HDG keeps the last request through temporary speed limits.
      const hdg = !f.autopilot.lnav;
      if (hdg) f.setAutopilotTargets({ heading: ended ? s.heading : s.ap.heading });
      if (hdg || route.active === s.route.active) {
        const request = speedRequest ?? (hdg ? holdSpeed : null);
        if (!host.exec('restoreNavTargets', altitude, speed, request, s.lever)) throw new Error('autopilot targets');
      } else f.setAutopilotTargets({ altitude, speed });
    }
    f.clearPendingThrottle();
    input.setThrottle(s.lever);
    state.longHaulUsed = true;
    return true;
  } catch {
    route.clear(); route.setDefaultAlt(null); route.setDefaultSpeed();
    f.setWeather(oldWeather);
    reset();
    return false;
  }
}
