// McDonnell Douglas F-4E Phantom II, Türk Hava Kuvvetleri "2020 Terminator" (111. Filo "Panterler")
// flight-model data. SI units (speeds IAS unless noted). Source codes [K..] → docs/aircraft/f4-veri.md "Kaynaklar";
// "read" = read off a chart there, "derived" = computed here from such numbers, ESTIMATE = no source.
//
// Control law. The real F-4E has hydraulic irreversible controls with a three-axis stability augmentation (rate
// dampers), no g or AoA limiter. As for the NF-5 the engine's 'fighter' law stands in for the pilot: its g command
// (nMax, the g the aircraft is allowed at this weight) can be flown from a keyboard or a touch stick, the stick released
// holds the flight path. The AoA is not limited: the g command alone stays 4° below the stall (≈ 25.5 units; the
// Phantom starts to rock its wings at 27 [K1]); the stick held past half travel goes beyond it, the aircraft stalls and
// recovers when released.
//
// Slats. The 2020 has the two-position leading-edge slats, which open by themselves at 11.5 units of AoA and close at
// 10.5 [K1] (≈ 4.6° / 3.6°, 19 units = 11.7° and ≈ 0.95° per unit [K3][K16]). The aerodynamics below are the envelope of
// both positions: the clean wing's drag at small AoA, the slatted wing's lift and drag above it (tunnel tables of the
// slatted and the unslatted F-4E, document 6.1 [K2]). There is no switch of the pilot's in this law.
const KT = 0.514444;

