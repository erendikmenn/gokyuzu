// Boeing KC-135R Stratotanker (4 x CFM56-2B-1) flight-model data for the refuelling tanker, flown by the same
// fixed-wing model and autopilot as the airliners. SI units: m, kg, N, s, m/s (speeds are IAS unless noted).
// Sources: USAF KC-135 fact sheet (span 39.88 m, length 41.53 m, height 12.7 m, 21,634 lbf per engine, MTOW 146,285 kg,
// max transfer fuel 90,719 kg), CFM56-2B type data, Boeing 717-148 planform (wing 226 m², 35° sweep, MAC 6.15 m),
// typical KC-135R approach speeds (Vref about 130 kt at 70 t, flaps 40).
//
// Body origin: the centre of gravity, CG_Z metres aft of the rig's origin (kc135-rig.js: the middle of the fuselage), so
// 2.8 m ahead of that middle and 1.3 m ahead of the main wheels.
const KT = 0.514444;

/** The model's origin in the rig's frame (metres aft of the rig origin). */
export const CG_Z = -2.8;
/** Air refuelling speed for fighters behind a KC-135 (IAS), and the breakaway / climb limits around it. */
export const REFUEL_IAS = 310 * KT;

const THRUST = {
  alt: [0, 1500, 3000, 6000, 9000, 11000, 13500],
  mach: [0, 0.2, 0.4, 0.6, 0.8, 0.9],
  v: [
    [1.00, 0.87, 0.77, 0.69, 0.63, 0.60],
    [0.90, 0.79, 0.70, 0.63, 0.58, 0.56],
    [0.78, 0.69, 0.62, 0.56, 0.52, 0.50],
    [0.60, 0.53, 0.49, 0.45, 0.42, 0.41],
    [0.41, 0.36, 0.33, 0.305, 0.285, 0.275],
    [0.315, 0.28, 0.255, 0.233, 0.22, 0.212],
    [0.22, 0.195, 0.178, 0.164, 0.154, 0.149],
  ],
};

