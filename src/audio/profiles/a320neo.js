// Airbus A320neo (2 × CFM LEAP-1A) sound profile.
import { clamp, db, linDb, sstep, xfade } from '../util.js';
import { airframeLayers, COMMON_SHOTS, GEAR_SHOTS } from './common.js';
import { egpws, fwcA320 } from '../alertlogic.js';

// What stands in the airstream while the gear travels (17 s down, 13 s up): first the open doors alone, then the legs as well;
// at the end the doors are shut again. The shares are the model's, the doors' part of the noise is an estimate.
const gearNoise = (g) => sstep(0.18, 0.85, g) + 0.3 * sstep(0, 0.18, g) * (1 - sstep(0.86, 1, g));

export const FAN_REFS = [0.25, 0.58, 0.92];
const JET_REFS = [0.25, 0.92];

export function airlinerEngineLayers(dir, o = {}) {
  const at = (d) => db(d + (o.intDb ?? 0));      // (the engines on the flight deck, all together)
  return [
    ...['lo', 'mid', 'hi'].map((n, i) => ({
      id: `fan_${n}`, file: `${dir}/fan_${n}`, emitter: 'eng', perEngine: true, dir: { front: 1, side: 0.7, rear: 0.45 },
      ext: db(o.fanDb ?? 0), int: at(o.fanIntDb ?? -20),
      gain: (s, e) => e.on * xfade(e.n1s, FAN_REFS, i) * linDb(e.pow, 0, 1, -8, 0),
      rate: (s, e) => clamp(e.n1s / FAN_REFS[i], 0.3, 1.7),
    })),
    { id: 'buzzsaw', file: `${dir}/buzzsaw`, emitter: 'eng', perEngine: true, dir: { front: 1, side: 0.4, rear: 0.1 },
      ext: db(o.buzzDb ?? -3), int: at(o.buzzIntDb ?? -25),
      gain: (s, e) => e.on * sstep(...(o.buzzFrom ?? [0.8, 0.93]), e.n1s), rate: (s, e) => e.n1s / 0.95 },
    { id: 'jet_lo', file: `${dir}/jet_lo`, emitter: 'eng', perEngine: true, dir: 'rear', ahead: true, ext: 1, int: at(o.jetIntDb ?? -17),
      gain: (s, e) => e.on * e.lit * xfade(e.n1s, JET_REFS, 0) * linDb(e.pow, 0, 0.8, -16, -5),
      rate: (s, e) => 0.92 + 0.14 * e.pow, lp: (s, e) => 2200 + 9000 * e.pow },
    { id: 'jet_hi', file: `${dir}/jet_hi`, emitter: 'eng', perEngine: true, dir: 'rear', ahead: true, ext: 1, int: at(o.jetIntDb ?? -17),
      gain: (s, e) => e.on * e.lit * xfade(e.n1s, JET_REFS, 1) * linDb(e.pow, 0.2, 1, -10, 0),
      rate: (s, e) => 0.9 + 0.12 * e.pow },
    { id: 'cabin', file: `${dir}/cabin`, emitter: 'eng', perEngine: true, ext: 0, int: at(o.cabinDb ?? -3), intPath: 'direct',
      gain: (s, e) => e.on * (0.25 + 0.75 * e.lit) * linDb(e.pow, 0, 1, -5, 0), rate: (s, e) => clamp(e.n1s / 0.88, 0.2, 1.3) },
    { id: 'reverse', file: `${dir}/reverse`, emitter: 'eng', perEngine: true, dir: { front: 1, side: 0.9, rear: 0.6 },
      ext: db(o.revDb ?? 0), int: at(-15),
      gain: (s, e) => e.on * e.lit * e.rev * (0.3 + 0.7 * sstep(0.1, 0.7, e.pow)), rate: (s, e) => 0.92 + 0.12 * e.pow },
    { id: 'apu', file: `${dir}/apu`, emitter: 'apu', dir: { front: 0.6, side: 1, rear: 1 }, ext: db(o.apuDb ?? -10), int: at(-34),
      gain: (s) => (s.dead ? 0 : s.onGround * (1 - sstep(8, 20, s.gs)) * (1 - 0.7 * sstep(0.3, 0.6, s.pow))), tau: 1.5 },
  ];
}

