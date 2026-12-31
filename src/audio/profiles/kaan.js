// KAAN (2 × F110-GE-129 in the prototypes and the first blocks) sound profile: the F-16's engine twice, so the F-16's fan
// and core tones, behind S-shaped inlet ducts that keep part of them from the front; the two jets of its own merge into one
// wide, deeper plume. Cockpit equipment is not documented: the F-22's stands in.
import { airframeLayers, BOOM_SHOTS, FIGHTER_SHOTS } from './common.js';
import { f22Icaws } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './fighter.js';

export default {
  id: 'kaan', category: 'fighter', engines: 2, idleN1: 0.25, idleRef: WHINE_REFS[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [-0.75, 0.2, 8.3], ref: 42, intPan: -0.15, aftDb: 3 },
    eng2: { nodes: ['nozzle_2', 'engine_2'], offset: [0.75, 0.2, 8.3], ref: 42, intPan: 0.15, aftDb: 3 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1350, q: 0.5, engineDb: -1, canopyOpenDb: 12 },
  exteriorDb: 1,
  layers: [
    ...fighterEngineLayers('kaan', { intDb: -3, fanIdle: 0.463, whineMilDb: 2, whine: 'f16', inlet: { front: 0.6, side: 0.55, rear: 0.45 }, cabin: 'f22', ecsRate: 1.07, abDb: 6.5,
      whineDb: -1, whineIntDb: -11, rumbleIntDb: -13, abIntDb: -12, ecsDb: -14 }),
    ...airframeLayers({ windExtDb: -12, cockpitWind: 'wind_canopy', windIntDb: -15, windLp: 1450, windLpSlope: 10, flapMotor: 'flap_fighter',
      flapMotorDb: -22, gearMotorRate: 1.05, refuel: true, canopy: { rate: 0.78, intDb: -17 }, transonicBuffet: 0.35, gBuffet: 0.4, gearMotorDb: -14, rollDb: -11, gearDragDb: -4 }),
  ],
  shots: { ...FIGHTER_SHOTS, ...BOOM_SHOTS, abLightoff: 'kaan/ab_lightoff', abOut: 'kaan/ab_out' },
  alerts: { style: 'icaws', chime: 'f22/caution', apDisconnect: null, systems: [() => f22Icaws('f22')] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, panel: false, gate: 0.9, gearSteps: { open: 0.15, lock: 0.85, bay: 0.87, shut: true } },
};
