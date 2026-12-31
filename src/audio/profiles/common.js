// Shared layer / alert builders used by the per-aircraft sound profiles.
//
// A profile (default export of profiles/<id>.js) is plain data + small functions of the derived state `s`
// (see src/audio/index.js → deriveState) and, for engine layers, of the engine state `e`:
//   s: { cockpit, t, dt, eng[], n1, pow, ab, rev, thr, tas, ias, mach, qn, gs, vs, agl, g, onGround, gear, flaps,
//        flapsIndex, flapsCount, spoilers, speedbrake, brakes, canopy, gearMoving, flapMoving, canopyMoving,
//        rotor, collective, torque, stalled, dead, w: {stall, overspeed, gear, bank, sinkRate, pullUp}, fuelFrac,
//        + alert inputs: ft, kt, fpm, altFt, roll, aoa, gearHandle, apMode, apAlt, fcuValid, athr, fuelKg, gsDots… }
//   e: { n1, n1s (sound scale), pow, ab, rev, on (turning), lit (burning), i }
// Layer: { id, file, emitter, perEngine, dir: 'front'|'rear'|'omni'|{front,side,rear}, ext, int, intPath:
//          'eng'|'direct', abeam(s,e)? (extra gain towards 90°), ahead? (jet noise: louder ahead of a moving aircraft), gain(s,e), rate(s,e)?, lp(s,e)?, lpQ?, tau? }
//   ext / int: send levels (number or function(s,e)); gain: state level (linear); files are loudness-normalised.
import { band, clamp, db, lin, sstep } from '../util.js';

/** Cockpit airflow level: boundary-layer noise ∝ q, transonic buffet bump, quieter once supersonic. */
export function cockpitWind(s) {
  const q = Math.min(2.2, Math.pow(s.ias / 150, 1.5));
  const trans = 1 + 0.6 * band(s.mach, 0.85, 0.94, 1.0, 1.08);
  const sup = 1 - 0.45 * sstep(1.02, 1.3, s.mach);
  // at high angles of attack the flow leaves the canopy frame and the wing roots; with the canopy open the wind blows in
  const aoa = 1 + 0.8 * sstep(8, 22, s.aoa) * (1 - s.onGround), open = 0.5 * s.canopy * sstep(2, 25, s.tas);
  return s.dead ? 0 : q * trans * sup * aoa * (1 + 1.5 * s.canopy) + open;
}