export default {
  id: 'kc135',
  category: 'airliner',
  name: 'KC-135R Stratotanker',
  engines: 4,
  abDetent: null,
  substep: 1 / 120,

  length: 41.53, span: 39.88, height: 12.7, wingArea: 226, chord: 6.15, fuselageRadius: 1.95,

  mass: { empty: 53000, typical: 92000, mtow: 146285, mlw: 90700, fuelCapacity: 90700, fuelTypical: 32000 },
  inertia: { mass: 92000, roll: 4.6e6, pitch: 5.2e6, yaw: 9.4e6 },

  aero: {
    CLalpha: 5.0, alpha0: -1.6,
    CLalphaMach: { x: [0, 0.4, 0.6, 0.7, 0.78, 0.85, 0.9], y: [1, 1.03, 1.08, 1.13, 1.18, 1.16, 1.1] },
    CLmax: 1.30, CLmaxMach: { x: [0.25, 0.4, 0.55, 0.7, 0.8, 0.9], y: [1, 0.93, 0.83, 0.7, 0.62, 0.52] },
    stallRound: 1.8, postStallDrop: 3.0, CLmin: -0.75, CD90: 1.7,
    CD0: 0.0165, oswald: 0.80, KMach: { x: [0.6, 0.78, 0.9], y: [1, 1.05, 1.15] }, mdd: 0.82,
    gearCD: 0.018, spoilerCD: 0.085, spoilerCL: 0.8, groundEffectLift: 0.12,
    speedbrakeCD: 0,
    Cm0: 0.04, Cmalpha: -1.1, Cmq: -22, Cmde: 0.5, CmStall: -0.5,
    Clb: -0.12, Clp: -0.42, Clr: 0.12, Clda: 0.06, rollQref: 9000, Cldr: -0.006,
    Cnb: 0.15, Cnr: -0.18, Cnp: -0.04, Cndr: 0.06, Cnda: -0.004,
    CYb: -0.85, CYdr: 0.17,
  },

  // trailing edge flaps 0-50 deg (value = angle / 50), leading edge flaps out with the first detent
  flapDetents: [
    { label: 'UP', value: 0, slats: 0, dCL: 0, dCLmax: 0, dCD: 0, dCm: 0, vfe: 0, time: 0 },
    { label: '20', value: 0.4, slats: 1, dCL: 0.34, dCLmax: 0.42, dCD: 0.018, dCm: -0.05, vfe: 230 * KT, time: 12 },
    { label: '30', value: 0.6, slats: 1, dCL: 0.52, dCLmax: 0.62, dCD: 0.036, dCm: -0.09, vfe: 210 * KT, time: 7 },
    { label: '40', value: 0.8, slats: 1, dCL: 0.68, dCLmax: 0.78, dCD: 0.058, dCm: -0.13, vfe: 190 * KT, time: 7 },
    { label: '50', value: 1.0, slats: 1, dCL: 0.80, dCLmax: 0.90, dCD: 0.082, dCm: -0.17, vfe: 180 * KT, time: 7 },
  ],
  takeoffFlapIndex: 1,
  landingFlapIndex: 3,
  speedbrakeMax: 0.18,

  engine: {
    thrust: 96230, dry: THRUST,
    idle: 0.05, idleMach: 0.6, idleFloor: 0.02, thrustExp: 1.5,
    n1Idle: 0.21, n1Max: 1.0, accel: [0.075, 0.30], decel: [0.12, 0.35],
    tsfc: 1.03e-5, tsfcMach: 1.2, ffIdle: 0.05,
    thrustLineY: -0.9,               // (no thrust reversers on the F108)
  },

  // wheelbase 13.9 m, main bogie track 6.73 m, wheels down to the rig's GROUND_Y (tests/refuel-tanker.test.mjs compares them)
  gear: {
    staticCompression: 0.25, bumpStop: 0.35, stroke: 0.45, damping: 0.7, extendTime: 10, retractTime: 10,
    steerMax: 60, steerPedal: 7, rollingFriction: 0.015, rollingFrictionGrass: 0.05, brakeFriction: 0.4,
    lateralFriction: 0.7, breakaway: 0.015, maxSink: 4.0,
  },
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -3.606, z: -15.43 - CG_Z } },
    { name: 'contact_main_L', kind: 'main', position: { x: -3.365, y: -3.606, z: -1.51 - CG_Z } },
    { name: 'contact_main_R', kind: 'main', position: { x: 3.365, y: -3.606, z: -1.51 - CG_Z } },
  ],
  structure: {
    tail: { z: 17.6 - CG_Z, strikeDeg: 10.5 },
    nose: { z: -20.0 - CG_Z, height: 2.2 },
    belly: { z: -CG_Z, height: 1.2 },
    nacelle: { x: 8.3, z: -6.9 - CG_Z, clearance: 0.7 },
    wingtip: { x: 19.9, z: 6.5 - CG_Z, height: 4.1 },
    top: { height: 12.7, z: 17.5 - CG_Z },
    maxTouchdownBank: 25,
  },

  fcs: {
    law: 'conventional',
    nMax: 2.0, nMin: 0, nMaxFlaps: 2.0, nMinFlaps: 0,
    pullG: 1.3, pushG: 1.0, pitchExpo: 0.4, assistPitch: 0.35, assistTrimRate: 0.06, assistRoll: 0.3, levelTau: 12, shakerCL: 0.9,
    Ka: 1.4, Kq: 3.0, Kg: 0.5, qMax: 0.12, Kp: 1.8, bankComp: 30,
    betaMax: 8, Kb: 1.2, Kr: 2.0,
    rates: { elevator: 1.5, aileron: 1.8, rudder: 1.2, trim: 0.12 },
    trimRange: [-1, 1], takeoffTrim: 0.2, rotRate: 3.5,
    rudderLimiter: [160 * KT, 340 * KT, 0.2],
  },
  limits: { vmo: 350 * KT, mmo: 0.90, vle: 270 * KT, vlo: 270 * KT, nMax: 2.0 },
  autopilot: { vsMax: 10, bankMax: 25, rollRate: 3, appFlap: 2, flareHeight: 15, flareSink: 0.5, flareTau: 3.2, retardHeight: 8 },
  autobrake: { landing: 'MED', decel: { MED: 2.1 } },

  vSpeedMass: 70000,
  vRotate: 140 * KT, v2: 150 * KT, vRef: 132 * KT,
  cruiseSpeed: 235, cruiseMach: 0.78, cruiseAltitude: 9100,
  serviceCeiling: 15240,
  spawnSpeed: 190,
  published: { stallSpeedsKt: { mass: 70000, UP: 143, '40': 107 }, vmoKt: 350, mmo: 0.90 },
};
