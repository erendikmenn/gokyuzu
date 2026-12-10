// NF-5A 2000 (2 × J85-CAN-15) sound profile: the F-16 fighter recordings, twin engine, pitched up for the small
// turbojets (higher shaft speed, the J85's characteristic scream), less afterburner rumble.
import { airframeLayers, COMMON_SHOTS } from './common.js';
import { f16Vms } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './f16.js';

const J85_PITCH = 1.18;
const pitched = (layers) => layers.map((l) => (l.rate ? { ...l, rate: (s, e) => l.rate(s, e) * (l.id.startsWith('whine') || l.id.startsWith('roar') ? J85_PITCH : 1) } : l));

export default {
  id: 'nf5', category: 'fighter', engines: 2, idleN1: 0.25, idleRef: WHINE_REFS[0],
  emitters: {
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [-0.42, 0.05, 6.3], ref: 26, intPan: -0.12, aftDb: 9 },
    eng2: { nodes: ['nozzle_2', 'engine_2'], offset: [0.42, 0.05, 6.3], ref: 26, intPan: 0.12, aftDb: 9 },
    air: { offset: [0, 0, 0], ref: 22 },
  },
  interior: { lp: 1700, q: 0.5, engineDb: 1, canopyOpenDb: 9 },
  exteriorDb: 1,
  layers: [
    ...pitched(fighterEngineLayers('f16', { abDb: 3, whineDb: 1, rumbleIntDb: -12, ecsDb: -14 })),
    ...airframeLayers({ cockpitWind: 'wind_canopy', windIntDb: -9, windLp: 2600, windLpSlope: 30, flapMotor: 'flap_fighter',
      flapMotorDb: -22, canopy: true, transonicBuffet: 0.45, gBuffet: 0.5, gearMotorDb: -14, rollDb: -11, gearDragDb: -10 }),
  ],
  shots: { ...COMMON_SHOTS, abLightoff: 'f16/ab_lightoff', abOut: 'f16/ab_out' },
  // NF-5 2000 avionics upgrade: the F-16's voice-message set stands in (fuel thresholds for 1.7 t of internal fuel)
  alerts: { style: 'betty', chime: null, apDisconnect: null, counter: { low: 'f16/v_counter', empty: 'f16/v_chaffflare', bingo: 2 }, systems: [() => f16Vms('f16', { bingoKg: 400, fuelLowKg: 180 })] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true, gearSeconds: 4 },
};
