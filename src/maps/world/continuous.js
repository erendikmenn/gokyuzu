import spec from '../../aircraft/a350/spec.js';
import { createFixedWingModel } from '../../flight/fixedwing.js';
import { DEG, lerp, smoothstep } from '../../flight/fixedwing-util.js';
import { advance as project, bearing, distanceM, validPoint } from '../world-airports/geo.js';
import { createArrival } from './arrival.js';
import { createDeparture, CRUISE_M, INBOUND_M } from './departure.js';
import { greatCircle, localFrame } from './geo.js';
import { SPEED_MPS } from './journey.js';
import { createTrial } from './runway-trial.js';
import { chooseStrip } from './runway.js';
import { $t } from '../../i18n/index.js';

const HZ = 60, MAX_RUNWAY_TICKS = 120 * HZ;
const FINAL_M = 3100; // 1800 m to threshold plus estimated rollout

function runway(strip, final) {
  const frame = localFrame(strip.origin);
  const flight = createFixedWingModel(spec, { contacts: spec.contacts });
  const trial = createTrial(strip, flight, spec.contacts, final);
  const input = { throttle: 1, brake: 0, pitch: 0, yaw: 0, roll: 0 };
  let ticks = 0, metres = 0;

  function point() {
    const p = frame.toGlobal(flight.position);
    return { lat: p.lat, lon: p.lon, altitudeM: flight.position.y, headingDeg: flight.heading,
      speedMps: flight.groundSpeed, pitchRad: flight.pitch * DEG, bankRad: -flight.roll * DEG,
      flap: flight.flaps, gear: flight.gear };
  }
  function advance(until) {
    while (ticks + 1 <= until && !trial.result && ticks < MAX_RUNWAY_TICKS) {
      if (flight.pendingThrottle != null) {
        input.throttle = flight.pendingThrottle;
        flight.pendingThrottle = null;
      }
      if (!final) {
        input.throttle = 1;
        input.brake = ticks < 180 ? 1 : 0;
        if (flight.ias >= flight.vSpeeds.vr && !trial.liftoff) input.pitch = Math.min(1, input.pitch + .03);
        if (flight.pitch > 10 || trial.liftoff) input.pitch = 0;
      }
      const { x, z } = flight.position;
      trial.step(1 / HZ, input);
      metres += Math.hypot(flight.position.x - x, flight.position.z - z);
      ticks++;
    }
    return metres;
  }
  return { flight, trial, point, advance, get ticks() { return ticks; } };
}

function plan(start, verticalSpeed, destination) {
  // On short sectors a direct climb can cross the arrival threshold at
  // cruise speed. Turn toward a lateral departure fix before vectoring in.
  const near = distanceM(start,destination.origin)<48000;
  const heading = start.headingDeg*DEG;
  const side = Math.sin(bearing(start,destination.origin)-heading)>0 ? -1 : 1;
  const target = near ? project(start,heading+side*1.16,68000) : destination.origin;
  const climb = createDeparture(start, verticalSpeed, target);
  const arrival = createArrival(climb.cruise(climb.cruiseM), destination);
  return arrival && { climb, arrival, airborneM: climb.climbM + climb.cruiseM + arrival.distanceM };
}

