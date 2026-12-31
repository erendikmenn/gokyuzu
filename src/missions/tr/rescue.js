// Rescue and aid with the helicopter (format: src/missions/tr/catalog.js; what they need: src/missions/systems/rescue/).
// The places are the map's own; the events are made up: no real accident or fire is replayed. Weights are estimates:
//   5,300 kg empty (src/aircraft/uh60/spec.js) + fuel + crew and gear.
import { from, heading } from './geo.js';
import { $t } from '../../i18n/index.js';

/** Where a helicopter lands at the end: free apron, 70 m and more from stands, buildings and masts (tests/missions-tr-kurtarma.test.mjs). */
const APRON = {
  dalaman: { x: -6098, z: 478306, y: 4.5 },
  van: { x: 1263359, z: 156810, y: 1660.9 },
  konya: { x: 322314, z: 324931, y: 1030.6 },
};
/** The level ground by the road at Tekir Yaylası, where the mountain rescue teams hand over. */
const TEKIR = { x: 577875, z: 243625, y: 2207.3 };

/** A red pine slope above the north shore of the Gökova, west of Akyaka; it climbs to the north. The sea is 1 km away. */
const FIRE = { x: -49589, z: 441440, up: 348, length: 280 };
const NIGHT_FIRE = 118;   // m
const WATER = { west: { x: -50900, z: 443000 }, east: { x: -48300, z: 442900 } };

const back = (p, hdg, d) => from(p, hdg + 180, d);
/** Where the winchman comes down beside him, not on his head: `d` m east of him (people-view.js draws the raft's door and the stretcher there). */
const beside = (p, d) => ({ x: p.x + d, z: p.z + 0.35 });
/** The start on the way to p, `d` m before it, nose toward it. */
const inbound = (p, hdg, d, alt, kt) => { const s = back(p, hdg, d); return { x: s.x, z: s.z, hdg, alt, kt }; };

