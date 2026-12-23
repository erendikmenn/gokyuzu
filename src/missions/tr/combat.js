// Air combat (format: src/missions/tr/catalog.js; the system: src/missions/systems/combat/). Nobody fires: an aircraft held for
// five seconds from behind has lost the round. Speeds are true airspeed; gaps and heights are chosen for the flight, not taken
// from an event.
//   Aegean            open sea between Karaburun and Lesbos, only ever called "görev sahası"; who is held leaves
//   Anadolu Kartalı   the exercise at Konya, over the Salt Lake; the red force are Konya's own F-16s (132 Filo), so Turkish
//                     marks on both sides; who is held flies to the regeneration area and is back
import { FT } from '../util.js';
import { at, from, heading } from './geo.js';

const KARTAL = { ...at(33.35, 38.75), r: 20000 };      // over the Salt Lake, ground 905 m
const KONYA = at(32.4933, 37.8714);
const AREA = { ...at(26.17, 38.83), r: 20000 };
/** Where an aircraft of a pair stands: `gap` m from p on a bearing, `side` m to the right of its own heading, flying `hdg`. */
function place(p, brg, gap, hdg, side) { const a = from(p, brg, gap), b = from(a, hdg + 90, side); return { x: b.x, z: b.z, hdg: (hdg + 360) % 360 }; }

// the lock lesson: the first locks let go of a gentle turn, each next one is held a little longer
const LESSON = [{ level: 'ders', tail: 34 }, { level: 'ders', tail: 34 }, { level: 'kolay', tail: 35 }, { level: 'kolay', tail: 36 }];

