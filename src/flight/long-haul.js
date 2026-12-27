// Accelerate only when we can inspect the actual model between ticks. A worker's last published
// view can be several commands behind, so leave that experimental host at normal speed.
import { createCruiseClock } from './long-haul-clock.js';

export function freeCruise(state) {
  return state.simHost.kind === 'thread' && state.def.spec.category !== 'helicopter' &&
    !state.mission && !state.duel && !state.missionResumed && !state.choice?.mission && !state.choice?.duel;
}

export function busy(state) {
  return !freeCruise(state) || !state.readyAt || state.warming || state.halted || state.leaving ||
    state.onboarding?.tutorialActive || state.refuel?.active || state.ffc?.tracked ||
    state.ffc?.entries.some((e) => e.status === 'run');
}

// Return the reason shown on the pause screen and on an automatic return to 1×.
export function flightLimit(f) {
  if (f.onGround || f.crashed || f.ditched) return 'airborne';
  const w = f.warnings, a = f.autopilot, n = f.nav;
  if (f.failures.active.size || w.engineFail || w.engineFire || w.hydraulic || w.gearUnsafe ||
      f.engines.some((e) => e.failed || e.out || e.fire)) return 'failure';
  if (!a.on || !a.athr) return 'pilot';
  if (f.gearHandleDown || f.gear > 0.01 || f.flapsIndex || f.speedbrake > 0.01 || f.assist?.app ||
      (a.mode !== 'HDG ALT' && a.mode !== 'NAV ALT') ||
      (a.lnav && (!n?.valid || n.phase !== 'enroute' || n.appArm || n.alt < f.altitude - 25 || n.remaining < 5000))) return 'level';
  if (!(f.agl >= 1200 && Math.abs(f.verticalSpeed) <= 1.5 && Math.abs(f.roll) <= 12 &&
        Math.abs(f.pitch) < 12 && Math.abs(a.altitude - f.altitude) < 25 && f.ias > 50 && f.fuel > 0) ||
      f.stalled || w.overspeed || w.stall || w.pullUp || w.sinkRate || w.lowEnergy || w.alphaFloor || w.lowFuel) return 'stable';
  return '';
}

// Query only existing tiles, including the next eight seconds of track. A busy *distant*
// texture queue is normal. Missing height coverage or a backed-up build queue is not.
export function terrainBehind(world, f) {
  const t = world.terrain, p = f.position, v = f.velocity;
  if (!world.playable || !t?.levelAt || t.stats?.pending > 24) return true;
  for (let i = 0; i <= 8; i += 4) {
    const x = p.x + v.x * i, z = p.z + v.z * i;
    if (!(t.levelAt(x, z) >= 0 && p.y - world.getGroundHeight(x, z) >= 1200)) return true;
  }
  return false;
}

export function createCruise(state, changed) {
  const clock = createCruiseClock(), host = state.simHost;
  let lever, input;
  function limit() {
    if (busy(state)) return 'free';
    const p = state.input.state;
    if (p.pitch || p.roll || p.yaw || p.brake || p.flare || (state.cruise && p.throttle !== lever)) return 'manual';
    return flightLimit(host.model) || (terrainBehind(state.world, host.model) ? 'terrain' : '');
  }
  const afterStep = () => flightLimit(host.model);
  const step = (dt) => host.step(dt, input, state.world);
  function stop(reason = '') {
    if (!state.cruise) return;
    if (clock.rate !== 1) clock.stop(reason);
    state.cruise = null;
    changed(1, reason);
  }
  const api = {
    clock, limit, stop, elapsed: 0,
    select(rate) {
      if (rate === 1) { stop(); return true; }
      if (limit() || !clock.select(rate)) return false;
      lever = state.input.state.throttle;
      state.longHaulUsed = true;   // stays unranked even at 1× and through graphics recovery
      state.cruise = api;
      changed(rate, '');
      return true;
    },
    advance(dt, inp) {
      const reason = limit();
      if (reason) {
        stop(reason);
        host.step(dt, inp, state.world);   // immediately give the stick back, at normal speed
        return dt;
      }
      input = inp;
      const flown = clock.advance(api.elapsed, step, afterStep);
      if (clock.reason) stop(clock.reason);
      return flown;
    },
  };
  return api;
}