export function createContinuous(fields, mode = 'full', restore = null) {
  const [from, to] = Array.isArray(fields) ? fields : [];
  if (!validPoint(from) || !validPoint(to) || (from.id && from.id === to.id) ||
      !['full', 'arrival'].includes(mode)) return { error: $t('Geçerli iki farklı meydan ve uçuş modu seçin.') };
  const landing = chooseStrip(to, spec);
  if (!landing.strip) return { error: $t`Varış pisti uygun değil. ${landing.reason}` };
  const destination = landing.strip;
  const departure = mode === 'full' ? chooseStrip(from, spec) : null;
  if (departure && !departure.strip) return { error: $t`Kalkış pisti uygun değil. ${departure.reason}` };
  const reverse = greatCircle(destination.origin, departure?.strip.origin ?? from);
  if (reverse.distanceM < (departure ? 12000 : 1)) return { error: $t('Bu uçuş için meydanlar birbirine çok yakın.') };

  const state = { phase: '', point: null, arrived: false, result: '', touchdown: null,
    get metres(){return flown;}, get seconds(){return clock/HZ;},
    strip: null, physical: null, distanceM: 0, remainingM: 0, step, snapshot };
  let clock = 0, start = 0, flown = 0, offset = 0;
  let local, climb, arrival, finalTrial, finalAt, scale = 1;

  function beginRunway(final) {
    if (final) state.boundary={seconds:start/HZ,metres:flown};
    state.phase = final ? 'final' : 'takeoff';
    state.strip = final ? destination : departure.strip;
    local = final ? finalTrial : runway(state.strip, false);
    state.physical = local.flight;
    state.point = local.point();
  }
  function beginDescent() {
    state.phase = 'descent';
    state.strip = destination;
    // Match the actual trimmed pitch at the handoff, also on high runways.
    finalTrial = runway(destination, true);
  }
  function descent(t) {
    const p = arrival.sample(t), u = t / arrival.durationS;
    p.pitchRad ??= lerp(2 * DEG * (1 - smoothstep(0, .2, u)), finalTrial.flight.pitch * DEG, smoothstep(.65, 1, u));
    return p;
  }
  function finish(result) {
    clock = start+local.ticks;
    state.arrived = true;
    state.result = result;
    state.phase = result === $t('İniş tamamlandı') ? 'complete' : 'failed';
    if (state.phase === 'complete') state.remainingM = 0;
  }
  if (departure) {
    beginRunway(false);
    // Budget for the approach turns even on short sectors. This estimate
    // uses the initial runway heading and V2, never a pre-run of the FDM.
    const estimate = plan({ ...state.point, altitudeM: state.strip.elevation + 35, speedMps: spec.v2 }, 0, destination);
    if (!estimate) return { error: $t('Bu rota için yaklaşma planı oluşturulamadı.') };
    state.distanceM = estimate.airborneM + FINAL_M;
  } else {
    const entry = project(destination.origin, reverse.at(0).headingDeg * DEG, INBOUND_M);
    arrival = createArrival({ ...greatCircle(entry, destination.origin).at(0),
      altitudeM: CRUISE_M, speedMps: SPEED_MPS }, destination);
    if (!arrival) return { error: $t('Bu pist için yaklaşma rotası oluşturulamadı.') };
    finalAt = arrival.distanceM;
    state.distanceM = finalAt + FINAL_M;
    beginDescent();
    state.point = descent(0);
  }
  state.remainingM = state.distanceM;

  function runPhysical() {
    const final = state.phase === 'final';
    const along = local.advance(clock - start);
    flown = offset + along;
    // On a high runway the rollout can exceed the estimate. Keep a lower
    // bound for stopping distance under strong braking (5 m/s²).
    state.remainingM = final ? Math.max(FINAL_M - along, local.flight.groundSpeed ** 2 / 10) : state.distanceM - flown;
    state.point = local.point();
    state.touchdown = local.trial.touchdown;
    const result = local.trial.result;
    if (!result && local.ticks < MAX_RUNWAY_TICKS) return false;
    if (final || result !== $t('Kalkış tamamlandı')) {
      finish(result || $t('Pist denemesi zaman aşımına uğradı.'));
      return false;
    }
    start += local.ticks;
    state.boundary={seconds:start/HZ,metres:flown};
    const route = plan(state.point, local.flight.verticalSpeed, destination);
    if (!route) {
      start-=local.ticks;
      finish($t('Yaklaşma rotası oluşturulamadı.'));
      return false;
    }
    // The exact turn and descent lengths become known only after liftoff.
    ({ climb, arrival } = route);
    offset = flown;
    finalAt = flown + route.airborneM;
    scale = (state.remainingM - FINAL_M) / route.airborneM;
    state.phase = 'climb';
    state.physical = local = null;
    return true;
  }

  function runRoute() {
    const rising = state.phase === 'climb', level = state.phase === 'cruise';
    const duration = rising ? climb.durationS : level ? climb.cruiseM / SPEED_MPS : arrival.durationS;
    // Put final entry on the fixed-step grid. Absorb at most half a tick
    // over the whole descent instead of losing part of a frame at handoff.
    let end = start + duration * HZ, t = (clock - start) / HZ;
    if (state.phase === 'descent') {
      end = Math.round(end);
      t = duration * ((clock - start) / (end - start));
    }
    if (clock >= end) t = duration;
    const p = rising ? climb.sample(t) : level ? climb.cruise(t * SPEED_MPS) : descent(t);
    state.point = p;
    state.strip = rising ? departure.strip : level ? null : destination;
    flown = offset + p.alongM;
    state.remainingM = FINAL_M + (finalAt - flown) * scale;
    if (clock < end) return false;
    start = end;
    offset = flown;
    if (rising) state.phase = 'cruise';
    else if (level) beginDescent();
    else beginRunway(true);
    return true;
  }

  // Absolute fractional ticks retain sub-frame time across all handoffs.
  // Skip analytic phases in constant time. Only the two runway trials replay.
  function advance(ticks) {
    const before = flown;
    clock += ticks;
    while (local ? runPhysical() : runRoute()) { /* consume surplus time */ }
    return flown - before;
  }
  function step(seconds) {
    return !state.arrived && Number.isFinite(seconds) && seconds > 0 ? advance(seconds * HZ) : 0;
  }
  function snapshot() {
    return state.arrived ? null : { v: 1, mode, from: from.id, to: to.id, ticks: clock };
  }
  if (restore !== null) {
    const invalid = { error: $t('Uçuş kaydı geçersiz.') };
    if (restore.v !== 1 || restore.mode !== mode || restore.from !== from.id || restore.to !== to.id ||
        !Number.isFinite(restore.ticks) || restore.ticks < 0 || restore.ticks > 86400 * HZ) return invalid;
    advance(restore.ticks);
    if (state.arrived) return invalid;
  }
  return state;
}
