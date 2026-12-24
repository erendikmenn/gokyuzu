// Lockheed Martin F-35A Lightning II (P&W F135-PW-100) flight-model data. SI units (speeds IAS unless noted).
// Shape, contacts and clearances are those of the mesh built in tools/assets/f35.
// Published figures:
//   [L] Lockheed Martin F-35A product card / Fast Facts: length 15.7 m, height 4.38 m, span 10.7 m, wing area 42.7 m²,
//       empty 13,290 kg, internal fuel 8,278 kg, thrust 40,000 lbf max / 25,000 lbf mil (P&W quotes 43,000 / 28,000 for the
//       bare engine), Mach 1.6, 9 g, range > 2,200 km, maximum weight 70,000 lb class
//   [D] DOT&E FY2012 report, F-35: flown to 700 KCAS / Mach 1.6 and to 50,000 ft, the design limit; sustained turn 4.6 g
//       (was 5.3); Mach 0.8 → 1.2 eight seconds longer than specified
//   [H] Australian parliament, defence committee 2013 (Air Vice-Marshal Osley): that acceleration takes 63.9 s at 30,000 ft in
//       combat configuration
//   [C] Code One, "F-35 Lightning II Flight Testing at Edwards AFB" (2013): AoA limit 50° / −10°, rolls around 200 °/s;
//       "Semper Lightning" (2015): 9 g up to the design weight, 3 g with the gear down, no speed limiter
//   [A] USAF accident board, 19 May 2020 (12-005053): on speed ≈ 152 KCAS at 13° AoA; AFI 11-2F-35A vol. 3: approach
//       category E, final flown at up to 165 KIAS
//   [B] Bowman, Air Command and Staff College 2008 (as quoted by later analyses): the turn is specified at Mach 0.8 / 15,000 ft,
//       and ≥ Mach 0.96 at 30,000 ft without afterburner; Air Force Magazine 11/2012: Mach 1.2 dash of 150 miles in MIL
//   [V] Virginia Tech AOE 4124, "Geometric and Computer Analysis of the F-35A" (2011), table of published geometry: wheel
//       track 14.24 ft, wheel base 19.75 ft
// No wind-tunnel data, thrust tables or take-off distances are public: the aerodynamic, inertia, engine and control tables
// below are estimates, set so that the model meets the figures above (tests/f35-flight.test.mjs).
const KT = 0.514444;

