// TUSAŞ KAAN, first prototype (2 x GE F110-GE-129): flight-model data. SI units (speeds IAS unless noted).
// Published by the maker: span 13.4 m, length 20.3 m, height 5 m, wing 71.6 m², take-off mass 34,750 kg, two engines of
// 13,150 kgf with afterburner, Mach 1.8 at 40,000 ft, ceiling 55,000 ft, +9 / -3.5 g. The other lengths and the contacts
// are those of the model (tools/assets/kaan), measured on photographs at that span. All the rest is an estimate, whether
// marked "est." or not: nothing has been published about empty mass, fuel, aerodynamics, speeds or control laws. The
// engine's lapse with height and speed is that of the F110 in f16/spec.js, its fuel use from that family's public SFC.
const KT = 0.514444;

export default {
  id: 'kaan',
  category: 'fighter',
  name: 'TUSAŞ KAAN',
  engines: 2,
  abDetent: 0.9,                 // throttle above this = afterburner (MIL at the detent)

  // length with the prototype's air data boom (20.5 m without); chord: mean of the measured wing
  length: 21.86, span: 13.4, height: 4.99, wingArea: 71.6, chord: 6.0, fuselageRadius: 1.28,

  mass: { empty: 18000, typical: 27000, mtow: 34750, fuelCapacity: 8200, fuelTypical: 8200 },   // est. but for mtow
  inertia: { mass: 27000, roll: 59000, pitch: 255000, yaw: 300000 },   // est.: radii of gyration .22 of the half span, .30 and .33 of the half length

  // est.: polars of a large twin-tail fighter with leading-edge strakes; the drag above Mach 1 is set by the published
  // top speed with this engine, oswald by the usual fit for swept wings (0.95 at aspect ratio 2.5 and 41 deg)
  aero: {
    CLalpha: 4.0, alpha0: -1.5,
    CLalphaMach: { x: [0, 0.8, 1.0, 1.2, 1.5, 2.0], y: [1, 1.08, 1.05, 0.92, 0.78, 0.62] },
    CLmax: 1.9, CLmaxMach: { x: [0.3, 0.6, 0.9, 1.2, 2.0], y: [1, 0.96, 0.88, 0.78, 0.62] },
    stallRound: 12, stallRoundNeg: 5, postStallDrop: 0.8, CLmin: -1.1, CD90: 2.0,
    CD0Mach: { x: [0, 0.8, 0.9, 1.0, 1.1, 1.2, 1.5, 1.8, 2.2], y: [0.0155, 0.0158, 0.018, 0.033, 0.042, 0.044, 0.044, 0.0445, 0.046] },
    oswald: 0.92, KMach: { x: [0, 0.8, 1.0, 1.2, 1.5, 2.0], y: [1, 1.05, 1.2, 1.45, 1.85, 2.4] },
    suction: [14, 38],
    // No airbrake of its own (none is visible on the prototype): ailerons up, flaperons down, rudders toed out.
    gearCD: 0.022, speedbrakeCD: 0.034, groundEffectLift: 0.14,
    Cm0: 0, CmalphaMach: { x: [0, 0.9, 1.1, 1.5, 2.0], y: [-0.05, -0.07, -0.35, -0.45, -0.4] }, Cmalpha: -0.05,
    Cmq: -4.8, CmdeMach: { x: [0, 1.0, 1.3, 2.0], y: [0.52, 0.54, 0.38, 0.28] }, Cmde: 0.52,
    CmStall: -0.22, CmHighAlpha: { alpha: 45, k: -0.7 },
    Clb: -0.05, Clp: -0.30, Clr: 0.08, Clda: 0.07, CldaMach: { x: [0, 1.0, 1.5, 2.0], y: [1, 0.85, 0.6, 0.45] }, Cldr: -0.01, ClpStallLoss: 0.4,
    Cnb: 0.14, CnbAlpha: 28, CnbHighAlphaLoss: 0.6, Cnr: -0.30, Cnp: -0.02, Cndr: 0.07, Cnda: -0.003,
    CYb: -0.9, CYdr: 0.13,
  },

  flapDetents: [
    { label: 'OTO', value: 0, slats: 0, dCL: 0, dCLmax: 0, dCD: 0, dCm: 0, vfe: 0 },
    { label: 'İNİŞ', value: 1, slats: 0, dCL: 0.13, dCLmax: 0.09, dCD: 0.017, dCm: -0.02, vfe: 250 * KT, time: 1.5 },
  ],
  takeoffFlapIndex: 0, landingFlapIndex: 1,
  speedbrakeTime: 1.5,

  engine: {
    thrust: 76300, thrustAB: 129000,
    dry: {
      alt: [0, 3000, 6000, 9000, 11000, 13000, 15000, 18000],
      mach: [0, 0.4, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0, 2.2],
      v: [
        [1.00, 0.96, 1.00, 1.03, 1.00, 0.90, 0.78, 0.68, 0.58],
        [0.79, 0.77, 0.83, 0.88, 0.89, 0.85, 0.77, 0.69, 0.60],
        [0.60, 0.60, 0.66, 0.64, 0.66, 0.66, 0.62, 0.58, 0.52],
        [0.44, 0.45, 0.50, 0.49, 0.52, 0.54, 0.53, 0.50, 0.46],
        [0.34, 0.35, 0.40, 0.40, 0.42, 0.44, 0.44, 0.42, 0.39],
        [0.25, 0.26, 0.30, 0.30, 0.32, 0.33, 0.34, 0.33, 0.30],
        [0.18, 0.19, 0.22, 0.22, 0.23, 0.25, 0.26, 0.25, 0.23],
        [0.11, 0.12, 0.14, 0.14, 0.15, 0.16, 0.17, 0.16, 0.15],
      ],
    },
    wet: {
      alt: [0, 3000, 6000, 9000, 11000, 13000, 15000, 18000],
      mach: [0, 0.4, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0, 2.2],
      v: [
        [1.00, 1.04, 1.16, 1.20, 1.08, 0.95, 0.80, 0.70, 0.60],
        [0.80, 0.84, 0.97, 1.04, 1.06, 1.00, 0.88, 0.78, 0.68],
        [0.62, 0.66, 0.78, 0.85, 0.90, 0.92, 0.86, 0.79, 0.70],
        [0.46, 0.50, 0.60, 0.66, 0.72, 0.77, 0.76, 0.72, 0.65],
        [0.36, 0.39, 0.47, 0.53, 0.58, 0.63, 0.64, 0.61, 0.55],
        [0.27, 0.29, 0.35, 0.40, 0.44, 0.48, 0.50, 0.48, 0.43],
        [0.20, 0.21, 0.26, 0.29, 0.32, 0.36, 0.37, 0.36, 0.33],
        [0.12, 0.13, 0.16, 0.18, 0.20, 0.22, 0.23, 0.22, 0.20],
      ],
    },
    idle: 0.07, idleMach: 0.4, idleFloor: 0.16, thrustExp: 1.6,
    n1Idle: 0.70, n1Max: 1.0, accel: [0.15, 0.5], decel: [0.2, 0.5],
    abDelay: 0.5, abRate: 0.5,
    // 0.070 kg/(N h) dry and 0.19 kg/(N h) with afterburner at sea level: 3.2 and 13.7 kg/s for both engines
    tsfc: 1.95e-5, tsfcMach: 0.35, tsfcAB: 1.0e-4, ffIdle: 0.12,
    thrustLineY: 0,
  },

  // wheelbase 6.09 m, track 2.89 m
  gear: {
    staticCompression: 0.14, bumpStop: 0.22, stroke: 0.28, damping: 0.75, extendTime: 5, retractTime: 5,
    steerMax: 40, steerPedal: 8, rollingFriction: 0.02, rollingFrictionGrass: 0.06, brakeFriction: 0.45,
    lateralFriction: 0.7, breakaway: 0.02, maxSink: 5.0,
    sideGripMax: 0.42,   // the tyres let go below the 0.53 g sideways that tip it over: a crooked touchdown or a whole pedal slides instead (tests/tyre-grip.test.mjs)
    tipsOver: true,   // it stands narrow and high: a key's whole pedal at speed puts it on a wing tip (_pedalShare, src/flight/fixedwing.js)
  },
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -2.232, z: -4.958 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -1.444, y: -2.232, z: 1.13 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 1.444, y: -2.232, z: 1.13 } },
  ],
  structure: {
    tail: { z: 9.55, strikeDeg: 15 },        // stabilator's trailing edge at the root
    nose: { z: -12.32, height: 2.16 },        // tip of the boom
    belly: { z: 0, height: 1.3 },
    wingtip: { x: 6.7, z: 3.23, height: 2.21 },
    top: { z: 5.6, height: 4.99 },
    maxTouchdownBank: 25,
  },

  // est.: digital fly-by-wire with the published load factors; no thrust vectoring on this engine
  fcs: {
    law: 'fighter',
    nMax: 9, nMin: -3.5, nMaxFlaps: 5, nMinFlaps: -1,
    // hands off it comes back to 23 deg (alphaLimit - alphaHoldMargin): from there the dry engines still accelerate it
    alphaLimit: 38, alphaMin: -10, alphaHoldMargin: 15,
    alphaCapMargin: 4,
    Ka: 2.0, KaBoost: 2.2, Kq: 7, Kg: 0.8, qMax: 0.65, pitchExpo: 0.6,
    rollRateMax: 240, rollRateGear: 100, rollExpo: 0.65, Kp: 7,
    betaMax: 6, Kb: 2.0, Kr: 3.5,
    rates: { elevator: 2.5, aileron: 2.8, rudder: 3.5 },
    trimRange: null, takeoffTrim: 0,
    rotRate: 8, blendTime: 1.0,
    cpRef: 5,
  },
  limits: { vmo: 800 * KT, mmo: 1.8, vle: 250 * KT, vfeAuto: 250 * KT, nMax: 9 },   // est. but for mmo and nMax
  // vsMax: what the idling jet can lose with its speedbrake out and still hold 350 kt
  autopilot: { vsMax: 48, bankMax: 45, rollRate: 30, athrMax: 1.0, Kgamma: 1.2, flareHeight: 9, flareSink: 1.0, flareTau: 5, retardHeight: 4 },
  autobrake: { landing: 'LO', decel: { LO: 2.5 } },   // (the light braking of the autopilot after its landing)

  vSpeedMass: 27000,
  vRotate: 125 * KT, v2: 145 * KT, vRef: 140 * KT, vlsFactor: 1.26,
  cruiseSpeed: 255, cruiseMach: 0.86, cruiseAltitude: 11000,
  maxMach: 1.8, maxMachSeaLevel: 1.2,
  serviceCeiling: 16764,
  spawnSpeed: 180,
  published: { maxMach: 1.8 },
};
