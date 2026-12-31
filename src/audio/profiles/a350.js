// A350-900. The fan follows N1 per engine. IP and HP spool speeds are estimates
// because the sim exposes only N1. The voice and alert mix is rendered offline in gen_a350_alerts.py.
import { clamp, db, linDb, sstep } from '../util.js';
import { airlinerEngineLayers } from './a320neo.js';
import { airframeLayers, COMMON_SHOTS, GEAR_SHOTS } from './common.js';
import { egpws, fwcA320 } from '../alertlogic.js';

const shaft = (id, idle, level) => ({
  id, file: 'a350/' + id, emitter: 'eng', perEngine: true, dir: { front: .85, side: 1, rear: .6 },
  ext: db(level), int: db(level - 23.5),
  gain: (s, e) => e.on * (.12 + .88 * e.lit) * linDb(e.pow, 0, 1, -1, -8),
  rate: (s, e) => clamp((idle + (1 - idle) * e.pow) * Math.min(1, e.n1s / .22), .12, 1.08),
});
const fanBank = airlinerEngineLayers('a350', {
  intDb: -5.5, fanDb: -2, fanIntDb: -22, jetIntDb: -13, revDb: -1, buzzDb: -5, buzzFrom: [.78, .96],
});
// Keep the 25% fan reference locked to the other two through their whole overlap.
for (const l of fanBank) if (l.id === 'fan_lo') l.rate = (s, e) => clamp(e.n1s / .25, .3, 2.32);
const gearNoise = g => sstep(.16, .87, g) + .28 * sstep(0, .16, g) * (1 - sstep(.87, 1, g));
const airframe = airframeLayers({
  cockpitWind: 'wind_deck', windIntDb: -8.5, windLp: 1030, windLpSlope: 18, flapMotor: 'flap_motor',
  flapMotorDb: -14, flapMotorExtDb: -8, avionicsDb: -17, transonicBuffet: .32, airframeNoise: 1.1,
  gearMotorRate: .94, brakeMoanDb: -12, gearMotorDb: -15, rollDb: -15, gearDragDb: -4, buffetDb: -5, gearNoise,
});
const dedicated = new Set(['avionics', 'gear_motor', 'flap_motor', 'roll', 'squeal', 'brake_moan']);
for (const layer of airframe) {
  if (layer.id === 'wind_int') layer.file = 'a350/wind_deck';
  if (dedicated.has(layer.id)) layer.file = 'a350/' + layer.id;
  if (layer.id === 'roll') {
    // The low rumble follows wheel speed, independently of N1. Filter the existing
    // layer through a broad floor resonance (see docs/audio/a350-kokpit.md).
    const tyreRate = layer.rate, tyreCutoff = layer.lp;
    layer.rate = s => s.cockpit ? .55 + Math.min(1.42, s.gs / 48) : tyreRate(s);
    layer.lp = s => s.cockpit ? 82 + .3 * Math.min(90, s.gs) : tyreCutoff(s);
    layer.lpQ = 8;
  }
  if (layer.id === 'squeal') layer.rate = s => .76 + .1 * clamp(s.gs / 20);
  if (layer.id === 'brake_moan') layer.rate = s => .72 + .023 * Math.min(12, s.gs);
}

export default {
  id: 'a350', category: 'airliner', engines: 2, idleN1: .22, idleRef: .22, gpwsLandIdx: 4,
  emitters: {
    eng1: { nodes: ['engine_1'], offset: [-9.395, -2.4, -7], ref: 72, intPan: -.4, aftDb: 9 },
    eng2: { nodes: ['engine_2'], offset: [9.395, -2.4, -7], ref: 72, intPan: .4, aftDb: 9 },
    apu: { offset: [0, 2.5, 32.4], ref: 40 },
    air: { offset: [0, 0, 0], ref: 55 },
  },
  interior: { lp: 620, q: .52, engineDb: -1 }, exteriorDb: -3,
  layers: [...fanBank, shaft('ip', .49, -11), shaft('hp', .61, -16), ...airframe],
  shots: {
    ...COMMON_SHOTS, ...GEAR_SHOTS,
    gearLever: 'a350/gear_lever', gearUnlock: 'a350/gear_unlock', gearDoor: 'a350/gear_door',
    gearDoorShut: 'a350/gear_door_shut', gearLockUp: 'a350/gear_stow', gearLockDown: 'a350/gear_locks',
    strut: 'a350/strut', touchdownLight: 'a350/touchdown_light', touchdownHeavy: 'a350/touchdown_heavy',
    noseTouch: 'a350/nose_touch', flapLever: 'a350/flap_lever', thrustNotch: 'a350/thrust_notch',
    brakeLever: 'a350/brake_lever', spoiler: 'a350/spoiler', reverser: 'a350/reverser',
    engineOut: 'a350/engine_out', engineLight: 'a350/engine_light',
  },
  alerts: {
    style: 'airbus', chime: 'a350/single_chime',
    // One deliberate handover plays the short low-level pair. Involuntary AP OFF repeats at high level.
    apDisconnect: 'a350/cavalry', apDisconnectLoop: 'a350/cavalry_loop', apButton: 'a350/ap_button',
    systems: [() => fwcA320('a350'), () => egpws('a350', { tad: 'v_terrainahead_pullup' })],
  },
  bumpInt: .085, // Keep the runway joint under the steady rumble.
  mech: {
    gearClunkInt: .55, flapLever: true, reverser: true, spoilers: true, canopy: false,
    // Doors reach their stops at .16 and .87 in gear.js. Stow impact is .85s into the sample.
    gearSteps: { open: .16, lock: .87, stow: .16 + .85 / 15, shut: true },
    notches: [[0, .02], [.86, .9], [.9, .95], [.95, 1]],
  },
};
