// Engine and cockpit layers shared by the fighters. The loops come from tools/audio/gen_fighters.py; their references are
// shaft speeds, so every tone follows its shaft on one line through the crossfades (rate = n / reference).
import { band, clamp, db, lin, linDb, xfade } from '../util.js';

export const WHINE_REFS = [0.30, 0.62, 0.95];   // fan speed (sound scale) at which whine_lo/mid/hi were synthesised
const ROAR_REFS = [0, 0.93];                    // power of roar_lo / roar_hi
const GUST = [2, 3.5];                           // uneven roar at full power (dB, close by and from 300 m on; index.js em.gust)
const CORE_REF = 0.7;
const CABIN_REF = 0.85;                         // … and of cabin, the engine's lines in the airframe
// the scale idles at 0.30, a turbofan's fan does not turn that slowly (gen_fighters.py fan_speed)
const fan = (n1, idle) => (idle == null ? n1 : idle + (n1 - WHINE_REFS[0]) * (1 - idle) / (1 - WHINE_REFS[0]));
const bleed = (s) => { let k = 0; for (const e of s.eng) k = Math.max(k, e.on * e.lit); return k; };      // (the air conditioning lives on the engines' air)
const n2 = (n1, idle) => idle + (1 - idle) * n1;
// The jet grows by some 40 dB from idle to full power, the shaft tones by far less: abeam and behind it covers them (with
// them at the jet's level no crackle was left there), only ahead the inlet stays audible. (One object, no garbage.)
const covered = (d, o = { ...d }) => (s, e) => { const k = linDb(e.pow, 0.35, 1, 0, -12); o.side = d.side * k; o.rear = d.rear * k; return o; };
// … and what they leave free abeam the jet itself fills, so that full power stays louder than an airliner's from there, too
const jet = (up) => (s, e) => linDb(e.pow, 0.3, 1, 0, up * (1 - 0.6 * e.ab));      // (the burner has a layer of its own)

/**
 * dir   own folder under assets/audio
 * o     whine    folder of the fan / shaft and core loops when the engine is one of another aircraft's (KAAN: the F-16's F110)
 *       refs     turbojet: speeds of the three shaft loops; there is no second shaft, so no core loop
 *       whineMilDb  level of the inlet tones at full power (dB)
 *       fanIdle  speed of the fan at idle (share of full); cabinDb: the engine's lines in the cockpit
 *       howl     J79: level (dB) of the nozzle howl
 *       abeamDb  what the jet gains abeam towards full power (dB)
 *       inlet    directivity of the inlet tones (S-shaped ducts hide the fan from ahead)
 *       idleDb   the engine outside at idle, against full power (dB)
 *       intDb    all of the engine and the air conditioning in the cockpit, louder or softer (dB)
 *       cabin    folder of the ECS and breathing loops ('f16' | 'f22'); ecsRate shifts their tone
 */