export default {
  id: 'f4',
  category: 'fighter',
  name: 'F-4E 2020 Terminator',
  engines: 2,
  abDetent: 0.9,                 // MIL at the detent, afterburner above it

  // 19.20 × 11.71 × 5.00 m, S 49.24 m² (530 ft²), MAC 4.89 m (document 1 [K1][K3]); AR 2.785
  length: 19.20, span: 11.71, height: 5.00, wingArea: 49.24, chord: 4.89, fuselageRadius: 1.2,

  // empty 13,760 kg (the 2020's plate [K9]), internal fuel 7,022 L = 5,469 kg, take-off 26,308 kg [K1]. typical: empty +
  // two crew, oil and unusable fuel (≈ 170 kg) + full internal fuel ≈ 19,400 kg, the 42,777 lb of the T.O. charts
  mass: { empty: 13760, typical: 19400, mtow: 26308, fuelCapacity: 5469, fuelTypical: 5469 },
  // F-4C at 38,925 lb [K3]
  inertia: { mass: 17656, roll: 33897, pitch: 165662, yaw: 189488 },

  aero: {
    CLalpha: 3.4, alpha0: -0.5,    // [K3] 3.2 at M0.6 (F-4C, read), [K2] 3.56 (rigid F-4E model): between them
    CLalphaMach: { x: [0, 0.6, 0.8, 0.9, 1.0, 1.2, 1.5, 1.8, 2.15], y: [1, 1.03, 1.10, 1.20, 1.22, 1.12, 0.97, 0.84, 0.69] },   // [K3]
    // slatted wing, trimmed flight: CL 0.93 at 15.2°, 1.01 at 19.4°, 1.10 at 24.2° (M0.6), stall at 30 units ≈ 22° [K1][K2]
    CLmax: 1.06, CLmaxMach: { x: [0.3, 0.6, 0.9, 1.2, 1.5, 2.0], y: [1, 1, 0.97, 0.86, 0.74, 0.60] },
    stallRound: 4.8, stallRoundNeg: 4, postStallDrop: 0.7, CLmin: -0.75, CD90: 1.8,
    // CDmin 0.0175 subsonic, 0.043 at M1.1, 0.037 at M2.15 [K3], + ~0.001 for the four AIM-7 / jamming pod stations
    CD0Mach: { x: [0, 0.6, 0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2, 1.5, 1.8, 2.15], y: [0.0185, 0.0185, 0.0190, 0.0202, 0.0235, 0.0300, 0.0375, 0.0425, 0.0435, 0.0430, 0.0405, 0.0385, 0.0370] },
    oswald: 0.79, KMach: { x: [0, 0.8, 0.9, 1.0, 1.2, 1.5, 2.0], y: [1, 1.08, 1.2, 1.4, 1.8, 2.3, 3.0] },
    // the wing's leading-edge suction goes early (tunnel polars [K2]: CD 0.07 at CL 0.55, 0.21 at 0.93, 0.32 at 1.01):
    // the Phantom's speed bleeds away in a hard turn
    suction: [5, 27.5],
    // approach CD 0.242 at CL 0.915, gear and flaps down [K3]: 0.215 here, with all of it a keyboard landing sinks too fast; the brakes: two plates under the inner wing, no figure
    // for area or angle: ESTIMATE from the NF-5's and F-16's ΔCD
    gearCD: 0.040, speedbrakeCD: 0.035,
    // the crews fly the approach angle down to the runway without a flare: 2.5–3° (≈ 700 ft/min) becomes ≈ 500 ft/min in the
    // cushion under the low wing [K1]. 0.20 gives ≈ 670; more would float the flared landing past the touchdown zone
    groundEffectLift: 0.20,
    Cm0: 0, CmalphaMach: { x: [0, 0.4, 0.8, 0.9, 1.05, 1.2, 1.5, 1.8, 2.15], y: [-0.098, -0.15, -0.27, -0.40, -0.75, -0.84, -0.86, -0.78, -0.62] }, Cmalpha: -0.098,   // [K3]
    // pitch damping: Cmq −2.0 … −3.1 + Cmα̇ −0.95 … −1.3 [K3], per q c̄ / 2V
    Cmq: -4.0,
    // per unit of stabilator (21° trailing edge up): Cmδs −0.49 / rad at M0.8, −0.59 at M1.2, −0.46 at M1.5, −0.25 at M2.15
    // [K3] × 0.367 rad. Low speed: the published −0.32 (α 11.7°) would not raise the nose wheel at 112 kt; ≈ twice that
    // for the ground roll (ESTIMATE, tuned to the nose wheel lift-off speeds of the T.O.). M1.2 … 1.8: 10 % less, for the
    // published 5 g of full aft stick at M1.5 / 11,000 m; M2 / 15,240 m gives its 3.5 g with the derivatives [K1]
    CmdeMach: { x: [0, 0.25, 0.5, 0.8, 0.95, 1.2, 1.5, 1.8, 2.15], y: [0.30, 0.30, 0.26, 0.26, 0.22, 0.200, 0.148, 0.130, 0.092] }, Cmde: 0.26,
    CmStall: -0.25, CmHighAlpha: { alpha: 30, k: -0.6 },
    // lateral: approach Clβ −0.156, Clp −0.272, Clr 0.205, Clδa 0.057 / rad; clean −0.03 … −0.09, −0.18 … −0.23 [K3]
    Clb: -0.07, Clp: -0.22, Clr: 0.10,
    // per unit of aileron + spoiler (30° down + 45°, [K3]'s derivative is per rad of aileron with the spoiler geared to it)
    Clda: 0.0242, rollQref: 150000, CldaMach: { x: [0, 0.95, 1.2, 1.5, 1.8, 2.15], y: [1, 1, 0.72, 0.5, 0.4, 0.3] }, Cldr: -0.004, ClpStallLoss: 0.65,
    Cnb: 0.13, CnbAlpha: 20, CnbHighAlphaLoss: 0.7, Cnr: -0.28, Cnp: -0.02, Cndr: 0.033, Cnda: -0.002,
    CYb: -0.7, CYdr: 0.065,
  },

  // Trailing-edge flaps 30°, one down position [K1]. "OUT AND DOWN" (slats out, flaps down) is the setting for take-off
  // and landing. ΔCL: 149 kt with, ≈ 159 kt without flaps at 19.2 units and 16,329 kg [K1] → ΔCL ≈ 0.12
  flapDetents: [
    { label: 'YUKARI', value: 0, slats: 0, dCL: 0, dCLmax: 0, dCD: 0, dCm: 0, vfe: 0 },
    { label: 'İNİŞ', value: 1, slats: 1, dCL: 0.15, dCLmax: 0.12, dCD: 0.035, dCm: -0.015, vfe: 250 * KT, time: 6 },
  ],
  takeoffFlapIndex: 1, landingFlapIndex: 1,
  speedbrakeTime: 2,

  engine: {
    // per engine, J79-GE-17: 52.8 kN MIL, 79.6 kN MAX, sea level static, uninstalled [K1]. The tables carry the
    // installation: the published take-off run needs ≈ 0.85 of it at rest, the published climb, turn and level speed
    // figures the ram rise with Mach (derived: T = D + W · Ps / V at each published point)
    thrust: 52800, thrustAB: 79600,
    dry: {
      alt: [0, 3048, 6096, 9144, 10973, 13000, 15240, 18000],
      mach: [0, 0.4, 0.8, 0.95, 1.1, 1.5, 2.0, 2.15],
      v: [
        [0.88, 0.88, 0.94, 0.96, 0.94, 0.80, 0.55, 0.45],
        [0.68, 0.69, 0.76, 0.79, 0.80, 0.74, 0.56, 0.48],
        [0.51, 0.52, 0.59, 0.62, 0.65, 0.65, 0.55, 0.48],
        [0.37, 0.38, 0.44, 0.47, 0.50, 0.53, 0.49, 0.44],
        [0.29, 0.30, 0.35, 0.37, 0.40, 0.44, 0.43, 0.40],
        [0.21, 0.22, 0.25, 0.27, 0.29, 0.32, 0.31, 0.29],
        [0.15, 0.15, 0.18, 0.19, 0.20, 0.23, 0.22, 0.20],
        [0.09, 0.10, 0.11, 0.12, 0.13, 0.15, 0.14, 0.13],
      ],
    },
    wet: {
      alt: [0, 3048, 6096, 9144, 10973, 13000, 15240, 18000],
      mach: [0, 0.4, 0.8, 0.95, 1.1, 1.5, 2.0, 2.15],
      v: [
        [0.86, 0.95, 1.15, 1.21, 1.16, 1.02, 0.80, 0.70],
        [0.67, 0.74, 0.94, 1.02, 1.06, 1.04, 0.88, 0.78],
        [0.50, 0.55, 0.73, 0.80, 0.87, 0.97, 0.92, 0.85],
        [0.36, 0.40, 0.52, 0.59, 0.66, 0.80, 0.86, 0.82],
        [0.28, 0.30, 0.37, 0.43, 0.52, 0.69, 0.80, 0.77],
        [0.20, 0.23, 0.29, 0.33, 0.39, 0.50, 0.58, 0.56],
        [0.14, 0.16, 0.20, 0.23, 0.27, 0.35, 0.41, 0.39],
        [0.09, 0.10, 0.13, 0.15, 0.18, 0.23, 0.27, 0.25],
      ],
    },
    idle: 0.06, idleMach: 0.6, idleFloor: 0.12, thrustExp: 1.5,
    n1Idle: 0.65, n1Max: 1.0,                      // idle 65 % rpm [K1]
    accel: [0.13, 0.36], decel: [0.18, 0.4],       // idle → MIL ≈ 5 s at best [K1]
    abDelay: 1.2, abRate: 0.45,                    // light-off within 3 s [K1]
    // the document has no SFC: ESTIMATE from the engine's usual catalogue figures (≈ 0.84 lb/lbf/h MIL, 1.965 MAX):
    // 0.84 / 3600 / 9.807 = 2.38e-5 kg/(N·s)
    tsfc: 2.38e-5, tsfcMach: 0.35, tsfcAB: 1.185e-4, ffIdle: 0.085,   // idle 363 – 680 kg/h per engine [K1]
    thrustLineY: 0,
  },

  // track 5.46 m, wheelbase 7.10 m; main axle 1.36 m behind 25 % MAC [K1][K3][K5]. The CG here (the model's origin) is at
  // 29 % MAC, 0.20 m behind it: the mains 1.16 m aft, the nose wheel 5.94 m ahead
  gear: {
    staticCompression: 0.12, bumpStop: 0.22, stroke: 0.30, damping: 0.8, extendTime: 6, retractTime: 6,
    steerMax: 45, steerPedal: 8, rollingFriction: 0.025, rollingFrictionGrass: 0.07, brakeFriction: 0.40,
    lateralFriction: 0.7, breakaway: 0.02, maxSink: 6.0,
    tipsOver: true,   // it stands wide and does not go over, but a key's whole pedal at speed swung it round (half a second at 125 kt: 23°, 58 m aside) (_pedalShare, src/flight/fixedwing.js)
  },
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -1.95, z: -5.94 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -2.73, y: -1.95, z: 1.16 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 2.73, y: -1.95, z: 1.16 } },
  ],
  structure: {
    tail: { z: 6.6, strikeDeg: 14 },
    nose: { z: -9.5, height: 1.4 },
    belly: { z: 0, height: 0.85 },
    wingtip: { x: 5.85, z: 2.0, height: 1.9 },
    top: { height: 5.0, z: 8.0 },
    maxTouchdownBank: 18,
  },

  fcs: {
    law: 'fighter',
    // +7.6 g at 19 t subsonic, −3 [K1]. Gear / flaps down: 0 … +2 g is the limit [K1]; nMaxFlaps is the stick's gain there
    // (the wing gives at most ≈ 1.3 g at approach speed, 2.5 g at the 250 kt limit), 5 as the NF-5's: enough for a flare
    nMax: 7.5, nMin: -3, nMaxFlaps: 5, nMinFlaps: 0,
    alphaLimit: 26, alphaMin: -8, alphaHoldMargin: 5,
    alphaCapMargin: 4,             // the g command stops at ≈ 18° (≈ 25.5 units), wing rock starts at 27 units [K1]
    // the real pedal shaker works at 22.3 units (≈ 15°, [K1]): a hard turn would warn all the time. As for the NF-5 the
    // warning comes just ahead of the stall
    stallWarner: true, shakerCL: 0.99,
    Ka: 2.0, KaBoost: 1.6, Kq: 5, Kg: 0.8, qMax: 0.45, pitchExpo: 0.4,
    rollRateMax: 200, rollRateGear: 70,   // no published figure: ≈ 200–225°/s from Clδa / Clp [K3] at 350–450 kt (derived)
    rollExpo: 0.6, Kp: 4.5,
    betaMax: 6, Kb: 1.6, Kr: 3,
    rates: { elevator: 1.6, aileron: 2.2, rudder: 2.5 },
    trimRange: null, takeoffTrim: 0,
    rotRate: 4, blendTime: 2.0,
    cpRef: 4,
  },
  limits: { vmo: 750 * KT, mmo: 2.0, vle: 250 * KT, vfeAuto: 250 * KT, nMax: 7.5 },   // [K1]
  autopilot: { vsMax: 50, bankMax: 45, rollRate: 25, athrMax: 1.0, Kgamma: 1.0, flareHeight: 10, flareSink: 1.2, flareTau: 5, retardHeight: 4 },
  autobrake: { landing: 'LO', decel: { LO: 2.5 } },   // no such system in the aircraft: the light braking of the autopilot after its landing

  // approach 149 kt at 16,329 kg, 19.2 units, slats and flaps, gear down; ∝ √W: 136 kt at 13,608, 168 at 20,865 [K1]:
  // the flown speed, the game's VAPP = 1.10 VS1g + 5 kt. vRef: the lower edge of it (1.08 VS1g),
  // below which the player should add thrust.
  // Nose wheel off at 125 kt, lift-off at 157 kt at 19,051 kg with the CG at 29 % MAC (112 / 148 kt at 33 %) [K1]
  vSpeedMass: 16329,
  vRotate: 115.5 * KT, v2: 148 * KT, vRef: 140 * KT, vlsFactor: 1.10,
  cruiseSpeed: 250, cruiseMach: 0.88, cruiseAltitude: 10000,
  maxMach: 2.04, maxMachSeaLevel: 1.05,
  serviceCeiling: 16000,
  spawnSpeed: 180,
  published: {
    maxMach: 2.04,                       // 11 km, 19,403 kg [K1] (read); the 2020's plate: 2,370 km/h ≈ M2.2 [K9]
    climbRateFpm: 41250,                 // sea level, MAX, 18,778 kg [K5]; the 2020's plate 210 m/s [K9]
    takeoffRollAB: [533, 759],           // 19,051 kg [K1] / 21,243 kg [K5]
    // no stall speed in the document. Derived: flaps-down CLmax = the approach's CL 0.91 (149 kt, 19.2 units [K1]) × the
    // tunnel ratio CL(24°) / CL(12°) of the slatted wing, 1.10 / 0.77 [K2], less the flaps' fading → ≈ 1.18
    stallSpeedsKt: { mass: 16329, 'İNİŞ': 130 },
    serviceCeiling: [15850, 16670],      // [K1] (read) / [K5]
    // test targets of tests/fixedwing.test.mjs; the published points themselves: tests/f4.test.mjs
    test: {
      takeoffRoll: [480, 700], vr: '≈125 / 157 (19.1 t, 29 % MAC)',
      psSL: [28000, 44000], psNote: '41,250 ft/min (best climb, 18.8 t [K5])',
      climb: [37000, 44000],
      maxMachHi: [1.94, 2.12], maxMachHiNote: 'M2.04 @ 11 km (19.4 t, [K1])',
      maxMachSL: [1.0, 1.12], maxMachSLNote: 'M1.0–1.1 [K1]',
      speedbrake: [1.6, 3.6], speedbrakeNote: 'ΔCD ≈ 0.035 (estimate)',
      abFuel: [28000, 37000],            // 2 × 79.6 kN × 1.965 lb/lbf/h ≈ 31.9 t/h (estimate, spec engine.tsfcAB)
      releaseSecs: 8, handsOffKt: 165, approachKts: [150, 165, 180],
    },
  },
};
