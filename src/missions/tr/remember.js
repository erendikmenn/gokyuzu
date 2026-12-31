// Commemorative and holiday flights (format: src/missions/tr/catalog.js; what they are made of: src/missions/systems/show/).
// Two kinds. A tribute (Şehitler Abidesi, Conkbayırı, Anıtkabir, 10 Kasım, 15 Mayıs, Sarıkamış) has no score, no stars and no
// failure: it ends with a sentence and a date. A holiday's flight (the heart, Kocatepe to Zafertepe, 9 Eylül, 19 Mayıs, Fethi Bey's way)
// is scored, and its result card says what the day is (`memory`). Every date, name and number shown has two independent sources;
// where the sources differ, the text leaves the number out.
import { heartLine } from '../systems/show/heart.js';
import { FT } from '../util.js';
import { at, from, heading, distance, onFinal, end } from './geo.js';
import { beside, PLACES } from '../systems/show/places.js';
import { $t } from '../../i18n/index.js';

const ABIDE = { x: -232642, z: 109892 };                 // Çanakkale Şehitler Abidesi: ground 47 m, 41.7 m high
const CONKBAYIRI = at(26.30836, 40.25240);               // the summit's monuments, 264 m
const ANITKABIR = { x: 332966, z: 107697 }, YOL = 138.5; // the ceremonial square, ground 901 m; Aslanlı Yol's line on the grid
const HAVA_SEHITLIGI = at(28.92605, 41.03557);           // Edirnekapı, İstanbul: 81 m
const KOCATEPE = at(30.46864, 38.65551), TINAZTEPE = at(30.37067, 38.68039), CIGILTEPE = at(30.26392, 38.68145), ZAFERTEPE = at(30.06249, 38.91296);
const SAAT_KULESI = at(27.12870, 38.41886), VAPUR = at(36.33894, 41.29290);
const LIGHT = 6500;                                      // kg: the UH-60 with its crew and three quarters of its fuel, no cargo
const ALLAHUEKBER = at(42.53171, 40.56888);              // the summit, 3,111 m on the map
const BOGAZ = { x: -227287, z: 111979 }, KALP = 20;      // the widest open water of the strait and the way the heart stands in it: 650 m from every shore, all round
const ring = (p, y, r = 160) => ({ x: p.x, z: p.z, y, r });
const mid = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });

/** The pass beside Anıtkabir, wings level, parallel to Aslanlı Yol and 750 m to its left: there the pilot sees the mausoleum, the square and the
    road through the right front of the canopy (straight above them, and up to 600 m beside, the F-16's own nose or its panel hides them). */
const HAT = from(ANITKABIR, YOL - 90, 750);
const besideAnitkabir = (more) => ({ type: 'pass', soft: true, ...HAT, y: 960, hdg: YOL, half: 170, hmin: 1090, hmax: 1430, name: $t('Anıtkabir'), label: $t('Anıtkabir sağında: düz geç'), ...more });
/** A start for a landing that is left to the pilot: `dist` m from the threshold, `off`° to the right of the final, 600 m over the field, wheels
    up, with the runway `turn`° to the right of the nose. (On the final with the wheels down the assisted flight lands by itself. From these
    places neither lowered wheels nor "İnişe geç" ever mean a neighbour's runway, and the wheels alone nothing before the nose is on this one.) */
const aside = (name, { dist, off, turn }) => {
  const e = end(name), s = from(e, onFinal(name, 0).hdg + 180 - off, dist);
  return { x: s.x, z: s.z, y: Math.round(e.elevation + 600), hdg: Math.round(heading(s, e) - turn + 360) % 360 };
};
const quietAt = (p, r = 4500) => ({ x: p.x, z: p.z, r });

