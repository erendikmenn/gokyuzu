// Anonymous flight segments. One recorder for the page, no storage or wall clock.
// Each observation replaces earlier totals for (s, leg). Only the beacon owns s and n.
import { AIRCRAFT } from '../aircraft/registry.js';
import { CRUISE_RATES } from '../flight/long-haul-clock.js';
import { contactStrip } from '../ground/runways.js';

const SERVICES = new Set(['taxi', 'parked', 'rundown', 'connect', 'docking', 'unload', 'unloading', 'empty',
  'refuel', 'load', 'loading', 'loaded', 'disconnect', 'hook', 'push', 'towing', 'unhook', 'start', 'starting',
  'route', 'taxiOut', 'taxiStop', 'holdShort', 'lineUp', 'ready', 'brakeIn', 'vacate', 'cross', 'inbound',
  'taxiIn', 'done', 'cancel']);
const CLEARANCES = new Map([
  ['push', 'cleared_push'], ['route', 'cleared_taxi'], ['holdShort', 'cleared_lineup'], ['ready', 'cleared_takeoff'],
  ['vacate', 'cleared_vacate'], ['cross', 'cleared_cross'], ['inbound', 'cleared_inbound'],
]);
const runwayCode = name => typeof name === 'string' ? name.split(' ')[0] : undefined;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const PLACEHOLDERS = /^(?:AIR|AIRBORNE|CUSTOM|FREE|POINT|RANDOM|UNKNOWN|NONE|PIN|SPAWN|HOME|ORIGIN|START|END|TARGET|DEST|MAP|WORLD|USER|VIRTUAL|SYNTH)(?:-|$)/;
const codeOf = field => field?.icao || field?.id;
const validCode = code => typeof code === 'string' && code.length >= 2 && code.length <= 8 &&
  /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(code) && !PLACEHOLDERS.test(code);
const RUNWAY = /^(?:0[1-9]|[12]\d|3[0-6])[LCR]?$/;

// The final card is already rounded to ft/min, tenths of a metre and metres.
// Only a complete, in-range measurement fits the existing v1 approach contract.
function quality(card) {
  if (![card.fpm, card.cl, card.tdz].every(v => Number.isFinite(v) && v >= 0)) return;
  const sinkCms = Math.round(card.fpm * .508), offsetDm = Math.round(card.cl * 10);
  if (sinkCms <= 3000 && offsetDm <= 2000 && Number.isInteger(card.tdz) && card.tdz <= 10000)
    return { sinkCms, offsetDm, thresholdM: card.tdz };
}

function airportLookup(map, world) {
  if (map.id !== 'world') {
    const codes = new Set((world.runways?.airports || []).map(a => a.icao).filter(validCode));
    return code => codes.has(code) ? code : undefined;
  }
  // The two anchors are independent of nearby (replaced by the terrain streamer).
  // Catalog ids and ICAO codes may differ. Report the same code as runwayEnds.
  return (code, fromModel = false) => {
    if (typeof code !== 'string' || !code || code.length > 16) return;
    const fields = map.fields?.length ? map.fields : [map.field, map.arrival];
    const field = fields.find(f => f?.id === code || f?.icao === code);
    if (field) return validCode(codeOf(field)) ? codeOf(field) : undefined;
    if (!validCode(code)) return;
    const data = world.runways, fixed = data?.airports;
    if (fixed?.some(a => a?.icao === code) || data?.nearby?.some(a => a?.icao === code) ||
        map.runways?.airports?.some(a => a?.icao === code)) return code;
    // Cold start without a directory: narrow fallback only for a model-provided
    // airport, never a menu string, arbitrary waypoint, or free-form spawn id.
    if (fromModel && !fixed?.length && !map.runways?.airports?.length && !fields.some(Boolean) &&
        /^[A-Z]{4}$/.test(code)) return code;
  };
}

// Only the installed start, never the requested spawn from a link or a checkpoint.
function worldSpawn(map, spawn) {
  const id = spawn?.id;
  const field = map.field || map.fields?.[0];
  if (typeof id !== 'string' || !validCode(field?.id) || !map.spawns?.some(s => s.id === id)) return;
  if (['GATE', 'AIR', 'FINAL', 'CITY', 'BRIDGE', 'KIZKULESI'].some(k => id === `WORLD-${k}-${field.id}`) ||
      (RUNWAY.test(spawn.runwayEnd) && id === `WORLD-${field.id}-${spawn.runwayEnd}`)) return id;
}

