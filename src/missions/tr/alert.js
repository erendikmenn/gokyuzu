// The alert force: scramble, identify, escort (format: src/missions/tr/catalog.js; the aircraft, their crews and the steps:
// src/missions/systems/air/). The way an airliner is met and led is the one of ICAO Annex 2 (attachment A: from behind, on its
// left, slightly above and ahead, at first not nearer than 300 m; appendix 1, table 2.1: rocked wings, the slow turn to the
// left, the wheels lowered over the runway, the climbing turn away). Nobody real is meant: registrations, aircraft and
// encounters are made up, and nobody here is an opponent. Distances, heights and times are chosen for the flight.
import { FT, bearing, rng } from '../util.js';
import { at, end, from } from './geo.js';
import { $t } from '../../i18n/index.js';

const AIR = ['air', 'sound'], F16 = { type: 'f16', paint: 'tr' }, PROP = { type: 'prop', paint: 'plain' }, LINER = { type: 'a320neo', paint: 'plain' };
/** What is found: in the strip its kind and, in the steps after that, its name; what the player reports. (No registration has a Ö: this is nobody's.) */
const TWIN = { kind: $t('Tipi: çift pervaneli'), to: $t('TC-GÖK\'e'), of: $t('TC-GÖK\'ün'), say: $t('Çift motorlu, pervaneli. Kuyruk yazısı TC-GÖK.') };
const course = (e) => bearing(0, 0, e.dx, e.dz);
/** Beside something: a place `side` m to the left of a point on a heading. */
const left = (p, hdg, side) => from(p, hdg - 90, side);
const base = (rw) => { const e = end(rw); return { x: e.x, y: e.elevation, z: e.z }; };

// --- the steps, with their words
// (beside and a little behind: from there the whole aircraft and the way ahead are in one picture; ahead of its wing only for the signal)
const BESIDE = { ahead: [-130, 40], left: [40, 160], up: [-30, 60] }, STEADY = { ahead: [-170, 80], left: [300, 470], up: [-40, 120] }, ESCORT = { ahead: [-150, 50], left: [55, 215], up: [-40, 70] }, NEAR = { ahead: [-160, 80], left: [35, 230], up: [-50, 80] };
const find = (id, range, label) => ({ type: 'air-find', id, range, label });
const identify = (id, known, t = 8) => ({ type: 'air-place', id, ...BESIDE, t, near: 40, known, label: $t('Uçağı tanı: tipi ve kuyruk yazısı') });
const rock = (id, follow = false, known = null) => ({ type: 'air-rock', id, follow, known, label: known ? $t`Öne geç, ${known.to} kanat salla` : $t('Hafif öne geç, kanat salla') });
const stay = (id, known, km = 4) => ({ type: 'air-stay', id, km, ...NEAR, label: $t`${known.of} yanında kal` });
const leave = (id, free = false) => ({ type: 'air-break', id, free, label: $t('Sola tırmanarak ayrıl') });
const HOME = { type: 'air-home', label: $t('Meydana dön') };
/** What may be said in one of these flights (src/missions/systems/sound/radio-lines.js): only that is fetched. */
const CALL = ['alarm', 'takeoff'], MEET = ['contact-look', 'identified', 'no-answer', 'answer', 'stay', 'released', 'too-close'];

