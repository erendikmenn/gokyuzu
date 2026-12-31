// Air combat (format: src/missions/tr/catalog.js; the system: src/missions/systems/combat/). Nobody fires. Speeds are true airspeed;
// gaps and heights are chosen for the flight, not taken from an event.
//   Aegean            open sea, only ever called "görev sahası"; an opponent who has lost his will to stay is followed out of it, to the
//                     west, then it is home. No foreign shore within ten kilometres of an area's edge, so that nobody who follows the
//                     rules ever flies over one (tests/missions-tr-savas.test.mjs). The player is number two, the leader is flown for him
//   Anadolu Kartalı   the exercise at Konya, over the Salt Lake; the red force are Konya's own F-16s (132 Filo), so Turkish
//                     marks on both sides; a referee counts, who is hit flies to the regeneration area and is back
import { FT } from '../util.js';
import { at, from, heading } from './geo.js';
import { $t } from '../../i18n/index.js';

const KARTAL = { ...at(33.35, 38.75), r: 20000 };      // over the Salt Lake, ground 905 m
const KONYA = at(32.4933, 37.8714);
const AREA = { ...at(26.45, 38.05), r: 20000 };
const NEAR = { ...at(26.6, 38.73), r: 16000 };      // the interception's: nearer to the base, a shorter way to the line
const CIGLI = { ...at(27.01, 38.51), y: 5, name: 'Çiğli', airport: 'LTBL' };
/** Where an aircraft of a pair stands: `gap` m from p on a bearing, `side` m to the right of its own heading, flying `hdg`. */
function place(p, brg, gap, hdg, side) { const a = from(p, brg, gap), b = from(a, hdg + 90, side); return { x: b.x, z: b.z, hdg: (hdg + 360) % 360 }; }

// the lock lesson: the first locks let go of a gentle turn, each next one is held a little longer
const LESSON = [{ level: 'ders', tail: 34 }, { level: 'ders', tail: 34 }, { level: 'ders2', tail: 35 }, { level: 'ders2', tail: 36 }];

