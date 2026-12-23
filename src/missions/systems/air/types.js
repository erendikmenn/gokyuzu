// What other aircraft can do (src/missions/systems/air/craft.js): one flat table per type, SI units and degrees. Mass, wing
// area, thrust and g limits are published figures; the drag polar, the largest lift and the hands' speed are estimates (e),
// set so that the sustained turn, the climb and the cruise come out near the published ones (tests/missions-air.test.mjs).
//   mass kg · S wing m² · span, length m · T thrust at sea level, N, all engines, without the burner; ab with it
//   lapse  T ∝ σ^lapse · ram  T ∝ 1 − ram·Mach (high-bypass engines lose thrust with speed)
//   cd0, k drag polar · mcr drag rise from this Mach · cdw its size over the next 0.2 Mach · brake speedbrake drag
//   clmax largest lift clean, clflap with flaps · cla lift per radian · a0 pitch attitude at zero lift, deg
//   g normal, gmax structural limit · gon g per second · bank largest bank an airliner uses (none: rolls freely, may pull inverted)
//   roll deg/s at speed · kphi 1/s bank error → roll rate · tp s, pacc deg/s² roll inertia · tn s the g follows the stick
//   kturn 1/s heading error → turn rate · kh 1/s height error → climb · kvs 1/s · kv 1/s speed error → acceleration
//   cg m the wheels hang below the centre of gravity · liftf lift the flaps add at the same attitude · gearT s the gear takes · nose deg raised for take-off
//   level g kept for levelling off · climb steepest path, deg (a brain may ask for more) · spool s · kt an everyday true airspeed · agl m kept above the ground
const FIGHTER = { lapse: 0.7, ram: -0.12, mcr: 0.88, cdw: 0.024, brake: 0.08, gon: 4.5, bank: 0, kphi: 3, tp: 0.12, pacc: 700, tn: 0.14, kturn: 0.55, kh: 0.3, kvs: 0.9, kv: 0.35, level: 0.45, climb: 35, spool: 0.6, agl: 150, a0: 0.5, liftf: 0.45, gearT: 5, nose: 11, cg: 1.93 };
const AIRLINER = { lapse: 0.9, ram: 0.36, mcr: 0.8, cdw: 0.12, brake: 0.03, gon: 0.25, bank: 27, kphi: 0.6, tp: 0.55, pacc: 12, tn: 0.45, kturn: 0.11, kh: 0.09, kvs: 0.4, kv: 0.1, level: 0.08, climb: 6, spool: 2.2, agl: 500, a0: -1, liftf: 0.9, gearT: 10, nose: 9, cg: 3.92 };

export const TYPES = {
  // F-16C Block 50: 17,155 / 29,500 lbf (F110-GE-129), 300 ft², 9 g; 12 t: two missiles, half its fuel
  f16: { ...FIGHTER, mass: 12000, S: 27.87, span: 9.96, length: 15.03, T: 76300, ab: 131000, cd0: 0.0185, k: 0.117, clmax: 1.6, clflap: 1.75, cla: 3.9, g: 5, gmax: 9, roll: 240, kt: 420 },
  // F-4E: 2 × 11,870 / 17,845 lbf (J79-GE-17), 530 ft², slats
  f4: { ...FIGHTER, mass: 18800, S: 49.2, span: 11.71, length: 19.2, T: 105600, ab: 158800, cd0: 0.0224, k: 0.17, clmax: 1.25, clflap: 1.45, cla: 3.2, g: 4.5, gmax: 7.5, roll: 160, pacc: 450, gon: 3.5, kphi: 2.4, tp: 0.18, tn: 0.2, kturn: 0.45, spool: 0.9, kt: 420 },
  // A320neo: 2 × 120.6 kN (LEAP-1A26), 122.6 m²; 64 t
  a320neo: { ...AIRLINER, mass: 64000, S: 122.6, span: 35.8, length: 37.57, T: 241200, ab: 0, cd0: 0.0185, k: 0.0386, clmax: 1.5, clflap: 2.7, cla: 5.6, g: 1.25, gmax: 2.5, roll: 5, kt: 440 },
  // B737-800: 2 × 117 kN (CFM56-7B26), 124.6 m²; 62 t
  b737: { ...AIRLINER, mass: 62000, S: 124.6, span: 35.79, length: 39.5, T: 234000, ab: 0, cd0: 0.019, k: 0.041, clmax: 1.5, clflap: 2.8, cla: 5.5, g: 1.25, gmax: 2.5, roll: 5, kt: 440 },
  // twin turboprop of the ten-seat class (12,500 lb, 303 ft², 2 × 850 shp; thrust: 82 % of the shaft power at 270 kt) (e)
  prop: { ...AIRLINER, lapse: 0.6, ram: 0.6, mcr: 0.6, mass: 5200, S: 28.2, span: 16.6, length: 13.3, T: 12200, ab: 0, cd0: 0.026, k: 0.042, clmax: 1.6, clflap: 2.4, cla: 5.3, g: 1.5, gmax: 3.3, bank: 40, roll: 14, pacc: 40, kphi: 0.9, tp: 0.35, tn: 0.3, kturn: 0.16, kvs: 0.6, climb: 9, spool: 1, kt: 230, agl: 250, liftf: 0.6, gearT: 5, cg: 2.0 },
  // unmanned aircraft of the 12 m class: 650 kg, 100 hp (e)
  uav: { ...AIRLINER, lapse: 0.5, ram: 0, mcr: 0.6, mass: 650, S: 10, span: 12, length: 6.5, T: 1900, ab: 0, cd0: 0.03, k: 0.035, clmax: 1.4, clflap: 1.6, cla: 5.4, g: 1.5, gmax: 3, bank: 35, roll: 20, pacc: 60, kphi: 1, tp: 0.3, tn: 0.3, kturn: 0.2, climb: 8, spool: 0.8, kt: 80, agl: 120, cg: 1.1 },
  // subsonic cruise missile, as flown by a target drone: Mach 0.7 at low level (e)
  cruise: { ...AIRLINER, lapse: 0.8, ram: 0.1, mcr: 0.85, mass: 1300, S: 1.7, span: 2.7, length: 6, T: 4600, ab: 0, cd0: 0.032, k: 0.08, clmax: 1.1, clflap: 1.1, cla: 4, g: 2, gmax: 4, bank: 60, roll: 60, pacc: 250, kphi: 2, tp: 0.15, tn: 0.15, gon: 2, kturn: 0.4, kh: 0.35, kvs: 1.2, level: 0.4, climb: 15, spool: 0.6, kt: 450, agl: 45 },
};