export const MISSIONS = [
  {
    id: 'tr-ege-onleme', title: 'Ege: önleme', aircraft: 'f16', livery: 'gri', minutes: 5, level: 1, teaches: 'Kalkıştan önlemeye',
    brief: 'Çiğli\'den iki F-16\'yla kalkıyorsunuz. Batıda iki F-16 görev sahasına giriyor. Kimse ateş etmez: arkasına geç, beş saniye orada kal, ayrılsın.',
    goal: 'Tırman, görev sahasına git, iki rakibi de kilitle ya da sahadan çıkar.',
    params: { level: 'kolay', alt: 4900, brg: 300 },
    build: (p) => {
      const base = at(27.01, 38.51), out = heading(AREA, base), foe = place(AREA, out, 15000, out, -900), foe2 = place(AREA, out, 15600, out, 900);
      const mate = from(base, p.brg, 9000);
      return {
        start: { runway: 'LTBL 35' },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'gr', n: 2 }, { type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: AREA, lives: 2, units: [
          { id: 'kol', side: 'tr', paint: 'tr', wing: true, level: 'orta', gap: 220, x: mate.x, y: 2400, z: mate.z, hdg: p.brg, kt: 330 },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, y: p.alt, kt: 420, ...foe },
          { id: 'r2', side: 'gr', paint: 'gr', level: p.level, y: p.alt + 300, kt: 420, ...foe2 },
        ] },
        objectives: [{ type: 'altitude', min: 5000 * FT, label: 'Kalk, 5.000 ft\'e tırman' }, { type: 'chase', foes: 2, label: 'Arkalarına geç, 5 saniye kal' }],
        limit: 540, manual: true, score: { base: 1000, par: 420, perSec: 4, held: 500, clean: 300 }, stars: [1000, 2500, 2680],
      };
    },
    daily: (r) => ({ level: r() < 0.7 ? 'kolay' : 'orta', alt: 4300 + Math.round(r() * 1500) }),
    dailyNote: (p) => (p.level === 'orta' ? 'rakipler daha usta' : 'rakipler sakin'),
  },
  {
    id: 'tr-ege-it-dalasi', title: 'Ege: it dalaşı', aircraft: 'f16', livery: 'gri', minutes: 3, level: 2, teaches: 'Arkaya geçmek ve orada kalmak',
    brief: 'İkiye iki, görev sahasının ortasında. Karşındakiler işini bilir. Kuyruğunda beş saniye kalan turu kazanır; aynısı sana da yapılır.',
    goal: 'İki rakibi de beş saniye arkadan tut ya da sahadan çıkar.',
    params: { level: 'orta', gap: 14000, hdg: 290, alt: 5200 },
    build: (p) => {
      const me = place(AREA, p.hdg + 180, p.gap / 2, p.hdg, 0), kol = place(AREA, p.hdg + 180, p.gap / 2, p.hdg, 1500);
      const r1 = place(AREA, p.hdg, p.gap / 2, p.hdg + 180, -800), r2 = place(AREA, p.hdg, p.gap / 2, p.hdg + 180, 800);
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: p.alt, kt: 400 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'gr', n: 2 }, { type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: AREA, lives: 2, units: [
          { id: 'kol', side: 'tr', paint: 'tr', wing: true, level: 'orta', gap: 700, y: p.alt, kt: 420, ...kol },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, y: p.alt + 300, kt: 420, ...r1 },
          { id: 'r2', side: 'gr', paint: 'gr', level: p.level === 'zor' ? 'orta' : p.level, y: p.alt - 200, kt: 420, ...r2 },
        ] },
        objectives: [{ type: 'chase', foes: 2, label: 'Arkalarına geç, 5 saniye kal' }],
        limit: 330, manual: true, score: { base: 1000, par: 240, perSec: 5, held: 500, clean: 300 }, stars: [1000, 2500, 2700],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'orta' : r() < 0.5 ? 'kolay' : 'zor', hdg: Math.round(r() * 35) * 10, alt: 4500 + Math.round(r() * 1500) }),
    dailyNote: (p) => ({ kolay: 'rakipler sakin', orta: 'rakipler usta', zor: 'biri çok usta' })[p.level],
  },
  {
    id: 'tr-ege-kesif', title: 'Ege: keşif uçağını koru', aircraft: 'f16', livery: 'gri', minutes: 4, level: 2, teaches: 'Başkasını korumak',
    brief: 'Bir F-4 fotoğraf rotasında, dümdüz uçmak zorunda. Üç F-16 arkasına geçmek istiyor: ikisi hemen, üçüncüsü sonradan. Arkalarına geçersen onu bırakıp seninle uğraşırlar.',
    goal: 'F-4 rotasını bitirene kadar önleyenleri ondan uzak tut.',
    params: { level: 'orta', dir: 20, side: 1, gap: 17000 },
    build: (p) => {
      const a = from(AREA, p.dir + 180, 14000), b = from(AREA, p.dir, 13000), c = from(b, p.dir + 90, 5000), d = from(c, p.dir + 180, 16000);
      const me = place(a, p.dir + 180, 1800, p.dir, p.side * 900), away = p.dir + 90 * p.side;
      const r1 = place(AREA, away, p.gap, away + 180, -700), r2 = place(AREA, away, p.gap + 700, away + 180, 900), r3 = place(b, away, p.gap + 21000, away + 180, 0);
      return {
        start: { x: me.x, z: me.z, hdg: p.dir, alt: 5000, kt: 400 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'gr', n: 3 }, { type: 'f4', paint: 'tr', n: 1 }],
        combat: { area: AREA, lives: 2, units: [
          { id: 'kesif', side: 'tr', type: 'f4', paint: 'tr', ward: true, lives: 2, x: a.x, y: 4600, z: a.z, hdg: p.dir, kt: 400, route: [b, c, d] },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, prey: 'kesif', y: 5400, kt: 420, ...r1 },
          { id: 'r2', side: 'gr', paint: 'gr', level: 'kolay', prey: 'kesif', y: 5000, kt: 420, ...r2 },
          { id: 'r3', side: 'gr', paint: 'gr', level: p.level, prey: 'kesif', y: 5600, kt: 430, ...r3 },
        ] },
        objectives: [{ type: 'guard', ward: 'kesif', foes: 3, label: 'Keşif uçağını koru' }],
        limit: 330, manual: true, score: { base: 1000, par: 170, perSec: 5, ward: 600, held: 300, clean: 300 }, stars: [1000, 2450, 2680],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'orta' : 'kolay', dir: Math.round(r() * 35) * 10, side: r() < 0.5 ? 1 : -1, gap: 15500 + Math.round(r() * 3500) }),
    dailyNote: (p) => (p.side > 0 ? 'sağdan geliyorlar' : 'soldan geliyorlar'),
  },
  {
    id: 'tr-kilitten-kurtul', title: 'Kilitten kurtulma dersi', aircraft: 'f16', livery: 'gri', minutes: 2, level: 1, teaches: 'İkazı duymak, sert dönmek',
    brief: 'Anadolu Kartalı\'ndan önce son ders. Öğretmenin arkanda, seni radarıyla kilitleyecek. Kilit sesini duyunca gazı aç, yana yat, sert çek. Fişek tuşu radarı şaşırtır, zaman kazandırır; kilidi dönüş kırar.',
    goal: 'Beş kilidi kır. Sekiz saniye kilitte kalırsan bir hakkın gider.',
    params: { hdg: 20, side: 1, last: 'orta' },
    build: (p) => {
      const me = from(KARTAL, p.hdg + 180, 9000), t = place(me, p.hdg + 180, 2600, p.hdg, 500 * p.side);
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: 5200, kt: 400 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: { ...KARTAL, r: 60000 }, rule: { need: 8, drain: 4 }, lives: 3, steps: LESSON.concat({ level: p.last, tail: 38 }), units: [{ id: 'ogretmen', side: 'red', paint: 'tr', level: 'ders', safe: true, y: 5300, kt: 430, ...t }] },
        objectives: [{ type: 'evade', times: 5, label: 'Kilidi kır' }],
        limit: 300, manual: true, score: { base: 1000, par: 170, perSec: 4, broken: 300, quick: 600 }, stars: [1000, 2700, 3000],
      };
    },
    daily: (r) => ({ hdg: Math.round(r() * 35) * 10, side: r() < 0.5 ? 1 : -1, last: r() < 0.7 ? 'orta' : 'kolay' }),
    dailyNote: (p) => (p.last === 'orta' ? 'son kilit daha sıkı' : 'öğretmen sakin'),
  },
  {
    id: 'tr-kartal-1e1', title: 'Anadolu Kartalı: 1\'e 1', aircraft: 'f16', livery: 'gri', minutes: 4, level: 2, teaches: 'Teke tek it dalaşı',
    brief: 'Tatbikattasın, Tuz Gölü\'nün üstünde. Karşından kırmızı kuvvetin F-16\'sı geliyor. Arkasında beş saniye kalan sayıyı alır; yakalanan yeniden doğuş bölgesine gidip döner.',
    goal: 'Kırmızıdan önce iki sayı al. Süre dolunca önde olan kazanır.',
    params: { level: 'orta', gap: 12000, hdg: 40 },
    build: (p) => {
      const me = from(KARTAL, p.hdg + 180, p.gap / 2), r = place(KARTAL, p.hdg, p.gap / 2, p.hdg + 180, 700);
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: 5500, kt: 420 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'tr', n: 1 }],
        combat: { area: KARTAL, first: 2, clock: 300, regen: { ...from(KARTAL, p.hdg, 11000), r: 2500 }, units: [{ id: 'kirmizi', side: 'red', paint: 'tr', level: p.level, y: 5500, kt: 430, ...r }] },
        objectives: [{ type: 'chase', foes: 2, label: 'Arkasına geç, 5 saniye kal' }],
        limit: 302, manual: true, score: { base: 1000, par: 270, perSec: 4, held: 500, clean: 300 }, stars: [1000, 2500, 2700],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'orta' : r() < 0.6 ? 'kolay' : 'zor', gap: 10000 + Math.round(r() * 5000), hdg: Math.round(r() * 35) * 10 }),
    dailyNote: (p) => ({ kolay: 'rakip acemi', orta: 'rakip usta', zor: 'rakip çok usta' })[p.level],
  },
  {
    id: 'tr-kartal-2ye2', title: 'Anadolu Kartalı: 2\'ye 2', aircraft: 'f16', livery: 'gri', minutes: 4, level: 2, teaches: 'Kol arkadaşıyla dövüşmek',
    brief: 'Tatbikatta iki mavi, iki kırmızı F-16 karşılaşıyor. Yakalanan yeniden doğuş bölgesine gidip döner. Kol arkadaşının aldığı sayı da senin takımının.',
    goal: 'Takım olarak önce üç sayı alın. Süre dolunca önde olan kazanır.',
    params: { level: 'orta', n: 2, gap: 15000, hdg: 130 },
    build: (p) => {
      const me = from(KARTAL, p.hdg + 180, p.gap / 2), kol = place(me, p.hdg + 180, 300, p.hdg, 700);
      const reds = Array.from({ length: p.n }, (_, i) => ({ id: `k${i + 1}`, side: 'red', paint: 'tr', level: i > 1 ? 'kolay' : p.level, y: 5300 + i * 350, kt: 430, ...place(KARTAL, p.hdg, p.gap / 2 + i * 500, p.hdg + 180, (i - (p.n - 1) / 2) * 1600) }));
      return {
        start: { x: me.x, z: me.z, hdg: p.hdg, alt: 5500, kt: 420 },
        systems: ['combat', 'sound'], fleet: [{ type: 'f16', paint: 'tr', n: p.n + 1 }],
        combat: { area: KARTAL, first: 3, clock: 300, regen: { ...from(KARTAL, p.hdg + 90, 12000), r: 2500 }, units: [{ id: 'kol', side: 'tr', paint: 'tr', wing: true, level: 'orta', gap: 700, y: 5500, kt: 430, ...kol }, ...reds] },
        objectives: [{ type: 'chase', foes: 3, label: 'Takım: önce 3 sayı' }],
        limit: 302, manual: true, score: { base: 1000, par: 270, perSec: 4, held: 400, clean: 300 }, stars: [1000, 2250, 2550],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'orta' : 'kolay', n: r() < 0.3 ? 3 : 2, gap: 13000 + Math.round(r() * 5000), hdg: Math.round(r() * 35) * 10 }),
    dailyNote: (p) => (p.n > 2 ? 'kırmızılar üç uçak' : ''),
  },
  {
    id: 'tr-alcak-hedef', title: 'Alçak hedef avı', aircraft: 'f16', livery: 'gri', minutes: 4, level: 2, teaches: 'Alçaktan geleni bulmak',
    brief: 'Tatbikatın son günü. Üç hedef uçağı doğudan, ovanın yalnız 90 metre üstünden Konya\'ya geliyor. Üstlerinden dal, arkalarına yerleş, beş saniye kal.',
    goal: 'Üç hedefi de şehre varmadan yakala. Aşağı bakarken yere dikkat et.',
    params: { a: [112, 138, 90], d: [33000, 47000, 63000] },
    build: (p) => {
      // over the Konya plain only (bearings 85 to 150: nothing above 1,150 m on 65 km; to the north and west it is hills)
      const units = p.a.map((a, i) => { const far = from(KONYA, a, p.d[i]), mid = from(KONYA, a * 0.75 + 6, p.d[i] * 0.45); return { id: `h${i + 1}`, side: 'red', type: 'cruise', paint: '', low: true, agl: 90, x: far.x, y: 1300, z: far.z, hdg: (heading(far, mid) + 360) % 360, kt: 430, path: [mid, KONYA] }; });
      const me = from(KONYA, p.a[0] + 14, p.d[0] - 9000);
      return {
        start: { x: me.x, z: me.z, hdg: (p.a[0] + 360) % 360, alt: 3200, kt: 420 },
        systems: ['combat', 'sound'], fleet: [{ type: 'cruise', paint: '', n: 3 }],
        combat: { area: { ...from(KONYA, 115, 32000), r: 48000 }, units },
        objectives: [{ type: 'stop', foes: 3, label: 'Şehre varmadan yakala' }],
        limit: 330, manual: true, score: { base: 1000, par: 280, perSec: 5, held: 400, far: 600 }, stars: [1000, 3050, 3180],
      };
    },
    daily: (r) => { const t = 106 + Math.round(r() * 18), s = r() < 0.5 ? 1 : -1; return { a: [t, t + (s > 0 ? 25 : -20), t - (s > 0 ? 20 : -25)], d: [32000 + Math.round(r() * 3000), 46000 + Math.round(r() * 4000), 62000 + Math.round(r() * 4000)] }; },
  },
  {
    id: 'tr-iha', title: 'Kontrolden çıkan İHA', aircraft: 'f16', livery: 'gri', minutes: 4, level: 1, teaches: 'Yavaş uçanın yanında kalmak',
    brief: 'Karadeniz\'den gelen bir insansız uçak kıyıyı geçti, kimse onu yönetmiyor. Merzifon\'dan kalktın. Senden çok yavaş: gazı kıs, etrafında daire çiz. Boş araziye inene kadar yanından ayrılma.',
    goal: 'Yakınından geçip ne olduğuna bak, sonra düşene kadar 3 km içinde kal.',
    params: { side: 1, brg: 0 },
    build: (p) => {
      // the hills between Ayancık and Boyabat: it comes down on a ridge at about 1,000 m, 23 km from Boyabat, the nearest
      // town of the map (measured with the map's own heights and names)
      const down = at(34.66, 41.66), x = from(down, p.brg - 6, 10500), me = place(x, 180 - 40 * p.side, 9000, 0, 0);
      return {
        start: { x: me.x, z: me.z, hdg: (heading(me, x) + 360) % 360, alt: 3000, kt: 320 },
        systems: ['combat', 'sound'], fleet: [{ type: 'uav', paint: '', n: 1 }],
        combat: { area: { ...down, r: 40000 }, units: [{ id: 'iha', side: 'red', type: 'uav', paint: '', x: x.x, y: 2500, z: x.z, hdg: (heading(x, down) + 360) % 360, kt: 105, path: [down], drift: { alt: 2500, run: 50, sink: 8.5 } }] },
        objectives: [{ type: 'shadow', label: 'İHA\'nın yanında kal' }],
        limit: 420, manual: true, score: { base: 1000, near: 1200, known: 500 }, stars: [1000, 2150, 2450],
      };
    },
    daily: (r) => ({ side: r() < 0.5 ? 1 : -1, brg: Math.round(r() * 50 - 25) }),
    dailyNote: (p) => (p.side > 0 ? 'sola kayıyor' : 'sağa kayıyor'),
  },
];
