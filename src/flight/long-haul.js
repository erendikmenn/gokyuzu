// Accelerate only when we can inspect the actual model between ticks. A worker's last published
// view can be several commands behind, so leave that experimental host at normal speed.
import { createCruiseClock, CRUISE_RATES } from './long-haul-clock.js';

export function freeCruise(state) {
  return state.simHost.kind === 'thread' && state.def.spec.category !== 'helicopter' &&
    !state.mission && !state.duel && !state.online && !state.missionResumed && !state.choice?.mission && !state.choice?.duel;
}

export function busy(state) {
  return !freeCruise(state) || !state.readyAt || state.warming || state.halted || state.leaving ||
    state.onboarding?.tutorialActive || state.refuel?.active || state.ffc?.tracked ||
    state.ffc?.entries?.some((e) => e.status === 'run');
}

// Return the reason shown on the pause screen and on an automatic return to 1×.
export function flightLimit(f) {
  if (f.onGround || f.crashed || f.ditched) return 'airborne';
  const w = f.warnings, a = f.autopilot, n = f.nav;
  if (f.failures.active.size || w.engineFail || w.engineFire || w.hydraulic || w.gearUnsafe ||
      f.engines.some((e) => e.failed || e.out || e.fire)) return 'failure';
  if (!a.on || !a.athr) return 'pilot';
  if (f.assist?.app || (a.lnav && (!n?.valid || n.phase !== 'enroute' || n.appArm || n.remaining < 5000))) return 'approach';
  if (f.verticalSpeed < -1.5 || a.altitude < f.altitude - 25 || (a.lnav && n.alt < f.altitude - 25)) return 'descent';
  if (f.gearHandleDown || f.gear > 0.01 || f.flapsIndex || f.speedbrake > 0.01) return 'level';
  if (f.stalled || w.overspeed || w.stall || w.pullUp || w.sinkRate || w.lowEnergy || w.alphaFloor || w.lowFuel) return 'warning';
  if (!(Math.abs(f.roll) <= 12 && Math.abs(f.pitch) < 12 && f.ias > 50 && f.fuel > 0)) return 'stable';
  // A clean climb can take many minutes. Selection is a request only, never speed up the climb.
  const target = a.lnav && Number.isFinite(n.alt) ? n.alt : a.altitude;
  if ((a.mode === 'HDG CLB' || a.mode === 'NAV CLB' || a.mode === 'NAV ALT') &&
      f.agl >= 500 && target > f.altitude + 25) return 'climb';
  // Engaging AP rounds to 100 ft. A small correction can announce DES/CLB
  // even at cruise height while the flight is paused. Wait for ALT capture.
  if (f.agl >= 1200 && Math.abs(target - f.altitude) <= 25 &&
      (a.mode === 'HDG DES' || a.mode === 'NAV DES' || a.mode === 'HDG CLB' || a.mode === 'NAV CLB')) return 'capture';
  if (a.mode !== 'HDG ALT' && a.mode !== 'NAV ALT') return 'level';
  if (!(f.agl >= 1200)) return 'height';
  if (!(Math.abs(f.verticalSpeed) <= 1.5 && Math.abs(a.altitude - f.altitude) < 25)) return 'stable';
  return '';
}

// Query only existing tiles, including the next eight seconds of track. A busy *distant*
// texture queue is normal. Missing height coverage or a backed-up build queue is not.
function terrainGuard(world, f) {
  const t = world.terrain, p = f.position, v = f.velocity;
  if (!world.playable || !t?.levelAt || t.stats?.pending > 24) return 'terrain';
  let missing = false;
  for (let i = 0; i <= 8; i += 4) {
    const x = p.x + v.x * i, z = p.z + v.z * i;
    const level = t.levelAt(x, z), bounds = world.region?.local;
    // The World chart only encloses the departure (+ destination) with a 125 km pad.
    // Actual coverage still has to pass every streamed height sample, even off chart.
    if (world.region?.id !== 'world' && bounds && (x < bounds.minX || z < bounds.minZ || x > bounds.maxX || z > bounds.maxZ)) return 'terrain';
    // All twelve download slots occupied (terrain.js) with only coarse fallback heights under the track.
    if (level < 2 && t.stats?.inflight >= 12) return 'terrain';
    if (!(p.y - world.getGroundHeight(x, z) >= 1200)) return 'terrain';
    if (level === -1 && world.region?.id === 'world' && t.surveyPages?.uGlobalFade?.value < 1) missing = true;
    else if (!(level >= 0)) return 'terrain';
  }
  return missing ? 'loading' : '';
}

export function terrainBehind(world, f) {
  return !!terrainGuard(world, f);
}

export const canArm = reason => reason === 'climb' || reason === 'capture';

