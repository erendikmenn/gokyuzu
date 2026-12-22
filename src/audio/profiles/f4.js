// F-4E 2020 (2 × J79-GE-17) sound profile from the game's fighter recordings: the F-22's deep roar and rumble under the
// F-16's compressor whine a minor third lower, plus the J79's howl, loudest between idle and approach power, and two
// burner loops against each other for the crackle. No sound of its own yet; levels are a judgement, not a measurement.
import { clamp, db, linDb } from '../util.js';
import { airframeLayers, COMMON_SHOTS } from './common.js';
import { f16Vms } from '../alertlogic.js';
import { fighterEngineLayers, WHINE_REFS } from './f16.js';

const J79_PITCH = 0.84;
const detune = (e) => 1 + 0.007 * e.i;   // the engines never turn exactly alike: a slow beat between them
const engine = [
  ...fighterEngineLayers('f16', { whineDb: -1, whineIntDb: -11 }).filter((l) => l.id.startsWith('whine'))
    .map((l) => ({ ...l, rate: (s, e) => l.rate(s, e) * J79_PITCH * detune(e) })),
  ...fighterEngineLayers('f22', { abDb: 5, roarIntDb: -11, rumbleIntDb: -9, ecsDb: -14 }).filter((l) => !l.id.startsWith('whine'))
    .map((l) => (l.id.startsWith('roar') ? { ...l, rate: (s, e) => l.rate(s, e) * 0.94 * detune(e) } : l)),
  // the howl: the F-22's 900 Hz idle tone, down at 560 Hz at idle, 700 on approach and 860 at MIL, forward as well as
  // aft; loudest from a third to two thirds of the way to MIL, then the roar takes over
  { id: 'howl', file: 'f22/whine_lo', emitter: 'eng', perEngine: true, dir: { front: 1, side: 0.8, rear: 0.7 }, ext: 1, int: db(-13),
    gain: (s, e) => e.on * linDb(e.pow, 0, 0.3, -7, -1) * linDb(e.pow, 0.65, 1, 0, -14) * (1 - 0.7 * e.ab),
    rate: (s, e) => (0.62 + 0.33 * clamp(e.pow)) * detune(e) },
  // the second burner loop, slower: the two drift against each other
  { id: 'crackle', file: 'f16/ab', emitter: 'eng', perEngine: true, dir: 'rear', ext: 1, int: db(-12),
    gain: (s, e) => (e.ab > 0.01 ? e.on * linDb(e.ab, 0, 1, -8, 2) : 0), rate: (s, e) => (0.72 + 0.05 * e.ab) * detune(e), tau: 0.12 },
];

export default {
  id: 'f4', category: 'fighter', engines: 2, idleN1: 0.65, idleRef: WHINE_REFS[0],
  emitters: {
    // (offsets until the model brings its nozzle nodes)
    eng1: { nodes: ['nozzle_1', 'engine_1'], offset: [-0.72, -0.25, 4.6], ref: 32, intPan: -0.14, aftDb: 10 },
    eng2: { nodes: ['nozzle_2', 'engine_2'], offset: [0.72, -0.25, 4.6], ref: 32, intPan: 0.14, aftDb: 10 },
    air: { offset: [0, 0, 0], ref: 25 },
  },
  interior: { lp: 1450, q: 0.5, engineDb: 0, canopyOpenDb: 9 },
  exteriorDb: 1,
  layers: [
    ...engine,
    ...airframeLayers({ cockpitWind: 'wind_canopy', windIntDb: -9, windLp: 2400, windLpSlope: 30, flapMotor: 'flap_fighter',
      flapMotorDb: -22, canopy: true, transonicBuffet: 0.5, gBuffet: 0.6, gearMotorDb: -14, rollDb: -10, gearDragDb: -9 }),
  ],
  shots: { ...COMMON_SHOTS, abLightoff: 'f22/ab_lightoff', abOut: 'f22/ab_out' },
  // the 2020's own voice messages are not documented: the F-16's set stands in, as on the NF-5 (fuel thresholds are the
  // NF-5's shares of the 5,469 kg of internal fuel)
  alerts: { style: 'betty', chime: null, apDisconnect: null, counter: { low: 'f16/v_counter', empty: 'f16/v_chaffflare', bingo: 2 }, systems: [() => f16Vms('f16', { bingoKg: 1290, fuelLowKg: 580 })] },
  mech: { flapLever: false, reverser: false, spoilers: false, canopy: true },
};
