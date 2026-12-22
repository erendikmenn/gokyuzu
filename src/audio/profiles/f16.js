// F-16C Block 50 (F110-GE-129) sound profile.
import { airframeLayers, COMMON_SHOTS } from './common.js';
import { f16Vms } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './fighter.js';

export default {
  id: 'f16', category: 'fighter', engines: 1, idleN1: 0.25, idleRef: WHINE_REFS[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [0, 0.3, 6.8], ref: 30, intPan: 0, aftDb: 9 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1500, q: 0.5, engineDb: 0, canopyOpenDb: 9 },
  exteriorDb: 3,
  layers: [
    ...fighterEngineLayers('f16'),
    ...airframeLayers({ cockpitWind: 'wind_canopy', windIntDb: -10, windLp: 2500, windLpSlope: 30, flapMotor: 'flap_fighter',
      flapMotorDb: -22, canopy: true, transonicBuffet: 0.4, gBuffet: 0.45, gearMotorDb: -14, rollDb: -11, gearDragDb: -10 }),
  ],
  shots: { ...COMMON_SHOTS, abLightoff: 'f16/ab_lightoff', abOut: 'f16/ab_out' },
  // voice message system (WARNING, CAUTION, ALTITUDE, BINGO, PULLUP) + LG warning horn + low-speed warning tone
  alerts: { style: 'betty', chime: null, apDisconnect: null, counter: { low: 'f16/v_counter', empty: 'f16/v_chaffflare', bingo: 2 }, systems: [() => f16Vms('f16')] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true },
};
