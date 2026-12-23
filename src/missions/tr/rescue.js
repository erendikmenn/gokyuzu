// Rescue and aid with the helicopter (format: src/missions/tr/catalog.js; what they need: src/missions/systems/rescue/).
// The places are the map's own; the events are made up: no real accident or fire is replayed. Weights are estimates:
//   5,300 kg empty (src/aircraft/uh60/spec.js) + fuel + crew and gear.
import { from, heading } from './geo.js';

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
const WATER = { west: { x: -50900, z: 443000 }, east: { x: -48300, z: 442900 } };

const back = (p, hdg, d) => from(p, hdg + 180, d);
/** The start on the way to p, `d` m before it, nose toward it. */
const inbound = (p, hdg, d, alt, kt) => { const s = back(p, hdg, d); return { x: s.x, z: s.z, hdg, alt, kt }; };

export const MISSIONS = [
  {
    id: 'tr-orman-yangini', title: 'Muğla\'da orman yangını', aircraft: 'uh60', minutes: 5, level: 2, teaches: 'Alçak askıda su alma, hat boyunca atış',
    brief: 'Gökova kıyısında kızılçam ormanı yanıyor; {wind} rüzgâr alevi yamaca itiyor. Depoda 2.500 litre su var. Halkalardan alçak geç, suyu alev hattı boyunca bırak. Sonra denizin üstünde alçakta asılı kal, hortum depoyu yeniden doldursun.',
    goal: 'Üç atışta yangını kontrol altına al.',
    params: { windKt: 8, windFromDeg: 225 },
    build: (p) => {
      const a = from(FIRE, FIRE.up + 90, 1900);
      return {
        start: { x: a.x, z: a.z, hdg: FIRE.up - 90 + 360, alt: 190, kt: 70 },
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 20, az: 255 }, sky: 'Akşamüstü',
        systems: ['rescue', 'sound'],
        rescue: { base: 7270, full: true, help: true, fire: { ...FIRE, seed: p.seed || 7 }, scene: { kind: 'forest' } },
        objectives: [
          { type: 'drop', label: 'Suyu alevin üstüne bırak' },
          { type: 'fill', ...WATER.west, y: 0, r: 60, hmin: 3, hmax: 6, aim: 4.5, maxKt: 8, engage: 70, label: 'Denizden su al' },
          { type: 'drop', label: 'İkinci atış' },
          { type: 'fill', ...WATER.east, y: 0, r: 60, hmin: 3, hmax: 6, aim: 4.5, maxKt: 8, engage: 70, label: 'Yeniden su al' },
          { type: 'drop', last: true, label: 'Son atış' },
        ],
        limit: 540,
        score: { base: 1000, par: 360, perSec: 3 },
        stars: [1000, 2000, 2450],
      };
    },
    daily: (r) => ({ windKt: 6 + Math.round(r() * 4), windFromDeg: 205 + Math.round(r() * 5) * 10, seed: 1 + Math.floor(r() * 900) }),
    dailyNote: (p) => `Deniz meltemi ${p.windKt} kt`,
  },
  {
    id: 'tr-ege-arama', title: 'Ege\'de arama kurtarma', aircraft: 'uh60', minutes: 5, level: 1, teaches: 'Arama, denizin üstünde askı, vinç',
    brief: 'Dalaman açıklarında bir tekne battı; can salında bir kişi bekliyor. Son bilinen yere uç, turuncu dumanı ara. Salın üstünde asılı kal: kurtarıcı vinçle inecek.',
    goal: 'Kazazedeyi bul, vinçle al, Dalaman\'a götür.',
    params: { brg: 205, off: 420, windKt: 8, windFromDeg: 300 },
    build: (p) => {
      const datum = { x: -7400, z: 484400 }, man = from(datum, p.brg, p.off);
      return {
        start: inbound(datum, 205, 3600, 150, 90),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 32, az: 235 }, sky: 'Öğleden sonra',
        systems: ['rescue', 'sound'],
        rescue: { base: 7000, help: true, scene: { kind: 'sea', ...man, y: 0 } },
        objectives: [
          { type: 'find', ...datum, y: 0, r: 1000, man, spot: 750, label: 'Turuncu dumanı bul', found: 'Buldun! Salın üstüne gel' },
          { type: 'hoist', ...man, y: 0, r: 14, hmin: 8, hmax: 20, aim: 13, maxKt: 5, engage: 70, work: 7, goodT: 52, label: 'Salın üstünde asılı kal', inMsg: 'İçeride! Dalaman\'a dön' },
          { type: 'deliver', ...APRON.dalaman, r: 35, label: 'Dalaman apronuna in' },
        ],
        limit: 600,
        score: { base: 1000, par: 400, perSec: 3, landing: 4 },
        stars: [1000, 2250, 2560],
      };
    },
    daily: (r) => ({ brg: Math.round(r() * 35) * 10, off: 250 + Math.round(r() * 450), windKt: 5 + Math.round(r() * 7), windFromDeg: 270 + Math.round(r() * 6) * 10 }),
    dailyNote: (p) => `Rüzgâr ${p.windKt} kt, sal sürüklendi`,
  },
  {
    id: 'tr-erciyes-dagci', title: 'Erciyes\'te dağcı', aircraft: 'uh60', minutes: 5, level: 2, teaches: 'İnce havada askı, güç payı',
    brief: 'Bir dağcı 3.300 metrenin üstünde ayağını kırdı. Burada havanın yoğunluğu deniz kıyısındakinin yaklaşık yüzde 70\'i: motor daha az güç verir, helikopter geç tepki verir. Erken yavaşla, üstünde asılı kal, sonra Tekir Yaylası\'na in.',
    goal: 'Dağcıyı vinçle al, Tekir Yaylası\'na indir.',
    params: { windKt: 8, windFromDeg: 280 },
    build: (p) => {
      const man = { x: 572260, z: 243860, y: 3339.8 }, hdg = heading({ x: 575600, z: 243000 }, man);
      return {
        start: inbound(man, hdg, 3300, 3330, 70),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 30, az: 150 }, sky: 'Sabah',
        air: { snowLine: 1700 },                                             // (white from 2,400 m up)
        systems: ['rescue', 'sound'], sounds: ['whistle'],
        rescue: { base: 6600, help: true, crew: { v: 2.2 }, scene: { kind: 'peak', ...man } },
        objectives: [
          { type: 'hoist', ...man, r: 11, hmin: 8, hmax: 20, aim: 12, maxKt: 5, engage: 55, work: 8, goodT: 55, label: 'Dağcının üstünde asılı kal', inMsg: 'İçeride! Tekir\'e in' },
          { type: 'deliver', ...TEKIR, r: 30, label: 'Tekir Yaylası\'na in' },
        ],
        limit: 600,
        score: { base: 1000, par: 360, perSec: 3, landing: 4 },
        stars: [1000, 2100, 2300],
      };
    },
    daily: (r) => ({ windKt: 4 + Math.round(r() * 8), windFromDeg: 250 + Math.round(r() * 7) * 10 }),
    dailyNote: (p) => `Zirve rüzgârı ${p.windKt} kt`,
  },
  {
    id: 'tr-kar-koyu', title: 'Kar altındaki köy', aircraft: 'uh60', minutes: 5, level: 1, teaches: 'Karla kaplı dar alana iniş',
    brief: 'Gece boyu yağan kar köy yolunu kapattı; köyde acil bir hasta var. Köyün yanındaki açıklığa in: pervane karı havalandırır, son metrelerde yavaş ol. Yerde kal, sedyeyi bekle. Ambulans Van\'da apronda.',
    goal: 'Hastayı köyden al, Van\'daki ambulansa yetiştir.',
    params: { windKt: 6, windFromDeg: 250 },
    build: (p) => {
      const pad = { x: 1269838, z: 163155, y: 2213.6 }, hdg = heading({ x: 1267600, z: 160300 }, pad);
      return {
        start: inbound(pad, hdg, 2800, 2330, 85),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt, oatDevC: -9 }, sun: { el: 26, az: 140 }, sky: 'Kar sonrası açık sabah',
        air: { haze: 1.3, snowLine: 500 },                                    // (all the east white: the line lies 950 m higher there, terrain-material.js)
        systems: ['rescue', 'sound'],
        rescue: { base: 7100, help: true, scene: { kind: 'village', ...pad } },
        objectives: [
          { type: 'board', ...pad, r: 35, dist: 24, load: 5, people: 2, engage: 50, aim: 9, comeText: 'Sedye geliyor: yerde kal', label: 'Köyün yanına in', inMsg: 'Hasta içeride! Van\'a yetiştir' },
          { type: 'deliver', ...APRON.van, r: 35, label: 'Ambulansın yanına in' },
        ],
        limit: 660,
        score: { base: 1000, par: 420, perSec: 3, landing: 4 },
        stars: [1000, 2200, 2480],
      };
    },
    daily: (r) => ({ windKt: 3 + Math.round(r() * 7), windFromDeg: 220 + Math.round(r() * 7) * 10 }),
    dailyNote: (p) => `Rüzgâr ${p.windKt} kt`,
  },
  {
    id: 'tr-kaza-kirim', title: 'Kaza kırım pilotunu kurtar', aircraft: 'uh60', minutes: 5, level: 1, teaches: 'Tozlu araziye kısa iniş',
    brief: 'Anadolu Kartalı eğitiminde bir pilot uçağından atladı; paraşütü açıldı, iyi durumda. Konya ovasında turuncu duman yaktı. Yanına in, koşup binecek. Sonra Konya\'ya dön.',
    goal: 'Pilotu bul, al, Konya\'ya götür.',
    params: { brg: 60, off: 350, windKt: 9, windFromDeg: 340 },
    build: (p) => {
      const datum = { x: 326800, z: 320400 }, man = from(datum, p.brg, p.off), pad = from(man, p.windFromDeg + 90, 26), hdg = 60;
      return {
        start: inbound(datum, hdg, 3800, 1130, 100),
        weather: { windFromDeg: p.windFromDeg, windKt: p.windKt }, sun: { el: 28, az: 245 }, sky: 'Öğleden sonra',
        systems: ['rescue', 'sound'],
        rescue: { base: 7000, help: true, scene: { kind: 'plain', ...man, y: 1003.2 } },
        objectives: [
          { type: 'find', ...datum, y: 1003.2, r: 1000, man, spot: 800, label: 'Turuncu dumanı bul', found: 'Buldun! Pilotun yanına in' },
          { type: 'board', ...pad, y: 1003.2, r: 40, dist: 26, speed: 3.2, load: 3, engage: 50, aim: 9, comeText: 'Pilot koşuyor: yerde kal', label: 'Pilotun yanına in', inMsg: 'Pilot içeride! Konya\'ya dön' },
          { type: 'deliver', ...APRON.konya, r: 35, label: 'Konya apronuna in' },
        ],
        limit: 600,
        score: { base: 1000, par: 380, perSec: 3, landing: 4 },
        stars: [1000, 2300, 2680],
      };
    },
    daily: (r) => ({ brg: Math.round(r() * 35) * 10, off: 200 + Math.round(r() * 450), windKt: 4 + Math.round(r() * 8), windFromDeg: 300 + Math.round(r() * 6) * 10 }),
    dailyNote: (p) => `Rüzgâr ${p.windKt} kt`,
  },
];