export function airframeLayers(o = {}) {
  const gear = o.gearNoise ?? ((g) => g);             // share of the lowered gear's noise at a share of its travel
  const L = [
    { id: 'wind_ext', file: 'common/wind_ext', emitter: 'air', dir: 'omni', ext: db(o.windExtDb ?? -6), int: 0,
      // airframe noise: flaps/slats side edges and the extended gear add broadband roar on approach
      gain: (s) => (s.dead ? 0 : Math.min(2.5, Math.pow(s.tas / 140, 2))
        * (1 + (o.airframeNoise ?? 0.6) * (1.2 * s.flaps + 0.8 * gear(s.gear) * (1 - s.onGround)) + 0.6 * sstep(8, 22, s.aoa) * (1 - s.onGround))),
      rate: (s) => 0.75 + clamp(s.tas / 320) * 0.5, lp: (s) => 350 + s.tas * 45 },
    { id: 'wind_int', file: `common/${o.cockpitWind || 'wind_deck'}`, int: db(o.windIntDb ?? 0), intPath: 'direct',
      gain: cockpitWind, rate: (s) => 0.85 + clamp(s.ias / 400) * 0.35,
      lp: (s) => (o.windLp ?? 1400) + s.ias * (o.windLpSlope ?? 30) },
    { id: 'buffet', file: 'common/buffet', emitter: 'air', ext: db(-14), int: db(o.buffetDb ?? -2), intPath: 'direct',
      gain: (s) => (s.dead ? 0 : Math.max(s.w.stall ? 0.55 : 0, s.stalled ? 1 : 0,
        (o.transonicBuffet ?? 0.5) * band(s.mach, 0.86, 0.95, 1.0, 1.06),
        0.9 * (s.buffet || 0), (o.gBuffet ?? 0) * sstep(4.5, 8.5, s.g) * clamp(s.qn * 1.5, 0, 1),
        (s.cockpit ? 1.3 : 2) * (s.brakePanel ?? s.speedbrake) * clamp(s.qn * 1.3, 0, 1.2))) },
  ];
  if (o.gear !== false) {
    L.push(
      { id: 'gear_drag', file: 'common/gear_drag', emitter: 'air', dir: 'omni', ext: db(-3), int: db(o.gearDragDb ?? -12),
        // (legs and open bays; a speedbrake tears the flow in the same way)
        intPath: 'direct', gain: (s) => (s.dead ? 0 : Math.max(gear(s.gear) * clamp(s.qn * 2.4, 0, 1.4), (s.cockpit ? 0.7 : 1.1) * (s.brakePanel ?? s.speedbrake) * clamp(s.qn * 1.3, 0, 1.6)) * (1 - s.onGround)) },
      { id: 'gear_motor', file: 'common/gear_motor', onDemand: true, emitter: 'air', ext: db(-12), int: db(o.gearMotorDb ?? -10),
        intPath: 'direct', gain: (s) => s.dead ? 0 : s.gearMoving, rate: (s) => (o.gearMotorRate ?? 1) * (0.97 + 0.06 * s.gear), tau: 0.12 },
    );
  }
  if (o.gear !== false || o.wheels) {
    L.push(
      { id: 'roll', file: 'common/roll', onDemand: true, emitter: 'air', ext: db(-8), int: db(o.rollDb ?? -6), intPath: 'direct',
        gain: (s) => s.dead ? 0 : (s.rolling ?? s.onGround) * sstep(0.3, 6, s.gs) * lin(s.gs, 0, 80, 0.35, 1.2),
        rate: (s) => 0.55 + Math.min(1.3, s.gs / 70), lp: (s) => 500 + s.gs * 60 },
      { id: 'squeal', file: 'common/brake_squeal', onDemand: true, emitter: 'air', ext: db(-10), int: db(-18), intPath: 'direct',
        gain: (s) => s.dead ? 0 : (s.mainContact ?? s.onGround) * sstep(0.3, 0.7, s.brakes) * band(s.gs, 0.5, 2, 16, 28) },
      { id: 'brake_moan', file: 'common/brake_moan', onDemand: true, emitter: 'air', ext: db(-12), int: db(o.brakeMoanDb ?? -16), intPath: 'direct',
        gain: (s) => s.dead ? 0 : (s.mainContact ?? s.onGround) * sstep(0.05, 0.4, s.brakes) * band(s.gs, 0.3, 1.5, 7, 14),
        rate: (s) => 0.82 + 0.03 * Math.min(12, s.gs), tau: 0.15 },
    );
  }
  if (o.flapMotor) {
    L.push({ id: 'flap_motor', file: `common/${o.flapMotor}`, onDemand: true, emitter: 'air', ext: db(o.flapMotorExtDb ?? -10),
      int: db(o.flapMotorDb ?? -14), intPath: 'direct', gain: (s) => s.dead ? 0 : s.flapMoving,
      rate: (s) => 0.92 + 0.1 * s.flaps });
  }
  if (o.canopy) {
    // o.canopy: true = electric actuator, or { file, rate, extDb, intDb } for another drive
    const c = o.canopy === true ? {} : o.canopy;
    L.push({ id: 'canopy_motor', file: `common/${c.file ?? 'canopy_motor'}`, onDemand: true, emitter: 'air', ext: db(c.extDb ?? -10), int: db(c.intDb ?? -14), intPath: 'direct',
      gain: (s) => s.dead ? 0 : s.canopyMoving, rate: () => c.rate ?? 1, tau: 0.1 });
  }
  if (o.refuel) L.push({ id: 'refuel_flow', file: 'common/refuel_flow', onDemand: true, int: db(-15), intPath: 'direct', gain: (s) => (s.dead ? 0 : s.refuel || 0), tau: 0.2 });
  if (o.avionicsDb != null) {
    L.push({ id: 'avionics', file: 'common/avionics', int: db(o.avionicsDb), intPath: 'direct',
      gain: (s) => (s.dead ? 0 : 1) });
  }
  return L;
}

/** Default one-shot map (profiles may override entries). */
export const COMMON_SHOTS = {
  touchdownLight: 'common/touchdown_light', touchdownHeavy: 'common/touchdown_heavy', noseTouch: 'common/nose_touch',
  gearUnlock: 'common/gear_unlock', gearLockDown: 'common/gear_lock_down', gearLockUp: 'common/gear_lock_up',
  flapLever: 'common/flap_lever', speedbrake: 'common/speedbrake', spoiler: 'common/spoiler_deploy',
  reverser: 'common/reverser_unlock', canopyLock: 'common/canopy_lock', canopyUnlock: 'common/canopy_unlock',
  canopySeal: 'common/canopy_seal', click: 'common/click', clickSoft: 'common/click_soft', bump: 'common/bump',
  crash: 'common/crash', boom: 'common/sonic_boom', engineOut: 'common/engine_out', engineLight: 'common/engine_light', strut: 'common/strut',
};
/** … and those of an aircraft whose gear moves in steps (mech.gearSteps), of a fighter and of a boom receiver. */
export const GEAR_SHOTS = { gearLever: 'common/gear_lever', gearDoor: 'common/gear_door', gearDoorShut: 'common/gear_door_shut', gearLockDown: 'common/gear_locks' };
export const FIGHTER_SHOTS = { ...COMMON_SHOTS, ...GEAR_SHOTS, throttleGate: 'common/throttle_gate' };
export const BOOM_SHOTS = { refuelLatch: 'common/refuel_latch', refuelRelease: 'common/refuel_release' };

// ------------------------------------------------------------------------------------------------ alerts
// The aural alerts of each aircraft are emulations of its real warning systems: src/audio/alertlogic.js (profiles
// list them in alerts.systems). The A/P-disconnect sounds (A320 cavalry charge, 737 wailer) are GPL-2.0 FlightGear
// files: the cavalry charge is a re-synthesis from an Airbus waveform diagram (1660/830 Hz square waves), the
// wailer's origin is not stated (see assets/audio/CREDITS.txt).
