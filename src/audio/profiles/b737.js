// Boeing 737-800 (2 × CFM56-7B26) sound profile: the classic buzz-saw on takeoff, stick shaker, clacker, horns.
import { airframeLayers, COMMON_SHOTS, GEAR_SHOTS } from './common.js';
import { boeing737, egpws } from '../alertlogic.js';
import { narrowbodyEngineLayers } from './a320neo.js';
import { db } from '../util.js';

export default {
  id: 'b737', category: 'airliner', engines: 2, idleN1: 0.2, idleRef: 0.22,
  emitters: {
    eng1: { nodes: ['engine_1'], offset: [-4.9, -1.5, -2.0], ref: 60, intPan: -0.35, aftDb: 10 },
    eng2: { nodes: ['engine_2'], offset: [4.9, -1.5, -2.0], ref: 60, intPan: 0.35, aftDb: 10 },
    apu: { offset: [0, 1.0, 18.0], ref: 40 },
    air: { offset: [0, 0, 0], ref: 50 },
  },
  interior: { lp: 750, q: 0.5, engineDb: 1 },
  exteriorDb: -2.5,
  layers: [
    ...narrowbodyEngineLayers('b737', { intDb: -15, fanDb: -1, cabinDb: 7, buzzDb: -2 }),
    ...airframeLayers({ cockpitWind: 'wind_deck', windIntDb: -19, windLp: 1000, windLpSlope: 20, flapMotor: 'flap_boeing',
      flapMotorDb: -12, flapMotorExtDb: -7, avionicsDb: -14, transonicBuffet: 0.3, airframeNoise: 1, gearMotorRate: 0.82, brakeMoanDb: -13, gearMotorDb: -13, rollDb: -12,
      gearDragDb: -4, buffetDb: -3 }),
    { id: 'trim_wheel', file: 'b737/trim_wheel', onDemand: true, int: db(-5), intPath: 'direct', gain: (s) => (s.dead ? 0 : s.trimMoving || 0), tau: 0.03 },
  ],
  shots: { ...COMMON_SHOTS, ...GEAR_SHOTS, gearLockUp: 'common/wheel_stow', gearLockDown: 'b737/leg_locks', brakeLever: 'b737/brake_lever' },
  // Boeing aural warning module (horns, clacker, stick shaker, altitude alert) + Honeywell MK V EGPWS incl. mode 6
  // (FCOM typical callouts, APPROACHING MINIMUMS / MINIMUMS at DH 200 ft, BANK ANGLE); A/P disconnect wailer
  alerts: {
    style: 'boeing', chime: null, apDisconnect: 'b737/wailer', apDisconnectLoop: 'b737/wailer',
    systems: [() => boeing737('b737'), () => egpws('b737', { mode6: true, tad: 'v_terrain_pullup',
      callouts: [[2500, 'v_2500'], [1000, 'v_1000'], [500, 'v_500'], [100, 'v_100'], [50, 'v_50'], [40, 'v_40'], [30, 'v_30'],
        [20, 'v_20'], [10, 'v_10']] })],
  },
  mech: { gearClunkInt: 0.45, flapLever: true, reverser: true, spoilers: true, canopy: false, gearSteps: { open: 0.18, lock: 0.92, stow: 0.24 }, trimWheel: true },
};
