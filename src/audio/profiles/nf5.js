// NF-5A 2000 (2 × J85-CAN-15) sound profile: two small turbojets at 16,500 rpm. One shaft each, so the whole compressor
// screams together, 4 kHz at idle and past 8 kHz at full power, over a thin, high jet with little rumble.
import { airframeLayers, FIGHTER_SHOTS } from './common.js';
import { f16Vms } from '../alertlogic.js';
import { fighterEngineLayers } from './fighter.js';

const SHAFT = [0.50, 0.75, 1.0];   // idle ≈ half of the rated speed

export default {
  id: 'nf5', category: 'fighter', engines: 2, idleN1: 0.25, idleRef: SHAFT[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [-0.42, 0.05, 6.3], ref: 34, intPan: -0.12, aftDb: 9 },
    eng2: { nodes: ['nozzle_2', 'engine_2'], offset: [0.42, 0.05, 6.3], ref: 34, intPan: 0.12, aftDb: 9 },
    air: { offset: [0, 0, 0], ref: 22 },
  },
  interior: { lp: 1700, q: 0.5, engineDb: 1, canopyOpenDb: 9 },
  exteriorDb: 1,
  layers: [
    ...fighterEngineLayers('nf5', { abeamDb: 1.5, refs: SHAFT, abDb: 4.5, whineDb: 1, whineMilDb: -4, whineIntDb: -9, rumbleIntDb: -13, abIntDb: -11, ecsDb: -14, ecsRate: 1.1 }),
    ...airframeLayers({ cockpitWind: 'wind_canopy', windIntDb: -11, windLp: 1700, windLpSlope: 13, flapMotor: 'flap_fighter',
      flapMotorDb: -22, gearMotorRate: 1.22, canopy: { file: 'canopy_damper', extDb: -20, intDb: -22 }, transonicBuffet: 0.45, gBuffet: 0.5, gearMotorDb: -14, rollDb: -11, gearDragDb: -4 }),
  ],
  shots: { ...FIGHTER_SHOTS, canopyUnlock: 'common/canopy_handle', canopyLock: 'common/canopy_handle', abLightoff: 'nf5/ab_lightoff', abOut: 'nf5/ab_out' },
  // NF-5 2000 avionics upgrade: the F-16's voice-message set stands in (fuel thresholds for 1.7 t of internal fuel)
  alerts: { style: 'betty', chime: null, apDisconnect: null, counter: { low: 'f16/v_counter', empty: 'f16/v_chaffflare', bingo: 2 }, systems: [() => f16Vms('f16', { bingoKg: 400, fuelLowKg: 180 })] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, gate: 0.9, gearSteps: { open: 0.2, lock: 0.85, bay: 0.8, shut: true } },
};
