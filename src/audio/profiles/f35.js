// F-35A (F135-PW-100) sound profile: one very large engine. The deepest jet of the set with the strongest crackle (skewness
// of dp/dt up to 11 at 38 m in the ground run-ups: Gee et al. 2016), a low fan hidden behind the split S-shaped inlets.
import { airframeLayers, BOOM_SHOTS, FIGHTER_SHOTS } from './common.js';
import { f16Vms } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './fighter.js';

export default {
  id: 'f35', category: 'fighter', engines: 1, idleN1: 0.25, idleRef: WHINE_REFS[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [0, 0.2, 6.6], ref: 42, intPan: 0, aftDb: 3 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1250, q: 0.5, engineDb: 1, canopyOpenDb: 10 },
  exteriorDb: 3.5,
  layers: [
    ...fighterEngineLayers('f35', { intDb: -1, fanIdle: 0.42, idleDb: -4, cabinDb: -8, whineIdleDb: -19, whineMilDb: 2, coreIdleDb: -8, roarIdleDb: -5, abeamDb: 3, inlet: { front: 0.6, side: 0.55, rear: 0.5 }, cabin: 'f22', ecsRate: 0.93, abDb: 7, milDb: -0.5,
      whineDb: -1, whineIntDb: -11, rumbleIntDb: -28, abIntDb: -12, ecsDb: -8 }),
    ...airframeLayers({ windExtDb: -12, cockpitWind: 'wind_canopy', windIntDb: -18, windLp: 4200, windLpSlope: 23, flapMotor: 'flap_fighter',
      flapMotorDb: -21, gearMotorRate: 1, refuel: true, canopy: { rate: 0.66, intDb: -17 }, transonicBuffet: 0.4, gBuffet: 0.45, gearMotorDb: -14, rollDb: -11, gearDragDb: -4 }),
  ],
  shots: { ...FIGHTER_SHOTS, ...BOOM_SHOTS, abLightoff: 'f35/ab_lightoff', abOut: 'f35/ab_out' },
  // tones where the F-16 says WARNING and CAUTION; its other words are not published, the F-16's stand in. recovery (kg): 2,000 lb,
  // burn (kg a nautical mile): estimated; the caution at the tenth of the tanks where the display says YAKIT AZ
  alerts: { style: 'betty', chime: null, apDisconnect: null, systems: [() => f16Vms('f16', { recovery: 907, burn: 6.8, fuelLowKg: 828, tones: { warning: 'f35/warning', caution: 'f22/caution' }, words: { v_pullup: 'f35/v_pullup' } })] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, panel: false, gate: 0.9, gearSteps: { open: 0.17, lock: 0.93, bay: 0.9, shut: true } },
};