const FLIGHTS = [
  {
    id: 'tr-sehitler-abidesi', title: $t('Şehitler Abidesi saygı geçişi'), short: $t('Şehitler Abidesi'), aircraft: 'f16', livery: 'soloturk', minutes: 2, level: 1, teaches: $t('Kanatlar düz geçiş'), on: ['0318'],
    brief: $t('Boğaz\'ın ağzındasın, Abide {dist}\u00a0km önünde. 41,7 metrelik anıtı soluna al, önünden kanatların düz, tek geçiş yap. Duman anıta gelirken kendiliğinden açılır.'),
    goal: $t('Abide solunda kalsın: önünden 500–1.200 ft\'te düz geç, sonra tırmanarak ayrıl.'),
    params: { dist: 12000, alt: 200, kt: 300 },
    build: (p) => {
      // square to the monument's face, from the open sea over Morto Koyu; 300 m to its right: straight above it nobody
      // sees it, and closer than this the F-16's panel hides it from the pilot in the last kilometre
      const hdg = 66, line = from(ABIDE, hdg + 90, 300), s = from(line, hdg + 180, p.dist);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: [],
        objectives: [
          { type: 'pass', soft: true, ...line, y: p.alt, hdg, half: 150, wide: 150, hmin: 500 * FT, hmax: 1200 * FT, name: $t('Abide'), label: $t('Abide\'nin önünden düz geç') },
          { type: 'depart', climb: 450, t: 16, label: $t('Tırmanarak ayrıl') },
        ],
        show: { quiet: quietAt(ABIDE), smoke: { ...ABIDE, r: 1500 } },
      };
    },
    tribute: { line: $t('Çanakkale şehitlerini saygıyla anıyoruz.'), date: $t('18 Mart Şehitler Günü') },
  },
  {
    id: 'tr-bogaza-kalp', title: $t('Boğaz\'a kalp çiz'), aircraft: 'nf5', livery: 'turkishstars', minutes: 4, level: 2, teaches: $t('Sabit yatışla geniş dönüş'),
    brief: $t('Çanakkale Boğazı\'nın ağzında gökyüzü boş. Halkaları izle: duman kalbin ucunda açılır, sen dönüşleri sakin ve eşit yap. Bitince kalbini yukarıdan göreceksin.'),
    goal: $t('Dumanla 6,5 km genişliğinde bir kalp çiz ve başladığın uçta bitir.'),
    params: { alt: 1100, kt: 240, dist: 3600 },
    build: (p) => {
      const s = from(from(BOGAZ, KALP + 180, heartLine().h / 2), KALP + 140, p.dist);
      return {
        start: { x: s.x, z: s.z, hdg: KALP - 40 + 360, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: [], manual: true,
        objectives: [{ type: 'figure', ...BOGAZ, y: p.alt, hdg: KALP, rings: 15, r: 130, label: $t('Kalbi çiz') }],
        limit: 420, score: { base: 1000, shape: 700, close: 300 }, stars: [1000, 1600, 1850],
        memory: { line: $t('Türk Yıldızları 15 Mart 2025\'te, 18 Mart Şehitleri Anma Günü ve Çanakkale Deniz Zaferi\'nin 110. yıl dönümü için Çanakkale Boğazı\'nın üstüne dumanla bir kalp çizdi.'), date: $t('15 Mart 2025') },
      };
    },
  },
  {
    id: 'tr-conkbayiri', title: $t('Conkbayırı\'nda sabah'), aircraft: 'uh60', minutes: 5, level: 1, teaches: $t('Sakin, düz helikopter uçuşu'), on: ['0425'],
    brief: $t('Sabah, güneş henüz alçakta. Şehitler Abidesi arkanda kaldı; yarımadanın üstünden kuzeye uç: solunda Ege ve Anzak Koyu, önünde Conkbayırı. Anıtlar sağında kalacak. Acele yok.'),
    goal: $t('Conkbayırı\'nı sağına al, anıtların yanından sessizce geç.'),
    params: { alt: 350, kt: 135 },            // (the height one passes at)
    build: (p) => {
      // 300 m to the left of the summit and 90 m over it: nearer or higher they are under the edge of the cockpit's window
      const hdg = heading(ABIDE, CONKBAYIRI), line = from(CONKBAYIRI, hdg - 90, 300), s = from(from(ABIDE, hdg, 5200), hdg - 90, 300);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: [], sun: { el: 13, az: 84 },
        objectives: [
          { type: 'pass', soft: true, ...line, y: 300, hdg, half: 150, hmin: 300, hmax: 440, maxRoll: 25, rotor: true, name: $t('Conkbayırı'), label: $t('Conkbayırı sağında: düz geç') },
          { type: 'depart', climb: 400, t: 12, label: $t('Sessizce uzaklaş') },
        ],
        route: [{ ...line, alt: 350 }], routeKt: 130,
        show: { quiet: quietAt(CONKBAYIRI, 5000), mass: LIGHT },
      };
    },
    tribute: { line: $t('25 Nisan 1915 sabahı Conkbayırı\'na yetişen 57. Alay\'ın ve bütün Çanakkale\'nin şehitlerini saygıyla anıyoruz.'), date: $t('25 Nisan 1915') },
  },
  {
    id: 'tr-anitkabir', title: $t('Anıtkabir saygı geçişi'), aircraft: 'f16', livery: 'soloturk', minutes: 2, level: 2, teaches: $t('Verilen hatta girmek'), on: ['1029'],
    brief: $t('Etimesgut\'un üstündesin. İki halkadan geçerek sağa dön, Aslanlı Yol\'a paralel hatta gir. Anıtkabir sağında kalsın: kanatların düz, yüksekten ve sakin geç.'),
    goal: $t('Anıtkabir\'i sağına al, 3.600–4.700 ft\'te düz geç, sonra tırmanarak ayrıl.'),
    params: { dist: 7000, alt: 1190, kt: 280 },
    build: (p) => {
      const turn = from(HAT, YOL + 180, 10500), begin = from(turn, 75 + 180, 2400), gate = from(HAT, YOL + 180, 7600), s = from(turn, 75 + 180, p.dist);   // (one ring where the turn begins, one on the line after it: then 7 km to line up, enough with the assisted flight)
      return {
        start: { x: s.x, z: s.z, hdg: 75, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: [], sun: { el: 9, az: 238 },
        objectives: [
          besideAnitkabir({ guide: [ring(begin, p.alt, 300), ring(gate, p.alt, 300)] }),
          { type: 'depart', climb: 450, t: 16, label: $t('Tırmanarak ayrıl') },
        ],
        show: { quiet: quietAt(ANITKABIR), smoke: { ...ANITKABIR, r: 1500 } },
      };
    },
    tribute: { line: $t('Cumhuriyetimizin kurucusu Mustafa Kemal Atatürk\'ü saygıyla anıyoruz.'), date: $t('Cumhuriyet\'in ilanı: 29 Ekim 1923') },
  },
  {
    id: 'tr-10-kasim', title: $t('10 Kasım, 09.05'), aircraft: 'f16', livery: 'gri', minutes: 2, level: 2, teaches: $t('Saniyesinde varmak'), on: ['1110'],
    brief: $t('Saat 09.03\'ü geçiyor. Aslanlı Yol\'a paralel uçuyorsun; 09.05\'te Anıtkabir tam sağında olmalı. Göstergede kaç saniye erken ya da geç kaldığın yazar: gazla ayarla.'),
    goal: $t('Tam 09.05\'te Anıtkabir\'in yanından düz geç.'),
    params: { dist: 13200, alt: 1210, kt: 300, lead: 80 },
    build: (p) => {
      const s = from(HAT, YOL + 180, p.dist);
      return {
        start: { x: s.x, z: s.z, hdg: YOL, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: ['siren-0905'], sun: { el: 15, az: 125 },
        clock: 9 * 3600 + 5 * 60 - p.lead,
        objectives: [
          besideAnitkabir({ due: p.lead, early: 15, label: $t('09.05\'te Anıtkabir\'in yanında ol') }),
          { type: 'depart', climb: 600, t: 20, label: $t('Düz uç, sessizce uzaklaş') },
        ],
        show: { quiet: quietAt(ANITKABIR, 7000), siren: { ...ANITKABIR, due: p.lead }, flag: { id: 'anitkabir', due: p.lead, m: 11.5, s: 12 } },   // (its pole stands 32 m high: the middle of the flag comes to the middle of the pole)
      };
    },
    tribute: { line: $t('Atatürk\'ü saygı ve özlemle anıyoruz.'), date: $t('10 Kasım 1938, 09.05') },
  },
  {
    id: 'tr-eksik-adam', title: $t('Boş kalan yer'), aircraft: 'f16', livery: 'gri', minutes: 2, level: 2, teaches: $t('Kolda uçmak'), on: ['0515'],
    brief: $t('Hava şehitleri için saygı geçişi. Dört uçaklık kolda 3 numarasın: liderin sağ arkası. Çubuğu bırakınca uçak kolda kalır. Edirnekapı Hava Şehitliği\'nin üstünde koldan ayrılıp dimdik tırmanacaksın; yerin boş kalacak.'),
    goal: $t('Kolda kal. Şehitliğin üstünde gazı aç, çek ve tırman.'),
    params: { alt: 640, kt: 310 },
    build: (p) => {
      const B = HAVA_SEHITLIGI, way = 62, turn = from(B, way + 180, 7500), s = from(turn, way - 24 + 180, 6500), hdg = way - 24;
      const three = beside(s, hdg, PLACES.three);
      return {
        start: { x: three.x, z: three.z, hdg, alt: p.alt + PLACES.three.up, kt: p.kt * 0.97 }, systems: ['air', 'show', 'sound'], sounds: [], manual: true, sun: { el: 34, az: 105 },
        fleet: [{ type: 'f16', paint: 'tr', n: 3 }],
        objectives: [
          { type: 'place', label: $t('Kolda kal') },
          { type: 'pullup', pitch: 50, climb: 1100, label: $t('Çek, dimdik tırman'), call: $t('Şimdi: gazı aç, çek, tırman') },
          { type: 'depart', climb: 500, t: 7, label: $t('Yerin boş kalıyor') },
        ],
        show: { quiet: quietAt(B, 5000), flight: { type: 'f16', paint: 'tr', path: [s, turn, B, from(B, way, 9000), from(B, way, 40000)], alt: p.alt, kt: p.kt, over: B } },
      };
    },
    tribute: { line: $t('Görevden dönmeyen havacılarımızın yeri hep boş kalacak.'), date: $t('15 Mayıs Hava Şehitlerini Anma Günü') },
  },
  {
    id: 'tr-1914-yesilkoy', title: $t('1914: Yeşilköy\'den kalkış'), short: $t('1914: Yeşilköy'), aircraft: 'nf5', minutes: 3, level: 1, teaches: $t('Kalkış ve ilk dönüş'), on: ['0208'], next: 'tr-1914-eskisehir',
    brief: $t('8 Şubat 1914. Fethi ve Sadık Beyler, Muavenet-i Milliye adlı Blériot\'larıyla İstanbul\'dan Kahire\'ye gitmek için buradan havalandı. Aynı yolu beş bölümde bugünün uçağıyla uç.'),
    goal: $t('Yeşilköy\'den kalk, Marmara\'nın üstünde güneydoğuya dön.'),
    params: { alt: 700 },
    build: (p) => {
      const e = end('LTBA 23'), out = from(e, 232, 5000), a = from(out, 205, 6500), b = from(a, 170, 7000), c = from(b, 138, 8000);   // (turns of 35°: the assisted flight banks no more than that)
      return {
        start: { runway: 'LTBA 23' }, systems: ['sound'], sounds: [], sun: { el: 20, az: 132 },   // (the morning the card speaks of)
        objectives: [
          { type: 'altitude', min: 1000 * FT, label: $t('Kalk ve 1.000 ft\'e tırman') },
          { type: 'gates', shape: 'ring', gates: [ring(a, p.alt, 260), ring(b, p.alt + 150, 220), ring(c, p.alt + 300, 220)], tol: 60, label: $t('Güneydoğuya dön') },
        ],
        route: [out, a, b, c].map((q) => ({ x: q.x, z: q.z, alt: p.alt })),
        limit: 330, score: { base: 700, gate: 100, gateAcc: 300, par: 225, perSec: 2 }, stars: [700, 1400, 1690],
        memory: { line: $t('O sabah Yeşilköy\'den iki uçak havalandı: Muavenet-i Milliye\'de Fethi ve Sadık Beyler, Prens Celâleddin\'de Nuri ve İsmail Hakkı Beyler.'), date: $t('8 Şubat 1914') },
      };
    },
  },
  {
    id: 'tr-1914-eskisehir', title: $t('1914: Eskişehir\'e iniş'), short: $t('1914: Eskişehir'), aircraft: 'nf5', minutes: 3, level: 2, teaches: $t('Yaklaşma ve iniş'), next: 'tr-1914-afyon',
    brief: $t('Yolun ilk büyük durağı Eskişehir. Fethi ve Sadık Beyler 10 Şubat\'ta buradan Afyon\'a havalandı. Pist sağında, {dist}\u00a0km ötede: burnunu piste çevir, tekerlekleri indir ve in.'),
    goal: $t('Eskişehir\'e in ve dur.'),
    params: { dist: 12000, off: 30, turn: 60, kt: 235 },
    build: (p) => {
      const s = aside('LTBI 08', p);
      return {
        start: { x: s.x, z: s.z, hdg: s.hdg, alt: s.y, kt: p.kt }, systems: ['sound'], sounds: [],
        objectives: [{ type: 'land', runways: ['LTBI 08', 'LTBI 26'], target: 'LTBI 08', label: $t('Eskişehir\'e in') }],
        dist: p.dist, limit: 480, score: { base: 0, landing: 10 }, stars: 'landing',
        memory: { line: $t('Uçak 10 Şubat\'ta Eskişehir\'den kalktı; yol Afyon ve Konya üzerinden Toroslara uzanıyordu.'), date: $t('10 Şubat 1914') },
      };
    },
  },
  {
    id: 'tr-1914-afyon', title: $t('1914: Afyon\'dan Konya yoluna'), short: '1914: Afyon', aircraft: 'nf5', minutes: 3, level: 1, teaches: $t('Yer işaretiyle yön bulma'), next: 'tr-1914-toros',
    brief: $t('10 Şubat 1914, Eskişehir\'den Afyon\'a. Afyon\'u tanımak kolay: şehrin ortasından sarp bir kaya, üstünde kalesiyle yükselir. Kaleyi bul, sonra doğuya, Konya yoluna dön.'),
    goal: $t('Afyonkarahisar Kalesi\'nin üstünden geç, Konya yoluna gir.'),
    params: { dist: 9000, alt: 1540, kt: 320 },
    build: (p) => {
      const k = at(30.53250, 38.75640), s = from(k, 340, p.dist), a = from(k, 125, 7000), b = from(a, 105, 8000), c = from(b, 105, 8000);
      return {
        start: { x: s.x, z: s.z, hdg: 160, alt: p.alt, kt: p.kt }, systems: ['sound'], sounds: [],
        objectives: [
          { type: 'gates', shape: 'ring', gates: [ring(k, 1490, 200)], tol: 80,   // (the castle's rock is 1,242 m high)
            label: $t('Kaleyi bul, üstünden geç') },
          { type: 'gates', shape: 'ring', gates: [ring(a, 1500, 260), ring(b, 1650, 240), ring(c, 1800, 240)], tol: 90, label: $t('Konya yoluna dön') },
        ],
        limit: 330, score: { base: 700, gate: 100, gateAcc: 300, par: 200, perSec: 2 }, stars: [700, 1500, 1980],
        memory: { line: $t('Eskişehir\'den kalkan uçak aynı gün Afyon\'a, oradan da Konya\'ya vardı.'), date: $t('10 Şubat 1914') },
      };
    },
  },
  {
    id: 'tr-1914-toros', title: $t('1914: Torosları aş'), short: $t('1914: Toroslar'), aircraft: 'nf5', minutes: 3, level: 2, teaches: $t('Yüksek dağda irtifa'), next: 'tr-1914-adana',
    brief: $t('11 Şubat 1914. Konya\'dan kalkan uçağın önünde artık Toroslar vardı. Altındaki yayla burada dağa dönüyor: tırman, sırtı geç, karşına Akdeniz çıkacak.'),
    goal: $t('11.500 ft\'e tırman, Torosların üstünden Akdeniz\'e çık.'),
    params: { alt: 2500, kt: 340 },
    build: (p) => {
      const A = at(33.9000, 37.0750), B = at(34.8950, 36.9165), hdg = heading(A, B), s = A, y = 3500, a = from(s, hdg, 14000), b = from(s, hdg, 26000), c = from(s, hdg, 40000);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt }, systems: ['sound'], sounds: [],
        air: { snowLine: 700 },           // (February: white from 1,400 m up, as the map lifts this line by 700 m here)
        objectives: [
          { type: 'altitude', min: 11500 * FT, label: $t('11.500 ft\'e tırman') },
          { type: 'gates', shape: 'ring', gates: [ring(b, y + 60, 260), ring(c, y - 100, 260)], tol: 80, label: $t('Sırtı geç, denize çık') },
        ],
        route: [a, b, c].map((q) => ({ x: q.x, z: q.z, alt: y })),
        limit: 330, score: { base: 700, gate: 100, gateAcc: 300, par: 260, perSec: 2 }, stars: [700, 1400, 1560],
        memory: { line: $t('Fethi ve Sadık Beyler Konya\'dan kalktı, Torosları aşıp aynı gün Tarsus\'a indi.'), date: $t('11 Şubat 1914') },
      };
    },
  },
  {
    id: 'tr-1914-adana', title: $t('1914: Adana\'ya varış'), short: '1914: Adana', aircraft: 'nf5', minutes: 3, level: 2, teaches: $t('Yaklaşma ve iniş'),
    brief: $t('12 Şubat 1914. Tarsus\'tan havalanan uçak Çukurova\'nın üstünden Adana\'ya geçti. Pist sağında, {dist}\u00a0km ötede: burnunu piste çevir, tekerlekleri indir ve in.'),
    goal: $t('Adana\'ya in ve dur.'),
    params: { dist: 12000, off: 30, turn: 60, kt: 235 },
    build: (p) => {
      const s = aside('LTAF 05', p);
      return {
        start: { x: s.x, z: s.z, hdg: s.hdg, alt: s.y, kt: p.kt }, systems: ['sound'], sounds: [],
        objectives: [{ type: 'land', runways: ['LTAF 05', 'LTAF 23'], target: 'LTAF 05', label: $t('Adana\'ya in') }],
        dist: p.dist, limit: 480, score: { base: 0, landing: 10 }, stars: 'landing',
        // (whoever leaves this card meets the end of the journey on one of its own, without points)
        memory: { line: $t('Fethi ve Sadık Beyler 12 Şubat\'ta Tarsus\'tan Adana\'ya uçtu; yol buradan Halep\'e devam etti.'), date: $t('12 Şubat 1914'),
          after: { line: $t('Fethi ve Sadık Beyler 27 Şubat 1914\'te Taberiye Gölü yakınında, Nuri Bey 11 Mart\'ta Yafa\'da şehit düştü. Yolu Salim ve Kemal Beyler tamamladı: 9 Mayıs\'ta Kahire\'ye vardılar.'), date: $t('27 Şubat – 9 Mayıs 1914') } },
      };
    },
  },
  {
    id: 'tr-zafer-yolu', title: $t('Kocatepe\'den Zafertepe\'ye'), short: 'Kocatepe–Zafertepe', aircraft: 'f4', livery: '50yil', minutes: 5, level: 2, teaches: $t('Araziyi izleyerek alçak uçuş'), on: ['0826', '0830'],
    brief: $t('26 Ağustos 1922\'de başlayan Büyük Taarruz\'un yolunu havadan izle, {dist}\u00a0km: Kocatepe, Tınaztepe, Çiğiltepe ve ovanın sonunda Zafertepe.'),
    goal: $t('Tepelerin üstündeki halkalardan geç, Zafertepe\'yi kanat sallayarak selamla.'),
    params: { kt: 350 },
    build: (p) => {
      const h0 = heading(KOCATEPE, TINAZTEPE), s = from(KOCATEPE, h0 + 180, 4200), o1 = mid(CIGILTEPE, ZAFERTEPE, 0.42), o2 = mid(CIGILTEPE, ZAFERTEPE, 0.7), turn = from(CIGILTEPE, 298, 4800);   // (a ring in the turn of 55° after Çiğiltepe: the assisted flight banks 35°)
      const rings = [ring(KOCATEPE, 2060, 160), ring(TINAZTEPE, 1840, 160), ring(CIGILTEPE, 1790, 160), ring(turn, 1660, 220), ring(o1, 1500, 200), ring(o2, 1480, 180)];
      return {
        start: { x: s.x, z: s.z, hdg: h0, alt: 2080, kt: p.kt }, systems: ['show', 'sound'], sounds: [],
        objectives: [
          { type: 'gates', shape: 'ring', gates: rings, tol: 80, label: $t('Tepelerin üstünden geç') },
          { type: 'rock', ...ZAFERTEPE, y: 1200, r: 2000, n: 2, name: 'Zafertepe', label: $t('Zafertepe\'yi selamla: kanat salla') },
        ],
        dist: distance(KOCATEPE, ZAFERTEPE), limit: 480,   // (at the speed it starts with the last ring comes after 285 s, the greeting 40 s later)
        score: { base: 1000, gate: 100, gateAcc: 300, par: 280, perSec: 2, rock: 300 }, stars: [1000, 2500, 3150],
        show: { quiet: { ...ZAFERTEPE, r: 3500 } },
        memory: { line: $t('Büyük Taarruz 26 Ağustos\'ta Kocatepe\'de başladı, 30 Ağustos\'ta Zafertepe\'den yönetilen meydan muharebesiyle kazanıldı.'), date: $t('26–30 Ağustos 1922') },
      };
    },
  },
  {
    id: 'tr-9-eylul', title: $t('9 Eylül: İzmir'), aircraft: 'f16', livery: 'soloturk', minutes: 5, level: 2, teaches: $t('Selam geçişi ve iniş'), on: ['0909'],
    brief: $t('İzmir Körfezi\'nden giriyorsun, Konak {dist}\u00a0km önünde. Saat Kulesi\'ni kanat sallayarak selamla, körfezin üstünde sağa dön ve Çiğli\'ye in.'),
    goal: $t('Saat Kulesi\'ni selamla, Çiğli\'ye in.'),
    params: { dist: 8000, alt: 420, kt: 280 },
    build: (p) => {
      const hdg = 98, s = from(SAAT_KULESI, hdg + 180, p.dist), f = onFinal('LTBL 35', 6500), t = from(SAAT_KULESI, 215, 3200);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: [],
        objectives: [
          { type: 'rock', ...SAAT_KULESI, y: 30, r: 1600, n: 2, name: $t('Saat Kulesi'), label: $t('Saat Kulesi\'ni selamla: kanat salla') },
          { type: 'land', runways: ['LTBL 35', 'LTBL 17'], target: 'LTBL 35', label: $t('Çiğli\'ye in (pist 35)') },
        ],
        route: [{ ...SAAT_KULESI, alt: 420 }, { ...t, alt: 420 }, { x: f.x, z: f.z, alt: f.y }], routeKt: p.kt,
        dist: p.dist, limit: 600, score: { base: 0, landing: 10, rock: 300 }, stars: 'landing',
        memory: { line: $t('9 Eylül 1922 sabahı Yüzbaşı Şerafettin Bey ve arkadaşları İzmir Hükûmet Konağı\'na Türk bayrağını çekti.'), date: $t('9 Eylül 1922') },
      };
    },
  },
  {
    id: 'tr-19-mayis', title: $t('19 Mayıs: Samsun'), aircraft: 'kaan', minutes: 5, level: 2, teaches: $t('Selam geçişi ve iniş'), on: ['0519'],
    brief: $t('Karadeniz\'den Samsun\'a geliyorsun. Kıyıda Bandırma Vapuru\'nun birebir benzeri duruyor. Bu müze geminin üstünden kanat sallayarak geç, sonra kıyıyı izleyip Çarşamba\'ya in.'),
    goal: $t('Bandırma Vapuru\'nu selamla, Çarşamba\'ya in.'),
    params: { dist: 9500, alt: 380, kt: 280 },
    build: (p) => {
      const hdg = 172, s = from(VAPUR, hdg + 180, p.dist), f = onFinal('LTFH 13', 8000), t = from(VAPUR, 95, 4500);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt }, systems: ['show', 'sound'], sounds: ['ship-horn'],
        objectives: [
          { type: 'rock', ...VAPUR, y: 12, r: 1600, n: 2, name: $t('Bandırma Vapuru'), label: $t('Bandırma Vapuru\'nu selamla: kanat salla') },
          { type: 'land', runways: ['LTFH 13', 'LTFH 31'], target: 'LTFH 13', label: $t('Çarşamba\'ya in (pist 13)') },
        ],
        route: [{ ...VAPUR, alt: 400 }, { ...t, alt: 400 }, { x: f.x, z: f.z, alt: f.y }], routeKt: p.kt,
        dist: p.dist, limit: 600, score: { base: 0, landing: 10, rock: 300 }, stars: 'landing',
        show: { horn: VAPUR },
        memory: { line: $t('Mustafa Kemal Paşa, 16 Mayıs\'ta İstanbul\'dan Bandırma Vapuru\'yla yola çıktı ve 19 Mayıs sabahı Samsun\'a vardı.'), date: $t('19 Mayıs 1919') },
      };
    },
  },
  {
    id: 'tr-sarikamis', title: 'Sarıkamış', aircraft: 'uh60', minutes: 4, level: 2, teaches: $t('Yüksek irtifada helikopter'), on: ['1222', '1225'],
    brief: $t('Kars yönünden Allahuekber Dağları\'na uçuyorsun. Önündeki sırt 3.000 metreyi aşıyor; 1914\'ün son günlerinde binlerce asker onu karda, yürüyerek geçmeye çalıştı.'),
    goal: $t('Sırtın üstünden sessizce geç.'),
    params: { dist: 11000, alt: 3260, kt: 90 },   // (at 3,300 m the rotor has something to spare at this speed, also for a climb of 6 m/s)
    build: (p) => {
      const hdg = heading(at(43.11461, 40.56396), ALLAHUEKBER), s = from(ALLAHUEKBER, hdg + 180, p.dist);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt }, systems: ['show', 'sound', 'snow'], sounds: [], sun: { el: 26, az: 176 },   // (noon in the last days of December; a lower sun makes the snow look like sand)
        air: { haze: 6, snowLine: 100 }, snow: 0.15,           // (the last days of December: white from 1,050 m up, as the map lifts this line by 950 m here)
        objectives: [
          { type: 'pass', soft: true, ...ALLAHUEKBER, y: 3125, hdg, half: 400, hmin: 3145, hmax: 3650, maxRoll: 25, rotor: true, name: $t('Zirve'), label: $t('Sırtın üstünden geç') },
          { type: 'depart', climb: 400, t: 14, label: $t('Düz uç, sessizce uzaklaş') },
        ],
        route: [{ ...ALLAHUEKBER, alt: 3260 }], routeKt: 90,
        show: { quiet: quietAt(ALLAHUEKBER, 6000), mass: LIGHT },
      };
    },
    tribute: { line: $t('Sarıkamış\'ta şehit olan on binlerce askerimizi saygıyla anıyoruz.'), date: $t('Aralık 1914 – Ocak 1915') },
  },
];
// (no flares on any commemorative flight, scored or not)
export const MISSIONS = FLIGHTS.map((m) => ({ ...m, noFlares: true }));
