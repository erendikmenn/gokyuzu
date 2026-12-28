// Anonymous regional flight segments. One recorder for the page, no storage or wall clock.
// Each observation replaces earlier totals for (s, leg). Only the beacon owns s and n.
import { AIRCRAFT } from '../aircraft/registry.js';
import { CRUISE_RATES } from '../flight/long-haul-clock.js';

const SERVICES = new Set(['taxi', 'parked', 'rundown', 'connect', 'docking', 'unload', 'unloading', 'empty',
  'refuel', 'load', 'loading', 'loaded', 'disconnect', 'hook', 'push', 'towing', 'unhook', 'start', 'route',
  'taxiOut', 'taxiStop', 'holdShort', 'lineUp', 'ready', 'done', 'cancel']);
const runwayCode = name => typeof name === 'string' ? name.split(' ')[0] : undefined;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createLegMetrics({ state, map, send }) {
  const { view, navRoute, world, mission } = state;
  const ac = state.def.id, mp = map.id;
  if (state.duel || !['sf', 'ist', 'tr'].includes(mp) || !AIRCRAFT.some(a => a.id === ac)) return null;
  const codes = new Set((world.runways?.airports || []).map(a => a.icao).filter(c => typeof c === 'string' && /^[A-Z0-9-]{2,8}$/.test(c)));
  const airport = code => codes.has(code) ? code : undefined;
  const task = mission?.mission;
  const mid = typeof task?.id === 'string' && /^[a-z0-9_-]{1,64}$/.test(task.id) ? task.id : undefined;
  const goal = task?.objectives?.at(-1);
  const target = airport(task?.destination) || airport(runwayCode(goal?.target)) || airport(goal?.airports?.[0]);
  const approach = () => airport(navRoute.approach?.rw?.airport);
  const metres = map.distance || distance;
  let leg = 0, open = false, src, dst, rate, real, sim, way, lastTick;
  let resets, finished, contact, landed, lastApproach, lastService;
  const previous = { x: 0, z: 0 };
  let pending = 0, published = 0;
  function anchor() {
    previous.x = view.position.x;
    previous.z = view.position.z;
    pending = 0;
    resets = view.resets;
    published = view.simTime;
  }
  function emit(st, outcome, step) {
    const data = { lv: 1, st, leg, mp, ac, rate, real: Math.floor(real + 1e-8), sim: Math.floor(sim + 1e-8), km: Math.round(way / 100) / 10 };
    if (src) data.src = src;
    if (dst) data.dst = dst;
    if (mid) data.mid = mid;
    if (outcome) data.outcome = outcome;
    if (step) data.step = step;
    try { send('leg', data); } catch { /* statistics must never interrupt flight */ }
  }
  function start(resumed = false, departure = state.spawn?.airport || runwayCode(task?.start?.runway), final) {
    if (open) return;
    open = true;
    leg++;
    src = airport(departure);
    // A takeoff after a completed landing may still have the old approach on the chart.
    dst = airport(final) || (landed && navRoute.approach === lastApproach ? undefined : approach()) || target;
    lastApproach = navRoute.approach;
    rate = 1;
    real = sim = way = lastTick = 0;
    contact = landed = false;
    lastService = null;
    finished = navRoute.finished;
    anchor();
    emit(resumed ? 'resume' : 'start', undefined, final ? 'final' : undefined);
  }
  function close(outcome, result) {
    if (!open) return;
    if (view.crashed) outcome = 'crash';
    else if (view.ditched) outcome = 'ditched';
    else if (contact && view.onGround && outcome === 'quit') outcome = 'landed';
    emit('end', outcome, result);
    open = false;
    landed = outcome === 'landed';
    lastApproach = navRoute.approach;
  }
  function depart() {
    if (!landed || mission) return;
    start(false, dst || null);
  }
  view.on('takeoff', () => { contact = false; depart(); });
  view.on('touchdown', info => {
    if (!open || info?.water || view.ditched || view.crashed) return;
    contact = true;
    const p = view.position;
    dst = airport(world.runwayAt?.(p.x, p.z)?.airport);
  });

  // Use the landing card's bounce window. An overflight or a touch-and-go is not a completed flight.
  function landing(card) {
    if (!open || view.crashed || view.ditched) return;
    dst = card.onRunway ? airport(runwayCode(card.runway)) || dst : undefined;
    contact = !card.touchAndGo;
    emit('arrival', contact ? undefined : 'continue', 'touchdown');
  }

  // Called once per simulated presentation frame, after the model and mission update. flown is
  // actual integrated time (cruise can stop part way through its ticks), never elapsed * rate.
  function frame(elapsed, flown, hidden) {
    if (!open) {
      if (landed && !mission && navRoute.hasActive && navRoute.approach !== lastApproach && approach()) depart();
      return;
    }
    if (!contact && lastApproach !== navRoute.approach) {
      lastApproach = navRoute.approach;
      dst = approach() || target;
    }
    // A worker can coalesce or drop requested steps. Count only the time it published.
    if (state.simHost.kind === 'worker') {
      flown = view.simTime - published;
      published = view.simTime;
    }
    if (hidden || state.paused || state.halted || state.warming || mission?.hold || state.simHost.resetting ||
        !(elapsed > 0 && elapsed <= 1 && flown >= 0 && flown <= 1)) {
      anchor();
    } else if (resets !== view.resets) {
      anchor();
      contact = false;
      emit('seek');
    } else {
      real += elapsed;
      sim += flown;
      // Worker views may repeat between publications. Carry the motion allowance only until
      // the next position, and discard jumps beyond even the fastest aircraft's speed.
      pending = Math.min(1, pending + flown);
      const p = view.position;
      if (p.x !== previous.x || p.z !== previous.z) {
        const d = metres(previous, p);
        if (d >= 0 && d <= 1300 * pending + 2) way += d;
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
      if (navRoute.finished && !finished) emit('arrival', 'arrived', 'route');
      finished = navRoute.finished;
      if (real - lastTick >= 60 - 1e-8) { lastTick = real; emit('tick'); }
    }
  }
  return {
    start, frame, landing,
    seekFinal(code) {
      // The free-flight challenge resets the view directly, even after a completed landing.
      if (!open) { start(false, null, code); return; }
      contact = false;
      lastApproach = navRoute.approach;
      dst = airport(code);
      anchor();
      emit('seek', undefined, 'final');
    },
    restart() { close('restart'); landed = false; },
    pagehide(persisted) {
      if (!open) return;
      if (persisted) emit('save', undefined, 'pagehide');
      else close('quit');
    },
    pageshow() { if (open) { anchor(); emit('resume', undefined, 'bfcache'); } },
    rate(next) {
      if (!open || rate === next || !CRUISE_RATES.includes(next)) return;
      rate = next;
      emit('rate');
    },
    saved() { if (open) emit('save'); },
    arrival(choice) {
      if (landed && ['continue', 'gate', 'route'].includes(choice)) emit('arrival', choice, 'choice');
    },
    service(step) {
      // The turnaround belongs to the arriving leg, with its totals frozen until the next departure.
      if ((!open && !landed) || !SERVICES.has(step) || step === lastService) return;
      lastService = step;
      emit('service', step === 'cancel' ? 'aborted' : step === 'done' ? 'done' : undefined, step);
    },
  };
}