// Edits of the plan. An approach that goes along with the World grid stays the same plan.
const edits = route => route?.editVersion ?? route?.version;

export function createCruise(state, changed) {
  const clock = createCruiseClock(), host = state.simHost;
  let lever, input, nav, recovery, armed = 0;
  const afterStep = () => flightLimit(host.model) || (nav && !host.model.autopilot.lnav ? 'nav' : '');
  function guard() {
    if (busy(state)) return 'free';
    const p = state.input.state;
    if (p.pitch || p.roll || p.yaw || p.brake || p.flare || (state.cruise && p.throttle !== lever)) return 'manual';
    return afterStep() || terrainGuard(state.world, host.model);
  }
  function limit() {
    const reason = guard();
    return reason === 'loading' ? 'terrain' : reason;
  }
  const step = (dt) => host.step(dt, input, state.world);
  function stop(reason = '') {
    if (!state.cruise) return;
    if (armed || recovery || clock.rate !== 1) clock.stop(reason);
    recovery = null;
    armed = 0;
    nav = false;
    state.cruise = null;
    changed(1, reason);
  }
  // Keep only an already active World selection through a short gap
  // in measured terrain. Never arm on a clearance, overload or AP stop.
  function waitForGround() {
    const route = state.navRoute;
    recovery = { target: clock.rate, elapsed: null, stable: null, route, edits: edits(route),
      world: state.world, flight: host.model };
    clock.stop('terrain');
    changed(1, 'loading');
  }
  function recoveryStep(reason) {
    const r = recovery;
    if (state.paused || state.helpVisible || state.navMap?.isOpen || state.world !== r.world ||
        host.model !== r.flight || host.resetting || state.simHost !== host) return 'free';
    if (state.navRoute !== r.route || edits(r.route) !== r.edits ||
        !!host.model.autopilot.lnav !== !!nav) return 'nav';
    if (!(api.elapsed >= 0 && api.elapsed <= .5)) return 'clock';
    if (reason && reason !== 'loading') return reason;
    r.elapsed = r.elapsed === null ? 0 : r.elapsed + api.elapsed;
    // Stop waiting for missing coverage at eight seconds. Coverage that
    // arrived in time still has to pass the separate stability check below.
    if (reason === 'loading') {
      if (clock.rate !== 1 || r.elapsed >= 8) return 'terrain';
      r.stable = null;
      return '';
    }
    if (r.stable === null) {
      if (r.elapsed >= 8) return 'terrain';
      r.stable = 0;  // this is the first known clear sample
      return '';
    }
    // A visible countdown before the first increase, then one step at
    // a time. No elapsed seconds are banked across a hold or a step.
    r.stable += api.elapsed;
    if (r.stable >= (clock.rate === 1 ? 1.5 : .5)) {
      r.stable = 0;
      clock.select(clock.rate * 2);
      if (clock.rate === r.target) recovery = null;
      changed(clock.rate, recovery ? 'resuming' : '');
    }
    return '';
  }
  const api = {
    clock, limit, stop, elapsed: 0,
    get armed() { return armed; },
    get waitingRate() { return recovery?.target || 0; },
    get resumingIn() { return recovery?.stable != null && clock.rate === 1 ? Math.ceil(1.5 - recovery.stable) : 0; },
    select(rate) {
      if (recovery) stop();
      if (rate === 1) { stop(); return true; }
      if (!CRUISE_RATES.includes(rate)) return false;
      const reason = limit();
      if (reason && !canArm(reason)) return false;
      armed = reason ? rate : 0;
      clock.select(armed ? 1 : rate);
      lever = state.input.state.throttle;
      nav = host.model.autopilot.lnav;
      if (!armed) state.longHaulUsed = true;   // stays unranked even at 1× and through graphics recovery
      state.cruise = api;
      changed(clock.rate, reason);
      return true;
    },
    advance(dt, inp) {
      let reason = guard();
      if (reason === 'loading' && !recovery && clock.rate > 1 && !state.paused) waitForGround();
      if (recovery) reason = recoveryStep(reason);
      else if (reason === 'loading') reason = 'terrain';
      if ((recovery && !reason && clock.rate === 1) || (armed && canArm(reason))) {
        host.step(dt, inp, state.world);
        return dt;
      }
      if (reason) {
        stop(reason);
        host.step(dt, inp, state.world);   // immediately give the stick back, at normal speed
        return dt;
      }
      // No catch-up for the climb. Recheck NAV, warnings, controls and terrain before activation.
      if (armed) api.select(armed);
      input = inp;
      const flown = clock.advance(api.elapsed, step, afterStep);
      if (clock.reason) stop(clock.reason);
      return flown;
    },
  };
  return api;
}
