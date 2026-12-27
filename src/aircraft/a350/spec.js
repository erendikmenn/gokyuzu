// A350-941 / Trent XWB-84, WV020, standard tips. SI, IAS unless noted.
// Airbus AC_A350_20250715.pdf §§2-1, 2-2, 2-3, 2-7, 7-2 (dimensions, masses, clearances, tires)
// https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf
// EASA.E.111 §6 net take-off thrust https://www.easa.europa.eu/en/downloads/7635/en
// CG, stations, tandem pitch, inertias, aero/engine tables, speeds and control tuning are game estimates.
import g from './layout.json' with { type: 'json' };

const KT = 0.514444;
const station = (s) => s - g.cg;   // metres aft of the radome -> Three.js +Z aft
const contact = (name, x, s, kind = 'main') =>
  ({ name: 'contact_' + name, kind, position: { x, y: -g.datum, z: station(s) } });
const main = g.nose + g.wheelbase;

export default {
  id: 'a350', name: 'Airbus A350-900', category: 'airliner', engines: 2, abDetent: null,
  length: g.length, span: g.span, height: g.height, fuselageRadius: g.width / 2, wingArea: 442, chord: 8.2,
  mass: { empty: 142400, typical: 205000, mtow: 283000, mlw: 207000, mzfw: 195700, fuelCapacity: 108330, fuelTypical: 30000 },
  inertia: { mass: 205000, roll: 1.42e7, pitch: 3.05e7, yaw: 4.28e7 },
  aero: {
    CLalpha: 5.55, alpha0: -2.25,
    CLalphaMach: { x: [0, 0.45, 0.7, 0.85, 0.89, 0.96], y: [1, 1.05, 1.16, 1.24, 1.21, 1.05] },
    CLmax: 1.44, CLmaxMach: { x: [0.25, 0.45, 0.65, 0.8, 0.88, 0.95], y: [1, 0.92, 0.78, 0.64, 0.54, 0.42] },
    stallRound: 2.2, postStallDrop: 2.4, CLmin: -0.72, CD90: 1.65,
    CD0: 0.0165, oswald: 0.87, KMach: { x: [0.65, 0.85, 0.93], y: [1, 1.04, 1.17] }, mdd: 0.86,
    gearCD: 0.017, spoilerCD: 0.095, spoilerCL: 0.87, groundEffectLift: 0.12, speedbrakeCD: 0,
    Cm0: 0.043, Cmalpha: -1.03, Cmq: -24, Cmde: 0.49, CmStall: -0.58,
    Clb: -0.13, Clp: -0.49, Clr: 0.115, Clda: 0.071, rollQref: 9700, Cldr: -0.009,
    Cnb: 0.14, Cnr: -0.23, Cnp: -0.038, Cndr: 0.068, Cnda: -0.004, CYb: -0.92, CYdr: 0.19,
  },
  flapDetents: [
    { label: '0', value: 0, slats: 0, dCL: 0, dCLmax: 0, dCD: 0, dCm: 0, vfe: 0, time: 0 },
    { label: '1', value: 0, slats: 0.6, dCL: 0.04, dCLmax: 0.31, dCD: 0.005, dCm: 0, vfe: 255 * KT, time: 8 },
    { label: '1+F', value: 0.28, slats: 0.6, dCL: 0.28, dCLmax: 0.46, dCD: 0.012, dCm: -0.04, vfe: 225 * KT, time: 6 },
    { label: '2', value: 0.46, slats: 0.8, dCL: 0.43, dCLmax: 0.63, dCD: 0.023, dCm: -0.07, vfe: 212 * KT, time: 6 },
    { label: '3', value: 0.69, slats: 0.8, dCL: 0.59, dCLmax: 0.78, dCD: 0.037, dCm: -0.105, vfe: 196 * KT, time: 6 },
    { label: 'FULL', value: 1, slats: 1, dCL: 0.77, dCLmax: 0.97, dCD: 0.067, dCm: -0.16, vfe: 186 * KT, time: 8 },
  ],
  takeoffFlapIndex: 2, landingFlapIndex: 5, speedbrakeMax: 0.33,
  engine: {
    thrust: 374500,
    dry: {
      alt: [0, 3000, 6000, 9000, 11000, 13000], mach: [0, 0.2, 0.45, 0.65, 0.85, 0.95],
      v: [
        [1, 0.84, 0.56, 0.5, 0.45, 0.43],
        [0.79, 0.68, 0.445, 0.41, 0.37, 0.35],
        [0.59, 0.51, 0.34, 0.31, 0.29, 0.275],
        [0.42, 0.36, 0.264, 0.245, 0.221, 0.211],
        [0.32, 0.28, 0.218, 0.201, 0.185, 0.178],
        [0.23, 0.21, 0.175, 0.161, 0.147, 0.141],
      ],
    },
    mct: 1.11, idle: 0.042, idleMach: 0.58, idleFloor: 0.018, thrustExp: 1.6,
    n1Idle: 0.22, n1Max: 1, accel: [0.062, 0.26], decel: [0.11, 0.31],
    tsfc: 7.9e-6, tsfcMach: 1.13, ffIdle: 0.098, reverseEff: 0.36, reverseMax: 0.79, reverseTime: 2.1,
    thrustLineY: -2.81,
  },
  gear: {
    staticCompression: 0.32, bumpStop: 0.46, stroke: 0.56, damping: 0.74, extendTime: 19, retractTime: 15,
    steerMax: 75, steerPedal: 6, rollingFriction: 0.014, rollingFrictionGrass: 0.054, brakeFriction: 0.41,
    lateralFriction: 0.7, breakaway: 0.015, maxSink: 4, tipsOver: true, slidesOver: true,
  },
  // One spring per axle. Keep order for the independent truck pitch and oleo solve.
  contacts: [
    contact('nose', 0, g.nose, 'nose'),
    ...[-1, 1].flatMap((side) => [-1, 1].map((end) => contact(
      'main_' + (side < 0 ? 'L' : 'R') + (end < 0 ? '_F' : '_A'),
      side * g.track / 2, main + end * g.axleSpacing / 2))),
  ],
  structure: {
    tail: { z: station(53), strikeDeg: 10.4 },
    nose: { z: station(1.8), height: 3.13 }, belly: { z: 0, height: g.belly },
    nacelle: { x: g.engineX, z: station(g.engineFront + 2), clearance: g.engineClearance },
    wingtip: { x: 30.1, z: station(44), height: 7.02 }, top: { height: g.height, z: station(63) },
    maxTouchdownBank: 18,
  },
  fcs: {
    law: 'airbus', nMax: 2.5, nMin: -1, nMaxFlaps: 2, nMinFlaps: 0,
    Ka: 1.35, Kq: 3.2, Kg: 0.5, qMax: 0.14, pitchExpo: 0.3,
    rollRateMax: 15, Kp: 2.4, bankComp: 33, bankMax: 67, bankHold: 33,
    pitchMax: 30, pitchMaxLow: 25, pitchMin: -15,
    clAlphaMax: 0.92, clAlphaFloor: 0.87, clAlphaProt: 0.80,
    betaMax: 8, Kb: 1.2, Kr: 2.1,
    rates: { elevator: 1.55, aileron: 1.7, rudder: 1.3, trim: 0.1 },
    trimRange: [-1, 1], takeoffTrim: 0.12, rotRate: 3, blendTime: 5,
    flareMinFlap: 4, flareAuthority: 8, rudderLimiter: [160 * KT, 380 * KT, 0.14],
  },
  limits: { vmo: 340 * KT, mmo: 0.89, vle: 250 * KT, vlo: 250 * KT, nMax: 2.5 },
  autopilot: { vsMax: 12, bankMax: 25, rollRate: 4, appFlap: 4, brakeFlap: 4, brakePlay: 0.3, flareHeight: 18, flareSink: 0.45, flareTau: 3.5, retardHeight: 7 },
  autobrake: { landing: 'MED', decel: { LO: 1.7, MED: 3 } },
  vSpeedMass: 205000, vRotate: 141 * KT, v2: 149 * KT, vRef: 133 * KT,
  cruiseSpeed: 251, cruiseMach: 0.85, cruiseAltitude: 10973, serviceCeiling: 13100, spawnSpeed: 123,
};
