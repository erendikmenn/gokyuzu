// F-4E 2020 (2 × J79-GE-17) sound profile: two single-shaft turbojets of 17 stages, 5,000 rpm at idle and 7,685 at full
// power, so the compressor barely changes its note while the hard, bypass-free jet takes over. Between idle and approach
// power the gap between the primary and secondary nozzle sings: the J79's howl, fainter here than on the F-104.
import { airframeLayers, BOOM_SHOTS, FIGHTER_SHOTS } from './common.js';
import { f16Vms, f4Aoa } from '../alertlogic.js';
import { fighterEngineLayers } from './fighter.js';
import { db, sstep } from '../util.js';

const SHAFT = [0.65, 0.82, 1.0];

export default {
  id: 'f4', category: 'fighter', engines: 2, idleN1: 0.65, idleRef: SHAFT[0],
  emitters: {
    // (offsets until the model brings its nozzle nodes)
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [-0.72, -0.25, 4.6], ref: 42, intPan: -0.14, aftDb: 8 },
    eng2: { nodes: ['nozzle_2', 'engine_2'], offset: [0.72, -0.25, 4.6], ref: 42, intPan: 0.14, aftDb: 8 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1500, q: 0.5, engineDb: 1, canopyOpenDb: 11 },
  exteriorDb: 1.5,
  layers: [
    ...fighterEngineLayers('f4', { abeamDb: 2.5, refs: SHAFT, howl: -12, whineMilDb: -3, abDb: 6, whineIntDb: -10, rumbleIntDb: -12, abIntDb: -12, ecsDb: -14, ecsRate: 0.86 }),
    ...airframeLayers({ cockpitWind: 'wind_canopy', windIntDb: -11, windLp: 1480, windLpSlope: 10, flapMotor: 'flap_fighter',
      flapMotorDb: -22, gearMotorRate: 0.94, refuel: true, canopy: { file: 'canopy_air', extDb: -12, intDb: -17 }, transonicBuffet: 0.5, gBuffet: 0.6, gearMotorDb: -14, rollDb: -10, gearDragDb: -4 }),
    { id: 'chute_flutter', file: 'f4/chute_flutter', onDemand: true, emitter: 'air', ext: db(-6), int: db(-17), intPath: 'direct',
      gain: (s) => (s.dead ? 0 : (s.chute || 0) * sstep(6, 60, s.gs)), rate: (s) => 0.8 + 0.3 * sstep(10, 80, s.gs), tau: 0.15 },
  ],
  shots: { ...FIGHTER_SHOTS, ...BOOM_SHOTS, slats: 'common/slats', chute: 'f4/chute', chuteDrop: 'f4/chute_drop', abLightoff: 'f4/ab_lightoff', abOut: 'f4/ab_out' },
  // the angle-of-attack tone and the pedal shaker are the aircraft's own. The 2020's voice messages are not documented:
  // the F-16's set stands in, as on the NF-5 (fuel thresholds are the NF-5's shares of the 5,469 kg of internal fuel)
  alerts: { style: 'betty', chime: null, apDisconnect: null, counter: { low: 'f16/v_counter', empty: 'f16/v_chaffflare', bingo: 2 },
    systems: [() => f16Vms('f16', { bingoKg: 1290, fuelLowKg: 580, approachTone: false }), () => f4Aoa('f4')] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, gate: 0.9, gearSteps: { open: 0.22, lock: 0.92 }, slats: { open: 4.6, close: 3.6, time: 1.5, lead: 0.24 }, chute: { fastest: 103, slowest: 14 } },
};