export const MISSIONS = [
  {
    id: 'tr-ege-onleme', title: $t('Ege: önleme'), aircraft: 'f16', livery: 'gri', minutes: 8, level: 1, teaches: $t('Kalkıştan önlemeye'),
    brief: $t('Alarm: Çiğli\'den kalk, liderine katıl. Batıdan iki F-16 görev sahasına giriyor. Kimse ateş etmez: rakibin arkasında kaldıkça onun kararlılığı düşer, bırakırsan toparlar. Kırılınca batıya döner: sahadan çıkana kadar peşinden git.'),
    goal: $t('İki rakibi de sahadan çıkar, yuvaya dön. Doğudaki noktaya ulaşırlarsa görev biter.'),
    params: { level: 'acemi', alt: 4900, side: 1 },
    build: (p) => {
      const base = at(27.01, 38.51), out = 270, mate = from(base, 300, 9000);
      const r1 = place(NEAR, out, 44000, out + 180, -900 * p.side), r2 = place(NEAR, out, 44900, out + 180, 900 * p.side);
      return {      // (they come from far: when he gets there they are in the middle)
        start: { runway: 'LTBL 35' },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'gr', n: 2 }, { type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: NEAR, press: true, wait: true, key: { ...from(NEAR, out + 180, 15500), r: 1500 }, exit: from(NEAR, out, 300000), home: CIGLI, units: [
          { id: 'lider', side: 'tr', paint: 'tr', lead: true, weight: 0.8, level: 'lider', x: mate.x, y: 2400, z: mate.z, hdg: 300, kt: 330 },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, y: p.alt, kt: 410, ...r1 },
          { id: 'r2', side: 'gr', paint: 'gr', level: p.level, y: p.alt + 300, kt: 410, ...r2 },
        ] },
        objectives: [{ type: 'altitude', min: 5000 * FT, label: $t('Kalk, 5.000 ft\'e tırman') }, { type: 'repel', foes: 2, label: $t('Arkasında kal, sahadan çıkar') }, { type: 'home', label: $t('Yuvaya dön: kapıdan geç') }],
        limit: 780, manual: true, score: { base: 1000, par: 660, perSec: 2, held: 500, clean: 300, landing: 4 }, stars: [1000, 2000, 2500],
      };
    },
    daily: (r) => ({ level: 'acemi', alt: 4300 + Math.round(r() * 1500), side: r() < 0.5 ? 1 : -1 }),
    dailyNote: (p) => (p.alt > 5050 ? $t('yüksekten geliyorlar') : $t('orta irtifadan geliyorlar')),
  },
  {
    id: 'tr-ege-it-dalasi', title: $t('Ege: it dalaşı'), aircraft: 'f16', livery: 'gri', minutes: 8, level: 2, teaches: $t('Baskı kurmak, bırakmamak'),
    brief: $t('İki numarasın, lideri izle. İki F-16 görev sahasına giriyor. Kimse ateş etmez: rakibin arkasında kaldıkça onun kararlılığı düşer. Kırılan batıya kaçar, bırakırsan döner. Arkana geçen seni yıpratır: lider bir kez kurtarır.'),
    goal: $t('İki rakibi de sahadan çıkar, yuvaya dön. Doğudaki noktaya ulaşırlarsa görev biter.'),
    params: { level: 'orta', hdg: 260, alt: 5200 },
    build: (p) => {
      const me = place(AREA, p.hdg + 180, 9000, p.hdg, 0), lider = place(AREA, p.hdg + 180, 8400, p.hdg, 450);
      const r1 = place(AREA, p.hdg, 21500, p.hdg + 180, -900), r2 = place(AREA, p.hdg, 22500, p.hdg + 180, 900);
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: p.alt, kt: 400, fuel: 2000 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'gr', n: 2 }, { type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: AREA, press: true, key: { ...from(AREA, p.hdg + 180, 14000), r: 1500 }, exit: from(AREA, p.hdg, 300000), home: CIGLI, units: [
          { id: 'lider', side: 'tr', paint: 'tr', lead: true, level: 'lider', y: p.alt + 60, kt: 410, ...lider },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, y: p.alt + 300, kt: 430, ...r1 },
          { id: 'r2', side: 'gr', paint: 'gr', level: p.level, y: p.alt - 200, kt: 430, ...r2 },
        ] },
        objectives: [{ type: 'repel', foes: 2, label: $t('Arkasında kal, sahadan çıkar') }, { type: 'home', label: $t('Yuvaya dön: kapıdan geç') }],
        limit: 660, manual: true, score: { base: 1000, par: 540, perSec: 2, held: 500, clean: 300, landing: 4 }, stars: [1000, 2050, 2300],
      };
    },
    daily: (r) => ({ level: r() < 0.6 || r() < 0.5 ? 'orta' : 'kolay', hdg: 240 + Math.round(r() * 8) * 5, alt: 4500 + Math.round(r() * 1500) }),
    dailyNote: (p) => (p.level === 'orta' ? $t('rakipler usta') : $t('rakipler sakin')),
  },
  {
    id: 'tr-ege-kesif', title: $t('Ege: keşif uçağını koru'), aircraft: 'f16', livery: 'gri', minutes: 6, level: 2, teaches: $t('Başkasını korumak'),
    brief: $t('Bir F-4 fotoğraf rotasında, dümdüz uçmak zorunda. İki F-16 arkasına geçip onu rotasından çıkarmak istiyor. Arkalarına geçersen onu bırakıp seninle uğraşırlar. Bir kez kapılırsan lider kurtarır.'),
    goal: $t('F-4 rotasını bitirene kadar rakipleri ondan uzak tut, sonra yuvaya dön.'),
    params: { level: 'usta', west: 260, side: 1, gap: 17000 },
    build: (o) => {      // (they come from the west, out of the sea, from the right or the left of its strips)
      const p = { ...o, dir: o.west - 90 * o.side };
      const a = from(AREA, p.dir + 180, 13000), b = from(AREA, p.dir, 12000), c = from(b, p.dir + 90, 5000), d = from(c, p.dir + 180, 23000), e = from(d, p.dir + 90, 5000), f = from(e, p.dir, 19500);      // three strips (none under 19 km: air/pilots.js route)
      const me = place(a, p.dir + 180, 1800, p.dir, p.side * 900), lider = place(a, p.dir + 180, 1200, p.dir, p.side * 1500), away = p.west;
      const r1 = place(AREA, away, p.gap, away + 180, -700), r2 = place(AREA, away, p.gap + 700, away + 180, 900);
      return {
        start: { x: me.x, z: me.z, hdg: p.dir, alt: 5000, kt: 400, fuel: 2000 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'gr', n: 2 }, { type: 'f16', paint: 'tr', n: 1 }, { type: 'f4', paint: 'tr', n: 1 }],
        combat: { area: AREA, press: true, exit: from(AREA, away, 300000), home: CIGLI, units: [
          { id: 'kesif', side: 'tr', type: 'f4', paint: 'tr', ward: true, x: a.x, y: 4600, z: a.z, hdg: p.dir, kt: 400, route: [b, c, d, e, f] },
          { id: 'lider', side: 'tr', paint: 'tr', lead: true, weight: 0.3, level: 'lider', y: 5060, kt: 410, ...lider },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, prey: 'kesif', y: 5400, kt: 420, ...r1 },
          { id: 'r2', side: 'gr', paint: 'gr', level: p.level, prey: 'kesif', y: 5000, kt: 420, ...r2 },
        ] },
        objectives: [{ type: 'guard', ward: 'kesif', foes: 2, label: $t('Keşif uçağını koru') }, { type: 'home', label: $t('Yuvaya dön: kapıdan geç') }],
        limit: 600, manual: true, score: { base: 1000, par: 480, perSec: 2, ward: 600, held: 300, clean: 300, landing: 4 }, stars: [1000, 2200, 2600],
      };
    },
    daily: (r) => ({ level: r() < 0.7 ? 'usta' : 'orta', west: 240 + Math.round(r() * 8) * 5, side: r() < 0.5 ? 1 : -1, gap: 15500 + Math.round(r() * 3500) }),
    dailyNote: (p) => $t`${p.side > 0 ? $t('sağdan') : $t('soldan')} geliyorlar${p.level === 'usta' ? $t(', çok ustalar') : ''}`,
  },
  {
    id: 'tr-kilitten-kurtul', title: $t('Kilitten kurtulma dersi'), aircraft: 'f16', minutes: 2, level: 1, teaches: $t('İkazı duymak, sert dönmek'),
    brief: $t('Anadolu Kartalı\'ndan önce son ders. Liderin arkana geçip seni radarıyla kilitleyecek. Kilit sesini duyunca gazı aç, yana yat, sert çek. Radar şeridi (Boşluk, kolda A, ekranda FLARE) zaman kazandırır; kilidi dönüş kırar.'),
    goal: $t('Beş kilidi kır. Sekiz saniye kilitte kalırsan bir hakkın gider.'),
    params: { hdg: 20, side: 1, last: 'ders3' },
    build: (p) => {
      const me = from(KARTAL, p.hdg + 180, 9000), t = place(me, p.hdg + 180, 2600, p.hdg, 500 * p.side);
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: 5200, kt: 400 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: { ...KARTAL, r: 60000 }, rule: { need: 8, drain: 4 }, lives: 3, steps: LESSON.concat({ level: p.last, tail: 38 }), units: [{ id: 'ogretmen', side: 'red', paint: 'tr', level: 'ders', safe: true, y: 5300, kt: 430, ...t }] },
        objectives: [{ type: 'evade', times: 5, label: $t('Kilidi kır') }],
        limit: 300, manual: true, score: { base: 1000, par: 170, perSec: 4, broken: 300, quick: 600 }, stars: [1000, 2700, 3000],
      };
    },
    daily: (r) => ({ hdg: Math.round(r() * 35) * 10, side: r() < 0.5 ? 1 : -1, last: r() < 0.7 ? 'ders3' : 'ders2' }),
    dailyNote: (p) => (p.last === 'ders3' ? $t('son kilit daha sıkı') : $t('lider sakin')),
  },
  {
    id: 'tr-kartal-1e1', title: $t('Anadolu Kartalı: 1\'e 1'), aircraft: 'f16', minutes: 7, level: 2, teaches: $t('Teke tek it dalaşı'),
    brief: $t('Tatbikattasın, Tuz Gölü\'nün üstünde. Hakem sayar: rakibin arkasında, 1.200 metreden yakın, burnun ona dönük ve onun gibi yatık kal. Yenilen kırmızı başlangıç bölgesine gidip döner, yeni tur başlar.'),
    goal: $t('Beş turun üçünü al. Süre dolunca önde olan kazanır, berabere yetmez.'),
    params: { level: 'kirmizi', gap: 12000, hdg: 40 },
    build: (p) => {
      const me = from(KARTAL, p.hdg + 180, p.gap / 2), r = place(KARTAL, p.hdg, p.gap / 2, p.hdg + 180, 700);
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: 5500, kt: 420 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: KARTAL, shots: true, first: 3, clock: 449, regen: { ...from(KARTAL, p.hdg, 11000), r: 2500 }, units: [{ id: 'kirmizi', side: 'red', paint: 'tr', level: p.level, y: 5500, kt: 430, ...r }] },
        objectives: [{ type: 'chase', foes: 3, label: $t('Arkasına geç, burnunu ona çevir') }],
        limit: 450, manual: true, score: { base: 1000, par: 400, perSec: 3, held: 500, clean: 300 }, stars: [1000, 2300, 3000],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'kirmizi' : r() < 0.6 ? 'acemi' : 'zor', gap: 10000 + Math.round(r() * 5000), hdg: Math.round(r() * 35) * 10 }),
    dailyNote: (p) => ({ acemi: $t('rakip acemi'), kirmizi: $t('rakip usta'), zor: $t('rakip çok usta') })[p.level],
  },
  {
    id: 'tr-kartal-2ye2', title: $t('Anadolu Kartalı: 2\'ye 2'), aircraft: 'f16', minutes: 7, level: 2, teaches: $t('Liderle birlikte dövüşmek'),
    brief: $t('Tatbikatta liderinle kırmızı kuvvete karşısın. Hakem yakındayken, arkadayken ve burnun ona dönükken sayar. Yenilen kırmızı başlangıç bölgesine gidip döner. Liderin aldığı sayı da takımının.'),
    goal: $t('Takım olarak önce dört sayı alın. Süre dolunca önde olan kazanır, berabere yetmez.'),
    params: { level: 'takim', n: 2, gap: 15000, hdg: 130 },
    build: (p) => {
      const me = from(KARTAL, p.hdg + 180, p.gap / 2), kol = place(me, p.hdg + 180, 300, p.hdg, 700);
      const reds = Array.from({ length: p.n }, (_, i) => ({ id: `k${i + 1}`, side: 'red', paint: 'tr', level: i > 1 ? 'acemi' : p.level, y: 5300 + i * 350, kt: 430, ...place(KARTAL, p.hdg, p.gap / 2 + i * 500, p.hdg + 180, (i - (p.n - 1) / 2) * 1600) }));
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: 5500, kt: 420 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'tr', n: p.n + 1 }],
        combat: { area: KARTAL, shots: true, first: 4, clock: 449, regen: { ...from(KARTAL, p.hdg + 90, 12000), r: 2500 }, units: [{ id: 'kol', side: 'tr', paint: 'tr', wing: true, level: 'lider', gap: 700, y: 5500, kt: 430, ...kol }, ...reds] },
        objectives: [{ type: 'chase', foes: 4, label: $t('Takım: önce 4 sayı') }],
        limit: 450, manual: true, score: { base: 1000, par: 400, perSec: 3, held: 400, clean: 300 }, stars: [1000, 2000, 2650],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'takim' : 'kolay', n: r() < 0.3 ? 3 : 2, gap: 13000 + Math.round(r() * 5000), hdg: Math.round(r() * 35) * 10 }),
    dailyNote: (p) => (p.n > 2 ? $t('kırmızılar üç uçak') : ''),
  },
  {
    id: 'tr-alcak-hedef', title: $t('Alçak hedef avı'), aircraft: 'f16', minutes: 4, level: 2, teaches: $t('Alçaktan geleni bulmak'),
    brief: $t('Tatbikatın son günü. Üç hedef uçağı doğudan, ovanın yalnız 90 metre üstünden Konya\'ya geliyor. Üstlerinden dal, arkalarına yerleş, beş saniye kal.'),
    goal: $t('Üç hedefi de şehre varmadan yakala. Aşağı bakarken yere dikkat et.'),
    params: { a: [112, 138, 90], d: [33000, 47000, 63000] },
    build: (p) => {
      // over the Konya plain only (bearings 85 to 150: nothing above 1,150 m on 65 km; to the north and west it is hills)
      const units = p.a.map((a, i) => { const far = from(KONYA, a, p.d[i]), mid = from(KONYA, a * 0.75 + 6, p.d[i] * 0.45); return { id: `h${i + 1}`, side: 'red', type: 'cruise', paint: '', low: true, agl: 90, x: far.x, y: 1300, z: far.z, hdg: (heading(far, mid) + 360) % 360, kt: 430, path: [mid, KONYA] }; });
      const me = from(KONYA, p.a[0] + 14, p.d[0] - 9000);
      return {
        start: { x: me.x, z: me.z, hdg: (p.a[0] + 360) % 360, alt: 3200, kt: 420 },
        systems: ['combat', 'sound'], fleet: [{ type: 'cruise', paint: '', n: 3 }],
        combat: { area: { ...from(KONYA, 115, 32000), r: 48000 }, units },
        objectives: [{ type: 'stop', foes: 3, label: $t('Şehre varmadan yakala') }],
        limit: 330, manual: true, score: { base: 1000, par: 280, perSec: 5, held: 400, far: 600 }, stars: [1000, 3050, 3180],
      };
    },
    daily: (r) => { const t = 106 + Math.round(r() * 18), s = r() < 0.5 ? 1 : -1; return { a: [t, t + (s > 0 ? 25 : -20), t - (s > 0 ? 20 : -25)], d: [32000 + Math.round(r() * 3000), 46000 + Math.round(r() * 4000), 62000 + Math.round(r() * 4000)] }; },
  },
  {
    id: 'tr-iha', title: $t('Kontrolden çıkan İHA'), aircraft: 'f16', livery: 'gri', minutes: 4, level: 1, teaches: $t('Yavaş uçanın yanında kalmak'),
    brief: $t('Karadeniz\'den gelen bir insansız uçak kıyıyı geçti, kimse onu yönetmiyor. Merzifon\'dan kalktın. Senden çok yavaş: gazı kıs, etrafında daire çiz. Boş araziye inene kadar yanından ayrılma.'),
    goal: $t('Yakınından geçip ne olduğuna bak, sonra düşene kadar 3 km içinde kal.'),
    params: { side: 1, brg: 0 },
    build: (p) => {
      // the hills between Ayancık and Boyabat: it comes down on a ridge at about 1,000 m, 23 km from Boyabat, the nearest
      // town of the map (measured with the map's own heights and names)
      const down = at(34.66, 41.66), x = from(down, p.brg - 6, 10500), me = place(x, 180 - 40 * p.side, 9000, 0, 0);
      return {
        start: { x: me.x, z: me.z, hdg: (heading(me, x) + 360) % 360, alt: 3000, kt: 320 },
        systems: ['combat', 'sound'], fleet: [{ type: 'uav', paint: '', n: 1 }],
        combat: { area: { ...down, r: 40000 }, units: [{ id: 'iha', side: 'red', type: 'uav', paint: '', x: x.x, y: 2500, z: x.z, hdg: (heading(x, down) + 360) % 360, kt: 105, path: [down], drift: { alt: 2500, run: 50, sink: 8.5 } }] },
        objectives: [{ type: 'shadow', label: $t('İHA\'nın yanında kal') }],
        limit: 420, manual: true, score: { base: 1000, near: 1200, known: 500 }, stars: [1000, 2150, 2450],
      };
    },
    daily: (r) => ({ side: r() < 0.5 ? 1 : -1, brg: Math.round(r() * 50 - 25) }),
    dailyNote: (p) => (p.side > 0 ? $t('sola kayıyor') : $t('sağa kayıyor')),
  },
];
