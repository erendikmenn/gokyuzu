// F-22A Raptor (2 × F119-PW-100) sound profile: deeper, heavier, twin engine.
import { airframeLayers, BOOM_SHOTS, FIGHTER_SHOTS } from './common.js';
import { f22Icaws } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './fighter.js';

export default {
  id: 'f22', category: 'fighter', engines: 2, idleN1: 0.25, idleRef: WHINE_REFS[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [-0.65, 0.3, 7.6], ref: 42, intPan: -0.15, aftDb: 0 },
    eng2: { nodes: ['nozzle_2', 'engine_2'], offset: [0.65, 0.3, 7.6], ref: 42, intPan: 0.15, aftDb: 0 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1300, q: 0.5, engineDb: -2, canopyOpenDb: 12 },
  exteriorDb: 1,
  layers: [
    ...fighterEngineLayers('f22', { intDb: -1.5, cabin: 'f22', fanIdle: 0.4, idleDb: -5, cabinDb: -10, whineIdleDb: -20, coreIdleDb: -9, roarIdleDb: -5, n2Idle: 0.6, abDb: 6.5, whineDb: -4, rumbleIntDb: -14, abIntDb: -12, ecsDb: -17 }),
    ...airframeLayers({ windExtDb: -12, cockpitWind: 'wind_canopy', windIntDb: -14.5, windLp: 1260, windLpSlope: 7, flapMotor: 'flap_fighter',
      flapMotorDb: -22, gearMotorRate: 1.05, refuel: true, canopy: { rate: 0.72, intDb: -17 }, transonicBuffet: 0.3, gBuffet: 0.4, gearMotorDb: -14, rollDb: -11, gearDragDb: -4 }),
  ],
  shots: { ...FIGHTER_SHOTS, ...BOOM_SHOTS, abLightoff: 'f22/ab_lightoff', abOut: 'f22/ab_out' },
  // ICAWS: caution tone, warning tone + voice, PULL UP (no public word list: see tools/audio/research/alerts.md)
  alerts: { style: 'icaws', chime: 'f22/caution', apDisconnect: null, systems: [() => f22Icaws('f22')] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, panel: false, gate: 0.9, gearSteps: { open: 0.22, lock: 0.85 } },
};
