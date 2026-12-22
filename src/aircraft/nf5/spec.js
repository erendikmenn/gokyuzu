// Canadair NF-5A 2000 (Northrop F-5A licence build, 2 × Orenda J85-CAN-15) of the Türk Yıldızları (134 Filo, Konya)
// flight-model data. SI units (speeds IAS unless noted). Source codes [K..] → docs/aircraft/akrobasi.md "Kaynaklar".
//
// Control law. The real F-5 has mechanical (hydraulically boosted) controls with a pitch + yaw damper (SAS, gains
// scheduled with dynamic pressure [K7]); no FBW, no g or AoA limiter. The model uses the 'fighter' law anyway: in this
// engine 'conventional' is the airliner law (stick authority capped by pullG, wing leveller, stabilizer trim), tuned for
// 1.5–2.5 g yokes; driven by a keyboard or a touch stick it can neither fly a 6 g display loop repeatably nor stop at
// +7.33 g. The fighter law's g command (nMax = the F-5's +7.33 / −3 g design limits [K21][K11]) stands in for a display
// pilot flying to the limits, its roll-rate command for the SAS-damped roll (≈ 220°/s, below the F-16's 308). Unlike the
// F-16 the AoA cap sits above the stall: full aft stick past half travel drives the wing beyond CLmax (the F-5 stalls,
// wing rock and nose slice, recovers when released) — the g command alone stays 4° below the stall (alphaCapMargin,
// fixedwing-fcs.js aG), and the stall warning (stallWarner) comes ahead of the stall (docs/flight/stall.md).
const KT = 0.514444;