export const MISSIONS = [
  {
    id: 'tr-alarm', title: $t('Alarm!'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 2, level: 1, teaches: $t('Hızlı kalkış ve tırmanış'),
    brief: $t('Balıkesir\'de nöbettesin, motor çalışıyor. Telsizden alarm gelince hemen kalk: art yakıcıyı aç, {km} km ötede 10.000 ft\'e tırman. Kol arkadaşın arkandan gelecek.'),
    goal: $t('En kısa sürede noktaya var, kol arkadaşını yanına al.'), radio: [...CALL, 'wing-up', 'contact-look', 'false-alarm', 'join', 'home'],
    params: { rw: '36', brg: 22 },
    build: (p) => {
      const e = end(`LTBF ${p.rw}`), t = from(e, course(e) + p.brg, 19000);
      return {
        start: { runway: `LTBF ${p.rw}` }, text: { km: '19' },
        systems: AIR, fleet: [{ ...F16, n: 1 }], air: { cast: [{ id: 'kol', ...F16, wing: true }] },
        objectives: [
          { type: 'air-scramble', good: 17, bad: 45, label: $t('Alarm! Hemen kalk') },
          { type: 'air-point', ...t, y: 10000 * FT, r: 2500, h: 200, good: 62, bad: 82, name: $t('Temasın yerine varış'), call: true, empty: true, label: $t('Temasın yerine tırman') },
          { type: 'air-join', id: 'kol', t: 5, end: true, label: $t('Önce kolu bekle: düz uç') },
        ],
        limit: 300, score: { base: 1000, scramble: 300, point: 500, join: 300 }, stars: [1000, 1650, 2010],
      };
    },
    daily: (r) => ({ rw: r() < 0.6 ? '36' : '18', brg: Math.round(-40 + r() * 80) }),
    dailyNote: (p) => $t`Pist ${p.rw} · nokta ${p.brg < -8 ? $t('solda') : p.brg > 8 ? $t('sağda') : $t('tam karşıda')}`,
  },
  {
    id: 'tr-kim', title: $t('Bu uçak kim?'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 4, level: 1, teaches: $t('Bir uçağın yanına yaklaşmak'),
    brief: $t('Önünde telsize cevap vermeyen bir uçak var. Arkasından yaklaş, soluna geç, tipini ve kuyruk yazısını bildir. Kanat salla: "önlendin" demektir, o da sallayıp cevap verir. Sahadan çıkana kadar yanında kal.'),
    goal: $t('Uçağı tanı, sahadan çıkana kadar yanında kal.'), radio: MEET,
    params: { hdg: 65, gap: 7000, alt: 3700, off: 20, kt: 265 },
    build: (p) => {
      const me = at(27.75, 39.95), it = from(me, p.hdg, p.gap);
      return {
        start: { ...me, hdg: p.hdg, alt: p.alt + 200, kt: 400 },
        systems: AIR, fleet: [{ ...PROP, n: 1 }], air: { home: base('LTBF 36'), cast: [{ id: 'kim', ...PROP, crew: 'unknown', ...it, y: p.alt, hdg: p.hdg + p.off, kt: p.kt }] },
        objectives: [find('kim', 1200, $t('Uçağa arkadan yaklaş')), identify('kim', TWIN), rock('kim', false, TWIN), stay('kim', TWIN), leave('kim'), HOME],
        limit: 600, score: { base: 1000, clock: { par: 270 + Math.round((p.gap - 7000) / 105), perSec: 4 } }, stars: [1000, 2100, 2500],
      };
    },
    daily: (r) => ({ hdg: Math.round(r() * 35) * 10, gap: 6000 + Math.round(r() * 3000), alt: 3400 + Math.round(r() * 1200), off: Math.round(-40 + r() * 80), kt: 245 + Math.round(r() * 25) }),
    dailyNote: (p) => $t`${Math.round(p.gap / 1000)} km önünde, ${Math.round(p.alt / FT / 500) * 500} ft`,
  },
  {
    id: 'tr-telsiz', title: $t('Telsizi susan yolcu uçağı'), short: $t('Telsizi susan uçak'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 5, level: 2, teaches: $t('Yolcu uçağına yol göstermek'),
    brief: $t('Bir yolcu uçağının telsizi bozuldu. Soluna geç ama 300 m\'den fazla yaklaşma: içeride yolcular var. Kanat salla, cevap verince önüne geç ve onu 250 kt ile Çorlu\'ya götür. Pistin üstünden takımların açık geç: "buraya in" demektir.'),
    goal: $t('Yolcu uçağını Çorlu\'ya getir.'), radio: ['contact-look', 'no-answer', 'lead-in', 'too-close', 'behind', 'released'],
    params: { off: 24, gap: 3000, side: 1200, dist: 33000 },
    build: (p) => {
      const e = end('LTBU 04'), c = course(e), it = left(from(e, c + 180, p.dist), c, -p.side), hdg = c + p.off, me = from(it, hdg + 180, p.gap), gate = from(e, c + 180, 4500);
      return {
        start: { ...me, hdg, alt: 1750, kt: 330 },
        systems: AIR, fleet: [{ ...LINER, n: 1 }], air: { cast: [{ id: 'yolcu', ...LINER, crew: 'airliner', ...it, y: 1650, hdg, kt: 262 }] },
        objectives: [
          { type: 'air-place', id: 'yolcu', ...STEADY, t: 15, near: 300, call: 'contact', label: $t('Soluna geç: 300 m açık dur') },
          rock('yolcu', true),
          { type: 'air-lead', id: 'yolcu', ...gate, y: e.elevation + 380, r: 1500, label: $t('Öne geç, Çorlu\'ya götür') },
          { type: 'air-overfly', id: 'yolcu', end: 'LTBU 04', label: $t('Alçaktan pistin üstünden geç') },
        ],
        limit: 480, score: { base: 1000, par: 330 + Math.round((p.dist - 33000) / 125 + p.off - 24), perSec: 2 }, stars: [1000, 1900, 2330],
      };
    },
    daily: (r) => ({ off: Math.round(10 + r() * 30), gap: 2600 + Math.round(r() * 1000), side: Math.round(-1500 + r() * 3000), dist: 33000 + Math.round(r() * 2500) }),
    dailyNote: (p) => (p.off > 24 ? $t('uçak pistten uzağa gidiyor') : $t('uçak piste yakın bir rotada')),
  },
  {
    id: 'tr-gece-alarm', title: $t('Gece alarmı'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 5, level: 2, night: true, teaches: $t('Gece, yalnız aletlerle yaklaşmak'),
    brief: $t('Merzifon, gece yarısı, hava sarsıntılı. Işıkları sönük bir uçak kuzeydoğuya gidiyor. Kalk, ekrandaki işarete göre arkasından yaklaş ve yavaşla: onu en son anda göreceksin. Kanat sallarken seyir ışıkların da yanıp söner: "önlendin" demektir.'),
    goal: $t('Işıksız uçağı tanı, sahadan çıkana kadar yanında kal.'), radio: [...CALL, ...MEET],
    params: { brg: 12, gap: 15000, kt: 245, from: 80, wind: 16, gust: 26 },
    build: (p) => {
      const e = end('LTAP 05L'), c = course(e), it = from(e, c + p.brg, p.gap);
      return {
        start: { runway: 'LTAP 05L' }, weather: { windFromDeg: p.from, windKt: p.wind, gustKt: p.gust, turbulence: 0.45, oatDevC: -4, seed: 12 },
        systems: AIR, fleet: [{ ...PROP, n: 1 }], air: { cast: [{ id: 'karanlik', ...PROP, crew: 'dark', ...it, y: 2900, hdg: c + 10, kt: p.kt }] },
        objectives: [
          { type: 'air-scramble', good: 17, bad: 45, label: $t('Alarm! Hemen kalk') },
          { type: 'air-climb', id: 'karanlik', min: 7000 * FT, label: $t('Tırman, işarete dön') },
          find('karanlik', 1000, $t('İşarete git, arkadan yaklaş')),
          identify('karanlik', TWIN),
          rock('karanlik', false, TWIN), stay('karanlik', TWIN), leave('karanlik'), HOME,
        ],
        limit: 720, score: { base: 1000, clock: { par: 370, perSec: 3 } }, stars: [1000, 2300, 2700],
      };
    },
    daily: (r) => ({ brg: Math.round(-20 + r() * 45), gap: 13500 + Math.round(r() * 3500), kt: 235 + Math.round(r() * 25), from: 40 + Math.round(r() * 80), wind: 10 + Math.round(r() * 9), gust: 22 + Math.round(r() * 8) }),
  },
  {
    id: 'tr-devriye', title: $t('Uzun devriye'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 5, level: 2, teaches: $t('Havada yakıt almak'),
    brief: $t("Karadeniz'de devriye uzadı, yakıtın azaldı. Tanker önünde: önce liderin alır, sen solunda beklersin. Uçak kendisi yanaşabilir; çubuğa dokunursan kumanda sende: 310 kt koru, borunun arkasından yavaşça öne gel. Sonra devriyeye dön."),
    goal: $t('Tankerden depoyu doldur, devriyeye devam et.'), radio: ['refuel-next', 'refuel-in', 'refuel-done'],
    params: { hdg: 88, fuel: 0.45, alt: 6700 },
    build: (p) => ({
      start: { ...at(31.6, 41.75), hdg: p.hdg, alt: p.alt, kt: 440, fuel: Math.round(p.fuel * 3200) },
      systems: AIR, fleet: [{ ...F16, n: 1 }], air: { refuel: 'lider', cast: [{ id: 'lider', ...F16, wing: true, gap: 120, ...from(at(31.6, 41.75), p.hdg, 5700), y: p.alt + 140 }] },      // (he is there already)
      objectives: [
        { type: 'air-fuel', label: $t('Tankerden yakıt al') },
        { type: 'air-point', on: 14000, by: -25, label: $t('Devriyeye dön') },
      ],
      limit: 720, score: { base: 1000, fuel: 400, hand: 500, par: 460, perSec: 2 }, stars: [1000, 1800, 2050],
    }),
    daily: (r) => ({ hdg: 80 + Math.round(r() * 20), fuel: 0.4 + Math.round(r() * 15) / 100, alt: 6200 + Math.round(r() * 1200) }),
    dailyNote: (p) => $t`depo %${Math.round(p.fuel * 100)} dolu`,
  },
  {
    id: 'tr-refakat', title: $t('Refakat'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 3, level: 2, teaches: $t('Kolda uçmak'),
    brief: $t('Yolcu uçağının kaptanı arıza bildirdi, sahilden güneye yalnız uçmasın. Kol arkadaşın sağında, senin yerin solu: pilot seni biliyor, yakın durabilirsin. {t} saniye kal, gazı az az oynat. Sonra kanat sallayıp selam ver ve ayrıl.'),
    goal: $t('Yolcu uçağının solunda {t} saniye uç.'), radio: ['stay', 'too-close', 'no-answer', 'answer', 'released'],
    params: { hdg: 205, turn: -30, t: 50, alt: 4300 },
    build: (p) => {
      const it = at(30.75, 36.7), me = left(from(it, p.hdg + 180, 1700), p.hdg, 500);
      return {
        start: { ...me, hdg: p.hdg, alt: p.alt + 60, kt: 330 }, text: { t: p.t },
        systems: AIR, fleet: [{ ...LINER, n: 1 }, { ...F16, n: 1 }],
        air: { cast: [
          { id: 'yolcu', ...LINER, crew: 'airliner', ...it, y: p.alt, hdg: p.hdg, kt: 300, turn: { t: 60, by: p.turn } },
          { id: 'kol', ...F16, wing: true, of: 'yolcu', slot: { back: 25, right: 110, up: 12, close: false }, ...left(it, p.hdg, -240), y: p.alt + 20, kt: 300 },
        ] },
        objectives: [
          { type: 'air-place', id: 'yolcu', ...ESCORT, t: p.t, near: 45, call: 'stay', label: $t('Yolcu uçağının solunda kal') },
          rock('yolcu'), leave('yolcu', true),
        ],
        limit: 330, score: { base: 1000, place: 700, calm: 300, par: 170, perSec: 3 }, stars: [1000, 1750, 2480],
      };
    },
    daily: (r) => ({ hdg: 195 + Math.round(r() * 30), turn: r() < 0.5 ? -30 : 30, t: 40 + Math.round(r() * 4) * 5, alt: 3800 + Math.round(r() * 1500) }),
    dailyNote: (p) => $t`yarı yolda ${p.turn < 0 ? $t('sola') : $t('sağa')} dönecek`,
  },
  {
    id: 'tr-nobet', title: $t('Nöbet'), aircraft: 'f16', livery: 'gri', noFlares: true, minutes: 5, level: 2, teaches: $t('Ne çıkarsa ona hazır olmak'),
    brief: $t('{us} meydanında nöbettesin, motor çalışıyor. Alarm ne zaman çalar, karşına kim çıkar, belli değil. Her nöbet başka: bazen de hiçbir şey çıkmaz.'),
    goal: $t('Alarm çalınca kalk ve olayı çöz.'), radio: [...CALL, ...MEET, 'false-alarm', 'cleared', 'landed'],
    params: { seed: 0 },
    build: (p) => {
      const r = rng(p.seed || 1 + Math.floor(Math.random() * 1e9)), B = BASES[Math.floor(r() * BASES.length)], e = end(B.rw), night = r() < 0.4, c = course(e), wind = Math.round(r() * 16);
      return {
        start: { runway: B.rw }, night, text: { us: B.name },
        ...(wind > 4 ? { weather: { windFromDeg: Math.round((c + 360 - 40 + r() * 80) % 360), windKt: wind, gustKt: wind + Math.round(r() * 8), turbulence: r() * 0.4, seed: 1 + Math.floor(r() * 90) } } : {}),
        systems: AIR, fleet: [{ ...PROP, n: 1 }, { ...LINER, n: 1 }, { ...F16, n: 1 }], air: { dice: p.seed ? r : null, scene: (dice, k) => scene(dice, k, { e, c, night, y: Math.max(2600, e.elevation + 2200) }) },
        objectives: [{ type: 'air-duty', label: $t('Nöbettesin: alarmı bekle') }],
        limit: 900, score: { base: 1000, duty: 1500 }, stars: [1000, 1750, 2400],
      };
    },
    daily: (r) => ({ seed: 1 + Math.floor(r() * 1e9) }),
  },
];

// --- Nöbet: what happens. Every base has open country before the runway (looked up on the map's own ground: nothing above
// 1,200 m within 35 km of its take-off side), so the scenes only differ in what they are.
const BASES = [{ rw: 'LTBF 36', name: 'Balıkesir' }, { rw: 'LTAP 05L', name: 'Merzifon' }, { rw: 'LTBU 22', name: 'Çorlu' }, { rw: 'LTBL 35', name: 'Çiğli' }, { rw: 'LTBY 09', name: 'Eskişehir' }];
const SCENES = { kim: 0.35, telsiz: 0.25, refakat: 0.2, bos: 0.2 };
let last = '';
/** One watch: who is there, where, how it behaves, and what has to be done. Never the same twice running. */
function scene(dice, k, { e, c, night, y }) {
  const others = Object.keys(SCENES).filter((s) => !k || s !== last); let x = dice() * others.reduce((a, s) => a + SCENES[s], 0), kind = others.find((s) => (x -= SCENES[s]) < 0) || others[0];
  last = kind;
  const brg = c - 35 + dice() * 70, gap = 12000 + dice() * 5000, it = from(e, brg, gap), alt = y + dice() * 900, off = -45 + dice() * 90, wait = 4 + dice() * 12, deaf = dice() < 0.3 ? 1 : 0;
  const start = { type: 'air-scramble', wait, good: 17, bad: 45, label: $t('Alarm! Hemen kalk') }, climb = { type: 'air-climb', id: 'temas', min: Math.round((alt * 0.75) / FT / 500) * 500 * FT, label: $t('Tırman, işarete dön') };
  if (kind === 'bos') {      // (low, as what is lost on the radar is; and from higher up the assisted landing would have to go round again)
    return { kind, name: $t('Yanlış alarm'), cast: [], steps: [start, { type: 'air-point', ...from(e, brg, gap * 0.9), y: Math.max(1800, e.elevation + 1200), r: 2500, h: 300, good: 100, name: $t('Temasın yerine varış'), call: true, empty: true, label: $t('Son görülen yere tırman') },
      { ...HOME, land: true, label: $t('Meydana dön, istersen in') }] };
  }
  if (kind === 'kim') {
    const dark = night && dice() < 0.6;
    return { kind, name: dark ? $t('Işıksız uçak') : $t('Cevap vermeyen uçak'), cast: [{ id: 'temas', ...PROP, crew: dark ? 'dark' : 'unknown', ...it, y: alt, hdg: brg + off, kt: 235 + dice() * 30, deaf }],
      steps: [start, climb, find('temas', 1200, $t('İşarete git, arkadan yaklaş')), identify('temas', TWIN), rock('temas', false, TWIN), stay('temas', TWIN), leave('temas'), HOME] };
  }
  const escort = kind === 'refakat', cast = [{ id: 'temas', ...LINER, crew: 'airliner', ...it, y: alt, hdg: brg + off, kt: 265 + dice() * 25, deaf: escort ? 0 : deaf }];
  return escort
    ? { kind, name: $t('Refakat'), cast, steps: [start, climb, find('temas', 1500, $t('Yolcu uçağının yanına git')), { type: 'air-place', id: 'temas', ...ESCORT, t: 25, near: 45, label: $t('Solunda kal, ona eşlik et') }, rock('temas'), leave('temas', true), HOME] }
    : { kind, name: $t('Telsizi susan yolcu uçağı'), cast, steps: [start, climb, find('temas', 1500, $t('İşarete git, arkadan yaklaş')), { type: 'air-place', id: 'temas', ...STEADY, t: 15, near: 300, label: $t('Soluna geç: 300 m açık dur') }, rock('temas'), leave('temas', true), HOME] };
}