export function createLegMetrics({ state, map, send }) {
  const { view, navRoute, world, mission } = state;
  const ac = state.def.id, mp = map.id;
  const globe = mp === 'world';
  if (state.duel || !['sf', 'ist', 'tr', 'world'].includes(mp) || !AIRCRAFT.some(a => a.id === ac)) return null;
  const airport = airportLookup(map, world);
  const task = mission?.mission;
  const mid = typeof task?.id === 'string' && /^[a-z0-9_-]{1,64}$/.test(task.id) ? task.id : undefined;
  const goal = task?.objectives?.at(-1);
  const target = airport(task?.destination) || airport(runwayCode(goal?.target)) || airport(goal?.airports?.[0]);
  const requested = () => (globe && view.assist?.app?.rw?.airport) || navRoute.approach?.rw?.airport;
  const approach = () => airport(requested(), true);
  const metres = map.distance || distance;
  let leg = 0, open = false, src, dst, sp, rate, real, sim, way, lastTick;
  let resets, finished, contact, landed, lastApproach, lastRequest, lastService, hadDestination;
  let tookOff, depRwy, lastClearance, pendingSrc, pendingDst, overflight;
  const previous = { x: 0, z: 0 };
  let pending = 0, published = 0, suspended = false;
  function rememberApproach() {
    lastApproach = navRoute.approach;
    lastRequest = requested();
  }
  // startWorldRoute ends at the exact field centre when no strip is usable.
  // A pilot can move or delete that last waypoint without changing approach.
  function dispatchOverflight() {
    const last = navRoute.user?.at(-1), centre = world.runways?.airports?.[1]?.center;
    return !!last && !!centre && last.x === centre.x && last.z === centre.z;
  }
  function selectTarget(code, selection) {
    dst = airport(code, true) || target || airport(selection);
    const candidate = code || selection;
    pendingDst = globe && !dst && validCode(candidate) ? candidate : undefined;
    overflight = selection && !code && dispatchOverflight();
  }
  function updateTarget() {
    if (!open || contact) return;
    if (lastApproach === navRoute.approach && lastRequest === requested() &&
        (!overflight || dispatchOverflight())) return;
    rememberApproach();
    selectTarget(lastRequest);
  }
  function anchor() {
    previous.x = view.position.x;
    previous.z = view.position.z;
    pending = 0;
    resets = view.resets;
    published = view.simTime;
  }
  function emit(st, outcome, step) {
    // A chart edit can be followed by a save or pagehide before the next frame.
    updateTarget();
    // Local idents must be backed by the directory, which may have arrived
    // since start or seek. Retry only when publishing, never resurrect an edit.
    if (open && !src && pendingSrc) src = airport(pendingSrc);
    if (open && !dst && pendingDst && !contact) dst = airport(pendingDst);
    const data = { lv: 1, st, leg, mp, ac, rate, real: Math.floor(real + 1e-8), sim: Math.floor(sim + 1e-8), km: Math.round(way / 100) / 10 };
    if (src) data.src = src;
    const destination = contact?.rated ? contact.airport : dst;
    if (destination) { data.dst = destination; hadDestination = true; }
    else if (globe && hadDestination) data.noDst = 1;
    if (depRwy) data.depRwy = depRwy;
    if (outcome === 'landed' && contact?.end) data.arrRwy = contact.end;
    if (outcome === 'landed' && contact?.quality && !step) Object.assign(data, { step: 'approach' }, contact.quality);
    if (sp) data.sp = sp;
    if (mid) data.mid = mid;
    if (outcome) data.outcome = outcome;
    if (step) data.step = step;
    try { send('leg', data); } catch { /* statistics must never interrupt flight */ }
  }
  function start(resumed = false, departure, final) {
    if (open) return;
    open = true;
    suspended = false;
    leg++;
    const spawn = state.spawn;
    // A streamed arrival may already have left the active terrain window.
    src = departure === undefined ? airport(spawn?.airport, true) || airport(runwayCode(task?.start?.runway))
      : landed && departure === dst ? dst : airport(departure);
    pendingSrc = globe && !src && departure === undefined && validCode(spawn?.airport) ? spawn.airport : undefined;
    sp = undefined;
    let selection;
    if (globe && departure === undefined && !mission) {
      const origin = airport(codeOf(map.field || map.fields?.[0]));
      if (!spawn?.airport && (spawn?.gate || (spawn?.runwayEnd && !spawn.final))) src = origin;
      sp = worldSpawn(map, spawn);
      if (spawn?.final) selection = origin;
      else if (!navRoute.user || (leg === 1 && !navRoute.user.length) || dispatchOverflight()) {
        selection = airport(state.choice?.destination) || codeOf(map.arrival || map.fields?.[1]) || state.choice?.destination;
      }
    }
    // A takeoff after a completed landing may still have the old approach on the chart.
    selectTarget(final || (landed && navRoute.approach === lastApproach ? undefined : requested()), selection);
    // A checkpoint retains the initial pair and spawn even after a turnaround.
    // An approach to the first field could be either a diversion back to it or
    // a new flight from the second one. Do not invent a same-field flight.
    if (globe && resumed && src && src === dst && (map.arrival || map.fields?.[1])) src = undefined;
    rememberApproach();
    hadDestination = false;
    rate = 1;
    real = sim = way = lastTick = 0;
    tookOff = resumed || !!final || (!landed && !!spawn?.airborne);
    depRwy = undefined;
    contact = null;
    landed = false;
    lastService = lastClearance = null;
    finished = navRoute.finished;
    anchor();
    emit(resumed ? 'resume' : 'start', undefined, final ? 'final' : undefined);
    // On initial load beginGate runs before start. On restart the order reverses.
    if (spawn?.gate && departure === undefined && !resumed) service(state.groundOps?.active?.phase);
  }
  function close(outcome, result) {
    if (!open) return;
    if (view.crashed) outcome = 'crash';
    else if (view.ditched) outcome = 'ditched';
    else if (contact && view.onGround && outcome === 'quit' && (!globe || !state.landing?.awaitingResult)) outcome = 'landed';
    if (outcome === 'landed') dst = contact?.airport;
    emit('end', outcome, result);
    open = false;
    landed = outcome === 'landed';
    rememberApproach();
  }
  function depart() {
    if (!landed || mission) return;
    start(false, dst || null);
  }
  view.on('takeoff', info => {
    const bounce = contact && open;
    contact = null;
    depart();
    if (!globe || !open || tookOff || bounce) return;
    tookOff = true;
    const p = Number.isFinite(info?.x) && Number.isFinite(info?.z) ? info : view.position;
    // A runway number is magnetic. Use the same projected geometry as the tower,
    // at the actual liftoff sample (the model announces takeoff half a second later).
    const strip = Number.isFinite(view.heading) && contactStrip(world.runways, p, view.heading);
    const code = airport(strip?.airport || world.runwayAt?.(p.x, p.z)?.airport, true);
    if (code) {
      src = code;
      if (typeof strip?.ident === 'string' && RUNWAY.test(strip.ident)) depRwy = strip.ident;
    }
  });
  view.on('touchdown', info => {
    if (!open || info?.water || view.ditched || view.crashed) return;
    const p = Number.isFinite(info?.x) && Number.isFinite(info?.z) ? info : view.position;
    contact = { airport: info?.onRunway === false ? undefined : airport(world.runwayAt?.(p.x, p.z)?.airport, true) };
  });

  // Use the landing card's bounce window. An overflight or a touch-and-go is not a completed flight.
  function landing(card) {
    if (!open || view.crashed || view.ditched) return;
    if (card.touchAndGo) {
      contact = null;
      if (!globe) emit('arrival', 'continue', 'touchdown');
      return;
    }
    const code = card.onRunway ? airport(runwayCode(card.runway), true) || contact?.airport : undefined;
    contact = { airport: code, rated: true };
    if (globe && !code) return;
    if (globe) {
      const end = typeof card.runway === 'string' && card.runway.split(' ')[1];
      if (RUNWAY.test(end)) contact.end = end;
      contact.quality = quality(card);
    }
    emit('arrival', undefined, 'touchdown');
  }

  function service(step) {
    // The turnaround belongs to the arriving leg, with its totals frozen until the next departure.
    if ((!open && !landed) || !SERVICES.has(step) || step === lastService) return;
    lastService = step;
    emit('service', step === 'cancel' ? 'aborted' : step === 'done' ? 'done' : undefined, step);
  }

  function readback() {
    // The panel can wait for a long time after clearance. Count one completed
    // exchange, not every frame on 'ready', nor an interrupted request.
    const trip = state.groundOps?.active, atc = trip?.atc;
    if (!atc?.cleared || atc === lastClearance || atc.phase !== trip.phase) return;
    const step = CLEARANCES.get(atc.phase);
    if (step) {
      lastClearance = atc;
      emit('service', undefined, step);
    }
  }

  // Called once per simulated presentation frame, after the model and mission update. flown is
  // actual integrated time (cruise can stop part way through its ticks), never elapsed * rate.
  function frame(elapsed, flown, hidden) {
    if (suspended) return;
    if (globe && (open || landed) && !hidden && !state.paused) readback();
    if (!open) {
      if (landed && !mission && navRoute.hasActive && navRoute.approach !== lastApproach && approach()) depart();
      return;
    }
    const cancelled = lastApproach && !navRoute.approach;
    updateTarget();
    // A worker can coalesce or drop requested steps. Count only the time it published.
    const worker = state.simHost.kind === 'worker';
    if (worker) {
      flown = view.simTime - published;
      published = view.simTime;
    }
    if (hidden || state.paused || state.halted || state.warming || mission?.hold || state.simHost.resetting ||
        !Number.isFinite(elapsed) || !Number.isFinite(flown) || !(elapsed > 0 && elapsed <= 1 && flown >= 0 && flown <= 1)) {
      anchor();
    } else if (resets !== view.resets) {
      anchor();
      contact = null;
      emit('seek');
    } else {
      real += elapsed;
      sim += flown;
      // Only a worker can publish the same view over several frames. A parked
      // aircraft on the main thread earns no credit towards a later jump.
      pending = worker ? Math.min(1, pending + flown) : flown;
      const p = view.position;
      if (p.x !== previous.x || p.z !== previous.z) {
        // World keeps the flight model in continuous metres through a freeGrid
        // recenter or date-line crossing. Never difference geographic positions.
        const d = metres(previous, p);
        if (pending > 0 && Number.isFinite(d) && d >= 0 && d <= 1300 * pending + 2) way += d;
        anchor();
      }
    }
    if (mission?.result) {
      const result = mission.result.ok ? 'done' : 'fail';
      emit('mission', result, 'result');
      close(contact && view.onGround && mission.result.ok ? 'landed' : result, result);
    } else if (view.crashed || view.ditched) close(view.crashed ? 'crash' : 'ditched');
    else if (!mission && contact && view.onGround && !state.landing?.awaitingResult) close('landed');
    else {
      if (navRoute.finished && !finished && !cancelled) emit('arrival', 'arrived', 'route');
      finished = navRoute.finished;
      if (real - lastTick >= 60 - 1e-8) { lastTick = real; emit('tick'); }
    }
  }
  return {
    start, frame, landing, service,
    seekFinal(code) {
      // The free-flight challenge resets the view directly, even after a completed landing.
      if (!open) { start(false, null, code); return; }
      contact = null;
      tookOff = true;
      rememberApproach();
      finished = navRoute.finished;
      selectTarget(code);
      anchor();
      emit('seek', undefined, 'final');
    },
    restart() { close('restart'); landed = false; },
    pagehide(persisted) {
      if (!open) return;
      if (!persisted) { close('quit'); return; }
      if (suspended) return;
      suspended = true;
      emit('save', undefined, 'pagehide');
    },
    pageshow() {
      if (!open || !suspended) return;
      suspended = false;
      anchor();
      emit('resume', undefined, 'bfcache');
    },
    rate(next) {
      if (!open || rate === next || !CRUISE_RATES.includes(next)) return;
      rate = next;
      emit('rate');
    },
    saved() { if (open) emit('save'); },
    arrival(choice) {
      if (landed && ['continue', 'gate', 'route'].includes(choice)) emit('arrival', choice, 'choice');
    },
  };
}