export default {
  id: 'nf5',
  category: 'fighter',
  name: 'NF-5A 2000 Freedom Fighter',
  engines: 2,
  abDetent: 0.9,                 // single power lever per engine: MIL at the detent, AB above [K16]

  // length NF-5A 14.36 m [K13]; span over the tip tanks 7.87 m (Türk Yıldızları figure [K11]; 7.70 m clean [K1]);
  // height 4.02 m [K11]; S = 15.79 m² (170 ft²), MAC 2.356 m (7.73 ft) [K1][K2][K14]
  length: 14.36, span: 7.87, height: 4.02, wingArea: 15.79, chord: 2.356, fuselageRadius: 0.75,

  // empty 4,010 kg [K13][K14]; MTOW 9,900 kg [K14] (KLu 9,990 [K13]); internal fuel 2,207 L [K5] × 0.775 kg/L (JP-4)
  // ≈ 1,710 kg. The tip tanks carry the display-smoke liquid, not fuel [K15][K11]. typical = empty + pilot + full
  // internal fuel + ~180 kg of smoke liquid ≈ 6,000 kg (published display weight 6,663 kg [K11])
  mass: { empty: 4010, typical: 6000, mtow: 9900, fuelCapacity: 1710, fuelTypical: 1710 },
  // ESTIMATE: no open F-5A/NF-5 inertia table is legible (NASA CR-96008 [K7] OCR unreadable). Scaled from the F-5F
  // (5,874 kg: Ix 6,295, Iy 74,208, Iz 78,468 kg·m² [K4]): pitch / yaw × (14.38 / 15.65)² for the shorter fuselage,
  // all × 6,000 / 5,874; roll + 3 % for the tip-tank liquid
  inertia: { mass: 6000, roll: 6630, pitch: 64000, yaw: 67700 },

  aero: {
    // AR = 7.87² / 15.79 = 3.92 (3.75 clean [K1]), Λc/4 24° [K1], t/c 4.8 % (NACA 65A004.8 [K2]):
    // DATCOM / Helmbold CLα ≈ 2πA / (2 + √(4 + A²(1 + tan²Λc/2))) ≈ 3.6 /rad, ≈ 3.5 with the fuselage
    CLalpha: 3.5, alpha0: -0.6,    // (.65)50 camber + 1 % leading-edge droop [K2]
    CLalphaMach: { x: [0, 0.6, 0.9, 1.0, 1.2, 1.5, 2.0], y: [1, 1.04, 1.14, 1.12, 0.96, 0.82, 0.66] },
    // CLmax: no number in the open sources [K2]. Back-computed from the flaps-down stall, 128 KIAS (147 mph) [K5], at the
    // combat weight 5,206 kg [K5]: CL = 5,206 × 9.807 / (½ · 1.225 · 65.85² · 15.79) = 1.22 with LEF 23° / TEF 20° [K2].
    // Clean (flaps up) = 1.22 − 0.22 (the 'İNİŞ' detent's ΔCLmax below) = 1.00 → clean VS1g ≈ 141 kt at 5.2 t
    CLmax: 1.0, CLmaxMach: { x: [0.3, 0.6, 0.9, 1.2, 1.6], y: [1, 0.95, 0.86, 0.76, 0.64] },
    stallRound: 8, stallRoundNeg: 5, postStallDrop: 0.85, CLmin: -0.85, CD90: 1.8,
    // CD0: Northrop's drag data (NOR-64-2) is not public [K20]; Vallone's estimate [K22]: ≈ 0.02 subsonic rising to
    // ≈ 0.04 near M1.1, falling slowly beyond. Tuned so the model flies M1.40 level at 36,000 ft with max AB [K5][K9]
    CD0Mach: { x: [0, 0.6, 0.8, 0.88, 0.95, 1.0, 1.05, 1.1, 1.2, 1.4, 1.6, 2.0], y: [0.0200, 0.0200, 0.0205, 0.0225, 0.029, 0.037, 0.040, 0.0405, 0.039, 0.035, 0.033, 0.031] },
    oswald: 0.78, KMach: { x: [0, 0.8, 1.0, 1.2, 1.5, 2.0], y: [1, 1.05, 1.25, 1.6, 2.1, 2.8] },
    suction: [10, 30],
    // speedbrakes: two ventral petals ahead of the main gear; F-5E: 45°, 0.57–0.60 m² [K4] (no F-5A figure):
    // CN ≈ 1.0 at 45° × sin 45° × 0.6 m² ≈ 0.42 m², + interference → ΔCD ≈ 0.03 on 15.79 m²
    gearCD: 0.03, speedbrakeCD: 0.03, groundEffectLift: 0.12,
    Cm0: 0, CmalphaMach: { x: [0, 0.8, 0.95, 1.1, 1.4, 2.0], y: [-0.10, -0.12, -0.22, -0.50, -0.60, -0.50] }, Cmalpha: -0.10,
    // all-moving stabilator, NACA 65A004, 5.48 m², 4° anhedral [K2]; long tail arm (≈ 2.4 MAC): strong pitch damping
    Cmq: -8, CmdeMach: { x: [0, 0.9, 1.2, 2.0], y: [0.55, 0.6, 0.42, 0.3] }, Cmde: 0.55,
    CmStall: -0.25, CmHighAlpha: { alpha: 32, k: -0.6 },
    Clb: -0.07, Clp: -0.32, Clr: 0.10, Clda: 0.055, CldaMach: { x: [0, 1.0, 1.5, 2.0], y: [1, 0.8, 0.55, 0.4] }, Cldr: -0.012, ClpStallLoss: 0.6,
    // fin 3.83 m² exposed [K2] on 15.79 m²: strong directional stability; dies at high AoA (F-5 nose slice)
    Cnb: 0.18, CnbAlpha: 22, CnbHighAlphaLoss: 0.75, Cnr: -0.38, Cnp: -0.03, Cndr: 0.07, Cnda: -0.004,
    CYb: -1.0, CYdr: 0.15,
  },

  // LEF / TEF (NF-5: electric, synchronised, thumb switch on the throttle [K10][K21]). The engine's fighter flap logic
  // has two positions (fixedwing.js: up, or full with the gear handle down / the alternate-flap keys below vfeAuto);
  // full = LEF 23° / TEF 20° [K2], the take-off and landing setting. The intermediate manoeuvre setting is not modelled.
  flapDetents: [
    { label: 'YUKARI', value: 0, slats: 0, dCL: 0, dCLmax: 0, dCD: 0, dCm: 0, vfe: 0 },
    { label: 'İNİŞ', value: 1, slats: 1, dCL: 0.15, dCLmax: 0.22, dCD: 0.03, dCm: -0.03, vfe: 300 * KT, time: 3 },
  ],
  takeoffFlapIndex: 0, landingFlapIndex: 1,
  speedbrakeTime: 1.5,

  engine: {
    // per engine, J85-CAN-15: 13.01 kN (2,925 lbf) MIL, 19.13 kN (4,300 lbf) max AB, SL static [K11][K17][K3b]
    thrust: 13010, thrustAB: 19130,
    // a pure turbojet (pressure ratio 6.9, 20 kg/s [K16]): more ram recovery with Mach than the F110's turbofan,
    // fixed-geometry inlets (losses above M1.3)
    dry: {
      alt: [0, 3000, 6000, 9000, 11000, 13000, 15000, 18000],
      mach: [0, 0.4, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0],
      v: [
        [1.00, 0.97, 1.03, 1.08, 1.08, 1.00, 0.88, 0.78],
        [0.79, 0.78, 0.85, 0.91, 0.94, 0.92, 0.84, 0.76],
        [0.61, 0.61, 0.68, 0.73, 0.77, 0.78, 0.73, 0.67],
        [0.45, 0.46, 0.52, 0.56, 0.60, 0.62, 0.60, 0.56],
        [0.33, 0.34, 0.38, 0.41, 0.43, 0.44, 0.42, 0.39],
        [0.22, 0.23, 0.25, 0.27, 0.29, 0.30, 0.29, 0.27],
        [0.13, 0.14, 0.16, 0.17, 0.18, 0.19, 0.18, 0.17],
        [0.08, 0.09, 0.10, 0.11, 0.12, 0.12, 0.12, 0.11],
      ],
    },
    wet: {
      alt: [0, 3000, 6000, 9000, 11000, 13000, 15000, 18000],
      mach: [0, 0.4, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0],
      v: [
        [1.00, 1.05, 1.18, 1.24, 1.24, 1.16, 1.02, 0.90],
        [0.80, 0.84, 0.97, 1.05, 1.10, 1.10, 1.00, 0.90],
        [0.62, 0.66, 0.78, 0.86, 0.92, 0.96, 0.92, 0.84],
        [0.46, 0.49, 0.57, 0.62, 0.66, 0.67, 0.64, 0.60],
        [0.33, 0.35, 0.41, 0.45, 0.48, 0.49, 0.47, 0.44],
        [0.23, 0.24, 0.28, 0.31, 0.32, 0.33, 0.32, 0.30],
        [0.14, 0.15, 0.17, 0.19, 0.21, 0.22, 0.21, 0.19],
        [0.08, 0.09, 0.11, 0.12, 0.12, 0.13, 0.12, 0.12],
      ],
    },
    idle: 0.07, idleMach: 0.4, idleFloor: 0.18, thrustExp: 1.6,
    n1Idle: 0.68, n1Max: 1.0, accel: [0.16, 0.5], decel: [0.22, 0.5],   // idle → MIL ≈ 3.5 s (no source, F-16 like)
    abDelay: 0.4, abRate: 0.6,
    // SFC MIL ≈ 1.0 lb/lbf/h [K18] (1.26 [K19]): 1.0 / 3600 / 9.807 = 2.83e-5 kg/(N·s); max AB ≈ 2.22 lb/lbf/h [K18][K19]
    tsfc: 2.83e-5, tsfcMach: 0.3, tsfcAB: 1.15e-4, ffIdle: 0.05,
    thrustLineY: 0,
  },

  // track 3.35 m, wheelbase 4.67 m [K9]; NF-5A two-position nose leg (+3° on the take-off roll [K12]) not modelled.
  // Main wheels 1.20 m aft of the CG (station 8.95 m from the pitot tip): read off a beam-on photo of a Türk Yıldızları
  // NF-5B with the gear down (Wikimedia Commons, "Canadair NF-5B of the Turkish Stars, 2008 Royal International Air
  // Tattoo"; only measured, not distributed), scaled by its wheelbase 5.94 m [K9]: main wheels 5.4 m ahead of the nozzle
  // exit. Assumed (not checked against a drawing): the F-5A shares the B's main-gear station and aft fuselage, so the
  // A's nose wheel is 4.67 m ahead of the mains. No published F-5A gear station or tail-strike angle was found.
  gear: {
    staticCompression: 0.1, bumpStop: 0.18, stroke: 0.22, damping: 0.75, extendTime: 4, retractTime: 4,
    steerMax: 35, steerPedal: 8, rollingFriction: 0.02, rollingFrictionGrass: 0.06, brakeFriction: 0.45,
    lateralFriction: 0.7, breakaway: 0.02, maxSink: 4.5,
  },
  contacts: [
    { name: 'contact_nose', kind: 'nose', position: { x: 0, y: -1.35, z: -3.47 } },
    { name: 'contact_main_L', kind: 'main', position: { x: -1.675, y: -1.35, z: 1.20 } },
    { name: 'contact_main_R', kind: 'main', position: { x: 1.675, y: -1.35, z: 1.20 } },
  ],
  structure: {
    // the lowest aft point: the nozzle lip, 1.035 m above the ground at the exit (z 6.61, the model's), 5.41 m behind the
    // main wheels: tail down at 10.8° with the struts at their static load (the stabilator tips follow at 11.5°; the
    // beam-on photo, gear unloaded in the air, gives ≈ 16°)
    tail: { z: 6.61, strikeDeg: 10.8 },
    // stabilator tip undersides (±2.14, −0.403, 5.864 in the model, zero deflection): 0.947 m over the ground 4.664 m
    // behind the main wheels, 11.47° wings level; in a 4° bank the low tip touches at ≈ 9.7°, before the nozzle
    tailTips: { x: 2.14, z: 5.864, strikeDeg: 11.47 },
    nose: { z: -7.9, height: 1.1 },
    belly: { z: 0, height: 0.6 },
    wingtip: { x: 3.93, z: 1.4, height: 1.3 },
    top: { height: 4.02, z: 4.8 },
    maxTouchdownBank: 25,
  },

  fcs: {
    law: 'fighter',
    nMax: 7.33, nMin: -3, nMaxFlaps: 5, nMinFlaps: -1,   // +7.33 / −3 g [K21][K11]
    alphaLimit: 26, alphaMin: -8, alphaHoldMargin: 4,
    alphaCapMargin: 4,             // the g command stays 4° below the stall; the stick past half travel goes beyond (fixedwing-fcs.js aG)
    // stall warning ahead of the stall (HUD STALL, buffet sound, camera shake), not only once stalled as for the FBW
    // jets: at CL = 0.99 CLmax (2.0–2.5° below the stall AoA, with Mach), above the g command's cap (stall − 4°, CL ≈
    // 0.97 CLmax), off 1° lower, with an AoA-rate lead (fixedwing.js _updateWarnings): a hard turn on half stick
    // stays quiet, a fast full pull warns ≈ 0.5 s before the stall — it stands in for the heavy pre-stall buffet the
    // F-5 pilot feels
    stallWarner: true, shakerCL: 0.99,
    Ka: 2.0, KaBoost: 2.0, Kq: 6, Kg: 0.8, qMax: 0.55, pitchExpo: 0.55,
    rollRateMax: 220, rollRateGear: 90, rollExpo: 0.6, Kp: 6,
    betaMax: 6, Kb: 1.8, Kr: 3.5,
    rates: { elevator: 2.2, aileron: 2.6, rudder: 3 },
    trimRange: null, takeoffTrim: 0,
    // rotation ≤ 4°/s per full stick on the ground and a 2 s blend to the air law after lift-off: a full keyboard pull
    // at VR lifts off without the nozzle touching (a faster pitch-up just after lift-off drops the tail, see
    // tests/nf5-tail.test.mjs)
    rotRate: 4, blendTime: 2.0,
    cpRef: 5,
  },
  // dive limit 710 KIAS / M1.72 [K9][K20]; gear limit (no open figure) as the F-16's
  limits: { vmo: 710 * KT, mmo: 1.5, vle: 260 * KT, vfeAuto: 260 * KT, nMax: 7.33 },
  autopilot: { vsMax: 50, bankMax: 45, rollRate: 25, athrMax: 1.0, Kgamma: 1.2, flareHeight: 8, flareSink: 1.0, flareTau: 5, retardHeight: 4 },
  autobrake: { landing: 'LO', decel: { LO: 2.5 } },   // no such system in the aircraft: the light braking of the autopilot after its landing

  vSpeedMass: 5500,
  // touchdown ≈ 130 kt [K8]; NF-5 landing speed 140 kt [K13]
  vRotate: 140 * KT, v2: 165 * KT, vRef: 150 * KT, vlsFactor: 1.22,
  cruiseSpeed: 260, cruiseMach: 0.87, cruiseAltitude: 10000,   // economic cruise M0.87 [K9]
  maxMach: 1.4, maxMachSeaLevel: 1.05,
  serviceCeiling: 15240,         // > 50,000 ft [K9] (F-5A 50,500 ft [K5]; NF-5 14,500 m [K13])
  spawnSpeed: 160,
  published: {
    maxMach: 1.4,                // at 36,000 ft [K5][K9] (M1.35 from Northrop drag data [K20], NF-5 M1.48 [K13])
    climbRateFpm: 28700,         // sea level [K9] (28,600 [K8], 30,400 [K5])
    takeoffRollAB: [700, 900],   // F-5A 808 m at 6,204 kg [K9]
    stallSpeedsKt: { mass: 5206, 'İNİŞ': 128 },   // flaps down [K5]
    serviceCeiling: [14500, 15500],   // [K13] / [K9]
    // test targets of tests/fixedwing.test.mjs (the F-16 / F-22 keep theirs in the test)
    test: {
      takeoffRoll: [600, 950], vr: '≈140 / 155–165',
      psSL: [20000, 36000], psNote: '≈28,700 ft/min (best climb, [K9])',
      maxMachHi: [1.33, 1.5], maxMachHiNote: 'M1.40 @ 36 kft (1.35–1.48)',
      maxMachSL: [0.95, 1.15], maxMachSLNote: '≈M1.0–1.07 (710 KIAS limit)',
      speedbrake: [1.8, 3.6], speedbrakeNote: 'ΔCD ≈ 0.03 (ventral petals, F-5E 45° 0.6 m²)',
      abFuel: [7000, 10500],      // 2 × 4,300 lbf × 2.22 lb/lbf/h ≈ 8.7 t/h
      releaseSecs: 6, handsOffKt: 165, approachKts: [155, 170, 185],   // (approach ≈ 150–170 kt: touchdown 130–140 kt [K8][K13])
    },
  },
};
