// F-16C Block 50 (F110-GE-129) sound profile.
import { airframeLayers, BOOM_SHOTS, FIGHTER_SHOTS } from './common.js';
import { f16Vms } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './fighter.js';

export default {
  id: 'f16', category: 'fighter', engines: 1, idleN1: 0.25, idleRef: WHINE_REFS[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [0, 0.3, 6.8], ref: 42, intPan: 0, aftDb: 3 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1500, q: 0.5, engineDb: 0, canopyOpenDb: 12 },
  exteriorDb: 3,
  layers: [
    ...fighterEngineLayers('f16', { intDb: -5, fanIdle: 0.463, idleDb: -5, whineMilDb: -14, whineIdleDb: -5, coreIdleDb: -21, roarIdleDb: -14, rumbleIntDb: -12, abIntDb: -13, ecsDb: -20, cabinDb: 0 }),
    ...airframeLayers({ windExtDb: -12, cockpitWind: 'wind_canopy', windIntDb: -24, windLp: 1100, windLpSlope: 6, flapMotor: 'flap_fighter',
      flapMotorDb: -22, gearMotorRate: 1.12, refuel: true, canopy: true, transonicBuffet: 0.4, gBuffet: 0.45, gearMotorDb: -14, rollDb: -11, gearDragDb: -4 }),
  ],
  shots: { ...FIGHTER_SHOTS, ...BOOM_SHOTS, abLightoff: 'f16/ab_lightoff', abOut: 'f16/ab_out' },
  // voice message system (WARNING, CAUTION, ALTITUDE, BINGO, PULLUP) + LG warning horn + low-speed warning tone
  alerts: { style: 'betty', chime: null, apDisconnect: null, lock: 'f16/v_lock', systems: [() => f16Vms('f16')] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, gate: 0.9, gearSteps: { open: 0.2, lock: 0.85 } },
};