// The idle recording is audible up to 58% N1. A 1.7x cap pins it at 42.5%
// and splits one fan into two pitches while the mid recording keeps rising.
export function narrowbodyEngineLayers(dir, options) {
  const layers = airlinerEngineLayers(dir, options);
  const low = layers.find(layer => layer.id === 'fan_lo');
  low.rate = (s, e) => clamp(e.n1s / FAN_REFS[0], 0.3, FAN_REFS[1] / FAN_REFS[0]);
  return layers;
}

export default {
  id: 'a320neo', category: 'airliner', engines: 2, idleN1: 0.2, idleRef: 0.22,
  emitters: {
    eng1: { nodes: ['engine_1'], offset: [-5.75, -1.6, -1.5], ref: 60, intPan: -0.35, aftDb: 10 },
    eng2: { nodes: ['engine_2'], offset: [5.75, -1.6, -1.5], ref: 60, intPan: 0.35, aftDb: 10 },
    apu: { offset: [0, 1.2, 18.5], ref: 40 },
    air: { offset: [0, 0, 0], ref: 50 },
  },
  interior: { lp: 700, q: 0.5, engineDb: 0 },
  exteriorDb: -2.5,
  layers: [
    // LEAP-1A: 18 broad composite blades, a quiet, wide rush; the buzz-saw only close to take-off thrust
    ...narrowbodyEngineLayers('a320neo', { intDb: -10, fanDb: 0.5, cabinDb: 2, buzzDb: -7, buzzFrom: [0.88, 0.99] }),
    ...airframeLayers({ cockpitWind: 'wind_deck', windIntDb: -12, windLp: 1100, windLpSlope: 22, flapMotor: 'flap_airbus',
      flapMotorDb: -13, flapMotorExtDb: -8, avionicsDb: -15, transonicBuffet: 0.25, airframeNoise: 1, gearMotorRate: 0.82, brakeMoanDb: -13, gearMotorDb: -16, rollDb: -13,
      gearDragDb: -3, buffetDb: -4, gearNoise }),
    // the power transfer unit under the cabin floor: the 'barking dog'
    { id: 'ptu', file: 'common/ptu', onDemand: true, emitter: 'air', dir: 'omni', ext: db(-9), int: db(-16), intPath: 'direct', gain: (s) => (s.dead ? 0 : s.ptu || 0), tau: 0.03 },
  ],
  shots: { ...COMMON_SHOTS, ...GEAR_SHOTS, gearLockUp: 'common/wheel_stow', thrustNotch: 'a320neo/thrust_notch' },
  // FWC (callouts, RETARD, chimes, C-chord, STALL, SPEED SPEED SPEED) + Honeywell EGPWS modes 1-5; cavalry charge on
  // A/P disconnect (once with the pushbutton click, looped until acknowledged when involuntary)
  alerts: {
    style: 'airbus', chime: 'a320neo/single_chime',
    apDisconnect: 'a320neo/cavalry', apDisconnectLoop: 'a320neo/cavalry_loop', apButton: 'a320neo/ap_button',
    systems: [() => fwcA320('a320neo'), () => egpws('a320neo', { tad: 'v_terrainahead_pullup' })],
  },
  gpwsLandIdx: 4,                 // EGPWS landing flaps: CONF 3 or FULL
  // stow: the wheels strike 0.85 s into their sound, which so starts 0.85 s before the legs stop at 0.18 (of 13 s)
  mech: { gearClunkInt: 0.45, flapLever: true, reverser: true, spoilers: true, canopy: false, gearSteps: { open: 0.18, lock: 0.85, stow: 0.245, shut: true }, ptu: true,
    notches: [[0, 0.02], [0.86, 0.9], [0.9, 0.95], [0.95, 1]] },
};
