// Air combat over the Aegean (format: src/missions/tr/catalog.js; the system: src/missions/systems/combat/). Nobody fires: an
// aircraft held for five seconds from behind has lost the round and leaves. The area is open sea between Karaburun and Lesbos,
// only ever called "görev sahası". Speeds are true airspeed; gaps and heights are chosen for the flight, not taken from an event.
import { FT } from '../util.js';
import { at, from, heading } from './geo.js';

const AREA = { ...at(26.17, 38.83), r: 20000 };
/** Where an aircraft of a pair stands: `gap` m from p on a bearing, `side` m to the right of its own heading, flying `hdg`. */
function place(p, brg, gap, hdg, side) { const a = from(p, brg, gap), b = from(a, hdg + 90, side); return { x: b.x, z: b.z, hdg: (hdg + 360) % 360 }; }

export const MISSIONS = [
  {
    id: 'tr-ege-onleme', title: 'Ege: önleme', aircraft: 'f16', minutes: 5, level: 1, teaches: 'Kalkıştan önlemeye',
    brief: 'Çiğli\'den iki F-16 kalkıyorsunuz. Batıda iki F-16 görev sahasına giriyor. Kimse ateş etmez: arkasına geç, beş saniye orada kal, ayrılsın.',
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
        limit: 540, score: { base: 1000, par: 420, perSec: 4, held: 500, clean: 300 }, stars: [1000, 2650, 2950],
      };
    },
    daily: (r) => ({ level: r() < 0.7 ? 'kolay' : 'orta', alt: 4300 + Math.round(r() * 1500) }),
    dailyNote: (p) => (p.level === 'orta' ? 'rakipler daha usta' : 'rakipler sakin'),
  },
  {
    id: 'tr-ege-it-dalasi', title: 'Ege: it dalaşı', aircraft: 'f16', minutes: 3, level: 2, teaches: 'Arkaya geçmek ve orada kalmak',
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
        limit: 330, score: { base: 1000, par: 240, perSec: 5, held: 500, clean: 300 }, stars: [1000, 2600, 3000],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'orta' : r() < 0.5 ? 'kolay' : 'zor', hdg: Math.round(r() * 35) * 10, alt: 4500 + Math.round(r() * 1500) }),
    dailyNote: (p) => ({ kolay: 'rakipler sakin', orta: 'rakipler usta', zor: 'biri çok usta' })[p.level],
  },
  {
    id: 'tr-ege-kesif', title: 'Ege: keşif uçağını koru', aircraft: 'f16', minutes: 4, level: 2, teaches: 'Başkasını korumak',
    brief: 'Bir F-4 fotoğraf rotasında düz uçuyor. Üç F-16 arkasına geçmek istiyor: ikisi hemen, üçüncüsü sonradan. Arkalarına geçersen onu bırakıp seninle uğraşırlar.',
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
          { id: 'f4', side: 'tr', type: 'f4', paint: 'tr', ward: true, lives: 2, x: a.x, y: 4600, z: a.z, hdg: p.dir, kt: 400, route: [b, c, d] },
          { id: 'r1', side: 'gr', paint: 'gr', level: p.level, prey: 'f4', y: 5400, kt: 420, ...r1 },
          { id: 'r2', side: 'gr', paint: 'gr', level: 'kolay', prey: 'f4', y: 5000, kt: 420, ...r2 },
          { id: 'r3', side: 'gr', paint: 'gr', level: p.level, prey: 'f4', y: 5600, kt: 430, ...r3 },
        ] },
        objectives: [{ type: 'guard', ward: 'f4', foes: 3, label: 'Keşif uçağını koru' }],
        limit: 330, score: { base: 1000, par: 170, perSec: 5, ward: 600, held: 300, clean: 300 }, stars: [1000, 2500, 2950],
      };
    },
    daily: (r) => ({ level: r() < 0.6 ? 'orta' : 'kolay', dir: Math.round(r() * 35) * 10, side: r() < 0.5 ? 1 : -1, gap: 15500 + Math.round(r() * 3500) }),
    dailyNote: (p) => (p.side > 0 ? 'sağdan geliyorlar' : 'soldan geliyorlar'),
  },
];
