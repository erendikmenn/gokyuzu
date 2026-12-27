import spec from '../../aircraft/a350/spec.js';
import { createFixedWingModel } from '../../flight/fixedwing.js';
import { DEG, wrap360 } from '../../flight/fixedwing-util.js';
import { validPoint } from '../world-airports/geo.js';
import { createArrival } from './arrival.js';
import { createDeparture, CRUISE_M, INBOUND_M } from './departure.js';
import { greatCircle, localFrame } from './geo.js';
import { SPEED_MPS } from './journey.js';
import { createTrial } from './runway-trial.js';
import { chooseStrip } from './runway.js';

const HZ = 60, MAX_RUNWAY_TICKS = 120 * HZ;
const FINAL_M = 3100; // 1800 m to threshold plus estimated rollout

function runway(strip, final) {
  const frame = localFrame(strip.origin);
  const flight = createFixedWingModel(spec, { contacts: spec.contacts });
  const trial = createTrial(strip, flight, spec.contacts, final);
  const input = { throttle: 1, brake: 0, pitch: 0, yaw: 0, roll: 0 };
  let ticks = 0;

  function point() {
    const p = frame.toGlobal(flight.position);
    return { lat: p.lat, lon: p.lon, altitudeM: flight.position.y, headingDeg: flight.heading,
      speedMps: flight.groundSpeed, pitchRad: flight.pitch * DEG, bankRad: -flight.roll * DEG,
      flap: flight.flaps, gear: flight.gear };
  }
  function advance(until) {
    let metres = 0;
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

export function createContinuous(fields, mode = 'full', restore = null) {
  const [from, to] = fields ?? [];
  if (!validPoint(from) || !validPoint(to) || (from.id && from.id === to.id) ||
      !['full', 'arrival'].includes(mode)) return { error: 'Geçerli iki farklı meydan ve uçuş modu seçin.' };
  const landing = chooseStrip(to, spec);
  if (!landing.strip) return { error: 'Varış pisti uygun değil. ' + landing.reason };
  const destination = landing.strip;
  const departure = mode === 'full' ? chooseStrip(from, spec) : null;
  if (departure && !departure.strip) return { error: 'Kalkış pisti uygun değil. ' + departure.reason };
  const reverse = greatCircle(destination.origin, departure?.strip.origin ?? from);
  if (reverse.distanceM < (departure ? 50000 : 1)) return { error: 'Bu uçuş için meydanlar birbirine çok yakın.' };

  const state = { phase: '', point: null, arrived: false, result: '', touchdown: null,
    strip: null, physical: null, distanceM: reverse.distanceM + FINAL_M, remainingM: 0, step, snapshot };
  let clock = 0, start = 0, flown = 0, along = 0;
  let local, climb, arrival, scale = 1;

  function beginRunway(final) {
    state.phase = final ? 'final' : 'takeoff';
    state.strip = final ? destination : departure.strip;
    local = runway(state.strip, final);
    state.physical = local.flight;
    state.point = local.point();
  }
  function finish(result) {
    state.arrived = true;
    state.result = result;
    state.phase = result === 'İniş tamamlandı' ? 'complete' : 'failed';
    if (state.phase === 'complete') state.remainingM = 0;
  }
  if (departure) beginRunway(false);
  else {
    const p = reverse.at(Math.min(reverse.distanceM, INBOUND_M));
    arrival = createArrival({ ...p, headingDeg: wrap360(p.headingDeg + 180),
      altitudeM: CRUISE_M, speedMps: SPEED_MPS }, destination);
    if (!arrival) return { error: 'Bu pist için yaklaşma rotası oluşturulamadı.' };
    state.distanceM = arrival.distanceM + FINAL_M;
    state.phase = 'descent';
    state.strip = destination;
    state.point = arrival.sample(0);
  }
  state.remainingM = state.distanceM;

  function runPhysical() {
    const final = state.phase === 'final';
    const moved = local.advance(clock - start);
    flown += moved;
    state.remainingM = Math.max(0, state.remainingM - moved);
    state.point = local.point();
    state.touchdown = local.trial.touchdown;
    const result = local.trial.result;
    if (!result && local.ticks < MAX_RUNWAY_TICKS) return false;
    if (final || result !== 'Kalkış tamamlandı') {
      finish(result || 'Pist denemesi zaman aşımına uğradı.');
      return false;
    }
    start += local.ticks;
    climb = createDeparture(state.point, local.flight.verticalSpeed, destination.origin);
    arrival = createArrival(climb.cruise(climb.cruiseM), destination);
    if (!arrival) {
      finish('Yaklaşma rotası oluşturulamadı.');
      return false;
    }
    // The exact turn and descent lengths become known only after liftoff.
    scale = (state.remainingM - FINAL_M) / (climb.climbM + climb.cruiseM + arrival.distanceM);
    state.phase = 'climb';
    state.physical = local = null;
    return true;
  }

  function runRoute() {
    const rising = state.phase === 'climb', level = state.phase === 'cruise';
    const duration = rising ? climb.durationS : level ? climb.cruiseM / SPEED_MPS : arrival.durationS;
    const end = start + duration * HZ;
    const t = clock >= end ? duration : (clock - start) / HZ;
    const p = rising ? climb.sample(t) : level ? climb.cruise(t * SPEED_MPS) : arrival.sample(t);
    state.point = p;
    state.strip = rising ? departure.strip : level ? null : destination;
    flown += p.alongM - along;
    state.remainingM -= (p.alongM - along) * scale;
    along = p.alongM;
    if (clock < end) return false;
    start = end;
    along = 0;
    if (rising) state.phase = 'cruise';
    else if (level) state.phase = 'descent';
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
    const invalid = { error: 'Uçuş kaydı geçersiz.' };
    if (restore.v !== 1 || restore.mode !== mode || restore.from !== from.id || restore.to !== to.id ||
        !Number.isFinite(restore.ticks) || restore.ticks < 0 || restore.ticks > 86400 * HZ) return invalid;
    advance(restore.ticks);
    if (state.arrived) return invalid;
  }
  return state;
}