export const MISSIONS = [
  {
    id: 'tr-orman-yangini', title: $t('Muğla\'da orman yangını'), short: $t('Orman yangını'), aircraft: 'uh60', minutes: 5, level: 2, teaches: $t('Alçak askıda su alma, hat boyunca atış'),
    brief: $t('Gökova kıyısında kızılçam ormanı yanıyor; {wind} rüzgâr alevi yamaca itiyor. Halkalardan alçak geç, kovadaki 2.500 litre suyu alev hattı boyunca bırak. {then}'),
    goal: $t('{drops} yangını kontrol altına al.'),
    params: { windKt: 8, windFromDeg: 205, night: false },
    build: (p) => {
      const night = !!p.night, side = night ? 102 : 90, a = from(FIRE, FIRE.up + side, night ? 2900 : 1900);   // (farther out a hill stands on the line of the front: by night over the shore)
      // by night one drop on a smaller fire: nobody dips a bucket into a dark sea
      return {
        start: { x: a.x, z: a.z, hdg: (FIRE.up + side + 180) % 360, alt: night ? 260 : 190, kt: 70 },
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, night, ...(night ? {} : { sun: { el: 20, az: 255 }, sky: $t('Akşamüstü') }),
        text: night ? { drops: $t('Tek atışta'), then: $t('Gece denizden su alınmaz: tek atışın var, hattı iyi seç.') } : { drops: $t('Üç atışta'), then: $t('Sonra denizin üstünde alçakta asılı kal, kova denize dalıp dolsun.') },
        systems: ['rescue', 'sound'],
        rescue: { base: 7270, full: true, help: true, fire: { ...FIRE, ...(night ? { length: NIGHT_FIRE } : {}), seed: p.seed || 7 }, scene: { kind: 'forest' } },
        objectives: night ? [{ type: 'drop', last: true, label: $t('Suyu alevin üstüne bırak') }] : [
          { type: 'drop', label: $t('Suyu alevin üstüne bırak') },
          { type: 'fill', ...WATER.west, y: 0, r: 60, hmin: 4, hmax: 7, aim: 5.6, maxKt: 8, engage: 70, label: $t('Denizden su al') },
          { type: 'drop', label: $t('İkinci atış') },
          { type: 'fill', ...WATER.east, y: 0, r: 60, hmin: 4, hmax: 7, aim: 5.6, maxKt: 8, engage: 70, label: $t('Yeniden su al') },
          { type: 'drop', last: true, label: $t('Son atış') },
        ],
        limit: night ? 480 : 540,
        score: { base: 1000, par: night ? 240 : 360, perSec: 3 },
        stars: night ? [1000, 1700, 2000] : [1000, 2000, 2450],
      };
    },
    daily: (r) => ({ windKt: 6 + Math.round(r() * 4), windFromDeg: 185 + Math.round(r() * 4) * 10, seed: 1 + Math.floor(r() * 900), night: r() < 0.4 }),
    dailyNote: (p) => (p.night ? $t('Gece: tek atış') : $t`Deniz meltemi ${p.windKt} kt`),
  },
  {
    id: 'tr-ege-arama', title: $t('Akdeniz\'de arama kurtarma'), short: $t('Arama kurtarma'), aircraft: 'uh60', minutes: 5, level: 1, teaches: $t('Arama, denizin üstünde askı, vinç'),
    brief: $t('Dalaman açıklarında küçük bir tekne su aldı; balıkçı can salına geçti, iyi durumda. Son bilinen yere uç, turuncu dumanı ara. Burnunu rüzgâra ver, salın üstünde asılı kal: kurtarıcı vinçle inecek.'),
    goal: $t('Balıkçıyı bul, vinçle al, Dalaman\'a götür.'),
    params: { brg: 250, off: 620, windKt: 8, windFromDeg: 300 },
    build: (p) => {
      const datum = { x: -7500, z: 483000 }, man = from(datum, p.brg, p.off);
      return {
        start: inbound(datum, 205, 2600, 150, 90),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 32, az: 235 }, sky: $t('Öğleden sonra'),
        systems: ['rescue', 'sound'],
        rescue: { base: 7000, help: true, scene: { kind: 'sea', ...man, y: 0, side: 1.9 } },
        objectives: [
          { type: 'find', ...datum, y: 0, r: 1000, man, spot: 480, label: $t('Turuncu dumanı bul'), found: $t('Buldun! Salın üstüne gel') },
          { type: 'hoist', ...beside(man, 1.9), y: 0, r: 14, hmin: 8, hmax: 20, aim: 13, maxKt: 5, engage: 70, work: 7, goodT: 52, label: $t('Salın üstünde dur'), inMsg: $t('İçeride! Dalaman\'a dön') },
          { type: 'deliver', ...APRON.dalaman, r: 35, label: $t('Dalaman apronuna in') },
        ],
        limit: 600,
        score: { base: 1000, par: 375, perSec: 3, landing: 4 },
        stars: [1000, 2250, 2560],
      };
    },
    daily: (r) => ({ brg: Math.round(r() * 35) * 10, off: 250 + Math.round(r() * 450), windKt: 5 + Math.round(r() * 7), windFromDeg: 270 + Math.round(r() * 6) * 10 }),
    dailyNote: (p) => $t`Rüzgâr ${p.windKt} kt, sal sürüklendi`,
  },
  {
    id: 'tr-erciyes-dagci', title: $t('Erciyes\'te dağcı'), short: $t('Erciyes\'te dağcı'), aircraft: 'uh60', minutes: 5, level: 2, teaches: $t('Seyrek havada askı, güç payı'),
    brief: $t('Bir dağcı 3.300 metrenin üstünde ayağını kırdı. Hava burada kıyıdakinin yüzde 70\'i kadar yoğun: motorun gücü az, palalar çabuk zorlanır. Kolektifi yavaş çek, erken yavaşla, üstünde asılı kal: kurtarıcı sedyeyle inecek. Sonra Tekir Yaylası\'na in.'),
    goal: $t('Dağcıyı vinçle al, Tekir Yaylası\'na indir.'),
    params: { windKt: 8, windFromDeg: 280 },
    build: (p) => {
      const man = { x: 572260, z: 243860, y: 3339.8 }, hdg = heading({ x: 575600, z: 243000 }, man);
      return {
        start: inbound(man, hdg, 1700, 3410, 65),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 30, az: 150 }, sky: $t('Sabah'),
        air: { snowLine: 1700 },                                             // (white from 2,400 m up)
        systems: ['rescue', 'sound'], sounds: ['whistle'],
        rescue: { base: 6600, help: true, crew: { v: 2.2 }, scene: { kind: 'peak', ...man, side: 0.8 } },
        objectives: [
          { type: 'hoist', ...man, ...beside(man, 0.8), r: 11, hmin: 8, hmax: 20, aim: 12, maxKt: 5, engage: 55, work: 8, goodT: 55, label: $t('Dağcının üstünde dur'), inMsg: $t('İçeride! Tekir\'e in') },
          { type: 'deliver', ...TEKIR, r: 30, open: true, label: $t('Tekir Yaylası\'na in') },
        ],
        limit: 600,
        score: { base: 1000, par: 340, perSec: 3, landing: 4 },
        stars: [1000, 2100, 2300],
      };
    },
    daily: (r) => ({ windKt: 4 + Math.round(r() * 8), windFromDeg: 250 + Math.round(r() * 7) * 10 }),
    dailyNote: (p) => $t`Zirve rüzgârı ${p.windKt} kt`,
  },
  {
    id: 'tr-kar-koyu', title: $t('Yolu kapanan köy'), short: $t('Yolu kapanan köy'), aircraft: 'uh60', minutes: 5, level: 1, teaches: $t('Karla kaplı alana iniş'),
    brief: $t('Gece boyu yağan kar köy yolunu kapattı; köyde acil bir hasta var. Köyün yanındaki açıklığa in: pervane karı havalandırır, son metrelerde yavaş ol. Yerde kal, sedyeyi bekle. Ambulans Van\'da apronda.'),
    goal: $t('Hastayı köyden al, Van\'daki ambulansa yetiştir.'),
    params: { windKt: 6, windFromDeg: 250 },
    build: (p) => {
      const pad = { x: 1266076, z: 161244, y: 1949.8 }, hdg = heading(APRON.van, pad);
      return {
        start: inbound(pad, hdg, 2100, 2080, 85),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt, oatDevC: -9 }, sun: { el: 26, az: 140 }, sky: $t('Kar sonrası soluk güneş'),
        air: { haze: 14, snowLine: 500 },                                    // (all the east white: the line lies 950 m higher there, terrain-material.js)
        systems: ['rescue', 'sound'],
        rescue: { base: 7100, help: true, veil: 0.42, scene: { kind: 'village', ...pad } },
        objectives: [
          { type: 'board', ...pad, r: 35, dist: 24, load: 5, people: 2, engage: 50, aim: 9, comeText: $t('Sedye geliyor'), landText: $t('Köye iniş'), label: $t('Köyün yanına in'), inMsg: $t('Hasta içeride! Van\'a yetiştir') },
          { type: 'deliver', ...APRON.van, r: 35, label: $t('Ambulansın yanına in') },
        ],
        limit: 660,
        score: { base: 1000, par: 320, perSec: 3, landing: 4 },
        stars: [1000, 2200, 2480],
      };
    },
    daily: (r) => ({ windKt: 3 + Math.round(r() * 7), windFromDeg: 220 + Math.round(r() * 7) * 10 }),
    dailyNote: (p) => $t`Rüzgâr ${p.windKt} kt`,
  },
  {
    id: 'tr-pilot-kurtarma', title: $t('Atlayan pilotu kurtar'), short: $t('Pilotu kurtar'), aircraft: 'uh60', minutes: 5, level: 1, teaches: $t('Tozlu araziye kısa iniş'),
    brief: $t('Eğitim uçuşunda bir pilot uçağından atladı; paraşütü açıldı, telsizle konuşuyor. Bozkırda turuncu duman yaktı. Yanına in ve yerde kal: iki kurtarıcı onu sedyeyle getirecek. Sonra Konya\'ya dön.'),
    goal: $t('Pilotu bul, al, Konya\'ya götür.'),
    params: { brg: 105, off: 580, windKt: 9, windFromDeg: 340 },
    build: (p) => {
      const datum = { x: 326800, z: 320400 }, man = from(datum, p.brg, p.off), pad = from(man, p.windFromDeg + 90, 26), hdg = 60;
      return {
        start: inbound(datum, hdg, 2200, 1130, 95),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 28, az: 245 }, sky: $t('Öğleden sonra'),
        systems: ['rescue', 'sound'],
        rescue: { base: 7000, help: true, scene: { kind: 'plain', ...man, y: 1003.2 } },
        objectives: [
          { type: 'find', ...datum, y: 1003.2, r: 1000, man, spot: 480, label: $t('Turuncu dumanı bul'), found: $t('Buldun! Pilotun yanına in') },
          { type: 'board', ...pad, y: 1003.2, r: 40, man, dist: 26, fetch: { speed: 2, work: 5 }, speed: 1.5, load: 4, engage: 50, aim: 9, comeText: $t('Sedye geliyor'), label: $t('Pilotun yanına in'), inMsg: $t('Pilot içeride! Konya\'ya dön') },
          { type: 'deliver', ...APRON.konya, r: 35, label: $t('Konya apronuna in') },
        ],
        limit: 600,
        score: { base: 1000, par: 390, perSec: 3, landing: 4 },
        stars: [1000, 2300, 2680],
      };
    },
    daily: (r) => ({ brg: Math.round(r() * 35) * 10, off: 200 + Math.round(r() * 450), windKt: 4 + Math.round(r() * 8), windFromDeg: 300 + Math.round(r() * 6) * 10 }),
    dailyNote: (p) => $t`Rüzgâr ${p.windKt} kt`,
  },
];