export function fighterEngineLayers(dir, o = {}) {
  const ab = o.abDb ?? 6, mil = o.milDb ?? -1.5, refs = o.refs ?? WHINE_REFS, tones = o.whine ?? dir, cabin = o.cabin ?? 'f16';
  const inlet = o.inlet ?? { front: 1, side: 0.65, rear: 0.45 }, whineDb = o.whineDb ?? 0, whineInt = o.whineIntDb ?? -10, abeam = o.abeamDb ?? 3, fanIdle = o.fanIdle, idle2 = o.n2Idle ?? 0.62;
  const at = (d) => db(d + (o.intDb ?? 0)), out = (d) => (s, e) => db(d) * linDb(e.pow, 0, 0.7, o.idleDb ?? 0, 0);
  return [
    ...['lo', 'mid', 'hi'].map((n, i) => ({
      id: `whine_${n}`, file: `${tones}/whine_${n}`, emitter: 'eng', perEngine: true, dir: covered(inlet), ext: out(whineDb), int: at(whineInt),
      gain: (s, e) => e.on * xfade(e.n1s, refs, i) * linDb(e.pow, 0, 1, o.whineIdleDb ?? -9, o.whineMilDb ?? -6), rate: (s, e) => clamp(fan(e.n1s, fanIdle) / fan(refs[i], fanIdle), 0.25, 2.2),
    })),
    ...(o.refs ? [] : [{ id: 'whine_core', file: `${tones}/core`, emitter: 'eng', perEngine: true, dir: covered({ front: 1, side: 0.8, rear: 0.7 }),
      ext: out(whineDb), int: at(whineInt), gain: (s, e) => e.on * linDb(e.pow, 0, 1, o.coreIdleDb ?? -11, -18), rate: (s, e) => n2(e.n1s, idle2) / n2(CORE_REF, idle2) }]),
    ...(o.howl == null ? [] : [{ id: 'whine_howl', file: `${dir}/howl`, emitter: 'eng', perEngine: true, dir: { front: 0.5, side: 0.9, rear: 1 },
      ext: 1, int: at(-14), gain: (s, e) => e.on * e.lit * db(o.howl) * band(e.pow, 0.04, 0.22, 0.5, 0.8) * (1 - e.ab), rate: (s, e) => 0.8 + 0.5 * e.pow, tau: 0.2 }]),
    { id: 'roar_lo', file: `${dir}/roar_lo`, emitter: 'eng', perEngine: true, dir: 'rear', ahead: true, abeam: jet(abeam), ext: out(0), int: at(o.roarIntDb ?? -12),
      gain: (s, e) => e.on * e.lit * xfade(e.pow, ROAR_REFS, 0) * linDb(e.pow, 0, 0.8, o.roarIdleDb ?? -10, -3),
      rate: (s, e) => 0.94 + 0.12 * e.pow, lp: (s, e) => 2500 + 12000 * e.pow },
    // twice the same file, one slower than the other: their swells never meet the same way, so the loop is not recognised every 6 s
    ...[1, 0.87].map((k, i) => ({ id: i ? 'roar_hi_2' : 'roar_hi', file: `${dir}/roar_hi`, emitter: 'eng', perEngine: true, dir: 'rear', ahead: true, gust: GUST, abeam: jet(abeam), ext: db(-0.5), int: at((o.roarIntDb ?? -12) - 3),
      gain: (s, e) => e.on * e.lit * xfade(e.pow, ROAR_REFS, 1) * linDb(e.pow, 0.2, 1, -10, mil) * (1 + 0.2 * e.ab),
      rate: (s, e) => k * (0.9 + 0.1 * e.pow + 0.03 * e.ab) })),
    ...[1, 0.87].map((k, i) => ({ id: i ? 'ab_2' : 'ab', file: `${dir}/ab`, emitter: 'eng', perEngine: true, dir: 'rear', ahead: true, gust: GUST, ext: db(-3), int: at((o.abIntDb ?? -9) - 3),
      gain: (s, e) => (e.ab > 0.01 ? e.on * e.lit * linDb(e.ab, 0, 1, ab - 10, ab) : 0), rate: (s, e) => k * (0.95 + 0.07 * e.ab), tau: 0.12 })),
    { id: 'rumble', file: `${dir}/rumble`, emitter: 'eng', perEngine: true, dir: 'rear', ext: db(-13), int: at(o.rumbleIntDb ?? -9),
      intPath: 'direct', gain: (s, e) => e.on * (0.15 + 0.85 * e.lit) * lin(e.pow, 0, 1, 0.15, 1) * (1 + 0.8 * e.ab) },
    { id: 'cabin', file: `${dir}/cabin`, emitter: 'eng', perEngine: true, ext: 0, int: at(o.cabinDb ?? -6), intPath: 'direct',
      gain: (s, e) => e.on * (0.25 + 0.75 * e.lit) * linDb(e.pow, 0, 1, -9, 0) * (1 - 0.3 * s.canopy), rate: (s, e) => clamp(fan(e.n1s, fanIdle) / fan(CABIN_REF, fanIdle), 0.2, 1.4) },
    { id: 'ecs', file: `${cabin}/ecs`, int: at(o.ecsDb ?? -13), intPath: 'direct',
      gain: (s) => (s.dead ? 0 : 0.75 + 0.25 * s.pow) * (1 - 0.7 * s.canopy) * (0.3 + 0.7 * bleed(s)), rate: () => o.ecsRate ?? 1 },
    { id: 'breath', file: `${cabin}/breath`, int: db(o.breathDb ?? -27), intPath: 'direct',
      gain: (s) => (s.dead ? 0 : (1 - s.canopy) * (1 + 1.5 * clamp((s.g - 2) / 6))),
      rate: (s) => 1 + 0.45 * clamp((s.g - 2) / 6) },
  ];
}