export default {
  id: 'f35',
  category: 'fighter',
  name: 'F-35A Lightning II',
  engines: 1,
  abDetent: 0.9,

  length: 15.67, span: 10.692, height: 4.38, wingArea: 42.7, chord: 4.5, fuselageRadius: 1.2,

  // flown with 60 % of the internal fuel (the weight the turn is quoted for [B]) and 250 kg of pilot and oil
  mass: { empty: 13290, typical: 18510, mtow: 31750, fuelCapacity: 8278, fuelTypical: 4970 },
  // radii of gyration as a share of span and length, from the F-16's wind-tunnel report values (f16/spec.js)
  inertia: { mass: 18510, roll: 29500, pitch: 164000, yaw: 189000 },

  aero: {
    CLalpha: 3.35, alpha0: -1.5,
    CLalphaMach: { x: [0, 0.6, 0.9, 1.0, 1.2, 1.6, 2.0], y: [1, 1.04, 1.12, 1.1, 0.95, 0.76, 0.62] },
    CLmax: 1.72, CLmaxMach: { x: [0.3, 0.6, 0.9, 1.2, 2.0], y: [1, 0.96, 0.88, 0.78, 0.62] },
    stallRound: 11, stallRoundNeg: 5, postStallDrop: 0.6, CLmin: -1.0, CD90: 1.95,
    // a deep fuselage with the stores inside: clean drag close to the F-16's, a high transonic rise
    CD0Mach: { x: [0, 0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2, 1.4, 1.6, 2.0], y: [0.0175, 0.0175, 0.0185, 0.0235, 0.0375, 0.055, 0.063, 0.0645, 0.063, 0.057, 0.0525, 0.05] },
    oswald: 0.72, KMach: { x: [0, 0.8, 1.0, 1.2, 1.5, 2.0], y: [1, 1.05, 1.22, 1.5, 1.95, 2.6] },
    suction: [12, 36],
    // no airbrake of its own: both flaperons and the rudders are deflected against each other, as on the F-22
    // (ΔCD ≈ 0.03 there, on a wing 1.8 × larger; the F-35's tails and flaperons are larger for its wing)
    gearCD: 0.024, speedbrakeCD: 0.045, groundEffectLift: 0.14,
    Cm0: 0, CmalphaMach: { x: [0, 0.8, 0.95, 1.1, 1.4, 2.0], y: [-0.05, -0.07, -0.18, -0.42, -0.5, -0.45] }, Cmalpha: -0.05,
    Cmq: -4.8, CmdeMach: { x: [0, 0.9, 1.2, 2.0], y: [0.56, 0.6, 0.45, 0.32] }, Cmde: 0.56,
    CmStall: -0.12, CmHighAlpha: { alpha: 46, k: -0.6 },
    Clb: -0.055, Clp: -0.32, Clr: 0.09, Clda: 0.075, CldaMach: { x: [0, 1.0, 1.5, 2.0], y: [1, 0.85, 0.6, 0.45] }, Cldr: -0.011, ClpStallLoss: 0.4,
    Cnb: 0.16, CnbAlpha: 30, CnbHighAlphaLoss: 0.6, Cnr: -0.32, Cnp: -0.025, Cndr: 0.07, Cnda: -0.004,
    CYb: -0.95, CYdr: 0.14,
  },

  // The leading and trailing edges are scheduled by the flight control system; the flap keys only droop the flaperons.
  flapDetents: [
    { label: 'OTO', value: 0, slats: 0, dCL: 0, dCLmax: 0, dCD: 0, dCm: 0, vfe: 0 },
    { label: 'İNİŞ', value: 1, slats: 0, dCL: 0.18, dCLmax: 0.10, dCD: 0.02, dCm: -0.03, vfe: 300 * KT, time: 1.5 },
  ],
  takeoffFlapIndex: 0, landingFlapIndex: 1,
  speedbrakeTime: 1.5,

  engine: {
    thrust: 111200, thrustAB: 177900,
    dry: {
      alt: [0, 3000, 6000, 9000, 11000, 13000, 15000, 18000],
      mach: [0, 0.4, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0, 2.2],
      v: [
        [1.00, 0.96, 0.99, 1.01, 0.98, 0.86, 0.72, 0.62, 0.52],
        [0.79, 0.77, 0.83, 0.87, 0.87, 0.80, 0.70, 0.62, 0.53],
        [0.60, 0.60, 0.66, 0.70, 0.72, 0.70, 0.63, 0.57, 0.50],
        [0.44, 0.45, 0.50, 0.54, 0.57, 0.57, 0.53, 0.48, 0.43],
        [0.34, 0.35, 0.40, 0.43, 0.46, 0.47, 0.44, 0.41, 0.37],
        [0.25, 0.26, 0.30, 0.32, 0.34, 0.35, 0.34, 0.32, 0.29],
        [0.18, 0.19, 0.22, 0.24, 0.25, 0.26, 0.26, 0.24, 0.22],
        [0.11, 0.12, 0.14, 0.15, 0.16, 0.17, 0.17, 0.16, 0.15],
      ],
    },
    wet: {
      alt: [0, 3000, 6000, 9000, 11000, 13000, 15000, 18000],
      mach: [0, 0.4, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0, 2.2],
      v: [
        [1.00, 1.02, 1.09, 1.11, 1.05, 0.90, 0.72, 0.62, 0.52],
        [0.79, 0.82, 0.90, 0.94, 0.95, 0.90, 0.78, 0.68, 0.58],
        [0.60, 0.63, 0.71, 0.75, 0.79, 0.80, 0.74, 0.67, 0.59],
        [0.44, 0.47, 0.54, 0.58, 0.63, 0.67, 0.65, 0.61, 0.54],
        [0.35, 0.37, 0.43, 0.47, 0.51, 0.56, 0.55, 0.52, 0.47],
        [0.26, 0.28, 0.32, 0.35, 0.39, 0.42, 0.42, 0.40, 0.36],
        [0.19, 0.20, 0.24, 0.26, 0.29, 0.32, 0.32, 0.30, 0.27],
        [0.12, 0.13, 0.15, 0.16, 0.18, 0.20, 0.20, 0.19, 0.17],
      ],
    },
    idle: 0.07, idleMach: 0.4, idleFloor: 0.16, thrustExp: 1.6,
    n1Idle: 0.68, n1Max: 1.0, accel: [0.15, 0.5], decel: [0.2, 0.5],
    abDelay: 0.5, abRate: 0.5,
    // 0.886 lb/lbf/h dry and 1.95 with afterburner at sea level, static (F135, trade press)
    tsfc: 2.5e-5, tsfcMach: 0.35, tsfcAB: 0.95e-4, ffIdle: 0.14,
    thrustLineY: 0,
  },

  // wheelbase 6.02 m (19.75 ft) and track 4.34 m (14.24 ft) [V]
  gear: {
    staticCompression: 0.13, bumpStop: 0.21, stroke: 0.27, damping: 0.75, extendTime: 5, retractTime: 5,
    steerMax: 35, steerPedal: 8, rollingFriction: 0.02, rollingFrictionGrass: 0.06, brakeFriction: 0.45,
    lateralFriction: 0.7, breakaway: 0.02, maxSink: 5.0,
    tipsOver: true,   // it stands narrow and high: a key's whole pedal at speed puts it on a wing tip (_pedalShare, src/flight/fixedwing.js)
  },
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -1.91, z: -4.62 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -2.17, y: -1.91, z: 1.40 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 2.17, y: -1.91, z: 1.40 } },
  ],
  structure: {
    tail: { z: 6.2, strikeDeg: 16.7 },
    nose: { z: -8.02, height: 2.03 },
    belly: { z: 0, height: .98 },
    wingtip: { x: 5.346, z: 2.7, height: 1.99 },
    top: { z: 6.2, height: 4.38 },
    maxTouchdownBank: 25,
  },

  fcs: {
    law: 'fighter',
    nMax: 9, nMin: -3, nMaxFlaps: 3, nMinFlaps: 0,   // [C]
    alphaLimit: 50, alphaMin: -10,
    alphaHoldMargin: 18,           // the stick released past the stall unloads the wing to about 20°, so that the speed comes back
    alphaCapMargin: 4,             // 1 g to 9 g below the stall; the stick past half travel goes on to 50° (fixedwing-fcs.js aG)
    Ka: 2.0, KaBoost: 2.0, Kq: 7, Kg: 0.8, qMax: 0.6, pitchExpo: 0.6,
    rollRateMax: 200, rollRateGear: 90, rollExpo: 0.65, Kp: 7,
    betaMax: 6, Kb: 2.0, Kr: 3.7,
    rates: { elevator: 2.4, aileron: 2.6, rudder: 3.7 },
    trimRange: null, takeoffTrim: 0,
    rotRate: 8, blendTime: 1.0,
    cpRef: 5,                      // as the F-16 and F-22: slower pitch loops where the stabilators would run into their rate
  },
  limits: { vmo: 700 * KT, mmo: 1.6, vle: 300 * KT, vfeAuto: 300 * KT, nMax: 9 },
  autopilot: { vsMax: 60, bankMax: 45, rollRate: 30, athrMax: 1.0, Kgamma: 1.2, flareHeight: 9, flareSink: 1.0, flareTau: 5, retardHeight: 4 },
  autobrake: { landing: 'LO', decel: { LO: 2.5 } },   // no such system in the aircraft: the light braking of the autopilot after its landing

  // take-off, reference and cruise speeds: estimates around the published approach speed [A]
  vSpeedMass: 18510,
  vRotate: 145 * KT, v2: 170 * KT, vRef: 160 * KT, vlsFactor: 1.26,
  cruiseSpeed: 245, cruiseMach: 0.83, cruiseAltitude: 10500,
  maxMach: 1.6, maxMachSeaLevel: 1.06,
  serviceCeiling: 15240,
  spawnSpeed: 180,
  published: {
    maxMach: 1.6, maxKcas: 700, serviceCeiling: 15240, sustainedG: 4.6, transonicSeconds: 63.9, onSpeedKcas: 152, rangeKm: 2200,
    // targets of tests/fixedwing.test.mjs (tests/f35-flight.test.mjs holds the published ones)
    test: {
      takeoffRoll: [400, 700], vr: '≈145 / 165–175 (estimate)',
      psSL: [28000, 48000], psNote: 'no published figure',
      maxMachHi: [1.55, 1.75], maxMachHiNote: 'M1.6 [L][D]',
      maxMachSL: [0.98, 1.12], maxMachSLNote: '700 KCAS = M1.06 [D]',
      speedbrake: [1.8, 4], speedbrakeNote: 'ΔCD ≈ 0.045 (split surfaces, estimate)',
      abFuel: [31000, 38000],      // 40,000 lbf × 1.95 lb/lbf/h ≈ 35 t/h
      releaseSecs: 15, handsOffKt: 155, approachKts: [150, 165, 180],
    },
  },
};
